/**
 * Overrides toJSON on a Sequelize model so that internal and private
 * attributes are never sent in an API response.
 */
const hiddenAttributes = [
  "fcmToken",
  "isDeleted",
  "isBlocked",
  "oneTimeCode",
  "isEmailVerified",
  "isResetPassword",
  "securitySettings",
  "updatedAt",
];

const toJSON = (model, privateAttributes = []) => {
  model.prototype.toJSON = function () {
    const values = { ...this.get() };
    [...hiddenAttributes, ...privateAttributes].forEach((attribute) => {
      delete values[attribute];
    });
    return values;
  };
};

module.exports = toJSON;
