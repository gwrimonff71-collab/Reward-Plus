import React from 'react';
import { ArrowUpRight, CheckCircle2, ClipboardList, Coins, FileSpreadsheet, Smartphone, TrendingUp } from 'lucide-react';
import type { AdPlacement, AppListing, RewardSettings, SurveyItem, TaskItem, TransactionItem, UserProfile } from '../../shared/types';
import { formatTimestamp } from '../../shared/validation';
import { AdPlacementSlot } from './AdPlacementSlot';

interface Props {
  profile: UserProfile;
  rewardSettings: RewardSettings | null;
  tasks: TaskItem[];
  surveys: SurveyItem[];
  apps: AppListing[];
  transactions: TransactionItem[];
  adPlacements: AdPlacement[];
  onNavigate: (tab: 'tasks' | 'surveys' | 'apps' | 'wallet') => void;
}

export const HomeDashboard: React.FC<Props> = ({
  profile,
  rewardSettings,
  tasks,
  surveys,
  apps,
  transactions,
  adPlacements,
  onNavigate,
}) => {
  const coinsPerUnit = rewardSettings?.coinsPerUnit || 1000;
  const unitCash = rewardSettings?.unitCashValue || 10;
  const symbol = rewardSettings?.currencySymbol || '৳';
  const minWithdraw = rewardSettings?.minWithdrawalCoins || 5000;
  const dailyGoal = rewardSettings?.dailyEarningLimitCoins || 2000;

  const cashEquivalent = ((profile.availableCoins / coinsPerUnit) * unitCash).toFixed(2);
  const progressPct = Math.min(100, Math.round((profile.todayCoins / Math.max(1, dailyGoal)) * 100));
  const withdrawProgressPct = Math.min(100, Math.round((profile.availableCoins / Math.max(1, minWithdraw)) * 100));

  const ringRadius = 26;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (progressPct / 100) * ringCircumference;

  const bannerPlacement = adPlacements.find((a) => a.format === 'banner');
  const rewardedPlacement = adPlacements.find((a) => a.format === 'rewarded');

  return (
    <div className="space-y-6">
      {/* Hero Wallet Card + Daily Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="lg:col-span-2 relative rounded-3xl overflow-hidden border border-slate-800 bg-[#0E1629] p-6 flex flex-col justify-between min-h-[220px]">
          <img
            src="/src/assets/images/cashorbit_hero_card_1796723887054.jpg"
            alt="CashOrbit balance backdrop"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#060A17]/95 via-[#060A17]/80 to-[#060A17]/60" />

          <div className="relative z-10 flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src={profile.photoURL || '/src/assets/images/default_user_avatar_1796723888061.jpg'}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-slate-700"
              />
              <div>
                <p className="text-xs text-slate-400">Welcome back</p>
                <h2 className="font-display text-lg font-bold text-white truncate max-w-[200px] sm:max-w-xs">
                  {profile.displayName}
                </h2>
              </div>
            </div>
            <button
              onClick={() => onNavigate('wallet')}
              className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              Withdraw
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>

          <div className="relative z-10 mt-6 grid grid-cols-2 sm:grid-cols-3 gap-4 items-end">
            <div>
              <p className="text-xs text-slate-400">Available Balance</p>
              <p className="font-mono-num text-3xl sm:text-4xl font-bold text-white mt-0.5">
                {profile.availableCoins.toLocaleString()}
              </p>
              <p className="text-xs text-blue-400 font-mono-num mt-1">
                ≈ {symbol}{cashEquivalent} ({coinsPerUnit.toLocaleString()} coins = {symbol}{unitCash})
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Lifetime Earned</p>
              <p className="font-mono-num text-xl font-semibold text-slate-200 mt-0.5">
                {profile.lifetimeCoins.toLocaleString()}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Min withdraw: <span className="font-mono-num text-slate-200">{minWithdraw.toLocaleString()}</span>
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                <span>Payout Threshold</span>
                <span className="font-mono-num">{withdrawProgressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-500 rounded-full transition-all duration-300"
                  style={{ width: `${withdrawProgressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Daily Progress Card */}
        <div className="rounded-3xl bg-[#0E1629] border border-slate-800 p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400">Daily Earning Progress</p>
              <h3 className="font-display text-base font-bold text-white mt-0.5">Today&apos;s Activity</h3>
            </div>
            <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
              <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
                <circle cx="32" cy="32" r={ringRadius} stroke="#1E293B" strokeWidth="6" fill="none" />
                <circle
                  cx="32"
                  cy="32"
                  r={ringRadius}
                  stroke="#3B82F6"
                  strokeWidth="6"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <span className="absolute font-mono-num text-xs font-bold text-white">{progressPct}%</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
            <div>
              <p className="text-xs text-slate-400">Today&apos;s Coins</p>
              <p className="font-mono-num text-xl font-bold text-white mt-0.5">
                {profile.todayCoins.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Tasks Done</p>
              <p className="font-mono-num text-xl font-bold text-white mt-0.5">
                {profile.todayTasksCount}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
            <span>Daily cap: {dailyGoal.toLocaleString()} coins</span>
            <span>Pending: {profile.pendingCoins.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Active Opportunities Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          onClick={() => onNavigate('tasks')}
          className="text-left rounded-2xl bg-[#0E1629] hover:bg-[#131E36] border border-slate-800 p-5 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-blue-600/15 text-blue-400 flex items-center justify-center">
              <ClipboardList className="w-5 h-5" />
            </div>
            <span className="font-mono-num text-xs text-slate-400">{tasks.length} active</span>
          </div>
          <h3 className="font-display text-base font-semibold text-white">Task Center</h3>
          <p className="text-xs text-slate-400">
            Complete reading, website &amp; proof tasks for verified coin rewards
          </p>
        </button>

        <button
          onClick={() => onNavigate('surveys')}
          className="text-left rounded-2xl bg-[#0E1629] hover:bg-[#131E36] border border-slate-800 p-5 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-blue-600/15 text-blue-400 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
            <span className="font-mono-num text-xs text-slate-400">{surveys.length} available</span>
          </div>
          <h3 className="font-display text-base font-semibold text-white">Survey Center</h3>
          <p className="text-xs text-slate-400">
            Provider-verified surveys with tracked session IDs
          </p>
        </button>

        <button
          onClick={() => onNavigate('apps')}
          className="text-left rounded-2xl bg-[#0E1629] hover:bg-[#131E36] border border-slate-800 p-5 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-blue-600/15 text-blue-400 flex items-center justify-center">
              <Smartphone className="w-5 h-5" />
            </div>
            <span className="font-mono-num text-xs text-slate-400">{apps.length} apps</span>
          </div>
          <h3 className="font-display text-base font-semibold text-white">APK Download Center</h3>
          <p className="text-xs text-slate-400">
            Verified partner APK releases &amp; attribution rewards
          </p>
        </button>
      </div>

      {/* Admin-Controlled Ad Placements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <AdPlacementSlot placement={bannerPlacement} format="banner" uid={profile.uid} />
        <AdPlacementSlot placement={rewardedPlacement} format="rewarded" uid={profile.uid} />
      </div>

      {/* Recent Transactions */}
      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-white">Recent Ledger Activity</h3>
            <p className="text-xs text-slate-400">Immutable server-verified coin transactions</p>
          </div>
          <button
            onClick={() => onNavigate('wallet')}
            className="min-h-[40px] px-3 rounded-lg text-xs font-medium text-blue-400 hover:bg-blue-500/10 flex items-center gap-1.5 transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Full Wallet
          </button>
        </div>

        {transactions.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <Coins className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">No verified transactions yet</p>
            <p className="text-xs text-slate-500">
              Complete a task or survey to see verified coin ledger entries here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {transactions.slice(0, 5).map((tx) => (
              <div key={tx.id} className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-slate-800 text-blue-400 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {tx.note || tx.type.replace(/_/g, ' ')}
                    </p>
                    <p className="text-xs text-slate-400">
                      {tx.status} · {formatTimestamp(tx.createdAt)}
                    </p>
                  </div>
                </div>
                <span
                  className={`font-mono-num text-sm font-semibold shrink-0 ${
                    tx.coinAmount >= 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {tx.coinAmount >= 0 ? `+${tx.coinAmount}` : tx.coinAmount}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
