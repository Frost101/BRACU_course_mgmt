'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Button } from './button';
import { Dialog } from './dialog';
import { Table, TBody, TD, TH, THead, TR } from './table';
import { Textarea } from './textarea';

export type PasteDialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  /** Turns the pasted text into rows. May throw an Error whose message is shown to the user. */
  parse: (text: string) => string[][];
  onConfirm: (rows: string[][]) => void;
  /** Custom preview. The default shows the first rows in a table. */
  renderPreview?: (rows: string[][]) => ReactNode;
  confirmLabel?: string;
  placeholder?: string;
};

const PREVIEW_ROWS = 6;

type Parsed = { rows: string[][]; error: string | null };

function tryParse(parse: PasteDialogProps['parse'], text: string): Parsed {
  if (text.trim() === '') return { rows: [], error: null };
  try {
    return { rows: parse(text), error: null };
  } catch (error) {
    return { rows: [], error: error instanceof Error ? error.message : 'Could not read the pasted text.' };
  }
}

function DefaultPreview({ rows }: { rows: string[][] }) {
  const shown = rows.slice(0, PREVIEW_ROWS);
  const columns = Math.max(...shown.map((row) => row.length), 0);
  return (
    <div className="rounded-lg border border-line">
      <Table>
        <THead>
          <TR>
            {Array.from({ length: columns }, (_, index) => (
              <TH key={index}>Column {index + 1}</TH>
            ))}
          </TR>
        </THead>
        <TBody>
          {shown.map((row, rowIndex) => (
            <TR key={rowIndex}>
              {Array.from({ length: columns }, (_, index) => (
                <TD key={index} className="py-2 whitespace-nowrap">
                  {row[index] || <span className="text-fg-faint">-</span>}
                </TD>
              ))}
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

function PasteForm({ title, description, parse, onConfirm, onClose, renderPreview, confirmLabel, placeholder }: Omit<PasteDialogProps, 'open'>) {
  const [text, setText] = useState('');
  const { rows, error } = useMemo(() => tryParse(parse, text), [parse, text]);
  const rowLabel = `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`;

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={description}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={rows.length === 0} onClick={() => onConfirm(rows)}>
            {confirmLabel ?? 'Continue'}
            {rows.length > 0 ? ` (${rowLabel})` : ''}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Textarea
          aria-label="Pasted data"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={placeholder ?? 'Paste rows copied from Excel or Sheets'}
          rows={6}
          spellCheck={false}
          className="font-mono text-[13px]"
          data-autofocus=""
        />
        <div aria-live="polite">
          {error ? <p className="text-[13px] font-medium text-danger">{error}</p> : null}
          {!error && rows.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-[13px] font-medium text-fg-muted">
                {rowLabel} found
                {rows.length > PREVIEW_ROWS && !renderPreview ? `, showing the first ${PREVIEW_ROWS}` : ''}
              </p>
              {renderPreview ? renderPreview(rows) : <DefaultPreview rows={rows} />}
            </div>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}

/** Paste a block from a spreadsheet, check the preview, then confirm. State resets each time it opens. */
export function PasteDialog({ open, ...rest }: PasteDialogProps) {
  return open ? <PasteForm {...rest} /> : null;
}
