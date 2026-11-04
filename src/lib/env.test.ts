import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getEnv, parseEnv, resetEnvCache } from './env';

describe('parseEnv', () => {
  it('defaults for a bare local machine', () => {
    expect(parseEnv({})).toEqual({
      databaseUrl: 'file:./data/portal.db',
      databaseAuthToken: null,
      adminEmail: null,
      adminPassword: null,
      smtp: null,
      appUrl: null,
      timezone: 'Asia/Dhaka',
      institutionName: 'BRAC University',
      emailDailyLimit: 400,
      cronSecret: null,
      isVercel: false,
      vercelEnv: null,
      isProduction: false,
    });
  });

  describe('database', () => {
    it('prefers the Turso variables', () => {
      const env = parseEnv({
        TURSO_DATABASE_URL: 'libsql://a.turso.io',
        DATABASE_URL: 'file:./other.db',
        TURSO_AUTH_TOKEN: 'turso-token',
        DATABASE_AUTH_TOKEN: 'other-token',
      });
      expect(env.databaseUrl).toBe('libsql://a.turso.io');
      expect(env.databaseAuthToken).toBe('turso-token');
    });

    it('falls back to the generic variables', () => {
      const env = parseEnv({ DATABASE_URL: 'file:./x.db', DATABASE_AUTH_TOKEN: 'tok' });
      expect(env.databaseUrl).toBe('file:./x.db');
      expect(env.databaseAuthToken).toBe('tok');
    });

    it('has no default on Vercel', () => {
      expect(parseEnv({ VERCEL: '1' }).databaseUrl).toBeNull();
    });

    it('treats empty strings as unset', () => {
      const env = parseEnv({ TURSO_DATABASE_URL: '', DATABASE_URL: '  ', TURSO_AUTH_TOKEN: '' });
      expect(env.databaseUrl).toBe('file:./data/portal.db');
      expect(env.databaseAuthToken).toBeNull();
    });
  });

  describe('smtp', () => {
    const base = { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'teacher@example.test', SMTP_PASS: 'secret' };

    it('needs host, user and pass', () => {
      expect(parseEnv({ ...base, SMTP_PASS: '' }).smtp).toBeNull();
      expect(parseEnv({ ...base, SMTP_HOST: undefined }).smtp).toBeNull();
      expect(parseEnv({ SMTP_HOST: 'h' }).smtp).toBeNull();
    });

    it('defaults to port 465 with TLS and the user as sender', () => {
      expect(parseEnv(base).smtp).toEqual({
        host: 'smtp.example.test', port: 465, secure: true, user: 'teacher@example.test', pass: 'secret', from: 'teacher@example.test',
      });
    });

    it('uses STARTTLS for other ports and honours SMTP_FROM', () => {
      const smtp = parseEnv({ ...base, SMTP_PORT: '587', SMTP_FROM: 'Portal <portal@example.test>' }).smtp;
      expect(smtp).toMatchObject({ port: 587, secure: false, from: 'Portal <portal@example.test>' });
    });

    it('falls back to 465 for an invalid port', () => {
      expect(parseEnv({ ...base, SMTP_PORT: 'abc' }).smtp?.port).toBe(465);
    });
  });

  describe('appUrl', () => {
    it('strips trailing slashes', () => {
      expect(parseEnv({ APP_URL: 'https://portal.example.test//' }).appUrl).toBe('https://portal.example.test');
    });

    it('falls back to the Vercel production URL', () => {
      expect(parseEnv({ VERCEL_PROJECT_PRODUCTION_URL: 'portal.vercel.app' }).appUrl).toBe('https://portal.vercel.app');
    });

    it('prefers APP_URL over the Vercel URL', () => {
      expect(parseEnv({ APP_URL: 'http://localhost:3000', VERCEL_PROJECT_PRODUCTION_URL: 'portal.vercel.app' }).appUrl).toBe(
        'http://localhost:3000',
      );
    });
  });

  describe('timezone', () => {
    it('accepts a valid zone', () => {
      expect(parseEnv({ APP_TIMEZONE: 'America/New_York' }).timezone).toBe('America/New_York');
    });

    it('falls back for an unknown zone', () => {
      expect(parseEnv({ APP_TIMEZONE: 'Mars/Olympus' }).timezone).toBe('Asia/Dhaka');
    });
  });

  describe('emailDailyLimit', () => {
    it('reads an integer', () => {
      expect(parseEnv({ EMAIL_DAILY_LIMIT: '250' }).emailDailyLimit).toBe(250);
    });

    it.each(['abc', '-5', '0', '12.5', '1e3'])('falls back for %s', (value) => {
      expect(parseEnv({ EMAIL_DAILY_LIMIT: value }).emailDailyLimit).toBe(400);
    });
  });

  it('reads platform flags', () => {
    expect(parseEnv({ VERCEL: '1', VERCEL_ENV: 'preview', NODE_ENV: 'production' })).toMatchObject({
      isVercel: true, vercelEnv: 'preview', isProduction: true,
    });
    expect(parseEnv({ VERCEL_ENV: 'staging' }).vercelEnv).toBeNull();
  });

  it('reads owner, institution and cron settings', () => {
    expect(parseEnv({ ADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD: 'a long password', CRON_SECRET: 'c', INSTITUTION_NAME: 'Test University' })).toMatchObject({
      adminEmail: 'owner@example.test', adminPassword: 'a long password', cronSecret: 'c', institutionName: 'Test University',
    });
  });
});

describe('getEnv', () => {
  beforeEach(() => {
    resetEnvCache();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it('is memoized until reset', () => {
    vi.stubEnv('INSTITUTION_NAME', 'First');
    expect(getEnv().institutionName).toBe('First');
    vi.stubEnv('INSTITUTION_NAME', 'Second');
    expect(getEnv().institutionName).toBe('First');
    resetEnvCache();
    expect(getEnv().institutionName).toBe('Second');
  });
});
