import { randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

// No 'server-only' import on purpose: scripts and tests use this module directly.

const N = 16384;
const R = 8;
const P = 5;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const MAX_N = 131072;
const MAX_R = 16;
const MAX_P = 16;

function deriveKey(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  // scrypt needs about 128 * N * r bytes. Node's default limit is 32 MiB, so set it from the parameters.
  const options: ScryptOptions = { N: n, r, p, maxmem: 256 * n * r + 128 * r * p };
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

/** Stored as scrypt$N$r$p$saltB64$hashB64. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await deriveKey(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

type ParsedHash = { n: number; r: number; p: number; salt: Buffer; key: Buffer };

function parsePositive(text: string | undefined): number | null {
  if (text === undefined || !/^[1-9]\d{0,7}$/.test(text)) return null;
  return Number(text);
}

function parseHash(stored: string): ParsedHash | null {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
  const n = parsePositive(parts[1]);
  const r = parsePositive(parts[2]);
  const p = parsePositive(parts[3]);
  if (n === null || r === null || p === null) return null;
  if (n > MAX_N || n < 2 || (n & (n - 1)) !== 0 || r > MAX_R || p > MAX_P) return null;
  const salt = Buffer.from(parts[4] ?? '', 'base64');
  const key = Buffer.from(parts[5] ?? '', 'base64');
  if (salt.length === 0 || key.length === 0 || key.length > 1024) return null;
  return { n, r, p, salt, key };
}

/** False for a wrong password and for any malformed or unreasonable stored hash. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (typeof stored !== 'string') return false;
  const parsed = parseHash(stored);
  if (parsed === null) return false;
  try {
    const key = await deriveKey(password, parsed.salt, parsed.n, parsed.r, parsed.p);
    if (key.length !== parsed.key.length) return false;
    return timingSafeEqual(key, parsed.key);
  } catch {
    return false;
  }
}

// Fixed hash with the current parameters. Used so unknown accounts cost the same time as known ones.
const DUMMY_HASH = `scrypt$${N}$${R}$${P}$Zm9yLXRpbWluZy1vbmx5$${Buffer.alloc(KEY_LENGTH, 7).toString('base64')}`;

/** Runs the same work as verifyPassword against a fixed hash. Always false. */
export async function verifyDummy(password: string): Promise<false> {
  await verifyPassword(password, DUMMY_HASH);
  return false;
}

const STUDENT_LETTERS = 'abcdefghjkmnpqrstuvwxyz';
const STUDENT_DIGITS = '23456789';
const STAFF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

function pick(alphabet: string, count: number): string {
  let out = '';
  for (let i = 0; i < count; i += 1) out += alphabet.charAt(randomInt(alphabet.length));
  return out;
}

/** Five letters, a dash and five digits, for example 'kqmtv-48253'. */
export function generateStudentPassword(): string {
  return `${pick(STUDENT_LETTERS, 5)}-${pick(STUDENT_DIGITS, 5)}`;
}

/** 16 characters from an alphabet without look-alike characters. */
export function generateStaffPassword(): string {
  return pick(STAFF_ALPHABET, 16);
}

export const COMMON_PASSWORDS: readonly string[] = [
  'password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'pass1234', 'password!',
  '12345678', '123456789', '1234567890', '123123123', '1234567891', '12341234', '11111111', '00000000', '87654321', '98765432',
  '123456789a', 'abc12345', 'abcd1234', 'abcdefgh', 'abcdefg1', 'qwerty123', 'qwertyui', 'qwertyuiop', 'qwerty12', 'qwerty1234',
  'asdfghjk', 'asdfghjkl', 'zxcvbnm1', 'zxcvbnm123', '1q2w3e4r', '1q2w3e4r5t', '1qaz2wsx', 'q1w2e3r4', 'qazwsxedc', 'iloveyou',
  'iloveyou1', 'iloveu123', 'welcome1', 'welcome123', 'welcome12', 'admin123', 'admin1234', 'administrator', 'letmein1', 'letmein123',
  'changeme', 'changeme1', 'changeme123', 'trustno1', 'monkey123', 'dragon123', 'master123', 'sunshine1', 'princess1', 'football1',
  'baseball1', 'superman1', 'batman123', 'shadow123', 'michael1', 'jennifer1', 'whatever1', 'starwars1', 'freedom1', 'hello123',
  'hello1234', 'secret123', 'default123', 'test1234', 'testing123', 'guest1234', 'user1234', 'login1234', 'access123', 'computer1',
  'internet1', 'student123', 'student1', 'teacher123', 'university', 'bracu1234', 'bracu12345', 'bracuniversity', 'brac1234', 'dhaka1234',
  'bangladesh', 'bangladesh1', 'bangladesh123', 'cse220cse', 'cse2202026', 'fall2026', 'fall20261', 'spring2026', 'summer2026', 'newpassword',
];

const COMMON_SET: ReadonlySet<string> = new Set(COMMON_PASSWORDS);

export type PasswordRuleContext = {
  role: 'staff' | 'student';
  studentCode?: string | null;
  email?: string | null;
};

const MIN_LENGTH = { student: 8, staff: 12 } as const;
const MAX_LENGTH = 128;
const MIN_PART_LENGTH = 4;

/** Returns a short message when the password is not allowed, or null when it is fine. */
export function checkPasswordRules(password: string, context: PasswordRuleContext): string | null {
  const min = MIN_LENGTH[context.role];
  if (password.length < min) return `Use at least ${min} characters.`;
  if (password.length > MAX_LENGTH) return `Use ${MAX_LENGTH} characters or fewer.`;
  const lower = password.toLowerCase();
  const code = context.studentCode?.trim().toLowerCase() ?? '';
  if (code.length >= MIN_PART_LENGTH && lower.includes(code)) return 'Do not use your student ID in the password.';
  const email = context.email?.trim().toLowerCase() ?? '';
  const local = email.includes('@') ? email.slice(0, email.indexOf('@')) : '';
  if (local.length >= MIN_PART_LENGTH && lower.includes(local)) return 'Do not use your email name in the password.';
  if (COMMON_SET.has(lower)) return 'That password is too common. Choose another.';
  return null;
}
