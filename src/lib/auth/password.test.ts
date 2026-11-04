import { randomBytes, scryptSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  checkPasswordRules,
  COMMON_PASSWORDS,
  generateStaffPassword,
  generateStudentPassword,
  hashPassword,
  verifyDummy,
  verifyPassword,
} from './password';

describe('hashPassword and verifyPassword', () => {
  it('stores scrypt$16384$8$5$salt$hash and verifies', async () => {
    const hash = await hashPassword('correct horse battery');
    const parts = hash.split('$');
    expect(parts).toHaveLength(6);
    expect(parts.slice(0, 4)).toEqual(['scrypt', '16384', '8', '5']);
    expect(Buffer.from(parts[4] ?? '', 'base64')).toHaveLength(16);
    expect(Buffer.from(parts[5] ?? '', 'base64')).toHaveLength(64);
    expect(await verifyPassword('correct horse battery', hash)).toBe(true);
    expect(await verifyPassword('correct horse batterz', hash)).toBe(false);
  });

  it('uses a new salt every time', async () => {
    expect(await hashPassword('same password 1')).not.toBe(await hashPassword('same password 1'));
  });

  it('still verifies old hashes made with p=1', async () => {
    const salt = randomBytes(16);
    const key = scryptSync('old password 12', salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    const stored = `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
    expect(await verifyPassword('old password 12', stored)).toBe(true);
    expect(await verifyPassword('old password 13', stored)).toBe(false);
  });

  it('returns false for malformed hashes', async () => {
    const good = await hashPassword('some password 1');
    const parts = good.split('$');
    const bad = [
      '',
      'plain',
      'scrypt$1$2',
      `bcrypt$${parts.slice(1).join('$')}`,
      `scrypt$abc$8$5$${parts[4]}$${parts[5]}`,
      `scrypt$16384$8$5$$${parts[5]}`,
      `scrypt$16384$8$5$${parts[4]}$`,
      `${good}$extra`,
    ];
    for (const stored of bad) expect(await verifyPassword('some password 1', stored)).toBe(false);
    expect(await verifyPassword('some password 1', null)).toBe(false);
    expect(await verifyPassword('some password 1', undefined)).toBe(false);
  });

  it('rejects parameters above the caps without running scrypt', async () => {
    const parts = (await hashPassword('some password 1')).split('$');
    const withParams = (n: string, r: string, p: string) => `scrypt$${n}$${r}$${p}$${parts[4]}$${parts[5]}`;
    expect(await verifyPassword('some password 1', withParams('262144', '8', '5'))).toBe(false);
    expect(await verifyPassword('some password 1', withParams('16000', '8', '5'))).toBe(false);
    expect(await verifyPassword('some password 1', withParams('16384', '17', '5'))).toBe(false);
    expect(await verifyPassword('some password 1', withParams('16384', '8', '17'))).toBe(false);
    expect(await verifyPassword('some password 1', withParams('16384', '0', '5'))).toBe(false);
  });

  it('returns false when the stored hash has a different length', async () => {
    const parts = (await hashPassword('some password 1')).split('$');
    const short = Buffer.from(parts[5] ?? '', 'base64').subarray(0, 32).toString('base64');
    expect(await verifyPassword('some password 1', `scrypt$16384$8$5$${parts[4]}$${short}`)).toBe(false);
  });

  it('verifyDummy always returns false', async () => {
    expect(await verifyDummy('anything at all')).toBe(false);
  });
});

describe('generated passwords', () => {
  it('student passwords look like abcde-23456', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generateStudentPassword()).toMatch(/^[abcdefghjkmnpqrstuvwxyz]{5}-[2-9]{5}$/);
    }
    expect(new Set(Array.from({ length: 50 }, generateStudentPassword)).size).toBeGreaterThan(45);
  });

  it('staff passwords are 16 unambiguous characters', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(generateStaffPassword()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789]{16}$/);
    }
  });

  it('generated student passwords pass the student rules', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(checkPasswordRules(generateStudentPassword(), { role: 'student' })).toBeNull();
    }
  });
});

describe('COMMON_PASSWORDS', () => {
  it('has exactly 100 lowercase, distinct entries', () => {
    expect(COMMON_PASSWORDS).toHaveLength(100);
    expect(new Set(COMMON_PASSWORDS).size).toBe(100);
    for (const entry of COMMON_PASSWORDS) expect(entry).toBe(entry.toLowerCase());
  });
});

describe('checkPasswordRules', () => {
  it('enforces length by role', () => {
    expect(checkPasswordRules('short1', { role: 'student' })).toBe('Use at least 8 characters.');
    expect(checkPasswordRules('zk4pmx7q', { role: 'student' })).toBeNull();
    expect(checkPasswordRules('zk4pmx7qwvb', { role: 'staff' })).toBe('Use at least 12 characters.');
    expect(checkPasswordRules('zk4pmx7qwvbn', { role: 'staff' })).toBeNull();
    expect(checkPasswordRules('x'.repeat(128), { role: 'staff' })).toBeNull();
    expect(checkPasswordRules('x'.repeat(129), { role: 'staff' })).toBe('Use 128 characters or fewer.');
    expect(checkPasswordRules('x'.repeat(129), { role: 'student' })).toBe('Use 128 characters or fewer.');
  });

  it('rejects the student code, ignoring case', () => {
    expect(checkPasswordRules('my-21301293-pw', { role: 'student', studentCode: '21301293' })).toMatch(/student ID/);
    expect(checkPasswordRules('Xx-ab12cd34-xX', { role: 'student', studentCode: 'AB12CD34' })).toMatch(/student ID/);
    expect(checkPasswordRules('unrelated-pw-9', { role: 'student', studentCode: '21301293' })).toBeNull();
  });

  it('rejects the email local part only when it has 4 or more characters', () => {
    expect(checkPasswordRules('Jane.Roe-secret-9', { role: 'student', email: 'jane.roe@example.test' })).toMatch(/email/);
    expect(checkPasswordRules('abc-secret-pw-9', { role: 'student', email: 'abc@example.test' })).toBeNull();
    expect(checkPasswordRules('anna-secret-pw-9', { role: 'staff', email: 'anna@example.test' })).toMatch(/email/);
  });

  it('rejects common passwords, ignoring case', () => {
    expect(checkPasswordRules('Password123', { role: 'student' })).toMatch(/common/);
    expect(checkPasswordRules('12345678', { role: 'student' })).toMatch(/common/);
    expect(checkPasswordRules('changeme123', { role: 'student' })).toMatch(/common/);
  });
});
