/**
 * ছাত্র/ছাত্রীর ফোন নম্বর দেখার নির্দিষ্ট-ব্যক্তি অনুমতি।
 * রোল-ভিত্তিক পারমিশনের পাশাপাশি অ্যাডমিন/কো-অ্যাডমিন/সুপার অ্যাডমিন
 * নির্দিষ্ট কোনো ব্যক্তিকে (পুরো রোলকে নয়) নম্বর দেখার অনুমতি দিতে পারবেন।
 */
const { Model, DataTypes } = require('sequelize');
const sequelize = require('../config/db');

class StudentPhoneAccess extends Model {}

StudentPhoneAccess.init(
  {
    userId: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    grantedBy: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: '',
    },
  },
  {
    sequelize,
    modelName: 'StudentPhoneAccess',
    tableName: 'student_phone_access',
    timestamps: true,
    indexes: [
      {
        unique: true,
        fields: ['userId'],
        name: 'student_phone_access_unique_idx',
      },
    ],
  }
);

module.exports = StudentPhoneAccess;
