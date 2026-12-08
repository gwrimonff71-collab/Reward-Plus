import React, { useState } from 'react';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type {
  PayoutMethod,
  RewardSettings,
  TransactionItem,
  UserProfile,
  WithdrawalRequest,
} from '../../shared/types';
import { formatTimestamp } from '../../shared/validation';
import {
  exportEarningsToGoogleSheets,
  getWorkspaceAccessToken,
  signInWithGoogleWorkspace,
} from '../../shared/workspace';

interface Props {
  profile: UserProfile;
  rewardSettings: RewardSettings | null;
  payoutMethods: PayoutMethod[];
  transactions: TransactionItem[];
  withdrawals: WithdrawalRequest[];
  withdrawalsEnabled?: boolean;
  googleSyncEnabled?: boolean;
}

export const WalletAndWithdraw: React.FC<Props> = ({
  profile,
  rewardSettings,
  payoutMethods,
  transactions,
  withdrawals,
  withdrawalsEnabled = true,
  googleSyncEnabled = true,
}) => {
  const [tab, setTab] = useState<'withdraw' | 'ledger' | 'withdrawals'>('withdraw');
  const [selectedMethodId, setSelectedMethodId] = useState<string>(payoutMethods[0]?.id || '');
  const [accountDetails, setAccountDetails] = useState('');
  const [coinInput, setCoinInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Google Sheets Export confirmation dialog
  const [confirmSheetsModal, setConfirmSheetsModal] = useState(false);
  const [exportingSheets, setExportingSheets] = useState(false);
  const [exportedSheetUrl, setExportedSheetUrl] = useState<string | null>(null);

  const coinsPerUnit = rewardSettings?.coinsPerUnit || 1000;
  const unitCash = rewardSettings?.unitCashValue || 10;
  const symbol = rewardSettings?.currencySymbol || '৳';
  const globalMin = rewardSettings?.minWithdrawalCoins || 5000;
  const globalMax = rewardSettings?.maxWithdrawalCoins || 100000;
  const dailyWithdrawalCountLimit = rewardSettings?.dailyWithdrawalLimitCount || 2;

  const activeMethod = payoutMethods.find((m) => m.id === selectedMethodId) || payoutMethods[0] || null;
  const effectiveMin = activeMethod ? Math.max(globalMin, activeMethod.minCoins) : globalMin;
  const effectiveMax = activeMethod ? Math.min(globalMax, activeMethod.maxCoins) : globalMax;
  const parsedCoins = Number(coinInput) || 0;
  const grossCash = (parsedCoins / coinsPerUnit) * unitCash;
  const feePct = activeMethod?.processingFeePercent || 0;
  const feeCash = (grossCash * feePct) / 100;
  const netCash = Math.max(0, grossCash - feeCash);

  const todayWithdrawalsCount = withdrawals.filter((w) => {
    const str = formatTimestamp(w.createdAt);
    return str.includes(new Date().toLocaleDateString());
  }).length;

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!withdrawalsEnabled) {
      setError('Withdrawals are temporarily paused by Admin.');
      return;
    }
    if (profile.status !== 'active') {
      setError('Account is not active for withdrawals.');
      return;
    }
    if (!activeMethod) {
      setError('No payout method is currently enabled.');
      return;
    }
    if (todayWithdrawalsCount >= dailyWithdrawalCountLimit) {
      setError(`Daily withdrawal limit reached (${dailyWithdrawalCountLimit} requests per day).`);
      return;
    }

    setSubmitting(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Authentication required.');

      // 1. Server-side validation & fee/hash computation
      const res = await fetch('/api/withdrawals/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          coinAmount: parsedCoins,
          availableCoins: profile.availableCoins,
          minCoins: effectiveMin,
          maxCoins: effectiveMax,
          coinsPerUnit,
          unitCashValue: unitCash,
          processingFeePercent: feePct,
          accountDetails,
        }),
      });
      const validated = (await res.json()) as {
        valid?: boolean;
        withdrawalId?: string;
        grossCashAmount?: number;
        feeCashAmount?: number;
        netCashAmount?: number;
        accountDetailsMasked?: string;
        accountDetailsHash?: string;
        error?: string;
      };
      if (!res.ok || !validated.valid || !validated.withdrawalId) {
        throw new Error(validated.error || 'Withdrawal validation failed.');
      }

      const wdId = validated.withdrawalId;

      // 2. Atomic Firestore Transaction (enforced by Pillar 7 security rules)
      await runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', profile.uid);
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) throw new Error('User profile missing.');
        const currentBal = Number(userSnap.data().availableCoins) || 0;
        if (currentBal < parsedCoins) {
          throw new Error('Insufficient available balance.');
        }

        tx.update(userRef, {
          availableCoins: currentBal - parsedCoins,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'transactions', wdId), {
          id: wdId,
          uid: profile.uid,
          type: 'withdrawal_reserve',
          coinAmount: -parsedCoins,
          status: 'pending',
          relatedId: wdId,
          note: `Reserved for ${activeMethod.name} (${validated.accountDetailsMasked})`,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'withdrawals', wdId), {
          id: wdId,
          uid: profile.uid,
          userName: profile.displayName,
          methodId: activeMethod.id,
          methodName: activeMethod.name,
          accountDetailsMasked: validated.accountDetailsMasked!,
          accountDetailsHash: validated.accountDetailsHash || '',
          coinAmount: parsedCoins,
          grossCashAmount: validated.grossCashAmount!,
          feeCashAmount: validated.feeCashAmount!,
          netCashAmount: validated.netCashAmount!,
          currencySymbol: symbol,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      setSuccess(
        `Withdrawal request ${wdId} submitted (${parsedCoins.toLocaleString()} coins → ${symbol}${validated.netCashAmount?.toFixed(2)}). Status is Pending admin payout review.`
      );
      setAccountDetails('');
      setCoinInput('');
      setTab('withdrawals');
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.WRITE, 'withdrawals');
      }
      setError(err instanceof Error ? err.message : 'Withdrawal request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSheetsExport = async () => {
    setExportingSheets(true);
    setError(null);
    setSuccess(null);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        const res = await signInWithGoogleWorkspace();
        token = res.accessToken;
      }
      const exported = await exportEarningsToGoogleSheets(profile, transactions, withdrawals, token);
      setExportedSheetUrl(exported.spreadsheetUrl);
      setSuccess(`Exported your earnings ledger to Google Sheets ("${exported.sheetTitle}").`);
      setConfirmSheetsModal(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google Sheets export failed.');
    } finally {
      setExportingSheets(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Wallet Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-4">
          <p className="text-xs text-slate-400">Available Coins</p>
          <p className="font-mono-num text-2xl font-bold text-white mt-1">
            {profile.availableCoins.toLocaleString()}
          </p>
          <p className="text-[11px] text-blue-400 font-mono-num mt-0.5">
            ≈ {symbol}{((profile.availableCoins / coinsPerUnit) * unitCash).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-4">
          <p className="text-xs text-slate-400">Pending Coins</p>
          <p className="font-mono-num text-2xl font-bold text-amber-400 mt-1">
            {profile.pendingCoins.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Awaiting verification</p>
        </div>
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-4">
          <p className="text-xs text-slate-400">Total Earned</p>
          <p className="font-mono-num text-2xl font-bold text-emerald-400 mt-1">
            {profile.lifetimeCoins.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Verified lifetime</p>
        </div>
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-4">
          <p className="text-xs text-slate-400">Redeemed Coins</p>
          <p className="font-mono-num text-2xl font-bold text-slate-200 mt-1">
            {profile.redeemedCoins.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Confirmed payouts</p>
        </div>
      </div>

      {/* Controls & Google Sheets Export */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-[#0E1629] border border-slate-800 self-start">
          {(['withdraw', 'ledger', 'withdrawals'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                tab === t ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t === 'withdraw' ? 'Withdraw' : t === 'ledger' ? `Ledger (${transactions.length})` : `Payouts (${withdrawals.length})`}
            </button>
          ))}
        </div>

        {googleSyncEnabled && (
          <button
            onClick={() => setConfirmSheetsModal(true)}
            className="min-h-[44px] px-4 rounded-xl border border-slate-700 bg-[#0E1629] hover:bg-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-2 transition-colors self-start sm:self-auto whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            Export to Google Sheets
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 flex items-start gap-2.5 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-emerald-300">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
          {exportedSheetUrl && (
            <a
              href={exportedSheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-white underline shrink-0"
            >
              Open Sheet <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {tab === 'withdraw' && (
        !withdrawalsEnabled ? (
          <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-8 text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-sm font-semibold text-white">Withdrawals Temporarily Paused</p>
            <p className="text-xs text-slate-400">Admin has paused payout requests during maintenance.</p>
          </div>
        ) : payoutMethods.length === 0 ? (
          <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-8 text-center space-y-2">
            <Wallet className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-300">No active payout methods configured</p>
            <p className="text-xs text-slate-500">Admin must enable payout methods (such as bKash or Nagad) before withdrawals.</p>
          </div>
        ) : (
          <form onSubmit={handleWithdrawSubmit} className="rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-5">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">Select Payout Method</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {payoutMethods.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMethodId(m.id)}
                    className={`min-h-[48px] p-3.5 rounded-xl border text-left transition-colors ${
                      (activeMethod?.id === m.id)
                        ? 'border-blue-500 bg-blue-600/15 text-white'
                        : 'border-slate-800 bg-[#060A17] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <p className="text-sm font-semibold">{m.name}</p>
                    <p className="text-[11px] text-slate-400 font-mono-num">
                      Min {m.minCoins.toLocaleString()} · Fee {m.processingFeePercent}%
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {activeMethod && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">
                      {activeMethod.accountLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={accountDetails}
                      onChange={(e) => setAccountDetails(e.target.value)}
                      placeholder={activeMethod.accountPlaceholder || 'e.g. 017XXXXXXXX'}
                      className="w-full min-h-[44px] rounded-xl bg-[#060A17] border border-slate-800 focus:border-blue-500 focus:outline-none px-3.5 text-sm text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">
                      Coins to Withdraw (Min {effectiveMin.toLocaleString()})
                    </label>
                    <input
                      type="number"
                      required
                      min={effectiveMin}
                      max={Math.min(effectiveMax, Math.max(effectiveMin, profile.availableCoins))}
                      value={coinInput}
                      onChange={(e) => setCoinInput(e.target.value)}
                      placeholder={`${effectiveMin}`}
                      className="w-full min-h-[44px] rounded-xl bg-[#060A17] border border-slate-800 focus:border-blue-500 focus:outline-none px-3.5 text-sm text-white font-mono-num"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-[#060A17] border border-slate-800 p-4 grid grid-cols-3 gap-3 text-center">
                  <div>
                    <p className="text-[11px] text-slate-400">Cash Value</p>
                    <p className="font-mono-num text-sm font-semibold text-white mt-0.5">
                      {symbol}{grossCash.toFixed(2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Fee ({feePct}%)</p>
                    <p className="font-mono-num text-sm font-semibold text-amber-400 mt-0.5">
                      -{symbol}{feeCash.toFixed(2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Net Payable</p>
                    <p className="font-mono-num text-sm font-bold text-emerald-400 mt-0.5">
                      {symbol}{netCash.toFixed(2)}
                    </p>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || profile.availableCoins < effectiveMin}
                  className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-semibold transition-colors"
                >
                  {submitting
                    ? 'Processing Request...'
                    : profile.availableCoins < effectiveMin
                    ? `Need ${(effectiveMin - profile.availableCoins).toLocaleString()} More Coins`
                    : 'Confirm Withdrawal Request'}
                </button>
              </>
            )}
          </form>
        )
      )}

      {tab === 'ledger' && (
        transactions.length === 0 ? (
          <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-10 text-center text-sm text-slate-400">
            No transactions recorded in your ledger yet.
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
            {transactions.map((tx) => (
              <div key={tx.id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      tx.coinAmount >= 0
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-amber-500/15 text-amber-400'
                    }`}
                  >
                    {tx.coinAmount >= 0 ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{tx.note || tx.type}</p>
                    <p className="text-xs text-slate-400 font-mono-num">
                      {tx.id} · {tx.status} · {formatTimestamp(tx.createdAt)}
                    </p>
                  </div>
                </div>
                <span
                  className={`font-mono-num text-sm font-bold shrink-0 ${
                    tx.coinAmount >= 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {tx.coinAmount >= 0 ? `+${tx.coinAmount}` : tx.coinAmount}
                </span>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'withdrawals' && (
        withdrawals.length === 0 ? (
          <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-10 text-center text-sm text-slate-400">
            You have not submitted any withdrawal requests yet.
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
            {withdrawals.map((w) => (
              <div key={w.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-white">
                    {w.methodName} · {w.accountDetailsMasked}
                  </p>
                  <p className="text-xs text-slate-400 font-mono-num">
                    {w.coinAmount.toLocaleString()} coins → {w.currencySymbol}{w.netCashAmount.toFixed(2)} · {formatTimestamp(w.createdAt)}
                  </p>
                  {w.paymentReference && (
                    <p className="text-xs text-emerald-400 font-mono-num">Ref: {w.paymentReference}</p>
                  )}
                  {w.adminNote && <p className="text-xs text-slate-400">Note: {w.adminNote}</p>}
                </div>
                <span
                  className={`text-xs font-semibold capitalize shrink-0 ${
                    w.status === 'paid'
                      ? 'text-emerald-400'
                      : w.status === 'approved'
                      ? 'text-blue-400'
                      : w.status === 'rejected'
                      ? 'text-red-400'
                      : 'text-amber-400'
                  }`}
                >
                  {w.status}
                </span>
              </div>
            ))}
          </div>
        )
      )}

      {/* Explicit Confirmation Modal for Google Sheets Export */}
      {confirmSheetsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white">Export Earnings to Google Sheets?</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              This will create a new spreadsheet in your Google Drive containing your current coin summary,{' '}
              <span className="font-mono-num text-white">{transactions.length}</span> ledger transactions, and{' '}
              <span className="font-mono-num text-white">{withdrawals.length}</span> withdrawal records.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setConfirmSheetsModal(false)}
                disabled={exportingSheets}
                className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmSheetsExport}
                disabled={exportingSheets}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                {exportingSheets ? 'Exporting...' : 'Confirm Export'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
