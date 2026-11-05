# Course Portal: build plan (v2, after review)

This file is the spec for everyone working on the code. Sections 5 to 11 are binding. If something you need is not here, do the simplest thing that fits these rules and mention it in your report. Do not add dependencies.

## 1. What the current Google Sheet does

Source: `CSE220-S17-Fall26.xlsx` (17 tabs plus Apps Script). Never commit or read this file in code or tests. It holds real student data and plain-text passwords.

| Tab | What it does | Notes |
|---|---|---|
| Student List with Emails | Roster: Sl, ID, Name, Email (rows 10 to 60). Course header in C1:C8 (C3 semester `Fall 26`, C4 `Department/ School: CSE`, C5 `CSE 220`, C6 title, C7 section, C8 faculty). | IDs are 8 digits (21301293) or 10 digits (1000054135). Some emails are personal gmail. |
| Credentials | Random passwords via `RANDBETWEEN` (`Pzb2696#`). | Regenerate on every recalculation; stored and emailed in plain text. |
| Attendance Report | One column per lecture (`Lec-1\n(04/10)` to `Lec-21`, some without dates). Values `1`, `0`, `S`, `L`. Total classes typed in AE10 (23). `% = CEILING(attended * 100 / total, 0.5)`. Remarks Very Good >= 90, Good >= 80, Marginal >= 70, Barred below 70. 70% needed to sit the final. | `SUM` ignores `S` and `L`, so they count as absent. |
| Attendance Report Extension (hidden) | Upload format: C1 institution, C3 `Session:SUMMER 2026`, C4 `Academic Degree Undergraduate`, C5 `Course: CSE470 - 11`, row 9 `Student Id`, `Name`, then real dates; values 1/0. | Built by `att_sheet.gs`; blank becomes 0. |
| Quiz | Quiz 1 to 4 (/20). `Quiz Avg (15) = sum of best 3 / 4`. | |
| Assignment | Assignment 1, 2 (/10). `ROUND(sum / 4, 2)` gives /5. | |
| Project | SRS (2) + MVC (3) + Showcase & Viva (10) = /15 (`Project Final` = SUM). | |
| Mid Breakdown | Q1 (12) + Q2 (10) + Q3 (8) = /30; grade sheet uses `ROUND(total * 25 / 30, 2)`. | |
| Final Breakdown | Q1 (13) + Q2 (20) + Q3 (12) + Grace (at most 2, based on attendance) = /45; `ROUND(total * 40 / 45, 2)`. | No cap: 45 + 2 grace gives 41.78. |
| Final GradeSheet | Sum of the five components. Rounded = `ROUND(total, 0)` except totals in [96.5, 97) stay as is. Grades A+ 97, A 90, A- 85, B+ 80, B 75, B- 70, C+ 65, C 60, C- 57, D+ 55, D 52, D- 50, F below 50. Suffix PLUS / MINUS / PLAIN. | Adding a quiz means editing VLOOKUP column numbers. |
| Summary | Count and % of each grade A+ to F, plus P, I, W counts. Signature line. | |
| RP_Submissions (hidden) | Plagiarism log: Similarity and AI-percentage (fractions, `*%` when hidden), submission link, Penalty applicable, Penalty (-1 to -5). | |
| A1 to A4 (hidden) | Pasted submission lists. | Leftovers. |
| Apps Script | Email + password login, own marks only, class average per column, final grade, What-If predictor; `credmail.gs` emails passwords. | Redeploy after every code edit. |

## 2. Goals

1. One small web app per teacher: courses, roster, attendance, marks, bonus and penalties, plagiarism log, grade sheet, student portal, email.
2. Configurable per course: attendance codes, number of quizzes, components and weights, best-N rules, grade scale, rounding, what students see.
3. Zero cost: Vercel Hobby + Turso free (SQLite) + Gmail SMTP. Local development uses a SQLite file.
4. Plug and play: Deploy button, owner login, done. New semester = New course (copy setup, import roster).
5. Fast on a phone in class (attendance), pleasant at a desk (marks grid).
6. Exact parity with the sheet for the default template (section 6 tests).

Non-goals: LMS features, multi-university tenancy, native apps, SSO, applying changes to sibling sections, re-importing into an existing course.

Scope for the first launch (decided 2026-11-03, "lean launch"): build everything in section 7 except the Google Sheet import (7.10 first bullet), backup restore, the activity log screens and the CO table. Keep the course and full backup downloads (no restore), the daily cron and the Data tab with export links. These can be added later without schema changes.

## 3. Stack

Next.js 16.4.4 (App Router, React 19.3, Turbopack), TypeScript 5.9.3 strict, Tailwind CSS 4.3.4, Geist fonts via `next/font/google`, Drizzle ORM 0.45.4 + `@libsql/client` 0.18 (SQLite file locally, Turso in production), Zod 4.6, Nodemailer 10.3 (SMTP), `fflate` (zip and gzip for our own XLSX writer/reader and backups), `lucide-react` icons, Vitest 5 (unit), `puppeteer-core` driving the installed Google Chrome (smoke and screenshots), `tsx` for TS scripts, `drizzle-kit` 0.31 for generating migrations.

Local Node: `.tools/node` (Node 24 LTS). Never install packages. Next.js docs for the installed version: `node_modules/next/dist/docs/01-app/`.

## 4. Hosting, environment, build

### Cost and limits
- Vercel Hobby, region `bom1` (Mumbai) in `vercel.json`. Turso database in `aws-ap-south-1` (Mumbai).
- Turso free plan archives a database after 10 days without activity. A daily Vercel Cron keeps it active (section 7.10).
- Request bodies over 4.5 MB fail on Vercel. Server action body limit is set to 4 MB; backups are gzipped and restored in chunks.
- Gmail: 500 recipients/day (personal), 2000 (Workspace). The app enforces its own daily budget (`EMAIL_DAILY_LIMIT`, default 400) and sends in browser-driven batches of 8.

### Environment variables (read lazily through `getEnv()`, never at import)

| Var | Needed | Meaning |
|---|---|---|
| `TURSO_DATABASE_URL` or `DATABASE_URL` | production | `libsql://...` or `file:./data/portal.db`. When unset and not on Vercel, defaults to `file:./data/portal.db`. |
| `TURSO_AUTH_TOKEN` or `DATABASE_AUTH_TOKEN` | with Turso | |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first run | Creates the owner when the staff table is empty. Password must be at least 12 characters. Owner must change it at first sign-in. |
| `APP_URL` | for email links | Public base URL. Fallback `https://$VERCEL_PROJECT_PRODUCTION_URL`. With neither, email features that contain links are disabled (never use request headers to build links). Local: `http://localhost:3000`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | optional | Enables email. Gmail: `smtp.gmail.com`, `465`, address, 16-char app password (needs 2-Step Verification). |
| `EMAIL_DAILY_LIMIT` | optional | Default 400. |
| `CRON_SECRET` | optional | Vercel sends it as `Authorization: Bearer` to the cron route. |
| `APP_TIMEZONE` | optional | Default `Asia/Dhaka`. |
| `INSTITUTION_NAME` | optional | Default `BRAC University`. |

### Build and migrations
- `npm run build` = `node scripts/migrate.mjs && next build`. `npm run dev` = `node scripts/migrate.mjs && next dev`.
- `scripts/migrate.mjs`: loads `.env.local` then `.env` with `process.loadEnvFile` when present (before any DB access); if `VERCEL_ENV` is set and is not `production`, prints `Preview build: migrations skipped` and exits 0; on Vercel production without a DB URL, fails with a clear message; creates `./data/` for file URLs; runs `migrate()` from `drizzle-orm/libsql/migrator` with folder `./drizzle`.
- Migrations are generated only by `npx drizzle-kit generate` (F-A1 in step 1, the orchestrator later). Every migration must work with the previous release's code: add tables, or add columns that are nullable or have a default. Drop or rename only in a later release.
- `src/app/layout.tsx` exports `dynamic = 'force-dynamic'`, so no page is prerendered against the database. `VERCEL=1 VERCEL_ENV=preview npm run build` must pass with no DB variables.
- `typecheck` script = `next typegen && tsc --noEmit`.

## 5. Data model

Drizzle `sqliteTable` in `src/lib/db/schema.ts` (imports only `drizzle-orm` and relative paths). IDs are `text` made by `newId()` (16 chars base62 from `crypto.getRandomValues`). Timestamps `integer(..., { mode: 'timestamp_ms' })`. Booleans `integer(..., { mode: 'boolean' })`. Emails lowercase and trimmed.

Foreign keys are declared for documentation and local checks only. Turso over HTTP does not enforce them and the app never relies on cascades: every delete goes through the helpers in `src/lib/db/deletes.ts`, children first, in one `db.batch`. `audit_log.course_id` and `email_log.course_id` are plain columns without a foreign key (rows survive course deletion).

```
staff            id, name, email UNIQUE, password_hash, role ('owner'|'assistant'), active bool default true,
                 must_change_password bool default false, created_at, last_login_at NULL
students         id, student_code UNIQUE, name, email UNIQUE NULL, password_hash NULL, password_set_at NULL,
                 must_change_password bool default false, created_at, last_login_at NULL
courses          id, code ('CSE220', uppercase, no spaces), title, section ('17'), semester ('Fall 2026'),
                 department ('CSE'), faculty_name, settings JSON, archived bool default false, created_at, updated_at
course_staff     course_id, staff_id, can_attendance bool, can_marks bool             PK(course_id, staff_id)
enrollments      id, course_id, student_id, serial INT NULL, status ('active'|'withdrawn') default 'active',
                 special_grade ('I'|'P'|NULL), note NULL, created_at                     UNIQUE(course_id, student_id)
components       id, course_id, name, weight REAL, aggregation ('sum'|'average'|'best_n'), best_n INT NULL,
                 cap_at_weight bool default true, decimals INT NULL, position INT, created_at
items            id, course_id, component_id, name, max_marks REAL, kind ('regular'|'bonus') default 'regular',
                 co_tag NULL, date NULL ('YYYY-MM-DD'), published bool default false, position INT, created_at
marks            item_id, enrollment_id, score REAL NOT NULL, updated_at, updated_by NULL   PK(item_id, enrollment_id)
class_sessions   id, course_id, date ('YYYY-MM-DD'), label, topic NULL, counts bool default true, position INT, created_at
attendance       session_id, enrollment_id, status_key, updated_at, updated_by NULL           PK(session_id, enrollment_id)
adjustments      id, course_id, enrollment_id, component_id NULL (null = course total), points REAL, reason,
                 visible_to_student bool default true, integrity_case_id NULL, created_at, created_by NULL
integrity_cases  id, course_id, enrollment_id, item_id NULL, title, similarity REAL NULL, ai_percent REAL NULL,
                 link NULL, status ('open'|'penalized'|'cleared') default 'open', penalty_points REAL NULL (positive),
                 penalty_component_id NULL, note NULL, created_at, updated_at
auth_sessions    id (sha256 hex of token), user_type ('staff'|'student'), user_id, expires_at, created_at, last_seen_at
password_resets  id, user_type, user_id, token_hash UNIQUE, expires_at, used_at NULL, created_at
rate_limits      key PK, count INT, window_start (epoch ms INT)
email_log        id, course_id NULL, student_id NULL, to_email, kind ('credentials'|'marks'|'report'|'attendance'|
                 'reset'|'test'|'staff'|'backup'|'notice'), subject, status ('sent'|'failed'), error NULL, created_at
audit_log        id, course_id NULL, actor_type ('staff'|'student'|'system'), actor_id NULL, action, summary (text, may be JSON), created_at
app_settings     key PK, value JSON, updated_at
```

Indexes: every `course_id`, `marks(enrollment_id)`, `attendance(enrollment_id)`, `auth_sessions(user_id)`, `password_resets(user_id)`, `enrollments(student_id)`, `email_log(created_at)`, `audit_log(course_id, created_at)`.

Students are global (one account per university ID) and join courses through `enrollments`.

Withdrawal: `status = 'withdrawn'` is the only source of grade W. `special_grade` holds only I or P.

### CourseSettings (JSON; Zod schema with defaults; `parseCourseSettings(raw)` never throws and fills missing keys)

```ts
{
  version: 1,
  attendance: {
    statuses: Array<{ key: string; code: string; label: string; credit: number /* 0..1 */;
                      excludeFromTotal: boolean; exportValue: 0 | 1; color: string /* #RRGGBB */ }>,
    presentKey: string, absentKey: string,
    denominator: 'held' | 'planned', plannedClasses: number | null,
    roundingStep: 0 | 0.5 | 1, roundingMode: 'ceil' | 'round' | 'floor',
    threshold: number,
    bands: Array<{ min: number; label: string; tone: 'good' | 'ok' | 'warn' | 'bad' }>,
    note: string
  },
  grading: {
    scale: Array<{ letter: string; min: number; points: number }>,
    roundTotal: boolean, noBumpThresholds: number[], capTotal: boolean
  },
  portal: {
    visible: boolean, showAttendance: boolean, showClassAverage: boolean, showRunningTotal: boolean,
    showGrade: boolean, showPredictor: boolean, showAdjustments: boolean, announcement: string
  }
}
```

Defaults: statuses `P` code `1` Present credit 1 export 1 `#2E8B57`; `A` code `0` Absent credit 0 export 0 `#1F2937`; `L` code `L` Late credit 1 export 1 `#D99A1E`; `S` code `S` Considered credit 1 export 1 `#2563C0`. presentKey `P`, absentKey `A`. Codes are typed by the teacher (case-insensitive, unique, 1 to 3 chars, letters or digits). Records store the key. Deleting a status in use requires a replacement key (records are remapped). Denominator `held`, plannedClasses null, step 0.5, mode ceil, threshold 70, bands 90 Very Good good / 80 Good ok / 70 Marginal warn / 0 Barred bad, note `You need at least 70% attendance in theory classes to sit the final exam.` Scale (BRAC University): A+ 97 4.0, A 90 4.0, A- 85 3.7, B+ 80 3.3, B 75 3.0, B- 70 2.7, C+ 65 2.3, C 60 2.0, C- 57 1.7, D+ 55 1.3, D 52 1.0, D- 50 0.7, F 0 0.0. roundTotal true, noBumpThresholds [97], capTotal true. Portal: visible true, showAttendance true, showClassAverage true, showRunningTotal true, showGrade false, showPredictor true, showAdjustments true, announcement ''.

### Templates (`src/lib/settings/templates.ts`, returned as snapshot fragments)
- `bracu-theory`: Quiz (15, best_n 3, decimals null, cap true; Quiz 1..4 max 20, CO1..CO4), Assignment (5, sum, decimals 2, cap true; Assignment 1, 2 max 10, CO1, CO2), Project (15, sum, decimals null, cap true; `SRS & Version Control` 2, `MVC` 3 CO3, `Showcase & Viva` 10 CO6), Midterm (25, sum, decimals 2, cap true; Q1 12, Q2 10, Q3 8), Final (40, sum, decimals 2, **cap false**; Q1 13, Q2 20, Q3 12, `Grace` bonus 2).
- `simple`: Quiz (20, best_n 3; Quiz 1..4 max 10), Midterm (30; one item 30), Final (50; one item 50). decimals 2, cap true.
- `blank`: no components.
- Copy from an existing course: settings, components, items (unpublished, no marks), optionally sessions without records.

## 6. Calculation rules

Engines are pure TypeScript (`src/lib/grading`, `src/lib/attendance`), client-safe, no I/O, fully unit tested. Pages, exports, emails, the portal and the predictor all use them. Nothing else computes grades or attendance.

### Number hygiene
- `roundHalfUp(x, d)`: `v = Number((x * 10^d).toFixed(6))`, then round half away from zero, divide by `10^d`. Tests: `roundHalfUp(2.675, 2) = 2.68`, `roundHalfUp(84.49999999999999, 0) = 85`, `roundHalfUp(84.4999, 0) = 84`, `roundHalfUp(-2.5, 0) = -3`.
- `clean(x) = roundHalfUp(x, 6)`. Every component score, total, percentage and statistic passes through `clean` even when no rounding is configured.
- `floor2(x) = Math.floor(Number((x * 100).toFixed(6))) / 100`.

### Component score (one student, one component)
Audience `staff` sees all items and all adjustments. Audience `student` sees published items and adjustments with `visible_to_student = true` only.
- `R` = regular items of the component (all of them). `V` = regular items visible to the audience. `B` = visible bonus items (only when aggregation is `sum`; otherwise bonus items are ignored and the editor does not allow them). A blank mark on a visible item counts as 0.
- `sum`: `base = weight * (sum score over V + sum score over B) / (sum max over R)`; `possibleSoFar = weight * (sum max over V) / (sum max over R)`.
- `average`: `base = weight * (sum score/max over V) / |R|`; `possibleSoFar = weight * |V| / |R|`.
- `best_n`: `N = max(1, bestN)` (never clamped to `|R|`); `k = min(N, |V|)` highest `score/max` over V; `base = weight * (sum of those k) / N`; `possibleSoFar = weight * k / N`. Each item reports `counted` (among the k).
- `|R| = 0` or sum of max 0: base 0, possibleSoFar 0. The editor refuses a bonus item in a component without regular items.
- Add component-targeted adjustments visible to the audience. Clamp: `capAtWeight` gives `[0, weight]`, else `[0, infinity)`. Then `decimals` set gives `roundHalfUp(score, decimals)`, else `clean(score)`.

Parity (default template): Quiz best 3 of 4 at /20 weight 15 gives `sum(best 3) / 4`; Assignment `ROUND(sum / 4, 2)`; Project `SUM`; Mid `ROUND(total * 25 / 30, 2)`; Final `ROUND((Q1+Q2+Q3+Grace) * 40 / 45, 2)` without cap.

### Total, rounding, grade
- `raw = sum of component scores + total-level adjustments visible to the audience`; `capTotal` clamps to `[0, 100]`; `t = clean(raw)`.
- If `roundTotal` is false: `rounded = floor2(t)`. Else `r = roundHalfUp(t, 0)`; if any `th` in `noBumpThresholds` has `t < th <= r`, `rounded = floor2(t)`; else `rounded = r`.
- Letter = first scale row (sorted by min desc) with `rounded >= min`; grade points from that row; suffix `PLUS` if the letter ends with `+`, `MINUS` if `-`, else `PLAIN`.
- Final letter shown everywhere: `W` when withdrawn, else `special_grade` (I or P) when set, else the computed letter.
- Screens and prints show the total with `floor2`; CSV/XLSX exports write `t`.
- Parity test: quiz 20, 20, 18.75 (best 3 = 14.6875), assignments 18/20 (4.5), project 14.5, mid 28.5/30 (23.75), final 44.5/45 (39.56): `t = 96.9975`, rounded 96.99, letter A.

### Statistics
Over active enrollments only. Per item: avg, min, max, median over entered marks (blank excluded). Per component and total: avg over active enrollments. Distribution: counts per letter for active students without a special grade; `percent = count / number of students with a letter A+ to F`. I and P counted separately (active students with that special grade), W = withdrawn count; none of them get a percent.

### Predictor and "what you need"
- `predict(pcts)` re-runs the engine on hypothetical marks: keep the student's visible marks (blank = 0); every regular item the student cannot see yet gets `pct[component] * max`; unseen bonus items get 0; a component with no regular items gets `weight * pct` before its cap; only visible adjustments count. Compute with audience `staff` on that hypothetical set.
- Default `pct[c] = earned/possibleSoFar` clamped to [0, 1], or 0.7 when `possibleSoFar = 0`.
- `requiredForGrades()`: for each scale letter, bisection on one uniform pct in [0, 1] applied to all components: `secured` if pct 0 already reaches the letter, `unreachable` if pct 1 does not, else the smallest pct (as a percentage rounded up to 0.1).
- The student page receives only `{ componentId, maxMarks }` for unpublished regular items (synthetic ids, no names, no stats).

### Attendance
- A session is held when it has at least one record. Sessions with `counts = false` are ignored.
- Per student, per held counted session: no record = absent (credit 0, counted); status with `excludeFromTotal` removes the session from that student's denominator; otherwise add `credit`.
- `plannedTotal = plannedClasses ?? (number of counted sessions, when that exceeds the held count) ?? null`.
- Denominator `held` = held minus excluded; `planned` = `max(plannedTotal ?? held, held)` minus excluded.
- `rawPercent = credit * 100 / denominator` (null when denominator is 0). Step `s > 0`: `percent = s * mode(roundHalfUp(rawPercent / s, 6))`; step 0: `percent = clean(rawPercent)`.
- Band = first band (min desc) with `percent >= min`. `belowThreshold = percent < threshold`.
- `canStillMiss` (needs `plannedTotal`): `R = max(plannedTotal - held, 0)`; largest `k` in `0..R` such that being present at `R - k` remaining sessions keeps the rounded percent `>= threshold`; `-1` when even `k = 0` fails; null without a planned total.
- Counts per status key, unmarked count, per-session present counts (credit > 0) and class average percent (active only).
- Parity test from the real tab: denominator planned, plannedClasses 23, S and L credit 0: attended 3 gives 13.5, 4 gives 17.5, 5 gives 22, 6 gives 26.5, 7 gives 30.5, 8 gives 35; all Barred (do not copy the sheet's `0` remark below 20%, that is a sheet bug). Also `11/20 = 55` and `14/25 = 56` with ceil 0.5, `23/40 = 57.5` with floor.
- University upload: one column per held counted session (date cell), value = status `exportValue`, no record = 0, active students only.

## 7. Features

### 7.0 Roles and capabilities
Owner: everything. Assistant: only courses in `course_staff`, with `view` plus `attendance` and/or `marks` flags. Every page, control and action follows this matrix; a control hidden from a user is also refused by its action.

| Capability | Grants |
|---|---|
| `view` (owner, assigned assistants) | Overview without grade figures; Students list and detail read-only (ID, name, email, status; no portal-access column, no credentials, no preview). |
| `attendance` | Whole Attendance tab: sessions, schedule generator, take attendance, grid, attendance exports and print, attendance section of the student detail page. |
| `marks` | Marks grid for existing items (entry, paste, fill grace), per-component marks CSV, marks section of the student detail page. No publish, no structure edits. |
| `manage` (owner only) | Everything else in a course: roster edits, import, withdraw, credentials, preview, Assessments (structure, publish), Bonus, Integrity, Grades and their exports and prints, Portal and email, Data, course Settings, archive, delete. |
| `requireOwner()` | New course, copy, sheet import, full backup and restore, staff management, email status and test email, activity logs. |
| any signed-in staff | Own account settings. |

Archived courses are read-only: pages render with a banner and no editing controls; `checkCourseAccess` refuses `attendance`, `marks` and `manage` actions (except unarchive). Reads, exports and prints still work.

### 7.1 Auth and accounts
- Student sign in at `/` with email or student ID + password and a "Keep me signed in" checkbox (default off). Staff sign in at `/staff/login`.
- Forced password change at `/account/password` (outside both route groups). Guards redirect there while `must_change_password` is true; only that page, change password and sign out skip the redirect. Set for: owner bootstrap, `reset-owner`, owner-created assistants. Not set for generated student passwords.
- Forgot password: students `/forgot` and `/reset`, staff `/staff/forgot` and `/staff/reset` (one shared form component with a `userType` prop). Single-use link, details in section 8.
- Change password (both roles) requires the current password; signs out other sessions. "Sign out of all devices" on both account pages.
- Staff changing their own email must enter the current password; a notice goes to the old address; other sessions end.
- Owner bootstrap: `ensureOwner()` runs on the staff login page only. If no owner exists and env is missing or the password is under 12 characters, the page explains what to set. If `ADMIN_PASSWORD` is still set after the owner changed the password, the staff shell shows the owner a banner: "Remove ADMIN_PASSWORD from your Vercel environment variables."
- Staff login page also catches database errors and shows plain fixes (missing `TURSO_*` vars, archived Turso database, bad token).
- `npm run reset-owner -- <email>` asks for the new password in a hidden prompt (or reads `RESET_OWNER_PASSWORD`), prints the target database host and needs `--yes`.

### 7.2 Courses (S1a, S1b)
- Dashboard: course cards for courses with `view` (code, title, section, semester, active students, classes held, average attendance, published items). Archived courses in a collapsed "Past courses" list. Per card a "Take attendance" link to `/courses/:id/attendance/take`.
- New course wizard (owner): info (code, title, section, semester as season select Spring/Summer/Fall plus 4-digit year, department, faculty name), setup (template or copy from course, with "include class schedule" option), then it creates the course through `insertCourseSnapshot` and goes to `/courses/:id/students/import`.
- Overview: tiles for active students, classes held out of planned, average attendance, students below threshold (link to grid), items published out of total, class average total (manage only), and a setup checklist for new courses (roster, assessments, portal invites).
- Course settings (manage): info; attendance rules (status editor with code, label, color, credit, export value, exclude flag, delete with replacement; denominator; planned classes; rounding step and mode; threshold; bands; note); grading (scale editor, round total, no-bump thresholds, cap total); danger zone (archive or unarchive, delete with typed course code; shows counts).
- Global settings: Account (name, email, password, sign out all devices, email status and "Send test email" to self for the owner), Staff (owner: add assistant with a generated 16-char password shown once and must change; assign courses and capabilities; deactivate, which ends sessions; reset password; the owner cannot deactivate or demote self).

### 7.3 Students (S2)
- Table: Sl, ID, name, email, status, and for manage: portal access (password set, last login). Search, sort. Withdrawn rows muted.
- Add one, edit (manage). Remove from course only when the enrollment has no marks, attendance, adjustments or integrity cases; otherwise only "Mark withdrawn" is offered.
- Import page `/students/import`: paste from Excel/Sheets (TSV) or CSV file; columns detected by header (ID, Name, Email, Sl) or chosen; preview through `previewRoster` (new, enroll, update, unchanged, error, warnings such as email used by another ID); when held sessions exist, choose the status to record for new students (default S Considered, or Absent, or leave unmarked); apply through `applyRoster`.
- Student detail: profile; attendance section (needs attendance or manage); marks section (needs marks or manage); "View as student" link to `/courses/:id/preview/:enrollmentId` (manage).
- Credentials (manage): reset one student's password (shown once with copy button, optional email); credentials CSV for selected students via a server action that issues passwords in batches of 10 and returns rows, assembled in the browser and saved with `downloadBlob`. Both warn that old passwords stop working.
- Roster CSV export (manage).

### 7.4 Attendance (S3)
- Sessions page: list (date, label, topic, present count, held), add (date default today in `APP_TIMEZONE`, label `Lec-N`), edit, delete (confirm with record count), toggle counts, generate schedule (start date, weekdays, number of classes).
- Take page `/attendance/take?session=:id` (phone first): without `session`, show today's session, a picker if several, or "Start today's class" (calls `createSession`, then navigates). Rows of active students with large status buttons in the configured colors (`StatusChip` colors), "Mark all present", search by name or ID digits, filter unmarked, live counts. Saves through `useAutosaveQueue` (600 ms). Desktop keys: arrows move, typing a status code sets it.
- Grid page `/attendance/grid`: active students x sessions (Show withdrawn toggle), colored cells, click cycles, typing a code sets, paste a block, sticky header and first columns, summary columns (credit, denominator, %, remark) recomputed in the browser with `computeAttendance`. Rows below threshold highlighted.
- Exports: report CSV/XLSX (like the Attendance Report tab), university upload XLSX (exact Extension layout, section 6), print view.

### 7.5 Assessments and marks (S4a)
- Assessments page: components as cards (name, weight, rule Total of marks / Average / Best N, cap, decimals) with items (name, max, kind, CO tag, date, published). Add, edit, reorder (up/down), delete with counts. Weight total badge (green at 100). Warning when Best N exceeds the number of regular items ("Best 3 needs 3 items, 2 exist. Create all planned quizzes now and publish them later."). Publish all / unpublish all per component.
- Marks page `/marks?component=:id`: rows = active students (withdrawn muted and read-only at the bottom), columns = items + live component score (`computeComponentScore`). Inputs `type="text" inputMode="decimal"` parsed by `parseMark` (numbers with up to 2 decimals, 0 to max). Enter/arrows move, Tab across, paste a block, paste ID + mark into one item. Autosave through `useAutosaveQueue` (800 ms) with `SaveStatus`. Class average row. Publish toggle per item header (manage only) with "N active students have no mark yet" confirm. "Fill from attendance" on bonus items (band to points mapping, default first band 2, second 1, others 0, capped at item max; preview, then save).

### 7.6 Bonus, penalties, integrity (S4b)
- Bonus page: list with filters; add for one or many students (target course total or component, points, reason, visible to student); paste bonus (ID, points, optional reason; one target and default reason; preview; one batch). Shows the points that actually apply after a component cap.
- Integrity page: cases (student, item or title, similarity %, AI %, link, status, penalty points and target). Status `penalized` with points creates or updates one linked adjustment (`-points`, reason `Academic integrity: <title>`, visible per a "Show to student" checkbox default on); other statuses or deleting the case remove it. Paste import (ID, similarity, AI %, link, penalty optional): `12%` and `12` mean 12; a column with every value <= 1 is treated as fractions (x100) with a toggle to undo; `*%` stores null with note `AI under 20% (*%)`; non-zero penalty sets penalized with `|penalty|`; otherwise open when similarity >= 20 or AI >= 20, else cleared. Links must be http(s).

### 7.7 Grades (S5)
- Grade sheet `/grades`: Sl, ID, name, each component score (weight in header), adjustments, total (`floor2`), rounded, final letter, suffix word, grade points, special grade selector (none, I, P; disabled for withdrawn). Sort, search, highlight F and attendance below threshold.
- Summary `/grades/summary`: distribution table (A+ to F counts and %, then P, I, W counts, total), bar chart, average, highest, lowest; CO table (per CO tag: items, class average %, share of active students at or above 50% on those items).
- Exports: CSV and XLSX (grade sheet, summary, CO sheets), print views for grade sheet, summary (institution header, semester, course, section, faculty, signature line) and per-component marks; per-component marks CSV (marks capability).

### 7.8 Student portal (S6)
- `/me`: current courses (visible, not archived, enrolled) and "Past courses" (archived but visible).
- `/me/[courseId]`: renders only `StudentView` data (section 11). Header and announcement; tiles (earned so far out of possible so far, attendance %, grade only when released); attendance bubbles per session with date tooltip, remark, warning below threshold, "You can miss N more classes"; one card per component with published items (mark / max, class average when allowed, `counted` marker for best N, blank published mark shown as "Not entered (counts as 0)"); visible bonus and penalties with reasons; What-If predictor (sliders per component) and "what you need for each grade".
- `/me/account`: change password, sign out of all devices.
- Staff preview `/courses/:id/preview/:enrollmentId` (manage) renders the same view read-only.

### 7.9 Portal and email (S7)
- Portal settings (visibility toggles, announcement). Turning on `showGrade` is refused while hidden adjustments exist; they are listed with a "Make visible" button.
- Invites: to students without a password (default), selected, or reset and resend to all (warning). Issues passwords and emails link + login ID + password.
- Email marks for one item (`/portal?emailItem=:id` preselects): publishes the item first if needed (with the missing-marks confirm), individual emails with mark, max, class average only when at least 5 marks are entered, portal link.
- Email full report per student (attendance summary and all published marks).
- Attendance warning email to students below threshold.
- All sends: browser-driven batches of 8 recipients per action call, progress bar, per-recipient result, "Retry failed". Recipients are enrollment ids; addresses come from the DB. Shows "N emails left today" and blocks runs larger than the remaining budget (bulk runs stop when fewer than 20 remain). Email log (latest 200). When SMTP or `APP_URL` is missing, explain how to set it and point to the credentials CSV. `export const maxDuration = 60` in `portal/page.tsx` and `students/page.tsx`.

### 7.10 Import, backup, activity, cron (S8a, S8b)
- Sheet import `/courses/import` (owner, S8a): `.xlsx` parsed in the browser. Rules:
  1. Course info from "Student List with Emails": C3 semester (`Fall 26` becomes `Fall 2026`), C4 department (text after the colon), C5 code (normalized `CSE220`), C6 title, C7 section (`17.0` becomes `17`), C8 faculty. Roster rows 10+: A Sl, B ID, C Name, D Email; skip rows without an ID; IDs like `2.1201253E7` become `21201253`.
  2. A column is an item only if its row-9 header is non-empty and fewer than half of its student cells contain a formula (`<f>`, shared references count). Error values (`#NUM!`, `#N/A`, `#DIV/0!`, `#VALUE!`) are blank.
  3. Tab map: Quiz = best_n with N from the `LARGE` array constant in the first formula of the Quiz Avg column (default 3), decimals null; Assignment = sum, decimals 2; Project = sum, decimals null; Mid Breakdown = sum, decimals 2; Final Breakdown = sum, decimals 2, cap false, header containing `Grace` becomes a bonus item. Max marks from the header: `(20)`, a number on its own line (`Q1\n13`), `(2 marks)`, `Q1(12)`; Grace max 2. Weights from Final GradeSheet E9:I9 by position (`Quiz\n15`), default to the template.
  4. Attendance: row 9 headers from E until `Total Classes`; first line = label, other lines = topic; date `(d/m)` or `(dd/mm)`; year = semester year, plus one for months earlier than the first dated lecture's month. A column without date and without values is skipped with a warning; one with values but no date blocks import until a date is typed in the preview. Values 1/0/S/L map to P/A/S/L; unknown codes must be mapped in the preview. AE10 goes to `plannedClasses` (denominator stays `held`). The preview says in one line that percentages will differ because S and L now count as present and the base is classes held.
  5. Items with at least one imported mark start published; others unpublished.
  6. Preview (counts, structure, warnings), then `insertCourseSnapshot`.
- Course backup (S8b): `/api/courses/:id/backup` returns `.json.gz` (`CourseSnapshot`, allowlisted columns only). Restore from the Data tab as a new course: browser gunzips, validates with Zod, sends students in chunks of 500 then the course. Full backup `/api/backup` and full restore under `/settings/backup` (only into a deployment with no courses). Never exported: password hashes and dates, staff, course_staff, sessions, resets, rate limits, email and audit logs. Restore assigns new ids, matches students by `student_code` and never modifies existing students; new students have no password. Limits: 50 courses, 3,000 students, 200,000 marks or attendance rows, strings up to 500 chars.
- Data tab: course backup download, restore, links to every export and print route, course activity table (owner, latest 500, filter by action and student). `/settings/activity`: deployment-wide activity (owner).
- Cron `/api/cron/daily` (S8b): checks `CRON_SECRET` when set; writes `app_settings.last_cron_at` (keeps Turso active); deletes expired `auth_sessions`, expired or used `password_resets`, `rate_limits` rows older than a day; on Sundays, when SMTP is configured, emails the owner a full backup `.json.gz` attachment. Dashboard shows "Last backup: N days ago" from `app_settings.last_backup_at`. `vercel.json` adds `"crons": [{ "path": "/api/cron/daily", "schedule": "0 21 * * *" }]`.

## 8. Security and privacy

1. Every `page.tsx` and `route.ts` runs its own guard as its first statement: course pages and print pages `await requireCourseAccess(courseId, cap)`; other staff pages `requireStaff()` or `requireOwner()`; student pages `requireStudent()` plus the enrollment check; route handlers `checkCourseAccess(courseId, cap, { allowArchived: true })` or `checkOwner()`, returning 404 on failure. Layout guards are UX only. A unit test scans `src/app` and fails when a page or route under `(staff-area)`, `print`, `api`, `me` or `account` has no guard call (allowlist: sign-in, forgot, reset, styleguide, cron route which checks its secret).
2. Child ids are tied to the course: every action calls `assertCourseRefs(courseId, refs)` for every id in its input other than `courseId` before any write; a batch with one foreign id is rejected whole. Pages with `[enrollmentId]` or ids in the query load the row with `course_id = ?` and call `notFound()` when missing. Marks are checked against the item's `max_marks` from the DB. Attendance `statusKey` must exist in the course settings. Paste-by-ID resolves student codes only through that course's enrollments.
3. Pages and route handlers never write. Every state change is a server action (credentials CSV, "Start today's class", sign out included). Files with `'use server'` export only async functions built with the action kit.
4. Passwords: scrypt N=16384, r=8, p=5, 64-byte key, 16-byte salt, stored `scrypt$16384$8$5$<saltB64>$<hashB64>`; parsed parameters capped (N <= 131072, r <= 16, p <= 16); async `crypto.scrypt` only; compare lengths then `timingSafeEqual`. Student passwords 8 to 128 chars; staff 12 to 128. Reject passwords containing the student ID or the email local part, and the 100 common passwords listed in `lib/auth/password.ts`. Generated student passwords: 5 letters from `abcdefghjkmnpqrstuvwxyz` + `-` + 5 digits from `23456789`. Generated staff passwords: 16 chars from a 56-char unambiguous alphabet.
5. Sessions: 32 random bytes base64url in cookie `cp_session` (httpOnly, SameSite=Lax, Secure in production, path `/`), SHA-256 hex stored. Set once at sign-in, never refreshed. Staff: Max-Age 30 days, `expires_at = now + 30 days`. Students: unchecked "Keep me signed in" gives a session cookie (no Max-Age) and `expires_at = now + 12 h`; checked gives 30 days. `last_seen_at` updated at most once per hour. `getCurrentUser()` returns null and deletes the row when expired, user missing or staff inactive. Sign in deletes the row of any existing cookie first. All sessions of a user are deleted when a staff account is deactivated, when someone else sets the user's password (owner reset, invites, credentials CSV) and when a reset completes. Self-service change keeps only the current session.
6. Rate limiting with one atomic statement: `INSERT INTO rate_limits(key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window_start <= ? THEN 1 ELSE count + 1 END, window_start = CASE WHEN window_start <= ? THEN excluded.window_start ELSE window_start END RETURNING count, window_start`. Sign in (both roles) and current-password checks: resolve the account first, reserve `login:acct:<type>:<userId>` (10 per 15 min and 50 per 24 h; `login:id:<normalized input>` when no account) and `login:ip:<ip>` (100 per 15 min) before verifying; over limit returns `Too many attempts. Try again in N minutes.` without running scrypt. On success delete the account keys and decrement the IP key. IP = first `x-forwarded-for` value only when `VERCEL` is set; otherwise skip IP keys. Unknown accounts still run `verifyPassword` against a fixed dummy hash.
7. Password reset: `password_resets(token_hash)` = SHA-256 of 32 random bytes; the link carries the base64url token and points at `/reset?token=` or `/staff/reset?token=`, built only from `APP_URL` or the Vercel production URL; expires in 30 min; a new request deletes that user's unused tokens. GET renders the form only. The POST action consumes atomically (`UPDATE ... SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING user_type, user_id`), continues only with exactly one row, saves the hash, clears `must_change_password`, deletes all sessions and login rate-limit keys of that account, creates a fresh session. Request limits: 3 per hour and 5 per 24 h per normalized email, 10 per hour per IP, 50 reset emails per day for the deployment; same generic response in every case; the email is sent inside `after()` from `next/server`.
8. Email budget: `sendMany` refuses once `email_log` has `EMAIL_DAILY_LIMIT` sent rows in the last 24 h. Email actions take enrollment ids; no action accepts a recipient address from the client; the test email goes to the signed-in owner.
9. Output encoding: XLSX strings are inline strings with XML escaping and forbidden control characters removed, never formulas. CSV text cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'` (numbers stay numbers). Email templates escape every inserted value with `escapeHtml`. Teacher text (announcement, notes, reasons) renders as plain text with `white-space: pre-wrap`; `dangerouslySetInnerHTML` only for the theme script. Links rendered from data must be http(s), `target="_blank" rel="noopener noreferrer"`. Export responses: `Cache-Control: private, no-store`, filenames limited to `[A-Za-z0-9._-]`.
10. Student data isolation: student pages and the staff preview use `buildStudentView()` only. It never contains other students' rows, unpublished items (except anonymous component/max pairs for the predictor), hidden adjustments, integrity cases or staff-only fields. Class averages only for published items with at least 5 marks entered and only when `showClassAverage`; never min, max, median, component or total averages. Grade only when `showGrade`. A unit test checks the serialized view.
11. Audit (mandatory, never contains passwords): staff sign-in success and failure, password resets and regenerations (who, for whom), invites and credentials CSV, publish and unpublish, structure changes (with counts of marks removed), every marks and attendance save batch (summary JSON `[{ ref, student, from, to }]` for changed cells, old values read before the write), adjustments, integrity changes, special grades, roster add/remove/withdraw/import, course settings, archive, course deletion (`course_id = NULL`, names the course and row counts), backup downloads and restores, staff changes.
12. Headers in `next.config.ts`: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
13. `.gitignore` excludes env files (except `.env.example`), `data/`, `*.db*`, `*.xlsx`, `*.csv`, `.tools/`, `.npm-cache/`, `node_modules/`, `.next/`, `next-env.d.ts`, `test-artifacts/`. Seeds and tests use fake people only.

## 9. Design system

Look: white surfaces, black text, BRAC University blue for primary actions and navigation, sea green for positive states (present, published, saved) and highlights. Dark mode with near-black surfaces. Calm and clear; dense only where data needs it.

### Tokens (CSS variables in `globals.css` on `:root` and `[data-theme=dark]`, mapped with `@theme inline`)

| Token | Light | Dark | Utility examples |
|---|---|---|---|
| `--canvas` / `--canvas-subtle` | #FFFFFF / #F6F8FB | #07090D / #0B0F15 | `bg-canvas`, `bg-canvas-subtle` |
| `--surface` / `--surface-2` | #FFFFFF / #F1F5FA | #0F141B / #151C25 | `bg-surface`, `bg-surface-2` |
| `--line` / `--line-strong` | #E3E8EF / #CBD5E1 | #222C38 / #334155 | `border-line`, `divide-line` |
| `--fg` / `--fg-muted` / `--fg-faint` | #0B0F14 / #5B6675 / #8A94A3 | #F3F6FA / #A3AEBD / #6B7686 | `text-fg`, `text-fg-muted` |
| `--primary` / `--primary-hover` | #2563C0 / #1C4F9C | #3B74CF / #4B83D4 | `bg-primary`, `hover:bg-primary-hover` |
| `--primary-ink` / `--primary-soft` / `--on-primary` | #1C4F9C / #EEF4FC / #FFFFFF | #7FA8E3 / #0F2342 / #FFFFFF | `text-primary-ink`, `bg-primary-soft` |
| `--accent` / `--accent-strong` | #2E8B57 / #23724A | #3FAE74 / #2E8B57 | `bg-accent` (fills), `bg-accent-strong` (buttons) |
| `--accent-ink` / `--accent-soft` / `--on-accent` | #1C5B3B / #ECF8F1 / #FFFFFF | #6FC99A / #0F3322 / #FFFFFF | `text-accent-ink`, `bg-accent-soft` |
| `--danger` / `--danger-soft` | #C93C3C / #FDECEC | #F06A6A / #3A1414 | `text-danger`, `bg-danger-soft` |
| `--warning` / `--warning-soft` | #B7791F / #FDF6E7 | #F2B84B / #3A2A0D | `text-warning`, `bg-warning-soft` |
| `--ring` | #2563C0 | #7FA8E3 | `ring-ring` |

Brand palettes `blue-50..950` (#EEF4FC #D9E6F8 #B3CCF0 #7FA8E3 #4B83D4 #2563C0 #1C4F9C #173F7C #12305E #0C2040 #071428) and `sea-50..900` (#ECF8F1 #D2F0DF #A6E0C0 #6FC99A #3FAE74 #2E8B57 #23724A #1C5B3B #164830 #0F3322) live in `@theme` for charts and the brand mark only.

Rules for feature code: semantic utilities only; no `dark:` variants outside `components/ui` and `components/shell`; no gray/slate/zinc scales; no raw hex. User-configured attendance colors only through `StatusChip` (inline style; it picks readable text color).

- Fonts: Geist Sans (UI), Geist Mono (IDs, codes). All numbers `tabular-nums`.
- Radius: 12 px cards, 8 px inputs and buttons. 1 px borders, very soft shadows. Focus: 2 px ring with offset.
- Theme: `data-theme` on `<html>` set before paint by an inline script from `localStorage` (default follows system). `@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));`. Toggle in the shells.
- Brand mark: simple SVG ring in blue with a sea green arc and an open-book stroke. No university logo files; institution name is text.
- Staff shell: left sidebar on desktop (Dashboard, current courses, New course, Import, Settings), top bar with course switcher and theme toggle; mobile top bar with a menu sheet. Course tabs: horizontal scrollable link tabs.
- Student shell: top bar with brand, "My courses", account menu; content max width 1100 px.
- Motion: 150 to 200 ms ease-out, no bouncing. Charts: hand-made SVG.
- Accessibility: WCAG AA contrast, labels on inputs, visible focus, `aria-live` save status, keyboard support in grids and dialogs (native `<dialog>`).
- Responsive: 360 px to 1440 px, no horizontal page scroll (tables scroll inside their own container).

### UI kit contract (`src/components/ui/`, one file per component, kebab-case, named exports, no barrel file)
- `Button({ variant: 'primary'|'secondary'|'ghost'|'danger'|'accent', size: 'sm'|'md', loading?, ...button props })`, `ButtonLink` (Next `Link` styled as a button), `IconButton({ label, icon, ... })`.
- `Input`, `Textarea`, `Select` (native), `Checkbox`, `Switch`, `Label`, `Field({ label, hint?, error?, children })`, `SearchInput`, `SegmentedControl({ options, value, onChange })`.
- `Card({ title?, description?, actions?, children })`, `PageHeader({ title, description?, actions? })` (the page's only `<h1>`), `Stat({ label, value, hint?, tone? })`, `EmptyState({ icon, title, description?, action? })`.
- `Badge({ tone: 'neutral'|'primary'|'accent'|'warning'|'danger' })`, `BandBadge({ tone: 'good'|'ok'|'warn'|'bad', label })`, `StatusChip({ code, label?, color, size? })`, `GradeBadge({ letter })`.
- `Dialog({ open, onClose, title, description?, children, footer? })` on native `<dialog>`; `Sheet` (side panel, same API); `useConfirm()` returns `(opts: { title; body?; confirmLabel; tone?: 'danger'|'default'; typeToConfirm?: string }) => Promise<boolean>`; `useToast()` returns `{ success(msg), error(msg), info(msg) }`. Providers mounted in `app/layout.tsx`.
- `Menu({ label, items: Array<{ label; onSelect | href; tone? }> })` for row actions (trailing "More actions" icon button).
- `Tabs` / `LinkTabs({ items: Array<{ label; href; exact? }> })` (client, `usePathname`).
- Table primitives: `Table`, `THead`, `TBody`, `TR`, `TH`, `TD`, `SortHeader` + `useTableSort`; wrapped in `overflow-x-auto`.
- `ProgressBar`, `ProgressRing`, `BarChart({ data: Array<{ label; value; tone? }> })`, `Tooltip` (CSS), `Spinner`, `Skeleton`.
- `CopyButton`, `FilePicker({ accept, onFile })`, `downloadBlob(filename, data: string | Uint8Array, mime)`.
- `PasteDialog({ open, onClose, title, parse: (text) => string[][], onConfirm(rows: string[][]), renderPreview? })`.
- `StudentMultiSelect({ options: Array<{ id; code; name }>, value: string[], onChange })`.
- `ThemeToggle`, `BrandMark`.
- Hooks: `useAction(action, opts?)` returns `{ run, pending, fieldErrors, error }` (error toast on failure, `router.push` when `data.redirectTo` exists, optional success toast); `useAutosaveQueue` and `SaveStatus` (section 10).

### Page anatomy
`PageHeader` first (course pages: the course header in the layout is not a heading). Small create and edit forms open in a `Dialog`; multi-step flows (wizard, imports, settings) are pages. Destructive actions use `useConfirm` and state counts. Errors: toast plus inline field errors, never `alert()` or `window.confirm`. Success toasts only for results not visible on screen (for example "Sent to 42 students"). Feature areas do not add `loading.tsx`, `layout.tsx` or `error.tsx` (F-C provides them).

## 10. Conventions

### Copy (UI, emails, docs, comments)
Plain and short, sentence case, verbs on buttons. Never the em dash or en dash characters. No hype or filler words (seamless, robust, leverage, delve, elevate, streamline, effortless, unlock, empower, cutting-edge, comprehensive, supercharge, game-changer, "Let's", "Oops"). No emojis. Empty states say what to do next. Blank values: empty cell or muted `-`.

### Code
- TypeScript strict with `noUncheckedIndexedAccess`; no `any`, no `@ts-ignore`. `@/` maps to `src/`.
- Type page/layout/route props explicitly: `{ params: Promise<{ courseId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }`. Do not use the generated `PageProps`, `LayoutProps` or `RouteContext` helpers.
- Client-safe modules (no `server-only`, `node:*`, `@/lib/env`, `@/lib/db`): `lib/grading/**`, `lib/attendance/**`, `lib/settings/**`, `lib/format`, `lib/dates`, `lib/marks`, `lib/color`, `lib/csv`, `lib/result`, `lib/routes`, `lib/students`, `lib/snapshot`, `lib/xlsx/**`, `lib/import/**`, `lib/validation/**`. Server-only: `lib/env`, `lib/db/**`, `lib/auth/**`, `lib/email/**`, `lib/audit`, `lib/http`, `src/server/**`. Put `import 'server-only'` only in modules that import `next/headers`, `next/navigation` or `next/cache`, and in `src/server/**` (Vitest aliases `server-only` to an empty file).
- Engines take plain DTOs (numbers, strings, records). Dates take the timezone as an argument; pages pass `timezone` and `today` to client components; client components never format "now" during render. Client components do not use `useSearchParams`; pages read `searchParams` and pass values down.
- Only plain JSON data crosses to client components. Never pass `StaffRow`, `StudentRow`, the bundle or computed results whole to a student-facing client component.
- Every multi-statement write is one `db.batch` via `runBatch()`; never `db.transaction`. Read first, compute, then write. Ids from `newId()` before the batch.
- Server actions: built with `src/server/action-kit.ts`, in `src/server/actions/<area>.ts` (`'use server'`, exports only kit-built actions). Zod input schemas in `src/lib/validation/<area>.ts` (client-safe, owned by the area). Call `redirect()`/`notFound()` only outside try/catch (the kit rethrows Next control-flow errors). Prefer returning `ok({ redirectTo })` from feature actions.
- Revalidation: the kit calls `revalidatePath('/', 'layout')` after success unless `revalidate: false`. Autosave and grid actions (`saveAttendanceBatch`, `saveMarksBatch`, the grid's publish toggle) and email batch actions use `revalidate: false`, set no cookies and return per-cell or per-recipient results; the client owns that state (initialized from props once) and recomputes summaries with the engines.
- `useAutosaveQueue<V>({ save, delayMs, storageKey? })` returns `{ set(key, value), flush(), retry(), status: 'idle'|'saving'|'saved'|'error', pendingCount, restored }`: coalesce by key (last write wins), one request in flight, edits during a request go into the next batch, retries after 1 s, 2 s, 4 s then status error with Retry, `beforeunload` prompt while unsaved, flush on `visibilitychange` hidden and unmount, unsent edits kept in `localStorage` under `storageKey` until confirmed and returned as `restored` on mount. `SaveStatus({ status, pendingCount, onRetry })` with `aria-live="polite"` and copy `Saved`, `Saving...`, `Not saved. Retry`.
- Numbers shown with at most 2 decimals, trailing zeros trimmed (`fmt`). Dates stored `YYYY-MM-DD`, shown `04 Oct` or `Sun, 04 Oct 2026`.
- Tests next to code as `*.test.ts`; fixtures inline, fake people only.
- No new dependencies, no `console.log` in app code (`console.error` in the action kit is fine; scripts may log).

## 11. Ownership and contracts

### Routes (`src/lib/routes.ts` builds every URL; nobody hand-writes course URLs)

| Path | Owner | Guard |
|---|---|---|
| `/` student sign in, `/forgot`, `/reset` | F-C | public |
| `/staff/login`, `/staff/forgot`, `/staff/reset` | F-C | public |
| `/account/password` | F-C | signed in (any) |
| `/dashboard` | S1a | staff |
| `/courses/new` | S1a | owner |
| `/courses/import` | S8a | owner |
| `/courses/:id` overview | S1a | view |
| `/courses/:id/students`, `/students/import`, `/students/:enrollmentId` | S2 | view / manage / view |
| `/courses/:id/preview/:enrollmentId` | S6 | manage |
| `/courses/:id/attendance`, `/attendance/take?session=`, `/attendance/grid` | S3 | attendance |
| `/courses/:id/assessments` | S4a | manage |
| `/courses/:id/marks?component=` | S4a | marks |
| `/courses/:id/adjustments`, `/integrity` | S4b | manage |
| `/courses/:id/grades`, `/grades/summary` | S5 | manage |
| `/courses/:id/portal?emailItem=` | S7 | manage |
| `/courses/:id/data` | S8b | manage |
| `/courses/:id/settings` | S1b | manage |
| `/settings` account | S1b | staff |
| `/settings/staff` | S1b | owner |
| `/settings/backup`, `/settings/activity` | S8b | owner |
| `/print/courses/:id/attendance` | S3 | attendance |
| `/print/courses/:id/grades`, `/summary`, `/marks?component=` | S5 | manage (marks print: marks) |
| `/api/courses/:id/students/export` | S2 | manage |
| `/api/courses/:id/attendance/export?kind=report|upload&format=csv|xlsx` | S3 | attendance |
| `/api/courses/:id/grades/export?kind=sheet|marks&format=csv|xlsx&component=` | S5 | manage (kind=marks: marks) |
| `/api/courses/:id/backup`, `/api/backup` | S8b | manage / owner |
| `/api/cron/daily` | S8b | cron secret |
| `/me`, `/me/:courseId`, `/me/account` | S6 | student |
| `/styleguide` | F-B | dev only (`notFound()` in production) |

Course tabs (label: path): Overview (exact), Students, Attendance, Assessments, Marks, Bonus (`/adjustments`), Integrity, Grades, Portal, Data, Settings; shown per capability. Settings tabs: Account, Staff (owner), Backup (owner), Activity (owner). Export and print links are plain `<a>` (download or `target="_blank"`), never `next/link`.

### Agents and files

| Agent | Step | Owns |
|---|---|---|
| Orchestrator | 0 | `package.json`, configs, `src/lib/result.ts`, `PLAN.md`, `CLAUDE.md` |
| F-A1 data and platform | 1 | `src/lib/env.ts`, `src/lib/ids.ts`, `src/lib/db/**` (`index.ts` getDb, `schema.ts`, `deletes.ts`, `writes.ts`), `src/lib/audit.ts`, `src/lib/http.ts`, `src/lib/routes.ts`, `src/server/scope.ts`, `drizzle.config.ts`, `drizzle/**`, `scripts/migrate.mjs`, `vitest.config.ts`, `src/test/**` setup files, `vercel.json`, `.env.example` |
| F-A2 engines and files | 1 | `src/lib/grading/**`, `src/lib/attendance/**`, `src/lib/settings/**`, `src/lib/snapshot.ts`, `src/lib/students.ts`, `src/lib/format.ts`, `src/lib/dates.ts`, `src/lib/marks.ts`, `src/lib/color.ts`, `src/lib/csv.ts`, `src/lib/xlsx/write.ts` (+ tests) |
| F-B UI kit | 1 | `src/app/layout.tsx`, `src/app/globals.css`, `src/app/styleguide/**`, `src/components/ui/**`, `src/components/shell/{app-frame,side-nav,top-bar,mobile-nav,brand-mark,theme-toggle}.tsx` |
| F-A3a auth and email | 2 | `src/lib/auth/**`, `src/lib/email/**`, `src/server/action-kit.ts`, `src/server/services/credentials.ts`, `src/server/actions/auth.ts`, `src/test/guard-coverage.test.ts`, `scripts/reset-owner.ts` |
| F-A3b services and views | 2 | `src/server/services/{roster,course-snapshot,course-settings}.ts`, `src/server/queries/course-bundle.ts`, `src/server/queries/student-view.ts`, `scripts/seed-demo.ts` |
| F-C pages and shells | 3 | `src/app/page.tsx`, `not-found.tsx`, `error.tsx`, `global-error.tsx`, `forgot/**`, `reset/**`, `staff/**`, `account/**`, `(staff-area)/layout.tsx`, `(staff-area)/loading.tsx`, `(staff-area)/settings/layout.tsx`, `(staff-area)/courses/[courseId]/{layout,loading,error}.tsx`, `me/{layout,loading}.tsx`, `print/layout.tsx`, `src/server/queries/nav.ts`, `src/components/auth/**`, `src/components/shell/{nav-config.ts,staff-shell,student-shell,course-header,course-switcher,admin-banner}.tsx` |
| S1a | 4 | `(staff-area)/dashboard/**`, `(staff-area)/courses/new/**`, `(staff-area)/courses/[courseId]/page.tsx`, `src/components/courses/**`, `src/server/actions/courses.ts`, `src/server/queries/dashboard.ts`, `src/lib/validation/courses.ts` |
| S1b | 4 | `(staff-area)/courses/[courseId]/settings/**`, `(staff-area)/settings/page.tsx`, `(staff-area)/settings/staff/**`, `src/components/settings/**`, `src/server/actions/{course-settings,staff,account}.ts`, `src/lib/validation/settings.ts` |
| S2 | 4 | `(staff-area)/courses/[courseId]/students/**`, `src/app/api/courses/[courseId]/students/**`, `src/components/roster/**`, `src/server/actions/roster.ts`, `src/server/queries/roster.ts`, `src/lib/validation/roster.ts` |
| S3 | 4 | `(staff-area)/courses/[courseId]/attendance/**`, `src/app/print/courses/[courseId]/attendance/**`, `src/app/api/courses/[courseId]/attendance/**`, `src/components/attendance/**`, `src/server/actions/attendance.ts`, `src/lib/validation/attendance.ts` |
| S4a | 4 | `(staff-area)/courses/[courseId]/{assessments,marks}/**`, `src/components/{assessments,marks}/**`, `src/server/actions/{assessments,marks}.ts`, `src/lib/validation/{assessments,marks}.ts` |
| S4b | 4 | `(staff-area)/courses/[courseId]/{adjustments,integrity}/**`, `src/components/{adjustments,integrity}/**`, `src/server/actions/{adjustments,integrity}.ts`, `src/lib/validation/{adjustments,integrity}.ts` |
| S5 | 4 | `(staff-area)/courses/[courseId]/grades/**`, `src/app/print/courses/[courseId]/{grades,summary,marks}/**`, `src/app/api/courses/[courseId]/grades/**`, `src/components/grades/**`, `src/server/actions/grades.ts`, `src/lib/validation/grades.ts` |
| S6 | 4 | `src/app/me/page.tsx`, `src/app/me/[courseId]/**`, `src/app/me/account/**`, `(staff-area)/courses/[courseId]/preview/**`, `src/components/portal-view/**` |
| S7 | 4 | `(staff-area)/courses/[courseId]/portal/**`, `src/components/email/**`, `src/server/actions/portal.ts`, `src/lib/validation/portal.ts` |
| S8a | 4 | `(staff-area)/courses/import/**`, `src/lib/xlsx/read.ts`, `src/lib/import/**`, `src/components/import/**`, `src/server/actions/import.ts` |
| S8b | 4 | `(staff-area)/courses/[courseId]/data/**`, `(staff-area)/settings/{backup,activity}/**`, `src/app/api/courses/[courseId]/backup/**`, `src/app/api/backup/**`, `src/app/api/cron/**`, `src/components/data/**`, `src/server/actions/data.ts`, `src/server/queries/activity.ts` |
| QA, Docs | 6 to 8 | `scripts/e2e.mjs`, `README.md` |

`(staff-area)` means `src/app/(staff-area)`. Dynamic segments are always `[courseId]` and `[enrollmentId]`; sessions and components are chosen by query parameter.

### Shared contracts

```ts
// @/lib/result (orchestrator)
type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };
ok(): ActionResult<null>; ok<T>(data: T): ActionResult<T>; fail(error, fieldErrors?)

// @/lib/env (F-A1): getEnv(): AppEnv (memoized)
type AppEnv = { databaseUrl: string | null; databaseAuthToken: string | null; adminEmail: string | null;
  adminPassword: string | null; smtp: { host; port; secure; user; pass; from } | null; appUrl: string | null;
  timezone: string; institutionName: string; emailDailyLimit: number; cronSecret: string | null;
  isVercel: boolean; vercelEnv: 'production' | 'preview' | 'development' | null; isProduction: boolean };

// @/lib/db (F-A1)
getDb(): Db  // memoized; throws DatabaseNotConfiguredError; file URLs: PRAGMA foreign_keys = ON, single connection
type Db; class DatabaseNotConfiguredError; isDatabaseError(e): boolean
// schema row types: StaffRow, StudentRow, CourseRow, EnrollmentRow, ComponentRow, ItemRow, MarkRow,
// ClassSessionRow, AttendanceRow, AdjustmentRow, IntegrityCaseRow, AuthSessionRow, ... (typeof t.$inferSelect)
// @/lib/db/writes: runBatch(db, stmts) (no-op on empty), upsertMarksStmts(db, rows, now), deleteMarksStmts(db, cells),
//   upsertAttendanceStmts(db, rows, now), deleteAttendanceStmts(db, cells)  (chunks of 500, excluded.* in updates)
// @/lib/db/deletes: deleteCourseStmts, deleteEnrollmentStmts, deleteComponentStmts (adjustments move to total,
//   cases' penalty_component_id -> NULL), deleteItemStmts (cases' item_id -> NULL), deleteSessionStmts,
//   deleteIntegrityCaseStmts (linked adjustments first), deleteStudentStmts; each (db, courseId?, id) => BatchItem[]

// @/lib/ids: newId(). @/lib/audit: audit(entry): Promise<void> (never throws), auditStmt(db, entry): BatchItem
type AuditEntry = { courseId: string | null; actorType: 'staff' | 'student' | 'system'; actorId: string | null; action: string; summary: string };
// @/lib/http: fileResponse(body, filename, mime), courseFileStem(course) -> 'CSE220-17-Fall-2026', safeFilename(s)
// @/lib/routes: routes.* builders for every path in the table above (plus print and api builders)
// @/server/scope: assertCourseRefs(courseId, { enrollmentIds?, itemIds?, sessionIds?, componentIds?, adjustmentIds?, caseIds? }): Promise<boolean>

// @/lib/grading (F-A2)
type Aggregation = 'sum' | 'average' | 'best_n'; type Audience = 'staff' | 'student';
type GComponent = { id; name; weight: number; aggregation: Aggregation; bestN: number | null; capAtWeight: boolean; decimals: number | null; position: number };
type GItem = { id; componentId; name; maxMarks: number; kind: 'regular' | 'bonus'; published: boolean; position: number };
type GMark = { itemId; enrollmentId; score: number };
type GAdjustment = { id; enrollmentId; componentId: string | null; points: number; visibleToStudent: boolean };
type GEnrollment = { id; status: 'active' | 'withdrawn'; specialGrade: 'I' | 'P' | null };
type ItemResult = { itemId; score: number | null; percent: number | null; counted: boolean };
type ComponentResult = { componentId; weight: number; score: number; possibleSoFar: number; adjustment: number; items: ItemResult[] };
type StudentResult = { enrollmentId; components: ComponentResult[]; earned: number; possibleSoFar: number;
  totalAdjustment: number; total: number /* t */; rounded: number; letter: string; gradePoints: number;
  suffix: 'PLUS' | 'MINUS' | 'PLAIN'; finalLetter: string };
type Stat = { avg: number | null; min: number | null; max: number | null; median: number | null; count: number };
type CourseResults = { results: Record<string, StudentResult>; itemStats: Record<string, Stat>;
  componentStats: Record<string, Stat>; totalStats: Stat;
  distribution: Array<{ letter: string; count: number; percent: number | null }>;
  specialCounts: { W: number; I: number; P: number }; withLetterCount: number };
computeComponentScore({ component, items, marks: Record<itemId, number>, adjustments: GAdjustment[], audience }): ComponentResult
computeStudentResult({ enrollment, components, items, marks, adjustments, grading, audience }): StudentResult
computeCourseResults({ enrollments, components, items, marks: GMark[], adjustments, grading, audience }): CourseResults
predict({ enrollment, components, items, marks, adjustments, grading, pcts: Record<componentId, number> }): StudentResult
requiredForGrades({ enrollment, components, items, marks, adjustments, grading }): Array<{ letter; min; status: 'secured' | 'reachable' | 'unreachable'; neededPercent: number | null }>
defaultPredictorPcts(result: StudentResult): Record<componentId, number>
roundHalfUp, clean, floor2, applyTotalRounding(t, grading), letterFor(rounded, scale), suffixFor(letter)

// @/lib/attendance (F-A2)
type ASession = { id; date; label; counts: boolean; position: number }; type ARecord = { sessionId; enrollmentId; statusKey };
type StudentAttendance = { enrollmentId; credit: number; denominator: number; rawPercent: number | null; percent: number | null;
  band: { label: string; tone: 'good' | 'ok' | 'warn' | 'bad' } | null; belowThreshold: boolean;
  countsByStatus: Record<string, number>; unmarked: number; heldCount: number; excludedCount: number;
  plannedTotal: number | null; canStillMiss: number | null };
computeAttendance({ sessions, records, enrollments: Array<{ id; status }>, config }): { students: Record<string, StudentAttendance>;
  heldSessionIds: string[]; sessionStats: Record<string, { present: number; marked: number }>; averagePercent: number | null }
statusByCode(config, code), statusByKey(config, key), nextStatusKey(config, key | null)

// F-A2 others
// @/lib/settings/course-settings: courseSettingsSchema, CourseSettings, DEFAULT_COURSE_SETTINGS, parseCourseSettings
// @/lib/settings/templates: COURSE_TEMPLATES: Array<{ id: 'bracu-theory'|'simple'|'blank'; label; description; snapshot: Pick<CourseSnapshot, 'components'|'items'> }>
// @/lib/snapshot: CourseSnapshot (v1, snapshot-local keys), courseSnapshotSchema, FullBackup, fullBackupSchema, limits
// @/lib/students: normalizeStudentCode(raw: string | number): string | null, normalizeEmail, isValidEmail, normalizeCourseCode, normalizeSemester ('Fall 26' -> 'Fall 2026')
// @/lib/marks: parseMark(text, max): { ok: true; value: number | null } | { ok: false; error: string }
// @/lib/format: fmt(n, decimals = 2), fmtPercent(n), fmtSigned(n). @/lib/color: readableTextColor(hex), isHexColor
// @/lib/dates: todayISO(tz), formatDateShort(iso), formatDateLong(iso), formatDateTime(ms, tz), addDays(iso, n), weekdayOf(iso), isISODate
// @/lib/csv: toCsv(rows, { bom? }), parseDelimited(text, delimiter: '\t' | ',' | 'auto'), detectDelimiter(text)
// @/lib/xlsx/write: buildXlsx(sheets: Array<{ name; rows: XlsxCell[][]; colWidths?: number[]; merges?: string[] }>): Uint8Array
type XlsxCell = string | number | boolean | null | { date: string } | { value: string | number; bold?: boolean; numFmt?: '0.00' | '0%' };

// @/lib/auth (F-A3)
type SafeStaff = Omit<StaffRow, 'passwordHash'>; type SafeStudent = Omit<StudentRow, 'passwordHash'>;
type Capability = 'view' | 'attendance' | 'marks' | 'manage';
type CourseAccess = { staff: SafeStaff; course: CourseRow; settings: CourseSettings; caps: Capability[]; readOnly: boolean };
getCurrentUser(): Promise<{ type: 'staff'; staff: SafeStaff; sessionId } | { type: 'student'; student: SafeStudent; sessionId } | null>
requireStaff(), requireOwner(), requireStudent()           // pages: redirect to sign in or /account/password
requireCourseAccess(courseId, cap): Promise<CourseAccess>   // pages: notFound() without access
checkStaff(), checkOwner(), checkStudent(), checkCourseAccess(courseId, cap, { allowArchived? }): Promise<CourseAccess | null>
listAccessibleCourses(staff): Promise<Array<CourseRow & { caps: Capability[] }>>
hashPassword, verifyPassword, verifyDummy, generateStudentPassword, generateStaffPassword, checkPasswordRules(pw, { role, studentCode?, email? })
createSession(type, userId, { persistent }), destroySession(), destroyAllSessions(type, userId), destroyOtherSessions()
rateLimit(key, limit, windowMs), clearRateLimit(key), clientIp()
ensureOwner(): Promise<{ status: 'exists' | 'created' | 'missing-env' | 'weak-password' }>

// @/lib/email (F-A3)
isEmailConfigured(), emailLinksEnabled(), emailBudget(): Promise<{ limit; sent; remaining }>,
sendMany(messages: Array<{ to; subject; html; text; studentId?: string | null }>, meta: { courseId: string | null; kind }): Promise<Array<{ to; ok: boolean; error?: string; retryable?: boolean }>>
sendMail(message, meta)  // one-message wrapper
// templates.ts: escapeHtml, and resetLink, credentials, marks, report, attendanceWarning, test, staffWelcome, emailChanged, backup -> { subject, html, text }

// @/server/action-kit (F-A3)
courseAction(cap, schema, run: (ctx: { input; staff; course; settings; caps }) => Promise<ActionResult<T>>, opts?: { revalidate?: boolean; allowArchived?: boolean })
ownerAction(schema, run: (ctx: { input; staff }) => ...), staffAction(...), studentAction(schema, run: (ctx: { input; student }) => ...), publicAction(schema, run: (ctx: { input }) => ...)
// all return (input: unknown) => Promise<ActionResult<T>>; parse failure -> fail('Check the highlighted fields.', fieldErrors)

// @/server/services (F-A3)
// roster: previewRoster(courseId, rows: Array<{ studentCode; name; email: string | null; serial: number | null }>), applyRoster(courseId, rows, actor, { pastSessionsStatusKey: string | null; updateExisting: boolean })
// credentials: issueStudentPasswords(courseId, enrollmentIds (max 10), actor): Promise<Array<{ enrollmentId; studentId; studentCode; name; email: string | null; password }>>, sendCredentialsEmails(courseId, issued, actor)
// course-snapshot: exportCourseSnapshot(courseId, { includeData }), insertCourseSnapshot(snapshot, actor, { includeData; overrides? }): Promise<{ courseId }>
// course-settings: saveCourseSettingsSection(courseId, 'attendance' | 'grading' | 'portal', value), remapAttendanceStatus(courseId, fromKey, toKey)

// @/server/queries/course-bundle (F-A3)
type BundleStudent = { enrollmentId; studentId; studentCode; name; email: string | null; serial: number | null;
  status: 'active' | 'withdrawn'; specialGrade: 'I' | 'P' | null; note: string | null; hasPassword: boolean; lastLoginAt: number | null };
type CourseBundle = { course: { id; code; title; section; semester; department; facultyName; archived; createdAt: number; updatedAt: number };
  settings: CourseSettings; students: BundleStudent[]; components: GComponent[];
  items: Array<GItem & { coTag: string | null; date: string | null }>; marks: GMark[];
  sessions: Array<ASession & { topic: string | null }>; attendance: ARecord[];
  adjustments: Array<GAdjustment & { reason: string; integrityCaseId: string | null; createdAt: number; createdBy: string | null }>;
  integrityCases: Array<{ id; enrollmentId; itemId: string | null; title; similarity: number | null; aiPercent: number | null; link: string | null;
    status: 'open' | 'penalized' | 'cleared'; penaltyPoints: number | null; penaltyComponentId: string | null; note: string | null; createdAt: number; updatedAt: number }> };
loadCourseBundle(courseId): Promise<CourseBundle>   // React cache(), one db.batch; students by serial (nulls last) then code; components/items by position; sessions by date then position
computeBundle(bundle, audience): { grades: CourseResults; attendance: ReturnType<typeof computeAttendance> }

// @/server/queries/student-view (F-A3)
buildStudentView(bundle, enrollmentId): StudentView | null   // section 8.10; includes predictor inputs only when showPredictor
```

### As built in step 1 (names in the code win over this plan; read the files)
- `@/lib/routes`: `routes.home()`, `forgot()`, `reset(token?)`, `staffLogin()`, `staffForgot()`, `staffReset(token?)`, `accountPassword()`, `dashboard()`, `courseNew()`, `courseImport()`, `course(id)`, `students(id)`, `studentsImport(id)`, `student(id, enrollmentId)`, `preview(id, enrollmentId)`, `attendance(id)`, `attendanceTake(id, sessionId?)`, `attendanceGrid(id)`, `assessments(id)`, `marks(id, componentId?)`, `adjustments(id)`, `integrity(id)`, `grades(id)`, `gradesSummary(id)`, `portal(id, emailItemId?)`, `data(id)`, `courseSettings(id)`, `accountSettings()`, `settingsStaff()`, `settingsBackup()`, `settingsActivity()`, `printAttendance(id)`, `printGrades(id)`, `printSummary(id)`, `printMarks(id, componentId?)`, `apiStudentsExport(id)`, `apiAttendanceExport(id, { kind, format })`, `apiGradesExport(id, { kind, format, component? })`, `apiCourseBackup(id)`, `apiBackup()`, `apiCronDaily()`, `me()`, `meCourse(id)`, `meAccount()`, `styleguide()`.
- `@/lib/db`: `createDb({ url, authToken })` returns `{ db, client }`; `getDb()`; `resetDbCache()`; `Db`; `isDatabaseError`. `@/lib/db/writes` exports `Stmt` (= `BatchItem<'sqlite'>`) and `runBatch(db, stmts)`. Timestamp defaults are `$defaultFn` (app side), so raw SQL statements must set `created_at` / `updated_at` themselves. `src/test/db.ts`: `createTestDb()` for tests.
- `@/lib/grading` extra exports: `computeStat`, `finalLetterOf`, `scaleRowFor`, `MarkMap`. Percentages (`ItemResult.percent`, `Stat`, distribution) are 0 to 100. `StudentResult.earned` = component scores + total-level adjustments before `capTotal`. `bestN` null means all regular items. Predictor uses published marks only.
- `@/lib/attendance` extra exports: `roundPercent`, `bandFor`, types `AEnrollment`, `AttendanceResult`, `AttendanceConfig`, `AttendanceStatus`, `AttendanceBand`. `canStillMiss` assumes the present status credit for future classes.
- `@/lib/settings/course-settings` also exports section schemas (`attendanceSettingsSchema`, `gradingSettingsSchema`, `portalSettingsSchema`, ...) and types `AttendanceSettings`, `GradingSettings`, `PortalSettings`.
- `@/lib/snapshot`: `exportedAt` is epoch ms and optional, `kind` optional; adjustments carry a `key`; the schema checks cross-references, unique student codes and status keys.
- UI kit: `Button` defaults to `type="button"` (forms must pass `type="submit"`). `useAutosaveQueue` save callbacks may return any `{ ok: boolean }`. `HeroCard` renders an `h1` unless `headingAs="h2"`. `Tabs({ items: [{ value, label, count? }], value, onChange })`. `SideNav` takes `header`. Extra tokens `--danger-hover`, `--on-danger`, `--backdrop`, utility `tnum`. Read `src/components/ui/*` for exact props.
- Step 2 is split: F-A3a (auth, email, action kit, credentials service, auth actions, guard test, reset-owner) and F-A3b (roster, snapshot and settings services, course bundle, student view, demo seed), in parallel.

## 12. Steps

| Step | Work | Who |
|---|---|---|
| 0 | Plan, review panel, scaffold, pinned deps, `result.ts` | Opus |
| 1 | F-A1, F-A2, F-B in parallel | Sonnet x3 |
| 2 | F-A3 | Sonnet |
| 3 | F-C | Sonnet |
| 4 | S1a, S1b, S2, S3, S4a, S4b, S5, S6, S7, S8a, S8b in parallel | Sonnet x11 |
| 5 | Integration: typegen, typecheck, tests, build, fix | Opus triage, Sonnet fixes |
| 6 | Review panel (parity, security, Next.js, UX and copy, data integrity, deploy), adversarial verification, fixes | Opus, Sonnet |
| 7 | Smoke test with `puppeteer-core` + local Chrome on seeded demo data, screenshots at 390 px and 1440 px, visual review, polish | Opus, Sonnet |
| 8 | README (Deploy button with Turso, manual steps, Gmail, new semester, backups, updating a copy), final checks | Sonnet, Opus |

Parallel rules: typecheck with `npx tsc --noEmit --incremental false` and look only at your files; only F-A1 runs `drizzle-kit generate`; the schema is frozen after step 1 (needs go in your report); end with a report listing files created, exports others use, and contract gaps.

## 13. Acceptance checks
- `npm run typecheck`, `npm test`, `npm run build` pass; `VERCEL=1 VERCEL_ENV=preview npm run build` passes without DB variables.
- Parity tests in section 6 pass (grading and attendance).
- Guard-coverage test passes; student view serialization test passes.
- A student sees only their own data and published items (unit test and smoke test).
- Fresh clone to working deployment with only the README steps.
- Usable at 360 px; dark mode readable; no layout shift on load.

## 14. Changes after launch (2026-11-05)
- Attendance import: `/courses/:id/attendance/import` pastes the old sheet (header row with `Lec-N` and `(dd/mm)` dates, student ID column, codes). Pure planner in `components/attendance/import-plan.ts`, action `importAttendance` (keeps marks already in the portal unless told to replace).
- Lec numbers follow the dates: labels of the form `Lec-N` are renumbered in date order whenever classes are created or a date changes (`lecLabels` in `components/attendance/schedule.ts`). Other labels are left alone.
- Take page: pick any date ("Open class"); edit a class from the take view; "New class" on the grid page. Past classes with no records show "Not marked".
- Bonus entries have a `date` (migration `0001_adjustment_date`); older rows fall back to the creation day in `APP_TIMEZONE` inside `loadCourseBundle`.
- Student portal: "taught by" (course `facultyName`) on the home page and cards; a class-by-class calendar and list (`components/portal-view/class-by-class.tsx`) with Not marked, Not taken yet and Upcoming states.
- Editable email templates (Settings, Email templates): stored in `app_settings` key `email_templates`, rendered by `lib/email-templates/render.ts` for both sending and preview. Emails no longer name the institution; `INSTITUTION_NAME` is used on printouts and exports only. The brand under "Course Portal" no longer shows the institution.
- Tests: `src/test/setup.ts` clears database, mail and app settings before every test file, so tests never reach a real database whatever the shell exports.
- Component adjustments are marks of that component: `adjustment = points * weight / outOf`, where outOf is the total of the regular items' max marks (sum, average) or N times the average max (best N); without items the points count as they are (`componentOutOf` in `lib/grading/component.ts`). Course total adjustments are unchanged.
- The marks email never includes the class average. The marks grid has a name or ID search (Enter jumps to the student, Enter again returns to the search). Attendance take and grid list students in ID order.
