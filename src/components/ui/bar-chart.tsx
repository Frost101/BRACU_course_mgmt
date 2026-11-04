'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from './cn';
import { svgFillClasses, type ChartTone } from './tone';

export type BarDatum = { label: string; value: number; tone?: ChartTone };

export type BarChartProps = {
  data: ReadonlyArray<BarDatum>;
  height?: number;
  /** Text for the value above each bar. Defaults to the number as is. */
  formatValue?: (value: number) => string;
  /** Accessible summary, for example "Students per grade". */
  label: string;
  className?: string;
};

const MIN_SLOT = 24;
const TOP = 22;
const BOTTOM = 26;
const FALLBACK_WIDTH = 560;

/** Hand-made SVG bar chart. It measures its container so text stays the same size at every width. */
export function BarChart({ data, height = 220, formatValue = String, label, className }: BarChartProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(FALLBACK_WIDTH);

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    setContainerWidth(wrapper.clientWidth);
    const observer = new ResizeObserver(() => setContainerWidth(wrapper.clientWidth));
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  const count = Math.max(data.length, 1);
  const slot = Math.max(MIN_SLOT, containerWidth / count);
  const width = Math.max(containerWidth, slot * count);
  const barWidth = Math.min(slot * 0.62, 44);
  const plotHeight = height - TOP - BOTTOM;
  const maxValue = Math.max(...data.map((d) => d.value), 0);
  const scaleMax = maxValue > 0 ? maxValue : 1;
  const baseline = TOP + plotHeight;

  return (
    <div ref={wrapperRef} className={cn('w-full overflow-x-auto', className)}>
      <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block max-w-none">
        <line x1={0} x2={width} y1={TOP} y2={TOP} className="stroke-line" strokeDasharray="3 4" />
        <line x1={0} x2={width} y1={TOP + plotHeight / 2} y2={TOP + plotHeight / 2} className="stroke-line" strokeDasharray="3 4" />
        <line x1={0} x2={width} y1={baseline} y2={baseline} className="stroke-line-strong" />
        {data.map((datum, index) => {
          const barHeight = datum.value > 0 ? Math.max((datum.value / scaleMax) * plotHeight, 2) : 0;
          const x = index * slot + (slot - barWidth) / 2;
          const centerX = index * slot + slot / 2;
          return (
            <g key={`${datum.label}-${index}`}>
              <title>{`${datum.label}: ${formatValue(datum.value)}`}</title>
              <rect
                x={x}
                y={baseline - barHeight}
                width={barWidth}
                height={barHeight}
                rx={4}
                className={cn('transition-[height,y] duration-300 ease-out', svgFillClasses[datum.tone ?? 'primary'])}
              />
              <text
                x={centerX}
                y={baseline - barHeight - 6}
                textAnchor="middle"
                className="fill-fg text-[11px] font-medium"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatValue(datum.value)}
              </text>
              <text x={centerX} y={baseline + 17} textAnchor="middle" className="fill-fg-muted text-[11px]">
                {datum.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
