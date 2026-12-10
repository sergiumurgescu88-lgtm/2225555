'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { Card } from '@/components/ui/Card';
import { useTradingStore } from '@/hooks/useTradingStore';
import { calculateDistributionStats } from '@/lib/indicators';
import { cn } from '@/lib/utils';

type TradeFilter = 'All' | 'BUY' | 'SELL';

interface TradeSample {
  side: 'BUY' | 'SELL';
  returnPct: number;
}

const SAMPLE_RETURNS: TradeSample[] = [
  { side: 'BUY', returnPct: 1.8 },
  { side: 'BUY', returnPct: 2.4 },
  { side: 'SELL', returnPct: -0.9 },
  { side: 'BUY', returnPct: 3.1 },
  { side: 'SELL', returnPct: 1.2 },
  { side: 'BUY', returnPct: -1.6 },
  { side: 'BUY', returnPct: 0.8 },
  { side: 'SELL', returnPct: -2.3 },
  { side: 'BUY', returnPct: 4.2 },
  { side: 'BUY', returnPct: 1.5 },
  { side: 'SELL', returnPct: 2.1 },
  { side: 'BUY', returnPct: -0.5 },
  { side: 'BUY', returnPct: 2.6 },
  { side: 'SELL', returnPct: 0.7 },
  { side: 'BUY', returnPct: 1.1 },
  { side: 'SELL', returnPct: -1.2 },
  { side: 'BUY', returnPct: -3.4 },
  { side: 'BUY', returnPct: 2.0 },
  { side: 'SELL', returnPct: 1.6 },
  { side: 'BUY', returnPct: 0.4 },
  { side: 'BUY', returnPct: 3.6 },
  { side: 'SELL', returnPct: -1.8 },
  { side: 'BUY', returnPct: 1.4 },
  { side: 'BUY', returnPct: 2.2 },
  { side: 'SELL', returnPct: 0.9 },
  { side: 'BUY', returnPct: -0.8 },
  { side: 'BUY', returnPct: 4.7 },
  { side: 'SELL', returnPct: -4.1 },
  { side: 'BUY', returnPct: 1.9 },
  { side: 'SELL', returnPct: 1.3 },
  { side: 'BUY', returnPct: 0.6 },
  { side: 'BUY', returnPct: -1.1 },
];

const BIN_VALUES = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5] as const;

export function DistributionChart() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const histRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  const [filter, setFilter] = useState<TradeFilter>('All');
  const [hoveredBin, setHoveredBin] = useState<{ label: string; count: number } | null>(
    null
  );

  const theme = useTradingStore((s) => s.theme);
  const isDark = theme === 'dark';

  const filteredValues = useMemo(() => {
    return SAMPLE_RETURNS.filter(
      (t) => filter === 'All' || t.side === filter
    ).map((t) => t.returnPct);
  }, [filter]);

  const stats = useMemo(
    () => calculateDistributionStats(filteredValues),
    [filteredValues]
  );

  const bins = useMemo(() => {
    const baseTs = 1_700_000_000;
    return BIN_VALUES.map((bucket, idx) => {
      const count = filteredValues.filter((v) => Math.round(v) === bucket).length;
      return {
        time: (baseTs + idx * 86400) as UTCTimestamp,
        label: `${bucket > 0 ? '+' : ''}${bucket}%`,
        bucket,
        count,
        color:
          bucket > 0 ? '#10B981' : bucket < 0 ? '#EF4444' : '#F59E0B',
      };
    });
  }, [filteredValues]);

  const labelByTime = useMemo(() => {
    const m = new Map<number, { label: string; count: number }>();
    bins.forEach((b) => m.set(Number(b.time), { label: b.label, count: b.count }));
    return m;
  }, [bins]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 270,
      layout: {
        background: {
          type: ColorType.Solid,
          color: isDark ? '#101318' : '#FFFFFF',
        },
        textColor: isDark ? '#94A3B8' : '#475569',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: {
          color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.06)',
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(255, 215, 0, 0.45)',
          labelBackgroundColor: '#191E28',
        },
        horzLine: {
          color: 'rgba(255, 215, 0, 0.45)',
          labelBackgroundColor: '#191E28',
        },
      },
      localization: {
        timeFormatter: (time: unknown) =>
          labelByTime.get(Number(time))?.label ?? '',
      },
      rightPriceScale: {
        borderColor: isDark ? '#1E2430' : '#E2E8F0',
      },
      timeScale: {
        borderColor: isDark ? '#1E2430' : '#E2E8F0',
        tickMarkFormatter: (time: unknown) =>
          labelByTime.get(Number(time))?.label ?? '',
      },
    });

    const hist = chart.addSeries(HistogramSeries, {
      title: 'Trades',
      priceFormat: { type: 'volume' },
    });

    chartRef.current = chart;
    histRef.current = hist;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        chart.applyOptions({ width: entry.contentRect.width });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      histRef.current = null;
    };
  }, [isDark, labelByTime]);

  useEffect(() => {
    const chart = chartRef.current;
    const hist = histRef.current;
    if (!chart || !hist) return;

    hist.setData(
      bins.map((b) => ({
        time: b.time,
        value: b.count,
        color: b.color,
      }))
    );
    chart.timeScale().fitContent();
  }, [bins]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const handler = (param: { time?: unknown }) => {
      if (!param.time) {
        setHoveredBin(null);
        return;
      }
      setHoveredBin(labelByTime.get(Number(param.time)) ?? null);
    };
    chart.subscribeCrosshairMove(handler);
    return () => {
      try {
        chart.unsubscribeCrosshairMove(handler);
      } catch {
        // Ignore
      }
    };
  }, [labelByTime]);

  return (
    <Card
      title="Trade Return Distribution"
      subtitle="Lightweight Charts Histogram (-5% to +5%) with tail moments"
      action={
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#12161E] p-0.5 border border-slate-200 dark:border-[#1E2430]">
          {(['All', 'BUY', 'SELL'] as TradeFilter[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                'px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                filter === tab
                  ? 'bg-[#FFD700] text-[#090B0E] font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              )}
            >
              {tab}
            </button>
          ))}
        </div>
      }
    >
      {/* Statistical Moments Overlay Strip */}
      <div className="mb-3 grid grid-cols-3 sm:grid-cols-6 gap-2.5 text-xs font-mono tabular-nums">
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2430] bg-slate-50 dark:bg-[#12161E] p-2">
          <div className="font-sans text-[10px] text-slate-500">Mean</div>
          <div className="font-semibold text-emerald-500">
            {stats.mean >= 0 ? '+' : ''}
            {stats.mean}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2430] bg-slate-50 dark:bg-[#12161E] p-2">
          <div className="font-sans text-[10px] text-slate-500">Median</div>
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {stats.median >= 0 ? '+' : ''}
            {stats.median}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2430] bg-slate-50 dark:bg-[#12161E] p-2">
          <div className="font-sans text-[10px] text-slate-500">Mode</div>
          <div className="font-semibold text-[#D97706] dark:text-[#FFD700]">
            {stats.mode >= 0 ? '+' : ''}
            {stats.mode}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2430] bg-slate-50 dark:bg-[#12161E] p-2">
          <div className="font-sans text-[10px] text-slate-500">Std Dev</div>
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {stats.stdDev}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2430] bg-slate-50 dark:bg-[#12161E] p-2">
          <div className="font-sans text-[10px] text-slate-500">Skewness</div>
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {stats.skewness}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2430] bg-slate-50 dark:bg-[#12161E] p-2">
          <div className="font-sans text-[10px] text-slate-500">Kurtosis</div>
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {stats.kurtosis}
          </div>
        </div>
      </div>

      <div ref={containerRef} className="w-full h-[270px]" />

      <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span>
          {hoveredBin
            ? `Bucket ${hoveredBin.label}: ${hoveredBin.count} trade(s)`
            : `${filteredValues.length} sample trades across -5% to +5% return bins`}
        </span>
        <span className="font-mono">Win %: {Math.round((filteredValues.filter((v) => v > 0).length / Math.max(1, filteredValues.length)) * 100)}%</span>
      </div>
    </Card>
  );
}
