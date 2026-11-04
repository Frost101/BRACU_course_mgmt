# Course Portal: rules for anyone editing this repo

Read `PLAN.md` first. It is the spec: data model (section 5), calculation rules (section 6), features (section 7), security (section 8), design system (section 9), conventions (section 10), file ownership and shared contracts (section 11).

## Environment
- Node lives in the repo: run every command with `export PATH="/Users/shanto/BRACU/course_portal/.tools/node/bin:$PATH"` and `export NEXT_TELEMETRY_DISABLED=1`.
- Never install, remove or upgrade packages. Everything needed is already in `package.json`. If something seems missing, say so in your report instead.
- Do not run `next build`, `next dev`, `next typegen` or `npm run build/dev/typecheck` unless your task says so. Several agents work in this folder at once and builds collide in `.next/`. Check your work with `npx tsc --noEmit --incremental false` (look only at errors in your own files when others are mid-edit) and `npx vitest run <your test files>`.
- Type page, layout and route props explicitly (`{ params: Promise<{ courseId: string }> }`). Do not use the generated `PageProps`, `LayoutProps` or `RouteContext` helpers.
- Only F-A1 runs `drizzle-kit generate`. The schema is frozen after step 1; if you need a schema change, put it in your report.
- End your work with a short report: files created, exports other areas use, contract gaps or deviations from PLAN.md.
- Never read from or copy data out of `*.xlsx` files in the repo root. They contain real student data. Use fake names and emails in seeds and tests.

## Next.js 16.4 is not the Next.js from older training data
- Before using any Next.js API you are not certain about, read the matching guide in `node_modules/next/dist/docs/01-app/` (getting-started, guides, api-reference). These docs match the installed version exactly.
- `params`, `searchParams`, `cookies()`, `headers()` are async. Page props look like `{ params: Promise<{ courseId: string }> }`.
- No `middleware.ts` or `proxy.ts`. Layouts do not re-run on client navigation, so every `page.tsx`, every route handler and every server action does its own auth check through `@/lib/auth/guards`. A check in a layout alone is never enough.
- Cookies can only be set or deleted in server actions and route handlers, never while a Server Component renders.
- After a mutation, call `revalidatePath('/literal/path')` (a dynamic pattern like `/courses/[courseId]` needs the second argument `'page'` or `'layout'`). Do not use `revalidateTag`, `updateTag`, `'use cache'` or `cacheComponents`.
- `export const maxDuration = 60` for server actions goes in the `page.tsx` that uses them, not in the actions file.
- Only plain data crosses from server to client components: no `Date`, `Map`, `Set`, class instances or functions (except server actions).

## Code
- TypeScript strict with `noUncheckedIndexedAccess`. No `any`, no `@ts-ignore`, no non-null `!` on values that can really be missing.
- Validate every server action input with Zod and return `ActionResult` from `@/lib/result`. Never throw to the client; never return raw error messages from the database.
- Scope every query by the course id that the guard checked. Look up child records (session, item, enrollment, component, case) with `AND course_id = ?` so ids from another course are rejected.
- Use `@/` imports. Server-only modules start with `import 'server-only'`.
- Edit only files your task owns (PLAN.md section 11). If you need a change in a shared file, describe it in your final report.

## Copy (UI text, emails, docs, comments)
- Plain, short, sentence case. Buttons are verbs.
- Never write the em dash or en dash characters. Use commas, colons, parentheses or "to".
- No hype or filler: seamless, robust, leverage, delve, elevate, streamline, effortless, unlock, empower, cutting-edge, comprehensive, supercharge, game-changer, "Let's", "Oops". No emojis in the UI.
