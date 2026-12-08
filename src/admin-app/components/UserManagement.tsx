import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Coins, Search, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type {
  SurveySession,
  TaskSubmission,
  TransactionItem,
  UserProfile,
  UserStatus,
  WithdrawalRequest,
} from '../../shared/types';
import { clampString, formatTimestamp, generateSafeId } from '../../shared/validation';
import { recordAdminLog } from '../utils/audit';

interface Props {
  adminUid: string;
  adminEmail: string;
  users: UserProfile[];
}

export const UserManagement: React.FC<Props> = ({ adminUid, adminEmail, users }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | UserStatus>('all');
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [userTx, setUserTx] = useState<TransactionItem[]>([]);
  const [userSubs, setUserSubs] = useState<TaskSubmission[]>([]);
  const [userSurveys, setUserSurveys] = useState<SurveySession[]>([]);
  const [userWithdrawals, setUserWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Audited coin adjustment state
  const [adjustType, setAdjustType] = useState<'credit' | 'debit'>('credit');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const filtered = users.filter((u) => {
    const matchesStatus = statusFilter === 'all' || u.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  useEffect(() => {
    if (!selectedUser) return;
    let active = true;
    setLoadingDetails(true);
    const uid = selectedUser.uid;

    Promise.all([
      getDocs(query(collection(db, 'transactions'), where('uid', '==', uid), limit(30))),
      getDocs(query(collection(db, 'taskSubmissions'), where('uid', '==', uid), limit(30))),
      getDocs(query(collection(db, 'surveySessions'), where('uid', '==', uid), limit(30))),
      getDocs(query(collection(db, 'withdrawals'), where('uid', '==', uid), limit(30))),
    ])
      .then(([txSnap, subSnap, srvSnap, wdSnap]) => {
        if (!active) return;
        setUserTx(txSnap.docs.map((d) => d.data() as TransactionItem));
        setUserSubs(subSnap.docs.map((d) => d.data() as TaskSubmission));
        setUserSurveys(srvSnap.docs.map((d) => d.data() as SurveySession));
        setUserWithdrawals(wdSnap.docs.map((d) => d.data() as WithdrawalRequest));
      })
      .catch((err) => handleFirestoreError(err, OperationType.LIST, `userDetails/${uid}`))
      .finally(() => {
        if (active) setLoadingDetails(false);
      });

    return () => {
      active = false;
    };
  }, [selectedUser]);

  const handleToggleStatus = async (user: UserProfile, nextStatus: 'active' | 'suspended') => {
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await recordAdminLog({
        adminUid,
        adminEmail,
        action: nextStatus === 'suspended' ? 'user_suspend' : 'user_reactivate',
        targetCollection: 'users',
        targetId: user.uid,
        previousValue: user.status,
        updatedValue: nextStatus,
        reason: `Admin changed account status to ${nextStatus}`,
        result: 'success',
      });
      setSuccess(`Account ${user.email} is now ${nextStatus}.`);
      setSelectedUser((prev) => (prev && prev.uid === user.uid ? { ...prev, status: nextStatus } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAuditedCoinAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setError(null);
    setSuccess(null);

    const amount = Math.floor(Number(adjustAmount));
    if (!Number.isInteger(amount) || amount <= 0) {
      setError('Enter a positive whole coin amount.');
      return;
    }
    if (adjustReason.trim().length < 5) {
      setError('A clear audit reason (minimum 5 characters) is mandatory for every manual coin adjustment.');
      return;
    }

    setSubmitting(true);
    const txId = generateSafeId('adj');
    try {
      let prevBal = 0;
      let nextBal = 0;

      await runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', selectedUser.uid);
        const snap = await tx.get(userRef);
        if (!snap.exists()) throw new Error('User record not found.');
        const data = snap.data() as UserProfile;
        prevBal = data.availableCoins;

        if (adjustType === 'debit' && prevBal < amount) {
          throw new Error('Cannot deduct more coins than user available balance.');
        }

        nextBal = adjustType === 'credit' ? prevBal + amount : prevBal - amount;
        const delta = adjustType === 'credit' ? amount : -amount;

        tx.update(userRef, {
          availableCoins: nextBal,
          lifetimeCoins: adjustType === 'credit' ? data.lifetimeCoins + amount : data.lifetimeCoins,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'transactions', txId), {
          id: txId,
          uid: selectedUser.uid,
          type: adjustType === 'credit' ? 'admin_credit' : 'admin_debit',
          coinAmount: delta,
          status: 'verified',
          relatedId: adminUid,
          note: clampString(`Admin adjustment (${adminEmail}): ${adjustReason}`, 400),
          createdAt: serverTimestamp(),
        });
      });

      await recordAdminLog({
        adminUid,
        adminEmail,
        action: 'coin_adjustment',
        targetCollection: 'users',
        targetId: selectedUser.uid,
        previousValue: String(prevBal),
        updatedValue: String(nextBal),
        reason: clampString(adjustReason, 500),
        result: 'success',
      });

      setSuccess(`Audited ${adjustType} of ${amount} coins applied to ${selectedUser.email}.`);
      setSelectedUser((prev) => (prev ? { ...prev, availableCoins: nextBal } : null));
      setAdjustAmount('');
      setAdjustReason('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Coin adjustment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-white">User Management</h2>
          <p className="text-xs text-slate-400">
            Search users, inspect full history, manage suspensions, and perform audited coin adjustments
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, UID..."
              className="min-h-[42px] pl-9 pr-3 rounded-xl bg-[#0E1629] border border-slate-800 text-xs text-white focus:border-violet-500 focus:outline-none w-56"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | UserStatus)}
            className="min-h-[42px] rounded-xl bg-[#0E1629] border border-slate-800 px-3 text-xs text-white"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="deletion_requested">Deletion Requested</option>
          </select>
        </div>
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

      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="py-3.5 px-4 font-medium">User</th>
              <th className="py-3.5 px-4 font-medium">UID</th>
              <th className="py-3.5 px-4 font-medium text-right">Available Coins</th>
              <th className="py-3.5 px-4 font-medium text-right">Lifetime</th>
              <th className="py-3.5 px-4 font-medium">Status</th>
              <th className="py-3.5 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  No users match the current filter.
                </td>
              </tr>
            ) : (
              filtered.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-800/30">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-white">{u.displayName}</p>
                    <p className="text-slate-400">{u.email}</p>
                  </td>
                  <td className="py-3 px-4 font-mono-num text-slate-400">{u.uid.slice(0, 12)}...</td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold text-white">
                    {u.availableCoins.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-slate-300">
                    {u.lifetimeCoins.toLocaleString()}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-semibold capitalize ${
                        u.status === 'active'
                          ? 'text-emerald-400'
                          : u.status === 'suspended'
                          ? 'text-red-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {u.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      onClick={() => {
                        setError(null);
                        setSuccess(null);
                        setSelectedUser(u);
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-violet-600/20 hover:bg-violet-600/30 text-violet-300 font-semibold"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* User Inspector & Audited Adjustment Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl rounded-3xl bg-[#0E1629] border border-slate-800 p-6 space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white">{selectedUser.displayName}</h3>
                <p className="text-xs text-slate-400 font-mono-num">
                  {selectedUser.email} · UID: {selectedUser.uid}
                </p>
              </div>
              <button
                onClick={() => setSelectedUser(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-[#060A17] border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Available</p>
                <p className="font-mono-num text-lg font-bold text-white">
                  {selectedUser.availableCoins.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl bg-[#060A17] border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Lifetime</p>
                <p className="font-mono-num text-lg font-bold text-emerald-400">
                  {selectedUser.lifetimeCoins.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl bg-[#060A17] border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Redeemed</p>
                <p className="font-mono-num text-lg font-bold text-slate-200">
                  {selectedUser.redeemedCoins.toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl bg-[#060A17] border border-slate-800 p-3 flex flex-col justify-between">
                <p className="text-[11px] text-slate-400">Account Action</p>
                {selectedUser.status === 'active' ? (
                  <button
                    onClick={() => handleToggleStatus(selectedUser, 'suspended')}
                    disabled={submitting}
                    className="mt-1 py-1.5 px-2.5 rounded-lg bg-red-600/20 hover:bg-red-600/30 text-red-300 text-xs font-semibold flex items-center gap-1"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" /> Suspend
                  </button>
                ) : (
                  <button
                    onClick={() => handleToggleStatus(selectedUser, 'active')}
                    disabled={submitting}
                    className="mt-1 py-1.5 px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-semibold flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Reactivate
                  </button>
                )}
              </div>
            </div>

            {/* Audited Coin Adjustment Form */}
            <form
              onSubmit={handleAuditedCoinAdjustment}
              className="rounded-2xl bg-[#060A17] border border-slate-800 p-4 space-y-3"
            >
              <h4 className="text-xs font-semibold text-white flex items-center gap-2">
                <Coins className="w-4 h-4 text-violet-400" />
                Audited Manual Coin Adjustment (Logged to AdminLogs &amp; Immutable Ledger)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value as 'credit' | 'debit')}
                  className="min-h-[42px] rounded-xl bg-[#0E1629] border border-slate-800 px-3 text-xs text-white"
                >
                  <option value="credit">Add Coins (Credit)</option>
                  <option value="debit">Deduct Coins (Debit)</option>
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  placeholder="Coin amount"
                  className="min-h-[42px] rounded-xl bg-[#0E1629] border border-slate-800 px-3 text-xs text-white font-mono-num"
                />
                <input
                  type="text"
                  required
                  minLength={5}
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Mandatory audit reason"
                  className="min-h-[42px] rounded-xl bg-[#0E1629] border border-slate-800 px-3 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
              >
                {submitting ? 'Applying Audited Transaction...' : 'Apply Audited Coin Adjustment'}
              </button>
            </form>

            {/* User Histories */}
            {loadingDetails ? (
              <p className="text-xs text-slate-400">Loading user activity histories...</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl bg-[#060A17] border border-slate-800 p-4 space-y-2">
                  <p className="font-semibold text-white">Transactions ({userTx.length})</p>
                  {userTx.slice(0, 6).map((t) => (
                    <div key={t.id} className="flex justify-between text-slate-400">
                      <span className="truncate max-w-[180px]">{t.note || t.type}</span>
                      <span className="font-mono-num text-white">{t.coinAmount}</span>
                    </div>
                  ))}
                  {userTx.length === 0 && <p className="text-slate-500">None</p>}
                </div>

                <div className="rounded-xl bg-[#060A17] border border-slate-800 p-4 space-y-2">
                  <p className="font-semibold text-white">
                    Tasks ({userSubs.length}) · Surveys ({userSurveys.length}) · Withdrawals ({userWithdrawals.length})
                  </p>
                  {userWithdrawals.slice(0, 6).map((w) => (
                    <div key={w.id} className="flex justify-between text-slate-400">
                      <span>{w.methodName} ({w.status})</span>
                      <span className="font-mono-num text-white">{w.coinAmount}</span>
                    </div>
                  ))}
                  {userWithdrawals.length === 0 && <p className="text-slate-500">No withdrawals yet</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
