require('dotenv').config();
process.env.TZ = 'Asia/Dhaka';
const express = require('express');
const cors = require('cors');
const db = require('./config/db');
const errorHandler = require('./middleware/errorHandler');

// Register models
require('./models/Institution');
require('./models/Branch');
require('./models/AcademicYear');
require('./models/ClassLevel');
require('./models/Section');
require('./models/User');
require('./models/Student');
require('./models/StudentEnrollment');
require('./models/Teacher');
require('./models/Guardian');
require('./models/Subject');
require('./models/StudentAttendance');
require('./models/AssemblyAttendance');
require('./models/Homework');
require('./models/HomeworkSubmission');
require('./models/RolePermission');

require('./models/Exam');
require('./models/ExamRoutine');
require('./models/MarkEntry');
require('./models/HifzDailyProgress');

require('./models/Invoice');
require('./models/Payment');
require('./models/Notice');
require('./models/PushSubscription');
require('./models/TeacherAttendance');
require('./models/BiometricDevice');
require('./models/DeviceCommand');
require('./models/Book');
require('./models/Hostel');
require('./models/IncomeCategory');
require('./models/Income');
require('./models/Account');
require('./models/JournalEntry');
require('./models/Voucher');
require('./models/QurbaniSkin');
require('./models/FundTransfer');
require('./models/SalaryPayment');
require('./models/TransferCertificate');
require('./models/Testimonial');
require('./models/HifzExamResult');
require('./models/ManualFeeChecklist');
require('./models/ManualFeeChecklistAccess');
require('./models/StudentPhoneAccess');
require('./models/InfrastructureExpiry');
require('./models/PopupAnnouncement');
require('./models/PopupSetting');


const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const studentRoutes = require('./routes/students');
const teacherRoutes = require('./routes/teachers');
const guardianRoutes = require('./routes/guardians');
const attendanceRoutes = require('./routes/attendance');
const assemblyAttendanceRoutes = require('./routes/assemblyAttendance');
const homeworkRoutes = require('./routes/homework');
const examRoutes = require('./routes/exams');
const hifzRoutes = require('./routes/hifz');
const financeRoutes = require('./routes/finance');
const incomeRoutes = require('./routes/income');
const accountingRoutes = require('./routes/accounting');
const voucherRoutes = require('./routes/voucher');
const noticeRoutes = require('./routes/notices');
const pushRoutes = require('./routes/push');
const rolePermissionRoutes = require('./routes/rolePermission');
const reportRoutes = require('./routes/reports');
const bookRoutes = require('./routes/books');
const hostelRoutes = require('./routes/hostel');
const dashboardRoutes = require('./routes/dashboard');
const auditLogRoutes = require('./routes/auditLog');
const madrasahRoutes = require('./routes/madrasah');
const searchRoutes = require('./routes/search');
const salaryRoutes = require('./routes/salary');
const academicRoutes = require('./routes/academics');
const teacherSubjectAssignmentRoutes = require('./routes/teacherSubjectAssignments');
const transferCertificateRoutes = require('./routes/transferCertificates');
const testimonialRoutes = require('./routes/testimonials');
const hifzResultRoutes = require('./routes/hifzResults');
const manualFeeChecklistRoutes = require('./routes/manualFeeChecklist');
const infrastructureRoutes = require('./routes/infrastructure');
const popupRoutes = require('./routes/popups');

const app = express();

// মিডলওয়্যার
app.use(cors({
  origin: (origin, callback) => {
    if (
      !origin ||
      origin.includes('annurislamicacademy.edu.bd') ||
      origin.includes('localhost') ||
      origin.includes('127.0.0.1') ||
      origin.includes('144.217.68.82')
    ) {
      callback(null, true);
    } else {
      callback(null, true); // Allow all fallback
    }
  },
  credentials: true,
}));

// RFC 7230 fix for LiteSpeed / Passenger HTTP/2 POST requests where both Transfer-Encoding and Content-Length are sent
app.use((req, res, next) => {
  if (req.headers['transfer-encoding'] && req.headers['content-length']) {
    delete req.headers['content-length'];
  }
  next();
});

// বডি পার্সার (স্ট্যান্ডার্ড JSON ও URL-encoded পূর্বে থাকতে হবে)
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ZKTeco hardware native root route support (/iclock/...) - ডিভাইসের সরাসরি যোগাযোগের জন্য raw text পার্সার
const parseRawText = express.text({ type: ['text/*', 'application/octet-stream', 'text/plain', '*/*'] });
const attendanceController = require('./controllers/attendanceController');

// Native root routes & API mapped routes
app.all('/iclock/cdata', parseRawText, attendanceController.zktecoADMSListener);
app.all('/api/v1/attendance/iclock/cdata', parseRawText, attendanceController.zktecoADMSListener);

app.all('/iclock/getrequest', parseRawText, attendanceController.zktecoADMSGetRequest);
app.all('/api/v1/attendance/iclock/getrequest', parseRawText, attendanceController.zktecoADMSGetRequest);

app.all('/iclock/devicecmd', parseRawText, attendanceController.zktecoADMSDeviceCmd);
app.all('/api/v1/attendance/iclock/devicecmd', parseRawText, attendanceController.zktecoADMSDeviceCmd);

app.all('/iclock/fdata', parseRawText, attendanceController.zktecoADMSFData);
app.all('/api/v1/attendance/iclock/fdata', parseRawText, attendanceController.zktecoADMSFData);

app.use((req, res, next) => {
  if (!req.url.startsWith('/api')) {
    req.url = '/api' + req.url;
  }
  console.log(`[REQ] ${req.method} ${req.url}`);
  next();
});

// রাউট
app.get('/api/v1/health', (req, res) => {
  res.json({ success: true, message: 'সার্ভার চালু আছে ✅', timestamp: new Date() });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/students', studentRoutes);
app.use('/api/v1/teachers', teacherRoutes);
app.use('/api/v1/guardians', guardianRoutes);
app.use('/api/v1/attendance/assembly', assemblyAttendanceRoutes);
app.use('/api/v1/attendance', attendanceRoutes);
app.use('/api/v1/homework', homeworkRoutes);
app.use('/api/v1/exams', examRoutes);
app.use('/api/v1/hifz', hifzRoutes);
app.use('/api/v1/finance', financeRoutes);
app.use('/api/v1/finance', incomeRoutes);
app.use('/api/v1/finance/incomes', incomeRoutes);
app.use('/api/v1/madrasah', madrasahRoutes);
app.use('/api/v1/accounting', accountingRoutes);
app.use('/api/v1/vouchers', voucherRoutes);
app.use('/api/v1/notices', noticeRoutes);
app.use('/api/v1/push', pushRoutes);
app.use('/api/v1/permissions', rolePermissionRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/books', bookRoutes);
app.use('/api/v1/hostels', hostelRoutes);
app.use('/api/v1/hostel', hostelRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/audit-logs', auditLogRoutes);
app.use('/api/v1/search', searchRoutes);
app.use('/api/v1/salary', salaryRoutes);
app.use('/api/v1/academics', academicRoutes);
app.use('/api/v1/teacher-subject-assignments', teacherSubjectAssignmentRoutes);
app.use('/api/v1/transfer-certificates', transferCertificateRoutes);
app.use('/api/v1/testimonials', testimonialRoutes);
app.use('/api/v1/hifz-results', hifzResultRoutes);
app.use('/api/v1/manual-fee-checklist', manualFeeChecklistRoutes);
app.use('/api/v1/infrastructure-expiry', infrastructureRoutes);
app.use('/api/v1/popups', popupRoutes);


// ৪০৪ হ্যান্ডলার
app.use((req, res) => {
  res.status(404).json({ success: false, message: `${req.originalUrl} — এই রাউট পাওয়া যায়নি` });
});

// এরর হ্যান্ডলার
app.use(errorHandler);

// সার্ভার চালু
const PORT = process.env.PORT || 5000;

const start = async () => {
  await db.connectDB();
  await require('./models/Student').ensureMaktabSubBranchColumn();
  
  // Auto-fix any usernames containing spaces on boot (runs seamlessly in background)
  const { autoFixUsernamesOnBoot } = require('./utils/autoFixUsernames');
  await autoFixUsernamesOnBoot();

  // Start Monthly Invoice Auto-Scheduler
  const { startInvoiceScheduler } = require('./utils/invoiceScheduler');
  startInvoiceScheduler();

  // Start Biometric & Attendance Cutoff Auto-Scheduler
  const { startAttendanceScheduler } = require('./utils/attendanceScheduler');
  startAttendanceScheduler();

  // Start Domain & Hosting Expiry Auto-Notifier
  const { startExpiryScheduler } = require('./utils/expiryNotifier');
  startExpiryScheduler();

  app.listen(PORT, () => {
    console.log(`🚀  সার্ভার চালু হয়েছে পোর্ট ${PORT} এ`);
    console.log(`📍 http://localhost:${PORT}/api/v1/health`);
  });
};

start();
