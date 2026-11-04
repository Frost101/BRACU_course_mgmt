import { BookOpen, Download, Inbox, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { BandBadge } from '@/components/ui/band-badge';
import { BarChart } from '@/components/ui/bar-chart';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { GradeBadge } from '@/components/ui/grade-badge';
import { HeroCard } from '@/components/ui/hero-card';
import { IconButton } from '@/components/ui/icon-button';
import { PageHeader } from '@/components/ui/page-header';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ProgressRing } from '@/components/ui/progress-ring';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Stat } from '@/components/ui/stat';
import { StatusChip } from '@/components/ui/status-chip';
import { Tooltip } from '@/components/ui/tooltip';
import { ThemeToggle } from '@/components/shell/theme-toggle';
import { BrandMark } from '@/components/shell/brand-mark';
import { Row, StyleSection } from './section';

const SWATCHES: Array<{ name: string; className: string }> = [
  { name: 'canvas', className: 'bg-canvas' },
  { name: 'canvas-subtle', className: 'bg-canvas-subtle' },
  { name: 'surface-2', className: 'bg-surface-2' },
  { name: 'line-strong', className: 'bg-line-strong' },
  { name: 'fg', className: 'bg-fg' },
  { name: 'fg-muted', className: 'bg-fg-muted' },
  { name: 'primary', className: 'bg-primary' },
  { name: 'primary-soft', className: 'bg-primary-soft' },
  { name: 'accent', className: 'bg-accent' },
  { name: 'accent-strong', className: 'bg-accent-strong' },
  { name: 'accent-soft', className: 'bg-accent-soft' },
  { name: 'warning', className: 'bg-warning' },
  { name: 'danger', className: 'bg-danger' },
  { name: 'danger-soft', className: 'bg-danger-soft' },
];

const ATTENDANCE_COLORS = [
  { code: 'P', label: 'Present', color: '#2E8B57' },
  { code: 'A', label: 'Absent', color: '#1F2937' },
  { code: 'L', label: 'Late', color: '#D99A1E' },
  { code: 'S', label: 'Considered', color: '#2563C0' },
];

const GRADE_COUNTS = [
  { label: 'A+', value: 2, tone: 'accent' as const },
  { label: 'A', value: 5, tone: 'accent' as const },
  { label: 'A-', value: 7, tone: 'accent' as const },
  { label: 'B+', value: 9, tone: 'primary' as const },
  { label: 'B', value: 8, tone: 'primary' as const },
  { label: 'B-', value: 6, tone: 'primary' as const },
  { label: 'C+', value: 4, tone: 'warning' as const },
  { label: 'C', value: 3, tone: 'warning' as const },
  { label: 'C-', value: 1, tone: 'warning' as const },
  { label: 'D+', value: 1, tone: 'warning' as const },
  { label: 'D', value: 0, tone: 'warning' as const },
  { label: 'D-', value: 0, tone: 'warning' as const },
  { label: 'F', value: 2, tone: 'danger' as const },
];

export function FoundationsDemo() {
  return (
    <>
      <StyleSection id="brand" title="Brand and tokens" description="Semantic utilities only. Dark mode swaps the tokens, not the classes.">
        <Row>
          <BrandMark subtitle="BRAC University" />
          <BrandMark size={40} withText={false} />
          <ThemeToggle />
        </Row>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {SWATCHES.map((swatch) => (
            <div key={swatch.name} className="overflow-hidden rounded-lg border border-line">
              <div className={`h-12 ${swatch.className}`} />
              <p className="px-2 py-1.5 font-mono text-[11px] text-fg-muted">{swatch.name}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-3xl font-semibold tracking-tight">Heading 30 semibold, tight tracking</p>
          <p className="text-xl font-semibold tracking-tight">Heading 20 semibold</p>
          <p className="text-[15px]">Body 15 regular. Attendance for CSE220 section 17 closes on Thursday.</p>
          <p className="text-sm text-fg-muted">Muted 14. Numbers line up: 1,111.00 and 8,888.88</p>
          <p className="tnum font-mono text-sm">21301293 Mono for IDs and codes</p>
        </div>
      </StyleSection>

      <StyleSection id="buttons" title="Buttons" description="Primary, secondary, ghost, danger, accent. Loading, disabled and icon buttons.">
        <Row label="Medium">
          <Button variant="primary">Save changes</Button>
          <Button variant="secondary">Cancel</Button>
          <Button variant="ghost">Skip</Button>
          <Button variant="danger">
            <Trash2 aria-hidden="true" />
            Delete course
          </Button>
          <Button variant="accent">Publish</Button>
        </Row>
        <Row label="Small">
          <Button size="sm">Save</Button>
          <Button size="sm" variant="secondary">
            Cancel
          </Button>
          <Button size="sm" variant="ghost">
            Skip
          </Button>
          <Button size="sm" variant="danger">
            Remove
          </Button>
          <Button size="sm" variant="accent">
            Publish
          </Button>
        </Row>
        <Row label="Loading and disabled">
          <Button loading>Saving</Button>
          <Button variant="secondary" loading>
            Importing
          </Button>
          <Button variant="danger" loading>
            Deleting
          </Button>
          <Button variant="accent" loading>
            Publishing
          </Button>
          <Button disabled>Disabled</Button>
          <Button variant="secondary" disabled>
            Disabled
          </Button>
        </Row>
        <Row label="Links and icon buttons">
          <ButtonLink href="/styleguide" variant="primary">
            <Plus aria-hidden="true" />
            New course
          </ButtonLink>
          <ButtonLink href="/styleguide">
            <Download aria-hidden="true" />
            Download CSV
          </ButtonLink>
          <IconButton label="Download" icon={<Download aria-hidden="true" />} variant="secondary" />
          <IconButton label="Remove" icon={<Trash2 aria-hidden="true" />} size="sm" />
          <Tooltip content="Tooltip on hover or focus">
            <Button variant="secondary" size="sm">
              Hover me
            </Button>
          </Tooltip>
          <Spinner label="Loading" size={20} className="text-primary" />
        </Row>
      </StyleSection>

      <StyleSection id="badges" title="Badges and chips">
        <Row label="Badge">
          <Badge>Neutral</Badge>
          <Badge tone="primary">Primary</Badge>
          <Badge tone="accent" dot>
            Published
          </Badge>
          <Badge tone="warning" dot>
            Draft
          </Badge>
          <Badge tone="danger" dot>
            Withdrawn
          </Badge>
        </Row>
        <Row label="Attendance remark">
          <BandBadge tone="good" label="Very Good" />
          <BandBadge tone="ok" label="Good" />
          <BandBadge tone="warn" label="Marginal" />
          <BandBadge tone="bad" label="Barred" />
        </Row>
        <Row label="Status chip, default attendance colors (text color is computed)">
          {ATTENDANCE_COLORS.map((status) => (
            <StatusChip key={status.code} code={status.code} color={status.color} />
          ))}
          {ATTENDANCE_COLORS.map((status) => (
            <StatusChip key={`l-${status.code}`} code={status.code} label={status.label} color={status.color} size="lg" />
          ))}
        </Row>
        <Row label="Status chip, soft variant and light colors">
          {ATTENDANCE_COLORS.map((status) => (
            <StatusChip key={status.code} code={status.code} label={status.label} color={status.color} variant="soft" size="sm" />
          ))}
          <StatusChip code="X" color="#FFE08A" label="Light yellow" />
          <StatusChip code="Z" color="#7C3AED" label="Violet" />
          <StatusChip code="?" color="not-a-color" label="Invalid color" />
        </Row>
        <Row label="Grade badge">
          {['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D', 'F', 'I', 'P', 'W'].map((letter) => (
            <GradeBadge key={letter} letter={letter} />
          ))}
        </Row>
      </StyleSection>

      <StyleSection id="cards" title="Cards, stats, empty state">
        <PageHeader
          eyebrow="CSE220 section 17"
          title="Course overview"
          description="The only h1 on a page. Description is optional and wraps with the actions on narrow screens."
          actions={
            <>
              <Button variant="secondary">Export</Button>
              <Button>Take attendance</Button>
            </>
          }
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Active students" value={47} hint="3 withdrawn" />
          <Stat label="Classes held" value="18 / 23" tone="primary" hint="5 planned" />
          <Stat label="Average attendance" value="86.5%" tone="accent" hint="Above the 70% line" />
          <Stat label="Below threshold" value={4} tone="danger" hint="Review the grid" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Card with header" description="Description text sits under the title." actions={<Button size="sm" variant="secondary">Edit</Button>}>
            <p className="text-sm text-fg-muted">
              Cards use a 12 px radius, a hairline border and a very soft shadow. Body copy is muted when it explains something.
            </p>
          </Card>
          <Card title="Card with footer" footer={<p className="text-[13px] text-fg-muted">Last saved a minute ago</p>}>
            <ProgressBar value={72} label="Setup progress" tone="accent" />
            <p className="mt-2 text-[13px] text-fg-muted">3 of 4 setup steps done</p>
          </Card>
        </div>
        <EmptyState
          icon={<Inbox />}
          title="No students yet"
          description="Paste your roster from Excel or upload a CSV file to add the first students."
          action={
            <>
              <Button>Import roster</Button>
              <Button variant="secondary">Add one student</Button>
            </>
          }
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      </StyleSection>

      <StyleSection id="hero" title="Hero card" description="The one brand gradient, for portal and dashboard headers.">
        <HeroCard
          eyebrow="Fall 2026 - Section 17"
          title="CSE220 Data Structures"
          subtitle="Faculty: Dr. Nadia Karim. You have 86% attendance and 41.2 marks out of 55 so far."
          actions={<ButtonLink href="/styleguide" variant="secondary">View grades</ButtonLink>}
        >
          <div className="grid grid-cols-3 gap-3">
            {[
              ['Marks so far', '41.2 / 55'],
              ['Attendance', '86%'],
              ['Classes left', '5'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-white/12 px-3 py-3 ring-1 ring-white/20 ring-inset">
                <p className="text-xs text-blue-100">{label}</p>
                <p className="tnum mt-0.5 text-base font-semibold whitespace-nowrap sm:text-xl">{value}</p>
              </div>
            ))}
          </div>
        </HeroCard>
      </StyleSection>

      <StyleSection id="charts" title="Progress and charts">
        <Row label="Progress ring">
          <ProgressRing value={86} label="Attendance" tone="accent" />
          <ProgressRing value={64} label="Marks" size={96} stroke={9} tone="primary" />
          <ProgressRing value={42} label="Warning" tone="warning" />
          <ProgressRing value={18} label="Low" tone="danger">
            <BookOpen aria-hidden="true" className="size-5 text-fg-muted" />
          </ProgressRing>
          <ProgressRing value={0} label="Empty" tone="neutral" />
        </Row>
        <Row label="Progress bar">
          <div className="grid w-full max-w-md gap-3">
            <ProgressBar value={86} label="Attendance" tone="accent" />
            <ProgressBar value={55} label="Marks" />
            <ProgressBar value={30} label="Warning" tone="warning" />
            <ProgressBar value={10} label="Danger" tone="danger" />
          </div>
        </Row>
        <Card title="Grade distribution" description="Students per letter grade" headingAs="h3">
          <BarChart data={GRADE_COUNTS} label="Students per letter grade" />
        </Card>
      </StyleSection>
    </>
  );
}
