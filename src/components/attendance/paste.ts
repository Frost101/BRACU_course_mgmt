// Client-safe: turns pasted spreadsheet text into grid cell updates. No I/O.
import { parseDelimited } from '@/lib/csv';
import { statusByCode, type AttendanceConfig } from '@/lib/attendance';

export type PasteCell = { row: number; col: number; statusKey: string | null };
export type PastePlan =
  | { ok: true; cells: PasteCell[]; clipped: boolean }
  | { ok: false; error: string; unknown: string[] };

const MAX_LISTED = 6;

/**
 * Lays a pasted block over the grid starting at (startRow, startCol). A blank cell clears the cell.
 * Any code that is not a configured status stops the whole paste so nothing is half applied.
 * Cells beyond the last row or column are dropped and `clipped` says so.
 */
export function planGridPaste(input: {
  text: string;
  startRow: number;
  startCol: number;
  rowCount: number;
  colCount: number;
  config: Pick<AttendanceConfig, 'statuses'>;
}): PastePlan {
  if (input.text.trim() === '') return { ok: false, error: 'Nothing to paste.', unknown: [] };
  const block = parseDelimited(input.text, '\t').filter((row, index, all) => {
    // A trailing newline from a spreadsheet leaves one empty row at the end.
    return !(index === all.length - 1 && row.every((cell) => cell.trim() === '') && all.length > 1);
  });
  if (block.length === 0) return { ok: false, error: 'Nothing to paste.', unknown: [] };

  const unknown: string[] = [];
  const cells: PasteCell[] = [];
  let clipped = false;
  block.forEach((line, r) => {
    line.forEach((raw, c) => {
      const row = input.startRow + r;
      const col = input.startCol + c;
      if (row >= input.rowCount || col >= input.colCount) {
        clipped = true;
        return;
      }
      const text = raw.trim();
      if (text === '') {
        cells.push({ row, col, statusKey: null });
        return;
      }
      const status = statusByCode(input.config, text);
      if (status === null) {
        if (!unknown.includes(text)) unknown.push(text);
        return;
      }
      cells.push({ row, col, statusKey: status.key });
    });
  });

  if (unknown.length > 0) {
    const shown = unknown.slice(0, MAX_LISTED).join(', ');
    const more = unknown.length > MAX_LISTED ? ` and ${unknown.length - MAX_LISTED} more` : '';
    return { ok: false, error: `Nothing pasted. Unknown codes: ${shown}${more}.`, unknown };
  }
  return { ok: true, cells, clipped };
}
