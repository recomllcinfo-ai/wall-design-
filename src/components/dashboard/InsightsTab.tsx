import React, { useMemo, useState } from 'react';
import { Bell, Plus, Trash2, PieChart, Users, CheckCircle2, Clock } from 'lucide-react';
import { useWallet } from '../../context/WalletContext';
import { formatFiat } from '../../services/cryptoPrices';
import { timeAgo } from '../../utils/time';

const COLORS = ['#6366f1', '#8b5cf6', '#10b981', '#f59e0b', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#14b8a6', '#a855f7'];

// ─── Allocation breakdown (donut + legend) ───────────────────────────────────
const AllocationCard: React.FC = () => {
  const { tokens, currency, balancesHidden } = useWallet();

  const holdings = useMemo(() => {
    const rows = tokens
      .filter(t => t.balance > 0 && t.priceUsd > 0)
      .map(t => ({ symbol: t.symbol, name: t.name, value: t.balance * t.priceUsd }))
      .sort((a, b) => b.value - a.value);
    const total = rows.reduce((s, r) => s + r.value, 0);
    return { rows, total };
  }, [tokens]);

  const radius = 40;
  const circ = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 p-4">
      <div className="flex items-center space-x-2 mb-3">
        <PieChart className="w-4 h-4 text-indigo-400" />
        <h3 className="text-sm font-bold text-white">Allocation</h3>
      </div>

      {holdings.rows.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">No priced holdings to break down yet.</div>
      ) : balancesHidden ? (
        <div className="py-8 text-center text-xs text-slate-500">Balances are hidden. Use the eye icon on the portfolio card to reveal.</div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="relative shrink-0">
            <svg viewBox="0 0 100 100" width="128" height="128" className="-rotate-90">
              <circle cx="50" cy="50" r={radius} fill="none" stroke="#1e293b" strokeWidth="12" />
              {holdings.rows.map((r, i) => {
                const pct = r.value / holdings.total;
                const dash = pct * circ;
                const el = (
                  <circle
                    key={r.symbol}
                    cx="50" cy="50" r={radius} fill="none"
                    stroke={COLORS[i % COLORS.length]}
                    strokeWidth="12"
                    strokeDasharray={`${dash} ${circ - dash}`}
                    strokeDashoffset={-offset}
                    strokeLinecap="butt"
                  />
                );
                offset += dash;
                return el;
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold">Total</span>
              <span className="text-[11px] font-bold text-white">{formatFiat(holdings.total, currency)}</span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-1.5 max-h-44 overflow-y-auto pr-1">
            {holdings.rows.map((r, i) => {
              const pct = (r.value / holdings.total) * 100;
              return (
                <div key={r.symbol} className="flex items-center justify-between text-xs gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                    <span className="font-semibold text-slate-200">{r.symbol}</span>
                    <span className="text-slate-500 truncate hidden sm:inline">{r.name}</span>
                  </div>
                  <div className="flex items-center space-x-2 shrink-0">
                    <span className="text-slate-300 font-mono">{formatFiat(r.value, currency)}</span>
                    <span className="text-slate-500 w-12 text-right">{pct.toFixed(1)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Price alerts ────────────────────────────────────────────────────────────
const PriceAlertsCard: React.FC = () => {
  const { tokens, currency, alerts, addAlert, removeAlert } = useWallet();
  const [symbol, setSymbol] = useState('BTC');
  const [direction, setDirection] = useState<'above' | 'below'>('above');
  const [target, setTarget] = useState('');

  const selected = tokens.find(t => t.symbol === symbol);
  const targetNum = parseFloat(target);
  const valid = symbol && isFinite(targetNum) && targetNum > 0;

  const handleAdd = () => {
    if (!valid) return;
    addAlert(symbol, direction, targetNum);
    setTarget('');
  };

  return (
    <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 p-4">
      <div className="flex items-center space-x-2 mb-1">
        <Bell className="w-4 h-4 text-amber-400" />
        <h3 className="text-sm font-bold text-white">Price Alerts</h3>
      </div>
      <p className="text-[11px] text-slate-500 mb-3">
        Get an in-app notification when a coin crosses your target. Checked every 30s while the app is open.
      </p>

      {/* New alert form */}
      <div className="grid grid-cols-12 gap-2 mb-3">
        <select
          value={symbol}
          onChange={e => setSymbol(e.target.value)}
          className="col-span-4 px-2 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
          aria-label="Alert asset"
        >
          {tokens.map(t => <option key={t.id} value={t.symbol}>{t.symbol}</option>)}
        </select>
        <select
          value={direction}
          onChange={e => setDirection(e.target.value as 'above' | 'below')}
          className="col-span-3 px-2 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
          aria-label="Alert direction"
        >
          <option value="above">Above</option>
          <option value="below">Below</option>
        </select>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={target}
          onChange={e => setTarget(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleAdd(); }}
          placeholder={selected && selected.priceUsd > 0 ? selected.priceUsd.toFixed(2) : 'Target USD'}
          className="col-span-3 px-2 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          aria-label="Target price in USD"
        />
        <button
          onClick={handleAdd}
          disabled={!valid}
          className="col-span-2 flex items-center justify-center rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold transition-all"
          aria-label="Add alert"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Existing alerts */}
      {alerts.length === 0 ? (
        <div className="py-4 text-center text-xs text-slate-500">No alerts yet. Add one above.</div>
      ) : (
        <div className="space-y-1.5">
          {alerts.map(a => (
            <div key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <div className="flex items-center space-x-2 min-w-0">
                {a.triggeredAt
                  ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  : <Clock className="w-4 h-4 text-amber-400 shrink-0" />}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-200 truncate">
                    {a.symbol} goes {a.direction} {formatFiat(a.targetUsd, 'USD')}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {a.triggeredAt
                      ? `Triggered ${timeAgo(a.triggeredAt)}`
                      : `Active · set ${timeAgo(a.createdAt)}`}
                    {currency !== 'USD' && !a.triggeredAt ? ` · target ≈ ${formatFiat(a.targetUsd, currency)}` : ''}
                  </div>
                </div>
              </div>
              <button
                onClick={() => removeAlert(a.id)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                title="Remove alert"
                aria-label={`Remove alert for ${a.symbol}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── Multi-account overview ──────────────────────────────────────────────────
const AccountsOverviewCard: React.FC = () => {
  const { accountSummaries, totalNetWorthAll, activeAccount, switchAccount, balancesHidden, currency } = useWallet();

  return (
    <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center space-x-2">
          <Users className="w-4 h-4 text-indigo-400" />
          <h3 className="text-sm font-bold text-white">All Accounts</h3>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Combined</div>
          <div className="text-sm font-extrabold text-white">
            {balancesHidden ? '$••••••••' : formatFiat(totalNetWorthAll, currency)}
          </div>
        </div>
      </div>

      {accountSummaries.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">No accounts yet.</div>
      ) : (
        <div className="space-y-2">
          {accountSummaries.map(({ account, totalUsd, holdings }) => {
            const isActive = activeAccount?.id === account.id;
            return (
              <div
                key={account.id}
                className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                  isActive ? 'border-indigo-500/40 bg-indigo-500/5' : 'border-slate-800/80 bg-slate-950/50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center space-x-1.5">
                    <span className="text-xs font-bold text-white truncate">{account.name}</span>
                    {account.isDemo && (
                      <span className="text-[9px] font-semibold uppercase tracking-wide px-1 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25">Demo</span>
                    )}
                    {isActive && (
                      <span className="text-[9px] font-semibold uppercase tracking-wide px-1 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">Active</span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                    {holdings.length === 0
                      ? 'No assets'
                      : balancesHidden
                        ? '••••'
                        : holdings.slice(0, 4).map(h => h.symbol).join(' · ') + (holdings.length > 4 ? ` +${holdings.length - 4}` : '')}
                  </div>
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  <div className="text-xs font-bold text-slate-200 font-mono">
                    {balancesHidden ? '••••••' : formatFiat(totalUsd, currency)}
                  </div>
                  {!isActive && (
                    <button
                      onClick={() => switchAccount(account.id)}
                      className="px-2 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 text-white text-[10px] font-semibold transition-all"
                    >
                      Switch
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/** Insights tab: allocation, price alerts and the all-accounts overview. */
export const InsightsTab: React.FC = () => {
  return (
    <div className="space-y-3">
      <AllocationCard />
      <AccountsOverviewCard />
      <PriceAlertsCard />
    </div>
  );
};
