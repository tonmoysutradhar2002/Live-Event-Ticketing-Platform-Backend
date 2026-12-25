const allRoles = {
  customer: ["common", "customer"],
  organizer: ["common", "organizer"],
};

const roles = Object.keys(allRoles);
const roleRights = new Map(Object.entries(allRoles));

module.exports = {
  roles,
  roleRights,
};
