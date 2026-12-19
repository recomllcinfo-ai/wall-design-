import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  CreditCard,
  TrendingUp,
  Eye,
  EyeOff,
  Activity,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { useWallet } from '../../context/WalletContext';
import { formatFiat } from '../../services/cryptoPrices';
import { timeAgo } from '../../utils/time';

interface PortfolioCardProps {
  onOpenSend: () => void;
  onOpenReceive: () => void;
  onOpenSwap: () => void;
  onOpenOfframp: () => void;
}

/** Ticking "Updated Xs ago" label. */
export const UpdatedAgo: React.FC<{ date: Date | null; className?: string }> = ({ date, className }) => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 5_000);
    return () => clearInterval(id);
  }, []);
  if (!date) return null;
  return <span className={className}>{`Updated ${timeAgo(date)}`}</span>;
};

export const PortfolioCard: React.FC<PortfolioCardProps> = ({
  onOpenSend,
  onOpenReceive,
  onOpenSwap,
  onOpenOfframp,
}) => {
  const {
    tokens, currency, isLivePriceLoading, priceFeedStatus, lastPriceUpdate,
    balancesHidden, toggleBalancesHidden, refreshLivePrices,
  } = useWallet();

  // Compute total USD value across all tokens
  const totalUsd = tokens.reduce((sum, t) => sum + t.balance * t.priceUsd, 0);

  // Compute weighted 24h change %
  const totalChangeUsd = tokens.reduce((sum, t) => {
    const value = t.balance * t.priceUsd;
    const oldPrice = t.priceUsd / (1 + t.change24h / 100);
    const oldValue = t.balance * oldPrice;
    return sum + (value - oldValue);
  }, 0);

  const weightedChangePercent = totalUsd > 0 ? (totalChangeUsd / (totalUsd - totalChangeUsd)) * 100 : 0;
  const isPositive = weightedChangePercent >= 0;

  const feedBadge = (() => {
    switch (priceFeedStatus) {
      case 'live':
        return {
          wrapper: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300',
          dot: 'bg-emerald-400',
          label: 'Live Market Feed',
          icon: <Activity className="w-3 h-3 inline mr-0.5" />,
        };
      case 'connecting':
        return {
          wrapper: 'bg-slate-500/10 border-slate-500/25 text-slate-300',
          dot: 'bg-slate-400 animate-pulse',
          label: 'Connecting…',
          icon: <RefreshCw className="w-3 h-3 inline mr-0.5 animate-spin" />,
        };
      case 'stale':
        return {
          wrapper: 'bg-amber-500/10 border-amber-500/25 text-amber-300',
          dot: 'bg-amber-400',
          label: 'Feed delayed — last known prices',
          icon: <RefreshCw className="w-3 h-3 inline mr-0.5" />,
        };
      case 'offline':
      default:
        return {
          wrapper: 'bg-rose-500/10 border-rose-500/25 text-rose-300',
          dot: 'bg-rose-400',
          label: 'Market feed offline',
          icon: <WifiOff className="w-3 h-3 inline mr-0.5" />,
        };
    }
  })();

  return (
    <div className="relative overflow-hidden rounded-3xl p-6 bg-gradient-to-br from-slate-900 via-indigo-950/40 to-slate-900 border border-indigo-500/20 shadow-2xl">
      {/* Background glow effects */}
      <div className="absolute top-0 right-0 -mt-8 -mr-8 w-48 h-48 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 -mb-8 -ml-8 w-48 h-48 bg-purple-500/15 rounded-full blur-3xl pointer-events-none" />

      {/* Top row: Label & Live Feed Indicator */}
      <div className="relative z-10 flex items-center justify-between mb-2 gap-2">
        <div className="flex items-center space-x-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Total Net Worth
          </span>
          <button
            onClick={toggleBalancesHidden}
            className="text-slate-500 hover:text-slate-300 transition-colors p-1"
            title={balancesHidden ? 'Show balances everywhere' : 'Hide all balances'}
            aria-label={balancesHidden ? 'Show balances' : 'Hide balances'}
          >
            {balancesHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>

        <button
          onClick={() => { void refreshLivePrices(); }}
          className={`flex items-center space-x-1.5 px-2.5 py-1 border rounded-full transition-colors ${feedBadge.wrapper}`}
          title="Refresh prices now"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${feedBadge.dot}`} />
          <span className="text-[10px] font-medium flex items-center space-x-1">
            {feedBadge.icon}
            {feedBadge.label}
          </span>
        </button>
      </div>

      {/* Big Balance Number */}
      <div className="relative z-10 mb-1">
        {balancesHidden ? (
          <div className="text-3xl sm:text-4xl font-extrabold text-slate-300 tracking-wider">
            $•••••••••
          </div>
        ) : (
          <div className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            {formatFiat(totalUsd, currency)}
          </div>
        )}

        {/* 24h PnL badge */}
        {!balancesHidden && totalUsd > 0 && (
          <div className="flex items-center space-x-2 mt-2">
            <div
              className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg text-xs font-semibold ${
                isPositive
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
              }`}
            >
              <TrendingUp
                className={`w-3.5 h-3.5 ${!isPositive ? 'rotate-180 text-rose-400' : ''}`}
              />
              <span>
                {isPositive ? '+' : ''}
                {weightedChangePercent.toFixed(2)}%
              </span>
            </div>
            <span className="text-xs text-slate-400">
              ({isPositive ? '+' : ''}
              {formatFiat(totalChangeUsd, currency)} today)
            </span>
          </div>
        )}
      </div>

      {/* Last updated / loading state */}
      <div className="relative z-10 mb-4 h-4 text-[11px] text-slate-500 flex items-center space-x-1.5">
        {isLivePriceLoading && priceFeedStatus !== 'live' && (
          <RefreshCw className="w-3 h-3 animate-spin" />
        )}
        {lastPriceUpdate ? (
          <UpdatedAgo date={lastPriceUpdate} />
        ) : priceFeedStatus === 'offline' ? (
          <span>Prices unavailable — retrying every 30s</span>
        ) : (
          <span>Fetching live prices…</span>
        )}
      </div>

      {/* 4 Action Buttons */}
      <div className="relative z-10 grid grid-cols-4 gap-2 sm:gap-3 pt-1">
        {/* Send / Withdraw */}
        <button
          onClick={onOpenSend}
          className="flex flex-col items-center justify-center p-3 bg-indigo-600/90 hover:bg-indigo-500 text-white rounded-2xl shadow-lg shadow-indigo-600/25 transition-all active:scale-95 group"
        >
          <div className="p-2 bg-white/15 rounded-xl mb-1.5 group-hover:-translate-y-0.5 transition-transform">
            <ArrowUpRight className="w-5 h-5 text-white" />
          </div>
          <span className="text-xs font-semibold">Send</span>
        </button>

        {/* Receive */}
        <button
          onClick={onOpenReceive}
          className="flex flex-col items-center justify-center p-3 bg-slate-800/90 hover:bg-slate-750 text-slate-200 border border-slate-700/60 rounded-2xl transition-all active:scale-95 group"
        >
          <div className="p-2 bg-slate-700/60 rounded-xl mb-1.5 group-hover:-translate-y-0.5 transition-transform">
            <ArrowDownLeft className="w-5 h-5 text-slate-300" />
          </div>
          <span className="text-xs font-semibold">Receive</span>
        </button>

        {/* Swap */}
        <button
          onClick={onOpenSwap}
          className="flex flex-col items-center justify-center p-3 bg-slate-800/90 hover:bg-slate-750 text-slate-200 border border-slate-700/60 rounded-2xl transition-all active:scale-95 group"
        >
          <div className="p-2 bg-slate-700/60 rounded-xl mb-1.5 group-hover:-translate-y-0.5 transition-transform">
            <ArrowLeftRight className="w-5 h-5 text-purple-400" />
          </div>
          <span className="text-xs font-semibold">Swap</span>
        </button>

        {/* Cash Out / Off-ramp */}
        <button
          onClick={onOpenOfframp}
          className="flex flex-col items-center justify-center p-3 bg-slate-800/90 hover:bg-slate-750 text-slate-200 border border-slate-700/60 rounded-2xl transition-all active:scale-95 group"
        >
          <div className="p-2 bg-slate-700/60 rounded-xl mb-1.5 group-hover:-translate-y-0.5 transition-transform">
            <CreditCard className="w-5 h-5 text-emerald-400" />
          </div>
          <span className="text-xs font-semibold">Cash Out</span>
        </button>
      </div>
    </div>
  );
};
