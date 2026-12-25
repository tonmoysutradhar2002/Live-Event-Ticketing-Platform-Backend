# Live Event Backend

REST and WebSocket API for live event ticketing, built with Express, PostgreSQL (Sequelize), Redis and Socket.IO.

## Setup

Requires Node.js 20+, PostgreSQL and Redis.

```sh
npm install
cp .env.example .env    # then fill in the values
npm run db:create
npm run migrate
npm run seed            # optional test users. WARNING: deletes all existing users
npm run dev
```

The server does not start while a migration is pending.

### With Docker

Set `DB_USER`, `DB_PASSWORD` and `DB_NAME` in `.env`, then:

```sh
docker compose up --build
```

This starts PostgreSQL (port 5433 on the host), Redis, the migrations and the API on http://localhost:3000.

## Scripts

| Script | Description |
| --- | --- |
| `npm start` / `npm run dev` | Start the API (`dev` restarts on changes) |
| `npm run db:create` | Create the database |
| `npm run migrate` | Run pending migrations (`npm run migrate -- down` reverts the last one) |
| `npm run seed` | Replace all users with two test users |
| `npm test` | Run the tests against a separate `<DB_NAME>_test` database |

## API

Base path: `/api/v1`. In development, Swagger UI is at `/api/v1/docs`.

| Method | Endpoint | Description |
| --- | --- | --- |
| POST | `/auth/register` | Register a `customer` or `organizer` |
| POST | `/auth/verify-email` | Verify the emailed code |
| POST | `/auth/login` | Log in |
| POST | `/auth/refresh-tokens` | Exchange a refresh token for new tokens |
| POST | `/auth/logout` | Log out |
| POST | `/auth/forgot-password` | Email a reset code |
| POST | `/auth/reset-password` | Reset the password |
| POST | `/auth/change-password` | Change the password |
| POST | `/auth/delete-me` | Delete the account |
| GET | `/users/self/in` | Own profile |
| PATCH | `/users/self/update` | Update own profile (JSON body) |

## WebSocket

Only the `websocket` transport is accepted, and an access token is required:

```js
io(url, { transports: ["websocket"], auth: { token: accessToken } });
```
