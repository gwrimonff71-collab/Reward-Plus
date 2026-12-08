import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, CheckCircle2, Coins, Download, FileCheck2, Megaphone, Users, Wallet } from 'lucide-react';
import type {
  AdPlacement,
  AdminLog,
  AppListing,
  SurveyItem,
  TaskItem,
  UserProfile,
  WithdrawalRequest,
} from '../../shared/types';
import { formatTimestamp } from '../../shared/validation';

interface Props {
  users: UserProfile[];
  tasks: TaskItem[];
  surveys: SurveyItem[];
  apps: AppListing[];
  withdrawals: WithdrawalRequest[];
  adPlacements: AdPlacement[];
  adminLogs: AdminLog[];
}

export const AdminDashboard: React.FC<Props> = ({
  users,
  tasks,
  surveys,
  apps,
  withdrawals,
  adPlacements,
  adminLogs,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);

  const metrics = useMemo(() => {
    const activeUsers = users.filter((u) => u.status === 'active').length;
    const newToday = users.filter((u) => {
      const ts = formatTimestamp(u.createdAt);
      return ts.includes(new Date().toLocaleDateString()) || u.lastActiveDate === todayStr;
    }).length;
    const totalVerifiedTasks = tasks.reduce((acc, t) => acc + (t.completedCount || 0), 0);
    const totalVerifiedSurveys = surveys.reduce((acc, s) => acc + (s.completedCount || 0), 0);
    const totalCoinsIssued = users.reduce((acc, u) => acc + (u.lifetimeCoins || 0), 0);
    const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending').length;
    const approvedWithdrawals = withdrawals.filter((w) => w.status === 'approved' || w.status === 'paid').length;
    const totalApkDownloads = apps.reduce((acc, a) => acc + (a.downloadCount || 0), 0);
    const activeAds = adPlacements.filter((a) => a.enabled).length;

    return {
      totalUsers: users.length,
      activeUsers,
      newToday,
      totalVerifiedTasks,
      totalVerifiedSurveys,
      totalCoinsIssued,
      pendingWithdrawals,
      approvedWithdrawals,
      totalApkDownloads,
      activeAds,
    };
  }, [users, tasks, surveys, apps, withdrawals, adPlacements, todayStr]);

  // Real data aggregation for charts (never fabricated)
  const categoryTaskChart = useMemo(() => {
    const counts: Record<string, number> = {};
    tasks.forEach((t) => {
      counts[t.category] = (counts[t.category] || 0) + (t.completedCount || 0);
    });
    return Object.entries(counts).map(([name, completions]) => ({
      name: name.replace('_', ' '),
      completions,
    }));
  }, [tasks]);

  const withdrawalStatusChart = useMemo(() => {
    const statuses = ['pending', 'approved', 'paid', 'rejected'] as const;
    return statuses.map((status) => ({
      status,
      coins: withdrawals
        .filter((w) => w.status === status)
        .reduce((acc, w) => acc + (w.coinAmount || 0), 0),
      count: withdrawals.filter((w) => w.status === status).length,
    }));
  }, [withdrawals]);

  const userGrowthChart = useMemo(() => {
    const buckets: Record<string, number> = {};
    users.forEach((u) => {
      const dateStr = formatTimestamp(u.createdAt).split(',')[0] || 'Unknown';
      buckets[dateStr] = (buckets[dateStr] || 0) + 1;
    });
    return Object.entries(buckets)
      .slice(-7)
      .map(([date, signups]) => ({ date, signups }));
  }, [users]);

  const kpis = [
    { label: 'Total Users', value: metrics.totalUsers, sub: `${metrics.activeUsers} active · ${metrics.newToday} today`, icon: Users },
    { label: 'Verified Tasks', value: metrics.totalVerifiedTasks, sub: `${tasks.length} total tasks`, icon: CheckCircle2 },
    { label: 'Verified Surveys', value: metrics.totalVerifiedSurveys, sub: `${surveys.length} total surveys`, icon: FileCheck2 },
    { label: 'Total Coins Issued', value: metrics.totalCoinsIssued, sub: 'Server-verified lifetime', icon: Coins },
    { label: 'Pending Withdrawals', value: metrics.pendingWithdrawals, sub: `${metrics.approvedWithdrawals} approved/paid`, icon: Wallet },
    { label: 'APK Downloads', value: metrics.totalApkDownloads, sub: `${apps.length} app listings`, icon: Download },
    { label: 'Ad Placements', value: `${metrics.activeAds}/${adPlacements.length}`, sub: 'Enabled units', icon: Megaphone },
    { label: 'Audit Logs', value: adminLogs.length, sub: 'Immutable events', icon: Activity },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-white">Real-Time Operations Overview</h2>
        <p className="text-xs text-slate-400">
          All figures computed directly from live Firestore collections
        </p>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="rounded-2xl bg-[#0E1629] border border-slate-800 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">{k.label}</span>
                <Icon className="w-4 h-4 text-violet-400" />
              </div>
              <p className="font-mono-num text-2xl font-bold text-white">
                {typeof k.value === 'number' ? k.value.toLocaleString() : k.value}
              </p>
              <p className="text-[11px] text-slate-500">{k.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Real Data Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-white">User Registrations</h3>
          <div className="h-52">
            {userGrowthChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No registered user data yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={userGrowthChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#060A17', borderColor: '#1E293B', borderRadius: 12, fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="signups" stroke="#7C3AED" fill="#7C3AED" fillOpacity={0.2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-white">Verified Task Completions</h3>
          <div className="h-52">
            {categoryTaskChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No task completions recorded yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryTaskChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#060A17', borderColor: '#1E293B', borderRadius: 12, fontSize: 12 }}
                  />
                  <Bar dataKey="completions" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-white">Withdrawals by Status</h3>
          <div className="h-52">
            {withdrawals.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No withdrawal requests yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={withdrawalStatusChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="status" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#060A17', borderColor: '#1E293B', borderRadius: 12, fontSize: 12 }}
                  />
                  <Bar dataKey="count" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Recent Admin Activity Feed */}
      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 space-y-4">
        <h3 className="font-display text-base font-semibold text-white">Recent Activity Feed</h3>
        {adminLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Admin actions (publishing tasks, approving payouts, coin adjustments) will appear here.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {adminLogs.slice(0, 8).map((log) => (
              <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-white">{log.action}</span>
                  <span className="text-slate-400"> · {log.targetCollection}/{log.targetId}</span>
                  {log.reason && <p className="text-slate-400 mt-0.5">Reason: {log.reason}</p>}
                </div>
                <div className="text-slate-400 font-mono-num shrink-0">
                  {log.adminEmail} · {formatTimestamp(log.createdAt)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
