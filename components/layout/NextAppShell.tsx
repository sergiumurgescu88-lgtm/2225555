'use client';

import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { MainLayout } from '@/components/layout/MainLayout';
import type { NavRoute } from '@/types/trading';

const PATH_TO_ROUTE: Record<string, NavRoute> = {
  '/': 'overview',
  '/terminal': 'terminal',
  '/signals': 'signals',
  '/copy-trading': 'copy-trading',
  '/copy-trades': 'copy-trades',
  '/apply-trader': 'apply-trader',
  '/trader-dashboard': 'trader-dashboard',
  '/positions': 'positions',
  '/analytics': 'analytics',
  '/calendar': 'calendar',
  '/livestream': 'livestream',
  '/settings': 'settings',
  '/pricing': 'pricing',
  '/checkout': 'checkout',
  '/billing': 'billing',
  '/affiliate': 'affiliate',
  '/login': 'login',
  '/register': 'register',
  '/forgot-password': 'forgot-password',
  '/admin': 'admin',
};

const ROUTE_TO_PATH: Record<NavRoute, string> = {
  overview: '/',
  terminal: '/terminal',
  signals: '/signals',
  'copy-trading': '/copy-trading',
  'trader-profile': '/traders/elena-rostova',
  'copy-trades': '/copy-trades',
  'apply-trader': '/apply-trader',
  'trader-dashboard': '/trader-dashboard',
  positions: '/positions',
  analytics: '/analytics',
  calendar: '/calendar',
  livestream: '/livestream',
  settings: '/settings',
  pricing: '/pricing',
  checkout: '/checkout',
  billing: '/billing',
  affiliate: '/affiliate',
  login: '/login',
  register: '/register',
  'forgot-password': '/forgot-password',
  admin: '/admin',
};

export function NextAppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const currentRoute: NavRoute = pathname.startsWith('/traders/')
    ? 'trader-profile'
    : PATH_TO_ROUTE[pathname] ?? 'overview';

  return (
    <MainLayout
      routeOverride={currentRoute}
      onRouteChange={(nextRoute) => {
        const targetPath = ROUTE_TO_PATH[nextRoute];
        if (targetPath && targetPath !== pathname) {
          router.push(targetPath);
        }
      }}
    >
      {children}
    </MainLayout>
  );
}
