'use client';

import { Menu as MenuIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Menu } from '@/components/ui/menu';
import { Sheet } from '@/components/ui/sheet';
import { useConfirm } from '@/components/ui/confirm';
import { useToast } from '@/components/ui/toast';
import { StyleSection } from './section';

export function OverlaysDemo() {
  const toast = useToast();
  const confirm = useConfirm();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [answer, setAnswer] = useState<string>('No answer yet');

  async function ask(options: Parameters<typeof confirm>[0]) {
    const result = await confirm(options);
    setAnswer(result ? `Confirmed: ${options.title}` : `Cancelled: ${options.title}`);
  }

  return (
    <StyleSection id="overlays" title="Dialogs, sheets, toasts, menus" description="Native dialog: Escape and a click outside close it, focus returns to the button.">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Dialog and sheet" headingAs="h3">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setDialogOpen(true)}>Open dialog</Button>
            <Button variant="secondary" onClick={() => setSheetOpen(true)}>
              Open sheet
            </Button>
          </div>
        </Card>

        <Card title="Confirm" description={answer} headingAs="h3">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => ask({ title: 'Publish Quiz 2', body: '12 active students have no mark yet. They will see "Not entered".', confirmLabel: 'Publish' })}
            >
              Simple confirm
            </Button>
            <Button
              variant="danger"
              onClick={() => ask({ title: 'Archive course', body: 'The course becomes read-only. You can unarchive it later.', confirmLabel: 'Archive', tone: 'danger' })}
            >
              Danger confirm
            </Button>
            <Button
              variant="danger"
              onClick={() =>
                ask({
                  title: 'Delete CSE220 section 17',
                  body: 'This removes 47 students, 18 sessions, 120 marks and all attendance. It cannot be undone.',
                  confirmLabel: 'Delete course',
                  tone: 'danger',
                  typeToConfirm: 'CSE220',
                })
              }
            >
              Type to confirm
            </Button>
          </div>
        </Card>

        <Card title="Toasts" headingAs="h3">
          <div className="flex flex-wrap gap-2">
            <Button variant="accent" onClick={() => toast.success('Sent to 42 students')}>
              Success
            </Button>
            <Button variant="danger" onClick={() => toast.error('Could not save marks. Check your connection and try again.')}>
              Error
            </Button>
            <Button variant="secondary" onClick={() => toast.info('Roster imported from the pasted rows.')}>
              Info
            </Button>
          </div>
        </Card>

        <Card title="Menu" description="Arrow keys, Home, End and Escape work." headingAs="h3">
          <div className="flex flex-wrap items-center gap-3">
            <Menu
              label="More actions"
              items={[
                { label: 'Rename', onSelect: () => toast.info('Rename') },
                { label: 'Duplicate', onSelect: () => toast.info('Duplicate') },
                { label: 'Delete', tone: 'danger', onSelect: () => toast.error('Delete') },
              ]}
            />
            <Menu
              label="Account"
              trigger="Dr. Karim"
              align="start"
              items={[
                { label: 'Settings', href: '/styleguide' },
                { label: 'Sign out', onSelect: () => toast.info('Signed out') },
              ]}
            />
          </div>
        </Card>
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Add student"
        description="Add one student to this course."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setDialogOpen(false);
                toast.success('Student added');
              }}
            >
              Add student
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 py-1">
          <Field label="Student ID" hint="8 or 10 digits">
            <Input inputMode="numeric" placeholder="21301293" />
          </Field>
          <Field label="Full name">
            <Input placeholder="Maya Rahman" />
          </Field>
          <Field label="Email">
            <Input type="email" placeholder="maya@example.com" />
          </Field>
        </div>
      </Dialog>

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Filters"
        description="Narrow the list."
        footer={
          <Button variant="secondary" onClick={() => setSheetOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="flex flex-col gap-4 py-1">
          <Field label="Minimum attendance">
            <Input inputMode="numeric" placeholder="70" />
          </Field>
          <div>
            <Button variant="secondary" size="sm" onClick={() => toast.info('Toasts appear above open dialogs.')}>
              Show a toast
            </Button>
          </div>
          <p className="flex items-center gap-2 text-sm text-fg-muted">
            <MenuIcon aria-hidden="true" className="size-4" /> The page behind stays still while this is open.
          </p>
        </div>
      </Sheet>
    </StyleSection>
  );
}
