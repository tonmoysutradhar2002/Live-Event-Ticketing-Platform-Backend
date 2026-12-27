const http = require("http");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { Server } = require("socket.io");
const { io: connect } = require("socket.io-client");
const app = require("../src/app");
const config = require("../src/config/config");
const sequelize = require("../src/config/database");
const socketIO = require("../src/utils/socketIO");
const { resetVenue } = require("./helpers");
const { User, Token } = require("../src/models");

const password = "password1";
const createUser = (role = "customer") =>
  User.create({ email: `${role}@example.com`, password, role, isEmailVerified: true });
const login = async (email = "customer@example.com") =>
  (await request(app).post("/api/v1/auth/login").send({ email, password })).body.data.attributes.tokens;

beforeEach(() => User.truncate({ cascade: true }));
afterAll(() => sequelize.close());

describe("roles", () => {
  const register = (role) =>
    request(app)
      .post("/api/v1/auth/register")
      .send({ firstName: "Test", email: "new@example.com", password, role });

  test.each(["customer", "organizer"])("%s can register", async (role) => {
    expect((await register(role)).status).toBe(201);
    expect((await User.findByEmail("new@example.com")).role).toBe(role);
  });

  test.each(["user", "admin", "superAdmin"])("%s is rejected", async (role) => {
    expect((await register(role)).status).toBe(400);
  });

  test("the database itself rejects unknown roles and duplicate emails", async () => {
    const user = await createUser();
    await expect(
      sequelize.query("UPDATE users SET role = 'admin' WHERE id = :id", { replacements: { id: user.id } })
    ).rejects.toThrow("users_role_check");
    await expect(createUser()).rejects.toMatchObject({ name: "SequelizeUniqueConstraintError" });
  });
});

describe("tokens", () => {
  test("the access token works and expires when the config says", async () => {
    await createUser();
    const { access } = await login();
    const { iat, exp } = jwt.decode(access.token);
    expect(Math.abs(exp - iat - config.jwt.accessExpirationMinutes * 60)).toBeLessThanOrEqual(1);
    const res = await request(app).get("/api/v1/users/self/in").set("Authorization", `Bearer ${access.token}`);
    expect(res.status).toBe(200);
  });

  test("a refresh token gives new tokens only once", async () => {
    await createUser();
    const { refresh } = await login();
    const refreshTokens = () =>
      request(app).post("/api/v1/auth/refresh-tokens").send({ refreshToken: refresh.token });
    const first = await refreshTokens();
    expect(first.status).toBe(200);
    expect(first.body.data.attributes.tokens.access.token).toEqual(expect.any(String));
    await Token.destroy({ where: {} });
    expect((await refreshTokens()).status).toBe(401);
  });

  test("the profile can be updated", async () => {
    await createUser();
    const { access } = await login();
    const res = await request(app)
      .patch("/api/v1/users/self/update")
      .set("Authorization", `Bearer ${access.token}`)
      .send({ firstName: "New", lastName: "Name" });
    expect(res.status).toBe(200);
    expect(res.body.data.attributes.fullName).toBe("New Name");
  });
});

describe("socket", () => {
  let server;
  let io;
  beforeAll(async () => {
    server = http.createServer();
    io = new Server(server, { transports: ["websocket"] });
    socketIO(io);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  });
  afterAll(() => io.close());

  let eventId;
  beforeEach(async () => {
    eventId = (await resetVenue()).event.id;
  });

  const open = (auth, transports = ["websocket"]) =>
    new Promise((resolve) => {
      const socket = connect(`http://127.0.0.1:${server.address().port}`, { auth, transports, reconnection: false });
      const done = (result) => {
        socket.close();
        resolve(result);
      };
      socket.on("connect", () => socket.emit("watch-event", eventId, done));
      socket.on("connect_error", (err) => done(`error: ${err.message}`));
    });

  test("needs a valid access token", async () => {
    await User.destroy({ where: { email: "customer@example.com" } });
    await createUser();
    const { access, refresh } = await login();
    expect(await open({ token: access.token })).toEqual({ version: 0 });
    expect(await open({ token: refresh.token })).toBe("error: Unauthorized");
    expect(await open({ token: "wrong" })).toBe("error: Unauthorized");
    expect(await open({})).toBe("error: Unauthorized");
  });

  test("does not accept long polling", async () => {
    await User.destroy({ where: { email: "customer@example.com" } });
    await createUser();
    const { access } = await login();
    expect(await open({ token: access.token }, ["polling"])).toMatch(/^error/);
  });
});
