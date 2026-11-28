const { Model, DataTypes } = require('sequelize');
const sequelize = require('../config/db');

let maktabColumnEnsured = false;

class Student extends Model {
  static async ensureMaktabSubBranchColumn() {
    if (maktabColumnEnsured) return;
    try {
      const [cols] = await sequelize.query("SHOW COLUMNS FROM students LIKE 'maktabSubBranch'");
      if (!cols || cols.length === 0) {
        await sequelize.query("ALTER TABLE students ADD COLUMN maktabSubBranch VARCHAR(50) NULL DEFAULT ''");
      }
      maktabColumnEnsured = true;
    } catch (err) {
      console.warn('ensureMaktabSubBranchColumn warning:', err.message);
    }
  }

  toJSON() {
    const values = { ...this.get() };
    return values;
  }
}

Student.init({
  _id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
  },
  user: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  institution: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  branch: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  admissionNumber: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  studentId: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  deviceUserId: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  deviceSyncStatus: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'not_uploaded', // not_uploaded, synced, needs_update
  },
  deviceLastSyncedAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  deviceSyncedDevices: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  currentEnrollment: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  dateOfBirth: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  gender: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  residentialStatus: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  bloodGroup: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  photo: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    defaultValue: '',
  },
  status: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'active',
  },
  admissionDate: {
    type: DataTypes.DATE,
    allowNull: false,
  },
  admissionSource: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  hifzProgramType: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  department: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  maktabSubBranch: {
    type: DataTypes.STRING(50),
    allowNull: true,
    defaultValue: '',
  },
  previousInstitution: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  fatherName: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  motherName: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  village: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  postOffice: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  upazila: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  district: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  division: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  nationalIdOrBirthCertNo: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  isDeleted: {
    type: DataTypes.BOOLEAN,
    allowNull: true,
    defaultValue: false,
  },
  deletedAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  customMonthlyFee: {
    type: DataTypes.FLOAT,
    allowNull: true,
    defaultValue: null,
  },
  feeDiscountNote: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  createdBy: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  updatedBy: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  sequelize,
  modelName: 'Student',
  tableName: 'students',
});

Student.associate = function(models) {
};

module.exports = Student;
