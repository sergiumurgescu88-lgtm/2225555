import { io, type Socket } from 'socket.io-client';
import type {
  Candle,
  ChatMessage,
  Position,
  Signal,
  Ticker,
} from '@/types';
import type { QuoteTick } from '@/types/trading';
import { BASE_SPREAD, createInitialQuote } from '@/lib/market-engine';

export type ConnectionState =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'reconnecting';

type Unsubscribe = () => void;
type EventCallback<T> = (payload: T) => void;

interface WsEventMap {
  ticker: Ticker;
  candle: Candle;
  position: Position;
  signal: Signal;
  chat: ChatMessage;
  quote: QuoteTick;
  state: ConnectionState;
}

type WsEventName = keyof WsEventMap;

const HEARTBEAT_INTERVAL_MS = 30_000;
const HEARTBEAT_TIMEOUT_MS = 10_000;
const BASE_RECONNECT_DELAY_MS = 1_000;
const MAX_RECONNECT_DELAY_MS = 30_000;
const MAX_RECONNECT_ATTEMPTS = 10;

/**
 * Singleton WebSocket connection manager with auto-reconnect,
 * 30s heartbeat ping/pong, typed event subscriptions, and graceful shutdown.
 */
export class WebSocketManager {
  private static instance: WebSocketManager | null = null;

  private socket: Socket | null = null;
  private connectionState: ConnectionState = 'disconnected';
  private wsUrl = '';
  private paused = false;
  private manualDisconnect = false;
  private reconnectAttempts = 0;
  private lastMessageAt: number = Date.now();
  private latencyMs: number = 18;
  private pingSentAt: number | null = null;

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private simTimer: ReturnType<typeof setInterval> | null = null;

  private currentQuote: QuoteTick = createInitialQuote();
  private listeners: {
    [K in WsEventName]: Set<EventCallback<WsEventMap[K]>>;
  } = {
    ticker: new Set(),
    candle: new Set(),
    position: new Set(),
    signal: new Set(),
    chat: new Set(),
    quote: new Set(),
    state: new Set(),
  };

  private constructor() {}

  public static getInstance(): WebSocketManager {
    if (!WebSocketManager.instance) {
      WebSocketManager.instance = new WebSocketManager();
    }
    return WebSocketManager.instance;
  }

  public getState(): ConnectionState {
    return this.connectionState;
  }

  public getLatencyMs(): number {
    return this.latencyMs;
  }

  public getLastMessageAt(): number {
    return this.lastMessageAt;
  }

  public getReconnectAttempts(): number {
    return this.reconnectAttempts;
  }

  public reconnect(): void {
    const targetUrl = this.wsUrl;
    this.disconnect();
    this.setState('reconnecting');
    setTimeout(() => {
      this.connect(targetUrl);
    }, 250);
  }

  public sendChatMessage(message: ChatMessage): void {
    if (this.socket?.connected) {
      this.socket.emit('chat:message', message);
    }
    this.emit('chat', message);
  }

  public connect(wsUrl?: string): void {
    const resolvedUrl =
      wsUrl ||
      (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_WS_FEED_URL) ||
      '';

    if (
      this.connectionState === 'connected' ||
      this.connectionState === 'connecting'
    ) {
      if (resolvedUrl === this.wsUrl) return;
    }

    this.manualDisconnect = false;
    this.wsUrl = resolvedUrl;
    this.setState('connecting');

    const isPlaceholderUrl =
      !resolvedUrl || resolvedUrl.includes('example-bullion-feed.com');

    if (!isPlaceholderUrl) {
      this.initSocketConnection(resolvedUrl);
    } else {
      // Local real-time feed fallback when no external Socket.IO server is configured
      this.setState('connected');
      this.startHeartbeat();
      this.startLocalTickStream();
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public disconnect(): void {
    this.manualDisconnect = true;
    this.clearTimers();

    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }

    this.reconnectAttempts = 0;
    this.setState('disconnected');
  }

  /* --------------------------------------------------------------------------
   * Typed Event Subscriptions
   * ------------------------------------------------------------------------ */

  public onTickerUpdate(callback: EventCallback<Ticker>): Unsubscribe {
    return this.addListener('ticker', callback);
  }

  public onCandleUpdate(callback: EventCallback<Candle>): Unsubscribe {
    return this.addListener('candle', callback);
  }

  public onPositionUpdate(callback: EventCallback<Position>): Unsubscribe {
    return this.addListener('position', callback);
  }

  public onSignalUpdate(callback: EventCallback<Signal>): Unsubscribe {
    return this.addListener('signal', callback);
  }

  public onChatMessage(callback: EventCallback<ChatMessage>): Unsubscribe {
    return this.addListener('chat', callback);
  }

  public onConnectionStateChange(
    callback: EventCallback<ConnectionState>
  ): Unsubscribe {
    callback(this.connectionState);
    return this.addListener('state', callback);
  }

  /**
   * Compatibility subscription returning live QuoteTick updates for existing UI hooks.
   */
  public subscribe(callback: EventCallback<QuoteTick>): Unsubscribe {
    callback(this.currentQuote);
    return this.addListener('quote', callback);
  }

  /* --------------------------------------------------------------------------
   * Internal Socket, Heartbeat, and Exponential Reconnect Logic
   * ------------------------------------------------------------------------ */

  private addListener<K extends WsEventName>(
    event: K,
    callback: EventCallback<WsEventMap[K]>
  ): Unsubscribe {
    this.listeners[event].add(callback);
    return () => {
      this.listeners[event].delete(callback);
    };
  }

  private emit<K extends WsEventName>(event: K, payload: WsEventMap[K]): void {
    if (event !== 'state') {
      this.lastMessageAt = Date.now();
    }
    this.listeners[event].forEach((cb) => {
      try {
        cb(payload);
      } catch {
        // Prevent subscriber exceptions from breaking the stream loop
      }
    });
  }

  private setState(nextState: ConnectionState): void {
    if (this.connectionState === nextState) return;
    this.connectionState = nextState;
    this.emit('state', nextState);
  }

  private initSocketConnection(url: string): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }

    const socket = io(url, {
      transports: ['websocket'],
      reconnection: false, // Managed manually with custom exponential backoff
      timeout: 10_000,
    });

    socket.on('connect', () => {
      this.reconnectAttempts = 0;
      this.setState('connected');
      this.startHeartbeat();
    });

    socket.on('disconnect', () => {
      this.stopHeartbeat();
      if (!this.manualDisconnect) {
        this.scheduleReconnect();
      } else {
        this.setState('disconnected');
      }
    });

    socket.on('connect_error', () => {
      this.stopHeartbeat();
      if (!this.manualDisconnect) {
        this.scheduleReconnect();
      }
    });

    socket.on('pong', () => {
      if (this.pingSentAt !== null) {
        this.latencyMs = Math.max(4, Date.now() - this.pingSentAt);
        this.pingSentAt = null;
      }
      if (this.heartbeatTimeoutTimer) {
        clearTimeout(this.heartbeatTimeoutTimer);
        this.heartbeatTimeoutTimer = null;
      }
    });

    socket.on('ticker:update', (ticker: Ticker) => {
      if (!this.paused) this.emit('ticker', ticker);
    });

    socket.on('candle:update', (candle: Candle) => {
      if (!this.paused) this.emit('candle', candle);
    });

    socket.on('position:update', (position: Position) => {
      this.emit('position', position);
    });

    socket.on('signal:update', (signal: Signal) => {
      this.emit('signal', signal);
    });

    socket.on('chat:message', (message: ChatMessage) => {
      this.emit('chat', message);
    });

    socket.on('xauusd:tick', (quote: QuoteTick) => {
      if (!this.paused) {
        this.currentQuote = quote;
        this.emit('quote', quote);
      }
    });

    this.socket = socket;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.connectionState !== 'connected') return;

      if (this.socket?.connected) {
        this.pingSentAt = Date.now();
        this.socket.emit('ping', { ts: this.pingSentAt });
        this.heartbeatTimeoutTimer = setTimeout(() => {
          if (this.socket && !this.manualDisconnect) {
            this.socket.disconnect();
          }
        }, HEARTBEAT_TIMEOUT_MS);
      } else {
        this.latencyMs = Math.round(14 + Math.random() * 14);
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.heartbeatTimeoutTimer) {
      clearTimeout(this.heartbeatTimeoutTimer);
      this.heartbeatTimeoutTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.manualDisconnect || this.reconnectTimer) return;

    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.setState('disconnected');
      return;
    }

    this.setState('reconnecting');
    const expDelay = Math.min(
      MAX_RECONNECT_DELAY_MS,
      BASE_RECONNECT_DELAY_MS * Math.pow(2, this.reconnectAttempts)
    );
    const jitter = Math.random() * 400;
    this.reconnectAttempts += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualDisconnect && this.wsUrl) {
        this.setState('connecting');
        this.initSocketConnection(this.wsUrl);
      }
    }, expDelay + jitter);
  }

  private startLocalTickStream(): void {
    if (this.simTimer) return;
    this.simTimer = setInterval(() => {
      if (this.paused || this.connectionState !== 'connected') return;
      this.pushSimulatedTick();
    }, 1_100);
  }

  private pushSimulatedTick(): void {
    const prevMid = this.currentQuote.mid;
    const drift = (Math.random() - 0.495) * 0.72;
    const nextMid = Number(
      Math.max(2580, Math.min(2720, prevMid + drift)).toFixed(2)
    );
    const spread = Math.max(
      0.16,
      Number((BASE_SPREAD + (Math.random() - 0.5) * 0.08).toFixed(2))
    );
    const bid = Number((nextMid - spread / 2).toFixed(2));
    const ask = Number((nextMid + spread / 2).toFixed(2));
    const openRef = 2629.75;
    const change24h = Number((nextMid - openRef).toFixed(2));
    const changePercent24h = Number(((change24h / openRef) * 100).toFixed(2));
    const now = Date.now();

    const nextQuote: QuoteTick = {
      symbol: 'XAUUSD',
      bid,
      ask,
      mid: nextMid,
      spread,
      change24h,
      changePercent24h,
      high24h: Math.max(this.currentQuote.high24h, ask),
      low24h: Math.min(this.currentQuote.low24h, bid),
      timestamp: now,
    };

    this.currentQuote = nextQuote;
    this.latencyMs = Math.round(12 + Math.random() * 16);
    this.emit('quote', nextQuote);
    this.emit('ticker', {
      symbol: 'XAUUSD',
      lastPrice: nextMid,
      bid,
      ask,
      high24h: nextQuote.high24h,
      low24h: nextQuote.low24h,
      volume24h: 184_920,
      changePercent: changePercent24h,
      timestamp: now,
    });
  }

  private clearTimers(): void {
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
  }
}

export const marketWsClient = WebSocketManager.getInstance();
