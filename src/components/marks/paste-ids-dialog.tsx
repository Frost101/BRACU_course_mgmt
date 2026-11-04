'use client';

import { useCallback } from 'react';
import { PasteDialog } from '@/components/ui/paste-dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { fmt } from '@/lib/format';
import { analyzeIdMarks, parseIdMarksText, type IdMarkMatch, type IdStudent } from './grid-logic';

type Props = {
  itemName: string;
  maxMarks: number;
  students: IdStudent[];
  onApply: (matches: IdMarkMatch[]) => void;
  onClose: () => void;
};

const SHOWN = 8;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function PasteIdsDialog({ itemName, maxMarks, students, onApply, onClose }: Props) {
  const toast = useToast();

  const renderPreview = useCallback(
    (rows: string[][]) => {
      const analysis = analyzeIdMarks(rows, students, maxMarks);
      const hidden = Math.max(analysis.matched.length - SHOWN, 0);
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium text-fg">
            {analysis.matched.length === 0
              ? 'No marks to apply.'
              : `${plural(analysis.matched.length, 'mark', 'marks')} will be applied.`}
          </p>
          {analysis.matched.length > 0 ? (
            <div className="rounded-lg border border-line">
              <Table>
                <THead>
                  <TR>
                    <TH>ID</TH>
                    <TH>Name</TH>
                    <TH className="text-right">Mark</TH>
                  </TR>
                </THead>
                <TBody>
                  {analysis.matched.slice(0, SHOWN).map((match) => (
                    <TR key={match.enrollmentId}>
                      <TD className="py-2 font-mono text-[13px]">{match.code}</TD>
                      <TD className="py-2">{match.name}</TD>
                      <TD className="tnum py-2 text-right">{fmt(match.value)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              {hidden > 0 ? (
                <p className="border-t border-line px-4 py-2 text-[13px] text-fg-muted">and {hidden} more</p>
              ) : null}
            </div>
          ) : null}
          {analysis.unknown.length > 0 ? (
            <p className="rounded-lg bg-warning-soft px-3 py-2 text-[13px] leading-5 text-warning">
              Skipped, not an active student of this course:{' '}
              <span className="font-mono">{analysis.unknown.slice(0, 12).join(', ')}</span>
              {analysis.unknown.length > 12 ? ` and ${analysis.unknown.length - 12} more` : ''}.
            </p>
          ) : null}
          {analysis.invalid.length > 0 ? (
            <div className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] leading-5 text-danger">
              <p className="font-medium">Skipped, invalid marks:</p>
              <ul className="mt-1 list-disc pl-5">
                {analysis.invalid.slice(0, 8).map((entry) => (
                  <li key={`${entry.code}-${entry.text}`}>
                    <span className="font-mono">{entry.code}</span> has &quot;{entry.text}&quot;. {entry.error}
                  </li>
                ))}
              </ul>
              {analysis.invalid.length > 8 ? <p className="mt-1">and {analysis.invalid.length - 8} more</p> : null}
            </div>
          ) : null}
          {analysis.blank > 0 ? (
            <p className="text-[13px] text-fg-muted">
              {plural(analysis.blank, 'row has', 'rows have')} no mark and will be skipped.
            </p>
          ) : null}
          {analysis.duplicates.length > 0 ? (
            <p className="text-[13px] text-fg-muted">
              {plural(analysis.duplicates.length, 'ID appears', 'IDs appear')} more than once. The last row is used.
            </p>
          ) : null}
        </div>
      );
    },
    [students, maxMarks],
  );

  return (
    <PasteDialog
      open
      onClose={onClose}
      title={`Paste ID and marks for ${itemName}`}
      description={`Paste two columns: the student ID, then the mark out of ${fmt(maxMarks)}. Existing marks for these students are replaced.`}
      parse={parseIdMarksText}
      renderPreview={renderPreview}
      confirmLabel="Apply marks"
      placeholder={'24301101\t18\n24301102\t15.5'}
      onConfirm={(rows) => {
        const analysis = analyzeIdMarks(rows, students, maxMarks);
        if (analysis.matched.length === 0) {
          toast.error('No marks to apply. Check the IDs and marks.');
          return;
        }
        onApply(analysis.matched);
        onClose();
      }}
    />
  );
}
