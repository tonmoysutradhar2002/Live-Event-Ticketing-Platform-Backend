const dotenv = require('dotenv');
const path = require('path');
const Joi = require('joi');

dotenv.config({ path: path.join(__dirname, '../../.env') });

const envVarsSchema = Joi.object()
  .keys({
    NODE_ENV: Joi.string().valid('production', 'development', 'test').required(),
    PORT: Joi.number().default(3000),
    DB_HOST: Joi.string().default('localhost').description('PostgreSQL host'),
    DB_PORT: Joi.number().port().default(5432).description('PostgreSQL port'),
    DB_USER: Joi.string().required().description('PostgreSQL username'),
    DB_PASSWORD: Joi.string().required().description('PostgreSQL password'),
    DB_NAME: Joi.string().required().description('PostgreSQL database name'),
    REDIS_URL: Joi.string().required().description('Redis connection url'),
    WEBHOOK_SECRET: Joi.string().required().description('secret that signs payment webhooks'),
    WEBHOOK_URL: Joi.string().description('where the fake gateway sends its webhooks'),
    GATEWAY_LATE_SECONDS: Joi.number().default(540).description('delay of the late webhook button'),
    HOLDS_PER_MINUTE: Joi.number().integer().min(1).default(30).description('how often one account can create holds'),
    CORS_ORIGIN: Joi.string().default('http://localhost:3333').description('frontend origin'),
    JWT_SECRET: Joi.string().required().description('JWT secret key'),
    JWT_ACCESS_EXPIRATION_MINUTES: Joi.number().default(30).description('minutes after which access tokens expire'),
    JWT_REFRESH_EXPIRATION_DAYS: Joi.number().default(30).description('days after which refresh tokens expire'),
    JWT_RESET_PASSWORD_EXPIRATION_MINUTES: Joi.number()
      .default(10)
      .description('minutes after which reset password token expires'),
    JWT_VERIFY_EMAIL_EXPIRATION_MINUTES: Joi.number()
      .default(10)
      .description('minutes after which verify email token expires'),
    SMTP_HOST: Joi.string().description('server that will send the emails'),
    SMTP_PORT: Joi.number().description('port to connect to the email server'),
    SMTP_USERNAME: Joi.string().description('username for email server'),
    SMTP_PASSWORD: Joi.string().description('password for email server'),
    EMAIL_FROM: Joi.string().description('the from field in the emails sent by the app'),
  })
  .unknown();

// A variable left empty in .env counts as not set, so the defaults above apply
const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));

const { value: envVars, error } = envVarsSchema.prefs({ errors: { label: 'key' } }).validate(env);

if (error) {
  throw new Error(`Config validation error: ${error.message}`);
}

module.exports = {
  env: envVars.NODE_ENV,
  port: envVars.PORT,
  database: {
    host: envVars.DB_HOST,
    port: envVars.DB_PORT,
    username: envVars.DB_USER,
    password: envVars.DB_PASSWORD,
    // Tests run against a separate database
    name: envVars.NODE_ENV === 'test' ? `${envVars.DB_NAME}_test` : envVars.DB_NAME,
  },
  redisUrl: envVars.REDIS_URL,
  webhookSecret: envVars.WEBHOOK_SECRET,
  corsOrigin: envVars.CORS_ORIGIN,
  holdsPerMinute: envVars.HOLDS_PER_MINUTE,
  gateway: {
    webhookUrl: envVars.WEBHOOK_URL || `http://localhost:${envVars.PORT}/webhooks/payment`,
    lateSeconds: envVars.GATEWAY_LATE_SECONDS,
  },
  jwt: {
    secret: envVars.JWT_SECRET,
    accessExpirationMinutes: envVars.JWT_ACCESS_EXPIRATION_MINUTES,
    refreshExpirationDays: envVars.JWT_REFRESH_EXPIRATION_DAYS,
    resetPasswordExpirationMinutes: envVars.JWT_RESET_PASSWORD_EXPIRATION_MINUTES,
    verifyEmailExpirationMinutes: envVars.JWT_VERIFY_EMAIL_EXPIRATION_MINUTES,
  },
  email: {
    smtp: {
      host: envVars.SMTP_HOST,
      port: envVars.SMTP_PORT,
      auth: {
        user: envVars.SMTP_USERNAME,
        pass: envVars.SMTP_PASSWORD,
      },
    },
    from: envVars.EMAIL_FROM,
  },
};
