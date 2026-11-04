import { describe, expect, it } from 'vitest';
import { DEFAULT_COURSE_SETTINGS } from '@/lib/settings/course-settings';
import { planGridPaste } from './paste';

const config = DEFAULT_COURSE_SETTINGS.attendance;
const base = { startRow: 1, startCol: 2, rowCount: 5, colCount: 6, config };

describe('planGridPaste', () => {
  it('maps codes onto cells from the focused one', () => {
    const plan = planGridPaste({ ...base, text: '1\t0\nL\tS' });
    expect(plan).toEqual({
      ok: true,
      clipped: false,
      cells: [
        { row: 1, col: 2, statusKey: 'P' },
        { row: 1, col: 3, statusKey: 'A' },
        { row: 2, col: 2, statusKey: 'L' },
        { row: 2, col: 3, statusKey: 'S' },
      ],
    });
  });

  it('treats blank cells as clears and ignores a trailing newline', () => {
    const plan = planGridPaste({ ...base, text: '1\t\n' });
    expect(plan).toEqual({
      ok: true,
      clipped: false,
      cells: [
        { row: 1, col: 2, statusKey: 'P' },
        { row: 1, col: 3, statusKey: null },
      ],
    });
  });

  it('aborts the whole paste on unknown codes and lists them once', () => {
    const plan = planGridPaste({ ...base, text: '1\tX\nQ\tX' });
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.unknown).toEqual(['X', 'Q']);
      expect(plan.error).toBe('Nothing pasted. Unknown codes: X, Q.');
    }
  });

  it('drops cells beyond the grid', () => {
    const plan = planGridPaste({ ...base, startRow: 4, startCol: 5, text: '1\t1\n1\t1' });
    expect(plan).toEqual({ ok: true, clipped: true, cells: [{ row: 4, col: 5, statusKey: 'P' }] });
  });

  it('matches codes ignoring case', () => {
    const plan = planGridPaste({ ...base, text: 'l' });
    expect(plan.ok && plan.cells[0]?.statusKey).toBe('L');
  });
});
