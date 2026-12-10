'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  CorrelationMatrix,
  DistributionChart,
  EquityCurveChart,
  PerformanceHeatmap,
  TradingViewChart,
} from '@/components/charts';
import {
  CorrelationScatter,
  DrawdownAnalysis,
  HourlyDistribution,
  MarketStructure,
  MonteCarlo,
  OrderBookHeatmap,
  RiskRewardVisualizer,
  VolumeProfile,
} from '@/components/visualizations';
import { DepthChart, OrderFlow, PnLGauge } from '@/components/realtime';
import {
  AdminUsersPanel,
  ForgotPasswordView,
  LoginView,
  RegisterView,
  RoleRestrictedNotice,
} from '@/components/auth';
import {
  AffiliateView,
  BillingPortalView,
  CheckoutView,
  PricingView,
} from '@/components/billing';
import {
  ExpertTradersDirectoryView,
  MyCopyTradesView,
  TraderApplicationView,
  TraderDashboardView,
  TraderProfileView,
} from '@/components/copy-trading';
import type { BillingCycle } from '@/lib/billingPlans';
import type { SubscriptionTier } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/lib/rbac';
import { MarketDepthCard } from '@/components/dashboard/MarketDepthCard';
import { PerformanceAnalytics } from '@/components/dashboard/PerformanceAnalytics';
import { MacroCalendarPanel } from '@/components/dashboard/MacroCalendarPanel';
import { SettingsPanel } from '@/components/dashboard/SettingsPanel';
import { CopyTradingPanel } from '@/components/dashboard/CopyTradingPanel';
import { LivestreamPanel } from '@/components/dashboard/LivestreamPanel';
import { AccountOverview } from '@/components/widgets/AccountOverview';
import { LivePrice } from '@/components/widgets/LivePrice';
import { ActivePositions } from '@/components/widgets/ActivePositions';
import { RecentSignals } from '@/components/widgets/RecentSignals';
import { PerformanceChart } from '@/components/widgets/PerformanceChart';
import { QuickTrade } from '@/components/widgets/QuickTrade';
import { PositionsTable } from '@/components/tables/PositionsTable';
import { TradeHistoryTable } from '@/components/tables/TradeHistoryTable';
import { SignalsTable } from '@/components/tables/SignalsTable';
import { CopyTradersTable } from '@/components/tables/CopyTradersTable';
import { ResponsiveList } from '@/components/lists/ResponsiveList';
import { useTradingStore } from '@/hooks/useTradingStore';
import {
  calculatePositionPnl,
  formatCurrency,
  formatLots,
  formatPrice,
} from '@/lib/format';
import type { NavRoute } from '@/types/trading';
import { cn } from '@/lib/utils';

interface DashboardOverviewProps {
  routeOverride?: NavRoute;
}

type TerminalLabTab = 'volume-profile' | 'market-structure' | 'risk-reward';
type DepthTab = 'heatmap' | 'ladder';

export function DashboardOverview({ routeOverride }: DashboardOverviewProps) {
  const storeRoute = useTradingStore((s) => s.activeRoute);
  const setActiveRoute = useTradingStore((s) => s.setActiveRoute);
  const positions = useTradingStore((s) => s.positions);
  const closePosition = useTradingStore((s) => s.closePosition);
  const { user, isAuthenticated } = useAuth();
  const [listMode, setListMode] = useState<'table' | 'cards'>('table');
  const [terminalLabTab, setTerminalLabTab] =
    useState<TerminalLabTab>('volume-profile');
  const [depthTab, setDepthTab] = useState<DepthTab>('heatmap');
  const [checkoutSelection, setCheckoutSelection] = useState<{
    plan: SubscriptionTier;
    cycle: BillingCycle;
  }>({ plan: 'pro', cycle: 'monthly' });
  const [selectedTraderId, setSelectedTraderId] = useState('elena-rostova');
  const activeRoute = routeOverride ?? storeRoute;
  const canPlaceTrades = !isAuthenticated || hasPermission(user, 'trade:place');
  const canViewSignals = !isAuthenticated || hasPermission(user, 'signals:view');

  return (
    <motion.div
      key={activeRoute}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6"
    >
      {activeRoute === 'overview' && (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            <div className="xl:col-span-7 flex flex-col gap-6">
              <LivePrice />
              <TradingViewChart height={410} />
            </div>

            <div className="xl:col-span-5 flex flex-col gap-6">
              <AccountOverview />
              <QuickTrade />
            </div>
          </div>

          <ActivePositions />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-5">
              <PerformanceChart />
            </div>
            <div className="xl:col-span-3">
              <PnLGauge />
            </div>
            <div className="xl:col-span-4">
              <RecentSignals />
            </div>
          </div>
        </>
      )}

      {activeRoute === 'terminal' && (
        <>
          <LivePrice />
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-8 space-y-6">
              <TradingViewChart height={520} />

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Execution &amp; Structure Lab
                  </span>
                  <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#121212] p-1 border border-slate-200 dark:border-[#2a2a2a]">
                    {(
                      [
                        { id: 'volume-profile', label: 'Volume Profile' },
                        { id: 'market-structure', label: 'Market Structure (SMC)' },
                        { id: 'risk-reward', label: 'Risk / Reward Planner' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTerminalLabTab(tab.id)}
                        className={cn(
                          'px-2.5 py-1 rounded text-xs font-medium transition-colors',
                          terminalLabTab === tab.id
                            ? 'bg-[#FFD700] text-[#090B0E] font-semibold'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {terminalLabTab === 'volume-profile' && <VolumeProfile />}
                {terminalLabTab === 'market-structure' && <MarketStructure />}
                {terminalLabTab === 'risk-reward' && <RiskRewardVisualizer />}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <DepthChart />
                <OrderFlow />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Position View Mode
                </span>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#121212] p-1 border border-slate-200 dark:border-[#2a2a2a]">
                  <button
                    type="button"
                    onClick={() => setListMode('table')}
                    className={cn(
                      'px-2.5 py-1 rounded text-xs font-medium transition-colors',
                      listMode === 'table'
                        ? 'bg-[#FFD700] text-[#090B0E] font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    )}
                  >
                    Data Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setListMode('cards')}
                    className={cn(
                      'px-2.5 py-1 rounded text-xs font-medium transition-colors',
                      listMode === 'cards'
                        ? 'bg-[#FFD700] text-[#090B0E] font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    )}
                  >
                    Swipe Cards
                  </button>
                </div>
              </div>

              {listMode === 'table' ? (
                <PositionsTable />
              ) : (
                <ResponsiveList
                  items={positions}
                  onDelete={(pos) => closePosition(pos.id)}
                  renderItem={(pos) => {
                    const net =
                      calculatePositionPnl(
                        pos.side,
                        pos.entryPrice,
                        pos.currentPrice,
                        pos.volumeLots
                      ) +
                      pos.swap +
                      pos.commission;
                    return (
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {pos.symbol} ·{' '}
                            <span
                              className={
                                pos.side === 'BUY'
                                  ? 'text-emerald-500'
                                  : 'text-red-500'
                              }
                            >
                              {pos.side}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {formatLots(pos.volumeLots)} lots @ $
                            {formatPrice(pos.entryPrice)}
                          </div>
                        </div>
                        <div
                          className={cn(
                            'font-mono font-semibold tabular-nums',
                            net >= 0 ? 'text-emerald-500' : 'text-red-500'
                          )}
                        >
                          {formatCurrency(net, true)}
                        </div>
                      </div>
                    );
                  }}
                />
              )}
            </div>

            <div className="xl:col-span-4 space-y-6">
              {canPlaceTrades ? (
                <QuickTrade />
              ) : (
                <RoleRestrictedNotice
                  requiredRole="trader"
                  onOpenAuth={() => setActiveRoute('login')}
                />
              )}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Liquidity View
                  </span>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#121212] p-1 border border-slate-200 dark:border-[#2a2a2a]">
                    <button
                      type="button"
                      onClick={() => setDepthTab('heatmap')}
                      className={cn(
                        'px-2.5 py-1 rounded text-xs font-medium transition-colors',
                        depthTab === 'heatmap'
                          ? 'bg-[#FFD700] text-[#090B0E] font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      )}
                    >
                      DOM Heatmap
                    </button>
                    <button
                      type="button"
                      onClick={() => setDepthTab('ladder')}
                      className={cn(
                        'px-2.5 py-1 rounded text-xs font-medium transition-colors',
                        depthTab === 'ladder'
                          ? 'bg-[#FFD700] text-[#090B0E] font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      )}
                    >
                      Depth Ladder
                    </button>
                  </div>
                </div>
                {depthTab === 'heatmap' ? (
                  <OrderBookHeatmap />
                ) : (
                  <MarketDepthCard />
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {activeRoute === 'signals' && (
        <>
          {canViewSignals ? (
            <SignalsTable />
          ) : (
            <RoleRestrictedNotice
              requiredRole="trader"
              onOpenAuth={() => setActiveRoute('login')}
            />
          )}
          <MacroCalendarPanel />
        </>
      )}

      {activeRoute === 'copy-trading' && (
        <>
          <ExpertTradersDirectoryView
            onViewProfile={(id) => {
              setSelectedTraderId(id);
              setActiveRoute('trader-profile');
            }}
            onOpenMyCopyTrades={() => setActiveRoute('copy-trades')}
            onOpenApplyTrader={() => setActiveRoute('apply-trader')}
            onOpenTraderDashboard={() => setActiveRoute('trader-dashboard')}
          />
          <CopyTradersTable />
          <CopyTradingPanel />
        </>
      )}

      {activeRoute === 'trader-profile' && (
        <TraderProfileView
          traderId={selectedTraderId}
          onBack={() => setActiveRoute('copy-trading')}
          onCopyStarted={() => setActiveRoute('copy-trades')}
        />
      )}

      {activeRoute === 'copy-trades' && (
        <MyCopyTradesView
          onOpenTraderProfile={(id) => {
            setSelectedTraderId(id);
            setActiveRoute('trader-profile');
          }}
          onBrowseTraders={() => setActiveRoute('copy-trading')}
        />
      )}

      {activeRoute === 'apply-trader' && <TraderApplicationView />}

      {activeRoute === 'trader-dashboard' && <TraderDashboardView />}

      {activeRoute === 'positions' && (
        <>
          <PositionsTable />
          <TradeHistoryTable />
        </>
      )}

      {activeRoute === 'analytics' && (
        <>
          <EquityCurveChart />
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
            <DrawdownAnalysis />
            <HourlyDistribution />
          </div>
          <PerformanceHeatmap />
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
            <DistributionChart />
            <CorrelationMatrix />
          </div>
          <CorrelationScatter />
          <MonteCarlo />
          <TradeHistoryTable />
          <PerformanceAnalytics />
        </>
      )}

      {activeRoute === 'calendar' && <MacroCalendarPanel />}

      {activeRoute === 'livestream' && <LivestreamPanel />}

      {activeRoute === 'settings' && <SettingsPanel />}

      {activeRoute === 'pricing' && (
        <PricingView
          onSelectPlan={(plan, cycle) => {
            setCheckoutSelection({ plan, cycle });
            setActiveRoute('checkout');
          }}
          onOpenBillingPortal={() => setActiveRoute('billing')}
          onOpenAffiliate={() => setActiveRoute('affiliate')}
        />
      )}

      {activeRoute === 'checkout' && (
        <CheckoutView
          initialPlan={checkoutSelection.plan}
          initialCycle={checkoutSelection.cycle}
          onBackToPricing={() => setActiveRoute('pricing')}
          onOpenBillingPortal={() => setActiveRoute('billing')}
        />
      )}

      {activeRoute === 'billing' && (
        <BillingPortalView
          onGoToCheckout={(plan, cycle) => {
            setCheckoutSelection({ plan, cycle });
            setActiveRoute('checkout');
          }}
          onGoToPricing={() => setActiveRoute('pricing')}
        />
      )}

      {activeRoute === 'affiliate' && <AffiliateView />}

      {activeRoute === 'login' && (
        <div className="py-6">
          <LoginView
            onSuccess={() => setActiveRoute('overview')}
            onNavigateRegister={() => setActiveRoute('register')}
            onNavigateForgot={() => setActiveRoute('forgot-password')}
          />
        </div>
      )}

      {activeRoute === 'register' && (
        <div className="py-6">
          <RegisterView
            onSuccess={() => setActiveRoute('overview')}
            onNavigateLogin={() => setActiveRoute('login')}
          />
        </div>
      )}

      {activeRoute === 'forgot-password' && (
        <div className="py-6">
          <ForgotPasswordView
            onNavigateLogin={() => setActiveRoute('login')}
          />
        </div>
      )}

      {activeRoute === 'admin' && (
        <AdminUsersPanel onOpenLogin={() => setActiveRoute('login')} />
      )}
    </motion.div>
  );
}
