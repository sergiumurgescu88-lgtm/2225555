'use client';

import { QueryClient, useQuery } from '@tanstack/react-query';
import {
  getAccount,
  getCandles,
  getMarketData,
  getPositions,
  getSignals,
} from '@/lib/api';

/**
 * Shared TanStack Query configuration.
 * Note: In TanStack Query v5, `gcTime` supersedes `cacheTime` (5 minutes).
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60, // 1 minute
        gcTime: 1000 * 60 * 5, // 5 minutes (cacheTime equivalent in v5)
        retry: 3,
        refetchOnWindowFocus: true,
      },
    },
  });
}

export const queryClient = createQueryClient();

export const QUERY_KEYS = {
  ticker: (symbol: string) => ['market', 'ticker', symbol] as const,
  candles: (symbol: string, timeframe: string, limit: number) =>
    ['market', 'candles', symbol, timeframe, limit] as const,
  account: ['ftmo', 'account'] as const,
  positions: ['trading', 'positions'] as const,
  signals: ['trading', 'signals'] as const,
};

/**
 * Fetch and cache top-of-book & 24h market summary for a symbol.
 */
export function useTicker(symbol = 'XAUUSD') {
  return useQuery({
    queryKey: QUERY_KEYS.ticker(symbol),
    queryFn: () => getMarketData(symbol),
    enabled: Boolean(symbol),
  });
}

/**
 * Fetch and cache OHLCV candlestick bars for a symbol and timeframe.
 */
export function useCandles(
  symbol = 'XAUUSD',
  timeframe = '15m',
  limit = 160
) {
  return useQuery({
    queryKey: QUERY_KEYS.candles(symbol, timeframe, limit),
    queryFn: () => getCandles(symbol, timeframe, limit),
    enabled: Boolean(symbol && timeframe),
  });
}

/**
 * Fetch and cache FTMO evaluation/funded account balance, equity, and limits.
 */
export function useAccount() {
  return useQuery({
    queryKey: QUERY_KEYS.account,
    queryFn: () => getAccount(),
  });
}

/**
 * Fetch and cache currently open trading positions.
 */
export function usePositions() {
  return useQuery({
    queryKey: QUERY_KEYS.positions,
    queryFn: () => getPositions(),
  });
}

/**
 * Fetch and cache active AI and manual trading signals.
 */
export function useSignals() {
  return useQuery({
    queryKey: QUERY_KEYS.signals,
    queryFn: () => getSignals(),
  });
}
