const { Sequelize } = require('sequelize');

const sequelize = new Sequelize(
  process.env.DB_NAME || 'annurisl_madrasah',
  process.env.DB_USER || 'root',
  process.env.DB_PASSWORD || '',
  {
    host: process.env.DB_HOST || '127.0.0.1',
    port: process.env.DB_PORT || 3306,
    dialect: 'mysql',
    timezone: '+06:00', // Bangladesh Timezone (UTC+6)
    logging: false, // Set to console.log if debugging SQL queries
    dialectOptions: {
      // Required for MySQL 8.4 caching_sha2_password plugin in local dev
      allowPublicKeyRetrieval: true,
      ssl: false,
      charset: 'utf8mb4',
    },
    define: {
      timestamps: true,
      charset: 'utf8mb4',
      collate: 'utf8mb4_unicode_ci',
    },
  }
);

const mysql = require('mysql2/promise');

const connectDB = async () => {
  try {
    let dbUser = process.env.DB_USER || 'root';
    let dbPassword = process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : '';

    let targetDb = process.env.DB_NAME || 'annurisl_madrasah';

    // Helper: connect without database to auto-detect or create database
    const getAdminConnection = async () => {
      try {
        return await mysql.createConnection({
          host: process.env.DB_HOST || '127.0.0.1',
          port: parseInt(process.env.DB_PORT || '3306', 10),
          user: dbUser,
          password: dbPassword,
          allowPublicKeyRetrieval: true,
          ssl: false,
        });
      } catch (createErr) {
        if (process.env.NODE_ENV !== 'production') {
          console.log('⚠️ Primary DB user connect failed, trying fallback root user for local dev...');
          dbUser = 'root';
          dbPassword = '';
          sequelize.config.username = dbUser;
          sequelize.config.password = dbPassword;
          return await mysql.createConnection({
            host: process.env.DB_HOST || '127.0.0.1',
            port: parseInt(process.env.DB_PORT || '3306', 10),
            user: dbUser,
            password: dbPassword,
            allowPublicKeyRetrieval: true,
            ssl: false,
          });
        }
        throw createErr;
      }
    };

    const connection = await getAdminConnection();

    // Check if configured DB exists and has core tables; otherwise auto-detect
    const [configuredRows] = await connection.query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN ('users', 'students', 'institutions')`,
      [targetDb]
    );

    if (!configuredRows[0] || configuredRows[0].cnt === 0) {
      const [detectedRows] = await connection.query(
        `SELECT TABLE_SCHEMA
         FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA NOT IN ('information_schema', 'mysql', 'performance_schema', 'sys')
           AND TABLE_NAME IN ('users', 'students', 'institutions')
         GROUP BY TABLE_SCHEMA
         ORDER BY COUNT(DISTINCT TABLE_NAME) DESC
         LIMIT 1`
      );

      if (detectedRows.length > 0 && detectedRows[0].TABLE_SCHEMA) {
        targetDb = detectedRows[0].TABLE_SCHEMA;
        process.env.DB_NAME = targetDb;
        sequelize.config.database = targetDb;
        if (sequelize.connectionManager && sequelize.connectionManager.config) {
          sequelize.connectionManager.config.database = targetDb;
        }
        console.log(`🔍 Auto-detected database: ${targetDb}`);
      } else {
        await connection.query(`CREATE DATABASE IF NOT EXISTS \`${targetDb}\`;`);
      }
    }

    await connection.end();

    await sequelize.authenticate();
    console.log('✅ MySQL/Sequelize সংযুক্ত হয়েছে');

    // Immediate safe migration for baseSalary and deviceUserId before any model queries run
    try {
      await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `baseSalary` DECIMAL(12,2) NULL DEFAULT 0").catch(() => {});
      await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `deviceUserId` VARCHAR(255) NULL DEFAULT ''").catch(() => {});
      await sequelize.query("ALTER TABLE `users` ADD COLUMN `baseSalary` DECIMAL(12,2) NULL DEFAULT 0").catch(() => {});
      await sequelize.query("ALTER TABLE `students` ADD COLUMN `deviceUserId` VARCHAR(255) NULL DEFAULT ''").catch(() => {});
      await sequelize.query("ALTER TABLE `students` ADD COLUMN `postOffice` VARCHAR(255) NULL DEFAULT ''").catch(() => {});
      await sequelize.query("ALTER TABLE `students` ADD COLUMN `upazila` VARCHAR(255) NULL DEFAULT ''").catch(() => {});
      await sequelize.query("ALTER TABLE `students` ADD COLUMN `district` VARCHAR(255) NULL DEFAULT ''").catch(() => {});
      await sequelize.query("ALTER TABLE `students` ADD COLUMN `division` VARCHAR(255) NULL DEFAULT ''").catch(() => {});
      await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `teacherCutoffTime` VARCHAR(20) NULL DEFAULT '08:45'").catch(() => {});
      await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `teacherAutoAbsentEnabled` TINYINT(1) NULL DEFAULT 0").catch(() => {});
      await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `createdBy` VARCHAR(255) NULL").catch(() => {});
      await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `updatedBy` VARCHAR(255) NULL").catch(() => {});
      await sequelize.query(`
        UPDATE \`teachers\` t
        JOIN \`users\` u ON (u.institution = t.institution OR t.institution IS NULL OR t.institution = '') 
          AND (u.userType = 'super_admin' OR u.adminRole = 'super_admin' OR u.userType = 'admin')
        SET t.createdBy = u._id
        WHERE t.createdBy IS NULL OR t.createdBy = ''
      `).catch(() => {});
      await sequelize.query("CREATE TABLE IF NOT EXISTS `notice_reads` (`id` INT AUTO_INCREMENT PRIMARY KEY, `_id` CHAR(36) NOT NULL, `notice` VARCHAR(255) NOT NULL, `user` VARCHAR(255) NOT NULL, `readAt` DATETIME DEFAULT CURRENT_TIMESTAMP, `createdAt` DATETIME NOT NULL, `updatedAt` DATETIME NOT NULL, UNIQUE KEY `uniq_notice_user` (`notice`, `user`), KEY `idx_user` (`user`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci").catch(() => {});
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS \`exam_routines\` (
          \`_id\` CHAR(36) NOT NULL PRIMARY KEY,
          \`institution\` VARCHAR(255) NOT NULL,
          \`academicYear\` VARCHAR(255) NULL,
          \`exam\` VARCHAR(255) NULL,
          \`examName\` VARCHAR(255) NULL,
          \`classLevel\` VARCHAR(255) NULL,
          \`className\` VARCHAR(255) NULL,
          \`stream\` VARCHAR(50) NOT NULL DEFAULT 'all',
          \`title\` VARCHAR(255) NOT NULL,
          \`status\` VARCHAR(50) NOT NULL DEFAULT 'published',
          \`instructions\` TEXT NULL,
          \`schedule\` JSON NULL,
          \`createdBy\` VARCHAR(255) NULL,
          \`createdAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          KEY \`idx_institution\` (\`institution\`),
          KEY \`idx_exam\` (\`exam\`),
          KEY \`idx_classLevel\` (\`classLevel\`),
          KEY \`idx_stream\` (\`stream\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `).catch(() => {});
    } catch (migErr) {}

    // Wrap toJSON to handle populated mongooseCompat associations & run associations
    Object.keys(sequelize.models).forEach((modelName) => {
      const model = sequelize.models[modelName];
      
      const origToJSON = model.prototype.toJSON;
      model.prototype.toJSON = function() {
        let values;
        if (origToJSON) {
          values = origToJSON.call(this);
        } else {
          values = { ...this.get() };
        }
        Object.keys(values).forEach((key) => {
          if (key.endsWith('_populated')) {
            const origKey = key.replace('_populated', '');
            values[origKey] = values[key];
            delete values[key];
          }
        });
        return values;
      };

      if (model.associate) {
        model.associate(sequelize.models);
      }
    });

    // Collation fix already applied — skip on subsequent startups for fast boot

    // Sync database — নতুন table তৈরি করবে, existing table-এ নতুন কলাম যোগ করবে
    try {
      await sequelize.sync({ alter: true });
      console.log('✅ ডাটাবেস টেবিলগুলো সফলভাবে সিঙ্ক করা হয়েছে');
    } catch (syncErr) {
      console.error('⚠️ ডাটাবেস সিঙ্ক ব্যর্থ (সার্ভার চালু থাকবে):', syncErr.message);
    }

    // Auto-migrate newly added columns safely to users table
    try {
      const [colsFirst] = await sequelize.query("SHOW COLUMNS FROM `users` LIKE 'firstNameEn'");
      if (!colsFirst || colsFirst.length === 0) {
        await sequelize.query("ALTER TABLE `users` ADD COLUMN `firstNameEn` VARCHAR(255) NULL DEFAULT ''");
        console.log("✅ Added firstNameEn column to users table");
      }
      const [colsLast] = await sequelize.query("SHOW COLUMNS FROM `users` LIKE 'lastNameEn'");
      if (!colsLast || colsLast.length === 0) {
        await sequelize.query("ALTER TABLE `users` ADD COLUMN `lastNameEn` VARCHAR(255) NULL DEFAULT ''");
        console.log("✅ Added lastNameEn column to users table");
      }
      const [attCols] = await sequelize.query("SHOW COLUMNS FROM `studentattendances` LIKE 'branch'");
      if (!attCols || attCols.length === 0) {
        await sequelize.query("ALTER TABLE `studentattendances` ADD COLUMN `branch` VARCHAR(255) NULL DEFAULT ''");
        console.log("✅ Added branch column to studentattendances table");
      }
      const [inTimeCol] = await sequelize.query("SHOW COLUMNS FROM `studentattendances` LIKE 'inTime'");
      if (!inTimeCol || inTimeCol.length === 0) {
        await sequelize.query("ALTER TABLE `studentattendances` ADD COLUMN `inTime` VARCHAR(50) NULL DEFAULT ''");
        console.log("✅ Added inTime column to studentattendances table");
      }
      const [punchCol] = await sequelize.query("SHOW COLUMNS FROM `studentattendances` LIKE 'punchTime'");
      if (!punchCol || punchCol.length === 0) {
        await sequelize.query("ALTER TABLE `studentattendances` ADD COLUMN `punchTime` DATETIME NULL");
        console.log("✅ Added punchTime column to studentattendances table");
      }
      const [sourceCol] = await sequelize.query("SHOW COLUMNS FROM `studentattendances` LIKE 'source'");
      if (!sourceCol || sourceCol.length === 0) {
        await sequelize.query("ALTER TABLE `studentattendances` ADD COLUMN `source` VARCHAR(50) NULL DEFAULT 'manual'");
        console.log("✅ Added source column to studentattendances table");
      }
      const [devCol] = await sequelize.query("SHOW COLUMNS FROM `students` LIKE 'deviceUserId'");
      if (!devCol || devCol.length === 0) {
        await sequelize.query("ALTER TABLE `students` ADD COLUMN `deviceUserId` VARCHAR(100) NULL DEFAULT ''");
        console.log("✅ Added deviceUserId column to students table");
      }
      const [customFeeCol] = await sequelize.query("SHOW COLUMNS FROM `students` LIKE 'customMonthlyFee'");
      if (!customFeeCol || customFeeCol.length === 0) {
        await sequelize.query("ALTER TABLE `students` ADD COLUMN `customMonthlyFee` DOUBLE NULL DEFAULT NULL");
        console.log("✅ Added customMonthlyFee column to students table");
      }
      const [discountNoteCol] = await sequelize.query("SHOW COLUMNS FROM `students` LIKE 'feeDiscountNote'");
      if (!discountNoteCol || discountNoteCol.length === 0) {
        await sequelize.query("ALTER TABLE `students` ADD COLUMN `feeDiscountNote` VARCHAR(255) NULL DEFAULT ''");
        console.log("✅ Added feeDiscountNote column to students table");
      }
      const [subUserCol] = await sequelize.query("SHOW COLUMNS FROM `push_subscriptions` LIKE 'userId'");
      if (!subUserCol || subUserCol.length === 0) {
        await sequelize.query("ALTER TABLE `push_subscriptions` ADD COLUMN `userId` VARCHAR(255) NULL");
        console.log("✅ Added userId column to push_subscriptions table");
      }
      const [subStudentCol] = await sequelize.query("SHOW COLUMNS FROM `push_subscriptions` LIKE 'studentId'");
      if (!subStudentCol || subStudentCol.length === 0) {
        await sequelize.query("ALTER TABLE `push_subscriptions` ADD COLUMN `studentId` VARCHAR(255) NULL");
        console.log("✅ Added studentId column to push_subscriptions table");
      }
      const [instBranchCol] = await sequelize.query("SHOW COLUMNS FROM `institutions` LIKE 'branchName'");
      if (!instBranchCol || instBranchCol.length === 0) {
        await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `branchName` VARCHAR(255) NULL DEFAULT 'প্রধান শাখা'");
        console.log("✅ Added branchName column to institutions table");
      }
      const [instCutoffCol] = await sequelize.query("SHOW COLUMNS FROM `institutions` LIKE 'attendanceCutoffTime'");
      if (!instCutoffCol || instCutoffCol.length === 0) {
        await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `attendanceCutoffTime` VARCHAR(20) NULL DEFAULT '09:30'");
        console.log("✅ Added attendanceCutoffTime column to institutions table");
      }
      const [instAutoAbsCol] = await sequelize.query("SHOW COLUMNS FROM `institutions` LIKE 'autoAbsentEnabled'");
      if (!instAutoAbsCol || instAutoAbsCol.length === 0) {
        await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `autoAbsentEnabled` TINYINT(1) NULL DEFAULT 0");
        console.log("✅ Added autoAbsentEnabled column to institutions table");
      }
      const [instBioCol] = await sequelize.query("SHOW COLUMNS FROM `institutions` LIKE 'biometricAttendanceEnabled'");
      if (!instBioCol || instBioCol.length === 0) {
        await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `biometricAttendanceEnabled` TINYINT(1) NULL DEFAULT 0");
        console.log("✅ Added biometricAttendanceEnabled column to institutions table");
      }
      const [instPushCol] = await sequelize.query("SHOW COLUMNS FROM `institutions` LIKE 'attendancePushNotifEnabled'");
      if (!instPushCol || instPushCol.length === 0) {
        await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `attendancePushNotifEnabled` TINYINT(1) NULL DEFAULT 0");
        console.log("✅ Added attendancePushNotifEnabled column to institutions table");
      }
      const [instTestCol] = await sequelize.query("SHOW COLUMNS FROM `institutions` LIKE 'testDeviceUserId'");
      if (!instTestCol || instTestCol.length === 0) {
        await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `testDeviceUserId` VARCHAR(100) NULL DEFAULT ''");
        console.log("✅ Added testDeviceUserId column to institutions table");
      }
      const [instOutPushCol] = await sequelize.query("SHOW COLUMNS FROM `institutions` LIKE 'outTimePushEnabled'");
      if (!instOutPushCol || instOutPushCol.length === 0) {
        await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `outTimePushEnabled` TINYINT(1) NULL DEFAULT 0");
        console.log("✅ Added outTimePushEnabled column to institutions table");
      }
      const [instTimetableCol] = await sequelize.query("SHOW COLUMNS FROM `institutions` LIKE 'timetableData'");
      if (!instTimetableCol || instTimetableCol.length === 0) {
        await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `timetableData` LONGTEXT NULL");
        console.log("✅ Added timetableData column to institutions table");
      }
      const [instCalEventsCol] = await sequelize.query("SHOW COLUMNS FROM `institutions` LIKE 'academicCalendarEvents'");
      if (!instCalEventsCol || instCalEventsCol.length === 0) {
        await sequelize.query("ALTER TABLE `institutions` ADD COLUMN `academicCalendarEvents` LONGTEXT NULL");
        console.log("✅ Added academicCalendarEvents column to institutions table");
      }
      const [punchCountCol] = await sequelize.query("SHOW COLUMNS FROM `studentattendances` LIKE 'punchCount'");
      if (!punchCountCol || punchCountCol.length === 0) {
        await sequelize.query("ALTER TABLE `studentattendances` ADD COLUMN `punchCount` INT NULL DEFAULT 0");
        console.log("✅ Added punchCount column to studentattendances table");
      }
      const [punchTimesCol] = await sequelize.query("SHOW COLUMNS FROM `studentattendances` LIKE 'punchTimes'");
      if (!punchTimesCol || punchTimesCol.length === 0) {
        await sequelize.query("ALTER TABLE `studentattendances` ADD COLUMN `punchTimes` TEXT NULL");
        console.log("✅ Added punchTimes column to studentattendances table");
      }
      const [outTimeCol] = await sequelize.query("SHOW COLUMNS FROM `studentattendances` LIKE 'outTime'");
      if (!outTimeCol || outTimeCol.length === 0) {
        await sequelize.query("ALTER TABLE `studentattendances` ADD COLUMN `outTime` VARCHAR(50) NULL DEFAULT ''");
        console.log("✅ Added outTime column to studentattendances table");
      }
      const [teaDesigCol] = await sequelize.query("SHOW COLUMNS FROM `teachers` LIKE 'designation'");
      if (!teaDesigCol || teaDesigCol.length === 0) {
        await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `designation` VARCHAR(255) NULL DEFAULT ''");
        console.log("✅ Added designation column to teachers table");
      }
      const [teaBranchCol] = await sequelize.query("SHOW COLUMNS FROM `teachers` LIKE 'branch'");
      if (!teaBranchCol || teaBranchCol.length === 0) {
        await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `branch` VARCHAR(255) NULL DEFAULT ''");
        console.log("✅ Added branch column to teachers table");
      }
      const [teaSalaryCol] = await sequelize.query("SHOW COLUMNS FROM `teachers` LIKE 'baseSalary'");
      if (!teaSalaryCol || teaSalaryCol.length === 0) {
        await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `baseSalary` DECIMAL(12,2) NULL DEFAULT 0");
        console.log("✅ Added baseSalary column to teachers table");
      }
      const [userSalaryCol] = await sequelize.query("SHOW COLUMNS FROM `users` LIKE 'baseSalary'");
      if (!userSalaryCol || userSalaryCol.length === 0) {
        await sequelize.query("ALTER TABLE `users` ADD COLUMN `baseSalary` DECIMAL(12,2) NULL DEFAULT 0");
        console.log("✅ Added baseSalary column to users table");
      }
      const [stuSyncCol] = await sequelize.query("SHOW COLUMNS FROM `students` LIKE 'deviceSyncStatus'");
      if (!stuSyncCol || stuSyncCol.length === 0) {
        await sequelize.query("ALTER TABLE `students` ADD COLUMN `deviceSyncStatus` VARCHAR(50) NULL DEFAULT 'not_uploaded'");
        console.log("✅ Added deviceSyncStatus column to students table");
      }
      const [stuLastSyncCol] = await sequelize.query("SHOW COLUMNS FROM `students` LIKE 'deviceLastSyncedAt'");
      if (!stuLastSyncCol || stuLastSyncCol.length === 0) {
        await sequelize.query("ALTER TABLE `students` ADD COLUMN `deviceLastSyncedAt` DATETIME NULL");
        console.log("✅ Added deviceLastSyncedAt column to students table");
      }
      const [stuSyncDevCol] = await sequelize.query("SHOW COLUMNS FROM `students` LIKE 'deviceSyncedDevices'");
      if (!stuSyncDevCol || stuSyncDevCol.length === 0) {
        await sequelize.query("ALTER TABLE `students` ADD COLUMN `deviceSyncedDevices` TEXT NULL");
        console.log("✅ Added deviceSyncedDevices column to students table");
      }
      const [teaSyncCol] = await sequelize.query("SHOW COLUMNS FROM `teachers` LIKE 'deviceSyncStatus'");
      if (!teaSyncCol || teaSyncCol.length === 0) {
        await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `deviceSyncStatus` VARCHAR(50) NULL DEFAULT 'not_uploaded'");
        console.log("✅ Added deviceSyncStatus column to teachers table");
      }
      const [teaLastSyncCol] = await sequelize.query("SHOW COLUMNS FROM `teachers` LIKE 'deviceLastSyncedAt'");
      if (!teaLastSyncCol || teaLastSyncCol.length === 0) {
        await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `deviceLastSyncedAt` DATETIME NULL");
        console.log("✅ Added deviceLastSyncedAt column to teachers table");
      }
      const [teaSyncDevCol] = await sequelize.query("SHOW COLUMNS FROM `teachers` LIKE 'deviceSyncedDevices'");
      if (!teaSyncDevCol || teaSyncDevCol.length === 0) {
        await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `deviceSyncedDevices` TEXT NULL");
        console.log("✅ Added deviceSyncedDevices column to teachers table");
      }
      const [markBreakdownCol] = await sequelize.query("SHOW COLUMNS FROM `markentrys` LIKE 'breakdown'");
      if (!markBreakdownCol || markBreakdownCol.length === 0) {
        await sequelize.query("ALTER TABLE `markentrys` ADD COLUMN `breakdown` JSON NULL");
        console.log("✅ Added breakdown column to markentrys table");
      }
      // Create biometric_devices and device_commands tables safely
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS \`biometric_devices\` (
          \`id\` INT AUTO_INCREMENT PRIMARY KEY,
          \`_id\` CHAR(36) NOT NULL UNIQUE,
          \`institution\` VARCHAR(255) NULL,
          \`serialNumber\` VARCHAR(100) NOT NULL UNIQUE,
          \`deviceName\` VARCHAR(255) NULL DEFAULT 'ZKTeco Device',
          \`deviceModel\` VARCHAR(100) NULL DEFAULT 'MB560-VL',
          \`ipAddress\` VARCHAR(100) NULL,
          \`firmwareVersion\` VARCHAR(100) NULL,
          \`userCount\` INT DEFAULT 0,
          \`fingerprintCount\` INT DEFAULT 0,
          \`faceCount\` INT DEFAULT 0,
          \`logCount\` INT DEFAULT 0,
          \`lastSeenAt\` DATETIME NULL,
          \`status\` VARCHAR(50) DEFAULT 'offline',
          \`createdAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `).catch(() => {});

      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS \`device_commands\` (
          \`id\` INT AUTO_INCREMENT PRIMARY KEY,
          \`_id\` CHAR(36) NOT NULL UNIQUE,
          \`institution\` VARCHAR(255) NULL,
          \`serialNumber\` VARCHAR(100) NOT NULL,
          \`commandType\` VARCHAR(50) NOT NULL,
          \`commandText\` TEXT NOT NULL,
          \`targetUserId\` VARCHAR(100) NULL,
          \`targetUserType\` VARCHAR(50) NULL,
          \`targetUserName\` VARCHAR(255) NULL,
          \`status\` VARCHAR(50) DEFAULT 'pending',
          \`sentAt\` DATETIME NULL,
          \`executedAt\` DATETIME NULL,
          \`returnCode\` VARCHAR(100) NULL,
          \`createdAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          KEY \`idx_dev_status\` (\`serialNumber\`, \`status\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `).catch(() => {});

      // Feature Update Safe Migrations:
      // 1. Subject totalMarks
      const [subTotalMarksCol] = await sequelize.query("SHOW COLUMNS FROM `subjects` LIKE 'totalMarks'");
      if (!subTotalMarksCol || subTotalMarksCol.length === 0) {
        await sequelize.query("ALTER TABLE `subjects` ADD COLUMN `totalMarks` FLOAT NULL DEFAULT 100").catch(() => {});
        console.log("✅ Added totalMarks column to subjects table");
      }
      // 2. Teacher gender
      const [teaGenderCol] = await sequelize.query("SHOW COLUMNS FROM `teachers` LIKE 'gender'");
      if (!teaGenderCol || teaGenderCol.length === 0) {
        await sequelize.query("ALTER TABLE `teachers` ADD COLUMN `gender` VARCHAR(20) NULL DEFAULT 'male'").catch(() => {});
        console.log("✅ Added gender column to teachers table");
      }
      // 3. User gender
      const [userGenderCol] = await sequelize.query("SHOW COLUMNS FROM `users` LIKE 'gender'");
      if (!userGenderCol || userGenderCol.length === 0) {
        await sequelize.query("ALTER TABLE `users` ADD COLUMN `gender` VARCHAR(20) NULL DEFAULT 'male'").catch(() => {});
        console.log("✅ Added gender column to users table");
      }
      // 4. Exam category, termNumber, month, selectedSubjects
      const [examCatCol] = await sequelize.query("SHOW COLUMNS FROM `exams` LIKE 'examCategory'");
      if (!examCatCol || examCatCol.length === 0) {
        await sequelize.query("ALTER TABLE `exams` ADD COLUMN `examCategory` VARCHAR(50) NULL DEFAULT 'general'").catch(() => {});
        console.log("✅ Added examCategory column to exams table");
      }
      const [examTermCol] = await sequelize.query("SHOW COLUMNS FROM `exams` LIKE 'termNumber'");
      if (!examTermCol || examTermCol.length === 0) {
        await sequelize.query("ALTER TABLE `exams` ADD COLUMN `termNumber` INT NULL DEFAULT NULL").catch(() => {});
        console.log("✅ Added termNumber column to exams table");
      }
      const [examMonthCol] = await sequelize.query("SHOW COLUMNS FROM `exams` LIKE 'month'");
      if (!examMonthCol || examMonthCol.length === 0) {
        await sequelize.query("ALTER TABLE `exams` ADD COLUMN `month` VARCHAR(20) NULL DEFAULT NULL").catch(() => {});
        console.log("✅ Added month column to exams table");
      }
      const [examSelSubCol] = await sequelize.query("SHOW COLUMNS FROM `exams` LIKE 'selectedSubjects'");
      if (!examSelSubCol || examSelSubCol.length === 0) {
        await sequelize.query("ALTER TABLE `exams` ADD COLUMN `selectedSubjects` JSON NULL DEFAULT NULL").catch(() => {});
        console.log("✅ Added selectedSubjects column to exams table");
      }
      // 5. Create meal_routines table safely
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS \`meal_routines\` (
          \`id\` INT AUTO_INCREMENT PRIMARY KEY,
          \`_id\` CHAR(36) NOT NULL UNIQUE,
          \`institution\` VARCHAR(255) NOT NULL,
          \`branch\` VARCHAR(255) NULL,
          \`dayOfWeek\` VARCHAR(20) NOT NULL,
          \`breakfast\` TEXT,
          \`lunch\` TEXT,
          \`snacks\` TEXT,
          \`dinner\` TEXT,
          \`specialNote\` TEXT,
          \`updatedBy\` VARCHAR(255) NULL,
          \`createdAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          KEY \`idx_meal_inst_day\` (\`institution\`, \`dayOfWeek\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `).catch(() => {});
      // Auto-migrate hifzdailyprogresss category and hifzData columns
      try {
        const [hifzCatCol] = await sequelize.query("SHOW COLUMNS FROM `hifzdailyprogresss` LIKE 'category'");
        if (!hifzCatCol || hifzCatCol.length === 0) {
          await sequelize.query("ALTER TABLE `hifzdailyprogresss` ADD COLUMN `category` VARCHAR(50) NULL DEFAULT 'hifz'");
          console.log("✅ Added category column to hifzdailyprogresss table");
        }
        const [hifzDataCol] = await sequelize.query("SHOW COLUMNS FROM `hifzdailyprogresss` LIKE 'hifzData'");
        if (!hifzDataCol || hifzDataCol.length === 0) {
          await sequelize.query("ALTER TABLE `hifzdailyprogresss` ADD COLUMN `hifzData` JSON NULL");
          console.log("✅ Added hifzData column to hifzdailyprogresss table");
        }
        await sequelize.query("ALTER TABLE `hifzdailyprogresss` MODIFY COLUMN `sabaq` VARCHAR(255) NULL");
      } catch (hifzColErr) {}
      // Auto-clean any unwanted initial balance of 900 and normalize branch names
      try {
        await sequelize.query("UPDATE `accounts` SET `balance` = 0 WHERE (`code` = '1001' OR `name` LIKE '%নগদ%') AND `balance` = 900");
        await sequelize.query("UPDATE `institutions` SET `branchName` = 'প্রধান শাখা' WHERE `branchName` IN ('বালক শাখা', 'বালিকা শাখা')");
        await sequelize.query("UPDATE `users` SET `branch` = 'প্রধান শাখা' WHERE `branch` IN ('বালক শাখা', 'বালিকা শাখা')");
        // Safe auto-clean any usernames containing spaces
        try {
          const [usersWithSpaces] = await sequelize.query(
            "SELECT `_id`, `username` FROM `users` WHERE `username` LIKE '% %'"
          );
          if (usersWithSpaces && usersWithSpaces.length > 0) {
            for (const u of usersWithSpaces) {
              let clean = (u.username || '').toLowerCase().replace(/\s+/g, '');
              if (!clean) clean = `user${String(u._id).substring(0, 6)}`;
              let candidate = clean;
              let counter = 1;
              while (true) {
                const [conflict] = await sequelize.query(
                  "SELECT `_id` FROM `users` WHERE `username` = :candidate AND `_id` != :id",
                  { replacements: { candidate, id: u._id } }
                );
                if (!conflict || conflict.length === 0) break;
                candidate = `${clean}${counter}`;
                counter++;
              }
              await sequelize.query(
                "UPDATE `users` SET `username` = :candidate WHERE `_id` = :id",
                { replacements: { candidate, id: u._id } }
              );
            }
          }
        } catch (uErr) {}
      } catch (cleanErr) {}
    } catch (colErr) {
      console.error("⚠️ Error auto-adding columns:", colErr.message);
    }
  } catch (error) {
    console.error(`❌ MySQL সংযোগ ব্যর্থ: ${error.message}`);
    process.exit(1);
  }
};

sequelize.connectDB = connectDB;
module.exports = sequelize;

// require mongooseCompat at the bottom to avoid circular dependencies
require('../utils/mongooseCompat');