const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { DataTypes, Op } = require("sequelize");
const sequelize = require("../config/database");
const { toJSON, paginate } = require("./plugins");
const { roles } = require("../config/roles");

const trim = (value) => (typeof value === "string" ? value.trim() : value);
const normalizeEmail = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : value;

const User = sequelize.define(
  "User",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    firstName: { type: DataTypes.STRING, defaultValue: null },
    lastName: { type: DataTypes.STRING, defaultValue: null },
    fullName: {
      type: DataTypes.STRING,
      defaultValue: null,
      set(value) {
        this.setDataValue("fullName", trim(value));
      },
    },
    email: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      set(value) {
        this.setDataValue("email", normalizeEmail(value));
      },
      validate: { isEmail: { msg: "Invalid email" } },
    },
    password: {
      type: DataTypes.STRING,
      set(value) {
        this.setDataValue("password", trim(value));
      },
      validate: {
        isStrong(value) {
          if (value.length < 8) {
            throw new Error("Password must be at least 8 characters");
          }
          if (!/\d/.test(value) || !/[a-zA-Z]/.test(value)) {
            throw new Error(
              "Password must contain at least one letter and one number"
            );
          }
        },
      },
    },
    role: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { isIn: { args: [roles], msg: "Invalid role" } },
    },
    callingCode: { type: DataTypes.STRING, defaultValue: null },
    // Strings, so that leading zeros and long numbers are kept exactly
    phoneNumber: { type: DataTypes.STRING, defaultValue: null },
    nidNumber: { type: DataTypes.STRING, defaultValue: null },
    isNIDVerified: {
      type: DataTypes.BOOLEAN,
      field: "is_nid_verified",
      defaultValue: null,
    },
    dataOfBirth: {
      type: DataTypes.DATE,
      defaultValue: null,
      validate: { isDate: { msg: "Invalid date of birth" } },
    },
    address: { type: DataTypes.TEXT, defaultValue: null },
    oneTimeCode: { type: DataTypes.STRING, defaultValue: null },
    isEmailVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
    isResetPassword: { type: DataTypes.BOOLEAN, defaultValue: false },
    isProfileCompleted: { type: DataTypes.BOOLEAN, defaultValue: false },
    // only use for firebase push notification / mobile focus
    fcmToken: { type: DataTypes.TEXT, defaultValue: null },
    isDeleted: { type: DataTypes.BOOLEAN, defaultValue: false },

    recoveryEmail: {
      type: DataTypes.STRING,
      defaultValue: null,
      set(value) {
        this.setDataValue("recoveryEmail", normalizeEmail(value));
      },
      validate: { isEmail: { msg: "Invalid email format" } },
    },
    recoveryPhone: {
      type: DataTypes.STRING,
      defaultValue: null,
      set(value) {
        this.setDataValue("recoveryPhone", trim(value));
      },
      validate: {
        is: { args: /^\+?[1-9]\d{1,14}$/, msg: "Invalid phone number format" },
      },
    },
    securityQuestion: {
      type: DataTypes.STRING,
      defaultValue: null,
      set(value) {
        this.setDataValue("securityQuestion", trim(value));
      },
    },
    // Only the hash is stored
    securityAnswer: {
      type: DataTypes.STRING,
      defaultValue: null,
      set(value) {
        this.setDataValue(
          "securityAnswer",
          value ? crypto.createHash("sha256").update(value).digest("hex") : null
        );
      },
    },
    // Groups the columns above; the answer is deliberately left out
    securitySettings: {
      type: DataTypes.VIRTUAL,
      get() {
        return {
          recoveryEmail: this.recoveryEmail,
          recoveryPhone: this.recoveryPhone,
          securityQuestion: this.securityQuestion,
        };
      },
    },
  },
  {
    tableName: "users",
    validate: {
      securityAnswerRequired() {
        if (this.securityQuestion && !this.securityAnswer) {
          throw new Error("Security answer is required");
        }
      },
    },
    hooks: {
      beforeSave: async (user) => {
        if (user.changed("password") && user.password) {
          user.password = await bcrypt.hash(user.password, 8);
        }
      },
    },
  }
);

toJSON(User, [
  "password",
  "recoveryEmail",
  "recoveryPhone",
  "securityQuestion",
  "securityAnswer",
]);
paginate(User);

const isTaken = async (where, excludeUserId) => {
  if (excludeUserId) {
    where.id = { [Op.ne]: excludeUserId };
  }
  return (await User.count({ where })) > 0;
};

User.findByEmail = (email) =>
  User.findOne({ where: { email: normalizeEmail(email) } });

User.isEmailTaken = (email, excludeUserId) =>
  isTaken({ email: normalizeEmail(email) }, excludeUserId);

User.isPhoneNumberTaken = (phoneNumber, excludeUserId) =>
  isTaken({ phoneNumber: String(phoneNumber) }, excludeUserId);

User.prototype.isPasswordMatch = function (password) {
  return bcrypt.compare(password, this.password);
};

module.exports = User;
