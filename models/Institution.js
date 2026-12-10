const { Model, DataTypes } = require('sequelize');
const sequelize = require('../config/db');

class Institution extends Model {
  toJSON() {
    const values = { ...this.get() };
    return values;
  }
}

Institution.init({
  _id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  branchName: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'প্রধান শাখা',
  },
  code: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  registrationNumber: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  logo: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    defaultValue: '',
  },
  welcomeMessage: {
    type: DataTypes.TEXT,
    allowNull: true,
    defaultValue: '',
  },
  dashboardImages: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    defaultValue: '[]',
  },
  email: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  phone: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true,
    defaultValue: '',
  },
  website: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '',
  },
  establishedDate: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  timezone: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'Asia/Dhaka',
  },
  defaultLanguage: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'bn',
  },
  status: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'active',
  },
  isHomeworkPublic: {
    type: DataTypes.BOOLEAN,
    allowNull: true,
    defaultValue: false,
  },
  attendanceCutoffTime: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '09:30', // HH:mm 24-hr format (e.g. 09:30 = 9:30 AM)
  },
  teacherCutoffTime: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '08:45', // HH:mm 24-hr format (e.g. 08:45 = 8:45 AM)
  },
  teacherAutoAbsentEnabled: {
    type: DataTypes.BOOLEAN,
    allowNull: true,
    defaultValue: false,
  },
  autoAbsentEnabled: {
    type: DataTypes.BOOLEAN,
    allowNull: true,
    defaultValue: false, // Default false: so that NO guardian gets absent notifications until explicitly enabled!
  },
  biometricAttendanceEnabled: {
    type: DataTypes.BOOLEAN,
    allowNull: true,
    defaultValue: false, // Master switch: keeps functionality completely OFF for general users
  },
  attendancePushNotifEnabled: {
    type: DataTypes.BOOLEAN,
    allowNull: true,
    defaultValue: false, // Push notifications to guardians kept OFF by default during testing
  },
  testDeviceUserId: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '', // Only send test notifications to this specific student ID during testing
  },
  outTimePushEnabled: {
    type: DataTypes.BOOLEAN,
    allowNull: true,
    defaultValue: false, // Default false: whether to send push notifications when students punch to exit/leave
  },
  timetableData: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    defaultValue: '',
  },
  academicCalendarEvents: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    defaultValue: '',
  },
}, {
  sequelize,
  modelName: 'Institution',
  tableName: 'institutions',
});

Institution.associate = function(models) {
};

module.exports = Institution;
