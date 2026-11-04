'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useAction } from '@/components/ui/use-action';
import { SEASONS, type Season } from '@/lib/validation/courses';
import { updateCourseInfo } from '@/server/actions/course-settings';

export type CourseInfoValues = {
  code: string;
  title: string;
  section: string;
  season: Season;
  year: string;
  department: string;
  facultyName: string;
};

export function CourseInfoCard({ courseId, initial, disabled }: { courseId: string; initial: CourseInfoValues; disabled: boolean }) {
  const [values, setValues] = useState(initial);
  const { run, pending, fieldErrors } = useAction(updateCourseInfo, { successMessage: 'Course info saved.' });

  function set<K extends keyof CourseInfoValues>(field: K, value: CourseInfoValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run({ courseId, ...values });
  }

  return (
    <Card title="Course info" description="Shown in the course header, exports and print views.">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <fieldset disabled={disabled} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <Field label="Course code" error={fieldErrors.code} hint="For example CSE220.">
            <Input value={values.code} onChange={(event) => set('code', event.target.value)} autoComplete="off" />
          </Field>
          <Field label="Section" error={fieldErrors.section}>
            <Input value={values.section} onChange={(event) => set('section', event.target.value)} autoComplete="off" />
          </Field>
          <Field label="Title" error={fieldErrors.title} className="sm:col-span-2">
            <Input value={values.title} onChange={(event) => set('title', event.target.value)} autoComplete="off" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Semester" error={fieldErrors.season}>
              <Select value={values.season} onChange={(event) => set('season', event.target.value as Season)}>
                {SEASONS.map((season) => (
                  <option key={season} value={season}>
                    {season}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Year" error={fieldErrors.year}>
              <Input
                value={values.year}
                onChange={(event) => set('year', event.target.value)}
                inputMode="numeric"
                maxLength={4}
                autoComplete="off"
                className="tnum"
              />
            </Field>
          </div>
          <Field label="Department" error={fieldErrors.department}>
            <Input value={values.department} onChange={(event) => set('department', event.target.value)} autoComplete="off" />
          </Field>
          <Field label="Faculty name" error={fieldErrors.facultyName} className="sm:col-span-2">
            <Input value={values.facultyName} onChange={(event) => set('facultyName', event.target.value)} autoComplete="off" />
          </Field>
        </fieldset>
        {disabled ? null : (
          <div>
            <Button type="submit" loading={pending}>
              Save course info
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}
