'use client';

import { ChevronDown, Ellipsis } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from './cn';
import { Button } from './button';
import { IconButton } from './icon-button';
import type { ButtonVariant, IconButtonSize } from './button-styles';

type MenuItemBase = { label: string; tone?: 'default' | 'danger'; icon?: ReactNode; disabled?: boolean };
export type MenuItem = MenuItemBase &
  ({ onSelect: () => void; href?: never } | { href: string; onSelect?: never });

export type MenuProps = {
  /** Accessible name of the trigger, for example "Actions for Maya Rahman". */
  label: string;
  items: ReadonlyArray<MenuItem>;
  align?: 'start' | 'end';
  /** Replaces the three-dot icon with a text button. */
  trigger?: ReactNode;
  /** Look of the default (ellipsis) trigger. Ignored when `trigger` is given. */
  iconVariant?: ButtonVariant;
  iconSize?: IconButtonSize;
  className?: string;
};

const GAP = 6;
const EDGE = 8;

/** Row actions menu. The panel is a popover, so a scrolling table never clips it. */
export function Menu({ label, items, align = 'end', trigger, iconVariant = 'ghost', iconSize = 'sm', className }: MenuProps) {
  const panelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpenOnPress = useRef(false);
  const [open, setOpen] = useState(false);

  const itemElements = useCallback(
    () => Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? []),
    [],
  );

  function place() {
    const panel = panelRef.current;
    const anchor = triggerRef.current;
    if (!panel || !anchor) return;
    const anchorRect = anchor.getBoundingClientRect();
    const { width, height } = panel.getBoundingClientRect();
    const preferredLeft = align === 'end' ? anchorRect.right - width : anchorRect.left;
    const left = Math.max(EDGE, Math.min(preferredLeft, window.innerWidth - width - EDGE));
    const fitsBelow = anchorRect.bottom + GAP + height <= window.innerHeight - EDGE;
    const top = fitsBelow ? anchorRect.bottom + GAP : Math.max(EDGE, anchorRect.top - GAP - height);
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  function openMenu(focus: 'first' | 'last' | null) {
    const panel = panelRef.current;
    if (!panel) return;
    if (!panel.matches(':popover-open')) {
      panel.showPopover();
      place();
      setOpen(true);
    }
    if (focus) {
      const elements = itemElements();
      (focus === 'first' ? elements[0] : elements.at(-1))?.focus();
    }
  }

  function closeMenu(returnFocus: boolean) {
    const panel = panelRef.current;
    if (panel?.matches(':popover-open')) panel.hidePopover();
    if (returnFocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      closeMenu(false);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu(event.key === 'ArrowDown' ? 'first' : 'last');
    }
  }

  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const elements = itemElements();
    const index = elements.findIndex((element) => element === document.activeElement);
    if (event.key === 'ArrowDown') elements[(index + 1) % elements.length]?.focus();
    else if (event.key === 'ArrowUp') elements[(index - 1 + elements.length) % elements.length]?.focus();
    else if (event.key === 'Home') elements[0]?.focus();
    else if (event.key === 'End') elements.at(-1)?.focus();
    else if (event.key === 'Escape') closeMenu(true);
    else if (event.key === 'Tab') closeMenu(false);
    else return;
    if (event.key !== 'Tab') event.preventDefault();
  }

  const triggerProps = {
    ref: triggerRef,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    'aria-controls': panelId,
    onPointerDown: () => {
      wasOpenOnPress.current = open;
    },
    onClick: () => {
      // A press outside the panel already closed it (light dismiss), so only open when it was closed.
      if (wasOpenOnPress.current) closeMenu(false);
      else openMenu(null);
      wasOpenOnPress.current = false;
    },
    onKeyDown: onTriggerKeyDown,
  };

  return (
    <span className={cn('inline-flex', className)}>
      {trigger ? (
        <Button variant="secondary" size="sm" aria-label={label} {...triggerProps}>
          {trigger}
          <ChevronDown aria-hidden="true" />
        </Button>
      ) : (
        <IconButton label={label} icon={<Ellipsis aria-hidden="true" />} variant={iconVariant} size={iconSize} {...triggerProps} />
      )}
      <div
        ref={panelRef}
        id={panelId}
        popover="auto"
        role="menu"
        aria-label={label}
        data-print-hide=""
        onKeyDown={onPanelKeyDown}
        onToggle={(event) => {
          if (event.newState !== 'closed') return;
          setOpen(false);
          const active = document.activeElement;
          if (!active || active === document.body || panelRef.current?.contains(active)) triggerRef.current?.focus();
        }}
        className="fixed inset-auto m-0 min-w-48 overflow-visible rounded-xl border border-line bg-surface p-1 text-fg shadow-pop [&:popover-open]:animate-pop-in"
      >
        {items.map((item) => (
          <MenuRow key={item.label} item={item} onDone={() => closeMenu(true)} />
        ))}
      </div>
    </span>
  );
}

function MenuRow({ item, onDone }: { item: MenuItem; onDone: () => void }) {
  const classes = cn(
    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm whitespace-nowrap',
    'transition-colors duration-100 focus-visible:outline-offset-[-2px] [&_svg]:size-4 [&_svg]:shrink-0',
    item.tone === 'danger' ? 'text-danger hover:bg-danger-soft focus:bg-danger-soft' : 'text-fg hover:bg-surface-2 focus:bg-surface-2',
    item.disabled && 'pointer-events-none opacity-50',
  );
  const content = (
    <>
      {item.icon ? <span aria-hidden="true" className="flex text-fg-muted">{item.icon}</span> : null}
      {item.label}
    </>
  );

  if (item.href !== undefined) {
    return (
      <Link
        href={item.href}
        role="menuitem"
        tabIndex={-1}
        aria-disabled={item.disabled || undefined}
        className={classes}
        onClick={onDone}
      >
        {content}
      </Link>
    );
  }
  const { onSelect } = item;
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-disabled={item.disabled || undefined}
      className={classes}
      onClick={() => {
        onDone();
        onSelect();
      }}
    >
      {content}
    </button>
  );
}
