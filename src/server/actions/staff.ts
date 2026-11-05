'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { auditStmt } from '@/lib/audit';
import { generateStaffPassword, hashPassword } from '@/lib/auth/password';
import { getDb } from '@/lib/db';
import { authSessions, courses, courseStaff, staff } from '@/lib/db/schema';
import { runBatch, type Stmt } from '@/lib/db/writes';
import { appLink, isEmailConfigured, sendMail } from '@/lib/email/mailer';
import { staffWelcome } from '@/lib/email/templates';
import { newId } from '@/lib/ids';
import { fail, ok } from '@/lib/result';
import { routes } from '@/lib/routes';
import { createAssistantSchema, setAssistantCoursesSchema, setStaffActiveSchema, staffIdSchema } from '@/lib/validation/settings';
import { ownerAction } from '@/server/action-kit';
import { loadBranding } from '@/server/services/email-templates';

const NOT_FOUND = 'Not found.';

export type EmailOutcome = 'sent' | 'failed' | 'skipped';

async function findAssistant(staffId: string) {
  const rows = await getDb().select().from(staff).where(eq(staff.id, staffId)).limit(1);
  const row = rows[0];
  return row && row.role === 'assistant' ? row : null;
}

export const createAssistant = ownerAction(createAssistantSchema, async ({ input, staff: owner }) => {
  const db = getDb();
  const taken = await db.select({ id: staff.id }).from(staff).where(eq(staff.email, input.email)).limit(1);
  if (taken.length > 0) return fail('That email already has an account.', { email: 'That email already has an account.' });

  const password = generateStaffPassword();
  const passwordHash = await hashPassword(password);
  const id = newId();
  await runBatch(db, [
    db.insert(staff).values({
      id,
      name: input.name,
      email: input.email,
      passwordHash,
      role: 'assistant',
      active: true,
      mustChangePassword: true,
      createdAt: new Date(),
    }),
    auditStmt(db, {
      courseId: null,
      actorType: 'staff',
      actorId: owner.id,
      action: 'staff.create',
      summary: JSON.stringify({ staffId: id, email: input.email, emailed: input.sendEmail }),
    }),
  ]);

  let emailed: EmailOutcome = 'skipped';
  const link = appLink(routes.staffLogin());
  if (input.sendEmail && isEmailConfigured() && link !== null) {
    const content = staffWelcome({
      branding: await loadBranding(),
      name: input.name,
      email: input.email,
      password,
      link,
      invitedBy: owner.name,
    });
    const sent = await sendMail({ to: input.email, ...content }, { courseId: null, kind: 'staff' });
    emailed = sent.ok ? 'sent' : 'failed';
  }
  return ok({ staffId: id, name: input.name, email: input.email, password, emailed });
});

export const setAssistantCourses = ownerAction(setAssistantCoursesSchema, async ({ input, staff: owner }) => {
  const person = await findAssistant(input.staffId);
  if (!person) return fail(NOT_FOUND);

  const seen = new Set<string>();
  for (const assignment of input.assignments) {
    if (seen.has(assignment.courseId)) return fail('Each course can be listed once.');
    seen.add(assignment.courseId);
  }
  const db = getDb();
  if (seen.size > 0) {
    const found = await db.select({ id: courses.id }).from(courses).where(inArray(courses.id, [...seen]));
    if (found.length !== seen.size) return fail(NOT_FOUND);
  }

  const stmts: Stmt[] = [db.delete(courseStaff).where(eq(courseStaff.staffId, person.id))];
  for (const assignment of input.assignments) {
    stmts.push(
      db.insert(courseStaff).values({
        courseId: assignment.courseId,
        staffId: person.id,
        canAttendance: assignment.attendance,
        canMarks: assignment.marks,
      }),
    );
  }
  stmts.push(
    auditStmt(db, {
      courseId: null,
      actorType: 'staff',
      actorId: owner.id,
      action: 'staff.courses',
      summary: JSON.stringify({
        staffId: person.id,
        courses: input.assignments.map((a) => ({ courseId: a.courseId, attendance: a.attendance, marks: a.marks })),
      }),
    }),
  );
  await runBatch(db, stmts);
  return ok(null);
});

export const resetStaffPassword = ownerAction(staffIdSchema, async ({ input, staff: owner }) => {
  const person = await findAssistant(input.staffId);
  if (!person) return fail(NOT_FOUND);

  const password = generateStaffPassword();
  const passwordHash = await hashPassword(password);
  const db = getDb();
  await runBatch(db, [
    db.update(staff).set({ passwordHash, mustChangePassword: true }).where(eq(staff.id, person.id)),
    db.delete(authSessions).where(and(eq(authSessions.userType, 'staff'), eq(authSessions.userId, person.id))),
    auditStmt(db, {
      courseId: null,
      actorType: 'staff',
      actorId: owner.id,
      action: 'staff.reset_password',
      summary: JSON.stringify({ staffId: person.id, email: person.email }),
    }),
  ]);
  return ok({ staffId: person.id, name: person.name, email: person.email, password });
});

export const setStaffActive = ownerAction(setStaffActiveSchema, async ({ input, staff: owner }) => {
  const person = await findAssistant(input.staffId);
  if (!person) return fail(NOT_FOUND);

  const db = getDb();
  const stmts: Stmt[] = [db.update(staff).set({ active: input.active }).where(eq(staff.id, person.id))];
  if (!input.active) {
    stmts.push(db.delete(authSessions).where(and(eq(authSessions.userType, 'staff'), eq(authSessions.userId, person.id))));
  }
  stmts.push(
    auditStmt(db, {
      courseId: null,
      actorType: 'staff',
      actorId: owner.id,
      action: input.active ? 'staff.activate' : 'staff.deactivate',
      summary: JSON.stringify({ staffId: person.id, email: person.email }),
    }),
  );
  await runBatch(db, stmts);
  return ok(null);
});
