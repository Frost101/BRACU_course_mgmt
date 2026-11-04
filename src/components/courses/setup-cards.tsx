'use client';

import { Check } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { SetupKind } from '@/lib/validation/courses';

export type CopySource = { id: string; label: string };

type Option = { kind: SetupKind; title: string; description: string; detail?: string };

export const SETUP_OPTIONS: readonly Option[] = [
  {
    kind: 'bracu-theory',
    title: 'BRAC University theory',
    description: 'The usual split for a theory course, with sample quizzes and questions to rename.',
    detail: 'Quiz 15 (best 3 of 4), Assignment 5, Project 15, Midterm 25, Final 40',
  },
  {
    kind: 'simple',
    title: 'Simple',
    description: 'Quizzes, a midterm and a final.',
    detail: 'Quiz 20, Midterm 30, Final 50',
  },
  {
    kind: 'blank',
    title: 'Blank',
    description: 'No components. Add your own on the assessments page.',
  },
  {
    kind: 'copy',
    title: 'Copy from a course',
    description: 'Reuse the components, items and settings of a course you already have. No students or marks.',
  },
];

export type SetupCardsProps = {
  value: SetupKind;
  onChange: (value: SetupKind) => void;
  sources: readonly CopySource[];
  sourceCourseId: string;
  onSourceChange: (id: string) => void;
  includeSessions: boolean;
  onIncludeSessionsChange: (value: boolean) => void;
  sourceError?: string | null;
};

export function SetupCards({
  value,
  onChange,
  sources,
  sourceCourseId,
  onSourceChange,
  includeSessions,
  onIncludeSessionsChange,
  sourceError,
}: SetupCardsProps) {
  return (
    <div role="radiogroup" aria-label="Course setup" className="grid gap-3 sm:grid-cols-2">
      {SETUP_OPTIONS.map((option) => {
        const selected = option.kind === value;
        const disabled = option.kind === 'copy' && sources.length === 0;
        return (
          <div
            key={option.kind}
            className={cn(
              'flex flex-col rounded-xl border bg-surface transition-[border-color,box-shadow,background-color] duration-150 ease-out',
              selected ? 'border-primary bg-primary-soft shadow-sm ring-1 ring-primary' : 'border-line shadow-xs hover:border-line-strong',
              disabled && 'opacity-60',
              option.kind === 'copy' && 'sm:col-span-2',
            )}
          >
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onChange(option.kind)}
              className="flex w-full cursor-pointer items-start gap-3 rounded-xl p-4 text-left disabled:cursor-not-allowed"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-150',
                  selected ? 'border-primary bg-primary text-on-primary' : 'border-line-strong bg-surface text-transparent',
                )}
              >
                <Check className="size-3.5" />
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-sm font-semibold text-fg">{option.title}</span>
                <span className="text-[13px] leading-5 text-fg-muted">{option.description}</span>
                {option.detail ? <span className="tnum mt-1 text-xs leading-5 font-medium text-fg-muted">{option.detail}</span> : null}
                {disabled ? <span className="mt-1 text-xs font-medium text-fg-muted">You have no courses to copy yet.</span> : null}
              </span>
            </button>
            {option.kind === 'copy' && selected ? (
              <div className="grid gap-4 border-t border-line px-4 pt-4 pb-4 sm:grid-cols-2 sm:items-start">
                <Field label="Course to copy" error={sourceError}>
                  <Select value={sourceCourseId} onChange={(event) => onSourceChange(event.target.value)}>
                    <option value="">Choose a course</option>
                    {sources.map((source) => (
                      <option key={source.id} value={source.id}>
                        {source.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Switch
                  className="sm:pt-7"
                  checked={includeSessions}
                  onChange={onIncludeSessionsChange}
                  label="Include class schedule"
                  description="Copies the class dates and topics, without attendance."
                />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
