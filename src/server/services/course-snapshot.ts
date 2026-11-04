import 'server-only';
import { eq, inArray } from 'drizzle-orm';
import { auditStmt } from '@/lib/audit';
import { getDb, type Db } from '@/lib/db';
import { deleteCourseStmts } from '@/lib/db/deletes';
import {
  adjustments,
  attendance,
  classSessions,
  components,
  courses,
  enrollments,
  integrityCases,
  items,
  marks,
  students,
} from '@/lib/db/schema';
import { runBatch, type Stmt } from '@/lib/db/writes';
import { newId } from '@/lib/ids';
import { DEFAULT_COURSE_SETTINGS, parseCourseSettings } from '@/lib/settings/course-settings';
import { COURSE_TEMPLATES } from '@/lib/settings/templates';
import { courseSnapshotSchema, type CourseSnapshot } from '@/lib/snapshot';
import { isValidEmail, normalizeCourseCode, normalizeEmail, normalizeSemester, normalizeStudentCode } from '@/lib/students';

type Actor = { staffId: string | null };

export type CourseInfo = { code: string; title: string; section: string; semester: string; department: string; facultyName: string };

export type ExportOptions = { includeData: boolean; includeSessions?: boolean };

export type InsertOptions = {
  includeData: boolean;
  includeSessions?: boolean;
  unpublishItems?: boolean;
  overrides?: Partial<CourseInfo>;
};

export class SnapshotValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotValidationError';
  }
}

const ROW_CHUNK = 500;
const MAX_BATCH_STATEMENTS = 250;

function chunks<T>(values: readonly T[], size = ROW_CHUNK): T[][] {
  const parts: T[][] = [];
  for (let start = 0; start < values.length; start += size) parts.push(values.slice(start, start + size));
  return parts;
}

/** Snapshot keys are map keys only: sequential and unrelated to database ids. */
function keyed<T extends { id: string }>(rows: readonly T[], prefix: string): Map<string, string> {
  return new Map(rows.map((row, index) => [row.id, `${prefix}${index + 1}`]));
}

function need(map: Map<string, string>, id: string | null): string {
  const key = id === null ? undefined : map.get(id);
  if (key === undefined) throw new Error('Course data references a row outside the course.');
  return key;
}

/**
 * Builds a snapshot from an explicit column allowlist. With includeData false the snapshot holds
 * structure only (settings, components, items, optionally sessions): no students, no marks.
 * With includeData true it also holds the roster (with notes), marks, attendance, bonus and
 * integrity cases. Password data, staff, sessions, resets, rate limits, email and audit logs are never read.
 */
export async function exportCourseSnapshot(courseId: string, opts: ExportOptions): Promise<CourseSnapshot> {
  const db = getDb();
  const withData = opts.includeData;
  const withSessions = withData || opts.includeSessions === true;

  const [courseRows, componentRows, itemRows, sessionRows, enrollmentRows, markRows, attendanceRows, adjustmentRows, caseRows] =
    await db.batch([
      db
        .select({
          code: courses.code,
          title: courses.title,
          section: courses.section,
          semester: courses.semester,
          department: courses.department,
          facultyName: courses.facultyName,
          settings: courses.settings,
        })
        .from(courses)
        .where(eq(courses.id, courseId)),
      db
        .select({
          id: components.id,
          name: components.name,
          weight: components.weight,
          aggregation: components.aggregation,
          bestN: components.bestN,
          capAtWeight: components.capAtWeight,
          decimals: components.decimals,
          position: components.position,
        })
        .from(components)
        .where(eq(components.courseId, courseId))
        .orderBy(components.position, components.createdAt, components.id),
      db
        .select({
          id: items.id,
          componentId: items.componentId,
          name: items.name,
          maxMarks: items.maxMarks,
          kind: items.kind,
          coTag: items.coTag,
          date: items.date,
          published: items.published,
          position: items.position,
        })
        .from(items)
        .where(eq(items.courseId, courseId))
        .orderBy(items.position, items.createdAt, items.id),
      db
        .select({
          id: classSessions.id,
          date: classSessions.date,
          label: classSessions.label,
          topic: classSessions.topic,
          counts: classSessions.counts,
          position: classSessions.position,
        })
        .from(classSessions)
        .where(eq(classSessions.courseId, courseId))
        .orderBy(classSessions.date, classSessions.position, classSessions.id),
      db
        .select({
          id: enrollments.id,
          studentId: students.id,
          studentCode: students.studentCode,
          name: students.name,
          email: students.email,
          serial: enrollments.serial,
          status: enrollments.status,
          specialGrade: enrollments.specialGrade,
          note: enrollments.note,
        })
        .from(enrollments)
        .innerJoin(students, eq(students.id, enrollments.studentId))
        .where(eq(enrollments.courseId, courseId))
        .orderBy(enrollments.serial, students.studentCode),
      db
        .select({ itemId: marks.itemId, enrollmentId: marks.enrollmentId, score: marks.score })
        .from(marks)
        .innerJoin(items, eq(items.id, marks.itemId))
        .where(eq(items.courseId, courseId)),
      db
        .select({ sessionId: attendance.sessionId, enrollmentId: attendance.enrollmentId, statusKey: attendance.statusKey })
        .from(attendance)
        .innerJoin(classSessions, eq(classSessions.id, attendance.sessionId))
        .where(eq(classSessions.courseId, courseId)),
      db
        .select({
          id: adjustments.id,
          enrollmentId: adjustments.enrollmentId,
          componentId: adjustments.componentId,
          points: adjustments.points,
          reason: adjustments.reason,
          visibleToStudent: adjustments.visibleToStudent,
          integrityCaseId: adjustments.integrityCaseId,
        })
        .from(adjustments)
        .where(eq(adjustments.courseId, courseId))
        .orderBy(adjustments.createdAt, adjustments.id),
      db
        .select({
          id: integrityCases.id,
          enrollmentId: integrityCases.enrollmentId,
          itemId: integrityCases.itemId,
          title: integrityCases.title,
          similarity: integrityCases.similarity,
          aiPercent: integrityCases.aiPercent,
          link: integrityCases.link,
          status: integrityCases.status,
          penaltyPoints: integrityCases.penaltyPoints,
          penaltyComponentId: integrityCases.penaltyComponentId,
          note: integrityCases.note,
        })
        .from(integrityCases)
        .where(eq(integrityCases.courseId, courseId))
        .orderBy(integrityCases.createdAt, integrityCases.id),
    ]);

  const course = courseRows[0];
  if (!course) throw new Error('Course not found');

  const componentKeys = keyed(componentRows, 'c');
  const itemKeys = keyed(itemRows, 'i');
  const sessionKeys = keyed(sessionRows, 'x');
  const roster = withData ? enrollmentRows : [];
  const enrollmentKeys = keyed(roster, 'e');
  const studentKeys = new Map(roster.map((row, index) => [row.studentId, `s${index + 1}`]));
  const caseKeys = keyed(caseRows, 'k');

  const snapshot: CourseSnapshot = {
    version: 1,
    kind: 'course',
    exportedAt: Date.now(),
    course: {
      code: course.code,
      title: course.title,
      section: course.section,
      semester: course.semester,
      department: course.department,
      facultyName: course.facultyName,
    },
    settings: parseCourseSettings(course.settings),
    components: componentRows.map((c) => ({
      key: need(componentKeys, c.id),
      name: c.name,
      weight: c.weight,
      aggregation: c.aggregation,
      bestN: c.bestN,
      capAtWeight: c.capAtWeight,
      decimals: c.decimals,
      position: c.position,
    })),
    items: itemRows.map((i) => ({
      key: need(itemKeys, i.id),
      componentKey: need(componentKeys, i.componentId),
      name: i.name,
      maxMarks: i.maxMarks,
      kind: i.kind,
      coTag: i.coTag,
      date: i.date,
      published: i.published,
      position: i.position,
    })),
    sessions: withSessions
      ? sessionRows.map((s) => ({
          key: need(sessionKeys, s.id),
          date: s.date,
          label: s.label,
          topic: s.topic,
          counts: s.counts,
          position: s.position,
        }))
      : [],
    students: roster.map((row) => ({
      key: need(studentKeys, row.studentId),
      studentCode: row.studentCode,
      name: row.name,
      email: row.email,
    })),
    enrollments: roster.map((row) => ({
      key: need(enrollmentKeys, row.id),
      studentKey: need(studentKeys, row.studentId),
      serial: row.serial,
      status: row.status,
      specialGrade: row.specialGrade,
      note: row.note,
    })),
    marks: withData
      ? markRows.map((m) => ({ itemKey: need(itemKeys, m.itemId), enrollmentKey: need(enrollmentKeys, m.enrollmentId), score: m.score }))
      : [],
    attendance: withData
      ? attendanceRows.map((a) => ({
          sessionKey: need(sessionKeys, a.sessionId),
          enrollmentKey: need(enrollmentKeys, a.enrollmentId),
          statusKey: a.statusKey,
        }))
      : [],
    adjustments: withData
      ? adjustmentRows.map((a, index) => ({
          key: `a${index + 1}`,
          enrollmentKey: need(enrollmentKeys, a.enrollmentId),
          componentKey: a.componentId === null ? null : need(componentKeys, a.componentId),
          points: a.points,
          reason: a.reason,
          visibleToStudent: a.visibleToStudent,
          ...(a.integrityCaseId === null ? {} : { caseKey: need(caseKeys, a.integrityCaseId) }),
        }))
      : [],
    integrityCases: withData
      ? caseRows.map((c) => ({
          key: need(caseKeys, c.id),
          enrollmentKey: need(enrollmentKeys, c.enrollmentId),
          itemKey: c.itemId === null ? null : need(itemKeys, c.itemId),
          title: c.title,
          similarity: c.similarity,
          aiPercent: c.aiPercent,
          link: c.link,
          status: c.status,
          penaltyPoints: c.penaltyPoints,
          penaltyComponentKey: c.penaltyComponentId === null ? null : need(componentKeys, c.penaltyComponentId),
          note: c.note,
        }))
      : [],
  };
  return snapshot;
}

async function existingStudents(db: Db, field: 'code' | 'email', values: string[]) {
  const found: Array<{ id: string; studentCode: string; email: string | null }> = [];
  for (const part of chunks([...new Set(values)])) {
    found.push(
      ...(await db
        .select({ id: students.id, studentCode: students.studentCode, email: students.email })
        .from(students)
        .where(inArray(field === 'code' ? students.studentCode : students.email, part))),
    );
  }
  return found;
}

function validate(snapshot: CourseSnapshot): CourseSnapshot {
  const parsed = courseSnapshotSchema.safeParse(snapshot);
  if (parsed.success) return parsed.data;
  const first = parsed.error.issues[0];
  const where = first && first.path.length > 0 ? ` (${first.path.join('.')})` : '';
  throw new SnapshotValidationError(`Invalid course data: ${first?.message ?? 'unknown problem'}${where}`);
}

function trimmed(value: string | undefined, fallback: string): string {
  return (value ?? fallback).trim();
}

/** Splits statements into batches of at most 250, keeping order (parents come before children). */
function toBatches(stmts: Stmt[]): Stmt[][] {
  return chunks(stmts, MAX_BATCH_STATEMENTS);
}

/**
 * Creates a new course from a snapshot. Every row gets a fresh id. Students are matched by student ID and
 * never modified; unknown students are created without a password. When the work needs more than one batch
 * and a later batch fails, the new course is deleted again and the error is rethrown.
 */
export async function insertCourseSnapshot(
  input: CourseSnapshot,
  actor: Actor,
  opts: InsertOptions,
): Promise<{ courseId: string; warnings: string[] }> {
  const snapshot = validate(input);
  const db = getDb();
  const warnings: string[] = [];
  const withData = opts.includeData;
  const withSessions = withData || opts.includeSessions === true;
  const now = new Date();

  const info: CourseInfo = {
    code: normalizeCourseCode(trimmed(opts.overrides?.code, snapshot.course.code)),
    title: trimmed(opts.overrides?.title, snapshot.course.title),
    section: trimmed(opts.overrides?.section, snapshot.course.section),
    semester: normalizeSemester(trimmed(opts.overrides?.semester, snapshot.course.semester)),
    department: trimmed(opts.overrides?.department, snapshot.course.department),
    facultyName: trimmed(opts.overrides?.facultyName, snapshot.course.facultyName),
  };
  if (info.code === '') throw new SnapshotValidationError('Course code is required.');
  if (info.title === '') throw new SnapshotValidationError('Course title is required.');
  if (info.semester === '') throw new SnapshotValidationError('Semester is required.');

  // Students: match by ID, create the rest.
  const prepared = snapshot.students.map((s) => {
    const code = normalizeStudentCode(s.studentCode);
    if (code === null) throw new SnapshotValidationError('A student has no ID.');
    return { key: s.key, code, name: s.name.trim(), email: normalizeEmail(s.email) };
  });
  const codeSet = new Set<string>();
  for (const s of prepared) {
    if (codeSet.has(s.code)) throw new SnapshotValidationError(`Duplicate student ID ${s.code}.`);
    codeSet.add(s.code);
  }
  const known = await existingStudents(db, 'code', prepared.map((s) => s.code));
  const knownByCode = new Map(known.map((s) => [s.studentCode, s.id]));
  const emailsToCheck = prepared.flatMap((s) => (s.email !== null && !knownByCode.has(s.code) ? [s.email] : []));
  const takenEmails = new Set((await existingStudents(db, 'email', emailsToCheck)).flatMap((s) => (s.email === null ? [] : [s.email])));

  const studentIds = new Map<string, string>();
  const newStudents: Array<typeof students.$inferInsert> = [];
  for (const s of prepared) {
    const existingId = knownByCode.get(s.code);
    if (existingId !== undefined) {
      studentIds.set(s.key, existingId);
      continue;
    }
    let email = s.email;
    if (email !== null && (!isValidEmail(email) || takenEmails.has(email))) {
      warnings.push(`Student ${s.code} was added without an email because ${email} is not usable or belongs to another student.`);
      email = null;
    }
    if (email !== null) takenEmails.add(email);
    const id = newId();
    studentIds.set(s.key, id);
    newStudents.push({ id, studentCode: s.code, name: s.name, email, createdAt: now });
  }

  const courseId = newId();
  const idOf = (map: Map<string, string>, key: string): string => {
    const id = map.get(key);
    if (id === undefined) throw new SnapshotValidationError('Course data has a broken reference.');
    return id;
  };
  const componentIds = new Map(snapshot.components.map((c) => [c.key, newId()]));
  const itemIds = new Map(snapshot.items.map((i) => [i.key, newId()]));
  const sessionIds = new Map((withSessions ? snapshot.sessions : []).map((s) => [s.key, newId()]));
  const enrollmentIds = new Map(snapshot.enrollments.map((e) => [e.key, newId()]));
  const caseIds = new Map((withData ? snapshot.integrityCases : []).map((c) => [c.key, newId()]));

  const stmts: Stmt[] = [];
  stmts.push(
    db.insert(courses).values({
      id: courseId,
      ...info,
      settings: parseCourseSettings(snapshot.settings),
      archived: false,
      createdAt: now,
      updatedAt: now,
    }),
  );
  for (const part of chunks(newStudents)) stmts.push(db.insert(students).values(part));
  for (const part of chunks(snapshot.components)) {
    stmts.push(
      db.insert(components).values(
        part.map((c) => ({
          id: idOf(componentIds, c.key),
          courseId,
          name: c.name,
          weight: c.weight,
          aggregation: c.aggregation,
          bestN: c.bestN,
          capAtWeight: c.capAtWeight,
          decimals: c.decimals,
          position: c.position,
          createdAt: now,
        })),
      ),
    );
  }
  for (const part of chunks(snapshot.enrollments)) {
    stmts.push(
      db.insert(enrollments).values(
        part.map((e) => ({
          id: idOf(enrollmentIds, e.key),
          courseId,
          studentId: idOf(studentIds, e.studentKey),
          serial: e.serial,
          status: e.status,
          specialGrade: e.specialGrade,
          note: withData ? e.note : null,
          createdAt: now,
        })),
      ),
    );
  }
  if (withSessions) {
    for (const part of chunks(snapshot.sessions)) {
      stmts.push(
        db.insert(classSessions).values(
          part.map((s) => ({
            id: idOf(sessionIds, s.key),
            courseId,
            date: s.date,
            label: s.label,
            topic: s.topic,
            counts: s.counts,
            position: s.position,
            createdAt: now,
          })),
        ),
      );
    }
  }
  for (const part of chunks(snapshot.items)) {
    stmts.push(
      db.insert(items).values(
        part.map((i) => ({
          id: idOf(itemIds, i.key),
          courseId,
          componentId: idOf(componentIds, i.componentKey),
          name: i.name,
          maxMarks: i.maxMarks,
          kind: i.kind,
          coTag: i.coTag,
          date: i.date,
          published: opts.unpublishItems === true ? false : i.published,
          position: i.position,
          createdAt: now,
        })),
      ),
    );
  }
  if (withData) {
    for (const part of chunks(snapshot.integrityCases)) {
      stmts.push(
        db.insert(integrityCases).values(
          part.map((c) => ({
            id: idOf(caseIds, c.key),
            courseId,
            enrollmentId: idOf(enrollmentIds, c.enrollmentKey),
            itemId: c.itemKey === null ? null : idOf(itemIds, c.itemKey),
            title: c.title,
            similarity: c.similarity,
            aiPercent: c.aiPercent,
            link: c.link,
            status: c.status,
            penaltyPoints: c.penaltyPoints,
            penaltyComponentId: c.penaltyComponentKey === null ? null : idOf(componentIds, c.penaltyComponentKey),
            note: c.note,
            createdAt: now,
            updatedAt: now,
          })),
        ),
      );
    }
    for (const part of chunks(snapshot.adjustments)) {
      stmts.push(
        db.insert(adjustments).values(
          part.map((a) => ({
            id: newId(),
            courseId,
            enrollmentId: idOf(enrollmentIds, a.enrollmentKey),
            componentId: a.componentKey === null ? null : idOf(componentIds, a.componentKey),
            points: a.points,
            reason: a.reason,
            visibleToStudent: a.visibleToStudent,
            integrityCaseId: a.caseKey === undefined ? null : idOf(caseIds, a.caseKey),
            createdAt: now,
            createdBy: actor.staffId,
          })),
        ),
      );
    }
    for (const part of chunks(snapshot.marks)) {
      stmts.push(
        db.insert(marks).values(
          part.map((m) => ({
            itemId: idOf(itemIds, m.itemKey),
            enrollmentId: idOf(enrollmentIds, m.enrollmentKey),
            score: m.score,
            updatedAt: now,
            updatedBy: actor.staffId,
          })),
        ),
      );
    }
    for (const part of chunks(snapshot.attendance)) {
      stmts.push(
        db.insert(attendance).values(
          part.map((a) => ({
            sessionId: idOf(sessionIds, a.sessionKey),
            enrollmentId: idOf(enrollmentIds, a.enrollmentKey),
            statusKey: a.statusKey,
            updatedAt: now,
            updatedBy: actor.staffId,
          })),
        ),
      );
    }
  }
  stmts.push(
    auditStmt(db, {
      courseId,
      actorType: actor.staffId === null ? 'system' : 'staff',
      actorId: actor.staffId,
      action: 'course.create',
      summary: JSON.stringify({
        code: info.code,
        section: info.section,
        semester: info.semester,
        components: snapshot.components.length,
        items: snapshot.items.length,
        students: snapshot.enrollments.length,
        newStudents: newStudents.length,
        sessions: withSessions ? snapshot.sessions.length : 0,
        marks: withData ? snapshot.marks.length : 0,
        attendance: withData ? snapshot.attendance.length : 0,
        includeData: withData,
      }),
    }),
  );

  const batches = toBatches(stmts);
  if (batches.length === 1) {
    await runBatch(db, stmts);
    return { courseId, warnings };
  }
  try {
    for (const batch of batches) await runBatch(db, batch);
  } catch (error) {
    try {
      await runBatch(db, deleteCourseStmts(db, courseId));
    } catch (cleanupError) {
      console.error('Could not remove a partly created course', courseId, cleanupError);
    }
    throw error;
  }
  return { courseId, warnings };
}

/** A new-course snapshot with the structure of a template and no people or data. */
export function snapshotFromTemplate(templateId: 'bracu-theory' | 'simple' | 'blank', info: CourseInfo): CourseSnapshot {
  const template = COURSE_TEMPLATES.find((t) => t.id === templateId);
  if (!template) throw new Error(`Unknown template ${templateId}`);
  return {
    version: 1,
    kind: 'course',
    course: { ...info },
    settings: structuredClone(DEFAULT_COURSE_SETTINGS),
    components: structuredClone(template.snapshot.components),
    items: structuredClone(template.snapshot.items),
    sessions: [],
    students: [],
    enrollments: [],
    marks: [],
    attendance: [],
    adjustments: [],
    integrityCases: [],
  };
}
