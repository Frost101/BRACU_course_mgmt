'use client';

import { BookOpen, GraduationCap, LayoutDashboard, Plus, Settings, Upload } from 'lucide-react';
import { AppFrame } from '@/components/shell/app-frame';
import { BrandMark } from '@/components/shell/brand-mark';
import { SideNav } from '@/components/shell/side-nav';
import { ThemeToggle } from '@/components/shell/theme-toggle';
import { TopBar } from '@/components/shell/top-bar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Stat } from '@/components/ui/stat';
import { StyleSection } from './section';

/** Clicking a link here leaves the styleguide: the hrefs are real product routes. */
export function ShellDemo() {
  return (
    <StyleSection id="shell" title="App shell" description="Fixed sidebar from 1024 px, a menu sheet below. The frame is boxed here with a transform so its fixed parts stay inside.">
      <div className="h-[560px] overflow-auto rounded-2xl border border-line bg-canvas shadow-sm [transform:translateZ(0)]">
        <AppFrame
          sidebar={
            <SideNav
              header={<BrandMark subtitle="BRAC University" />}
              sections={[
                {
                  items: [
                    { label: 'Dashboard', href: '/styleguide', icon: <LayoutDashboard />, exact: true },
                    { label: 'New course', href: '/courses/new', icon: <Plus /> },
                    { label: 'Import', href: '/courses/import', icon: <Upload /> },
                  ],
                },
                {
                  title: 'Courses',
                  items: [
                    { label: 'CSE220 section 17', href: '/courses/a', icon: <BookOpen />, badge: '47' },
                    { label: 'CSE470 section 11', href: '/courses/b', icon: <GraduationCap />, badge: '52' },
                  ],
                },
                { title: 'Account', items: [{ label: 'Settings', href: '/settings', icon: <Settings /> }] },
              ]}
              footer={<p className="px-1 text-xs text-fg-muted">Signed in as Dr. Nadia Karim</p>}
            />
          }
          topBar={
            <TopBar
              left={<span className="truncate text-sm font-medium text-fg-muted">CSE220 section 17</span>}
              right={
                <>
                  <ThemeToggle />
                  <Button size="sm">Take attendance</Button>
                </>
              }
            />
          }
        >
          <div className="flex flex-col gap-6">
            <PageHeader title="Dashboard" description="Your courses at a glance." />
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <Stat label="Courses" value={2} />
              <Stat label="Students" value={99} tone="primary" />
              <Stat label="Classes held" value={36} tone="accent" />
              <Stat label="Low attendance" value={7} tone="warning" />
            </div>
            <Card title="Today">
              <p className="text-sm text-fg-muted">Content sits in a column up to 1400 px wide.</p>
            </Card>
          </div>
        </AppFrame>
      </div>
    </StyleSection>
  );
}
