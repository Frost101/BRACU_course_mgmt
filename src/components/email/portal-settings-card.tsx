'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useAction } from '@/components/ui/use-action';
import { fmtSigned } from '@/lib/format';
import { MAX_ANNOUNCEMENT_LENGTH } from '@/lib/validation/portal';
import { makeAdjustmentsVisible, savePortalSettings } from '@/server/actions/portal';
import { plural } from './batching';

export type PortalSettingsValue = {
  visible: boolean;
  showAttendance: boolean;
  showClassAverage: boolean;
  showRunningTotal: boolean;
  showGrade: boolean;
  showPredictor: boolean;
  showAdjustments: boolean;
  announcement: string;
};

export type HiddenAdjustment = { id: string; studentName: string; studentCode: string; points: number; reason: string };

type ToggleKey = Exclude<keyof PortalSettingsValue, 'announcement'>;

const TOGGLES: Array<{ key: ToggleKey; label: string; description: string }> = [
  { key: 'visible', label: 'Show this course in the portal', description: 'When off, students cannot open the course.' },
  { key: 'showAttendance', label: 'Show attendance', description: 'Each student sees their own attendance and remark.' },
  { key: 'showClassAverage', label: 'Show class average', description: 'Only for items with at least 5 marks entered.' },
  { key: 'showRunningTotal', label: 'Show running total', description: 'Marks earned so far out of marks possible so far.' },
  { key: 'showGrade', label: 'Show final grades', description: 'Students see their letter grade and total.' },
  { key: 'showPredictor', label: 'Show what-if predictor', description: 'Sliders and what each grade needs.' },
  { key: 'showAdjustments', label: 'Show bonus and penalties', description: 'Visible adjustments with their reasons.' },
];

export function PortalSettingsCard({
  courseId,
  initial,
  hidden,
  readOnly,
}: {
  courseId: string;
  initial: PortalSettingsValue;
  hidden: HiddenAdjustment[];
  readOnly: boolean;
}) {
  const [value, setValue] = useState<PortalSettingsValue>(initial);
  const save = useAction(savePortalSettings, { successMessage: 'Portal settings saved.' });
  const reveal = useAction(makeAdjustmentsVisible, {
    successMessage: (data) => `${plural(data.count, 'adjustment')} now visible to students.`,
  });

  const dirty = (Object.keys(initial) as Array<keyof PortalSettingsValue>).some((key) => initial[key] !== value[key]);

  return (
    <Card
      title="Student portal"
      description="What students see when they sign in."
      footer={
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void save.run({ courseId, ...value })} loading={save.pending} disabled={readOnly || !dirty}>
            Save settings
          </Button>
          {dirty ? <span className="text-[13px] text-fg-muted">You have unsaved changes.</span> : null}
          {readOnly ? <span className="text-[13px] text-fg-muted">This course is archived. Unarchive it to change settings.</span> : null}
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          {TOGGLES.map((toggle) => (
            <Switch
              key={toggle.key}
              checked={value[toggle.key]}
              onChange={(checked) => setValue((current) => ({ ...current, [toggle.key]: checked }))}
              label={toggle.label}
              description={toggle.description}
              disabled={readOnly}
            />
          ))}
        </div>

        {save.fieldErrors.showGrade ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {save.fieldErrors.showGrade}
          </p>
        ) : save.error ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {save.error}
          </p>
        ) : null}

        {hidden.length > 0 ? (
          <div className="rounded-xl border border-warning/40 bg-warning-soft p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-warning">
                {plural(hidden.length, 'adjustment')} hidden from students. Final grades cannot be shown until they are visible.
              </p>
              {!readOnly && hidden.length > 1 ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={reveal.pending}
                  onClick={() => void reveal.run({ courseId, adjustmentIds: hidden.map((a) => a.id) })}
                >
                  Make all visible
                </Button>
              ) : null}
            </div>
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface text-sm">
              {hidden.map((adjustment) => (
                <li key={adjustment.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="font-medium text-fg">{adjustment.studentName}</span>{' '}
                    <span className="font-mono text-[13px] text-fg-muted">{adjustment.studentCode}</span>
                    <span className="block text-[13px] whitespace-pre-wrap text-fg-muted">{adjustment.reason || 'No reason given.'}</span>
                  </span>
                  <span className="tnum font-medium text-fg">{fmtSigned(adjustment.points)}</span>
                  {!readOnly ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={reveal.pending}
                      onClick={() => void reveal.run({ courseId, adjustmentIds: [adjustment.id] })}
                    >
                      Make visible
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <Field
          label="Announcement"
          hint="Plain text. Shown at the top of the course page. Leave empty for none."
          error={save.fieldErrors.announcement}
        >
          <Textarea
            rows={4}
            maxLength={MAX_ANNOUNCEMENT_LENGTH}
            value={value.announcement}
            onChange={(event) => setValue((current) => ({ ...current, announcement: event.target.value }))}
            disabled={readOnly}
          />
        </Field>
      </div>
    </Card>
  );
}
