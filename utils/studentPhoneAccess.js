// ছাত্র/ছাত্রীর ফোন নম্বর দেখার অনুমতি:
// ডিফল্টভাবে শুধু সুপার অ্যাডমিন, কো-সুপার অ্যাডমিন ও অ্যাডমিন দেখতে পাবে।
// অন্য রোলকে রোল ও পারমিশন পেজ থেকে 'student.phone_view' পারমিশন দিলে তারাও দেখতে পাবে।
const RolePermission = require('../models/RolePermission');
const StudentPhoneAccess = require('../models/StudentPhoneAccess');

const ALWAYS_ALLOWED = ['super_admin', 'co_super_admin', 'admin'];

async function canViewStudentPhone(user) {
  if (!user) return false;
  if (ALWAYS_ALLOWED.includes(user.userType) || ALWAYS_ALLOWED.includes(user.adminRole)) return true;
  // নির্দিষ্ট ব্যক্তিকে দেওয়া অনুমতি (রোল নির্বিশেষে)
  try {
    await StudentPhoneAccess.sync();
    const ids = [user._id, user.id].filter(Boolean).map(String);
    if (ids.length) {
      const { Op } = require('sequelize');
      const grant = await StudentPhoneAccess.findOne({ where: { userId: { [Op.in]: ids } } });
      if (grant) return true;
    }
  } catch (e) {}
  const roles = [user.userType, user.adminRole].filter(Boolean);
  if (!roles.length) return false;
  try {
    const rows = await RolePermission.findAll({ where: { role: roles } });
    return rows.some(r => {
      let perms = r.permissions;
      if (typeof perms === 'string') { try { perms = JSON.parse(perms); } catch (e) { perms = {}; } }
      return perms && (perms['student.phone_view'] === true || perms['student.phone_view'] === 'true');
    });
  } catch (e) {
    return false;
  }
}

function stripStudentPhone(student) {
  if (!student) return student;
  if (student.user && typeof student.user === 'object') student.user.phone = '';
  if ('phone' in student) student.phone = '';
  if ('guardianPhone' in student) student.guardianPhone = '';
  return student;
}

module.exports = { canViewStudentPhone, stripStudentPhone };
