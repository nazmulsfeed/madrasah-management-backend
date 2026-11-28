const { Model, DataTypes } = require('sequelize');
const sequelize = require('../config/db');

class HifzExamResult extends Model {
  toJSON() {
    const values = { ...this.get() };
    if (typeof values.marks === 'string') {
      try {
        values.marks = JSON.parse(values.marks);
      } catch {
        values.marks = {};
      }
    }
    return values;
  }
}

HifzExamResult.init({
  _id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  institution: {
    type: DataTypes.STRING(64),
    allowNull: false,
  },
  academicYear: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: '2026',
  },
  branchType: {
    type: DataTypes.STRING(20),
    allowNull: false, // 'balok' | 'balika'
  },
  department: {
    type: DataTypes.STRING(20),
    allowNull: false, // 'hifz' | 'najera' | 'maktab'
  },
  subBranch: {
    type: DataTypes.STRING(40),
    allowNull: false, // 'ক' | 'খ' | 'গ' | 'ঘ' | 'আমপারা' | 'কায়দা'
  },
  examCategory: {
    type: DataTypes.STRING(30),
    allowNull: false, // 'model_test' | 'term_1' | 'term_2' | 'monthly' | 'weekly' | 'final'
  },
  paraGroup: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: '', // '' | '05' | '10_15' | '20' | '30'
  },
  student: {
    type: DataTypes.STRING(64),
    allowNull: false,
  },
  readingAmount: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  marks: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
  },
  totalObtained: {
    type: DataTypes.FLOAT,
    allowNull: false,
    defaultValue: 0,
  },
  totalMax: {
    type: DataTypes.FLOAT,
    allowNull: false,
    defaultValue: 0,
  },
  rank: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  updatedBy: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  sequelize,
  modelName: 'HifzExamResult',
  tableName: 'hifz_exam_results',
  timestamps: true,
  indexes: [
    {
      name: 'idx_hifz_result_unique',
      unique: true,
      fields: ['institution', 'academicYear', 'branchType', 'department', 'subBranch', 'examCategory', 'paraGroup', 'student'],
    },
  ],
});

module.exports = HifzExamResult;
