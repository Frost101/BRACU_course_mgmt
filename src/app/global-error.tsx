'use client';

import { useEffect } from 'react';

// Replaces the root layout, so global styles and tokens are not available here. Plain styles only.
const STYLES = `
  :root { color-scheme: light dark; --bg: #f6f8fb; --fg: #0b0f14; --muted: #5b6675; --primary: #2563c0; --on-primary: #ffffff; --line: #cbd5e1; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #0b0f15; --fg: #f3f6fa; --muted: #a3aebd; --primary: #3b74cf; --line: #334155; }
  }
  body { margin: 0; background: var(--bg); color: var(--fg); font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  .box { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px; text-align: center; }
  h1 { margin: 0 0 8px; font-size: 24px; letter-spacing: -0.02em; }
  p { margin: 0 0 24px; max-width: 360px; color: var(--muted); line-height: 1.6; font-size: 14px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
  .btn { height: 40px; padding: 0 16px; border-radius: 8px; font: inherit; font-size: 14px; font-weight: 500; display: inline-flex; align-items: center; cursor: pointer; text-decoration: none; border: 1px solid var(--line); background: transparent; color: var(--fg); }
  .btn.primary { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
`;

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang="en">
      <body>
        <title>Something went wrong</title>
        <style>{STYLES}</style>
        <main className="box">
          <h1>Something went wrong</h1>
          <p>The app could not load. Try again, or go back to the start.</p>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => retry()}>
              Try again
            </button>
            {/* A full page load, because the app shell itself failed. */}
            <a className="btn" href="/">
              Go to home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
