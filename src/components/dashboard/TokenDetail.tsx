import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import { LineChart, type LinePoint } from './LineChart';
import { useWallet } from '../../context/WalletContext';
import {
  fetchPriceHistory,
  formatCryptoAmount,
  formatFiat,
  seriesChangePct,
  type ChartRange,
  type PricePoint,
} from '../../services/cryptoPrices';
import { NETWORKS } from '../../services/mockBlockchain';
import { formatShortDate } from '../../utils/time';

interface TokenDetailProps {
  tokenId: string;
  onBack: () => void;
  onSend: (tokenId: string) => void;
  onReceive: () => void;
  onSwap: () => void;
}

const RANGES: ChartRange[] = ['1D', '1W', '1M', '1Y'];

/** Token detail view: live price chart, 24h/7d/30d change, holdings and actions. */
export const TokenDetail: React.FC<TokenDetailProps> = ({ tokenId, onBack, onSend, onReceive, onSwap }) => {
  const { tokens, currency, balancesHidden } = useWallet();
  const token = tokens.find(t => t.id === tokenId);
  const [range, setRange] = useState<ChartRange>('1W');
  const [series, setSeries] = useState<PricePoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changes, setChanges] = useState<{ d1: number | null; d7: number | null; d30: number | null }>(
    { d1: null, d7: null, d30: null }
  );

  const symbol = token?.symbol ?? '';

  // Range chart data
  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchPriceHistory([symbol], range)
      .then(data => {
        if (cancelled) return;
        setSeries(data[symbol] ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setSeries([]);
        setError('Could not load price history');
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [symbol, range]);

  // 24h / 7d / 30d changes
  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    Promise.all([
      fetchPriceHistory([symbol], '1D').catch(() => ({} as Record<string, PricePoint[]>)),
      fetchPriceHistory([symbol], '1W').catch(() => ({} as Record<string, PricePoint[]>)),
      fetchPriceHistory([symbol], '1M').catch(() => ({} as Record<string, PricePoint[]>)),
    ]).then(([d1, d7, d30]) => {
      if (cancelled) return;
      setChanges({
        d1: seriesChangePct(d1[symbol] ?? []),
        d7: seriesChangePct(d7[symbol] ?? []),
        d30: seriesChangePct(d30[symbol] ?? []),
      });
    });
    return () => { cancelled = true; };
  }, [symbol]);

  const chartData = useMemo<LinePoint[]>(
    () => series.map(p => ({ t: p.t, v: p.price })),
    [series]
  );

  if (!token) {
    return (
      <div className="space-y-3">
        <button
          onClick={onBack}
          className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-300 hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-8 text-center text-sm text-slate-400">
          Asset not found.
        </div>
      </div>
    );
  }

  const isPositive = token.change24h >= 0;
  const networkName = NETWORKS[token.networkId]?.name ?? token.networkId;
  const holdingValue = token.balance * token.priceUsd;

  const changeBadge = (label: string, pct: number | null) => (
    <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">{label}</div>
      <div className={`text-xs font-bold mt-0.5 ${
        pct == null ? 'text-slate-500' : pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
      }`}>
        {pct == null ? '—' : `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to assets
        </button>
        <span className="text-[10px] font-mono text-slate-500 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-md">
          {networkName}
        </span>
      </div>

      {/* Price card */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950/30 to-slate-900 border border-indigo-500/20 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3 min-w-0">
            <img
              src={token.icon}
              alt={token.symbol}
              onError={e => { const img = e.currentTarget; img.onerror = null; img.src = `https://placehold.co/40x40/1e2030/6366f1?text=${token.symbol[0]}`; }}
              className="w-10 h-10 rounded-full bg-slate-800 p-0.5 border border-slate-700/50 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="font-bold text-base text-white leading-tight truncate">{token.name}</div>
              <div className="text-xs text-slate-400">{token.symbol}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              {token.priceUsd > 0 ? formatFiat(token.priceUsd, currency) : '—'}
            </div>
            {token.priceUsd > 0 && (
              <div className={`text-xs font-semibold inline-flex items-center ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                {isPositive ? <TrendingUp className="w-3 h-3 mr-1" /> : <TrendingDown className="w-3 h-3 mr-1" />}
                {isPositive ? '+' : ''}{token.change24h.toFixed(2)}% (24h)
              </div>
            )}
          </div>
        </div>

        {/* Range chart */}
        <div className="mt-4">
          <div className="flex items-center justify-end mb-1.5">
            <div className="flex bg-slate-950 p-0.5 border border-slate-800 rounded-lg text-[10px] font-semibold">
              {RANGES.map(r => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`px-2 py-1 rounded-md transition-all ${
                    range === r ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <LineChart
            data={chartData}
            height={170}
            formatValue={v => formatFiat(v, currency)}
            formatTime={t => range === '1D'
              ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
              : formatShortDate(t)}
            emptyLabel={loading ? 'Loading chart…' : error ?? 'Chart not available for this asset'}
          />
        </div>

        {/* Performance tiles */}
        <div className="grid grid-cols-3 gap-2 mt-3">
          {changeBadge('24h', changes.d1)}
          {changeBadge('7d', changes.d7)}
          {changeBadge('30d', changes.d30)}
        </div>
      </div>

      {/* Holdings */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 p-4">
        <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">Your holdings</div>
        {token.balance > 0 ? (
          balancesHidden ? (
            <div className="font-bold text-lg text-slate-300 font-mono">•••••• {token.symbol}</div>
          ) : (
            <div className="flex items-baseline justify-between gap-2">
              <div className="font-bold text-lg text-white font-mono">
                {formatCryptoAmount(token.balance)} <span className="text-slate-400 text-sm font-normal">{token.symbol}</span>
              </div>
              <div className="text-sm text-slate-300 font-semibold">{formatFiat(holdingValue, currency)}</div>
            </div>
          )
        ) : (
          <div className="text-sm text-slate-500">You don't hold any {token.symbol} yet.</div>
        )}

        <div className="grid grid-cols-3 gap-2 mt-3">
          <button
            onClick={() => onSend(token.id)}
            className="flex items-center justify-center space-x-1.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-all active:scale-95"
          >
            <ArrowUpRight className="w-4 h-4" /> <span>Send</span>
          </button>
          <button
            onClick={onReceive}
            className="flex items-center justify-center space-x-1.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/60 text-xs font-semibold transition-all active:scale-95"
          >
            <ArrowDownLeft className="w-4 h-4" /> <span>Receive</span>
          </button>
          <button
            onClick={onSwap}
            className="flex items-center justify-center space-x-1.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/60 text-xs font-semibold transition-all active:scale-95"
          >
            <ArrowLeftRight className="w-4 h-4 text-purple-400" /> <span>Swap</span>
          </button>
        </div>
      </div>
    </div>
  );
};
