const { Op } = require('sequelize');
const sequelize = require('../config/db');
const Student = require('../models/Student');
const StudentEnrollment = require('../models/StudentEnrollment');
const User = require('../models/User');
const ClassLevel = require('../models/ClassLevel');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const AcademicYear = require('../models/AcademicYear');
const ApiResponse = require('../utils/apiResponse');

/**
 * Helper to ensure student currentEnrollment is deeply populated with classLevel, section, and academicYear
 */
async function populateStudentEnrollments(students) {
  if (!students) return [];
  const isArray = Array.isArray(students);
  const studentList = isArray ? students : [students];
  if (studentList.length === 0) return isArray ? [] : null;

  const enrollmentIds = [];
  const studentsNeedingLookup = [];

  for (const s of studentList) {
    const sObj = typeof s.toJSON === 'function' ? s.toJSON() : { ...s };
    const curEnrId = sObj.currentEnrollment && typeof sObj.currentEnrollment === 'object'
      ? sObj.currentEnrollment._id
      : sObj.currentEnrollment;

    if (curEnrId && typeof curEnrId === 'string' && curEnrId.trim() !== '') {
      enrollmentIds.push(curEnrId);
    } else if (sObj._id) {
      studentsNeedingLookup.push(sObj._id);
    }
  }

  let fallbackEnrollments = [];
  if (studentsNeedingLookup.length > 0) {
    fallbackEnrollments = await StudentEnrollment.findAll({
      where: {
        student: studentsNeedingLookup,
        enrollmentStatus: 'active'
      },
      order: [['createdAt', 'DESC']]
    });
  }

  const allEnrollmentIds = [
    ...new Set([
      ...enrollmentIds,
      ...fallbackEnrollments.map(e => e._id)
    ])
  ];

  let enrollments = [];
  if (allEnrollmentIds.length > 0) {
    enrollments = await StudentEnrollment.findAll({
      where: { _id: allEnrollmentIds }
    });
  }

  const classLevelIds = [...new Set(enrollments.map(e => e.classLevel).filter(Boolean))];
  const academicYearIds = [...new Set(enrollments.map(e => e.academicYear).filter(Boolean))];

  const [classes, years] = await Promise.all([
    classLevelIds.length > 0 ? ClassLevel.findAll({ where: { _id: classLevelIds } }) : [],
    academicYearIds.length > 0 ? AcademicYear.findAll({ where: { _id: academicYearIds } }) : []
  ]);

  const classMap = new Map();
  classes.forEach(c => {
    const cVal = typeof c.toJSON === 'function' ? c.toJSON() : c;
    classMap.set(cVal._id, cVal);
  });

  const yearMap = new Map();
  years.forEach(y => {
    const yVal = typeof y.toJSON === 'function' ? y.toJSON() : y;
    yearMap.set(yVal._id, yVal);
  });

  const enrollmentMap = new Map();
  const studentToEnrollmentMap = new Map();

  enrollments.forEach(e => {
    const eVal = typeof e.toJSON === 'function' ? e.toJSON() : e;
    const cl = classMap.get(eVal.classLevel);
    const ay = yearMap.get(eVal.academicYear);
    const secVal = eVal.section || '';

    const populatedEnr = {
      ...eVal,
      classLevel: cl ? {
        _id: cl._id,
        name: cl.name,
        code: cl.code,
        order: cl.order,
        monthlyFee: cl.monthlyFee,
        admissionFee: cl.admissionFee,
        sessionFee: cl.sessionFee,
        examFee: cl.examFee
      } : (eVal.classLevel ? { _id: eVal.classLevel, name: '' } : null),
      academicYear: ay ? {
        _id: ay._id,
        name: ay.name,
        isCurrent: ay.isCurrent
      } : (eVal.academicYear ? { _id: eVal.academicYear, name: '' } : null),
      section: {
        _id: secVal,
        name: secVal
      },
      rollNumber: eVal.rollNumber || ''
    };

    enrollmentMap.set(eVal._id, populatedEnr);
    if (!studentToEnrollmentMap.has(eVal.student)) {
      studentToEnrollmentMap.set(eVal.student, populatedEnr);
    }
  });

  const result = studentList.map(s => {
    const sObj = typeof s.toJSON === 'function' ? s.toJSON() : { ...s };
    const curEnrId = sObj.currentEnrollment && typeof sObj.currentEnrollment === 'object'
      ? sObj.currentEnrollment._id
      : sObj.currentEnrollment;

    let finalEnr = null;
    if (curEnrId && enrollmentMap.has(curEnrId)) {
      finalEnr = enrollmentMap.get(curEnrId);
    } else if (studentToEnrollmentMap.has(sObj._id)) {
      finalEnr = studentToEnrollmentMap.get(sObj._id);
      Student.update({ currentEnrollment: finalEnr._id }, { where: { _id: sObj._id } }).catch(() => {});
    }

    sObj.currentEnrollment = finalEnr;

    if (sObj.gender === 'পুরুষ') sObj.gender = 'male';
    else if (sObj.gender === 'মহিলা') sObj.gender = 'female';

    return sObj;
  });

  return isArray ? result : result[0];
}

function parseBnEnNumber(val) {
  if (val === null || val === undefined) return null;
  const str = String(val).trim();
  if (!str) return null;
  const bnToEn = { '০':'0', '১':'1', '২':'2', '৩':'3', '৪':'4', '৫':'5', '৬':'6', '৭':'7', '৮':'8', '৯':'9' };
  const normalized = str.replace(/[০-৯]/g, d => bnToEn[d]);
  const num = parseFloat(normalized.replace(/[^0-9.-]/g, ''));
  return isNaN(num) ? null : num;
}

// Helper: Extract serial number from student IDs like ANB20264, ANG20265, ANB20271, etc.
// Format: ANB/ANG + 4-digit-year (2026/2027/2028...) + serial number
// Returns only the trailing serial number after the year for correct natural sorting.
function parseCustomId(idStr) {
  if (!idStr) return 999999;
  const bnToEn = { '০':'0', '১':'1', '২':'2', '৩':'3', '৪':'4', '৫':'5', '৬':'6', '৭':'7', '৮':'8', '৯':'9' };
  const s = String(idStr).trim().toUpperCase().replace(/[০-৯]/g, d => bnToEn[d]);
  // Match ANB/ANG + exactly 4-digit year + remaining serial digits
  // e.g. ANB20264 -> year=2026, serial=4
  // e.g. ANB202642 -> year=2026, serial=42
  const fullMatch = s.match(/^AN[BG](\d{4})(\d+)$/);
  if (fullMatch) {
    return parseInt(fullMatch[2], 10);
  }
  // Fallback: strip ANB/ANG prefix and return remaining digits
  const stripped = s.replace(/^AN[BG]/i, '');
  const match = stripped.match(/(\d+)/);
  if (match) {
    return parseInt(match[1], 10);
  }
  const digits = s.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 999999;
}

// @desc    সকল ছাত্র/ছাত্রীর তালিকা
// @route   GET /api/v1/students
exports.getStudents = async (req, res, next) => {
  try {
    await Student.ensureMaktabSubBranchColumn();
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 25;
    const skip = (page - 1) * limit;

    const sortBy = req.query.sortBy || 'createdAt';
    const sortOrder = (req.query.sortOrder || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const filter = { isDeleted: { $ne: true } };

    if (req.user.institution) {
      filter.institution = req.user.institution;
    }
    if (req.user.userType === 'student') {
      filter.user = req.user._id;
    }
    if (req.user.userType === 'guardian') {
      const Guardian = require('../models/Guardian');
      const guardianDoc = await Guardian.findById(req.user.profileId) || await Guardian.findOne({ user: req.user._id });
      const studentIds = guardianDoc ? guardianDoc.students.map(s => s.student) : [];
      filter._id = { $in: studentIds };
    }
    if (req.query.status) {
      filter.status = req.query.status;
    }
    if (req.query.department && req.query.department !== 'all') {
      filter.department = req.query.department.trim();
    }
    if (req.query.maktabSubBranch && req.query.maktabSubBranch !== 'all') {
      const targetSub = req.query.maktabSubBranch.trim();
      const subVariants = [...new Set([targetSub, targetSub.replace('য়', 'য়'), targetSub.replace('য়', 'য়')])];
      const [subStudents, legacyEnrs] = await Promise.all([
        Student.findAll({
          where: {
            institution: req.user.institution,
            maktabSubBranch: { [Op.in]: subVariants },
          },
          attributes: ['_id'],
        }),
        StudentEnrollment.findAll({
          where: {
            institution: req.user.institution,
            section: { [Op.in]: subVariants },
            [Op.or]: [{ enrollmentStatus: { [Op.ne]: 'inactive' } }, { enrollmentStatus: null }],
          },
          attributes: ['student'],
        }),
      ]);
      const matchedSubIds = [...new Set([
        ...subStudents.map(s => s._id),
        ...legacyEnrs.map(e => e.student),
      ].filter(Boolean))];

      if (matchedSubIds.length === 0) {
        return ApiResponse.paginated(res, [], page, limit, 0);
      }
      if (filter._id) {
        const existingIds = Array.isArray(filter._id.$in) ? filter._id.$in : [filter._id];
        const intersected = matchedSubIds.filter(id => existingIds.includes(id));
        if (intersected.length === 0) {
          return ApiResponse.paginated(res, [], page, limit, 0);
        }
        filter._id = { $in: intersected };
      } else {
        filter._id = { $in: matchedSubIds };
      }
    }
    if (req.query.residentialStatus && req.query.residentialStatus !== 'all') {
      filter.residentialStatus = req.query.residentialStatus.trim();
    }
    if (req.query.branch) {
      const Branch = require('../models/Branch');
      const selectedBranchDoc = await Branch.findById(req.query.branch);
      if (selectedBranchDoc) {
        if (selectedBranchDoc.name === 'বালক শাখা') {
          const dualBoys = await Branch.findOne({ institution: req.user.institution, name: 'বালক শাখা + নুরানী' });
          const branchIds = [selectedBranchDoc._id];
          if (dualBoys) branchIds.push(dualBoys._id);
          filter.branch = { $in: branchIds };
        } else if (selectedBranchDoc.name === 'বালিকা শাখা') {
          const dualGirls = await Branch.findOne({ institution: req.user.institution, name: 'বালিকা শাখা + নুরানী' });
          const branchIds = [selectedBranchDoc._id];
          if (dualGirls) branchIds.push(dualGirls._id);
          filter.branch = { $in: branchIds };
        } else if (selectedBranchDoc.name === 'নুরানী শাখা') {
          const dualBoys = await Branch.findOne({ institution: req.user.institution, name: 'বালক শাখা + নুরানী' });
          const dualGirls = await Branch.findOne({ institution: req.user.institution, name: 'বালিকা শাখা + নুরানী' });
          const branchIds = [selectedBranchDoc._id];
          if (dualBoys) branchIds.push(dualBoys._id);
          if (dualGirls) branchIds.push(dualGirls._id);
          filter.branch = { $in: branchIds };
        } else {
          filter.branch = req.query.branch;
        }
      } else {
        filter.branch = req.query.branch;
      }
    }
    if (req.query.search) {
      const searchStr = req.query.search.trim();
      const bnToEn = { '০':'0', '১':'1', '২':'2', '৩':'3', '৪':'4', '৫':'5', '৬':'6', '৭':'7', '৮':'8', '৯':'9' };
      const enToBn = { '0':'০', '1':'১', '2':'২', '3':'৩', '4':'৪', '5':'৫', '6':'৬', '7':'৭', '8':'৮', '9':'৯' };
      const enDigits = searchStr.replace(/[০-৯]/g, d => bnToEn[d]);
      const bnDigits = searchStr.replace(/[0-9]/g, d => enToBn[d]);
      const cleanDigits = enDigits.replace(/[^0-9]/g, '');
      const cleanNum = cleanDigits ? parseInt(cleanDigits, 10) : null;
      const isPureNumeric = cleanNum !== null && /^[0-9০-৯\s]+$/.test(searchStr);
      const words = searchStr.split(/\s+/).filter(Boolean);

      // 1. Build User search conditions using native Sequelize Op
      const userOrConditions = [
        { firstName: { [Op.like]: `%${searchStr}%` } },
        { lastName: { [Op.like]: `%${searchStr}%` } },
        { username: { [Op.like]: `%${searchStr}%` } },
        sequelize.where(
          sequelize.fn('concat', sequelize.fn('coalesce', sequelize.col('firstName'), ''), ' ', sequelize.fn('coalesce', sequelize.col('lastName'), '')),
          { [Op.like]: `%${searchStr}%` }
        ),
      ];

      if (cleanDigits.length >= 5 || cleanDigits.startsWith('01')) {
        userOrConditions.push(
          sequelize.where(
            sequelize.fn('replace', sequelize.fn('replace', sequelize.col('phone'), '-', ''), ' ', ''),
            { [Op.like]: `%${cleanDigits}%` }
          )
        );
        const bnClean = cleanDigits.replace(/[0-9]/g, d => enToBn[d]);
        userOrConditions.push(
          sequelize.where(
            sequelize.fn('replace', sequelize.fn('replace', sequelize.col('phone'), '-', ''), ' ', ''),
            { [Op.like]: `%${bnClean}%` }
          )
        );
      }

      if (User.rawAttributes && User.rawAttributes.firstNameEn) {
        userOrConditions.push(
          { firstNameEn: { [Op.like]: `%${searchStr}%` } },
          sequelize.where(
            sequelize.fn('concat', sequelize.fn('coalesce', sequelize.col('firstNameEn'), ''), ' ', sequelize.fn('coalesce', sequelize.col('lastNameEn'), '')),
            { [Op.like]: `%${searchStr}%` }
          )
        );
      }
      if (User.rawAttributes && User.rawAttributes.lastNameEn) {
        userOrConditions.push({ lastNameEn: { [Op.like]: `%${searchStr}%` } });
      }

      if (words.length > 1) {
        words.forEach(word => {
          userOrConditions.push(
            { firstName: { [Op.like]: `%${word}%` } },
            { lastName: { [Op.like]: `%${word}%` } }
          );
        });
      }

      let userIds = [];
      try {
        const matchedUsers = await User.findAll({
          where: { [Op.or]: userOrConditions },
          attributes: ['_id'],
          raw: true,
        });
        userIds = matchedUsers.map((u) => u._id).filter(Boolean);
      } catch (uErr) {
        console.error('User search error in getStudents:', uErr.message);
      }

      // Check Guardian model for student references if matching phone or guardian name
      let guardianStudentIds = [];
      if (userIds.length > 0) {
        try {
          const Guardian = require('../models/Guardian');
          const matchedGuardians = await Guardian.findAll({
            where: {
              user: { [Op.in]: userIds },
            },
            attributes: ['students'],
            raw: true,
          });
          matchedGuardians.forEach(g => {
            let arr = g.students;
            if (typeof arr === 'string') {
              try { arr = JSON.parse(arr); } catch (_) { arr = []; }
            }
            if (Array.isArray(arr)) {
              arr.forEach(item => {
                if (typeof item === 'string') {
                  guardianStudentIds.push(item);
                } else if (item && typeof item === 'object') {
                  const sid = item.student || item.studentId || item._id || item.id;
                  if (sid) guardianStudentIds.push(String(typeof sid === 'object' ? (sid._id || sid.id) : sid));
                }
              });
            }
          });
          guardianStudentIds = [...new Set(guardianStudentIds)];
        } catch (_) {}
      }

      // Search variations for mixed Bengali-English numbers (e.g., 5৯ -> 59, ৫৯)
      const digitVariations = [...new Set([searchStr, enDigits, bnDigits, cleanDigits])].filter(Boolean);

      // Search StudentEnrollment by rollNumber (exact and prefix)
      let rollMatchedStudentIds = [];
      try {
        if (isPureNumeric) {
          const exactVariants = [cleanDigits, String(cleanNum), enDigits, bnDigits].filter(Boolean);
          const matchedEnrollments = await StudentEnrollment.findAll({
            where: {
              institution: req.user.institution,
              [Op.or]: [
                { rollNumber: { [Op.in]: exactVariants } },
                { rollNumber: { [Op.like]: `${cleanDigits}%` } }
              ]
            },
            attributes: ['student', 'rollNumber'],
            raw: true
          });
          rollMatchedStudentIds = matchedEnrollments.map(e => e.student).filter(Boolean);
        } else {
          const matchedEnrollments = await StudentEnrollment.findAll({
            where: {
              institution: req.user.institution,
              [Op.or]: digitVariations.map(dv => ({ rollNumber: { [Op.like]: `%${dv}%` } }))
            },
            attributes: ['student'],
            raw: true
          });
          rollMatchedStudentIds = matchedEnrollments.map(e => e.student).filter(Boolean);
        }
      } catch (enrErr) {
        console.error('Enrollment roll search error in getStudents:', enrErr.message);
      }

      const orConditions = [];

      if (!isPureNumeric) {
        orConditions.push(
          { fatherName: new RegExp(searchStr, 'i') },
          { motherName: new RegExp(searchStr, 'i') },
          { village: new RegExp(searchStr, 'i') }
        );
      }

      if (isPureNumeric) {
        if (req.query.wholeWords !== 'false') {
          // Whole-word / ID segment filtering runs right after via searchMatch.js
          orConditions.push(
            { studentId: new RegExp(cleanDigits, 'i') },
            { admissionNumber: new RegExp(cleanDigits, 'i') }
          );
        } else {
          // Substring / legacy numeric match
          orConditions.push(
            { studentId: new RegExp(cleanDigits, 'i') },
            { admissionNumber: new RegExp(cleanDigits, 'i') }
          );
        }
      } else {
        digitVariations.forEach(dv => {
          orConditions.push(
            { admissionNumber: new RegExp(dv, 'i') },
            { studentId: new RegExp(dv, 'i') }
          );
        });
      }

      if (rollMatchedStudentIds.length > 0) {
        orConditions.push({ _id: { $in: rollMatchedStudentIds } });
      }

      if (words.length > 1) {
        words.forEach(word => {
          orConditions.push(
            { fatherName: new RegExp(word, 'i') },
            { motherName: new RegExp(word, 'i') }
          );
        });
      }

      if (userIds.length > 0) {
        orConditions.push({ user: { $in: userIds } });
      }

      if (guardianStudentIds.length > 0) {
        orConditions.push({ _id: { $in: guardianStudentIds } });
      }

      filter.$or = orConditions;
    }

    if (req.query.classLevel || req.query.section || req.query.sections || req.query.academicYear) {
      const enrollmentFilter = { institution: req.user.institution };

      // ClassLevel filtering (supports matching both class ID, name, code)
      if (req.query.classLevel && req.query.classLevel !== 'all') {
        const targetClass = req.query.classLevel.trim();
        const candidateClassValues = [targetClass];

        try {
          const matchedClasses = await ClassLevel.find({
            institution: req.user.institution,
            $or: [
              { _id: targetClass },
              { name: targetClass },
              { code: targetClass },
              { name: { $regex: targetClass, $options: 'i' } }
            ]
          }).select('_id name code');

          matchedClasses.forEach(c => {
            if (c._id) candidateClassValues.push(c._id);
            if (c.name) candidateClassValues.push(c.name);
            if (c.code) candidateClassValues.push(c.code);
          });
        } catch (_) {}

        enrollmentFilter.classLevel = { $in: [...new Set(candidateClassValues)] };
      }

      if (req.query.academicYear) enrollmentFilter.academicYear = req.query.academicYear;
      if (req.query.branch) enrollmentFilter.branch = req.query.branch;

      // Section filtering (supports matching both section name and section ID)
      if (req.query.section && req.query.section !== 'all') {
        const targetSec = req.query.section.trim();
        const Section = require('../models/Section');
        const candidateValues = [targetSec];

        try {
          const matchedSections = await Section.find({
            institution: req.user.institution,
            $or: [
              { _id: targetSec },
              { name: targetSec },
              { name: { $regex: targetSec, $options: 'i' } }
            ]
          }).select('_id name');

          matchedSections.forEach(s => {
            if (s._id) candidateValues.push(s._id);
            if (s.name) candidateValues.push(s.name);
          });
        } catch (_) {}

        if (targetSec === 'কোন সেকশন নাই') {
          candidateValues.push('no_section', '', null);
        }

        enrollmentFilter.section = { $in: [...new Set(candidateValues)] };
      } else if (req.query.sections) {
        const secParts = req.query.sections.split(',').map(s => s.trim()).filter(Boolean);
        if (secParts.length > 0 && !secParts.includes('all')) {
          const Section = require('../models/Section');
          const candidateValues = [...secParts];
          try {
            const matchedSections = await Section.find({
              institution: req.user.institution,
              $or: [
                { _id: { $in: secParts } },
                { name: { $in: secParts } }
              ]
            }).select('_id name');

            matchedSections.forEach(s => {
              if (s._id) candidateValues.push(s._id);
              if (s.name) candidateValues.push(s.name);
            });
          } catch (_) {}

          if (secParts.includes('কোন সেকশন নাই')) {
            candidateValues.push('no_section', '', null);
          }

          enrollmentFilter.section = { $in: [...new Set(candidateValues)] };
        }
      }

      // Do not filter out enrollments if enrollmentStatus is null or active
      enrollmentFilter.$or = [
        { enrollmentStatus: { $ne: 'inactive' } },
        { enrollmentStatus: null }
      ];

      const enrollments = await StudentEnrollment.find(enrollmentFilter).select('student rollNumber');
      if (sortBy === 'roll') {
        enrollments.sort((a, b) => {
          const rA = parseBnEnNumber(a.rollNumber);
          const rB = parseBnEnNumber(b.rollNumber);
          if (rA !== null && rB !== null) return sortOrder === 'ASC' ? rA - rB : rB - rA;
          if (rA !== null) return sortOrder === 'ASC' ? -1 : 1;
          if (rB !== null) return sortOrder === 'ASC' ? 1 : -1;
          return 0;
        });
      }
      const studentIds = enrollments.map((e) => e.student).filter(Boolean);

      // CRITICAL: If no students match the enrollment filter, return empty result immediately!
      if (studentIds.length === 0) {
        return ApiResponse.paginated(res, [], page, limit, 0);
      }

      if (filter._id) {
        const existingIds = Array.isArray(filter._id.$in) ? filter._id.$in : [filter._id];
        const intersected = studentIds.filter(id => existingIds.includes(id));
        if (intersected.length === 0) {
          return ApiResponse.paginated(res, [], page, limit, 0);
        }
        filter._id = { $in: intersected };
      } else {
        filter._id = { $in: studentIds };
      }
    }

    if (!filter._id && sortBy === 'roll') {
      try {
        const allEnrs = await StudentEnrollment.findAll({
          where: { institution: req.user.institution, enrollmentStatus: 'active' },
          attributes: ['student', 'rollNumber']
        });
        allEnrs.sort((a, b) => {
          const rA = parseBnEnNumber(a.rollNumber);
          const rB = parseBnEnNumber(b.rollNumber);
          if (rA !== null && rB !== null) return sortOrder === 'ASC' ? rA - rB : rB - rA;
          if (rA !== null) return sortOrder === 'ASC' ? -1 : 1;
          if (rB !== null) return sortOrder === 'ASC' ? 1 : -1;
          return 0;
        });
        const allStudentIds = allEnrs.map(e => e.student).filter(Boolean);
        if (allStudentIds.length > 0) {
          filter._id = { $in: allStudentIds };
        }
      } catch (_) {}
    }

    const total = await Student.countDocuments(filter);

    let orderClause = [['createdAt', 'DESC']];
    if (sortBy === 'roll' && filter._id && Array.isArray(filter._id.$in) && filter._id.$in.length > 0) {
      orderClause = [[sequelize.literal(`FIELD(\`Student\`.\`_id\`, ${filter._id.$in.map(id => `'${id}'`).join(',')})`), 'ASC']];
    } else if (sortBy === 'studentId') {
      // Extract serial number after ANB/ANG (3 chars) + 4-digit year (4 chars) = 7 char prefix
      // e.g. ANB20264 -> SUBSTRING from pos 8 -> "4" -> CAST 4
      // e.g. ANB202642 -> SUBSTRING from pos 8 -> "42" -> CAST 42
      orderClause = [
        [sequelize.literal("CASE WHEN `Student`.`studentId` REGEXP '^AN[BG][0-9]{4}[0-9]+$' THEN CAST(SUBSTRING(`Student`.`studentId`, 8) AS UNSIGNED) WHEN `Student`.`studentId` REGEXP '^[0-9]+$' THEN CAST(`Student`.`studentId` AS UNSIGNED) ELSE 999999 END"), sortOrder],
        ['studentId', sortOrder]
      ];
    } else if (sortBy === 'admissionNumber') {
      orderClause = [[sequelize.literal('CAST(admissionNumber AS UNSIGNED)'), sortOrder], ['admissionNumber', sortOrder]];
    } else if (sortBy === 'status') {
      orderClause = [['status', sortOrder]];
    } else if (sortBy === 'createdAt') {
      orderClause = [['createdAt', sortOrder]];
    } else if (sortBy === 'name') {
      orderClause = [[{ model: User, as: 'user_populated' }, 'firstName', sortOrder], [{ model: User, as: 'user_populated' }, 'lastName', sortOrder]];
    } else if (sortBy === 'username') {
      orderClause = [[{ model: User, as: 'user_populated' }, 'username', sortOrder]];
    }

    const hasSearch = Boolean(req.query.search && req.query.search.trim());
    const wholeWords = req.query.wholeWords !== 'false';
    const deferPaginationForWholeWords = hasSearch && wholeWords;

    let students = [];
    try {
      let query = Student.find(filter)
        .populate('user', 'firstName lastName firstNameEn lastNameEn email phone photo username fullName')
        .populate('institution', 'name code')
        .populate('branch', 'name code')
        .sort(orderClause);
      if (!deferPaginationForWholeWords) {
        query = query.skip(skip).limit(limit);
      }
      students = await query;
    } catch (sortErr) {
      console.warn('Student sort query warning, fallback to default sort:', sortErr.message);
      let fallbackQuery = Student.find(filter)
        .populate('user', 'firstName lastName firstNameEn lastNameEn email phone photo username fullName')
        .populate('institution', 'name code')
        .populate('branch', 'name code')
        .sort({ createdAt: -1 });
      if (!deferPaginationForWholeWords) {
        fallbackQuery = fallbackQuery.skip(skip).limit(limit);
      }
      students = await fallbackQuery;
    }

    const populatedStudents = await populateStudentEnrollments(students);

    // Ensure all returned students have clean, space-free, lowercase usernames
    populatedStudents.forEach(st => {
      if (st.user && st.user.username && st.user.username.includes(' ')) {
        const cleanU = st.user.username.toLowerCase().replace(/\s+/g, '');
        st.user.username = cleanU;
        // Asynchronously update MySQL record in background
        User.update({ username: cleanU }, { where: { _id: st.user._id } }).catch(() => {});
      }
    });

    // Also apply strict in-memory sorting on the page results with parseBnEnNumber and parseCustomId
    if (populatedStudents.length > 1) {
      populatedStudents.sort((a, b) => {
        // Priority 1: If searching a number (e.g. 34, 29), exact roll match ALWAYS comes FIRST!
        if (req.query.search) {
          const sStr = req.query.search.trim();
          const cNum = parseBnEnNumber(sStr);
          if (cNum !== null && /^[0-9০-৯\s]+$/.test(sStr)) {
            const rA = parseBnEnNumber(a.currentEnrollment?.rollNumber);
            const rB = parseBnEnNumber(b.currentEnrollment?.rollNumber);
            const idA = parseCustomId(a.studentId || a.admissionNumber);
            const idB = parseCustomId(b.studentId || b.admissionNumber);

            let rankA = 99;
            let rankB = 99;
            if (rA === cNum) rankA = 0; // Exact roll match
            else if (idA === cNum) rankA = 1; // Exact student ID suffix match
            else if (String(a.currentEnrollment?.rollNumber || '').startsWith(String(cNum))) rankA = 2;
            else rankA = 3;

            if (rB === cNum) rankB = 0;
            else if (idB === cNum) rankB = 1;
            else if (String(b.currentEnrollment?.rollNumber || '').startsWith(String(cNum))) rankB = 2;
            else rankB = 3;

            if (rankA !== rankB) return rankA - rankB;
          }
        }

        let cmp = 0;
        if (sortBy === 'roll') {
          const rA = parseBnEnNumber(a.currentEnrollment?.rollNumber);
          const rB = parseBnEnNumber(b.currentEnrollment?.rollNumber);
          if (rA !== null && rB !== null) cmp = rA - rB;
          else if (rA !== null) cmp = -1;
          else if (rB !== null) cmp = 1;
          else cmp = String(a.currentEnrollment?.rollNumber || '').localeCompare(String(b.currentEnrollment?.rollNumber || ''), 'bn');
        } else if (sortBy === 'name') {
          const nA = a.user?.fullName || `${a.user?.firstName || ''} ${a.user?.lastName || ''}`.trim();
          const nB = b.user?.fullName || `${b.user?.firstName || ''} ${b.user?.lastName || ''}`.trim();
          cmp = nA.localeCompare(nB, 'bn', { sensitivity: 'base' });
        } else if (sortBy === 'class') {
          const orderA = a.currentEnrollment?.classLevel?.order;
          const orderB = b.currentEnrollment?.classLevel?.order;
          if (orderA !== undefined && orderB !== undefined && orderA !== null && orderB !== null) {
            cmp = orderA - orderB;
          } else {
            const cA = a.currentEnrollment?.classLevel?.name || '';
            const cB = b.currentEnrollment?.classLevel?.name || '';
            cmp = cA.localeCompare(cB, 'bn');
          }
        } else if (sortBy === 'section') {
          const sA = a.currentEnrollment?.section?.name || (typeof a.currentEnrollment?.section === 'string' ? a.currentEnrollment.section : '') || '';
          const sB = b.currentEnrollment?.section?.name || (typeof b.currentEnrollment?.section === 'string' ? b.currentEnrollment.section : '') || '';
          cmp = sA.localeCompare(sB, 'bn');
        } else if (sortBy === 'studentId') {
          const idCodeA = a.studentId || a.admissionNumber || '';
          const idCodeB = b.studentId || b.admissionNumber || '';
          const numA = parseCustomId(idCodeA);
          const numB = parseCustomId(idCodeB);
          if (numA !== numB) cmp = numA - numB;
          else cmp = String(idCodeA).localeCompare(String(idCodeB));
        } else if (sortBy === 'status') {
          cmp = String(a.status || '').localeCompare(String(b.status || ''));
        } else if (sortBy === 'username') {
          cmp = String(a.user?.username || '').localeCompare(String(b.user?.username || ''));
        } else if (sortBy === 'createdAt') {
          cmp = new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
        }
        return sortOrder === 'ASC' ? cmp : -cmp;
      });
    }

    const { enrichWithUsers } = require('../utils/userEnricher');
    const enrichedStudents = await enrichWithUsers(populatedStudents, ['createdBy', 'updatedBy']);

    let finalStudents = enrichedStudents;
    let finalTotal = total;
    if (deferPaginationForWholeWords) {
      const { matchesSearchQuery } = require('../utils/searchMatch');
      const rawQ = req.query.search.trim();
      const bnToEnMap = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
      const enToBnMap = { '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪', '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯' };
      const enQ = rawQ.replace(/[০-৯]/g, (d) => bnToEnMap[d]);
      const bnQ = rawQ.replace(/[0-9]/g, (d) => enToBnMap[d]);
      const queryVariants = [...new Set([rawQ, enQ, bnQ])].filter(Boolean);

      const filteredAll = enrichedStudents.filter((st) => {
        const fields = [
          st.user?.fullName,
          `${st.user?.firstName || ''} ${st.user?.lastName || ''}`.trim(),
          st.user?.firstNameEn,
          st.user?.lastNameEn,
          st.user?.username,
          st.user?.phone,
          st.studentId,
          st.admissionNumber,
          st.fatherName,
          st.motherName,
          st.village,
          st.currentEnrollment?.rollNumber,
        ];
        return queryVariants.some((qv) => matchesSearchQuery(fields, qv, true));
      });
      finalTotal = filteredAll.length;
      finalStudents = filteredAll.slice(skip, skip + limit);
    }

    const { canViewStudentPhone, stripStudentPhone } = require('../utils/studentPhoneAccess');
    if (!(await canViewStudentPhone(req.user))) {
      finalStudents.forEach(st => stripStudentPhone(st));
    }
    ApiResponse.paginated(res, finalStudents, page, limit, finalTotal);
  } catch (error) {
    next(error);
  }
};

// @desc    ছাত্র বিস্তারিত
// @route   GET /api/v1/students/:id
exports.getStudent = async (req, res, next) => {
  try {
    const isSuperOrAdmin = ['super_admin', 'co_super_admin', 'admin', 'principal'].includes(req.user.userType) ||
                           ['co_super_admin', 'admin', 'principal'].includes(req.user.adminRole);

    const student = await Student.findById(req.params.id)
      .populate('user', '_id firstName lastName firstNameEn lastNameEn email phone photo username fullName')
      .populate('institution', 'name code')
      .populate('branch', 'name code');

    if (!student) {
      return ApiResponse.notFound(res, 'ছাত্র/ছাত্রী পাওয়া যায়নি');
    }

    // Role-based privacy protection:
    // If student: can only view own profile
    if (req.user.userType === 'student') {
      const studentUser = student.user?._id || student.user;
      if (String(studentUser) !== String(req.user._id)) {
        return ApiResponse.forbidden(res, 'আপনি শুধুমাত্র আপনার নিজের প্রোফাইল দেখতে পারবেন');
      }
    }

    // If guardian: can only view linked children's profile
    if (req.user.userType === 'guardian') {
      const Guardian = require('../models/Guardian');
      let guardianDoc = null;
      if (req.user.profileId) {
        guardianDoc = await Guardian.findById(req.user.profileId);
      }
      if (!guardianDoc) {
        guardianDoc = await Guardian.findOne({ user: req.user._id });
      }
      const allowedStudentIds = guardianDoc && Array.isArray(guardianDoc.students)
        ? guardianDoc.students.map(s => String(s.student || s))
        : [];

      if (!allowedStudentIds.includes(String(student._id))) {
        return ApiResponse.forbidden(res, 'আপনি শুধুমাত্র আপনার নিজের সন্তানের প্রোফাইল দেখতে পারবেন');
      }
    }

    const populatedStudent = await populateStudentEnrollments(student);
    const studentData = populatedStudent.toJSON ? populatedStudent.toJSON() : { ...populatedStudent };

    // Resolve createdBy and updatedBy audit users
    const auditIds = [studentData.createdBy, studentData.updatedBy].filter(Boolean);
    if (auditIds.length > 0) {
      const { getUserMap } = require('../utils/userEnricher');
      const userMap = await getUserMap(auditIds);
      if (studentData.createdBy && userMap[String(studentData.createdBy)]) {
        studentData.createdByUser = userMap[String(studentData.createdBy)];
      }
      if (studentData.updatedBy && userMap[String(studentData.updatedBy)]) {
        studentData.updatedByUser = userMap[String(studentData.updatedBy)];
      }
    }

    const { canViewStudentPhone, stripStudentPhone } = require('../utils/studentPhoneAccess');
    const isOwnProfile = req.user.userType === 'student' || req.user.userType === 'guardian';
    if (!isOwnProfile && !(await canViewStudentPhone(req.user))) {
      stripStudentPhone(studentData);
    }
    ApiResponse.success(res, { student: studentData });
  } catch (error) {
    next(error);
  }
};

// @desc    নতুন ছাত্র/ছাত্রী তৈরি
// @route   POST /api/v1/students
exports.createStudent = async (req, res, next) => {
  try {
    await Student.ensureMaktabSubBranchColumn();
    const {
      firstName,
      lastName,
      firstNameEn,
      lastNameEn,
      username,
      email,
      phone,
      password,
      admissionNumber,
      studentId,
      classLevelId,
      sectionId,
      academicYearId,
      rollNumber,
      dateOfBirth,
      gender,
      bloodGroup,
      admissionDate,
      branchId,
      residentialStatus,
      hifzProgramType,
      fatherName,
      motherName,
      village,
      postOffice,
      upazila,
      district,
      division,
      nationalIdOrBirthCertNo
    } = req.body;

    // Phone number is required
    if (!phone || phone.trim() === '') {
      return ApiResponse.error(res, 'ফোন নম্বর প্রদান আবশ্যক', 400);
    }

    const finalGender = (gender === 'female' || gender === 'মহিলা') ? 'female' : 'male';
    const currentYear = new Date().getFullYear();

    // 1. ভর্তি নম্বর (Admission Number) যাচাইকরণ বা স্বয়ংক্রিয়ভাবে তৈরি
    let finalAdmissionNumber = admissionNumber && admissionNumber.trim() !== '' ? admissionNumber.trim() : null;
    if (finalAdmissionNumber) {
      const existingAdm = await Student.findOne({
        where: { admissionNumber: finalAdmissionNumber }
      });
      if (existingAdm) {
        return ApiResponse.error(res, 'এই ভর্তি নম্বর (Admission Number) ইতিমধ্যে ব্যবহৃত হয়েছে', 400);
      }
    } else {
      const admPrefix = `ADM-${currentYear}-`;
      const existingAdms = await Student.findAll({
        where: {
          institution: req.user.institution,
          admissionNumber: { [Op.like]: `${admPrefix}%` }
        },
        attributes: ['admissionNumber']
      });
      let maxAdm = 10000;
      existingAdms.forEach(s => {
        const match = s.admissionNumber ? s.admissionNumber.match(new RegExp(`^${admPrefix}(\\d+)$`)) : null;
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxAdm) maxAdm = num;
        }
      });
      let nextAdm = maxAdm + 1;
      let candidateAdm = `${admPrefix}${nextAdm}`;
      while (await Student.findOne({ where: { admissionNumber: candidateAdm } })) {
        nextAdm++;
        candidateAdm = `${admPrefix}${nextAdm}`;
      }
      finalAdmissionNumber = candidateAdm;
    }

    // 2. ছাত্র আইডি (Student ID) যাচাইকরণ বা স্বয়ংক্রিয়ভাবে তৈরি:
    // ছাত্র নির্বাচন করলে ANB<year>* এবং ছাত্রী নির্বাচন করলে ANG<year>* রেঞ্জ থেকে তৈরি হবে
    let finalStudentId = studentId && studentId.trim() !== '' ? studentId.trim() : null;
    if (finalStudentId) {
      const existingId = await Student.findOne({
        where: { studentId: finalStudentId }
      });
      if (existingId) {
        return ApiResponse.error(res, 'এই ছাত্র আইডি (Student ID) ইতিমধ্যে ব্যবহৃত হয়েছে', 400);
      }
    } else {
      const idPrefix = finalGender === 'female' ? `ANG${currentYear}` : `ANB${currentYear}`;
      const existingStudents = await Student.findAll({
        where: {
          institution: req.user.institution,
          [Op.or]: [
            { studentId: { [Op.like]: `ANB${currentYear}%` } },
            { studentId: { [Op.like]: `ANG${currentYear}%` } }
          ]
        },
        attributes: ['studentId']
      });
      let maxIdNum = 0;
      const regex = new RegExp(`^AN[BG]${currentYear}(\\d+)$`);
      existingStudents.forEach(s => {
        const match = s.studentId ? s.studentId.match(regex) : null;
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxIdNum) maxIdNum = num;
        }
      });
      let nextIdNum = maxIdNum + 1;
      let candidateId = `${idPrefix}${nextIdNum}`;
      while (await Student.findOne({ where: { studentId: candidateId } })) {
        nextIdNum++;
        candidateId = `${idPrefix}${nextIdNum}`;
      }
      finalStudentId = candidateId;
    }

    // Auto-generate username from English name (firstNameEn) or fallback to Bengali firstName (strictly NO SPACES & LOWERCASE)
    let finalUsername = username && username.trim() !== '' 
      ? username.trim().toLowerCase().replace(/\s+/g, '') 
      : null;
    if (!finalUsername) {
      // Prefer English name for username generation
      let baseName = (firstNameEn && firstNameEn.trim() !== '') 
        ? firstNameEn.trim() 
        : (firstName && firstName.trim() !== '' ? firstName.trim() : null);
      if (baseName) {
        // Strip all whitespace and convert to lowercase (e.g. 'Most Nusrat Akter' -> 'mostnusratakter')
        baseName = baseName.toLowerCase().replace(/\s+/g, '');
        let attempts = 0;
        let generated = null;
        while (attempts < 20) {
          const randomDigits = Math.floor(10 + Math.random() * 990); // 2-3 digits (10-999)
          const candidate = `${baseName}${randomDigits}`;
          const exists = await User.findOne({ where: { username: candidate } });
          if (!exists) {
            generated = candidate;
            break;
          }
          attempts++;
        }
        finalUsername = generated || `${baseName}${Date.now() % 10000}`;
      }
    }

    const finalEmail = email && email.trim() !== '' ? email.trim().toLowerCase() : undefined;

    // Password: use provided password, or phone number as default
    const finalPassword = (password && password.trim() !== '') ? password.trim() : phone.trim();

    // ব্যবহারকারী তৈরি
    const userFields = {
      password: finalPassword,
      firstName: firstName || '',
      lastName: lastName || '',
      firstNameEn: firstNameEn || '',
      lastNameEn: lastNameEn || '',
      phone: phone.trim(),
      photo: req.body.photo || '',
      userType: 'student',
      institution: req.user.institution,
      branch: branchId || req.user.branch,
    };
    if (finalUsername) userFields.username = finalUsername;
    if (finalEmail) userFields.email = finalEmail;

    const user = await User.create(userFields);

    // ছাত্র তৈরি
    const student = await Student.create({
      user: user._id,
      institution: req.user.institution,
      branch: branchId || req.user.branch,
      admissionNumber: finalAdmissionNumber,
      studentId: finalStudentId,
      photo: req.body.photo || '',

      dateOfBirth: dateOfBirth || null,
      gender: finalGender,
      bloodGroup: bloodGroup || '',
      residentialStatus: residentialStatus || '',
      hifzProgramType: hifzProgramType || '',
      department: req.body.department || '',
      maktabSubBranch: req.body.maktabSubBranch || '',
      admissionDate: admissionDate || new Date(),
      fatherName: fatherName || '',
      motherName: motherName || '',
      village: village || '',
      postOffice: postOffice || '',
      upazila: upazila || '',
      district: district || '',
      division: division || '',
      nationalIdOrBirthCertNo: nationalIdOrBirthCertNo || '',
      customMonthlyFee: (req.body.customMonthlyFee !== undefined && req.body.customMonthlyFee !== null && req.body.customMonthlyFee !== '' && !isNaN(parseFloat(req.body.customMonthlyFee)) && parseFloat(req.body.customMonthlyFee) >= 0)
        ? parseFloat(req.body.customMonthlyFee)
        : null,
      feeDiscountNote: req.body.feeDiscountNote ? String(req.body.feeDiscountNote).trim() : '',
      createdBy: req.user._id,
    });

    // এনরোলমেন্ট তৈরি
    if (classLevelId && sectionId && academicYearId) {
      let finalRollNumber = rollNumber;
      if (!finalRollNumber) {
        const enrollments = await StudentEnrollment.find({
          institution: req.user.institution,
          academicYear: academicYearId,
          classLevel: classLevelId,
          section: sectionId,
        }).select('rollNumber');

        let maxRoll = 0;
        enrollments.forEach(e => {
          const num = parseInt(e.rollNumber, 10);
          if (!isNaN(num) && num > maxRoll) {
            maxRoll = num;
          }
        });
        finalRollNumber = String(maxRoll + 1);
      }

      const enrollment = await StudentEnrollment.create({
        student: student._id,
        institution: req.user.institution,
        branch: branchId || req.user.branch,
        academicYear: academicYearId,
        classLevel: classLevelId,
        section: sectionId,
        rollNumber: String(finalRollNumber),
        startDate: admissionDate || new Date(),
        createdBy: req.user._id,
      });

      student.currentEnrollment = enrollment._id;
      await student.save();
      await Student.update(
        { currentEnrollment: enrollment._id },
        { where: { _id: student._id } }
      );
    }

    const rawStudent = await Student.findById(student._id)
      .populate('user', 'firstName lastName firstNameEn lastNameEn email phone username fullName')
      .populate('institution', 'name code')
      .populate('branch', 'name code');

    const populatedStudent = await populateStudentEnrollments(rawStudent);

    ApiResponse.created(res, { student: populatedStudent }, 'ছাত্র/ছাত্রী সফলভাবে তৈরি হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    ছাত্র আপডেট
// @route   PATCH /api/v1/students/:id
exports.updateStudent = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return ApiResponse.notFound(res, 'ছাত্র/ছাত্রী পাওয়া যায়নি');
    }

    const userId = (student.user && typeof student.user === 'object') ? student.user._id : student.user;
    const userDoc = userId ? await User.findById(userId).select('+password') : null;

    if (userDoc) {
      if (req.body.firstName !== undefined) userDoc.firstName = req.body.firstName || '';
      if (req.body.lastName !== undefined) userDoc.lastName = req.body.lastName || '';
      if (req.body.firstNameEn !== undefined) userDoc.firstNameEn = req.body.firstNameEn || '';
      if (req.body.lastNameEn !== undefined) userDoc.lastNameEn = req.body.lastNameEn || '';
      if (req.body.phone !== undefined) {
        // নম্বর দেখার অনুমতি না থাকলে খালি ফোন পাঠিয়ে আগের নম্বর মুছে ফেলা যাবে না
        const { canViewStudentPhone } = require('../utils/studentPhoneAccess');
        if ((req.body.phone && req.body.phone.trim()) || (await canViewStudentPhone(req.user))) {
          userDoc.phone = req.body.phone ? req.body.phone.trim() : '';
        }
      }
      if (req.body.photo !== undefined) userDoc.photo = req.body.photo || '';
      if (req.body.branchId !== undefined) userDoc.branch = req.body.branchId || null;

      // Only update password when a non-empty value is provided
      if (req.body.password && req.body.password.trim() !== '') {
        userDoc.password = req.body.password.trim();
      }

      // Username — sparse unique: check duplicate & set null if empty
      if (req.body.username !== undefined) {
        const trimmedUsername = req.body.username ? req.body.username.trim().toLowerCase().replace(/\s+/g, '') : '';
        if (trimmedUsername !== '') {
          const existing = await User.findOne({
            where: {
              username: trimmedUsername,
              _id: { [Op.ne]: userDoc._id }
            }
          });
          if (existing) {
            return ApiResponse.error(res, 'এই ব্যবহারকারীর নাম (Username) ইতিমধ্যে ব্যবহৃত হয়েছে', 400);
          }
          userDoc.username = trimmedUsername;
        } else {
          userDoc.username = null;
        }
      }

      // Email — sparse unique: check duplicate & set null if empty
      if (req.body.email !== undefined) {
        const trimmedEmail = req.body.email ? req.body.email.trim().toLowerCase() : '';
        if (trimmedEmail !== '') {
          const existing = await User.findOne({
            where: {
              email: trimmedEmail,
              _id: { [Op.ne]: userDoc._id }
            }
          });
          if (existing) {
            return ApiResponse.error(res, 'এই ইমেইল ঠিকানা ইতিমধ্যে অন্য কারো জন্য ব্যবহৃত হয়েছে', 400);
          }
          userDoc.email = trimmedEmail;
        } else {
          userDoc.email = null;
        }
      }

      await userDoc.save();
    }

    const allowedFields = ['bloodGroup', 'status', 'photo', 'residentialStatus', 'hifzProgramType', 'department', 'maktabSubBranch', 'fatherName', 'motherName', 'village', 'postOffice', 'upazila', 'district', 'division', 'nationalIdOrBirthCertNo', 'deviceUserId'];
    await Student.ensureMaktabSubBranchColumn();
    const updates = {};
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    });

    if (req.body.customMonthlyFee !== undefined) {
      if (req.body.customMonthlyFee === '' || req.body.customMonthlyFee === null) {
        updates.customMonthlyFee = null;
      } else {
        const parsedFee = parseFloat(req.body.customMonthlyFee);
        updates.customMonthlyFee = (!isNaN(parsedFee) && parsedFee >= 0) ? parsedFee : null;
      }
    }
    if (req.body.feeDiscountNote !== undefined) {
      updates.feeDiscountNote = String(req.body.feeDiscountNote || '').trim();
    }

    // Permission check for modifying studentId and admissionNumber
    const isSuperOrCoSuper = req.user.userType === 'super_admin' || 
                             req.user.userType === 'co_super_admin' || 
                             req.user.adminRole === 'co_super_admin';
    const isAdmin = req.user.userType === 'admin' || req.user.adminRole === 'admin';
    const hasStudentUpdatePerm = req.user.permissions?.['student.update'];
    const canModifyStudentIdOrAdm = isSuperOrCoSuper || isAdmin || hasStudentUpdatePerm;

    // Student ID update & duplicate check
    if (req.body.studentId !== undefined && req.body.studentId !== null) {
      const newStudentId = req.body.studentId.toString().trim();
      if (newStudentId !== '' && newStudentId !== student.studentId) {
        if (!canModifyStudentIdOrAdm) {
          return ApiResponse.forbidden(res, 'ছাত্র আইডি পরিবর্তন করার অনুমতি শুধুমাত্র সুপার অ্যাডমিন ও অ্যাডমিনদের রয়েছে');
        }
        const existingWithId = await Student.findOne({
          where: {
            studentId: newStudentId,
            _id: { [Op.ne]: student._id }
          }
        });
        if (existingWithId) {
          return ApiResponse.error(res, 'এই ছাত্র আইডি (Student ID) ইতিমধ্যে ব্যবহৃত হয়েছে', 400);
        }
        updates.studentId = newStudentId;
      }
    }

    // Admission Number update & duplicate check
    if (req.body.admissionNumber !== undefined && req.body.admissionNumber !== null) {
      const newAdmissionNumber = req.body.admissionNumber.toString().trim();
      if (newAdmissionNumber !== '' && newAdmissionNumber !== student.admissionNumber) {
        if (!canModifyStudentIdOrAdm) {
          return ApiResponse.forbidden(res, 'ভর্তি নম্বর পরিবর্তন করার অনুমতি শুধুমাত্র সুপার অ্যাডমিন ও অ্যাডমিনদের রয়েছে');
        }
        const existingWithAdm = await Student.findOne({
          where: {
            admissionNumber: newAdmissionNumber,
            _id: { [Op.ne]: student._id }
          }
        });
        if (existingWithAdm) {
          return ApiResponse.error(res, 'এই ভর্তি নম্বর (Admission Number) ইতিমধ্যে ব্যবহৃত হয়েছে', 400);
        }
        updates.admissionNumber = newAdmissionNumber;
      }
    }

    // Date of birth: ensure empty string is never saved to MySQL DATE column
    if (req.body.dateOfBirth !== undefined) {
      updates.dateOfBirth = (req.body.dateOfBirth && typeof req.body.dateOfBirth === 'string' && req.body.dateOfBirth.trim() !== '')
        ? req.body.dateOfBirth.trim()
        : null;
    }

    if (req.body.gender !== undefined) {
      const g = req.body.gender;
      updates.gender = (g === 'female' || g === 'মহিলা') ? 'female' : 'male';
    }

    if (req.body.branchId !== undefined) {
      updates.branch = req.body.branchId || null;
    }

    // Academic enrollment updates (academicYear, classLevel, section, rollNumber)
    const { classLevelId, sectionId, academicYearId, rollNumber } = req.body;
    let curEnrId = (student.currentEnrollment && typeof student.currentEnrollment === 'object')
      ? student.currentEnrollment._id
      : student.currentEnrollment;

    if (!curEnrId) {
      const existingEnr = await StudentEnrollment.findOne({
        where: { student: student._id, enrollmentStatus: 'active' }
      });
      if (existingEnr) {
        curEnrId = existingEnr._id;
        updates.currentEnrollment = curEnrId;
      }
    }

    if (classLevelId || sectionId || academicYearId || (rollNumber !== undefined && rollNumber !== '')) {
      const enrUpdates = {};
      if (classLevelId) enrUpdates.classLevel = classLevelId;
      if (sectionId) enrUpdates.section = sectionId;
      if (academicYearId) enrUpdates.academicYear = academicYearId;
      if (rollNumber !== undefined && rollNumber !== '') enrUpdates.rollNumber = String(rollNumber);
      if (updates.branch !== undefined) enrUpdates.branch = updates.branch;
      enrUpdates.updatedBy = req.user._id;

      if (curEnrId) {
        await StudentEnrollment.update(enrUpdates, { where: { _id: curEnrId } });
      } else if (classLevelId && academicYearId) {
        const newEnrollment = await StudentEnrollment.create({
          student: student._id,
          institution: req.user.institution,
          branch: updates.branch || student.branch || req.user.branch,
          academicYear: academicYearId,
          classLevel: classLevelId,
          section: sectionId || 'ক',
          rollNumber: rollNumber ? String(rollNumber) : '1',
          startDate: new Date(),
          createdBy: req.user._id,
        });
        updates.currentEnrollment = newEnrollment._id;
      }
    } else if (updates.branch !== undefined && curEnrId) {
      await StudentEnrollment.update({ branch: updates.branch }, { where: { _id: curEnrId } });
    }

    updates.updatedBy = req.user._id;

    await Student.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });

    const rawUpdated = await Student.findById(req.params.id)
      .populate('user', '_id firstName lastName firstNameEn lastNameEn email phone photo username fullName')
      .populate('institution', 'name code')
      .populate('branch', 'name code');

    const populatedUpdated = await populateStudentEnrollments(rawUpdated);

    ApiResponse.success(res, { student: populatedUpdated }, 'ছাত্র/ছাত্রীর তথ্য আপডেট হয়েছে');
  } catch (error) {
    console.error('❌ updateStudent Error:', error);
    next(error);
  }
};

// @desc    ছাত্র মুছে ফেলুন (soft delete)
// @route   DELETE /api/v1/students/:id
exports.deleteStudent = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return ApiResponse.notFound(res, 'ছাত্র/ছাত্রী পাওয়া যায়নি');
    }

    student.isDeleted = true;
    student.status = 'inactive';
    student.deletedAt = new Date();
    await student.save();

    await StudentEnrollment.update(
      { enrollmentStatus: 'inactive', endDate: new Date() },
      { where: { student: student._id } }
    );

    // Also deactivate associated user account so they cannot log in
    if (student.user) {
      await User.update(
        { isActive: false },
        { where: { _id: student.user } }
      );
    }

    ApiResponse.success(res, null, 'ছাত্র/ছাত্রী মুছে ফেলা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    ড্যাশবোর্ডের জন্য সংক্ষিপ্ত তথ্য
// @route   GET /api/v1/students/stats
exports.getStudentStats = async (req, res, next) => {
  try {
    const filter = { isDeleted: { $ne: true } };
    if (req.user.institution) {
      filter.institution = req.user.institution;
    }

    const total = await Student.countDocuments({ ...filter });
    const active = await Student.countDocuments({ ...filter, status: 'active' });
    const inactive = await Student.countDocuments({ ...filter, status: 'inactive' });
    const graduated = await Student.countDocuments({ ...filter, status: 'graduated' });

    ApiResponse.success(res, {
      total,
      active,
      inactive,
      graduated,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    সকল শ্রেণির তালিকা
// @route   GET /api/v1/students/classes
exports.getClassLevels = async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.institution) filter.institution = req.user.institution;
    
    // Auto-seed Kitab classes if missing for this institution
    if (req.user.institution) {
      const defaultKitabClasses = [
        { name: 'উর্দু জামাত', code: 'URDU', order: 20 },
        { name: 'খুসুসি জামাত', code: 'KHUSUSI', order: 21 },
        { name: 'তাইসীর জামাত', code: 'TAISEER', order: 22 },
        { name: 'মিযান মুনশায়িব জামাত', code: 'MIZAN', order: 23 },
        { name: 'নাহবেমীর জামাত', code: 'NAHWEEMIR', order: 24 },
        { name: 'হেদায়াতুন্নাহু জামাত', code: 'HEDAYATUNNAHU', order: 25 },
        { name: 'কাফিয়া জামাত', code: 'KAFIA', order: 26 },
        { name: 'শরহে জামি জামাত', code: 'SHARHE_JAMI', order: 27 },
        { name: 'শরহে বেকায়া জামাত', code: 'SHARHE_BEKAYA', order: 28 },
        { name: 'জালালাইন জামাত', code: 'JALALAIN', order: 29 },
        { name: 'মিশকাত জামাত', code: 'MISHKAT', order: 30 },
        { name: 'দাওরায়ে হাদিস জামাত (তাকমিল)', code: 'DAWRA_HADITH', order: 31 },
        { name: 'ইফতা জামাত', code: 'IFTA', order: 32 }
      ];
      for (const kc of defaultKitabClasses) {
        const exists = await ClassLevel.findOne({
          where: { institution: req.user.institution, name: kc.name }
        });
        if (!exists) {
          await ClassLevel.create({
            institution: req.user.institution,
            name: kc.name,
            code: kc.code,
            order: kc.order
          }).catch(() => {});
        }
      }
    }

    const classes = await ClassLevel.find(filter).sort({ order: 1 });
    ApiResponse.success(res, { classes });
  } catch (error) {
    next(error);
  }
};

// @desc    নতুন শ্রেণি তৈরি
// @route   POST /api/v1/students/classes
exports.createClassLevel = async (req, res, next) => {
  try {
    await Student.ensureMaktabSubBranchColumn();
    const { name, code, order } = req.body;
    if (!name || !code) {
      return ApiResponse.error(res, 'শ্রেণির নাম এবং কোড আবশ্যক', 400);
    }
    const classLevel = await ClassLevel.create({
      institution: req.user.institution,
      name,
      code,
      order: order || 0
    });
    ApiResponse.created(res, { classLevel }, 'শ্রেণি সফলভাবে তৈরি করা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    শ্রেণি আপডেট
// @route   PATCH /api/v1/students/classes/:id
exports.updateClassLevel = async (req, res, next) => {
  try {
    const classLevel = await ClassLevel.findOneAndUpdate(
      { _id: req.params.id, institution: req.user.institution },
      req.body,
      { new: true, runValidators: true }
    );
    if (!classLevel) {
      return ApiResponse.notFound(res, 'শ্রেণি পাওয়া যায়নি');
    }
    ApiResponse.success(res, { classLevel }, 'শ্রেণি সফলভাবে আপডেট করা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    শ্রেণি মুছে ফেলা
// @route   DELETE /api/v1/students/classes/:id
exports.deleteClassLevel = async (req, res, next) => {
  try {
    const classLevel = await ClassLevel.findOneAndDelete({
      _id: req.params.id,
      institution: req.user.institution
    });
    if (!classLevel) {
      return ApiResponse.notFound(res, 'শ্রেণি পাওয়া যায়নি');
    }
    // Also remove references to this class level from all subjects
    await Subject.updateMany(
      { institution: req.user.institution },
      { $pull: { classLevels: req.params.id } }
    );
    ApiResponse.success(res, null, 'শ্রেণি সফলভাবে মুছে ফেলা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    সকল সেকশনের তালিকা
// @route   GET /api/v1/students/sections
exports.getSections = async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.institution) filter.institution = req.user.institution;
    if (req.query.classLevel) filter.classLevel = req.query.classLevel;

    const sections = await Section.find(filter).populate('classLevel', 'name');
    ApiResponse.success(res, { sections });
  } catch (error) {
    next(error);
  }
};

// @desc    সকল বিষয়ের তালিকা
// @route   GET /api/v1/students/subjects
exports.getSubjects = async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.institution) filter.institution = req.user.institution;

    const subjects = await Subject.find(filter);
    
    let filteredSubjects = subjects;
    if (req.query.classLevel) {
      const targetClassLevel = String(req.query.classLevel).trim();
      filteredSubjects = subjects.filter(sub => {
        let list = sub.classLevels;
        if (typeof list === 'string') {
          try { list = JSON.parse(list); } catch(_) { list = []; }
        }
        if (!Array.isArray(list) || list.length === 0) {
          return false; // Strict: only assigned subjects for this classLevel
        }
        return list.some(item => {
          if (!item) return false;
          if (typeof item === 'object') {
            return String(item._id) === targetClassLevel || String(item.name) === targetClassLevel;
          }
          return String(item) === targetClassLevel;
        });
      });
    }

    const populatedSubjects = await Promise.all(filteredSubjects.map(async (sub) => {
      const subObj = sub.toJSON();
      let list = subObj.classLevels;
      if (typeof list === 'string') {
        try { list = JSON.parse(list); } catch(_) { list = []; }
      }
      if (Array.isArray(list) && list.length > 0) {
        const ClassLevel = require('../models/ClassLevel');
        const classes = await ClassLevel.findAll({
          where: { _id: list }
        });
        subObj.classLevels_populated = classes.map(c => ({ _id: c._id, name: c.name, code: c.code }));
        subObj.classLevels = subObj.classLevels_populated;
      } else {
        subObj.classLevels_populated = [];
        subObj.classLevels = [];
      }
      return subObj;
    }));

    ApiResponse.success(res, { subjects: populatedSubjects });
  } catch (error) {
    next(error);
  }
};

// @desc    নতুন বিষয় তৈরি
// @route   POST /api/v1/students/subjects
exports.createSubject = async (req, res, next) => {
  try {
    await Student.ensureMaktabSubBranchColumn();
    const { name, code, subjectType, isHifzSubject, classLevels, totalMarks } = req.body;

    if (!name) {
      return ApiResponse.error(res, 'বিষয়ের নাম আবশ্যক', 400);
    }

    const parsedTotalMarks = totalMarks !== undefined && totalMarks !== null && totalMarks !== '' 
      ? parseFloat(totalMarks) 
      : 100;

    const subject = await Subject.create({
      institution: req.user.institution,
      name,
      code,
      subjectType: subjectType || 'mandatory',
      isHifzSubject: !!isHifzSubject,
      totalMarks: isNaN(parsedTotalMarks) ? 100 : parsedTotalMarks,
      classLevels: classLevels || [],
    });

    ApiResponse.created(res, { subject }, 'বিষয় সফলভাবে তৈরি হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    বিষয় আপডেট
// @route   PATCH /api/v1/students/subjects/:id
exports.updateSubject = async (req, res, next) => {
  try {
    const subject = await Subject.findOne({
      where: { _id: req.params.id, institution: req.user.institution }
    });

    if (!subject) {
      return ApiResponse.notFound(res, 'বিষয় পাওয়া যায়নি');
    }

    await subject.update(req.body);

    ApiResponse.success(res, { subject }, 'বিষয় সফলভাবে আপডেট করা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    বিষয় মুছে ফেলা
// @route   DELETE /api/v1/students/subjects/:id
exports.deleteSubject = async (req, res, next) => {
  try {
    const subject = await Subject.findOne({
      where: { _id: req.params.id, institution: req.user.institution }
    });

    if (!subject) {
      return ApiResponse.notFound(res, 'বিষয় পাওয়া যায়নি');
    }

    await subject.destroy();

    ApiResponse.success(res, null, 'বিষয় সফলভাবে মুছে ফেলা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    সকল শিক্ষাবর্ষের তালিকা
// @route   GET /api/v1/students/academic-years
exports.getAcademicYears = async (req, res, next) => {
  try {
    const AcademicYear = require('../models/AcademicYear');
    const academicYears = await AcademicYear.find({ institution: req.user.institution }).sort({ startDate: -1 });
    ApiResponse.success(res, { academicYears });
  } catch (error) {
    next(error);
  }
};

// @desc    নতুন শিক্ষাবর্ষ তৈরি
// @route   POST /api/v1/students/academic-years
exports.createAcademicYear = async (req, res, next) => {
  try {
    const AcademicYear = require('../models/AcademicYear');
    const { name, startDate, endDate, isCurrent } = req.body;
    if (!name || !startDate || !endDate) {
      return ApiResponse.error(res, 'শিক্ষাবর্ষের নাম, শুরু এবং শেষের তারিখ আবশ্যক', 400);
    }

    if (isCurrent) {
      await AcademicYear.updateMany(
        { institution: req.user.institution },
        { isCurrent: false }
      );
    }

    const academicYear = await AcademicYear.create({
      name,
      startDate,
      endDate,
      isCurrent: !!isCurrent,
      institution: req.user.institution,
      isActive: true
    });

    ApiResponse.created(res, { academicYear }, 'শিক্ষাবর্ষ সফলভাবে তৈরি করা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    শিক্ষাবর্ষ আপডেট
// @route   PATCH /api/v1/students/academic-years/:id
exports.updateAcademicYear = async (req, res, next) => {
  try {
    const AcademicYear = require('../models/AcademicYear');
    const { name, startDate, endDate, isCurrent, isActive } = req.body;
    const academicYear = await AcademicYear.findById(req.params.id);

    if (!academicYear) {
      return ApiResponse.notFound(res, 'শিক্ষাবর্ষ পাওয়া যায়নি');
    }

    if (isCurrent) {
      await AcademicYear.updateMany(
        { institution: req.user.institution },
        { isCurrent: false }
      );
    }

    if (name !== undefined) academicYear.name = name;
    if (startDate !== undefined) academicYear.startDate = startDate;
    if (endDate !== undefined) academicYear.endDate = endDate;
    if (isCurrent !== undefined) academicYear.isCurrent = !!isCurrent;
    if (isActive !== undefined) academicYear.isActive = !!isActive;

    await academicYear.save();

    ApiResponse.success(res, { academicYear }, 'শিক্ষাবর্ষ সফলভাবে আপডেট করা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    Hook to delete academic year
// @route   DELETE /api/v1/students/academic-years/:id
exports.deleteAcademicYear = async (req, res, next) => {
  try {
    const AcademicYear = require('../models/AcademicYear');
    const academicYear = await AcademicYear.findById(req.params.id);

    if (!academicYear) {
      return ApiResponse.notFound(res, 'শিক্ষাবর্ষ পাওয়া যায়নি');
    }

    await academicYear.deleteOne();
    ApiResponse.success(res, null, 'শিক্ষাবর্ষ সফলভাবে মুছে ফেলা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    উত্তীর্ণকরণের সম্ভাব্য ছাত্র/ছাত্রীর তালিকা (উইথ মার্কস)
// @route   GET /api/v1/students/promotion-candidates
exports.getPromotionCandidates = async (req, res, next) => {
  try {
    const MarkEntry = require('../models/MarkEntry');
    const { academicYear, classLevel, section, branch, department, maktabSubBranch, residentialStatus, examId } = req.query;

    if (!academicYear || !classLevel) {
      return ApiResponse.error(res, 'শিক্ষাবর্ষ এবং শ্রেণি ফিল্টার আবশ্যক', 400);
    }

    const enrollmentFilter = {
      institution: req.user.institution,
      academicYear,
      classLevel,
      enrollmentStatus: 'active'
    };
    if (section && section !== 'all') {
      enrollmentFilter.section = section;
    }
    if (branch && branch !== 'all') {
      enrollmentFilter.branch = branch;
    }

    // 1. Find all active enrollments for this class & year
    const enrollments = await StudentEnrollment.findAll({
      where: enrollmentFilter,
      order: [['rollNumber', 'ASC']]
    });

    if (!enrollments || enrollments.length === 0) {
      return ApiResponse.success(res, { candidates: [] });
    }

    const studentIds = enrollments.map(e => e.student).filter(Boolean);
    const enrollmentMap = new Map();
    enrollments.forEach(e => {
      const eVal = typeof e.toJSON === 'function' ? e.toJSON() : e;
      if (eVal.student) {
        enrollmentMap.set(String(eVal.student), eVal);
      }
    });

    // 2. Load all active, non-deleted students with populated user details
    const studentQueryFilter = {
      _id: { $in: studentIds },
      isDeleted: { $ne: true },
      status: 'active'
    };
    if (department && department !== 'all') {
      studentQueryFilter.department = department;
    }
    if (maktabSubBranch && maktabSubBranch !== 'all') {
      studentQueryFilter.maktabSubBranch = maktabSubBranch.trim();
    }
    if (residentialStatus && residentialStatus !== 'all') {
      studentQueryFilter.residentialStatus = residentialStatus;
    }
    if (branch && branch !== 'all') {
      studentQueryFilter.branch = branch;
    }

    const students = await Student.find(studentQueryFilter).populate('user', 'firstName lastName firstNameEn lastNameEn email phone username fullName');

    // 3. Load mark entries for these students (scoped to chosen examId if specified)
    let allMarks = [];
    try {
      if (examId && examId !== 'all') {
        if (examId === 'annual_combined') {
          // Combined Term 1 + Term 2 + Term 3
          const Exam = require('../models/Exam');
          const termExams = await Exam.find({
            institution: req.user.institution,
            classLevel,
            examCategory: 'term_exam'
          });
          const termExamIds = termExams.map(e => e._id);
          allMarks = await MarkEntry.find({
            student: { $in: studentIds },
            exam: { $in: termExamIds }
          });
        } else {
          allMarks = await MarkEntry.find({
            student: { $in: studentIds },
            exam: examId
          });
        }
      } else {
        allMarks = await MarkEntry.find({
          student: { $in: studentIds },
          academicYear: academicYear
        });
      }
    } catch (_) {}

    // Group marks by student
    const marksByStudent = new Map();
    allMarks.forEach(m => {
      const mVal = typeof m.toJSON === 'function' ? m.toJSON() : m;
      const sId = String(mVal.student);
      if (!marksByStudent.has(sId)) {
        marksByStudent.set(sId, []);
      }
      marksByStudent.get(sId).push(mVal);
    });

    // 4. Construct candidates (skip deleted, inactive, or missing users)
    const candidates = students.map(s => {
      const sVal = typeof s.toJSON === 'function' ? s.toJSON() : s;
      if (sVal.isDeleted || sVal.status !== 'active' || !sVal.user) return null;
      const sId = String(sVal._id);
      const enr = enrollmentMap.get(sId);
      if (!enr) return null;

      const marks = marksByStudent.get(sId) || [];
      let totalObtained = 0;
      let totalMarks = 0;
      marks.forEach(m => {
        totalObtained += Number(m.marksObtained) || 0;
        totalMarks += Number(m.totalMarks) || 0;
      });

      const avgPercentage = totalMarks > 0 ? Math.round((totalObtained / totalMarks) * 100) : null;

      const userObj = sVal.user && typeof sVal.user === 'object' ? sVal.user : {};
      const name = userObj.fullName || 
                   `${userObj.firstName || ''} ${userObj.lastName || ''}`.trim() || 
                   sVal.studentId || 
                   'শিক্ষার্থী';

      return {
        studentId: sVal._id,
        name,
        email: userObj.email || '',
        admissionNumber: sVal.admissionNumber || sVal.studentId || '',
        rollNumber: enr.rollNumber || '',
        enrollmentId: enr._id,
        branch: sVal.branch || enr.branch || '',
        department: sVal.department || '',
        residentialStatus: sVal.residentialStatus || 'non-residential',
        totalObtained,
        totalMarks,
        avgPercentage,
        marksCount: marks.length
      };
    }).filter(Boolean);

    // Sort candidates numerically by rollNumber
    candidates.sort((a, b) => (parseInt(a.rollNumber) || 999) - (parseInt(b.rollNumber) || 999));

    ApiResponse.success(res, { candidates });
  } catch (error) {
    console.error('getPromotionCandidates error:', error);
    next(error);
  }
};

// @desc    ছাত্র/ছাত্রীদের শ্রেণি উত্তীর্ণ (Batch Promote) করুন
// @route   POST /api/v1/students/promote
exports.promoteStudents = async (req, res, next) => {
  try {
    await Student.ensureMaktabSubBranchColumn();
    const { 
      promotions, 
      destClassLevelId, 
      destSectionId, 
      destAcademicYearId, 
      destBranchId, 
      destDepartment, 
      destMaktabSubBranch,
      destResidentialStatus, 
      actionType 
    } = req.body;

    if (!promotions || !Array.isArray(promotions) || promotions.length === 0) {
      return ApiResponse.error(res, 'শিক্ষার্থী নির্বাচন আবশ্যক', 400);
    }

    // সমাপনী গ্র্যাজুয়েশন (Batch Graduate / Passed Out)
    if (actionType === 'graduate') {
      const gradCount = promotions.length;
      for (const p of promotions) {
        const { studentId, enrollmentId } = p;
        if (enrollmentId) {
          await StudentEnrollment.findByIdAndUpdate(enrollmentId, {
            enrollmentStatus: 'graduated',
            endDate: new Date(),
            updatedBy: req.user._id
          });
        }
        await Student.findByIdAndUpdate(studentId, {
          status: 'graduated'
        });
      }
      return ApiResponse.success(res, null, `${gradCount} জন শিক্ষার্থীকে সফলভাবে সমাপনী স্নাতক (Graduated) করা হয়েছে`);
    }

    if (!destClassLevelId || !destSectionId || !destAcademicYearId) {
      return ApiResponse.error(res, 'গন্তব্য শিক্ষাবর্ষ, শ্রেণি এবং সেকশন আবশ্যক', 400);
    }

    const promotedCount = promotions.length;

    // Run in a sequential loop
    for (const p of promotions) {
      const { studentId, enrollmentId, rollNumber } = p;

      // 1. Update old active enrollment
      await StudentEnrollment.findByIdAndUpdate(enrollmentId, {
        enrollmentStatus: 'promoted',
        endDate: new Date(),
        updatedBy: req.user._id
      });

      const effectiveBranchId = p.destBranchId || destBranchId || req.user.branch || null;
      const effectiveDepartment = p.destDepartment || destDepartment;
      const effectiveResidential = p.destResidentialStatus || destResidentialStatus;

      // 2. Create new active enrollment
      const newEnrollment = await StudentEnrollment.create({
        student: studentId,
        institution: req.user.institution,
        branch: effectiveBranchId,
        academicYear: destAcademicYearId,
        classLevel: destClassLevelId,
        section: destSectionId,
        rollNumber: String(rollNumber),
        enrollmentStatus: 'active',
        startDate: new Date(),
        createdBy: req.user._id
      });

      // 3. Update Student currentEnrollment & profile fields if changed
      const studentUpdates = {
        currentEnrollment: newEnrollment._id
      };
      if (effectiveBranchId) studentUpdates.branch = effectiveBranchId;
      if (effectiveDepartment) studentUpdates.department = effectiveDepartment;
      if (destMaktabSubBranch !== undefined && destMaktabSubBranch !== '') {
        studentUpdates.maktabSubBranch = destMaktabSubBranch;
      } else if (effectiveDepartment && !String(effectiveDepartment).includes('মক্তব')) {
        studentUpdates.maktabSubBranch = '';
      }
      if (effectiveResidential) studentUpdates.residentialStatus = effectiveResidential;

      await Student.findByIdAndUpdate(studentId, studentUpdates);
    }

    ApiResponse.success(res, null, `${promotedCount} জন শিক্ষার্থীকে সফলভাবে উত্তীর্ণ (Promote) করা হয়েছে`);
  } catch (error) {
    next(error);
  }
};

// @desc    পরবর্তী রোল নম্বর পান
// @route   GET /api/v1/students/next-roll
exports.getNextRollNumber = async (req, res, next) => {
  try {
    await Student.ensureMaktabSubBranchColumn();
    const { classLevelId, sectionId, academicYearId } = req.query;
    if (!classLevelId || !sectionId) {
      return ApiResponse.error(res, 'শ্রেণি এবং সেকশন আইডি আবশ্যক', 400);
    }

    let finalAcademicYearId = academicYearId;
    if (!finalAcademicYearId) {
      const AcademicYear = require('../models/AcademicYear');
      const activeYear = await AcademicYear.findOne({
        institution: req.user.institution,
        isCurrent: true
      });
      if (activeYear) {
        finalAcademicYearId = activeYear._id;
      }
    }

    if (!finalAcademicYearId) {
      return ApiResponse.success(res, { nextRollNumber: 1 });
    }

    const enrollments = await StudentEnrollment.find({
      institution: req.user.institution,
      academicYear: finalAcademicYearId,
      classLevel: classLevelId,
      section: sectionId,
    }).select('rollNumber');

    let maxRoll = 0;
    enrollments.forEach(e => {
      const num = parseInt(e.rollNumber, 10);
      if (!isNaN(num) && num > maxRoll) {
        maxRoll = num;
      }
    });

    ApiResponse.success(res, { nextRollNumber: maxRoll + 1 });
  } catch (error) {
    next(error);
  }
};

// @desc    পরবর্তী ছাত্র/ছাত্রী আইডি এবং ভর্তি নম্বর পান (ছাত্র: ANB2026*, ছাত্রী: ANG2026*)
// @route   GET /api/v1/students/next-student-id
exports.getNextStudentId = async (req, res, next) => {
  try {
    await Student.ensureMaktabSubBranchColumn();
    const { gender } = req.query;
    const isFemale = (gender === 'female' || gender === 'মহিলা');
    const currentYear = new Date().getFullYear();
    const idPrefix = isFemale ? `ANG${currentYear}` : `ANB${currentYear}`;

    // 1. Next Student ID (যৌথ সিরিয়াল: ANB${year}1, ANG${year}2 ইত্যাদি)
    const existingStudents = await Student.findAll({
      where: {
        institution: req.user.institution,
        [Op.or]: [
          { studentId: { [Op.like]: `ANB${currentYear}%` } },
          { studentId: { [Op.like]: `ANG${currentYear}%` } }
        ]
      },
      attributes: ['studentId']
    });

    let maxIdNum = 0;
    const regex = new RegExp(`^AN[BG]${currentYear}(\\d+)$`);
    existingStudents.forEach(s => {
      const match = s.studentId ? s.studentId.match(regex) : null;
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxIdNum) maxIdNum = num;
      }
    });

    let nextIdNum = maxIdNum + 1;
    let candidateId = `${idPrefix}${nextIdNum}`;
    while (await Student.findOne({ where: { studentId: candidateId } })) {
      nextIdNum++;
      candidateId = `${idPrefix}${nextIdNum}`;
    }

    // 2. Next Admission Number (ADM-2026-10001...)
    const admPrefix = `ADM-${currentYear}-`;
    const existingAdms = await Student.findAll({
      where: {
        institution: req.user.institution,
        admissionNumber: { [Op.like]: `${admPrefix}%` }
      },
      attributes: ['admissionNumber']
    });

    let maxAdm = 10000;
    existingAdms.forEach(s => {
      const match = s.admissionNumber ? s.admissionNumber.match(new RegExp(`^${admPrefix}(\\d+)$`)) : null;
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxAdm) maxAdm = num;
      }
    });

    let nextAdm = maxAdm + 1;
    let candidateAdm = `${admPrefix}${nextAdm}`;
    while (await Student.findOne({ where: { admissionNumber: candidateAdm } })) {
      nextAdm++;
      candidateAdm = `${admPrefix}${nextAdm}`;
    }

    ApiResponse.success(res, {
      nextStudentId: candidateId,
      nextAdmissionNumber: candidateAdm,
      prefix: idPrefix,
      year: currentYear
    });
  } catch (error) {
    next(error);
  }
};

// @desc    সকল শাখার তালিকা (বালক, বালিকা, নুরানী ইত্যাদি)
// @route   GET /api/v1/students/branches
exports.getBranches = async (req, res, next) => {
  try {
    const Branch = require('../models/Branch');
    
    // Seed default branches if they don't exist for this institution
    const defaultBranchNames = [
      { name: 'বালক শাখা', code: 'BOYS' },
      { name: 'বালিকা শাখা', code: 'GIRLS' },
      { name: 'নুরানী শাখা', code: 'NOORANI' },
      { name: 'বালক শাখা + নুরানী', code: 'BOYS_NOORANI' },
      { name: 'বালিকা শাখা + নুরানী', code: 'GIRLS_NOORANI' },
      { name: 'বালক শাখা (কিতাব বিভাগ)', code: 'BOYS_KITAB' },
      { name: 'বালিকা শাখা (কিতাব বিভাগ)', code: 'GIRLS_KITAB' }
    ];

    let branches = await Branch.find({ institution: req.user.institution });

    let seededAny = false;
    for (const d of defaultBranchNames) {
      const exists = branches.find(b => b.code === d.code || b.name === d.name);
      if (!exists) {
        await Branch.create({
          institution: req.user.institution,
          name: d.name,
          code: d.code,
          isActive: true
        });
        seededAny = true;
      }
    }

    if (seededAny) {
      branches = await Branch.find({ institution: req.user.institution });
    }

    // Filter out deprecated 'হিফজ শাখা' so it doesn't appear in dropdowns
    const activeBranches = branches.filter(b => b.name !== 'হিফজ শাখা');

    ApiResponse.success(res, { branches: activeBranches });
  } catch (error) {
    next(error);
  }
};

// @desc    শ্রেণি ভিত্তিক বিষয়ের ব্যাচ আপডেট
// @route   POST /api/v1/students/class-subjects
exports.updateClassSubjects = async (req, res, next) => {
  try {
    await Student.ensureMaktabSubBranchColumn();
    const { classLevelId, subjectIds } = req.body;

    if (!classLevelId || !Array.isArray(subjectIds)) {
      return ApiResponse.error(res, 'শ্রেণি আইডি এবং বিষয়ের তালিকা আবশ্যক', 400);
    }

    // 1. Remove this classLevelId from all subjects
    await Subject.updateMany(
      { institution: req.user.institution },
      { $pull: { classLevels: classLevelId } }
    );

    // 2. Add this classLevelId to all selected subjects
    if (subjectIds.length > 0) {
      await Subject.updateMany(
        { _id: { $in: subjectIds }, institution: req.user.institution },
        { $addToSet: { classLevels: classLevelId } }
      );
    }

    ApiResponse.success(res, null, 'শ্রেণি ভিত্তিক বিষয় সফলভাবে আপডেট করা হয়েছে');
  } catch (error) {
    next(error);
  }
};

// @desc    ছাত্র/ছাত্রীর পাসওয়ার্ড দেখুন (শুধুমাত্র সুপার অ্যাডমিন, কো-সুপার অ্যাডমিন ও অ্যাডমিন)
// @route   GET /api/v1/students/:id/show-password
exports.getStudentPassword = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return ApiResponse.notFound(res, 'ছাত্র/ছাত্রী পাওয়া যায়নি');
    }

    const userId = student.user && typeof student.user === 'object' ? student.user._id : student.user;
    const user = await User.findOne({ where: { _id: userId } });
    if (!user) {
      return ApiResponse.notFound(res, 'ব্যবহারকারী অ্যাকাউন্ট পাওয়া যায়নি');
    }

    const plainPassword = user.plainPassword || '';
    ApiResponse.success(res, {
      plainPassword,
      userId: user._id,
      username: user.username,
      studentId: student.studentId
    });
  } catch (error) {
    next(error);
  }
};

// @desc    ছাত্র/ছাত্রীর প্রোফাইল ছবি পরিবর্তন করুন
// @route   PATCH /api/v1/students/:id/photo
exports.updateStudentPhoto = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return ApiResponse.notFound(res, 'ছাত্র/ছাত্রী পাওয়া যায়নি');
    }

    const { photo } = req.body;
    if (photo === undefined) {
      return ApiResponse.error(res, 'ছবির তথ্য প্রদান করুন', 400);
    }

    const userId = (student.user && typeof student.user === 'object') ? student.user._id : student.user;
    if (userId) {
      const userDoc = await User.findById(userId);
      if (userDoc) {
        userDoc.photo = photo || '';
        await userDoc.save();
      }
    }

    await Student.findByIdAndUpdate(req.params.id, {
      photo: photo || '',
      updatedBy: req.user._id
    });

    ApiResponse.success(res, { photo: photo || '' }, 'শিক্ষার্থীর প্রোফাইল ছবি সফলভাবে পরিবর্তন হয়েছে');
  } catch (error) {
    console.error('❌ updateStudentPhoto Error:', error);
    next(error);
  }
};

