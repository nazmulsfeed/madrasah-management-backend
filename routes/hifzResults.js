const express = require('express');
const router = express.Router();
const hifzResultController = require('../controllers/hifzResultController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/rbac');

router.use(protect);

const allowedRoles = [
  'super_admin',
  'co_super_admin',
  'admin',
  'principal',
  'vice_principal',
  'teacher',
  'hifz_teacher',
  'exam.manage',
  'hifz.manage',
];

router.get('/sheet', authorize(...allowedRoles), hifzResultController.getHifzResultSheet);
router.post('/bulk-save', authorize(...allowedRoles), hifzResultController.bulkSaveHifzResults);
router.patch('/assign-subbranch', authorize(...allowedRoles), hifzResultController.assignStudentSubBranch);
router.get('/student-results/:studentId?', authorize(...allowedRoles, 'student', 'guardian'), hifzResultController.getStudentHifzResults);

module.exports = router;
