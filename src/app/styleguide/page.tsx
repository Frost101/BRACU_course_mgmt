import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AutosaveDemo } from './autosave-demo';
import { DataDemo } from './data-demo';
import { FormsDemo } from './forms-demo';
import { FoundationsDemo } from './foundations-demo';
import { OverlaysDemo } from './overlays-demo';
import { ShellDemo } from './shell-demo';

export const metadata: Metadata = { title: 'Styleguide', robots: { index: false } };

const SECTIONS = [
  ['brand', 'Brand'],
  ['buttons', 'Buttons'],
  ['badges', 'Badges'],
  ['cards', 'Cards'],
  ['hero', 'Hero'],
  ['charts', 'Charts'],
  ['forms', 'Forms'],
  ['data', 'Tables'],
  ['overlays', 'Overlays'],
  ['autosave', 'Autosave'],
  ['shell', 'Shell'],
] as const;

// Development reference only. The route does not exist in production.
export default function StyleguidePage() {
  if (process.env.NODE_ENV === 'production') notFound();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-14 px-4 py-10 sm:px-6 lg:py-14">
      <header>
        <p className="text-xs font-semibold tracking-wide text-primary-ink uppercase">Course Portal</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Styleguide</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-fg-muted">
          Every component and state in the UI kit. Use the theme button to check light and dark.
        </p>
        <nav aria-label="Sections" className="mt-5 flex flex-wrap gap-1.5">
          {SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-full border border-line px-3 py-1 text-[13px] font-medium text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
            >
              {label}
            </a>
          ))}
        </nav>
      </header>
      <FoundationsDemo />
      <FormsDemo />
      <DataDemo />
      <OverlaysDemo />
      <AutosaveDemo />
      <ShellDemo />
    </div>
  );
}
