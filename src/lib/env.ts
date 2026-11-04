export type SmtpEnv = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
};

export type AppEnv = {
  databaseUrl: string | null;
  databaseAuthToken: string | null;
  adminEmail: string | null;
  adminPassword: string | null;
  smtp: SmtpEnv | null;
  appUrl: string | null;
  timezone: string;
  institutionName: string;
  emailDailyLimit: number;
  cronSecret: string | null;
  isVercel: boolean;
  vercelEnv: 'production' | 'preview' | 'development' | null;
  isProduction: boolean;
};

const DEFAULT_DATABASE_URL = 'file:./data/portal.db';
const DEFAULT_TIMEZONE = 'Asia/Dhaka';
const DEFAULT_INSTITUTION = 'BRAC University';
const DEFAULT_EMAIL_LIMIT = 400;
const DEFAULT_SMTP_PORT = 465;

type Source = Record<string, string | undefined>;

/** Empty and whitespace-only values count as unset. */
function read(source: Source, name: string): string | null {
  const value = source[name]?.trim();
  return value ? value : null;
}

function firstOf(source: Source, ...names: string[]): string | null {
  for (const name of names) {
    const value = read(source, name);
    if (value !== null) return value;
  }
  return null;
}

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (raw === null || !/^\d+$/.test(raw)) return fallback;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function parseTimezone(raw: string | null): string {
  if (raw === null) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone: raw });
    return raw;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function parseSmtp(source: Source): SmtpEnv | null {
  const host = read(source, 'SMTP_HOST');
  const user = read(source, 'SMTP_USER');
  const pass = read(source, 'SMTP_PASS');
  if (host === null || user === null || pass === null) return null;
  const port = parsePositiveInt(read(source, 'SMTP_PORT'), DEFAULT_SMTP_PORT);
  return { host, port, secure: port === 465, user, pass, from: read(source, 'SMTP_FROM') ?? user };
}

function parseAppUrl(source: Source): string | null {
  const explicit = read(source, 'APP_URL');
  if (explicit !== null) return explicit.replace(/\/+$/, '');
  const production = read(source, 'VERCEL_PROJECT_PRODUCTION_URL');
  return production === null ? null : `https://${production.replace(/\/+$/, '')}`;
}

function parseVercelEnv(raw: string | null): AppEnv['vercelEnv'] {
  return raw === 'production' || raw === 'preview' || raw === 'development' ? raw : null;
}

function parseDatabaseUrl(source: Source, isVercel: boolean): string | null {
  const explicit = firstOf(source, 'TURSO_DATABASE_URL', 'DATABASE_URL');
  if (explicit !== null) return explicit;
  return isVercel ? null : DEFAULT_DATABASE_URL;
}

export function parseEnv(source: Source): AppEnv {
  const isVercel = read(source, 'VERCEL') !== null;
  return {
    databaseUrl: parseDatabaseUrl(source, isVercel),
    databaseAuthToken: firstOf(source, 'TURSO_AUTH_TOKEN', 'DATABASE_AUTH_TOKEN'),
    adminEmail: read(source, 'ADMIN_EMAIL'),
    adminPassword: read(source, 'ADMIN_PASSWORD'),
    smtp: parseSmtp(source),
    appUrl: parseAppUrl(source),
    timezone: parseTimezone(read(source, 'APP_TIMEZONE')),
    institutionName: read(source, 'INSTITUTION_NAME') ?? DEFAULT_INSTITUTION,
    emailDailyLimit: parsePositiveInt(read(source, 'EMAIL_DAILY_LIMIT'), DEFAULT_EMAIL_LIMIT),
    cronSecret: read(source, 'CRON_SECRET'),
    isVercel,
    vercelEnv: parseVercelEnv(read(source, 'VERCEL_ENV')),
    isProduction: source.NODE_ENV === 'production',
  };
}

let cached: AppEnv | null = null;

/** Parsed on first call, never at import, so builds without variables still work. */
export function getEnv(): AppEnv {
  cached ??= parseEnv(process.env);
  return cached;
}

export function resetEnvCache(): void {
  cached = null;
}
