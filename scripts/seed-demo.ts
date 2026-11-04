// Usage: npm run seed:demo
// Fills a LOCAL database with two demo courses made of invented people. Safe to run twice: a course
// that already exists (same code, section and semester) is skipped. It refuses a remote database
// unless you pass --remote.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { CourseSnapshot } from '../src/lib/snapshot';

// Load env files before any module that reads the environment. Static imports run first, so the
// app modules are imported dynamically inside main().
for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file);
}

/** App modules start with `import 'server-only'`, which throws outside Next.js. Swap it for its empty twin. */
function allowServerOnly(): void {
  const req = createRequire(path.join(process.cwd(), 'package.json'));
  const indexPath = req.resolve('server-only');
  const emptyPath = path.join(path.dirname(indexPath), 'empty.js');
  req(emptyPath);
  req.cache[indexPath] = req.cache[emptyPath];
}

// ---- Deterministic data ----

/** Small seeded generator, so every run builds the same course. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = [
  'Ayesha', 'Imran', 'Nusrat', 'Tanvir', 'Farhana', 'Rafiq', 'Sadia', 'Mahin', 'Tasnim', 'Arif', 'Bushra', 'Zahid',
  'Maliha', 'Shafin', 'Lamia', 'Rakib', 'Nabila', 'Fahim', 'Samira', 'Habib', 'Jerin', 'Kamal', 'Rubaiya', 'Sakib',
  'Tahmina', 'Wasi', 'Anika', 'Mehedi', 'Sumaiya', 'Tareq', 'Orpita', 'Nayeem', 'Mim', 'Raihan', 'Shirin', 'Yusuf',
  'Dilruba', 'Aminul', 'Rumana', 'Sohan', 'Parisa', 'Jubayer', 'Meherun', 'Iftekhar',
];

const LAST_NAMES = ['Rahman', 'Chowdhury', 'Hossain', 'Akter', 'Islam', 'Karim', 'Sultana', 'Ahmed', 'Khan', 'Sarker', 'Mondal', 'Talukder', 'Mahmud'];

type Person = { code: string; name: string; email: string };

function makePeople(count: number, idPrefix: string, offset: number, seed: number): Person[] {
  const rng = mulberry32(seed);
  const people: Person[] = [];
  for (let i = 0; i < count; i += 1) {
    const first = FIRST_NAMES[(offset + i) % FIRST_NAMES.length] ?? 'Student';
    const last = LAST_NAMES[(i * 5 + offset) % LAST_NAMES.length] ?? 'Example';
    const number = String(i + 1).padStart(2, '0');
    const serialPart = String(1100 + i * 17 + Math.floor(rng() * 5)).padStart(4, '0');
    people.push({
      code: `${idPrefix}${serialPart}`,
      name: `${first} ${last}`,
      email: `${first}.${last}.${number}@example.edu`.toLowerCase(),
    });
  }
  return people;
}

const round05 = (value: number): number => Math.round(value * 2) / 2;

const COURSE_INFO = { department: 'CSE', semester: 'Fall 2026', facultyName: 'Dr. Demo Instructor' };

/** Sunday and Tuesday classes starting on Sunday 6 September 2026. */
function classDates(count: number): string[] {
  const dates: string[] = [];
  const start = Date.UTC(2026, 8, 6);
  const day = 24 * 60 * 60 * 1000;
  for (let i = 0; i < count; i += 1) {
    const weeks = Math.floor(i / 2);
    const offset = weeks * 7 + (i % 2 === 0 ? 0 : 2);
    dates.push(new Date(start + offset * day).toISOString().slice(0, 10));
  }
  return dates;
}

const WITHDRAWN_INDEXES = new Set([11, 29]);
const LOW_ATTENDANCE_INDEXES = new Set([4, 13, 22, 33]);
const PENALIZED_INDEX = 7;
const SHARED_INDEXES = [0, 3, 6, 9, 12, 15];
const DEMO_PASSWORD_INDEXES = [0, 1, 2];
const DEMO_PASSWORDS = ['student-demo-1', 'student-demo-2', 'student-demo-3'];

type Template = ReturnType<typeof import('../src/server/services/course-snapshot').snapshotFromTemplate>;

function buildCse220(base: Template, people: Person[]): CourseSnapshot {
  const rng = mulberry32(220);
  const dates = classDates(23);
  const HELD = 14;

  const students = people.map((p, i) => ({ key: `s${i + 1}`, studentCode: p.code, name: p.name, email: p.email }));
  const enrollments = people.map((_, i) => ({
    key: `e${i + 1}`,
    studentKey: `s${i + 1}`,
    serial: i + 1,
    status: WITHDRAWN_INDEXES.has(i) ? ('withdrawn' as const) : ('active' as const),
    specialGrade: null,
    note: null,
  }));

  const sessions = dates.map((date, i) => ({
    key: `x${i + 1}`,
    date,
    label: `Lec-${i + 1}`,
    topic: null,
    counts: true,
    position: i,
  }));

  // Each student has a steady attendance habit, so the grid looks like a real class.
  const habits = people.map((_, i) => (LOW_ATTENDANCE_INDEXES.has(i) ? 0.45 + rng() * 0.15 : 0.82 + rng() * 0.17));
  const attendance: CourseSnapshot['attendance'] = [];
  people.forEach((_, i) => {
    const habit = habits[i] ?? 0.9;
    const sessionLimit = WITHDRAWN_INDEXES.has(i) ? 4 : HELD;
    for (let s = 0; s < sessionLimit; s += 1) {
      const roll = rng();
      let statusKey = 'A';
      if (roll < habit) {
        const kind = rng();
        statusKey = kind < 0.07 ? 'L' : kind < 0.1 ? 'S' : 'P';
      }
      attendance.push({ sessionKey: `x${s + 1}`, enrollmentKey: `e${i + 1}`, statusKey });
    }
  });

  // Marks come from a steady ability per student plus a little noise. A few quiz marks are left blank.
  const abilities = people.map(() => 0.5 + rng() * 0.45);
  const marks: CourseSnapshot['marks'] = [];
  const gradedItems: Array<{ key: string; max: number }> = [
    { key: 'quiz-1', max: 20 },
    { key: 'quiz-2', max: 20 },
    { key: 'quiz-3', max: 20 },
    { key: 'assignment-1', max: 10 },
    { key: 'midterm-1', max: 12 },
    { key: 'midterm-2', max: 10 },
    { key: 'midterm-3', max: 8 },
  ];
  for (const item of gradedItems) {
    people.forEach((_, i) => {
      if (WITHDRAWN_INDEXES.has(i)) return;
      if (item.key.startsWith('quiz-') && rng() < 0.06) return;
      const ability = abilities[i] ?? 0.7;
      const raw = (ability + (rng() - 0.5) * 0.3) * item.max;
      marks.push({ itemKey: item.key, enrollmentKey: `e${i + 1}`, score: Math.min(item.max, Math.max(0, round05(raw))) });
    });
  }

  const penalizedKey = `e${PENALIZED_INDEX + 1}`;
  const adjustments: CourseSnapshot['adjustments'] = [
    { key: 'adj-1', enrollmentKey: 'e1', componentKey: null, points: 1, reason: 'Class participation', visibleToStudent: true },
    { key: 'adj-2', enrollmentKey: 'e2', componentKey: 'quiz', points: 0.5, reason: 'Helped classmates in the lab', visibleToStudent: true },
    { key: 'adj-3', enrollmentKey: 'e3', componentKey: null, points: 1, reason: 'Pending review', visibleToStudent: false },
    {
      key: 'adj-integrity',
      enrollmentKey: penalizedKey,
      componentKey: 'assignment',
      points: -2,
      reason: 'Academic integrity: Assignment 1 similarity',
      visibleToStudent: true,
      caseKey: 'case-1',
    },
  ];
  const integrityCases: CourseSnapshot['integrityCases'] = [
    {
      key: 'case-1',
      enrollmentKey: penalizedKey,
      itemKey: 'assignment-1',
      title: 'Assignment 1 similarity',
      similarity: 62,
      aiPercent: 18,
      link: 'https://example.edu/similarity/report-1',
      status: 'penalized',
      penaltyPoints: 2,
      penaltyComponentKey: 'assignment',
      note: 'Demo case. Discussed with the student.',
    },
  ];

  const published = new Set(['quiz-1', 'quiz-2', 'quiz-3', 'assignment-1', 'midterm-1', 'midterm-2', 'midterm-3']);
  return {
    ...base,
    items: base.items.map((item) => ({ ...item, published: published.has(item.key) })),
    sessions,
    students,
    enrollments,
    marks,
    attendance,
    adjustments,
    integrityCases,
  };
}

function buildCse470(base: Template, shared: Person[], fresh: Person[]): CourseSnapshot {
  const people = [...shared, ...fresh];
  return {
    ...base,
    students: people.map((p, i) => ({ key: `s${i + 1}`, studentCode: p.code, name: p.name, email: p.email })),
    enrollments: people.map((_, i) => ({
      key: `e${i + 1}`,
      studentKey: `s${i + 1}`,
      serial: i + 1,
      status: 'active' as const,
      specialGrade: null,
      note: null,
    })),
  };
}

// ---- Main ----

function describeHost(url: string): string {
  if (url.startsWith('file:')) return `local file ${url.slice('file:'.length)}`;
  try {
    return new URL(url.replace(/^libsql:/, 'https:')).host;
  } catch {
    return 'unknown host';
  }
}

async function main(): Promise<number> {
  allowServerOnly();
  const { getEnv } = await import('../src/lib/env');
  const { databaseUrl } = getEnv();
  if (databaseUrl === null) {
    console.error('No database is configured. Set DATABASE_URL (for example file:./data/portal.db).');
    return 1;
  }
  console.log(`Database: ${describeHost(databaseUrl)}`);
  if (!databaseUrl.startsWith('file:') && !process.argv.includes('--remote')) {
    console.error('This is a remote database. The demo data is for local use. Run again with --remote if you really mean it.');
    return 1;
  }

  const { and, eq } = await import('drizzle-orm');
  const { getDb } = await import('../src/lib/db');
  const { courses, staff, students } = await import('../src/lib/db/schema');
  const { newId } = await import('../src/lib/ids');
  const { hashPassword } = await import('../src/lib/auth/password');
  const { insertCourseSnapshot, snapshotFromTemplate } = await import('../src/server/services/course-snapshot');

  const db = getDb();
  const created: string[] = [];
  const skipped: string[] = [];

  // Owner, only when nobody can sign in yet.
  const ownerEmail = 'owner@example.edu';
  const ownerPassword = process.env.SEED_OWNER_PASSWORD?.trim() || 'owner-demo-pass-2026';
  const existingStaff = await db.select({ id: staff.id }).from(staff).limit(1);
  let ownerCreated = false;
  if (existingStaff.length === 0) {
    await db.insert(staff).values({
      id: newId(),
      name: 'Demo Owner',
      email: ownerEmail,
      passwordHash: await hashPassword(ownerPassword),
      role: 'owner',
      active: true,
      mustChangePassword: false,
      createdAt: new Date(),
    });
    ownerCreated = true;
    created.push(`owner account ${ownerEmail}`);
  }

  const people220 = makePeople(36, '2430', 0, 1220);
  const shared = SHARED_INDEXES.flatMap((i) => (people220[i] ? [people220[i]] : []));
  const fresh470 = makePeople(6, '2431', 20, 470);

  const courseExists = async (code: string, section: string): Promise<boolean> => {
    const rows = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.code, code), eq(courses.section, section), eq(courses.semester, COURSE_INFO.semester)))
      .limit(1);
    return rows.length > 0;
  };

  if (await courseExists('CSE220', '1')) {
    skipped.push('CSE220 section 1 (already exists)');
  } else {
    const base = snapshotFromTemplate('bracu-theory', { code: 'CSE220', title: 'Data Structures', section: '1', ...COURSE_INFO });
    const snapshot = buildCse220(base, people220);
    const result = await insertCourseSnapshot(snapshot, { staffId: null }, { includeData: true });
    created.push(
      `CSE220 Data Structures, section 1: ${snapshot.students.length} students (${WITHDRAWN_INDEXES.size} withdrawn), ` +
        `${snapshot.sessions.length} sessions (14 held), ${snapshot.marks.length} marks, ${snapshot.adjustments.length} adjustments, ` +
        `${snapshot.integrityCases.length} integrity case`,
    );
    for (const warning of result.warnings) console.warn(`Warning: ${warning}`);

    // Known passwords for three students, so the student portal can be tried right away.
    for (const [position, index] of DEMO_PASSWORD_INDEXES.entries()) {
      const person = people220[index];
      const password = DEMO_PASSWORDS[position];
      if (!person || !password) continue;
      await db
        .update(students)
        .set({ passwordHash: await hashPassword(password), passwordSetAt: new Date(), mustChangePassword: false })
        .where(eq(students.studentCode, person.code));
    }
  }

  if (await courseExists('CSE470', '3')) {
    skipped.push('CSE470 section 3 (already exists)');
  } else {
    const base = snapshotFromTemplate('simple', { code: 'CSE470', title: 'Software Engineering', section: '3', ...COURSE_INFO });
    const snapshot = buildCse470(base, shared, fresh470);
    const result = await insertCourseSnapshot(snapshot, { staffId: null }, { includeData: true });
    created.push(`CSE470 Software Engineering, section 3: ${snapshot.students.length} students (${shared.length} also in CSE220)`);
    for (const warning of result.warnings) console.warn(`Warning: ${warning}`);
  }

  console.log('');
  if (created.length > 0) {
    console.log('Created:');
    for (const line of created) console.log(`  ${line}`);
  }
  if (skipped.length > 0) {
    console.log('Skipped:');
    for (const line of skipped) console.log(`  ${line}`);
  }

  console.log('');
  console.log('Demo logins (local use only):');
  const owner = (await db.select().from(staff).where(eq(staff.email, ownerEmail)).limit(1))[0];
  if (owner) {
    console.log(`  Staff, at /staff/login: ${ownerEmail}${ownerCreated ? ` / ${ownerPassword}` : ' (password as set when the owner was created)'}`);
  } else {
    console.log('  Staff: the database already had staff accounts, so no demo owner was added.');
  }
  for (const [position, index] of DEMO_PASSWORD_INDEXES.entries()) {
    const person = people220[index];
    const password = DEMO_PASSWORDS[position];
    if (!person || !password) continue;
    const row = (await db.select({ hash: students.passwordHash }).from(students).where(eq(students.studentCode, person.code)).limit(1))[0];
    if (row?.hash) console.log(`  Student, at /: ${person.code} (or ${person.email}) / ${password}   ${person.name}, CSE220`);
  }
  return 0;
}

main().then(
  (code) => {
    process.exit(code);
  },
  (error: unknown) => {
    console.error('Seed failed:', error instanceof Error ? error.message : 'unknown error');
    process.exit(1);
  },
);
