import React, { useEffect, useState } from 'react';
import { deleteDoc, doc, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Coins, CreditCard, Plus, Trash2, Wallet } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type { PayoutMethod, RewardSettings, UserProfile, WithdrawalRequest } from '../../shared/types';
import { clampString, formatTimestamp, generateSafeId } from '../../shared/validation';
import { recordAdminLog } from '../utils/audit';

interface Props {
  section: 'rewards' | 'withdrawals' | 'payouts';
  adminUid: string;
  adminEmail: string;
  rewardSettings: RewardSettings | null;
  withdrawals: WithdrawalRequest[];
  payoutMethods: PayoutMethod[];
}

export const FinanceManager: React.FC<Props> = ({
  section,
  adminUid,
  adminEmail,
  rewardSettings,
  withdrawals,
  payoutMethods,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Reward settings form
  const [coinsPerUnit, setCoinsPerUnit] = useState(String(rewardSettings?.coinsPerUnit || 1000));
  const [unitCashValue, setUnitCashValue] = useState(String(rewardSettings?.unitCashValue || 10));
  const [currencySymbol, setCurrencySymbol] = useState(rewardSettings?.currencySymbol || '৳');
  const [currencyCode, setCurrencyCode] = useState(rewardSettings?.currencyCode || 'BDT');
  const [minWithdraw, setMinWithdraw] = useState(String(rewardSettings?.minWithdrawalCoins || 5000));
  const [maxWithdraw, setMaxWithdraw] = useState(String(rewardSettings?.maxWithdrawalCoins || 100000));
  const [dailyLimit, setDailyLimit] = useState(String(rewardSettings?.dailyEarningLimitCoins || 3000));
  const [dailyWdLimit, setDailyWdLimit] = useState(String(rewardSettings?.dailyWithdrawalLimitCount || 2));
  const [maxTaskReward, setMaxTaskReward] = useState(String(rewardSettings?.maxTaskRewardCoins || 5000));
  const [maxSurveyReward, setMaxSurveyReward] = useState(String(rewardSettings?.maxSurveyRewardCoins || 5000));

  useEffect(() => {
    if (!rewardSettings) return;
    setCoinsPerUnit(String(rewardSettings.coinsPerUnit || 1000));
    setUnitCashValue(String(rewardSettings.unitCashValue || 10));
    setCurrencySymbol(rewardSettings.currencySymbol || '৳');
    setCurrencyCode(rewardSettings.currencyCode || 'BDT');
    setMinWithdraw(String(rewardSettings.minWithdrawalCoins || 5000));
    setMaxWithdraw(String(rewardSettings.maxWithdrawalCoins || 100000));
    setDailyLimit(String(rewardSettings.dailyEarningLimitCoins || 3000));
    setDailyWdLimit(String(rewardSettings.dailyWithdrawalLimitCount || 2));
    setMaxTaskReward(String(rewardSettings.maxTaskRewardCoins || 5000));
    setMaxSurveyReward(String(rewardSettings.maxSurveyRewardCoins || 5000));
  }, [rewardSettings]);

  // Payout method form
  const [mName, setMName] = useState('');
  const [mMin, setMMin] = useState('5000');
  const [mMax, setMMax] = useState('100000');
  const [mFee, setMFee] = useState('0');
  const [mLabel, setMLabel] = useState('Personal Mobile Number');
  const [mPlaceholder, setMPlaceholder] = useState('017XXXXXXXX');

  // Withdrawal action confirmation modal
  const [wdFilter, setWdFilter] = useState<'all' | 'pending' | 'approved' | 'paid' | 'rejected'>('all');
  const [confirmWd, setConfirmWd] = useState<{
    item: WithdrawalRequest;
    nextStatus: 'approved' | 'paid' | 'rejected';
  } | null>(null);
  const [payRef, setPayRef] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [processing, setProcessing] = useState(false);

  const handleSaveRewardSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const payload: RewardSettings = {
        coinsPerUnit: Math.max(1, Math.floor(Number(coinsPerUnit) || 1000)),
        unitCashValue: Math.max(0.01, Number(unitCashValue) || 10),
        currencySymbol: clampString(currencySymbol || '৳', 10),
        currencyCode: clampString(currencyCode || 'BDT', 10),
        minWithdrawalCoins: Math.max(1, Math.floor(Number(minWithdraw) || 5000)),
        maxWithdrawalCoins: Math.max(Number(minWithdraw) || 5000, Math.floor(Number(maxWithdraw) || 100000)),
        dailyEarningLimitCoins: Math.max(0, Math.floor(Number(dailyLimit) || 0)),
        dailyWithdrawalLimitCount: Math.max(1, Math.floor(Number(dailyWdLimit) || 1)),
        maxTaskRewardCoins: Math.max(0, Math.floor(Number(maxTaskReward) || 0)),
        maxSurveyRewardCoins: Math.max(0, Math.floor(Number(maxSurveyReward) || 0)),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'rewardSettings', 'global'), payload);
      await recordAdminLog({
        adminUid,
        adminEmail,
        action: 'reward_settings_update',
        targetCollection: 'rewardSettings',
        targetId: 'global',
        updatedValue: `${payload.coinsPerUnit} coins = ${payload.currencySymbol}${payload.unitCashValue}`,
        result: 'success',
      });
      setSuccess('Reward settings saved and synced to User App.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'rewardSettings/global');
    }
  };

  const handleAddPayoutMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const id = generateSafeId('pm');
    try {
      await setDoc(doc(db, 'payoutMethods', id), {
        id,
        name: clampString(mName, 80),
        minCoins: Math.max(1, Math.floor(Number(mMin) || 5000)),
        maxCoins: Math.max(Number(mMin) || 5000, Math.floor(Number(mMax) || 100000)),
        processingFeePercent: Math.max(0, Math.min(50, Number(mFee) || 0)),
        accountLabel: clampString(mLabel, 100),
        accountPlaceholder: clampString(mPlaceholder, 100),
        enabled: true,
        updatedAt: serverTimestamp(),
      });
      await recordAdminLog({
        adminUid,
        adminEmail,
        action: 'payout_method_create',
        targetCollection: 'payoutMethods',
        targetId: id,
        updatedValue: mName,
        result: 'success',
      });
      setSuccess(`Payout method "${mName}" added.`);
      setMName('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `payoutMethods/${id}`);
    }
  };

  const handleConfirmWithdrawalAction = async () => {
    if (!confirmWd) return;
    const { item, nextStatus } = confirmWd;
    if (nextStatus === 'paid' && !payRef.trim()) {
      setError('A valid payment transaction reference is required before marking as Paid.');
      return;
    }

    setProcessing(true);
    setError(null);
    setSuccess(null);
    try {
      await runTransaction(db, async (tx) => {
        const wRef = doc(db, 'withdrawals', item.id);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists()) throw new Error('Withdrawal record not found.');
        const current = wSnap.data() as WithdrawalRequest;
        if (current.status !== 'pending' && current.status !== 'approved') {
          throw new Error('This withdrawal has already been finalized.');
        }

        const userRef = doc(db, 'users', item.uid);
        const uSnap = await tx.get(userRef);
        if (!uSnap.exists()) throw new Error('User record not found.');
        const u = uSnap.data() as UserProfile;

        if (nextStatus === 'rejected') {
          const refundTxId = `tx_ref_${item.id}`;
          tx.set(doc(db, 'transactions', refundTxId), {
            id: refundTxId,
            uid: item.uid,
            type: 'withdrawal_refund',
            coinAmount: item.coinAmount,
            status: 'verified',
            relatedId: item.id,
            note: clampString(`Withdrawal rejected & refunded: ${adminNote || 'Admin review'}`, 400),
            createdAt: serverTimestamp(),
          });
          tx.update(userRef, {
            availableCoins: u.availableCoins + item.coinAmount,
            updatedAt: serverTimestamp(),
          });
        } else if (nextStatus === 'paid') {
          tx.update(userRef, {
            redeemedCoins: u.redeemedCoins + item.coinAmount,
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(wRef, {
          status: nextStatus,
          paymentReference: clampString(payRef || current.paymentReference || '', 160),
          adminNote: clampString(adminNote || current.adminNote || '', 500),
          updatedAt: serverTimestamp(),
        });
      });

      await recordAdminLog({
        adminUid,
        adminEmail,
        action: `withdrawal_${nextStatus}`,
        targetCollection: 'withdrawals',
        targetId: item.id,
        previousValue: item.status,
        updatedValue: nextStatus,
        reason: payRef || adminNote || `Status updated to ${nextStatus}`,
        result: 'success',
      });

      setSuccess(
        nextStatus === 'rejected'
          ? `Withdrawal ${item.id} rejected and ${item.coinAmount.toLocaleString()} coins atomically refunded.`
          : `Withdrawal ${item.id} marked as ${nextStatus}.`
      );
      setConfirmWd(null);
      setPayRef('');
      setAdminNote('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to process withdrawal.');
    } finally {
      setProcessing(false);
    }
  };

  if (section === 'rewards') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Coin &amp; Reward Settings</h2>
          <p className="text-xs text-slate-400">Configure conversion rate, earning caps, and withdrawal boundaries</p>
        </div>

        {error && <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">{error}</div>}
        {success && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300">{success}</div>}

        <div className="rounded-2xl bg-violet-600/10 border border-violet-500/25 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Coins className="w-5 h-5 text-violet-400" />
            <div>
              <p className="text-xs text-slate-400">Live Conversion Preview</p>
              <p className="font-mono-num text-base font-bold text-white">
                {Number(coinsPerUnit || 0).toLocaleString()} coins = {currencySymbol}{Number(unitCashValue || 0)} ({currencyCode})
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveRewardSettings} className="rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Coins Per Unit</label>
              <input
                type="number"
                required
                min={1}
                value={coinsPerUnit}
                onChange={(e) => setCoinsPerUnit(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Cash Value Per Unit</label>
              <input
                type="number"
                step="0.01"
                required
                min={0.01}
                value={unitCashValue}
                onChange={(e) => setUnitCashValue(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Currency Symbol / Code</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
                />
                <input
                  required
                  value={currencyCode}
                  onChange={(e) => setCurrencyCode(e.target.value)}
                  className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Min Withdrawal (Coins)</label>
              <input
                type="number"
                required
                min={1}
                value={minWithdraw}
                onChange={(e) => setMinWithdraw(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Max Withdrawal (Coins)</label>
              <input
                type="number"
                required
                min={1}
                value={maxWithdraw}
                onChange={(e) => setMaxWithdraw(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Daily Earning Cap (Coins)</label>
              <input
                type="number"
                required
                min={0}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Daily Withdrawal Limit (Count)</label>
              <input
                type="number"
                required
                min={1}
                value={dailyWdLimit}
                onChange={(e) => setDailyWdLimit(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Max Task Reward (Coins)</label>
              <input
                type="number"
                min={0}
                value={maxTaskReward}
                onChange={(e) => setMaxTaskReward(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-400">Max Survey Reward (Coins)</label>
              <input
                type="number"
                min={0}
                value={maxSurveyReward}
                onChange={(e) => setMaxSurveyReward(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            </div>
          </div>

          <button
            type="submit"
            className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
          >
            Save Reward Configuration
          </button>
        </form>
      </div>
    );
  }

  if (section === 'payouts') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Payout Methods Configuration</h2>
          <p className="text-xs text-slate-400">Enable bKash, Nagad, or custom payout methods synced to CashOrbit</p>
        </div>

        {error && <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">{error}</div>}
        {success && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300">{success}</div>}

        <form onSubmit={handleAddPayoutMethod} className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-violet-400" /> Add Payout Method
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              placeholder="Method name (e.g. bKash, Nagad)"
              className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />
            <input
              type="number"
              required
              min={1}
              value={mMin}
              onChange={(e) => setMMin(e.target.value)}
              placeholder="Min coins"
              className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
            />
            <input
              type="number"
              required
              min={1}
              value={mMax}
              onChange={(e) => setMMax(e.target.value)}
              placeholder="Max coins"
              className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
            />
            <input
              type="number"
              step="0.1"
              min={0}
              max={50}
              value={mFee}
              onChange={(e) => setMFee(e.target.value)}
              placeholder="Processing fee %"
              className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
            />
            <input
              required
              value={mLabel}
              onChange={(e) => setMLabel(e.target.value)}
              placeholder="Account label (e.g. bKash Number)"
              className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />
            <input
              value={mPlaceholder}
              onChange={(e) => setMPlaceholder(e.target.value)}
              placeholder="Placeholder (e.g. 017XXXXXXXX)"
              className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
          >
            Add Payout Method
          </button>
        </form>

        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
          {payoutMethods.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <CreditCard className="w-7 h-7 text-slate-600 mx-auto" />
              <p className="text-sm text-slate-400">No payout methods configured yet.</p>
            </div>
          ) : (
            payoutMethods.map((pm) => (
              <div key={pm.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">{pm.name}</p>
                  <p className="text-xs text-slate-400 font-mono-num">
                    Min {pm.minCoins.toLocaleString()} · Max {pm.maxCoins.toLocaleString()} · Fee {pm.processingFeePercent}% · {pm.accountLabel}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      await setDoc(
                        doc(db, 'payoutMethods', pm.id),
                        { ...pm, enabled: !pm.enabled, updatedAt: serverTimestamp() },
                        { merge: true }
                      );
                    }}
                    className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold ${
                      pm.enabled ? 'bg-emerald-600/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {pm.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    onClick={() => deleteDoc(doc(db, 'payoutMethods', pm.id))}
                    className="min-h-[38px] px-2.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // Withdrawal Management Control Center
  const filteredWd = wdFilter === 'all' ? withdrawals : withdrawals.filter((w) => w.status === wdFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Withdrawal Control Center</h2>
          <p className="text-xs text-slate-400">
            Approve, mark as paid with reference, or reject with atomic coin refund
          </p>
        </div>

        <select
          value={wdFilter}
          onChange={(e) => setWdFilter(e.target.value as typeof wdFilter)}
          className="min-h-[40px] rounded-xl bg-[#0E1629] border border-slate-800 px-3 text-xs text-white self-start"
        >
          <option value="all">All ({withdrawals.length})</option>
          <option value="pending">Pending ({withdrawals.filter((w) => w.status === 'pending').length})</option>
          <option value="approved">Approved ({withdrawals.filter((w) => w.status === 'approved').length})</option>
          <option value="paid">Paid ({withdrawals.filter((w) => w.status === 'paid').length})</option>
          <option value="rejected">Rejected ({withdrawals.filter((w) => w.status === 'rejected').length})</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
        {filteredWd.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Wallet className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm text-slate-400">No withdrawal requests match this filter.</p>
          </div>
        ) : (
          filteredWd.map((w) => (
            <div key={w.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="font-semibold text-white">{w.userName}</span>
                  <span>·</span>
                  <span>{w.methodName}</span>
                  <span>·</span>
                  <span className="font-mono-num">{w.accountDetailsMasked}</span>
                  <span>·</span>
                  <span
                    className={`font-semibold capitalize ${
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
                <p className="text-xs font-mono-num text-slate-300">
                  {w.coinAmount.toLocaleString()} coins → Net {w.currencySymbol}{w.netCashAmount.toFixed(2)} (Fee {w.currencySymbol}{w.feeCashAmount.toFixed(2)}) · {formatTimestamp(w.createdAt)}
                </p>
                <p className="text-[11px] font-mono-num text-slate-500">UID: {w.uid} · ID: {w.id}</p>
                {w.paymentReference && (
                  <p className="text-xs text-emerald-400 font-mono-num">Ref: {w.paymentReference}</p>
                )}
              </div>

              {(w.status === 'pending' || w.status === 'approved') && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {w.status === 'pending' && (
                    <button
                      onClick={() => setConfirmWd({ item: w, nextStatus: 'approved' })}
                      className="min-h-[38px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                    >
                      Approve
                    </button>
                  )}
                  <button
                    onClick={() => setConfirmWd({ item: w, nextStatus: 'paid' })}
                    className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                  >
                    Mark as Paid
                  </button>
                  <button
                    onClick={() => setConfirmWd({ item: w, nextStatus: 'rejected' })}
                    className="min-h-[38px] px-3.5 rounded-xl border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-300"
                  >
                    Reject &amp; Refund
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Confirmation Modal for Financial Actions */}
      {confirmWd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white capitalize">
              Confirm Withdrawal {confirmWd.nextStatus}
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              User: <span className="text-white font-semibold">{confirmWd.item.userName}</span> ·{' '}
              {confirmWd.item.methodName} ({confirmWd.item.accountDetailsMasked}) ·{' '}
              <span className="font-mono-num text-white">
                {confirmWd.item.currencySymbol}{confirmWd.item.netCashAmount.toFixed(2)}
              </span>
            </p>

            {confirmWd.nextStatus === 'paid' && (
              <input
                required
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Payment Transaction Reference (Required)"
                className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            )}
            <input
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder="Admin note (optional)"
              className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmWd(null)}
                disabled={processing}
                className="min-h-[40px] px-4 rounded-xl border border-slate-700 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmWithdrawalAction}
                disabled={processing}
                className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
              >
                {processing ? 'Processing...' : 'Confirm Action'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
