import { Card } from '@/components/ui/card';
import { activityLabel, activitySummary } from './activity';

export type ActivityRow = { id: string; action: string; summary: string; when: string; actorName: string | null };

/** Latest changes in a course (manage only). Rows arrive already formatted. */
export function RecentActivity({ rows }: { rows: ActivityRow[] }) {
  return (
    <Card title="Recent activity" description="The latest changes in this course." padding="none">
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-fg-muted sm:px-5">Nothing has changed yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((row) => {
            const summary = activitySummary(row.summary, row.action);
            return (
              <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-sm font-medium text-fg">{activityLabel(row.action)}</p>
                  {summary !== '' ? <p className="truncate text-[13px] leading-5 text-fg-muted">{summary}</p> : null}
                </div>
                <p className="tnum text-[13px] text-fg-muted">
                  {row.when}
                  {row.actorName !== null ? ` · ${row.actorName}` : ''}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
