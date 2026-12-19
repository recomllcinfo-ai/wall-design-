import type { Currency } from '../types/wallet';

export interface PriceData {
  symbol: string;
  priceUsd: number;
  change24h: number;
  sparkline: number[];
}

export interface LivePriceQuote {
  priceUsd: number;
  change24h?: number;
}

export interface LivePriceResult {
  prices: Record<string, LivePriceQuote>;
  live: boolean;
}

export type ChartRange = '1D' | '1W' | '1M' | '1Y';

export interface PricePoint {
  t: number;
  price: number;
}

// DeFiLlama coin IDs mapped to our token symbols
const LLAMA_IDS: Record<string, string> = {
  'coingecko:bitcoin':             'BTC',
  'coingecko:ethereum':            'ETH',
  'coingecko:binancecoin':         'BNB',
  'coingecko:solana':              'SOL',
  'coingecko:ripple':              'XRP',
  'coingecko:cardano':             'ADA',
  'coingecko:dogecoin':            'DOGE',
  'coingecko:avalanche-2':         'AVAX',
  'coingecko:polkadot':            'DOT',
  'coingecko:chainlink':           'LINK',
  'coingecko:uniswap':             'UNI',
  'coingecko:matic-network':       'MATIC',
  'coingecko:cosmos':              'ATOM',
  'coingecko:litecoin':            'LTC',
  'coingecko:arbitrum':            'ARB',
  'coingecko:optimism':            'OP',
  'coingecko:injective-protocol':  'INJ',
  'coingecko:aptos':               'APT',
  'coingecko:tether':              'USDT',
  'coingecko:usd-coin':            'USDC',
};

const SYMBOL_TO_LLAMA: Record<string, string> = Object.fromEntries(
  Object.entries(LLAMA_IDS).map(([id, sym]) => [sym, id])
);

export const LIVE_PRICE_SYMBOLS = Object.values(LLAMA_IDS);

function llamaIdsFor(symbols: string[]): string[] {
  return symbols.map(s => SYMBOL_TO_LLAMA[s]).filter((id): id is string => Boolean(id));
}

/**
 * Fetch current prices + 24h change from DeFiLlama.
 * Never invents fallback numbers: if the feed is unreachable the caller keeps its
 * previous (last known) prices and marks the feed as offline/stale.
 */
export async function fetchLiveCryptoPrices(): Promise<LivePriceResult> {
  const ids = Object.keys(LLAMA_IDS).join(',');
  const [res, pctRes] = await Promise.all([
    fetch(`https://coins.llama.fi/prices/current/${ids}`, { cache: 'no-store' }),
    // Real 24h % change (independent endpoint; tolerated if it fails)
    fetch(`https://coins.llama.fi/percentage/${ids}?period=24h`, { cache: 'no-store' })
      .catch(() => null),
  ]);
  if (!res.ok) throw new Error(`Price feed unavailable (${res.status})`);
  const json = await res.json();
  const coins: Record<string, { price?: number }> = json.coins || {};
  const pcts: Record<string, number> = pctRes?.ok ? (await pctRes.json()).coins || {} : {};

  const prices: Record<string, LivePriceQuote> = {};
  for (const [llamaId, sym] of Object.entries(LLAMA_IDS)) {
    const coin = coins[llamaId];
    if (typeof coin?.price === 'number' && coin.price > 0) {
      const pct = pcts[llamaId];
      prices[sym] = {
        priceUsd: coin.price,
        change24h: typeof pct === 'number' && isFinite(pct) ? +pct.toFixed(2) : undefined,
      };
    }
  }
  return { prices, live: Object.keys(prices).length > 0 };
}

// ─── Historical price charts (DeFiLlama) ─────────────────────────────────────
// Small in-memory cache so switching tabs/ranges doesn't hammer the API.
const chartCache = new Map<string, { at: number; data: Record<string, PricePoint[]> }>();
const CHART_TTL_MS = 5 * 60 * 1000;

async function fetchLlamaChart(
  symbols: string[],
  span: number,
  period: '1h' | '1d',
): Promise<Record<string, PricePoint[]>> {
  const ids = llamaIdsFor(symbols);
  if (!ids.length) return {};
  const key = `${ids.join(',')}|${span}|${period}`;
  const cached = chartCache.get(key);
  if (cached && Date.now() - cached.at < CHART_TTL_MS) return cached.data;

  const res = await fetch(
    `https://coins.llama.fi/chart/${ids.join(',')}?span=${span}&period=${period}`,
    { cache: 'no-store' }
  );
  if (!res.ok) throw new Error(`Chart feed unavailable (${res.status})`);
  const json = await res.json();
  const coins: Record<string, { prices?: { price: number; timestamp: number }[] }> = json.coins || {};
  const out: Record<string, PricePoint[]> = {};
  for (const [llamaId, sym] of Object.entries(LLAMA_IDS)) {
    const raw = coins[llamaId]?.prices;
    if (!Array.isArray(raw) || raw.length === 0) continue;
    out[sym] = raw
      .filter(p => typeof p.price === 'number' && isFinite(p.price))
      .map(p => ({ t: p.timestamp, price: p.price }));
  }
  chartCache.set(key, { at: Date.now(), data: out });
  return out;
}

/** 7-day daily series for every supported token (used for the asset-list sparklines). */
export async function fetchSparklines(symbols: string[] = LIVE_PRICE_SYMBOLS): Promise<Record<string, number[]>> {
  const series = await fetchLlamaChart(symbols, 7, '1d');
  const out: Record<string, number[]> = {};
  for (const [sym, pts] of Object.entries(series)) {
    if (pts.length >= 2) out[sym] = pts.map(p => p.price);
  }
  return out;
}

/** Historical price series for one or more tokens over a dashboard range. */
export async function fetchPriceHistory(
  symbols: string[],
  range: ChartRange,
): Promise<Record<string, PricePoint[]>> {
  switch (range) {
    case '1D': return fetchLlamaChart(symbols, 24, '1h');
    case '1W': return fetchLlamaChart(symbols, 168, '1h');
    case '1M': return fetchLlamaChart(symbols, 30, '1d');
    case '1Y': return fetchLlamaChart(symbols, 365, '1d');
  }
}

/** Percentage change between the first and last point of a series. */
export function seriesChangePct(points: PricePoint[]): number | null {
  if (points.length < 2) return null;
  const first = points[0].price;
  const last = points[points.length - 1].price;
  if (!first) return null;
  return ((last - first) / first) * 100;
}

// ─── Fiat conversion (live FX with sane offline defaults) ────────────────────
const DEFAULT_RATES: Record<Currency, number> = { USD: 1, EUR: 0.92, GBP: 0.79 };
let fiatRates: Record<Currency, number> = { ...DEFAULT_RATES };

export function setFiatRates(rates: Partial<Record<Currency, number>>) {
  fiatRates = { ...fiatRates, ...rates, USD: 1 };
}

/** Fetch USD → EUR/GBP from the ECB-backed Frankfurter API. */
export async function fetchFiatRates(): Promise<{ rates: Record<Currency, number>; live: boolean }> {
  try {
    const res = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP', { cache: 'no-store' });
    if (!res.ok) throw new Error('FX unavailable');
    const json = await res.json();
    const eur = json?.rates?.EUR;
    const gbp = json?.rates?.GBP;
    if (typeof eur === 'number' && typeof gbp === 'number' && eur > 0 && gbp > 0) {
      return { rates: { USD: 1, EUR: eur, GBP: gbp }, live: true };
    }
  } catch {
    // fall through to defaults
  }
  return { rates: { ...DEFAULT_RATES }, live: false };
}

export function formatFiat(amountUsd: number, currency: Currency = 'USD'): string {
  const rate = fiatRates[currency] ?? 1;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: amountUsd < 1 && amountUsd > 0 ? 4 : 2,
  }).format(amountUsd * rate);
}

export function formatCryptoAmount(amount: number, decimals = 4): string {
  if (amount === 0) return '0.00';
  if (amount < 0.0001) return '<0.0001';
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: decimals,
  });
}
