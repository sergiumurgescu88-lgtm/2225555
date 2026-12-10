'use client';

import { useState } from 'react';
import * as Switch from '@radix-ui/react-switch';
import { Radio, Users } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { LiveChatOverlay } from '@/components/realtime';
import { useTradingStore } from '@/hooks/useTradingStore';
import { formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';

export function LivestreamPanel() {
  const quote = useTradingStore((s) => s.quote);
  const [showChartOverlay, setShowChartOverlay] = useState(true);
  const [showPositionsOverlay, setShowPositionsOverlay] = useState(true);
  const [floatChat, setFloatChat] = useState(false);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <Card
        className={floatChat ? 'xl:col-span-12' : 'xl:col-span-8'}
        title="London / New York Spot Gold Desk Broadcast"
        subtitle="Live institutional market commentary and order flow walkthrough"
        action={
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-red-500">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              On Air
            </span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              418
            </span>
          </div>
        }
      >
        <div className="relative aspect-video w-full rounded-lg border border-slate-200 dark:border-[#2a2a2a] bg-[#0B0D11] flex flex-col justify-between p-5 overflow-hidden">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>AurumDesk Live Studio · XAUUSD</span>
            {showChartOverlay && (
              <span className="font-mono tabular-nums text-[#FFD700]">
                Spot ${formatPrice(quote.mid)} · Bid {formatPrice(quote.bid)} / Ask{' '}
                {formatPrice(quote.ask)}
              </span>
            )}
          </div>

          <div className="text-center space-y-2 max-w-md mx-auto">
            <p className="text-sm font-semibold text-slate-100">
              New York Session Open — XAUUSD Liquidity Brief
            </p>
            <p className="text-xs text-slate-400">
              Connect your YouTube Stream Key in `.env.local` to relay live studio video directly into this broadcast player.
            </p>
          </div>

          {showPositionsOverlay ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs font-mono tabular-nums text-slate-300">
              <span>Active Desk Bias: Bullish above $2,642.00</span>
              <span className="text-emerald-400">Session Net: +$1,140.25</span>
            </div>
          ) : (
            <div />
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-6 text-xs">
          <label className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
            <Switch.Root
              checked={showChartOverlay}
              onCheckedChange={setShowChartOverlay}
              className={cn(
                'relative h-5 w-9 rounded-full transition-colors',
                showChartOverlay ? 'bg-[#FFD700]' : 'bg-slate-300 dark:bg-[#2a2a2a]'
              )}
            >
              <Switch.Thumb
                className={cn(
                  'block h-4 w-4 rounded-full bg-white dark:bg-[#090B0E] transition-transform',
                  showChartOverlay ? 'translate-x-4' : 'translate-x-0.5'
                )}
              />
            </Switch.Root>
            <span>Price Ticker HUD</span>
          </label>

          <label className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
            <Switch.Root
              checked={showPositionsOverlay}
              onCheckedChange={setShowPositionsOverlay}
              className={cn(
                'relative h-5 w-9 rounded-full transition-colors',
                showPositionsOverlay
                  ? 'bg-[#FFD700]'
                  : 'bg-slate-300 dark:bg-[#2a2a2a]'
              )}
            >
              <Switch.Thumb
                className={cn(
                  'block h-4 w-4 rounded-full bg-white dark:bg-[#090B0E] transition-transform',
                  showPositionsOverlay ? 'translate-x-4' : 'translate-x-0.5'
                )}
              />
            </Switch.Root>
            <span>Session P&amp;L HUD</span>
          </label>

          <label className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
            <Switch.Root
              checked={floatChat}
              onCheckedChange={setFloatChat}
              className={cn(
                'relative h-5 w-9 rounded-full transition-colors',
                floatChat ? 'bg-[#FFD700]' : 'bg-slate-300 dark:bg-[#2a2a2a]'
              )}
            >
              <Switch.Thumb
                className={cn(
                  'block h-4 w-4 rounded-full bg-white dark:bg-[#090B0E] transition-transform',
                  floatChat ? 'translate-x-4' : 'translate-x-0.5'
                )}
              />
            </Switch.Root>
            <span>Float Chat Overlay</span>
          </label>
        </div>
      </Card>

      {floatChat ? (
        <LiveChatOverlay variant="floating" />
      ) : (
        <div className="xl:col-span-4">
          <LiveChatOverlay variant="docked" />
        </div>
      )}
    </div>
  );
}
