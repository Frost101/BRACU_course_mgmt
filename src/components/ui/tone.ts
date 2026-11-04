export type ChartTone = 'primary' | 'accent' | 'warning' | 'danger' | 'neutral';

export const fillClasses: Record<ChartTone, string> = {
  primary: 'bg-primary',
  accent: 'bg-accent',
  warning: 'bg-warning',
  danger: 'bg-danger',
  neutral: 'bg-fg-faint',
};

export const svgFillClasses: Record<ChartTone, string> = {
  primary: 'fill-primary',
  accent: 'fill-accent',
  warning: 'fill-warning',
  danger: 'fill-danger',
  neutral: 'fill-fg-faint',
};

export const svgStrokeClasses: Record<ChartTone, string> = {
  primary: 'stroke-primary',
  accent: 'stroke-accent',
  warning: 'stroke-warning',
  danger: 'stroke-danger',
  neutral: 'stroke-fg-faint',
};
