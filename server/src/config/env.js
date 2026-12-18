// Loads settings from server/.env.
const path = require('path');
const dotenv = require('dotenv');

const ROOT = path.join(__dirname, '..', '..');
dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });

function num(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (Number.isNaN(n)) throw new Error(`Environment variable ${name} must be a number`);
  return n;
}

function bool(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return raw === 'true';
}

const nodeEnv = process.env.NODE_ENV || 'development';

// The JWT secret signs every access token. Production must set it; in development a random
// secret is made at startup (signed-in users then just refresh after a restart).
// Shared secret between this API and the AI service; both must have the same value.
const aiToken = process.env.AI_SERVICE_TOKEN || (nodeEnv === 'production' ? '' : 'dev-only-ai-token-change-me');
if (nodeEnv === 'production' && aiToken.length < 32) throw new Error('AI_SERVICE_TOKEN must be set (32+ characters) in production.');

let jwtSecret = process.env.JWT_SECRET || '';
if (!jwtSecret) {
  if (nodeEnv === 'production') throw new Error('JWT_SECRET must be set in production.');
  jwtSecret = require('crypto').randomBytes(48).toString('hex'); // eslint-disable-line global-require
  // eslint-disable-next-line no-console
  console.warn('[env] JWT_SECRET is not set; using a random one for this run. Set it in .env.');
} else if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters long.');
}

const env = {
  nodeEnv,
  port: num('PORT', 5000),
  apiPrefix: process.env.API_PREFIX || '/api',
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  db: {
    // Use 127.0.0.1, not "localhost": Node may resolve localhost to IPv6 (::1),
    // which XAMPP's MariaDB often does not listen on -> ECONNREFUSED.
    host: process.env.DB_HOST || '127.0.0.1',
    port: num('DB_PORT', 3306),
    user: process.env.DB_USER || 'fundbridge_app',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'fundbridge',
  },
  uploadDir: path.resolve(ROOT, process.env.UPLOAD_DIR || 'uploads/fund-documents'),
  maxUploadMb: num('MAX_UPLOAD_MB', 10),
  appUrl: (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  auth: {
    jwtSecret,
    accessTokenMinutes: num('ACCESS_TOKEN_MINUTES', 15),
    refreshTokenDays: num('REFRESH_TOKEN_DAYS', 7),
    resetTokenMinutes: num('RESET_TOKEN_MINUTES', 30),
    maxFailedLogins: num('MAX_FAILED_LOGINS', 5),
    lockMinutes: num('LOCK_MINUTES', 15),
    // Secure cookies need HTTPS; on http://localhost they must be off.
    cookieSecure: bool('COOKIE_SECURE', nodeEnv === 'production'),
    rateLimitPer5Min: num('AUTH_RATE_LIMIT_PER_5_MIN', 30),
  },
  mail: {
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: num('SMTP_PORT', 587),
    smtpUser: process.env.SMTP_USER || '',
    smtpPassword: process.env.SMTP_PASSWORD || '',
    from: process.env.MAIL_FROM || 'FundBridge <no-reply@fundbridge.test>',
    // Without SMTP settings, emails are written here as text files (development).
    outboxDir: path.resolve(ROOT, process.env.DEV_OUTBOX_DIR || 'dev-outbox'),
  },
  appTimezone: process.env.APP_TIMEZONE || 'Asia/Dhaka',
  // The separate AI service (ai-service/, FastAPI). If it is down, everything else keeps working.
  ai: {
    enabled: bool('AI_ENABLED', true),
    url: (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, ''),
    token: aiToken,
    timeoutMs: num('AI_TIMEOUT_MS', 20000),
    rateLimitPer5Min: num('AI_RATE_LIMIT_PER_5_MIN', 20),
  },
};

module.exports = env;
