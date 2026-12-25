/**
 * Adds a static paginate(filter, options) method to a Sequelize model.
 *
 * options = {
 *   sortBy: "createdAt:desc,fullName:asc",
 *   limit: 10,
 *   page: 1,
 *   include: [{ association: "user", attributes: ["id", "fullName"] }],
 * }
 */
const toPositiveInt = (value, fallback) => {
  const number = parseInt(value, 10);
  return number > 0 ? number : fallback;
};

const paginate = (model) => {
  model.paginate = async function (filter, options = {}) {
    // Unknown columns are ignored, because PostgreSQL would throw on them
    const order = (options.sortBy || "")
      .split(",")
      .map((sortOption) => sortOption.split(":"))
      .filter(([key]) => key in this.rawAttributes)
      .map(([key, direction]) => [key, direction === "desc" ? "DESC" : "ASC"]);

    if (!order.length) {
      order.push(["createdAt", "ASC"]);
    }

    const limit = toPositiveInt(options.limit, 10);
    const page = toPositiveInt(options.page, 1);

    const [totalResults, results] = await Promise.all([
      this.count({ where: filter }),
      this.findAll({
        where: filter,
        order,
        limit,
        offset: (page - 1) * limit,
        include: options.include,
      }),
    ]);

    return {
      results,
      page,
      limit,
      totalPages: Math.ceil(totalResults / limit),
      totalResults,
    };
  };
};

module.exports = paginate;
