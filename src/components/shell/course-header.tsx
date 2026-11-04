import { Badge } from '@/components/ui/badge';

export type CourseHeaderProps = {
  code: string;
  title: string;
  section: string;
  semester: string;
  department: string;
  archived: boolean;
};

/** Course identity above the tabs. Not a heading: every page below has its own PageHeader h1. */
export function CourseHeader({ code, title, section, semester, department, archived }: CourseHeaderProps) {
  const meta = [`Section ${section}`, semester, department].filter((part) => part.trim() !== '').join(' · ');
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="rounded-md bg-primary-soft px-2 py-0.5 font-mono text-sm font-semibold tracking-tight text-primary-ink">{code}</span>
        <span className="min-w-0 truncate text-xl leading-7 font-semibold tracking-tight text-fg">{title}</span>
        {archived ? <Badge tone="warning">Archived</Badge> : null}
      </div>
      <p className="mt-1 text-sm text-fg-muted">{meta}</p>
    </div>
  );
}
