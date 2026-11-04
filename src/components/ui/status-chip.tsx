import type { CSSProperties } from 'react';
import { cn } from './cn';

type Rgb = { r: number; g: number; b: number };

const HEX_PATTERN = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const DARK_TEXT = '#0b0f14';
const LIGHT_TEXT = '#ffffff';

function parseHex(hex: string): Rgb | null {
  if (!HEX_PATTERN.test(hex)) return null;
  const digits = hex.slice(1);
  const full = digits.length === 3 ? digits.replace(/./g, (c) => c + c) : digits;
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

function channelLuminance(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

function contrastRatio(a: number, b: number): number {
  const [lighter, darker] = a >= b ? [a, b] : [b, a];
  return (lighter + 0.05) / (darker + 0.05);
}

const DARK_LUMINANCE = relativeLuminance({ r: 0x0b, g: 0x0f, b: 0x14 });

/** White or near-black, whichever has the higher WCAG contrast on the given background. */
function readableOn(rgb: Rgb): string {
  const luminance = relativeLuminance(rgb);
  return contrastRatio(1, luminance) >= contrastRatio(luminance, DARK_LUMINANCE) ? LIGHT_TEXT : DARK_TEXT;
}

export type StatusChipProps = {
  code: string;
  label?: string;
  /** Teacher-configured color, #RGB or #RRGGBB. */
  color: string;
  size?: 'sm' | 'md' | 'lg';
  /** solid fills with the color. soft shows a tinted chip, used for options that are not selected. */
  variant?: 'solid' | 'soft';
  className?: string;
};

const sizeClasses: Record<NonNullable<StatusChipProps['size']>, string> = {
  sm: 'h-6 min-w-6 gap-1.5 px-1.5 text-xs',
  md: 'h-7 min-w-7 gap-1.5 px-2 text-[13px]',
  lg: 'h-10 min-w-10 gap-2 px-3 text-sm',
};

export function StatusChip({ code, label, color, size = 'md', variant = 'solid', className }: StatusChipProps) {
  const rgb = parseHex(color);
  let style: CSSProperties | undefined;
  let fallback = '';
  if (!rgb) {
    fallback = 'bg-surface-2 text-fg-muted';
  } else if (variant === 'solid') {
    style = { backgroundColor: color, color: readableOn(rgb) };
  } else {
    style = {
      backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
      boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 45%, transparent)`,
    };
    fallback = 'text-fg';
  }

  return (
    <span
      style={style}
      className={cn(
        'inline-flex items-center justify-center rounded-md leading-none font-semibold whitespace-nowrap',
        sizeClasses[size],
        fallback,
        className,
      )}
    >
      <span className="font-mono">{code}</span>
      {label ? <span className="font-medium">{label}</span> : null}
    </span>
  );
}
