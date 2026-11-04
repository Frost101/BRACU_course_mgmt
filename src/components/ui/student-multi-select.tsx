'use client';

import { useMemo, useState } from 'react';
import { Button } from './button';
import { Checkbox } from './checkbox';
import { SearchInput } from './search-input';

export type StudentOption = { id: string; code: string; name: string };

export type StudentMultiSelectProps = {
  options: ReadonlyArray<StudentOption>;
  value: string[];
  onChange: (value: string[]) => void;
  className?: string;
};

function matches(option: StudentOption, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return needle === '' || option.name.toLowerCase().includes(needle) || option.code.toLowerCase().includes(needle);
}

export function StudentMultiSelect({ options, value, onChange, className }: StudentMultiSelectProps) {
  const [query, setQuery] = useState('');
  const selected = useMemo(() => new Set(value), [value]);
  const shown = useMemo(() => options.filter((option) => matches(option, query)), [options, query]);
  const allShownSelected = shown.length > 0 && shown.every((option) => selected.has(option.id));

  function toggle(id: string) {
    onChange(selected.has(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  function toggleShown() {
    const shownIds = new Set(shown.map((option) => option.id));
    onChange(allShownSelected ? value.filter((id) => !shownIds.has(id)) : [...new Set([...value, ...shownIds])]);
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Search name or ID" aria-label="Search students" className="min-w-0 flex-1" />
        <Button variant="secondary" size="sm" onClick={toggleShown} disabled={shown.length === 0}>
          {allShownSelected ? 'Clear shown' : 'Select shown'}
        </Button>
      </div>
      <p className="tnum mt-2 text-[13px] text-fg-muted" aria-live="polite">
        {value.length} selected of {options.length}
      </p>
      <ul className="mt-2 max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line">
        {shown.map((option) => (
          <li key={option.id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors duration-100 hover:bg-canvas-subtle">
              <input
                type="checkbox"
                className="cp-checkbox cursor-pointer"
                checked={selected.has(option.id)}
                onChange={() => toggle(option.id)}
              />
              <span className="min-w-0 flex-1 truncate text-sm text-fg">{option.name}</span>
              <span className="font-mono text-xs text-fg-muted">{option.code}</span>
            </label>
          </li>
        ))}
        {shown.length === 0 ? <li className="px-3 py-6 text-center text-sm text-fg-muted">No students match.</li> : null}
      </ul>
    </div>
  );
}
