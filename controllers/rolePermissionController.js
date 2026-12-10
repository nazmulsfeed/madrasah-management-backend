const RolePermission = require('../models/RolePermission');
const ApiResponse = require('../utils/apiResponse');
const { clearPermissionCache } = require('../middleware/rbac');
const { defaultRolePermissions, allPermissionKeys } = require('../utils/permissions');
const { logAction } = require('../middleware/audit');

// @desc    Get all role permissions
// @route   GET /api/v1/permissions
// @access  Private (Super Admin only)
exports.getAllPermissions = async (req, res, next) => {
  try {
    const permissions = await RolePermission.findAll();
    const result = permissions.map(p => {
      const item = p.toJSON();
      if (typeof item.permissions === 'string') {
        try { item.permissions = JSON.parse(item.permissions); } catch (e) {}
      }
      // Merge with defaults: DB settings take precedence over defaults
      const roleDefaults = defaultRolePermissions[item.role] || {};
      item.permissions = { ...roleDefaults, ...(item.permissions || {}) };
      return item;
    });

    // Ensure all defined roles have at least their default permissions returned
    const rolesWithDbEntries = result.map(r => r.role);
    Object.keys(defaultRolePermissions).forEach(role => {
      if (!rolesWithDbEntries.includes(role)) {
        result.push({
          role,
          permissions: { ...defaultRolePermissions[role] }
        });
      }
    });

    ApiResponse.success(res, result);
  } catch (error) {
    next(error);
  }
};

// @desc    Update or create permissions for a role
// @route   PUT /api/v1/permissions/:role
// @access  Private (Super Admin only)
exports.updateRolePermissions = async (req, res, next) => {
  try {
    const { role } = req.params;
    const updates = req.body; // should be an object of permission keys

    let rolePerm = await RolePermission.findOne({ where: { role } });
    let currentPerms = {};

    if (!rolePerm) {
      rolePerm = await RolePermission.create({ role, permissions: updates });
    } else {
      currentPerms = rolePerm.permissions;
      if (typeof currentPerms === 'string') {
        try { currentPerms = JSON.parse(currentPerms); } catch (e) { currentPerms = {}; }
      }
      
      const cleanPerms = {};
      if (currentPerms && typeof currentPerms === 'object') {
        Object.keys(currentPerms).forEach(k => {
          if (isNaN(k)) cleanPerms[k] = currentPerms[k];
        });
      }
      rolePerm.permissions = { ...cleanPerms, ...updates };
      rolePerm.changed('permissions', true);
      await rolePerm.save();
    }

    // Invalidate cache for this role
    clearPermissionCache(role);

    await logAction(req, 'Permission', 'update', `Updated permissions for role: ${role}`, null, currentPerms, rolePerm.permissions);

    ApiResponse.success(res, rolePerm, `${role} এর পারমিশন আপডেট করা হয়েছে`);
  } catch (error) {
    next(error);
  }
};

async function hasSpecificChecklistAccess(user) {
  try {
    const { Op } = require('sequelize');
    const ManualFeeChecklistAccess = require('../models/ManualFeeChecklistAccess');
    const candidateIds = [
      user?.id !== undefined && user?.id !== null ? String(user.id) : '',
      user?._id ? String(user._id) : '',
    ].filter(Boolean);
    if (candidateIds.length === 0) return false;
    const specificAccess = await ManualFeeChecklistAccess.findOne({
      where: { userId: { [Op.in]: candidateIds } },
    });
    return Boolean(specificAccess);
  } catch {
    return false;
  }
}

// @desc    Get my permissions
// @route   GET /api/v1/permissions/me
// @access  Private (Logged in users)
exports.getMyPermissions = async (req, res, next) => {
  try {
    // Super Admin & Co-Super Admin get all permissions
    const isSuperOrCoSuper = req.user.userType === 'super_admin' || 
                             req.user.userType === 'co_super_admin' || 
                             req.user.adminRole === 'co_super_admin';
    if (isSuperOrCoSuper) {
      const allPerms = {};
      allPermissionKeys.forEach(k => allPerms[k] = true);
      // Inject legacy permissions for frontend compatibility
      Object.keys(require('../utils/permissions').legacyToGranularMap).forEach(legacyKey => {
        allPerms[legacyKey] = true;
      });
      if (req.user.userType === 'super_admin' || (await hasSpecificChecklistAccess(req.user))) {
        allPerms['finance.manual_fee_checklist'] = true;
      }
      return ApiResponse.success(res, allPerms);
    }

    const rolesToCheck = [req.user.userType];
    if (req.user.adminRole) rolesToCheck.push(req.user.adminRole);

    const rolePerms = await RolePermission.findAll({ where: { role: rolesToCheck } });
    const permissions = {};
    
    for (const role of rolesToCheck) {
      const rp = rolePerms.find(p => p.role === role);
      let permObj = {};
      if (rp && rp.permissions) {
        permObj = rp.permissions;
        if (typeof permObj === 'string') {
          try { permObj = JSON.parse(permObj); } catch (e) { permObj = {}; }
        }
      }

      // Merge defaults: DB settings override defaults
      const defaults = defaultRolePermissions[role] || {};
      const mergedPerms = { ...defaults, ...(permObj || {}) };

      // Apply to user permissions
      Object.keys(mergedPerms).forEach(key => {
        if (mergedPerms[key] === true || mergedPerms[key] === 'true') {
          permissions[key] = true;
        } else if (mergedPerms[key] === false || mergedPerms[key] === 'false') {
          permissions[key] = false;
        }
      });
    }

    // Inject legacy permissions if they have the required granular permissions
    const { legacyToGranularMap } = require('../utils/permissions');
    for (const [legacyKey, granularKeys] of Object.entries(legacyToGranularMap)) {
      // If the user has any of the mapped granular keys, grant the legacy key for frontend UI
      if (granularKeys.some(key => permissions[key])) {
        permissions[legacyKey] = true;
      }
    }

    // Check per-user Manual Fee Checklist access (granted by super_admin to specific teachers)
    if (await hasSpecificChecklistAccess(req.user)) {
      permissions['finance.manual_fee_checklist'] = true;
    }

    ApiResponse.success(res, permissions);
  } catch (error) {
    next(error);
  }
};


// @desc    ছাত্র/ছাত্রীর নম্বর দেখার নির্দিষ্ট-ব্যক্তি অনুমতির তালিকা
// @route   GET /api/v1/permissions/phone-access
// @access  Private (Super/Co-Super/Admin)
exports.getStudentPhoneAccess = async (req, res, next) => {
  try {
    const StudentPhoneAccess = require('../models/StudentPhoneAccess');
    const User = require('../models/User');
    await StudentPhoneAccess.sync();
    const rows = await StudentPhoneAccess.findAll();
    const userIds = rows.map(r => String(r.userId));
    let users = [];
    if (userIds.length) {
      const found = await User.findAll({ where: { _id: userIds } });
      users = found.map(u => {
        const o = u.toJSON ? u.toJSON() : u;
        return {
          _id: o._id,
          firstName: o.firstName,
          lastName: o.lastName,
          fullName: o.fullName,
          username: o.username,
          email: o.email,
          photo: o.photo,
          userType: o.userType,
          adminRole: o.adminRole || '',
        };
      });
    }
    ApiResponse.success(res, users);
  } catch (error) {
    next(error);
  }
};

// @desc    নির্দিষ্ট ব্যক্তিদের নম্বর দেখার অনুমতি সেভ (সম্পূর্ণ তালিকা)
// @route   PUT /api/v1/permissions/phone-access
// @access  Private (Super/Co-Super/Admin)
exports.updateStudentPhoneAccess = async (req, res, next) => {
  try {
    const StudentPhoneAccess = require('../models/StudentPhoneAccess');
    await StudentPhoneAccess.sync();
    const userIds = Array.isArray(req.body?.userIds)
      ? [...new Set(req.body.userIds.map(String).filter(Boolean))]
      : [];
    await StudentPhoneAccess.destroy({ where: {} });
    for (const userId of userIds) {
      await StudentPhoneAccess.create({ userId, grantedBy: String(req.user._id || '') });
    }
    await logAction(req, 'Permission', 'update', `Updated student phone access for ${userIds.length} user(s)`, null, null, { userIds });
    ApiResponse.success(res, { userIds }, 'নির্দিষ্ট ব্যক্তিদের নম্বর দেখার অনুমতি সেভ হয়েছে');
  } catch (error) {
    next(error);
  }
};
