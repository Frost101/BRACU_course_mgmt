import type { SheetCourse } from './sheet';

/** The course block at the top of every printed grade page. */
export function PrintHeader({ institution, title, course }: { institution: string; title: string; course: SheetCourse }) {
  const rows: Array<[string, string]> = [
    ['Semester', course.semester],
    ['Department', course.department],
    ['Course no', course.code],
    ['Course title', course.title],
    ['Section', course.section],
    ['Faculty', course.facultyName],
  ];
  return (
    <header className="mb-4 border-b border-line-strong pb-3">
      <p className="text-xs font-semibold tracking-wide text-fg-muted uppercase">{institution}</p>
      <h1 className="text-xl leading-7 font-semibold text-fg">{title}</h1>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="font-medium text-fg">{value.trim() === '' ? '-' : value}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}
