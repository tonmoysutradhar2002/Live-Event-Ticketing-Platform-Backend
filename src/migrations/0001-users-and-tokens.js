const { DataTypes, literal } = require("sequelize");

const flag = { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false };
const now = { type: DataTypes.DATE, allowNull: false, defaultValue: literal("now()") };

module.exports = {
  async up({ context: db }) {
    // One transaction, so a failed migration leaves nothing half done
    await db.sequelize.transaction(async (transaction) => {
      await db.createTable(
        "users",
        {
          id: { type: DataTypes.UUID, primaryKey: true },
          first_name: DataTypes.STRING,
          last_name: DataTypes.STRING,
          full_name: DataTypes.STRING,
          email: { type: DataTypes.STRING, allowNull: false },
          password: DataTypes.STRING,
          role: { type: DataTypes.STRING, allowNull: false },
          calling_code: DataTypes.STRING,
          phone_number: DataTypes.STRING,
          nid_number: DataTypes.STRING,
          is_nid_verified: DataTypes.BOOLEAN,
          data_of_birth: DataTypes.DATE,
          address: DataTypes.TEXT,
          one_time_code: DataTypes.STRING,
          is_email_verified: flag,
          is_reset_password: flag,
          is_profile_completed: flag,
          fcm_token: DataTypes.TEXT,
          is_deleted: flag,
          recovery_email: DataTypes.STRING,
          recovery_phone: DataTypes.STRING,
          security_question: DataTypes.STRING,
          security_answer: DataTypes.STRING,
          created_at: now,
          updated_at: now,
        },
        { transaction }
      );
      await db.addConstraint("users", {
        type: "unique",
        name: "users_email_key",
        fields: ["email"],
        transaction,
      });
      await db.addConstraint("users", {
        type: "check",
        name: "users_role_check",
        fields: ["role"],
        where: { role: ["customer", "organizer"] },
        transaction,
      });

      await db.createTable(
        "tokens",
        {
          id: { type: DataTypes.UUID, primaryKey: true },
          token: { type: DataTypes.TEXT, allowNull: false },
          user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: { model: "users", key: "id" },
            onDelete: "CASCADE",
          },
          type: { type: DataTypes.STRING, allowNull: false },
          expires: { type: DataTypes.DATE, allowNull: false },
          blacklisted: flag,
          created_at: now,
          updated_at: now,
        },
        { transaction }
      );
      await db.addConstraint("tokens", {
        type: "check",
        name: "tokens_type_check",
        fields: ["type"],
        where: { type: ["refresh", "resetPassword", "verifyEmail"] },
        transaction,
      });
      await db.addIndex("tokens", ["token"], { transaction });
      await db.addIndex("tokens", ["user_id"], { transaction });
    });
  },

  async down({ context: db }) {
    await db.dropTable("tokens");
    await db.dropTable("users");
  },
};
