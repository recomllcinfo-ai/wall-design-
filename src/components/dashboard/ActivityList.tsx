import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  CreditCard,
  CheckCircle2,
  Clock,
  XCircle,
  ChevronDown,
  ChevronUp,
  Filter,
} from 'lucide-react';
import { useWallet } from '../../context/WalletContext';
import { NETWORKS } from '../../services/mockBlockchain';
import { formatFiat, formatCryptoAmount } from '../../services/cryptoPrices';
import { formatDateTime, timeAgo } from '../../utils/time';
import type { Transaction } from '../../types/wallet';

type TypeFilter = 'all' | 'receive' | 'send' | 'swap' | 'offramp';

const TYPE_FILTERS: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'receive', label: 'Received' },
  { key: 'send', label: 'Sent' },
  { key: 'swap', label: 'Swapped' },
  { key: 'offramp', label: 'Withdrawals' },
];

const badge = (cls: string, text: string, icon: React.ReactNode) => (
  <span className={`inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-md border text-[10px] font-medium ${cls}`}>
    {icon}<span>{text}</span>
  </span>
);

const statusBadge = (tx: Transaction) => {
  if (tx.type === 'offramp') {
    if (tx.status === 'confirmed') {
      return badge('bg-emerald-500/10 text-emerald-400 border-emerald-500/30', 'Paid', <CheckCircle2 className="w-2.5 h-2.5" />);
    }
    if (tx.status === 'failed') {
      return badge('bg-rose-500/15 text-rose-300 border-rose-500/30', 'Failed', <XCircle className="w-2.5 h-2.5" />);
    }
    if (tx.status === 'processing') {
      return badge('bg-sky-500/15 text-sky-300 border-sky-500/30', 'Processing', <Clock className="w-2.5 h-2.5 animate-pulse" />);
    }
    return badge('bg-amber-500/15 text-amber-300 border-amber-500/30', 'Request received', <Clock className="w-2.5 h-2.5 animate-pulse" />);
  }
  if (tx.status === 'pending') {
    return badge('bg-amber-500/15 text-amber-300 border-amber-500/30', 'Pending', <Clock className="w-2.5 h-2.5 animate-pulse" />);
  }
  if (tx.status === 'failed') {
    return badge('bg-rose-500/15 text-rose-300 border-rose-500/30', 'Failed', <XCircle className="w-2.5 h-2.5" />);
  }
  return (
    <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 text-[10px] font-medium">
      <CheckCircle2 className="w-2.5 h-2.5" /><span>Confirmed</span>
    </span>
  );
};

const TimelineStep: React.FC<{ label: string; detail?: string; state: 'done' | 'current' | 'failed' | 'upcoming' }> = ({ label, detail, state }) => (
  <div className="flex items-start space-x-2.5">
    <div className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
      state === 'done' ? 'bg-emerald-500/20 text-emerald-400'
      : state === 'failed' ? 'bg-rose-500/20 text-rose-400'
      : state === 'current' ? 'bg-amber-500/20 text-amber-300'
      : 'bg-slate-800 text-slate-500'
    }`}>
      {state === 'done' ? <CheckCircle2 className="w-3 h-3" />
        : state === 'failed' ? <XCircle className="w-3 h-3" />
        : state === 'current' ? <Clock className="w-3 h-3" />
        : <Clock className="w-3 h-3" />}
    </div>
    <div className="min-w-0">
      <div className={`text-xs font-semibold ${
        state === 'current' ? 'text-amber-200'
        : state === 'failed' ? 'text-rose-300'
        : state === 'upcoming' ? 'text-slate-500'
        : 'text-slate-200'
      }`}>
        {label}
      </div>
      {detail && <div className="text-[11px] text-slate-500 break-words">{detail}</div>}
    </div>
  </div>
);

export const ActivityList: React.FC = () => {
  const { transactions, currency, balancesHidden, activeNetwork } = useWallet();
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [assetFilter, setAssetFilter] = useState<string>('all');
  const [networkOnly, setNetworkOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const assets = useMemo(
    () => Array.from(new Set(transactions.map(t => t.tokenSymbol))).sort(),
    [transactions]
  );

  const filtered = useMemo(() => {
    return transactions.filter(tx => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (assetFilter !== 'all' && tx.tokenSymbol !== assetFilter) return false;
      if (networkOnly && tx.networkId !== activeNetwork) return false;
      return true;
    });
  }, [transactions, typeFilter, assetFilter, networkOnly, activeNetwork]);

  const getTxIcon = (type: string) => {
    switch (type) {
      case 'send': return <ArrowUpRight className="w-4 h-4 text-rose-400" />;
      case 'receive': return <ArrowDownLeft className="w-4 h-4 text-emerald-400" />;
      case 'swap': return <ArrowLeftRight className="w-4 h-4 text-purple-400" />;
      case 'offramp': return <CreditCard className="w-4 h-4 text-amber-400" />;
      default: return <ArrowUpRight className="w-4 h-4 text-indigo-400" />;
    }
  };

  const truncate = (str: string) => (!str ? '' : `${str.slice(0, 6)}...${str.slice(-4)}`);

  const isNetworkFilterRelevant = transactions.some(t => t.networkId !== activeNetwork);

  return (
    <div className="space-y-3">
      {/* Filters */}
      {transactions.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <Filter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            {TYPE_FILTERS.map(f => (
              <button
                key={f.key}
                onClick={() => setTypeFilter(f.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all whitespace-nowrap ${
                  typeFilter === f.key
                    ? 'bg-indigo-600/90 border-indigo-500 text-white'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={assetFilter}
              onChange={e => setAssetFilter(e.target.value)}
              className="px-2 py-1 bg-slate-900 border border-slate-800 rounded-lg text-[11px] font-semibold text-slate-300 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              aria-label="Filter by asset"
            >
              <option value="all">All assets</option>
              {assets.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
            {isNetworkFilterRelevant && (
              <label className="flex items-center space-x-1.5 text-[11px] text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={networkOnly}
                  onChange={e => setNetworkOnly(e.target.checked)}
                  className="accent-indigo-600 w-3 h-3"
                />
                <span>Only {NETWORKS[activeNetwork]?.name ?? activeNetwork} activity</span>
              </label>
            )}
            <span className="text-[11px] text-slate-500 ml-auto">
              {filtered.length} of {transactions.length}
            </span>
          </div>
        </div>
      )}

      {transactions.length === 0 ? (
        <div className="p-8 text-center bg-slate-900/50 rounded-2xl border border-slate-800 space-y-2">
          <Clock className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-300">No Activity Yet</p>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            Your on-chain transfers, swaps, and withdrawals will appear here in real-time.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center bg-slate-900/50 rounded-2xl border border-slate-800">
          <p className="text-xs text-slate-500">No transactions match these filters.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(tx => {
            const isSend = tx.type === 'send' || tx.type === 'offramp';
            const net = NETWORKS[tx.networkId];
            const expanded = expandedId === tx.id;
            const feeUsd = tx.gasFeeUsd ?? 0;
            const netPayout = tx.type === 'offramp' ? Math.max(0, tx.fiatValueUsd - feeUsd) : 0;
            const isConfirmed = tx.status === 'confirmed';
            const isFailed = tx.status === 'failed';
            const isPending = tx.status === 'pending';
            const isProcessing = tx.status === 'processing';
            const isRefunded = tx.type === 'offramp' && isFailed && !!tx.refundedAt;

            return (
              <div key={tx.id} className="bg-slate-900/60 border border-slate-800 rounded-2xl transition-all hover:border-slate-700 overflow-hidden">
                <div className="flex items-center justify-between p-3.5 gap-2">
                  {/* Left: Icon + Type + Time / Address */}
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                      tx.type === 'send' ? 'bg-rose-500/10 border-rose-500/20'
                      : tx.type === 'receive' ? 'bg-emerald-500/10 border-emerald-500/20'
                      : tx.type === 'swap' ? 'bg-purple-500/10 border-purple-500/20'
                      : 'bg-amber-500/10 border-amber-500/20'
                    }`}>
                      {getTxIcon(tx.type)}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center space-x-2 flex-wrap">
                        <span className="font-bold text-sm text-white capitalize">
                          {tx.type === 'send' ? 'Sent' : tx.type === 'receive' ? 'Received' : tx.type === 'swap' ? 'Swapped' : 'Withdrawal'}
                        </span>
                        {statusBadge(tx)}
                      </div>

                      <div className="flex items-center space-x-1.5 text-xs text-slate-400 mt-0.5 flex-wrap">
                        <span className="text-slate-300">{formatDateTime(tx.timestamp)}</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-500">{timeAgo(tx.timestamp)}</span>
                        <span className="text-slate-600">·</span>
                        <span className="font-mono text-slate-400">
                          {tx.type === 'offramp'
                            ? `To: ${tx.payoutDestination ?? (tx.toResolvedName || truncate(tx.to))}`
                            : tx.toResolvedName
                            ? tx.toResolvedName
                            : isSend
                            ? `To: ${truncate(tx.to)}`
                            : `From: ${truncate(tx.from)}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Amount & Explorer Link */}
                  <div className="flex items-center space-x-2 shrink-0">
                    <div className="text-right">
                      {balancesHidden ? (
                        <>
                          <div className="font-bold text-sm font-mono text-slate-300">•••••• {tx.tokenSymbol}</div>
                          <div className="text-xs text-slate-500">••••••</div>
                        </>
                      ) : (
                        <>
                          <div className={`font-bold text-sm font-mono ${tx.type === 'receive' || isRefunded ? 'text-emerald-400' : 'text-slate-100'}`}>
                            {tx.type === 'receive' || isRefunded ? '+' : '-'}
                            {formatCryptoAmount(tx.amount)} {tx.tokenSymbol}
                            {isRefunded && <span className="ml-1.5 text-[10px] font-sans font-semibold text-rose-300">refunded</span>}
                          </div>
                          <div className="text-xs text-slate-400 font-medium">
                            {formatFiat(tx.fiatValueUsd, currency)}
                          </div>
                        </>
                      )}
                    </div>

                    <button
                      onClick={() => setExpandedId(expanded ? null : tx.id)}
                      title={expanded ? 'Hide details' : 'Show status timeline'}
                      aria-label={expanded ? 'Hide details' : 'Show status timeline'}
                      className="p-1.5 text-slate-500 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Status timeline (expanded) */}
                {expanded && (
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-800/70 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                      <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 px-2.5 py-2">
                        <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">Network</div>
                        <div className="text-xs font-semibold text-slate-200 mt-0.5">{net?.name ?? tx.networkId}</div>
                      </div>
                      <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 px-2.5 py-2">
                        <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
                          {tx.type === 'offramp' ? 'Provider fee' : 'Network fee'}
                        </div>
                        <div className="text-xs font-semibold text-slate-200 mt-0.5">
                          {balancesHidden
                            ? (feeUsd > 0 ? '••••' : '—')
                            : (feeUsd > 0 ? formatFiat(feeUsd, currency) : '—')}
                          {tx.gasFeeEth > 0 && tx.type !== 'offramp' && (
                            <span className="text-slate-500 font-normal"> · {balancesHidden ? '••••' : tx.gasFeeEth} ETH</span>
                          )}
                        </div>
                      </div>
                      <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 px-2.5 py-2">
                        <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
                          {tx.type === 'offramp' ? (isRefunded ? 'Refunded to wallet' : 'Net payout') : 'Status'}
                        </div>
                        <div className="text-xs font-semibold text-slate-200 mt-0.5">
                          {tx.type === 'offramp'
                            ? isRefunded
                              ? (balancesHidden ? '••••••' : `${formatCryptoAmount(tx.amount)} ${tx.tokenSymbol}`)
                              : (balancesHidden ? '••••••' : formatFiat(netPayout, currency))
                            : (isFailed ? 'Failed' : isPending ? 'Pending' : 'Complete')}
                        </div>
                      </div>
                    </div>

                    {tx.type === 'offramp' ? (
                      <div className="space-y-2.5 pt-1">
                        <TimelineStep
                          label="Withdrawal requested"
                          detail={formatDateTime(tx.timestamp)}
                          state="done"
                        />
                        <TimelineStep
                          label="Funds sent to payout partner"
                          detail={
                            tx.processingAt
                              ? `Received by payout partner · ${formatDateTime(tx.processingAt)}`
                              : isPending
                                ? 'Waiting for the payout partner to receive the funds'
                                : 'Received by payout partner'
                          }
                          state={tx.processingAt || !isPending ? 'done' : 'current'}
                        />
                        <TimelineStep
                          label={
                            isFailed ? 'Payout declined'
                              : isConfirmed ? 'Payout sent'
                              : isProcessing ? 'Payout in progress'
                              : 'Payout pending'
                          }
                          detail={
                            isFailed
                              ? (tx.failureReason ?? 'The payout provider declined this withdrawal.')
                              : isConfirmed
                                ? `${balancesHidden ? '••••' : formatFiat(netPayout, currency)} paid to ${tx.payoutDestination ?? tx.to ?? 'your payout destination'}${tx.statusUpdatedAt ? ` · ${formatDateTime(tx.statusUpdatedAt)}` : ''}`
                                : isProcessing
                                  ? `Sending ${balancesHidden ? '••••' : formatFiat(netPayout, currency)} to ${tx.payoutDestination ?? tx.to ?? 'your payout destination'}`
                                  : 'Starts when the payout partner receives the funds'
                          }
                          state={isFailed ? 'failed' : isConfirmed ? 'done' : isProcessing ? 'current' : 'upcoming'}
                        />
                        {isFailed && tx.refundedAt && (
                          <TimelineStep
                            label="Refunded to your wallet"
                            detail={`${balancesHidden ? '••••' : `${formatCryptoAmount(tx.amount)} ${tx.tokenSymbol}`} returned · ${formatDateTime(tx.refundedAt)}`}
                            state="done"
                          />
                        )}
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 pl-6">
                          {tx.payoutDestination && (
                            <span>Destination: <span className="text-slate-300">{tx.payoutDestination}</span></span>
                          )}
                          {tx.payoutMethod && (
                            <span>Method: <span className="text-slate-300">{tx.payoutMethod === 'bank' ? 'Bank transfer' : 'Debit card'}</span></span>
                          )}
                          {tx.providerRef && (
                            <span>Ref: <span className="font-mono text-slate-300">{tx.providerRef}</span></span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5 pt-1">
                        <TimelineStep
                          label="Recorded in wallet ledger"
                          detail={formatDateTime(tx.timestamp)}
                          state="done"
                        />
                        <TimelineStep
                          label={isConfirmed ? 'Confirmed in ledger' : isFailed ? 'Transaction failed' : 'Waiting for confirmation'}
                          detail={
                            isConfirmed
                              ? 'Saved to your wallet history — this app keeps an internal ledger, not a broadcast on-chain transaction'
                              : isFailed
                                ? 'The transaction was rejected'
                                : 'Waits for the ledger to confirm'
                          }
                          state={isFailed ? 'failed' : isConfirmed ? 'done' : 'current'}
                        />
                        <div className="text-[11px] text-slate-500 pl-6">
                          Ledger record only — no public explorer link.
                        </div>
                      </div>
                    )}

                    {tx.memo && tx.type !== 'offramp' && (
                      <div className="text-[11px] text-slate-500 pl-6">Memo: {tx.memo}</div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
