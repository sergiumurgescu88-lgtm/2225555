'use client';

import { useEffect, useMemo } from 'react';
import { marketWsClient } from '@/lib/websocket';
import { generateOrderBook } from '@/lib/market-engine';
import { useTradingStore } from '@/hooks/useTradingStore';

export function useMarketStream() {
  const isStreaming = useTradingStore((s) => s.isStreaming);
  const wsUrl = useTradingStore((s) => s.settings.wsUrl);
  const quote = useTradingStore((s) => s.quote);
  const applyQuoteTick = useTradingStore((s) => s.applyQuoteTick);

  useEffect(() => {
    marketWsClient.connect(wsUrl);
    const unsubscribe = marketWsClient.subscribe((tick) => {
      applyQuoteTick(tick);
    });

    return () => {
      unsubscribe();
    };
  }, [wsUrl, applyQuoteTick]);

  useEffect(() => {
    marketWsClient.setPaused(!isStreaming);
  }, [isStreaming]);

  const orderBook = useMemo(
    () => generateOrderBook(quote.bid, quote.ask),
    [quote.bid, quote.ask]
  );

  return {
    quote,
    orderBook,
    isStreaming,
  };
}
