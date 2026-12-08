import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Bell,
  ClipboardList,
  FileCheck2,
  Home,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType, testFirestoreConnection } from '../shared/firebase';
import type {
  AdPlacement,
  AppConfig,
  AppListing,
  NotificationItem,
  PayoutMethod,
  RewardSettings,
  SurveyItem,
  SurveySession,
  TaskItem,
  TaskSubmission,
  TransactionItem,
  UserProfile,
  WithdrawalRequest,
} from '../shared/types';
import { OfflineIndicator, PWAInstallButton } from '../shared/usePWA';
import { clampString, FIELD_LIMITS } from '../shared/validation';
import { initWorkspaceAuthListener } from '../shared/workspace';
import { AppDownloadCenter } from './components/AppDownloadCenter';
import { AuthGate } from './components/AuthGate';
import { HomeDashboard } from './components/HomeDashboard';
import { NotificationsPanel, ProfileAndSettings } from './components/NotificationsAndProfile';
import { SplashAndOnboarding } from './components/SplashAndOnboarding';
import { SurveyCenter } from './components/SurveyCenter';
import { TaskCenter } from './components/TaskCenter';
import { WalletAndWithdraw } from './components/WalletAndWithdraw';

type TabKey = 'home' | 'tasks' | 'surveys' | 'apps' | 'wallet' | 'notifications' | 'profile';

export const UserApp: React.FC = () => {
  const [onboardingDone, setOnboardingDone] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cashorbit_onboarded') === '1';
    } catch {
      return false;
    }
  });
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [connError, setConnError] = useState<string | null>(null);

  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [rewardSettings, setRewardSettings] = useState<RewardSettings | null>(null);
  const [payoutMethods, setPayoutMethods] = useState<PayoutMethod[]>([]);
  const [adPlacements, setAdPlacements] = useState<AdPlacement[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [surveys, setSurveys] = useState<SurveyItem[]>([]);
  const [surveySessions, setSurveySessions] = useState<SurveySession[]>([]);
  const [apps, setApps] = useState<AppListing[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    testFirestoreConnection().then((res) => {
      if (!res.ok && res.message) setConnError(res.message);
    });
    const unsubWorkspace = initWorkspaceAuthListener();
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
    });
    return () => {
      unsubWorkspace();
      unsubAuth();
    };
  }, []);

  // Live AppConfig listener (accessible before auth for maintenance gating)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'appConfig', 'global'),
      (snap) => {
        if (snap.exists()) setAppConfig(snap.data() as AppConfig);
      },
      () => {
        // Fallback silently if appConfig not yet seeded
      }
    );
    return unsub;
  }, []);

  // Ensure User document exists once authenticated and listen to real-time updates
  useEffect(() => {
    if (!authReady || !fbUser) {
      setProfile(null);
      return;
    }

    const uid = fbUser.uid;
    setProfileLoading(true);
    const userRef = doc(db, 'users', uid);

    const unsubProfile = onSnapshot(
      userRef,
      async (snap) => {
        if (!snap.exists()) {
          try {
            await setDoc(userRef, {
              uid,
              displayName: clampString(fbUser.displayName || fbUser.email?.split('@')[0] || 'CashOrbit User', FIELD_LIMITS.displayNameMax),
              email: clampString(fbUser.email || 'user@cashorbit.app', FIELD_LIMITS.emailMax),
              photoURL: fbUser.photoURL || '',
              status: 'active',
              availableCoins: 0,
              pendingCoins: 0,
              lifetimeCoins: 0,
              redeemedCoins: 0,
              todayCoins: 0,
              todayTasksCount: 0,
              lastActiveDate: new Date().toISOString().slice(0, 10),
              language: 'en',
              notificationsEnabled: true,
              suspiciousFlags: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
          }
        } else {
          setProfile(snap.data() as UserProfile);
          setProfileLoading(false);
        }
      },
      (err) => {
        setProfileLoading(false);
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    );

    return unsubProfile;
  }, [authReady, fbUser]);

  // Attach real-time listeners for earning data ONLY when verified and active
  const isVerifiedAndActive = Boolean(fbUser && fbUser.emailVerified && profile?.status === 'active');

  useEffect(() => {
    if (!isVerifiedAndActive || !fbUser) return;
    const uid = fbUser.uid;

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'rewardSettings', 'global'),
        (snap) => {
          if (snap.exists()) setRewardSettings(snap.data() as RewardSettings);
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'rewardSettings/global')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'payoutMethods'), where('enabled', '==', true), limit(20)),
        (snap) => setPayoutMethods(snap.docs.map((d) => d.data() as PayoutMethod)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'payoutMethods')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'adSettings'), limit(20)),
        (snap) => setAdPlacements(snap.docs.map((d) => d.data() as AdPlacement)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'adSettings')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'tasks'), where('status', '==', 'active'), limit(50)),
        (snap) => setTasks(snap.docs.map((d) => d.data() as TaskItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'taskSubmissions'), where('uid', '==', uid), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => setSubmissions(snap.docs.map((d) => d.data() as TaskSubmission)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'taskSubmissions')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'surveys'), where('status', '==', 'active'), limit(50)),
        (snap) => setSurveys(snap.docs.map((d) => d.data() as SurveyItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'surveys')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'surveySessions'), where('uid', '==', uid), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => setSurveySessions(snap.docs.map((d) => d.data() as SurveySession)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'surveySessions')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'apps'), where('status', '==', 'published'), limit(50)),
        (snap) => setApps(snap.docs.map((d) => d.data() as AppListing)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'apps')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'transactions'), where('uid', '==', uid), orderBy('createdAt', 'desc'), limit(60)),
        (snap) => setTransactions(snap.docs.map((d) => d.data() as TransactionItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'withdrawals'), where('uid', '==', uid), orderBy('createdAt', 'desc'), limit(40)),
        (snap) => setWithdrawals(snap.docs.map((d) => d.data() as WithdrawalRequest)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('targetUid', 'in', [uid, 'all']), limit(40)),
        (snap) => setNotifications(snap.docs.map((d) => d.data() as NotificationItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [isVerifiedAndActive, fbUser]);

  const brandName = appConfig?.appName || 'CashOrbit';

  if (appConfig?.maintenanceMode) {
    return (
      <div className="min-h-screen bg-[#060A17] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#0E1629] border border-amber-500/30 p-6 space-y-4 text-center">
          <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
          <h1 className="font-display text-xl font-bold text-white">{brandName} Maintenance</h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            {appConfig.maintenanceMessage || 'Scheduled maintenance is in progress. Please check back shortly.'}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-5 rounded-xl bg-blue-600 text-xs font-semibold text-white inline-flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!onboardingDone) {
    return (
      <SplashAndOnboarding
        appName={brandName}
        onComplete={() => {
          try {
            localStorage.setItem('cashorbit_onboarded', '1');
          } catch {
            // ignore storage block
          }
          setOnboardingDone(true);
        }}
      />
    );
  }

  if (!authReady || (fbUser && profileLoading && !profile)) {
    return (
      <div className="min-h-screen bg-[#060A17] flex flex-col items-center justify-center gap-3">
        <img
          src="/src/assets/images/cashorbit_app_icon_1796723887174.jpg"
          alt={brandName}
          referrerPolicy="no-referrer"
          className="w-14 h-14 rounded-2xl object-cover border border-slate-800"
        />
        <p className="text-xs text-slate-400">Connecting securely to {brandName}...</p>
      </div>
    );
  }

  if (!fbUser || !fbUser.emailVerified || (profile && profile.status !== 'active')) {
    return (
      <AuthGate
        appName={brandName}
        currentUser={fbUser}
        accountStatus={profile?.status}
        onWorkspaceTokenReady={() => {}}
      />
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#060A17] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#0E1629] border border-slate-800 p-6 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
          <p className="text-sm font-semibold text-white">Setting up your profile...</p>
          <button
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-4 rounded-xl bg-blue-600 text-xs font-semibold text-white"
          >
            Refresh
          </button>
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !(n.isRead || (n.readBy || []).includes(profile.uid))).length;

  const navItems: Array<{ id: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'tasks', label: 'Tasks', icon: ClipboardList },
    { id: 'surveys', label: 'Surveys', icon: FileCheck2 },
    { id: 'apps', label: 'Apps', icon: Smartphone },
    { id: 'wallet', label: 'Wallet', icon: Wallet },
  ];

  return (
    <div className="min-h-screen bg-[#060A17] text-slate-100 pb-20 lg:pb-8">
      <OfflineIndicator />

      {/* Top App Bar (Clean 3-zone layout) */}
      <header className="sticky top-0 z-30 bg-[#060A17]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          <button
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <img
              src={appConfig?.logoUrl || '/src/assets/images/cashorbit_app_icon_1796723887174.jpg'}
              alt={brandName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-slate-700"
            />
            <span className="font-display text-base font-bold tracking-tight text-white">{brandName}</span>
          </button>

          <nav className="hidden lg:flex items-center gap-6">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id ? 'text-blue-400' : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              onClick={() => setActiveTab('notifications')}
              aria-label="Notifications"
              className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-800/80 text-slate-300"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-2 right-2 text-[10px] font-mono-num font-bold text-blue-400">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('profile')}
              aria-label="Profile"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-800/80 text-slate-300"
            >
              <UserIcon className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {connError && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 flex items-center justify-between gap-3 text-xs text-red-300">
            <span>{connError}</span>
            <button
              onClick={() => window.location.reload()}
              className="px-3 py-1.5 rounded-lg bg-red-500/20 text-white font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {appConfig?.publicAnnouncement && (
          <div className="rounded-xl bg-blue-600/10 border border-blue-500/25 px-4 py-3 text-xs text-blue-200">
            {appConfig.publicAnnouncement}
          </div>
        )}

        {activeTab === 'home' && (
          <HomeDashboard
            profile={profile}
            rewardSettings={rewardSettings}
            tasks={tasks}
            surveys={surveys}
            apps={apps}
            transactions={transactions}
            adPlacements={adPlacements}
            onNavigate={(t) => setActiveTab(t)}
          />
        )}
        {activeTab === 'tasks' && (
          <TaskCenter
            uid={profile.uid}
            userEmail={profile.email}
            tasks={tasks}
            submissions={submissions}
            tasksEnabled={appConfig?.features?.tasksEnabled ?? true}
          />
        )}
        {activeTab === 'surveys' && (
          <SurveyCenter
            uid={profile.uid}
            surveys={surveys}
            sessions={surveySessions}
            enabled={appConfig?.features?.surveysEnabled ?? true}
          />
        )}
        {activeTab === 'apps' && (
          <AppDownloadCenter
            uid={profile.uid}
            apps={apps}
            enabled={appConfig?.features?.appsEnabled ?? true}
          />
        )}
        {activeTab === 'wallet' && (
          <WalletAndWithdraw
            profile={profile}
            rewardSettings={rewardSettings}
            payoutMethods={payoutMethods}
            transactions={transactions}
            withdrawals={withdrawals}
            withdrawalsEnabled={appConfig?.features?.withdrawalsEnabled ?? true}
            googleSyncEnabled={appConfig?.features?.googleSyncEnabled ?? true}
          />
        )}
        {activeTab === 'notifications' && (
          <NotificationsPanel uid={profile.uid} notifications={notifications} />
        )}
        {activeTab === 'profile' && <ProfileAndSettings profile={profile} appConfig={appConfig} />}
      </main>

      {/* Mobile Bottom Tab Bar (Thumb-zone ergonomic <= 15% height) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#060A17]/95 backdrop-blur-md border-t border-slate-800/80 pb-safe">
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
