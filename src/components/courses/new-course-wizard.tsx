'use client';

import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useAction } from '@/components/ui/use-action';
import { routes } from '@/lib/routes';
import { normalizeCourseCode } from '@/lib/students';
import { courseInfoSchema, SEASONS, type Season, type SetupKind } from '@/lib/validation/courses';
import { createCourse } from '@/server/actions/courses';
import { SETUP_OPTIONS, SetupCards, type CopySource } from './setup-cards';
import { StepIndicator, type Step } from './step-indicator';

const STEPS: readonly Step[] = [
  { key: 'info', label: 'Info' },
  { key: 'setup', label: 'Setup' },
  { key: 'review', label: 'Review' },
];

const INFO_FIELDS = ['code', 'title', 'section', 'season', 'year', 'department', 'facultyName'] as const;

type Info = { code: string; title: string; section: string; season: Season; year: string; department: string; facultyName: string };

export type NewCourseWizardProps = {
  defaults: { season: Season; year: string; department: string; facultyName: string };
  sources: CopySource[];
};

function firstErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '');
    if (key !== '' && out[key] === undefined) out[key] = issue.message;
  }
  return out;
}

function Row({ term, children }: { term: string; children: string }) {
  return (
    <div className="grid gap-0.5 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm text-fg-muted">{term}</dt>
      <dd className="text-sm font-medium break-words text-fg">{children}</dd>
    </div>
  );
}

export function NewCourseWizard({ defaults, sources }: NewCourseWizardProps) {
  const [step, setStep] = useState(0);
  const [info, setInfo] = useState<Info>({
    code: '',
    title: '',
    section: '',
    season: defaults.season,
    year: defaults.year,
    department: defaults.department,
    facultyName: defaults.facultyName,
  });
  const [setup, setSetup] = useState<SetupKind>('bracu-theory');
  const [sourceCourseId, setSourceCourseId] = useState('');
  const [includeSessions, setIncludeSessions] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    // Move focus to the step heading after the first render, so keyboard and screen reader users follow along.
    if (mounted.current) headingRef.current?.focus();
    mounted.current = true;
  }, [step]);

  const { run, pending } = useAction(createCourse, {
    onError: (_message, fieldErrors) => {
      setErrors(fieldErrors);
      if (INFO_FIELDS.some((field) => fieldErrors[field] !== undefined)) setStep(0);
      else if (fieldErrors.sourceCourseId !== undefined) setStep(1);
    },
  });

  function set<K extends keyof Info>(key: K, value: Info[K]) {
    setInfo((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (current[key] === undefined) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function goNext(event: FormEvent) {
    event.preventDefault();
    if (step === 0) {
      const parsed = courseInfoSchema.safeParse(info);
      if (!parsed.success) {
        setErrors(firstErrors(parsed.error));
        return;
      }
      setErrors({});
      setStep(1);
      return;
    }
    if (step === 1) {
      if (setup === 'copy' && sourceCourseId === '') {
        setErrors({ sourceCourseId: 'Choose a course to copy.' });
        return;
      }
      setErrors({});
      setStep(2);
    }
  }

  async function create() {
    await run({
      ...info,
      setup,
      sourceCourseId: setup === 'copy' ? sourceCourseId : '',
      includeSessions: setup === 'copy' && includeSessions,
    });
  }

  const setupTitle = SETUP_OPTIONS.find((option) => option.kind === setup)?.title ?? '';
  const source = sources.find((candidate) => candidate.id === sourceCourseId);
  const setupSummary =
    setup === 'copy'
      ? `Copy of ${source?.label ?? 'a course'}${includeSessions ? ', with class schedule' : ', without class schedule'}`
      : setupTitle;

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <StepIndicator steps={STEPS} current={step} />

      <Card padding="none">
        <div className="px-4 pt-4 sm:px-6 sm:pt-6">
          <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold tracking-tight text-fg outline-none">
            {step === 0 ? 'Course info' : step === 1 ? 'How should it start?' : 'Review and create'}
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            {step === 0
              ? 'You can change all of this later in the course settings.'
              : step === 1
                ? 'Pick a starting structure. Students and marks are never copied.'
                : 'Check the details. You add students next.'}
          </p>
        </div>

        {step === 0 ? (
          <form onSubmit={goNext} noValidate className="flex flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Course code" error={errors.code}>
                <Input
                  value={info.code}
                  onChange={(event) => set('code', event.target.value)}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={30}
                  placeholder="CSE220"
                  className="font-mono uppercase placeholder:normal-case"
                />
              </Field>
              <Field label="Section" error={errors.section}>
                <Input value={info.section} onChange={(event) => set('section', event.target.value)} autoComplete="off" maxLength={30} />
              </Field>
            </div>
            <Field label="Course title" error={errors.title}>
              <Input value={info.title} onChange={(event) => set('title', event.target.value)} autoComplete="off" maxLength={200} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Semester" error={errors.season}>
                <Select value={info.season} onChange={(event) => set('season', parseSeason(event.target.value, info.season))}>
                  {SEASONS.map((season) => (
                    <option key={season} value={season}>
                      {season}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Year" error={errors.year}>
                <Input
                  value={info.year}
                  onChange={(event) => set('year', event.target.value.replace(/\D/g, '').slice(0, 4))}
                  inputMode="numeric"
                  autoComplete="off"
                  className="tnum"
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Department" error={errors.department}>
                <Input value={info.department} onChange={(event) => set('department', event.target.value)} autoComplete="off" maxLength={100} />
              </Field>
              <Field label="Faculty name" error={errors.facultyName}>
                <Input value={info.facultyName} onChange={(event) => set('facultyName', event.target.value)} autoComplete="off" maxLength={200} />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-line pt-5">
              <span aria-hidden="true" />
              <Button type="submit">
                Next
                <ArrowRight aria-hidden="true" />
              </Button>
            </div>
          </form>
        ) : null}

        {step === 1 ? (
          <form onSubmit={goNext} noValidate className="flex flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6">
            <SetupCards
              value={setup}
              onChange={(next) => {
                setSetup(next);
                setErrors({});
              }}
              sources={sources}
              sourceCourseId={sourceCourseId}
              onSourceChange={(id) => {
                setSourceCourseId(id);
                setErrors({});
              }}
              includeSessions={includeSessions}
              onIncludeSessionsChange={setIncludeSessions}
              sourceError={errors.sourceCourseId}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <Button variant="ghost" onClick={() => setStep(0)}>
                <ArrowLeft aria-hidden="true" />
                Back
              </Button>
              <Button type="submit">
                Next
                <ArrowRight aria-hidden="true" />
              </Button>
            </div>
          </form>
        ) : null}

        {step === 2 ? (
          <div className="flex flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6">
            <dl className="divide-y divide-line rounded-lg border border-line px-4">
              <Row term="Course">{`${normalizeCourseCode(info.code)} section ${info.section.trim()}`}</Row>
              <Row term="Title">{info.title.trim()}</Row>
              <Row term="Semester">{`${info.season} ${info.year}`}</Row>
              <Row term="Department">{info.department.trim()}</Row>
              <Row term="Faculty">{info.facultyName.trim()}</Row>
              <Row term="Setup">{setupSummary}</Row>
            </dl>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <Button variant="ghost" onClick={() => setStep(1)} disabled={pending}>
                <ArrowLeft aria-hidden="true" />
                Back
              </Button>
              <Button onClick={create} loading={pending}>
                Create course
              </Button>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function parseSeason(value: string, fallback: Season): Season {
  return SEASONS.find((season) => season === value) ?? fallback;
}
