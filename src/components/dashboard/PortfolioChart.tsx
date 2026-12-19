import React, { useEffect, useMemo, useState } from 'react';
import { LineChart, type LinePoint } from './LineChart';
import { useWallet } from '../../context/WalletContext';
import {
  fetchPriceHistory,
  formatFiat,
  seriesChangePct,
  type ChartRange,
  type PricePoint,
} from '../../services/cryptoPrices';
import { formatShortDate } from '../../utils/time';

const RANGES: ChartRange[] = ['1D', '1W', '1M', '1Y'];

function priceAt(arr: PricePoint[] | undefined, t: number): number | null {
  if (!arr || arr.length === 0) return null;
  if (t <= arr[0].t) return arr[0].price;
  if (t >= arr[arr.length - 1].t) return arr[arr.length - 1].price;
  let lo = 0, hi = arr.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].t <= t) lo = mid; else hi = mid;
  }
  return arr[lo].price;
}

/** Net worth over 1D / 1W / 1M / 1Y: current holdings × historical prices. */
export const PortfolioChart: React.FC = () => {
  const { tokens, currency, balancesHidden } = useWallet();
  const [range, setRange] = useState<ChartRange>('1W');
  const [series, setSeries] = useState<Record<string, PricePoint[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const held = useMemo(
    () => tokens.filter(t => t.balance > 0).map(t => ({ symbol: t.symbol, balance: t.balance })),
    [tokens]
  );
  const symbolsKey = held.map(h => h.symbol).join(',');

  useEffect(() => {
    if (!symbolsKey) { setSeries({}); setError(null); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchPriceHistory(symbolsKey.split(','), range)
      .then(data => {
        if (cancelled) return;
        setSeries(data);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setSeries({});
        setError('Could not load price history');
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [symbolsKey, range]);

  const points = useMemo<LinePoint[]>(() => {
    const ref = held
      .map(h => series[h.symbol])
      .find(arr => arr && arr.length >= 2);
    if (!ref) return [];
    const out: LinePoint[] = [];
    for (const p of ref) {
      let total = 0;
      let priced = false;
      for (const h of held) {
        const price = priceAt(series[h.symbol], p.t);
        if (price != null) { total += h.balance * price; priced = true; }
      }
      if (priced && total > 0) out.push({ t: p.t, v: total });
    }
    return out;
  }, [series, held]);

  const changePct = useMemo(() => {
    if (points.length < 2) return null;
    return seriesChangePct(points.map(p => ({ t: p.t, price: p.v })));
  }, [points]);

  const isUp = (changePct ?? 0) >= 0;
  const latest = points.length ? points[points.length - 1].v : null;

  return (
    <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-bold text-white">Portfolio Performance</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {balancesHidden || latest == null
              ? 'Current holdings × historical prices'
              : `${formatFiat(latest, currency)} at latest chart point · current holdings × historical prices`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {changePct != null && !balancesHidden && (
            <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
              isUp ? 'text-emerald-400 bg-emerald-500/10' : 'text-rose-400 bg-rose-500/10'
            }`}>
              {isUp ? '+' : ''}{changePct.toFixed(2)}%
            </span>
          )}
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
      </div>

      <LineChart
        data={points}
        height={160}
        formatValue={v => formatFiat(v, currency)}
        formatTime={t => range === '1D'
          ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
          : formatShortDate(t)}
        emptyLabel={
          loading ? 'Loading history…'
          : error ? error
          : held.length === 0 ? 'No holdings to chart yet'
          : 'No history available for this range'
        }
      />
    </div>
  );
};
