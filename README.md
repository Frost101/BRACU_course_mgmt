# Course Portal

A small web app for one teacher's courses: attendance, marks, bonus and penalties, a plagiarism log, the final grade sheet, and a student portal where each student signs in and sees only their own results. It replaces the copied Google Sheet and Apps Script.

It runs free on Vercel (Hobby plan) with a Turso database (SQLite in the cloud, free plan) and sends email through your own Gmail.

## What it does

- **Courses**: create a course each semester from a template (BRAC University theory: Quiz 15, Assignment 5, Project 15, Midterm 25, Final 40), copy the setup of an old course, or start blank.
- **Students**: paste the class list from Excel or Google Sheets. Mark students withdrawn. Reset a student's password or download login sheets.
- **Attendance**: take attendance on your phone in class, or edit everything in a grid. Pick any date for a class, and bring in attendance you took before by pasting it from your old sheet (**Attendance**, **Import from sheet**). Codes are yours to set (1 present, 0 absent, L late, S considered, and any others), each with its own credit. Percentages, remarks (Very Good, Good, Marginal, Barred) and the 70% rule follow the course settings. Export the university upload sheet.
- **Marks**: any number of quizzes, assignments or exam questions. Rules per component: total of marks, average, or best N (for example best 3 of 4 quizzes). A spreadsheet-like grid with paste and autosave. Publish an item when students should see it.
- **Bonus and penalties**: add points to the course total or a component, for one student or many at once. Points on a component count as marks of that component before weighting (+2 on quizzes that are best 3 of 4 out of 20 adds 0.5 of the 15), points on the course total are added as they are. Each entry has a date (today unless you change it).
- **Academic integrity**: log similarity and AI percentages from Turnitin, with a penalty that applies to the grade automatically.
- **Grades**: the final grade sheet with BRAC University letters and the same rounding as the old sheet (totals in [96.5, 97) are not rounded up to A+). Summary of results, CSV and Excel exports, print views with the signature line.
- **Student portal**: students sign in with their email or ID and a password. They see their attendance day by day on a calendar, their published marks, class averages, how many classes they can still miss, and a what-if grade predictor.
- **Email**: send portal logins and each student's marks for an item, one email per student. Change the wording of each email in **Settings**, **Email templates**.

## Deploy your own copy (about 15 minutes, free)

You need free accounts at GitHub, Vercel and Turso. Do these steps once.

### 1. Put the code on GitHub
Fork this repository, or create a new repository and push this code to it.

### 2. Create the database on Turso
1. Sign up at https://turso.tech (free).
2. Create a database. Choose the region **AWS Mumbai (ap-south-1)**, which is closest to Bangladesh.
3. Copy the database URL (it starts with `libsql://`) and create an auth token for it.

You can also do this inside Vercel later: project, **Storage**, **Turso**. That fills in the two database settings for you.

### 3. Create the project on Vercel
1. At https://vercel.com, click **Add New**, **Project**, and pick your repository from the list (allow Vercel to see it if it is missing). Do not paste its URL into **Import Third-Party Git Repository**: that copies the code into a new repository, and your later pushes will not deploy.
2. Before clicking Deploy, open **Environment Variables** and add:

| Name | Value |
|---|---|
| `TURSO_DATABASE_URL` | the `libsql://...` URL from Turso |
| `TURSO_AUTH_TOKEN` | the token from Turso |
| `ADMIN_EMAIL` | your email (this becomes the owner account) |
| `ADMIN_PASSWORD` | a first password, at least 12 characters |

3. Click **Deploy**. The build creates the database tables.

### 4. Sign in
1. Open `https://<your-project>.vercel.app/staff/login` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
2. You will be asked to choose a new password.
3. In Vercel, delete the `ADMIN_PASSWORD` variable. It is only used once.

Students sign in at the main address, `https://<your-project>.vercel.app`.

### 5. Turn on email (optional)
Email is needed for sending logins and marks, and for "Forgot password". With Gmail:
1. Turn on 2-Step Verification for your Google account.
2. Create an app password at https://myaccount.google.com/apppasswords.
3. In Vercel add these variables, then open **Deployments** and click **Redeploy** (changes to variables only apply after a redeploy):

| Name | Value |
|---|---|
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | your Gmail address |
| `SMTP_PASS` | the 16-character app password |
| `SMTP_FROM` | optional, for example `Your Name <you@gmail.com>` |

Gmail allows about 500 emails a day on a personal account. The app stops at 400 a day by default (`EMAIL_DAILY_LIMIT`) so password resets keep working.

### Other settings (optional)

| Name | Default | Meaning |
|---|---|---|
| `APP_URL` | your Vercel address | The address used in email links, if you use your own domain |
| `INSTITUTION_NAME` | `BRAC University` | Shown on printouts and exports (grade sheet, attendance upload) |
| `APP_TIMEZONE` | `Asia/Dhaka` | Used for "today" |
| `EMAIL_DAILY_LIMIT` | `400` | Emails per 24 hours |
| `CRON_SECRET` | none | Protects the daily maintenance job |

## Each semester

1. **New course**: pick the BRAC University template or copy last semester's course (structure only, no students or marks).
2. Paste the class list on the **Students**, **Import** page. If classes have already started, add the earlier attendance with **Attendance**, **Import from sheet**.
3. Check **Assessments** (add or remove quizzes, set best N) and **Settings** (attendance codes, planned classes, threshold).
4. On **Portal**, send the portal logins.
5. When the semester is over, archive the course in **Settings**. It becomes read-only; students can still see it under past courses if you keep it visible.

## Assistants

In **Settings**, **Staff**, you can add an assistant (for example a student tutor) and give them access to specific courses: attendance, marks, or both. They cannot see the grade sheet or change settings.

## Backups

The free Turso plan keeps only a short history. Download a backup from a course's **Data** tab, or all courses from **Settings**, **Backup**, now and then. A daily job also keeps the database active, because Turso archives free databases after 10 days without use.

## Run it on your own computer

You need Node.js 20 or newer.

Keep your live Turso settings out of `.env` and `.env.local` on your computer. Local commands such as `npm run dev` and `npm run seed:demo` use whatever database those files name, so with the live URL they would change your real data. For local work leave `TURSO_DATABASE_URL` empty: the app then uses a file in `./data`.

```bash
npm install
cp .env.example .env.local        # set ADMIN_EMAIL and ADMIN_PASSWORD
npm run dev                       # creates ./data/portal.db and starts http://localhost:3000
```

Demo data with fake students: `npm run seed:demo` (then sign in at `/staff/login` as `owner@example.edu` with `owner-demo-pass-2026`). Use this only on a local database.

Checks: `npm run typecheck`, `npm test`, `npm run build`.

## Updating your copy

When this project gets fixes, pull them into your repository:

```bash
git remote add upstream <url of this repository>   # once
git pull upstream main
git push
```

Vercel redeploys on push and applies any database changes during the build.

## Troubleshooting

- **The staff sign-in page says the database is not set up**: check `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in Vercel, then redeploy.
- **Everything stopped working after a long break**: Turso may have archived the database. Open the Turso dashboard and unarchive it.
- **Emails do not arrive**: check the `SMTP_*` variables, that you redeployed after adding them, and the email log on the course's **Portal** page.
- **Locked out of the owner account**: on your computer, put the Turso URL and token in `.env.local` and run `npm run reset-owner -- you@example.com --yes`.

## Privacy

Student passwords are stored hashed and never shown again after they are sent. Each student only ever receives their own records. Keep exported files and backups private: they contain student names, IDs and marks.

## Tech

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Drizzle ORM with libSQL (SQLite), Zod, Nodemailer. See `PLAN.md` for the full design.
