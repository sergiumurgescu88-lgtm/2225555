'use client';

import { useState, type FormEvent } from 'react';
import * as Switch from '@radix-ui/react-switch';
import { useTradingStore } from '@/hooks/useTradingStore';
import { cn } from '@/lib/utils';

export function SettingsPanel() {
  const settings = useTradingStore((s) => s.settings);
  const theme = useTradingStore((s) => s.theme);
  const setTheme = useTradingStore((s) => s.setTheme);
  const updateSettings = useTradingStore((s) => s.updateSettings);

  const [defaultLots, setDefaultLots] = useState(settings.defaultLots.toString());
  const [maxRisk, setMaxRisk] = useState(settings.maxRiskPercent.toString());
  const [wsUrl, setWsUrl] = useState(settings.wsUrl);
  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    updateSettings({
      defaultLots: Math.max(0.01, Number.parseFloat(defaultLots) || 0.5),
      maxRiskPercent: Math.max(0.25, Number.parseFloat(maxRisk) || 2.0),
      wsUrl,
      apiUrl,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-[#1E2430] bg-white dark:bg-[#101318] p-6 space-y-6"
      >
        <div className="border-b border-slate-200 dark:border-[#1E2430] pb-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Execution &amp; Feed Preferences
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Configure default XAUUSD risk sizing, WebSocket streams, and visual theme.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="default-lots"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Default Order Volume (Lots)
            </label>
            <input
              id="default-lots"
              type="number"
              step="0.01"
              value={defaultLots}
              onChange={(e) => setDefaultLots(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-[#242B38] bg-slate-50 dark:bg-[#0B0E12] px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#FFD700] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="max-risk"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Max Risk Per Trade (%)
            </label>
            <input
              id="max-risk"
              type="number"
              step="0.25"
              value={maxRisk}
              onChange={(e) => setMaxRisk(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-[#242B38] bg-slate-50 dark:bg-[#0B0E12] px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#FFD700] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4">
          <div>
            <label
              htmlFor="ws-url"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              WebSocket Feed Endpoint
            </label>
            <input
              id="ws-url"
              type="text"
              value={wsUrl}
              onChange={(e) => setWsUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-[#242B38] bg-slate-50 dark:bg-[#0B0E12] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-[#FFD700] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="api-url"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              REST Market API Base URL
            </label>
            <input
              id="api-url"
              type="text"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-[#242B38] bg-slate-50 dark:bg-[#0B0E12] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-[#FFD700] focus:outline-none"
            />
          </div>
        </div>

        {/* Toggle Switches */}
        <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-[#1E2430]">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Dark Trading Theme
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Obsidian dark surface palette with #FFD700 bullion accents
              </div>
            </div>
            <Switch.Root
              checked={theme === 'dark'}
              onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')}
              aria-label="Toggle dark trading theme"
              className={cn(
                'relative h-6 w-11 rounded-full transition-colors cursor-pointer',
                theme === 'dark' ? 'bg-[#FFD700]' : 'bg-slate-300'
              )}
            >
              <Switch.Thumb
                className={cn(
                  'block h-5 w-5 rounded-full bg-[#090B0E] transition-transform',
                  theme === 'dark' ? 'translate-x-5' : 'translate-x-0.5'
                )}
              />
            </Switch.Root>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Require Order Confirmation
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Prompt before routing market executions over 2.00 lots
              </div>
            </div>
            <Switch.Root
              checked={settings.confirmOrders}
              onCheckedChange={(checked) =>
                updateSettings({ confirmOrders: checked })
              }
              aria-label="Toggle order confirmation"
              className={cn(
                'relative h-6 w-11 rounded-full transition-colors cursor-pointer',
                settings.confirmOrders
                  ? 'bg-[#FFD700]'
                  : 'bg-slate-300 dark:bg-[#242B38]'
              )}
            >
              <Switch.Thumb
                className={cn(
                  'block h-5 w-5 rounded-full bg-white dark:bg-[#090B0E] transition-transform',
                  settings.confirmOrders ? 'translate-x-5' : 'translate-x-0.5'
                )}
              />
            </Switch.Root>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-emerald-600 dark:text-emerald-400">
            {savedNotice ? 'Preferences saved.' : ''}
          </span>
          <button
            type="submit"
            className="rounded-lg bg-[#FFD700] px-4 py-2 text-xs font-semibold text-[#090B0E] hover:bg-[#F5B800] transition-colors"
          >
            Save Preferences
          </button>
        </div>
      </form>
    </div>
  );
}
