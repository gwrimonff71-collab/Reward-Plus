import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Coins,
  CreditCard,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Settings,
  Smartphone,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../shared/firebase';
import type {
  AdPlacement,
  AdminLog,
  AppConfig,
  AppListing,
  NotificationItem,
  PayoutMethod,
  RewardSettings,
  SurveyItem,
  SurveySession,
  TaskItem,
  TaskSubmission,
  UserProfile,
  WithdrawalRequest,
} from '../shared/types';
import { AdminAuthGate } from './components/AdminAuthGate';
import { AdminDashboard } from './components/AdminDashboard';
import { AdControlCenter } from './components/AdControlCenter';
import { ApkManager } from './components/ApkManager';
import { FinanceManager } from './components/FinanceManager';
import { SurveyAndTaskManager } from './components/SurveyAndTaskManager';
import { SystemManager } from './components/SystemManager';
import { UserManagement } from './components/UserManagement';

type NavKey =
  | 'dashboard'
  | 'users'
  | 'surveys'
  | 'tasks'
  | 'apks'
  | 'ads'
  | 'rewards'
  | 'withdrawals'
  | 'payouts'
  | 'notifications'
  | 'settings'
  | 'logs';

export const AdminApp: React.FC = () => {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);

  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Live Firestore Admin Collections
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [surveys, setSurveys] = useState<SurveyItem[]>([]);
  const [surveySessions, setSurveySessions] = useState<SurveySession[]>([]);
  const [apps, setApps] = useState<AppListing[]>([]);
  const [adPlacements, setAdPlacements] = useState<AdPlacement[]>([]);
  const [rewardSettings, setRewardSettings] = useState<RewardSettings | null>(null);
  const [payoutMethods, setPayoutMethods] = useState<PayoutMethod[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [adminLogs, setAdminLogs] = useState<AdminLog[]>([]);

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setIsAdmin(false);
      }
    });
  }, []);

  // Verify admin role strictly via Firestore admins/{uid} document
  useEffect(() => {
    if (!authReady || !fbUser) {
      setIsAdmin(false);
      return;
    }
    setCheckingAdmin(true);
    const unsub = onSnapshot(
      doc(db, 'admins', fbUser.uid),
      (snap) => {
        setIsAdmin(snap.exists() && snap.data()?.active === true);
        setCheckingAdmin(false);
      },
      () => {
        setIsAdmin(false);
        setCheckingAdmin(false);
      }
    );
    return unsub;
  }, [authReady, fbUser]);

  // Attach Admin Firestore listeners strictly after verified Admin authorization
  useEffect(() => {
    if (!isAdmin || !fbUser) return;

    const unsubs: Array<() => void> = [
      onSnapshot(
        query(collection(db, 'users'), limit(200)),
        (snap) => setUsers(snap.docs.map((d) => d.data() as UserProfile)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      ),
      onSnapshot(
        query(collection(db, 'tasks'), limit(100)),
        (snap) => setTasks(snap.docs.map((d) => d.data() as TaskItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
      ),
      onSnapshot(
        query(collection(db, 'taskSubmissions'), orderBy('createdAt', 'desc'), limit(150)),
        (snap) => setSubmissions(snap.docs.map((d) => d.data() as TaskSubmission)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'taskSubmissions')
      ),
      onSnapshot(
        query(collection(db, 'surveys'), limit(100)),
        (snap) => setSurveys(snap.docs.map((d) => d.data() as SurveyItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'surveys')
      ),
      onSnapshot(
        query(collection(db, 'surveySessions'), orderBy('createdAt', 'desc'), limit(150)),
        (snap) => setSurveySessions(snap.docs.map((d) => d.data() as SurveySession)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'surveySessions')
      ),
      onSnapshot(
        query(collection(db, 'apps'), limit(100)),
        (snap) => setApps(snap.docs.map((d) => d.data() as AppListing)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'apps')
      ),
      onSnapshot(
        query(collection(db, 'adSettings'), limit(50)),
        (snap) => setAdPlacements(snap.docs.map((d) => d.data() as AdPlacement)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'adSettings')
      ),
      onSnapshot(
        doc(db, 'rewardSettings', 'global'),
        (snap) => {
          if (snap.exists()) setRewardSettings(snap.data() as RewardSettings);
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'rewardSettings/global')
      ),
      onSnapshot(
        query(collection(db, 'payoutMethods'), limit(30)),
        (snap) => setPayoutMethods(snap.docs.map((d) => d.data() as PayoutMethod)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'payoutMethods')
      ),
      onSnapshot(
        query(collection(db, 'withdrawals'), orderBy('createdAt', 'desc'), limit(150)),
        (snap) => setWithdrawals(snap.docs.map((d) => d.data() as WithdrawalRequest)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals')
      ),
      onSnapshot(
        query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(80)),
        (snap) => setNotifications(snap.docs.map((d) => d.data() as NotificationItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      ),
      onSnapshot(
        doc(db, 'appConfig', 'global'),
        (snap) => {
          if (snap.exists()) setAppConfig(snap.data() as AppConfig);
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'appConfig/global')
      ),
      onSnapshot(
        query(collection(db, 'adminLogs'), orderBy('createdAt', 'desc'), limit(150)),
        (snap) => setAdminLogs(snap.docs.map((d) => d.data() as AdminLog)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'adminLogs')
      ),
    ];

    return () => unsubs.forEach((u) => u());
  }, [isAdmin, fbUser]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#060A17] flex items-center justify-center text-xs text-slate-400">
        Loading APK NOVA Control Center...
      </div>
    );
  }

  if (!fbUser || !isAdmin) {
    return (
      <AdminAuthGate
        currentUser={fbUser}
        isAuthorizedAdmin={isAdmin}
        checkingAdmin={checkingAdmin}
        onClaimedAdmin={() => setIsAdmin(true)}
      />
    );
  }

  const navItems: Array<{ id: NavKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'surveys', label: 'Surveys', icon: FileCheck2 },
    { id: 'tasks', label: 'Tasks', icon: ClipboardList },
    { id: 'apks', label: 'APK Center', icon: Smartphone },
    { id: 'ads', label: 'Ad Control', icon: Megaphone },
    { id: 'rewards', label: 'Coin Settings', icon: Coins },
    { id: 'withdrawals', label: 'Withdrawals', icon: Wallet },
    { id: 'payouts', label: 'Payout Methods', icon: CreditCard },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'settings', label: 'App Settings', icon: Settings },
    { id: 'logs', label: 'Admin Logs', icon: Activity },
  ];

  const activeLabel = navItems.find((n) => n.id === activeNav)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-[#060A17] text-slate-100 flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r border-slate-800/80 bg-[#0A1022] transition-all duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <img
              src="/src/assets/images/apknova_admin_emblem_1796723886809.jpg"
              alt="APK NOVA"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover border border-violet-500/30 shrink-0"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white truncate">APK NOVA</p>
                <p className="text-[10px] text-violet-300 truncate">Admin Control Center</p>
              </div>
            )}
          </div>
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Toggle sidebar"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveNav(item.id)}
                className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-violet-600/20 text-white border border-violet-500/30'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-violet-400' : ''}`} />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800/80">
          <button
            onClick={() => signOut(auth)}
            className="w-full min-h-[42px] px-3 rounded-xl text-xs font-medium text-slate-400 hover:text-red-300 hover:bg-red-500/10 flex items-center gap-3"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[#060A17]/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-800 text-slate-200"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-slate-400">
              <span>APK NOVA</span>
              <span className="mx-2">/</span>
              <span className="text-white font-semibold">{activeLabel}</span>
            </div>
          </div>

          <div className="text-right">
            <p className="text-xs font-medium text-white truncate max-w-[180px]">{fbUser.email}</p>
            <p className="text-[11px] text-violet-400">Verified Admin</p>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeNav === 'dashboard' && (
            <AdminDashboard
              users={users}
              tasks={tasks}
              surveys={surveys}
              apps={apps}
              withdrawals={withdrawals}
              adPlacements={adPlacements}
              adminLogs={adminLogs}
            />
          )}
          {activeNav === 'users' && (
            <UserManagement adminUid={fbUser.uid} adminEmail={fbUser.email || ''} users={users} />
          )}
          {(activeNav === 'surveys' || activeNav === 'tasks') && (
            <SurveyAndTaskManager
              mode={activeNav}
              adminUid={fbUser.uid}
              adminEmail={fbUser.email || ''}
              surveys={surveys}
              surveySessions={surveySessions}
              tasks={tasks}
              submissions={submissions}
            />
          )}
          {activeNav === 'apks' && (
            <ApkManager adminUid={fbUser.uid} adminEmail={fbUser.email || ''} apps={apps} />
          )}
          {activeNav === 'ads' && (
            <AdControlCenter adminUid={fbUser.uid} adminEmail={fbUser.email || ''} placements={adPlacements} />
          )}
          {(activeNav === 'rewards' || activeNav === 'withdrawals' || activeNav === 'payouts') && (
            <FinanceManager
              section={activeNav}
              adminUid={fbUser.uid}
              adminEmail={fbUser.email || ''}
              rewardSettings={rewardSettings}
              withdrawals={withdrawals}
              payoutMethods={payoutMethods}
            />
          )}
          {(activeNav === 'notifications' || activeNav === 'settings' || activeNav === 'logs') && (
            <SystemManager
              section={activeNav}
              adminUid={fbUser.uid}
              adminEmail={fbUser.email || ''}
              notifications={notifications}
              appConfig={appConfig}
              adminLogs={adminLogs}
            />
          )}
        </main>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-72 bg-[#0A1022] border-r border-slate-800 flex flex-col h-full">
            <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/src/assets/images/apknova_admin_emblem_1796723886809.jpg"
                  alt="APK NOVA"
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg object-cover"
                />
                <span className="font-display text-sm font-bold text-white">APK NOVA</span>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-xs font-medium ${
                      active ? 'bg-violet-600/20 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-800">
              <button
                onClick={() => signOut(auth)}
                className="w-full min-h-[44px] px-3 rounded-xl text-xs font-medium text-red-300 hover:bg-red-500/10 flex items-center gap-3"
              >
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
