import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  CreditCard,
  Building2,
  CheckCircle2,
  ShieldCheck,
  ChevronDown,
  ArrowRight,
  ArrowLeft,
  Clock,
  Loader2,
  XCircle,
  Copy,
  Check,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useWallet } from '../../context/WalletContext';
import { formatFiat, formatCryptoAmount } from '../../services/cryptoPrices';
import { formatDateTime } from '../../utils/time';
import type { Token } from '../../types/wallet';

interface OffRampModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Step = 'amount' | 'destination' | 'review' | 'status';

const PROVIDER_FEE_RATE = 0.01;      // 1% simulated payout-provider fee
const PAYOUT_LIMIT_USD = 50_000;     // simulated single-payout provider limit

const onlyDigits = (s: string) => s.replace(/\D/g, '');

const cardBrand = (digits: string) => {
  if (/^4/.test(digits)) return 'Visa';
  if (/^5[1-5]/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^6/.test(digits)) return 'Discover';
  return 'Card';
};

const inputCls =
  'w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-500';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="space-y-1">
    <label className="text-[11px] font-semibold text-slate-400">{label}</label>
    {children}
  </div>
);

const StatusStep: React.FC<{
  label: string;
  detail?: string;
  state: 'done' | 'current' | 'failed' | 'upcoming';
}> = ({ label, detail, state }) => (
  <div className="flex items-start space-x-2.5">
    <div className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
      state === 'done' ? 'bg-emerald-500/20 text-emerald-400'
      : state === 'failed' ? 'bg-rose-500/20 text-rose-400'
      : state === 'current' ? 'bg-sky-500/20 text-sky-300'
      : 'bg-slate-800 text-slate-500'
    }`}>
      {state === 'done' ? <CheckCircle2 className="w-3 h-3" />
        : state === 'failed' ? <XCircle className="w-3 h-3" />
        : state === 'current' ? <Loader2 className="w-3 h-3 animate-spin" />
        : <Clock className="w-3 h-3" />}
    </div>
    <div className="min-w-0">
      <div className={`text-xs font-semibold ${
        state === 'failed' ? 'text-rose-300' : state === 'upcoming' ? 'text-slate-500' : 'text-slate-200'
      }`}>
        {label}
      </div>
      {detail && <div className="text-[11px] text-slate-500 break-words">{detail}</div>}
    </div>
  </div>
);

export const OffRampModal: React.FC<OffRampModalProps> = ({ isOpen, onClose }) => {
  const { tokens, transactions, currency, executeFiatOfframp, balancesHidden } = useWallet();

  // Only the chosen symbol is stored; the token object is read live from context
  // so the balance shown and validated is always current.
  const [selectedSymbol, setSelectedSymbol] = useState(tokens[0]?.symbol);
  const selectedToken: Token = tokens.find((t) => t.symbol === selectedSymbol) ?? tokens[0];

  const [step, setStep] = useState<Step>('amount');
  const [cryptoAmount, setCryptoAmount] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeHash, setActiveHash] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Step 2 — payout destination
  const [payoutMethod, setPayoutMethod] = useState<'bank' | 'card'>('bank');
  const [holderName, setHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');

  const paidCelebrated = useRef(false);

  // Fresh form every time the modal opens
  useEffect(() => {
    if (!isOpen) return;
    setStep('amount');
    setCryptoAmount('');
    setError('');
    setIsSubmitting(false);
    setActiveHash(null);
    setCopied(false);
    setPayoutMethod('bank');
    setHolderName('');
    setBankName('');
    setAccountNumber('');
    setCardHolder('');
    setCardNumber('');
    setCardExpiry('');
    setCardCvv('');
    paidCelebrated.current = false;
  }, [isOpen]);

  const activeTx = useMemo(
    () => (activeHash ? transactions.find((t) => t.hash === activeHash) : undefined),
    [transactions, activeHash]
  );

  // Celebrate once the payout completes
  useEffect(() => {
    if (step === 'status' && activeTx?.status === 'confirmed' && !paidCelebrated.current) {
      paidCelebrated.current = true;
      confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } });
    }
  }, [step, activeTx?.status]);

  if (!isOpen) return null;

  const numCrypto = parseFloat(cryptoAmount) || 0;
  const fiatEstimate = numCrypto * (selectedToken?.priceUsd || 0);
  const feeUsd = Math.round(fiatEstimate * PROVIDER_FEE_RATE * 100) / 100; // matches DB round(gross*0.01, 2)
  const netPayoutUsd = Math.max(0, fiatEstimate - feeUsd);
  const overLimit = fiatEstimate > PAYOUT_LIMIT_USD;

  const bankDigits = onlyDigits(accountNumber);
  const cardDigits = onlyDigits(cardNumber);
  const destinationLabel = payoutMethod === 'bank'
    ? `${bankName.trim() || 'Bank'} •••• ${bankDigits.slice(-4)}`
    : `${cardBrand(cardDigits)} •••• ${cardDigits.slice(-4)}`;

  const clearError = () => { if (error) setError(''); };

  // ── Step 1 → Step 2 ────────────────────────────────────────────────────────
  const handleAmountNext = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedToken) { setError('No asset selected'); return; }
    if (numCrypto <= 0) { setError('Please enter a valid withdrawal amount'); return; }
    if (numCrypto > selectedToken.balance) { setError(`Insufficient ${selectedToken.symbol} balance`); return; }
    if (fiatEstimate <= 0) { setError('Price unavailable for this asset — try again in a moment'); return; }
    setStep('destination');
  };

  // ── Step 2 → Step 3 ────────────────────────────────────────────────────────
  const handleDestinationNext = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (payoutMethod === 'bank') {
      if (holderName.trim().length < 2) { setError("Enter the account holder's name"); return; }
      if (bankName.trim().length < 2) { setError('Enter the bank name'); return; }
      if (bankDigits.length < 6 || bankDigits.length > 17) { setError('Enter a valid account number (6–17 digits)'); return; }
    } else {
      if (cardHolder.trim().length < 2) { setError('Enter the name on the card'); return; }
      if (cardDigits.length !== 16) { setError('Enter a valid 16-digit card number'); return; }
      const m = /^(0[1-9]|1[0-2])\s*\/\s*(\d{2})$/.exec(cardExpiry.trim());
      if (!m) { setError('Enter the expiry date as MM/YY'); return; }
      const expiryEnd = new Date(2000 + Number(m[2]), Number(m[1]), 1); // first day of the month after expiry
      if (expiryEnd <= new Date()) { setError('This card has expired'); return; }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) { setError('Enter the 3 or 4 digit security code'); return; }
    }
    setStep('review');
  };

  // ── Step 3 → submit → Step 4 ───────────────────────────────────────────────
  const handleConfirm = async () => {
    if (isSubmitting || !selectedToken) return;
    setError('');
    setIsSubmitting(true);
    try {
      const hash = await executeFiatOfframp({
        tokenSymbol: selectedToken.symbol,
        cryptoAmount: numCrypto,
        fiatAmount: fiatEstimate,
        payoutMethod,
        payoutDestination: destinationLabel,
      });
      paidCelebrated.current = false;
      setActiveHash(hash);
      setStep('status');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Withdrawal request failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (isSubmitting) return;
    setError('');
    setCryptoAmount('');
    setActiveHash(null);
    setStep('amount');
    onClose();
  };

  const copyRef = async () => {
    if (!activeTx?.providerRef) return;
    try {
      await navigator.clipboard.writeText(activeTx.providerRef);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard unavailable */ }
  };

  // ── Status-screen values ───────────────────────────────────────────────────
  const txStatus = activeTx?.status ?? 'pending';
  const isPaid = txStatus === 'confirmed';
  const isFailed = txStatus === 'failed';
  const isProcessing = txStatus === 'processing';
  const txFee = activeTx?.gasFeeUsd ?? feeUsd;
  const txNet = activeTx ? Math.max(0, activeTx.fiatValueUsd - activeTx.gasFeeUsd) : netPayoutUsd;
  const txAmount = activeTx?.amount ?? numCrypto;
  const txSymbol = activeTx?.tokenSymbol ?? selectedToken?.symbol ?? '';
  const txDestination = activeTx?.payoutDestination ?? destinationLabel;
  const txRef = activeTx?.providerRef;

  const errorBox = error && (
    <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-400">
      {error}
    </div>
  );

  const simulateNote = (
    <div className="flex items-center space-x-1.5 text-[11px] text-slate-500 justify-center">
      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      <span>Simulated payout partner — demo funds only, no real money moves</span>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CreditCard className="w-5 h-5 text-emerald-400" />
            <h3 className="text-lg font-bold text-white">
              {step === 'status' ? 'Withdrawal Status' : 'Cash Out to Bank / Card'}
            </h3>
          </div>
          <button
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress: 1 Amount · 2 Payout · 3 Review */}
        {step !== 'status' && (
          <div className="flex items-center gap-2">
            {(['amount', 'destination', 'review'] as const).map((s, i) => {
              const active = step === s;
              return (
                <React.Fragment key={s}>
                  {i > 0 && <div className="flex-1 h-px bg-slate-800" />}
                  <div className={`flex items-center space-x-1.5 ${active ? 'text-emerald-300' : 'text-slate-500'}`}>
                    <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold ${
                      active ? 'bg-emerald-500/20 border border-emerald-500/40' : 'bg-slate-800'
                    }`}>
                      {i + 1}
                    </span>
                    <span className="text-[10px] font-semibold">
                      {s === 'amount' ? 'Amount' : s === 'destination' ? 'Payout' : 'Review'}
                    </span>
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* ── Step 1: Amount ─────────────────────────────────────────────── */}
        {step === 'amount' && (
          <form onSubmit={handleAmountNext} className="space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-400">
                <label className="font-semibold text-slate-300">Crypto to Sell</label>
                <span>
                  Available: {balancesHidden ? '••••' : formatCryptoAmount(selectedToken?.balance ?? 0)} {selectedToken?.symbol}
                </span>
              </div>

              <div className="relative">
                <select
                  value={selectedToken?.symbol ?? ''}
                  onChange={(e) => {
                    setSelectedSymbol(e.target.value);
                    clearError();
                  }}
                  className="w-full pl-11 pr-10 py-3 bg-slate-950 border border-slate-800 rounded-2xl text-white font-medium text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {tokens.map((token) => (
                    <option key={token.id} value={token.symbol}>
                      {token.symbol} - {token.name}
                    </option>
                  ))}
                </select>
                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
                  <img
                    src={selectedToken?.icon}
                    alt={selectedToken?.symbol}
                    className="w-5 h-5 rounded-full"
                    onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                  />
                </div>
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
                  <ChevronDown className="w-4 h-4" />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="relative flex items-center">
                <input
                  type="number"
                  step="any"
                  required
                  placeholder="0.00"
                  value={cryptoAmount}
                  onChange={(e) => {
                    setCryptoAmount(e.target.value);
                    clearError();
                  }}
                  className="w-full pl-4 pr-24 py-3 bg-slate-950 border border-slate-800 rounded-2xl text-white text-lg font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="absolute right-2.5 flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCryptoAmount(selectedToken ? selectedToken.balance.toString() : '');
                      clearError();
                    }}
                    className="px-2 py-1 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold rounded-lg transition-colors"
                  >
                    MAX
                  </button>
                  <span className="text-xs font-semibold text-slate-400">{selectedToken?.symbol}</span>
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-2xl text-xs space-y-1.5">
              <div className="flex justify-between text-slate-400">
                <span>Gross Value</span>
                <span>{formatFiat(fiatEstimate, currency)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Payout Provider Fee (1%)</span>
                <span>-{formatFiat(feeUsd, currency)}</span>
              </div>
              <div className="flex justify-between font-bold text-white border-t border-slate-800/80 pt-1.5">
                <span>You Receive</span>
                <span className="text-emerald-400">{formatFiat(netPayoutUsd, currency)}</span>
              </div>
            </div>

            <p className="text-[10px] text-slate-500 leading-relaxed">
              Payouts up to {formatFiat(PAYOUT_LIMIT_USD, currency)} per withdrawal. Amounts above the provider's
              single-payout limit are declined and refunded to your wallet automatically.
            </p>

            {errorBox}

            <button
              type="submit"
              className="w-full py-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 text-white font-semibold rounded-2xl shadow-xl shadow-emerald-600/25 flex items-center justify-center space-x-2 transition-all active:scale-[0.98]"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* ── Step 2: Payout destination ─────────────────────────────────── */}
        {step === 'destination' && (
          <form onSubmit={handleDestinationNext} className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Where should we send the money?</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => { setPayoutMethod('bank'); clearError(); }}
                  className={`p-3 rounded-2xl border text-left transition-all ${
                    payoutMethod === 'bank'
                      ? 'bg-emerald-600/15 border-emerald-500/40 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <Building2 className="w-4 h-4 text-emerald-400 mb-1" />
                  <div className="text-xs font-semibold">Bank Account</div>
                  <div className="text-[10px] text-slate-400">ACH / SEPA transfer</div>
                </button>

                <button
                  type="button"
                  onClick={() => { setPayoutMethod('card'); clearError(); }}
                  className={`p-3 rounded-2xl border text-left transition-all ${
                    payoutMethod === 'card'
                      ? 'bg-emerald-600/15 border-emerald-500/40 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <CreditCard className="w-4 h-4 text-emerald-400 mb-1" />
                  <div className="text-xs font-semibold">Debit Card</div>
                  <div className="text-[10px] text-slate-400">Visa / Mastercard payout</div>
                </button>
              </div>
            </div>

            {payoutMethod === 'bank' ? (
              <div className="space-y-2.5">
                <Field label="Account holder name">
                  <input
                    type="text"
                    value={holderName}
                    onChange={(e) => { setHolderName(e.target.value); clearError(); }}
                    placeholder="Jordan Smith"
                    autoComplete="off"
                    className={inputCls}
                  />
                </Field>
                <Field label="Bank name">
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => { setBankName(e.target.value); clearError(); }}
                    placeholder="Chase Bank"
                    autoComplete="off"
                    className={inputCls}
                  />
                </Field>
                <Field label="Account number">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={accountNumber}
                    onChange={(e) => { setAccountNumber(e.target.value); clearError(); }}
                    placeholder="000123456"
                    autoComplete="off"
                    maxLength={20}
                    className={`${inputCls} font-mono`}
                  />
                </Field>
              </div>
            ) : (
              <div className="space-y-2.5">
                <Field label="Name on card">
                  <input
                    type="text"
                    value={cardHolder}
                    onChange={(e) => { setCardHolder(e.target.value); clearError(); }}
                    placeholder="JORDAN SMITH"
                    autoComplete="off"
                    className={inputCls}
                  />
                </Field>
                <Field label="Card number">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => {
                      const d = onlyDigits(e.target.value).slice(0, 16);
                      setCardNumber(d.replace(/(\d{4})(?=\d)/g, '$1 '));
                      clearError();
                    }}
                    placeholder="4242 4242 4242 4242"
                    autoComplete="off"
                    maxLength={19}
                    className={`${inputCls} font-mono`}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-2.5">
                  <Field label="Expiry (MM/YY)">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={cardExpiry}
                      onChange={(e) => {
                        const d = onlyDigits(e.target.value).slice(0, 4);
                        setCardExpiry(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
                        clearError();
                      }}
                      placeholder="MM/YY"
                      autoComplete="off"
                      maxLength={5}
                      className={`${inputCls} font-mono`}
                    />
                  </Field>
                  <Field label="Security code">
                    <input
                      type="password"
                      inputMode="numeric"
                      value={cardCvv}
                      onChange={(e) => {
                        setCardCvv(onlyDigits(e.target.value).slice(0, 4));
                        clearError();
                      }}
                      placeholder="123"
                      autoComplete="off"
                      maxLength={4}
                      className={`${inputCls} font-mono`}
                    />
                  </Field>
                </div>
              </div>
            )}

            <div className="flex items-center space-x-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Full account and card numbers never leave this form — only the masked label (e.g. •••• 4821) is stored.</span>
            </div>

            {errorBox}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setError(''); setStep('amount'); }}
                className="px-4 py-3.5 bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-300 font-semibold rounded-2xl flex items-center justify-center space-x-1.5 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <button
                type="submit"
                className="flex-1 py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 text-white font-semibold rounded-2xl shadow-xl shadow-emerald-600/25 flex items-center justify-center space-x-2 transition-all active:scale-[0.98]"
              >
                <span>Review Withdrawal</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {/* ── Step 3: Review & confirm ───────────────────────────────────── */}
        {step === 'review' && (
          <div className="space-y-3.5">
            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-2xl text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">You're selling</span>
                <span className="text-white font-semibold">
                  {formatCryptoAmount(numCrypto)} {selectedToken?.symbol}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Payout destination</span>
                <span className="text-white font-semibold text-right">{destinationLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Method</span>
                <span className="text-white font-semibold">
                  {payoutMethod === 'bank' ? 'Bank transfer (ACH / SEPA)' : 'Debit card payout'}
                </span>
              </div>
              <div className="border-t border-slate-800/80 pt-2 space-y-1.5">
                <div className="flex justify-between text-slate-400">
                  <span>Gross value</span>
                  <span>{formatFiat(fiatEstimate, currency)}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Provider fee (1%)</span>
                  <span>-{formatFiat(feeUsd, currency)}</span>
                </div>
                <div className="flex justify-between font-bold text-white">
                  <span>Net payout</span>
                  <span className="text-emerald-400">{formatFiat(netPayoutUsd, currency)}</span>
                </div>
              </div>
            </div>

            {overLimit ? (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-300 leading-relaxed">
                This withdrawal is above the provider's {formatFiat(PAYOUT_LIMIT_USD, currency)} single-payout limit.
                You can still submit it — the provider will decline the payout and your{' '}
                {formatCryptoAmount(numCrypto)} {selectedToken?.symbol} will be refunded to your wallet automatically.
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Estimated arrival: bank transfers 1–2 business days · card payouts usually instant. Your balance is
                locked as soon as you confirm and you can follow every step in real time.
              </p>
            )}

            {errorBox}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setError(''); setStep('destination'); }}
                disabled={isSubmitting}
                className="px-4 py-3.5 bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-300 font-semibold rounded-2xl flex items-center justify-center space-x-1.5 transition-colors disabled:opacity-40"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={isSubmitting}
                className="flex-1 py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 text-white font-semibold rounded-2xl shadow-xl shadow-emerald-600/25 flex items-center justify-center space-x-2 transition-all active:scale-[0.98] disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <span>Confirm Withdrawal</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>

            {simulateNote}
          </div>
        )}

        {/* ── Step 4: Live status ────────────────────────────────────────── */}
        {step === 'status' && (
          !activeTx ? (
            <div className="py-10 text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-400 mx-auto" />
              <p className="text-xs text-slate-400">Loading withdrawal status…</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="text-center space-y-2">
                <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto border ${
                  isPaid ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : isFailed ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                  : isProcessing ? 'bg-sky-500/10 border-sky-500/30 text-sky-400'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                }`}>
                  {isPaid ? <CheckCircle2 className="w-8 h-8" />
                    : isFailed ? <XCircle className="w-8 h-8" />
                    : isProcessing ? <Loader2 className="w-7 h-7 animate-spin" />
                    : <Clock className="w-7 h-7" />}
                </div>
                <div>
                  <h4 className="text-lg font-bold text-white">
                    {isPaid ? 'Withdrawal Paid'
                      : isFailed ? 'Payout Failed — Refunded'
                      : isProcessing ? 'Payout In Progress'
                      : 'Withdrawal Requested'}
                  </h4>
                  <p className="text-xs text-slate-400 mt-1">
                    {isPaid
                      ? `${formatFiat(txNet, currency)} was sent to ${txDestination}.`
                      : isFailed
                        ? 'The payout provider declined this withdrawal.'
                        : isProcessing
                          ? `${formatFiat(txNet, currency)} payout is being sent to ${txDestination}.`
                          : `${formatCryptoAmount(txAmount)} ${txSymbol} is locked and on its way to the payout partner.`}
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-2xl space-y-2.5">
                <StatusStep
                  label="Withdrawal requested"
                  detail={formatDateTime(activeTx.timestamp)}
                  state="done"
                />
                <StatusStep
                  label="Funds sent to payout partner"
                  detail={
                    activeTx.processingAt
                      ? `Received by payout partner · ${formatDateTime(activeTx.processingAt)}`
                      : txStatus === 'pending'
                        ? 'Waiting for the payout partner to receive the funds'
                        : 'Received by payout partner'
                  }
                  state={txStatus === 'pending' ? 'current' : 'done'}
                />
                <StatusStep
                  label={
                    isFailed ? 'Payout declined'
                      : isPaid ? 'Payout sent'
                      : isProcessing ? 'Sending fiat payout'
                      : 'Fiat payout pending'
                  }
                  detail={
                    isFailed
                      ? (activeTx.failureReason ?? 'The payout provider declined this withdrawal.')
                      : isPaid
                        ? `${formatFiat(txNet, currency)} paid to ${txDestination}${activeTx.statusUpdatedAt ? ` · ${formatDateTime(activeTx.statusUpdatedAt)}` : ''}`
                        : isProcessing
                          ? `${formatFiat(txNet, currency)} to ${txDestination}`
                          : 'Starts as soon as the funds arrive at the payout partner'
                  }
                  state={isFailed ? 'failed' : isPaid ? 'done' : isProcessing ? 'current' : 'upcoming'}
                />
                {isFailed && activeTx.refundedAt && (
                  <StatusStep
                    label="Refunded to your wallet"
                    detail={`${formatCryptoAmount(txAmount)} ${txSymbol} returned · ${formatDateTime(activeTx.refundedAt)}`}
                    state="done"
                  />
                )}
              </div>

              <div className="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-1.5 text-[11px]">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Amount</span>
                  <span className="text-slate-200 font-semibold text-right">
                    {formatCryptoAmount(txAmount)} {txSymbol} → {formatFiat(txNet, currency)}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Destination</span>
                  <span className="text-slate-200 text-right">
                    {txDestination}
                    {activeTx.payoutMethod ? ` (${activeTx.payoutMethod === 'bank' ? 'Bank transfer' : 'Debit card'})` : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Provider fee (1%)</span>
                  <span className="text-slate-200">{formatFiat(txFee, currency)}</span>
                </div>
                {txRef && (
                  <div className="flex justify-between gap-3 items-center">
                    <span className="text-slate-500">Reference</span>
                    <span className="flex items-center gap-1 font-mono text-slate-200">
                      {txRef}
                      <button
                        type="button"
                        onClick={copyRef}
                        aria-label="Copy reference"
                        className="p-1 text-slate-500 hover:text-slate-200 rounded transition-colors"
                      >
                        {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </span>
                  </div>
                )}
              </div>

              {activeTx.status === 'processing' || txStatus === 'pending' ? (
                <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                  This screen updates automatically — you can also close it and follow the status in Activity.
                </p>
              ) : null}

              {simulateNote}

              <button
                type="button"
                onClick={handleClose}
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs transition-all"
              >
                Done
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
};
