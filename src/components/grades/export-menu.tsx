'use client';

import { Download } from 'lucide-react';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { routes } from '@/lib/routes';

/** Opens a link the way a plain anchor would: downloads stay on the page, print opens a tab. */
function openLink(href: string, mode: 'download' | 'tab') {
  const anchor = document.createElement('a');
  anchor.href = href;
  if (mode === 'download') anchor.download = '';
  else {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function GradesExportMenu({ courseId }: { courseId: string }) {
  const items: MenuItem[] = [
    {
      label: 'Grade sheet (CSV)',
      onSelect: () => openLink(routes.apiGradesExport(courseId, { kind: 'sheet', format: 'csv' }), 'download'),
    },
    {
      label: 'Grade sheet (XLSX)',
      onSelect: () => openLink(routes.apiGradesExport(courseId, { kind: 'sheet', format: 'xlsx' }), 'download'),
    },
    { label: 'Print grade sheet', onSelect: () => openLink(routes.printGrades(courseId), 'tab') },
    { label: 'Print summary', onSelect: () => openLink(routes.printSummary(courseId), 'tab') },
  ];
  return (
    <Menu
      label="Export grades"
      align="end"
      trigger={
        <>
          <Download aria-hidden="true" />
          Export
        </>
      }
      items={items}
    />
  );
}
