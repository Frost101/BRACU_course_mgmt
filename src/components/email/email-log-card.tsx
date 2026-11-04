import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';

export type EmailLogEntry = {
  id: string;
  /** Already formatted for display. */
  time: string;
  to: string;
  kind: string;
  subject: string;
  status: 'sent' | 'failed';
  error: string | null;
};

const KIND_LABELS: Record<string, string> = {
  credentials: 'Login',
  marks: 'Marks',
  report: 'Report',
  attendance: 'Attendance',
  reset: 'Reset',
  test: 'Test',
  staff: 'Staff',
  backup: 'Backup',
  notice: 'Notice',
};

export function EmailLogCard({ entries }: { entries: EmailLogEntry[] }) {
  return (
    <Card
      title="Email log"
      description={entries.length === 0 ? undefined : `Latest ${entries.length} emails for this course.`}
      padding="none"
    >
      {entries.length === 0 ? (
        <p className="px-4 pt-3 pb-5 text-sm text-fg-muted sm:px-5">No emails sent for this course yet.</p>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Time</TH>
              <TH>To</TH>
              <TH className="hidden sm:table-cell">Kind</TH>
              <TH className="hidden md:table-cell">Subject</TH>
              <TH>Status</TH>
            </TR>
          </THead>
          <TBody>
            {entries.map((entry) => (
              <TR key={entry.id}>
                <TD className="tnum text-[13px] whitespace-nowrap text-fg-muted">{entry.time}</TD>
                <TD className="max-w-56 break-all">{entry.to}</TD>
                <TD className="hidden sm:table-cell">{KIND_LABELS[entry.kind] ?? entry.kind}</TD>
                <TD className="hidden max-w-72 truncate md:table-cell" title={entry.subject}>
                  {entry.subject}
                </TD>
                <TD>
                  {entry.status === 'sent' ? (
                    <Badge tone="accent" dot>
                      Sent
                    </Badge>
                  ) : (
                    <div className="flex flex-col items-start gap-1">
                      <Badge tone="danger" dot>
                        Failed
                      </Badge>
                      {entry.error ? <span className="max-w-56 text-[13px] text-fg-muted">{entry.error}</span> : null}
                    </div>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  );
}
