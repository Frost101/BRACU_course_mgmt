'use client';

import { useState } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { CopyButton } from '@/components/ui/copy-button';
import { Field } from '@/components/ui/field';
import { FilePicker } from '@/components/ui/file-picker';
import { Input } from '@/components/ui/input';
import { PasteDialog } from '@/components/ui/paste-dialog';
import { SearchInput } from '@/components/ui/search-input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { StudentMultiSelect } from '@/components/ui/student-multi-select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useAction } from '@/components/ui/use-action';
import { fail, ok, type ActionResult } from '@/lib/result';
import { StyleSection } from './section';

const STUDENTS = [
  { id: 's1', code: '21301293', name: 'Maya Rahman' },
  { id: 's2', code: '21301310', name: 'Arif Hossain' },
  { id: 's3', code: '22201455', name: 'Nusrat Jahan' },
  { id: 's4', code: '22301018', name: 'Tanvir Ahmed' },
  { id: 's5', code: '1000054135', name: 'Lamia Chowdhury' },
  { id: 's6', code: '23101277', name: 'Rafi Islam' },
];

type View = 'week' | 'term' | 'all';

/** Pretends to be a server action: slow, and it refuses text without an at sign. */
async function fakeSaveEmail(email: string): Promise<ActionResult<{ redirectTo?: string }>> {
  await new Promise((resolve) => setTimeout(resolve, 700));
  return email.includes('@') ? ok({}) : fail('Check the highlighted fields.', { email: 'Enter a full email address.' });
}

function parseTabs(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) => line.split('\t').map((cell) => cell.trim()));
}

export function FormsDemo() {
  const [view, setView] = useState<View>('week');
  const [query, setQuery] = useState('');
  const [notify, setNotify] = useState(true);
  const [published, setPublished] = useState(false);
  const [selected, setSelected] = useState<string[]>(['s2']);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState<string[][]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [email, setEmail] = useState('maya.rahman');
  const save = useAction(fakeSaveEmail, { successMessage: 'Email saved' });

  return (
    <StyleSection id="forms" title="Form controls" description="Labels, hints and errors are wired to the control by Field.">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Inputs and errors" headingAs="h3">
          <div className="flex flex-col gap-4">
            <Field label="Course title" hint="Shown on the dashboard and in exports.">
              <Input placeholder="Data Structures" defaultValue="Data Structures" />
            </Field>
            <Field label="Student ID" error="Use 8 or 10 digits.">
              <Input defaultValue="2130" inputMode="numeric" className="font-mono" />
            </Field>
            <Field label="Disabled input">
              <Input disabled defaultValue="Locked while the course is archived" />
            </Field>
            <Field label="Semester">
              <Select defaultValue="Fall">
                <option>Spring</option>
                <option>Summer</option>
                <option>Fall</option>
              </Select>
            </Field>
            <Field label="Announcement" hint="Plain text. Line breaks are kept.">
              <Textarea placeholder="Quiz 2 is on Sunday." />
            </Field>
          </div>
        </Card>

        <Card title="Server action with field errors" description="useAction shows an error toast and returns fieldErrors." headingAs="h3">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save.run(email);
            }}
          >
            <Field label="Email" error={save.fieldErrors.email} hint="Try without an at sign, then with one.">
              <Input value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" />
            </Field>
            <div>
              <Button type="submit" loading={save.pending}>
                Save email
              </Button>
            </div>
          </form>
        </Card>

        <Card title="Choices" headingAs="h3">
          <div className="flex flex-col gap-4">
            <SegmentedControl<View>
              aria-label="Range"
              value={view}
              onChange={setView}
              options={[
                { value: 'week', label: 'This week' },
                { value: 'term', label: 'This term' },
                { value: 'all', label: 'All time' },
              ]}
            />
            <SearchInput value={query} onChange={setQuery} placeholder="Search name or ID" />
            <Checkbox label="Show withdrawn students" description="They stay muted at the bottom of the list." />
            <Checkbox label="Checked and disabled" defaultChecked disabled />
            <div className="flex items-center gap-2.5 text-sm text-fg-muted">
              <Checkbox aria-label="Row checkbox without a visible label" defaultChecked />
              Table row checkbox with an aria-label only
            </div>
            <Switch checked={notify} onChange={setNotify} label="Email me about low attendance" description="Sent every Monday." />
            <Switch checked={published} onChange={setPublished} label="Published" />
            <Switch checked disabled onChange={() => undefined} label="Disabled switch" />
          </div>
        </Card>

        <Card title="Students, files, paste" headingAs="h3">
          <div className="flex flex-col gap-4">
            <StudentMultiSelect options={STUDENTS} value={selected} onChange={setSelected} />
            <FilePicker accept=".csv,.tsv,text/csv" onFile={(file) => setFileName(file.name)} hint={fileName ? `Selected: ${fileName}` : 'CSV or TSV, up to 4 MB'} />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={() => setPasteOpen(true)}>
                <ClipboardPaste aria-hidden="true" />
                Paste from Excel
              </Button>
              <CopyButton text="Pzb-2696" label="Copy password" />
              {pasted.length > 0 ? <span className="text-sm text-fg-muted">{pasted.length} rows accepted</span> : null}
            </div>
          </div>
        </Card>
      </div>
      <PasteDialog
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        title="Paste marks"
        description="One student per row: ID, then the mark."
        parse={parseTabs}
        confirmLabel="Use rows"
        onConfirm={(rows) => {
          setPasted(rows);
          setPasteOpen(false);
        }}
      />
    </StyleSection>
  );
}
