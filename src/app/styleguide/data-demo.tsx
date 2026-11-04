'use client';

import { Eye, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { BandBadge, type BandTone } from '@/components/ui/band-badge';
import { Card } from '@/components/ui/card';
import { GradeBadge } from '@/components/ui/grade-badge';
import { LinkTabs } from '@/components/ui/link-tabs';
import { Menu } from '@/components/ui/menu';
import { SortHeader } from '@/components/ui/sort-header';
import { StatusChip } from '@/components/ui/status-chip';
import { Table, TBody, TD, THead, TR, TH } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { useTableSort } from '@/components/ui/use-table-sort';
import { StyleSection } from './section';

type Student = {
  code: string;
  name: string;
  attendance: number;
  remark: { label: string; tone: BandTone };
  total: number | null;
  grade: string;
  today: { code: string; color: string };
};

const STUDENTS: Student[] = [
  { code: '21301293', name: 'Maya Rahman', attendance: 95.5, remark: { label: 'Very Good', tone: 'good' }, total: 91.25, grade: 'A', today: { code: 'P', color: '#2E8B57' } },
  { code: '21301310', name: 'Arif Hossain', attendance: 82, remark: { label: 'Good', tone: 'ok' }, total: 78.4, grade: 'B+', today: { code: 'L', color: '#D99A1E' } },
  { code: '22201455', name: 'Nusrat Jahan', attendance: 71.5, remark: { label: 'Marginal', tone: 'warn' }, total: 64, grade: 'C+', today: { code: 'P', color: '#2E8B57' } },
  { code: '22301018', name: 'Tanvir Ahmed', attendance: 56, remark: { label: 'Barred', tone: 'bad' }, total: 41.9, grade: 'F', today: { code: 'A', color: '#1F2937' } },
  { code: '1000054135', name: 'Lamia Chowdhury', attendance: 88, remark: { label: 'Good', tone: 'ok' }, total: null, grade: 'I', today: { code: 'S', color: '#2563C0' } },
];

const ACCESSORS = {
  code: (s: Student) => s.code,
  name: (s: Student) => s.name,
  attendance: (s: Student) => s.attendance,
  total: (s: Student) => s.total,
} as const;

type TabValue = 'marks' | 'attendance' | 'notes';

export function DataDemo() {
  const toast = useToast();
  const [tab, setTab] = useState<TabValue>('marks');
  const { rows, sort, onSort } = useTableSort(STUDENTS, ACCESSORS, { key: 'name', direction: 'asc' });

  return (
    <StyleSection id="data" title="Tables, tabs, menus" description="Sorting keeps blank totals last in both directions. The table scrolls inside its card on a phone.">
      <Card title="Students" description="Click a header to sort" padding="none" headingAs="h3">
        <Table>
          <THead>
            <TR>
              <SortHeader label="ID" sortKey="code" sort={sort} onSort={onSort} />
              <SortHeader label="Name" sortKey="name" sort={sort} onSort={onSort} />
              <SortHeader label="Attendance" sortKey="attendance" sort={sort} onSort={onSort} align="right" />
              <TH>Remark</TH>
              <TH>Today</TH>
              <SortHeader label="Total" sortKey="total" sort={sort} onSort={onSort} align="right" />
              <TH>Grade</TH>
              <TH className="w-12">
                <span className="sr-only">Actions</span>
              </TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((student) => (
              <TR key={student.code}>
                <TD className="font-mono text-[13px] text-fg-muted">{student.code}</TD>
                <TD className="font-medium whitespace-nowrap">{student.name}</TD>
                <TD className="tnum text-right">{student.attendance}%</TD>
                <TD>
                  <BandBadge tone={student.remark.tone} label={student.remark.label} />
                </TD>
                <TD>
                  <StatusChip code={student.today.code} color={student.today.color} size="sm" />
                </TD>
                <TD className="tnum text-right">{student.total === null ? <span className="text-fg-faint">-</span> : student.total}</TD>
                <TD>
                  <GradeBadge letter={student.grade} />
                </TD>
                <TD className="text-right">
                  <Menu
                    label={`Actions for ${student.name}`}
                    items={[
                      { label: 'View student', icon: <Eye aria-hidden="true" />, href: '/styleguide' },
                      { label: 'Edit details', icon: <Pencil aria-hidden="true" />, onSelect: () => toast.info(`Edit ${student.name}`) },
                      { label: 'Remove from course', icon: <Trash2 aria-hidden="true" />, tone: 'danger', onSelect: () => toast.error(`Cannot remove ${student.name}: marks exist.`) },
                    ]}
                  />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="In-page tabs" headingAs="h3">
          <Tabs<TabValue>
            aria-label="Student sections"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'marks', label: 'Marks', count: 12 },
              { value: 'attendance', label: 'Attendance' },
              { value: 'notes', label: 'Notes' },
            ]}
          />
          <p className="mt-4 text-sm text-fg-muted">Showing {tab}. The caller renders the panel.</p>
        </Card>
        <Card title="Link tabs" description="Route tabs scroll sideways on narrow screens." headingAs="h3">
          <LinkTabs
            aria-label="Course sections"
            items={[
              { label: 'Overview', href: '/styleguide', exact: true },
              { label: 'Students', href: '/dashboard' },
              { label: 'Attendance', href: '/courses/x/attendance' },
              { label: 'Assessments', href: '/courses/x/assessments' },
              { label: 'Marks', href: '/courses/x/marks' },
              { label: 'Grades', href: '/courses/x/grades' },
              { label: 'Settings', href: '/courses/x/settings' },
            ]}
          />
        </Card>
      </div>
    </StyleSection>
  );
}
