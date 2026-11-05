// Runs before every test file. Tests must never reach a real database or mail server, whatever the
// shell exports, so the app settings start empty here and each test sets only what it needs.
const APP_SETTINGS = [
  'TURSO_DATABASE_URL',
  'TURSO_AUTH_TOKEN',
  'DATABASE_URL',
  'DATABASE_AUTH_TOKEN',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
  'ADMIN_EMAIL',
  'ADMIN_PASSWORD',
  'APP_URL',
  'APP_TIMEZONE',
  'INSTITUTION_NAME',
  'EMAIL_DAILY_LIMIT',
  'CRON_SECRET',
];

for (const name of APP_SETTINGS) delete process.env[name];
