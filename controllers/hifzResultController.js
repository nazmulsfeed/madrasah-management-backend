const { Op } = require('sequelize');
const sequelize = require('../config/db');
const HifzExamResult = require('../models/HifzExamResult');
const Student = require('../models/Student');
const StudentEnrollment = require('../models/StudentEnrollment');
const User = require('../models/User');
const ClassLevel = require('../models/ClassLevel');
const Branch = require('../models/Branch');
const ApiResponse = require('../utils/apiResponse');

let tableSynced = false;
const ensureHifzResultTable = async () => {
  if (tableSynced) return;
  try {
    await HifzExamResult.sync();
  } catch (err) {
    if (err?.parent?.code === 'ER_TOO_LONG_KEY' || String(err?.message || '').includes('too long')) {
      // পূর্ববর্তী অংশিক টেবিলে VARCHAR(255) কলাম থাকলে সেগুলো ছোট করে ইনডেক্স তৈরি করা হবে
      await sequelize.query(`
        ALTER TABLE hifz_exam_results
          MODIFY COLUMN institution VARCHAR(64) NOT NULL,
          MODIFY COLUMN academicYear VARCHAR(20) NOT NULL DEFAULT '2026',
          MODIFY COLUMN branchType VARCHAR(20) NOT NULL,
          MODIFY COLUMN department VARCHAR(20) NOT NULL,
          MODIFY COLUMN subBranch VARCHAR(40) NOT NULL,
          MODIFY COLUMN examCategory VARCHAR(30) NOT NULL,
          MODIFY COLUMN paraGroup VARCHAR(20) NOT NULL DEFAULT '',
          MODIFY COLUMN student VARCHAR(64) NOT NULL
      `);
      await HifzExamResult.sync();
    } else {
      throw err;
    }
  }
  tableSynced = true;
};

// রেফারেন্স ছবি ১ অনুযায়ী নিয়মিত হিফজ নম্বর বণ্টন (মোট ২০০)
const HIFZ_REGULAR_COLUMNS = [
  { key: 'hifz', label: 'হেফজ', max: 90 },
  { key: 'amoli_tajweed', label: 'আমলী তাজবীদ', max: 25 },
  { key: 'mukhik_tajweed', label: 'মৌখিক তাজবীদ', max: 25 },
  { key: 'masayil', label: 'মাসায়িল', max: 20 },
  { key: 'akaid', label: 'আকাঈদ', max: 15 },
  { key: 'masnun_dua_quran', label: 'মাসনুন দোয়া ও কুর.জ্ঞান', max: 15 },
  { key: 'presentation', label: 'উপস্থাপনা', max: 10 },
];

// রেফারেন্স ছবি ২ অনুযায়ী নিয়মিত নাজেরা ও মক্তব নম্বর বণ্টন (মোট ১০০)
const MAKTAB_NAJERA_REGULAR_COLUMNS = [
  { key: 'q1', label: '১ম প্রশ্ন', max: 20 },
  { key: 'q2', label: '২য় প্রশ্ন', max: 15 },
  { key: 'q3', label: '৩য় প্রশ্ন', max: 15 },
  { key: 'tajweed', label: 'তাজবীদ', max: 40 },
  { key: 'husne_ada', label: 'হুসনে আদা', max: 10 },
];

// রেফারেন্স ছবি ৩ অনুযায়ী ফাইনাল পরীক্ষার ৪টি পারা গ্রুপ (হিফজ ও নাজেরা উভয়ের জন্য)
const getFinalColumns = (department, paraGroup) => {
  const mainLabel = department === 'najera' ? 'নাজেরা' : 'হিফজ';
  if (paraGroup === '05' || paraGroup === '10_15') {
    return [
      { key: 'hifz', label: mainLabel, max: 90 },
      { key: 'amoli_tajweed', label: 'আমলী তাজবীদ', max: 25 },
      { key: 'mukhik_tajweed', label: 'মৌখিক তাজবীদ', max: 25 },
      { key: 'presentation', label: 'উপস্থাপনা', max: 10 },
    ];
  }
  if (paraGroup === '20') {
    return [
      { key: 'hifz', label: mainLabel, max: 90 },
      { key: 'amoli_tajweed', label: 'আমলী তাজবীদ', max: 25 },
      { key: 'mukhik_tajweed', label: 'মৌখিক তাজবীদ', max: 25 },
      { key: 'masnun_dua', label: 'মাসনুন দোয়া', max: 20 },
      { key: 'presentation', label: 'উপস্থাপনা', max: 10 },
    ];
  }
  // '30' (৩০ পারা গ্রুপ - মোট ২০০)
  return [
    { key: 'hifz', label: mainLabel, max: 90 },
    { key: 'amoli_tajweed', label: 'আমলী তাজবীদ', max: 25 },
    { key: 'mukhik_tajweed', label: 'মৌখিক তাজবীদ', max: 25 },
    { key: 'masayil', label: 'মাসায়িল', max: 20 },
    { key: 'akaid', label: 'আকাঈদ', max: 15 },
    { key: 'masnun_dua_quran', label: 'মাসনুন দোয়া ও কুরআনী জ্ঞান', max: 15 },
    { key: 'presentation', label: 'উপস্থাপনা', max: 10 },
  ];
};

const getSchemaForConfig = (department, examCategory, paraGroup) => {
  if (examCategory === 'final' && (department === 'hifz' || department === 'najera')) {
    const cols = getFinalColumns(department, paraGroup || '05');
    return {
      columns: cols,
      totalMax: cols.reduce((acc, c) => acc + c.max, 0),
    };
  }
  if (department === 'hifz') {
    return {
      columns: HIFZ_REGULAR_COLUMNS,
      totalMax: 200,
    };
  }
  return {
    columns: MAKTAB_NAJERA_REGULAR_COLUMNS,
    totalMax: 100,
  };
};

const normalizeSection = (sec) => String(sec || '').trim().replace('য়', 'য়').replace('য', 'য');

const matchesBranchType = (studentObj, branchName, branchType) => {
  const bn = String(branchName || '').trim();
  const gender = String(studentObj.gender || '').toLowerCase();
  if (branchType === 'balok') {
    if (bn.includes('বালিকা')) return false;
    if (bn.includes('বালক')) return true;
    return gender !== 'female';
  }
  if (branchType === 'balika') {
    if (bn.includes('বালক') && !bn.includes('বালিকা')) return false;
    if (bn.includes('বালিকা')) return true;
    return gender === 'female';
  }
  return true;
};

const matchesDepartment = (studentObj, className, department) => {
  const deptStr = `${studentObj.department || ''} ${className || ''}`.trim();
  if (department === 'hifz') {
    return deptStr.includes('হিফজ') || deptStr.includes('হেফজ');
  }
  if (department === 'najera') {
    return deptStr.includes('নাজেরা');
  }
  if (department === 'maktab') {
    return deptStr.includes('মক্তব') || deptStr.includes('আমপারা') || deptStr.includes('কায়দা') || deptStr.includes('কায়দা');
  }
  return false;
};

// GET /api/v1/hifz-results/sheet
exports.getHifzResultSheet = async (req, res, next) => {
  try {
    await ensureHifzResultTable();
    await Student.ensureMaktabSubBranchColumn();
    const institutionId = req.user.institution;
    const {
      branchType = 'balok',
      department = 'hifz',
      subBranch = 'ক',
      examCategory = 'model_test',
      paraGroup = '',
      academicYear = '2026',
    } = req.query;

    const effectiveParaGroup = examCategory === 'final' && (department === 'hifz' || department === 'najera')
      ? (paraGroup || '05')
      : '';

    const schema = getSchemaForConfig(department, examCategory, effectiveParaGroup);

    const [students, enrollments, classLevels, branches, savedResults] = await Promise.all([
      Student.findAll({
        where: {
          institution: institutionId,
          status: 'active',
          [Op.or]: [{ isDeleted: false }, { isDeleted: null }],
        },
        order: [['createdAt', 'ASC']],
      }),
      StudentEnrollment.findAll({
        where: { institution: institutionId },
        order: [['createdAt', 'DESC']],
      }),
      ClassLevel.findAll({ where: { institution: institutionId } }),
      Branch.findAll({ where: { institution: institutionId } }),
      HifzExamResult.findAll({
        where: {
          institution: institutionId,
          academicYear: String(academicYear),
          branchType,
          department,
          subBranch,
          examCategory,
          paraGroup: effectiveParaGroup,
        },
      }),
    ]);

    const userIds = [...new Set(students.map((s) => s.user).filter(Boolean))];
    const users = userIds.length > 0
      ? await User.findAll({
          where: { _id: userIds },
          attributes: ['_id', 'firstName', 'lastName', 'phone'],
        })
      : [];

    const userMap = new Map(users.map((u) => [u._id, u.toJSON()]));
    const classMap = new Map(classLevels.map((c) => [c._id, c.toJSON()]));
    const branchMap = new Map(branches.map((b) => [b._id, b.toJSON()]));

    const enrollmentById = new Map();
    const enrollmentByStudent = new Map();
    for (const enr of enrollments) {
      const e = enr.toJSON();
      enrollmentById.set(e._id, e);
      if (!enrollmentByStudent.has(e.student)) {
        enrollmentByStudent.set(e.student, e);
      } else if (e.enrollmentStatus === 'active' && enrollmentByStudent.get(e.student).enrollmentStatus !== 'active') {
        enrollmentByStudent.set(e.student, e);
      }
    }

    const resultMap = new Map();
    for (const r of savedResults) {
      const obj = r.toJSON();
      resultMap.set(obj.student, obj);
    }

    const targetSubNorm = normalizeSection(subBranch);
    const matchedRows = [];
    const departmentOtherStudents = [];

    for (const st of students) {
      const s = st.toJSON();
      const u = userMap.get(s.user) || {};
      const enr = (s.currentEnrollment && enrollmentById.get(s.currentEnrollment)) || enrollmentByStudent.get(s._id) || null;
      const cls = enr && enr.classLevel ? classMap.get(enr.classLevel) : null;
      const br = s.branch ? branchMap.get(s.branch) : null;
      const brName = br?.name || s.branch || '';

      if (!matchesBranchType(s, brName, branchType)) continue;
      if (!matchesDepartment(s, cls?.name || '', department)) continue;

      const secNorm = normalizeSection(enr?.section || '');
      const maktabSubNorm = normalizeSection(s.maktabSubBranch || '');
      // মক্তব বিভাগের ক্ষেত্রে maktabSubBranch প্রাইমারি; পুরনো ডাটার জন্য section ফলব্যাক
      const studentSubNorm = department === 'maktab'
        ? (maktabSubNorm || (['আমপারা', 'কায়দা'].includes(secNorm) ? secNorm : ''))
        : secNorm;
      const subBranchDisplay = department === 'maktab'
        ? (s.maktabSubBranch || (['আমপারা', 'কায়দা'].includes(secNorm) ? enr?.section : '') || '')
        : (enr?.section || '');
      const fullName = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || s.studentId;
      const saved = resultMap.get(s._id) || null;

      const rowObj = {
        studentId: s._id,
        studentCode: s.studentId || '',
        name: fullName,
        rollNumber: enr?.rollNumber || '',
        section: enr?.section || '',
        maktabSubBranch: s.maktabSubBranch || '',
        subBranchDisplay,
        enrollmentId: enr?._id || null,
        readingAmount: saved?.readingAmount || '',
        marks: saved?.marks || {},
        totalObtained: saved ? Number(saved.totalObtained || 0) : 0,
        totalMax: schema.totalMax,
        rank: saved?.rank || null,
        hasSavedResult: Boolean(saved),
      };

      // যদি শিক্ষার্থীর সেকশন/মক্তব উপ-শাখা ম্যাচ করে অথবা আগে থেকেই এই শীটে সেভ করা থাকে
      if (studentSubNorm === targetSubNorm || saved) {
        matchedRows.push(rowObj);
      } else {
        departmentOtherStudents.push(rowObj);
      }
    }

    // Roll/name order
    matchedRows.sort((a, b) => {
      const ra = parseInt(a.rollNumber, 10);
      const rb = parseInt(b.rollNumber, 10);
      if (!isNaN(ra) && !isNaN(rb) && ra !== rb) return ra - rb;
      return String(a.name).localeCompare(String(b.name), 'bn');
    });

    return ApiResponse.success(res, {
      schema,
      paraGroup: effectiveParaGroup,
      rows: matchedRows,
      otherStudents: departmentOtherStudents,
    }, 'হিফজ ও নাজেরা ফলাফল শিট লোড হয়েছে');
  } catch (error) {
    next(error);
  }
};

// POST /api/v1/hifz-results/bulk-save
exports.bulkSaveHifzResults = async (req, res, next) => {
  try {
    await ensureHifzResultTable();
    await Student.ensureMaktabSubBranchColumn();
    const institutionId = req.user.institution;
    const {
      branchType = 'balok',
      department = 'hifz',
      subBranch = 'ক',
      examCategory = 'model_test',
      paraGroup = '',
      academicYear = '2026',
      entries = [],
    } = req.body;

    if (!Array.isArray(entries)) {
      return ApiResponse.error(res, 'সঠিক ফলাফল তালিকা প্রদান করুন', 400);
    }

    const effectiveParaGroup = examCategory === 'final' && (department === 'hifz' || department === 'najera')
      ? (paraGroup || '05')
      : '';
    const schema = getSchemaForConfig(department, examCategory, effectiveParaGroup);

    // Compute totals & Dense Ranking (তারতীব)
    const computed = entries.map((item) => {
      const marksObj = {};
      let total = 0;
      let hasAnyMark = false;
      for (const col of schema.columns) {
        const raw = item.marks?.[col.key];
        if (raw !== '' && raw !== null && raw !== undefined && !isNaN(Number(raw))) {
          const clamped = Math.max(0, Math.min(col.max, Number(raw)));
          marksObj[col.key] = clamped;
          total += clamped;
          hasAnyMark = true;
        }
      }
      return {
        student: item.studentId,
        readingAmount: String(item.readingAmount || '').trim(),
        marksObj,
        totalObtained: total,
        hasAnyMark,
      };
    });

    const scoredSorted = [...computed]
      .filter((c) => c.hasAnyMark)
      .sort((a, b) => b.totalObtained - a.totalObtained);

    const rankByStudent = new Map();
    let currentRank = 0;
    let prevScore = null;
    for (const item of scoredSorted) {
      if (prevScore !== null && item.totalObtained === prevScore) {
        // Dense rank tie
      } else {
        currentRank += 1;
        prevScore = item.totalObtained;
      }
      rankByStudent.set(item.student, currentRank);
    }

    await sequelize.transaction(async (t) => {
      for (const item of computed) {
        const rank = rankByStudent.get(item.student) || null;
        const where = {
          institution: institutionId,
          academicYear: String(academicYear),
          branchType,
          department,
          subBranch,
          examCategory,
          paraGroup: effectiveParaGroup,
          student: item.student,
        };
        const existing = await HifzExamResult.findOne({ where, transaction: t });
        const payload = {
          ...where,
          readingAmount: item.readingAmount,
          marks: JSON.stringify(item.marksObj),
          totalObtained: item.totalObtained,
          totalMax: schema.totalMax,
          rank,
          updatedBy: req.user._id,
        };
        if (existing) {
          await existing.update(payload, { transaction: t });
        } else {
          await HifzExamResult.create(payload, { transaction: t });
        }
      }
    });

    return ApiResponse.success(res, { savedCount: computed.length }, 'নম্বর ও তারতীব সফলভাবে সংরক্ষিত হয়েছে');
  } catch (error) {
    next(error);
  }
};

// PATCH /api/v1/hifz-results/assign-subbranch
exports.assignStudentSubBranch = async (req, res, next) => {
  try {
    await Student.ensureMaktabSubBranchColumn();
    const institutionId = req.user.institution;
    const { studentId, subBranch, department } = req.body;
    if (!studentId || !subBranch) {
      return ApiResponse.error(res, 'শিক্ষার্থী ও উপ-শাখা আবশ্যক', 400);
    }
    const student = await Student.findOne({ where: { _id: studentId, institution: institutionId } });
    if (!student) {
      return ApiResponse.notFound(res, 'শিক্ষার্থী পাওয়া যায়নি');
    }

    const normSub = normalizeSection(subBranch);
    const isMaktabAssign = department === 'maktab' || ['আমপারা', 'কায়দা'].includes(normSub);

    if (isMaktabAssign) {
      await Student.update({ maktabSubBranch: subBranch }, { where: { _id: studentId, institution: institutionId } });
    } else if (student.currentEnrollment) {
      await StudentEnrollment.update({ section: subBranch }, { where: { _id: student.currentEnrollment } });
    } else {
      await StudentEnrollment.update(
        { section: subBranch },
        { where: { student: studentId, institution: institutionId, enrollmentStatus: 'active' } }
      );
    }
    return ApiResponse.success(res, null, `শিক্ষার্থীকে "${subBranch}" উপ-শাখায় যুক্ত করা হয়েছে`);
  } catch (error) {
    next(error);
  }
};

const HIFZ_EXAM_LABELS = {
  model_test: 'মডেল টেস্ট পরীক্ষা',
  term_1: '১ম সাময়িক পরীক্ষা',
  term_2: '২য় সাময়িক পরীক্ষা',
  monthly: 'মাসিক পরীক্ষা',
  weekly: 'সাপ্তাহিক পরীক্ষা',
  final: 'বার্ষিক / ফাইনাল পরীক্ষা',
};

const HIFZ_DEPT_LABELS = {
  hifz: 'হিফজ বিভাগ',
  najera: 'নাজেরা বিভাগ',
  maktab: 'মক্তব বিভাগ',
};

const HIFZ_BRANCH_LABELS = {
  balok: 'বালক শাখা',
  balika: 'বালিকা শাখা',
};

const HIFZ_PARA_LABELS = {
  '05': '০৫ পারা গ্রুপ',
  '10_15': '১০ ও ১৫ পারা গ্রুপ',
  '20': '২০ পারা গ্রুপ',
  '30': '৩০ পারা গ্রুপ',
};

// GET /api/v1/hifz-results/student-results/:studentId?
exports.getStudentHifzResults = async (req, res, next) => {
  try {
    await ensureHifzResultTable();
    await Student.ensureMaktabSubBranchColumn();

    const userType = req.user.userType;
    let targetStudentId = req.params.studentId || req.query.studentId;

    if (userType === 'student') {
      const ownStudent = await Student.findOne({ where: { user: req.user._id } });
      if (!ownStudent) {
        return ApiResponse.success(res, { results: [], department: '', maktabSubBranch: '' });
      }
      targetStudentId = ownStudent._id;
    } else if (userType === 'guardian') {
      const Guardian = require('../models/Guardian');
      const guardian = await Guardian.findOne({ where: { user: req.user._id } });
      const linked = guardian && Array.isArray(guardian.students)
        ? guardian.students.map((s) => String(s.student || s))
        : [];
      if (!targetStudentId) {
        targetStudentId = linked[0];
      } else if (!linked.includes(String(targetStudentId))) {
        return ApiResponse.forbidden(res, 'এই শিক্ষার্থীর ফলাফল দেখার অনুমতি নেই');
      }
    }

    if (!targetStudentId) {
      return ApiResponse.success(res, { results: [], department: '', maktabSubBranch: '' });
    }

    const cleanId = String(targetStudentId).trim();
    let studentDoc = await Student.findOne({
      where: {
        institution: req.user.institution,
        [Op.or]: [
          { _id: cleanId },
          { studentId: cleanId },
          { admissionNumber: cleanId },
        ],
      },
    });

    if (!studentDoc) {
      return ApiResponse.success(res, { results: [], department: '', maktabSubBranch: '' });
    }

    const studentResults = await HifzExamResult.findAll({
      where: {
        institution: req.user.institution,
        student: studentDoc._id,
      },
      order: [['academicYear', 'DESC'], ['updatedAt', 'DESC']],
    });

    if (studentResults.length === 0) {
      return ApiResponse.success(res, {
        results: [],
        department: studentDoc.department || '',
        maktabSubBranch: studentDoc.maktabSubBranch || '',
      });
    }

    const cohortCache = new Map();
    const formattedResults = [];

    for (const rRaw of studentResults) {
      const r = rRaw.toJSON();
      let parsedMarks = {};
      if (r.marks && typeof r.marks === 'object') {
        parsedMarks = r.marks;
      } else if (typeof r.marks === 'string' && r.marks.trim() !== '') {
        try {
          parsedMarks = JSON.parse(r.marks);
        } catch {
          parsedMarks = {};
        }
      }

      const schema = getSchemaForConfig(r.department, r.examCategory, r.paraGroup || '');
      const hasAnyMark = schema.columns.some(
        (col) => parsedMarks[col.key] !== '' && parsedMarks[col.key] !== null && parsedMarks[col.key] !== undefined
      );
      if (!hasAnyMark && !r.readingAmount) continue;

      const cohortKey = `${r.academicYear}|${r.branchType}|${r.department}|${r.subBranch}|${r.examCategory}|${r.paraGroup || ''}`;
      if (!cohortCache.has(cohortKey)) {
        const cohortRows = await HifzExamResult.findAll({
          where: {
            institution: req.user.institution,
            academicYear: r.academicYear,
            branchType: r.branchType,
            department: r.department,
            subBranch: r.subBranch,
            examCategory: r.examCategory,
            paraGroup: r.paraGroup || '',
          },
          attributes: ['student', 'marks', 'totalObtained'],
        });

        const scored = cohortRows
          .map((cr) => {
            const c = cr.toJSON();
            let cm = c.marks;
            if (typeof cm === 'string') {
              try { cm = JSON.parse(cm); } catch { cm = {}; }
            }
            const cHas = cm && typeof cm === 'object' && schema.columns.some(
              (col) => cm[col.key] !== '' && cm[col.key] !== null && cm[col.key] !== undefined
            );
            return cHas ? { student: c.student, totalObtained: Number(c.totalObtained || 0) } : null;
          })
          .filter(Boolean)
          .sort((a, b) => b.totalObtained - a.totalObtained);

        const rankMap = new Map();
        let rank = 0;
        let prevScore = null;
        for (const item of scored) {
          if (prevScore === null || item.totalObtained !== prevScore) {
            rank += 1;
            prevScore = item.totalObtained;
          }
          rankMap.set(item.student, rank);
        }
        cohortCache.set(cohortKey, { rankMap, totalStudents: scored.length });
      }

      const cohortInfo = cohortCache.get(cohortKey);
      const myRank = hasAnyMark ? (cohortInfo.rankMap.get(studentDoc._id) || r.rank || null) : null;

      const subjects = schema.columns.map((col) => ({
        key: col.key,
        subjectName: col.label,
        totalMarks: col.max,
        marksObtained: parsedMarks[col.key] !== undefined && parsedMarks[col.key] !== '' ? Number(parsedMarks[col.key]) : '',
      }));

      formattedResults.push({
        _id: r._id,
        academicYear: r.academicYear,
        branchType: r.branchType,
        branchLabel: HIFZ_BRANCH_LABELS[r.branchType] || r.branchType,
        department: r.department,
        departmentLabel: HIFZ_DEPT_LABELS[r.department] || r.department,
        subBranch: r.subBranch,
        examCategory: r.examCategory,
        examName: `${HIFZ_EXAM_LABELS[r.examCategory] || r.examCategory}${r.paraGroup ? ` (${HIFZ_PARA_LABELS[r.paraGroup] || r.paraGroup})` : ''}`,
        paraGroup: r.paraGroup || '',
        readingAmount: r.readingAmount || '',
        subjects,
        totalObtained: Number(r.totalObtained || 0),
        totalMax: schema.totalMax,
        rank: myRank,
        totalStudents: cohortInfo.totalStudents,
        updatedAt: r.updatedAt,
      });
    }

    return ApiResponse.success(res, {
      results: formattedResults,
      department: studentDoc.department || '',
      maktabSubBranch: studentDoc.maktabSubBranch || '',
    });
  } catch (error) {
    next(error);
  }
};
