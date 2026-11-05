import { index, integer, primaryKey, real, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';

// Foreign keys are declared for documentation and local checks. Turso over HTTP does not enforce
// them and the app never relies on cascades: every delete goes through ./deletes.ts.

const now = () => new Date();
const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' });
const createdAt = () => timestamp('created_at').notNull().$defaultFn(now);

export const staff = sqliteTable('staff', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['owner', 'assistant'] }).notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  mustChangePassword: integer('must_change_password', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  lastLoginAt: timestamp('last_login_at'),
});

export const students = sqliteTable('students', {
  id: text('id').primaryKey(),
  studentCode: text('student_code').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  passwordSetAt: timestamp('password_set_at'),
  mustChangePassword: integer('must_change_password', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  lastLoginAt: timestamp('last_login_at'),
});

export const courses = sqliteTable('courses', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  title: text('title').notNull(),
  section: text('section').notNull(),
  semester: text('semester').notNull(),
  department: text('department').notNull(),
  facultyName: text('faculty_name').notNull(),
  settings: text('settings', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at').notNull().$defaultFn(now),
});

// The primary key starts with course_id, so no separate course_id index is needed here.
export const courseStaff = sqliteTable(
  'course_staff',
  {
    courseId: text('course_id').notNull().references(() => courses.id),
    staffId: text('staff_id').notNull().references(() => staff.id),
    canAttendance: integer('can_attendance', { mode: 'boolean' }).notNull().default(false),
    canMarks: integer('can_marks', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.courseId, t.staffId] }), index('course_staff_staff_id_idx').on(t.staffId)],
);

// unique(course_id, student_id) already serves course_id lookups.
export const enrollments = sqliteTable(
  'enrollments',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id').notNull().references(() => courses.id),
    studentId: text('student_id').notNull().references(() => students.id),
    serial: integer('serial'),
    status: text('status', { enum: ['active', 'withdrawn'] }).notNull().default('active'),
    specialGrade: text('special_grade', { enum: ['I', 'P'] }),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [unique('enrollments_course_student_unq').on(t.courseId, t.studentId), index('enrollments_student_id_idx').on(t.studentId)],
);

export const components = sqliteTable(
  'components',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id').notNull().references(() => courses.id),
    name: text('name').notNull(),
    weight: real('weight').notNull(),
    aggregation: text('aggregation', { enum: ['sum', 'average', 'best_n'] }).notNull(),
    bestN: integer('best_n'),
    capAtWeight: integer('cap_at_weight', { mode: 'boolean' }).notNull().default(true),
    decimals: integer('decimals'),
    position: integer('position').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('components_course_id_idx').on(t.courseId)],
);

export const items = sqliteTable(
  'items',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id').notNull().references(() => courses.id),
    componentId: text('component_id').notNull().references(() => components.id),
    name: text('name').notNull(),
    maxMarks: real('max_marks').notNull(),
    kind: text('kind', { enum: ['regular', 'bonus'] }).notNull().default('regular'),
    coTag: text('co_tag'),
    date: text('date'),
    published: integer('published', { mode: 'boolean' }).notNull().default(false),
    position: integer('position').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('items_course_id_idx').on(t.courseId)],
);

export const marks = sqliteTable(
  'marks',
  {
    itemId: text('item_id').notNull().references(() => items.id),
    enrollmentId: text('enrollment_id').notNull().references(() => enrollments.id),
    score: real('score').notNull(),
    updatedAt: timestamp('updated_at').notNull().$defaultFn(now),
    updatedBy: text('updated_by'),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.enrollmentId] }), index('marks_enrollment_id_idx').on(t.enrollmentId)],
);

export const classSessions = sqliteTable(
  'class_sessions',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id').notNull().references(() => courses.id),
    date: text('date').notNull(),
    label: text('label').notNull(),
    topic: text('topic'),
    counts: integer('counts', { mode: 'boolean' }).notNull().default(true),
    position: integer('position').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('class_sessions_course_id_idx').on(t.courseId)],
);

export const attendance = sqliteTable(
  'attendance',
  {
    sessionId: text('session_id').notNull().references(() => classSessions.id),
    enrollmentId: text('enrollment_id').notNull().references(() => enrollments.id),
    statusKey: text('status_key').notNull(),
    updatedAt: timestamp('updated_at').notNull().$defaultFn(now),
    updatedBy: text('updated_by'),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.enrollmentId] }), index('attendance_enrollment_id_idx').on(t.enrollmentId)],
);

export const integrityCases = sqliteTable(
  'integrity_cases',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id').notNull().references(() => courses.id),
    enrollmentId: text('enrollment_id').notNull().references(() => enrollments.id),
    itemId: text('item_id').references(() => items.id),
    title: text('title').notNull(),
    similarity: real('similarity'),
    aiPercent: real('ai_percent'),
    link: text('link'),
    status: text('status', { enum: ['open', 'penalized', 'cleared'] }).notNull().default('open'),
    penaltyPoints: real('penalty_points'),
    penaltyComponentId: text('penalty_component_id').references(() => components.id),
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at').notNull().$defaultFn(now),
  },
  (t) => [index('integrity_cases_course_id_idx').on(t.courseId)],
);

export const adjustments = sqliteTable(
  'adjustments',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id').notNull().references(() => courses.id),
    enrollmentId: text('enrollment_id').notNull().references(() => enrollments.id),
    componentId: text('component_id').references(() => components.id),
    points: real('points').notNull(),
    reason: text('reason').notNull(),
    // YYYY-MM-DD chosen by the teacher. Null on rows made before this column existed: show created_at instead.
    date: text('date'),
    visibleToStudent: integer('visible_to_student', { mode: 'boolean' }).notNull().default(true),
    integrityCaseId: text('integrity_case_id').references(() => integrityCases.id),
    createdAt: createdAt(),
    createdBy: text('created_by'),
  },
  (t) => [index('adjustments_course_id_idx').on(t.courseId)],
);

export const authSessions = sqliteTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(),
    userType: text('user_type', { enum: ['staff', 'student'] }).notNull(),
    userId: text('user_id').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at').notNull().$defaultFn(now),
  },
  (t) => [index('auth_sessions_user_id_idx').on(t.userId)],
);

export const passwordResets = sqliteTable(
  'password_resets',
  {
    id: text('id').primaryKey(),
    userType: text('user_type', { enum: ['staff', 'student'] }).notNull(),
    userId: text('user_id').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdAt: createdAt(),
  },
  (t) => [index('password_resets_user_id_idx').on(t.userId)],
);

export const rateLimits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  windowStart: integer('window_start').notNull(),
});

export const emailLog = sqliteTable(
  'email_log',
  {
    id: text('id').primaryKey(),
    // No foreign key: log rows survive course deletion.
    courseId: text('course_id'),
    studentId: text('student_id').references(() => students.id),
    toEmail: text('to_email').notNull(),
    kind: text('kind', {
      enum: ['credentials', 'marks', 'report', 'attendance', 'reset', 'test', 'staff', 'backup', 'notice'],
    }).notNull(),
    subject: text('subject').notNull(),
    status: text('status', { enum: ['sent', 'failed'] }).notNull(),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [index('email_log_course_id_idx').on(t.courseId), index('email_log_created_at_idx').on(t.createdAt)],
);

export const auditLog = sqliteTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    // No foreign key: log rows survive course deletion.
    courseId: text('course_id'),
    actorType: text('actor_type', { enum: ['staff', 'student', 'system'] }).notNull(),
    actorId: text('actor_id'),
    action: text('action').notNull(),
    summary: text('summary').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('audit_log_course_created_idx').on(t.courseId, t.createdAt)],
);

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
  updatedAt: timestamp('updated_at').notNull().$defaultFn(now),
});

export type StaffRow = typeof staff.$inferSelect;
export type StaffInsert = typeof staff.$inferInsert;
export type StudentRow = typeof students.$inferSelect;
export type StudentInsert = typeof students.$inferInsert;
export type CourseRow = typeof courses.$inferSelect;
export type CourseInsert = typeof courses.$inferInsert;
export type CourseStaffRow = typeof courseStaff.$inferSelect;
export type CourseStaffInsert = typeof courseStaff.$inferInsert;
export type EnrollmentRow = typeof enrollments.$inferSelect;
export type EnrollmentInsert = typeof enrollments.$inferInsert;
export type ComponentRow = typeof components.$inferSelect;
export type ComponentInsert = typeof components.$inferInsert;
export type ItemRow = typeof items.$inferSelect;
export type ItemInsert = typeof items.$inferInsert;
export type MarkRow = typeof marks.$inferSelect;
export type MarkInsert = typeof marks.$inferInsert;
export type ClassSessionRow = typeof classSessions.$inferSelect;
export type ClassSessionInsert = typeof classSessions.$inferInsert;
export type AttendanceRow = typeof attendance.$inferSelect;
export type AttendanceInsert = typeof attendance.$inferInsert;
export type AdjustmentRow = typeof adjustments.$inferSelect;
export type AdjustmentInsert = typeof adjustments.$inferInsert;
export type IntegrityCaseRow = typeof integrityCases.$inferSelect;
export type IntegrityCaseInsert = typeof integrityCases.$inferInsert;
export type AuthSessionRow = typeof authSessions.$inferSelect;
export type AuthSessionInsert = typeof authSessions.$inferInsert;
export type PasswordResetRow = typeof passwordResets.$inferSelect;
export type PasswordResetInsert = typeof passwordResets.$inferInsert;
export type RateLimitRow = typeof rateLimits.$inferSelect;
export type RateLimitInsert = typeof rateLimits.$inferInsert;
export type EmailLogRow = typeof emailLog.$inferSelect;
export type EmailLogInsert = typeof emailLog.$inferInsert;
export type AuditLogRow = typeof auditLog.$inferSelect;
export type AuditLogInsert = typeof auditLog.$inferInsert;
export type AppSettingRow = typeof appSettings.$inferSelect;
export type AppSettingInsert = typeof appSettings.$inferInsert;
