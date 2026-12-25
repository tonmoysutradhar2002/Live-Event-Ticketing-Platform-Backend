// WARNING: deletes all existing users (and everything that belongs to them)
const sequelize = require("../config/database");
const migrator = require("./migrate");
const { User } = require("../models");

// password: 1qazxsw2
const password = "$2a$08$cUQ3uMdbQjlyDF/dgn5mNuEt9fLJZqq8TaT9aKabrFuG5wND3/mPO";

const usersData = [
  {
    fullName: "Testing Organizer",
    email: "organizer@example.com",
    phoneNumber: "01735566789",
    password,
    role: "organizer",
    isEmailVerified: true,
  },
  {
    fullName: "Testing Customer",
    email: "customer@example.com",
    phoneNumber: "01734456873",
    password,
    role: "customer",
    isEmailVerified: true,
  },
];

const seedDatabase = async () => {
  await migrator.up();
  await User.truncate({ cascade: true });
  // bulkCreate skips the beforeSave hook, so the hashed passwords above stay as they are
  await User.bulkCreate(usersData, { validate: true });
};

seedDatabase()
  .then(() => console.log("Database seeding completed!"))
  .catch((err) => {
    console.error("Error seeding database:", err);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
