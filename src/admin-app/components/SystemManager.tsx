import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Activity, Bell, CheckCircle2, Send, Settings } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type { AdminLog, AppConfig, NotificationCategory, NotificationItem } from '../../shared/types';
import { clampString, formatTimestamp, generateSafeId } from '../../shared/validation';
import { recordAdminLog } from '../utils/audit';

interface Props {
  section: 'notifications' | 'settings' | 'logs';
  adminUid: string;
  adminEmail: string;
  notifications: NotificationItem[];
  appConfig: AppConfig | null;
  adminLogs: AdminLog[];
}

export const SystemManager: React.FC<Props> = ({
  section,
  adminUid,
  adminEmail,
  notifications,
  appConfig,
  adminLogs,
}) => {
  const [success, setSuccess] = useState<string | null>(null);

  // Notification Composer
  const [nTitle, setNTitle] = useState('');
  const [nMsg, setNMsg] = useState('');
  const [nCategory, setNCategory] = useState<NotificationCategory>('announcement');
  const [nTarget, setNTarget] = useState('all');
  const [nSchedule, setNSchedule] = useState('');
  const [confirmSend, setConfirmSend] = useState(false);

  // AppConfig Editor
  const [appName, setAppName] = useState(appConfig?.appName || 'CashOrbit');
  const [logoUrl, setLogoUrl] = useState(appConfig?.logoUrl || '');
  const [supportEmail, setSupportEmail] = useState(appConfig?.supportEmail || 'support@cashorbit.app');
  const [privacyUrl, setPrivacyUrl] = useState(appConfig?.privacyPolicyUrl || '');
  const [termsUrl, setTermsUrl] = useState(appConfig?.termsUrl || '');
  const [minVer, setMinVer] = useState(appConfig?.minAppVersion || '1.0.0');
  const [maintenanceMode, setMaintenanceMode] = useState(appConfig?.maintenanceMode ?? false);
  const [maintenanceMsg, setMaintenanceMsg] = useState(appConfig?.maintenanceMessage || '');
  const [announcement, setAnnouncement] = useState(appConfig?.publicAnnouncement || '');
  const [surveysEnabled, setSurveysEnabled] = useState(appConfig?.features?.surveysEnabled ?? true);
  const [tasksEnabled, setTasksEnabled] = useState(appConfig?.features?.tasksEnabled ?? true);
  const [appsEnabled, setAppsEnabled] = useState(appConfig?.features?.appsEnabled ?? true);
  const [withdrawalsEnabled, setWithdrawalsEnabled] = useState(appConfig?.features?.withdrawalsEnabled ?? true);
  const [googleSyncEnabled, setGoogleSyncEnabled] = useState(appConfig?.features?.googleSyncEnabled ?? true);

  useEffect(() => {
    if (!appConfig) return;
    setAppName(appConfig.appName || 'CashOrbit');
    setLogoUrl(appConfig.logoUrl || '');
    setSupportEmail(appConfig.supportEmail || 'support@cashorbit.app');
    setPrivacyUrl(appConfig.privacyPolicyUrl || '');
    setTermsUrl(appConfig.termsUrl || '');
    setMinVer(appConfig.minAppVersion || '1.0.0');
    setMaintenanceMode(appConfig.maintenanceMode ?? false);
    setMaintenanceMsg(appConfig.maintenanceMessage || '');
    setAnnouncement(appConfig.publicAnnouncement || '');
    setSurveysEnabled(appConfig.features?.surveysEnabled ?? true);
    setTasksEnabled(appConfig.features?.tasksEnabled ?? true);
    setAppsEnabled(appConfig.features?.appsEnabled ?? true);
    setWithdrawalsEnabled(appConfig.features?.withdrawalsEnabled ?? true);
    setGoogleSyncEnabled(appConfig.features?.googleSyncEnabled ?? true);
  }, [appConfig]);

  const handleSendNotification = async () => {
    const id = generateSafeId('ntf');
    try {
      await setDoc(doc(db, 'notifications', id), {
        id,
        targetUid: clampString(nTarget || 'all', 128),
        category: nCategory,
        title: clampString(nTitle, 160),
        message: clampString(nMsg, 1500),
        readBy: [],
        isRead: false,
        scheduledFor: clampString(nSchedule, 40),
        createdAt: serverTimestamp(),
      });
      await recordAdminLog({
        adminUid,
        adminEmail,
        action: 'notification_send',
        targetCollection: 'notifications',
        targetId: id,
        updatedValue: `${nTitle} -> ${nTarget}`,
        result: 'success',
      });
      setSuccess(`Notification "${nTitle}" dispatched.`);
      setNTitle('');
      setNMsg('');
      setConfirmSend(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
    }
  };

  const handleSaveAppConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(null);
    try {
      const payload: AppConfig = {
        appName: clampString(appName, 80),
        logoUrl: clampString(logoUrl, 1000),
        supportEmail: clampString(supportEmail, 200),
        privacyPolicyUrl: clampString(privacyUrl, 500),
        termsUrl: clampString(termsUrl, 500),
        maintenanceMode,
        maintenanceMessage: clampString(maintenanceMsg, 500),
        minAppVersion: clampString(minVer, 30),
        publicAnnouncement: clampString(announcement, 500),
        features: {
          surveysEnabled,
          tasksEnabled,
          appsEnabled,
          withdrawalsEnabled,
          googleSyncEnabled,
        },
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'appConfig', 'global'), payload);
      await recordAdminLog({
        adminUid,
        adminEmail,
        action: 'app_config_update',
        targetCollection: 'appConfig',
        targetId: 'global',
        updatedValue: `${payload.appName} (maintenance: ${payload.maintenanceMode})`,
        result: 'success',
      });
      setSuccess('Global App Configuration saved and pushed to User App in real time.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appConfig/global');
    }
  };

  if (section === 'notifications') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Notification Management</h2>
          <p className="text-xs text-slate-400">Broadcast announcements, maintenance alerts, or user-specific updates</p>
        </div>

        {success && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{success}</span>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setConfirmSend(true);
          }}
          className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={nTitle}
              onChange={(e) => setNTitle(e.target.value)}
              placeholder="Notification title"
              className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />
            <select
              value={nCategory}
              onChange={(e) => setNCategory(e.target.value as NotificationCategory)}
              className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            >
              <option value="announcement">Announcement</option>
              <option value="task">New Task</option>
              <option value="survey">New Survey</option>
              <option value="withdrawal">Withdrawal Update</option>
              <option value="maintenance">Maintenance</option>
            </select>
            <input
              required
              value={nTarget}
              onChange={(e) => setNTarget(e.target.value)}
              placeholder="Target ('all' or User UID)"
              className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
            />
          </div>
          <textarea
            required
            rows={3}
            value={nMsg}
            onChange={(e) => setNMsg(e.target.value)}
            placeholder="Notification message"
            className="w-full rounded-xl bg-[#060A17] border border-slate-800 p-3 text-xs text-white"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="datetime-local"
              value={nSchedule}
              onChange={(e) => setNSchedule(e.target.value)}
              className="min-h-[40px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-2"
            >
              <Send className="w-4 h-4" /> Send Notification
            </button>
          </div>
        </form>

        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
              <Bell className="w-6 h-6 text-slate-600" />
              No notifications dispatched yet.
            </div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div>
                  <p className="font-semibold text-white">{n.title}</p>
                  <p className="text-slate-400">{n.message}</p>
                </div>
                <div className="text-right text-slate-400 font-mono-num shrink-0">
                  <p>Target: {n.targetUid}</p>
                  <p>{formatTimestamp(n.createdAt)}</p>
                </div>
              </div>
            ))
          )}
        </div>

        {confirmSend && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-white">Confirm Notification Dispatch?</h3>
              <p className="text-xs text-slate-300">
                Send <span className="text-white font-semibold">&ldquo;{nTitle}&rdquo;</span> to target{' '}
                <span className="font-mono-num text-violet-300">{nTarget}</span>.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setConfirmSend(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-slate-700 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSendNotification}
                  className="min-h-[40px] px-4 rounded-xl bg-violet-600 text-xs font-semibold text-white"
                >
                  Confirm &amp; Send
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (section === 'settings') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Global App Configuration</h2>
          <p className="text-xs text-slate-400">Remote control over CashOrbit User App identity, maintenance mode, and feature flags</p>
        </div>

        {success && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300">
            {success}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSaveAppConfig}
            className="lg:col-span-2 rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="App Name"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                required
                type="email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                placeholder="Support Email"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="Custom Logo URL (optional)"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                required
                value={minVer}
                onChange={(e) => setMinVer(e.target.value)}
                placeholder="Minimum App Version (e.g. 1.0.0)"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
              <input
                value={privacyUrl}
                onChange={(e) => setPrivacyUrl(e.target.value)}
                placeholder="Privacy Policy URL"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                value={termsUrl}
                onChange={(e) => setTermsUrl(e.target.value)}
                placeholder="Terms & Conditions URL"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
            </div>

            <input
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="Public Announcement Banner (shown in User App)"
              className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />
            <input
              value={maintenanceMsg}
              onChange={(e) => setMaintenanceMsg(e.target.value)}
              placeholder="Maintenance Message"
              className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />

            <div className="flex flex-wrap gap-4 text-xs text-slate-300 pt-1">
              <label className="flex items-center gap-2 text-amber-300">
                <input type="checkbox" checked={maintenanceMode} onChange={(e) => setMaintenanceMode(e.target.checked)} />
                Maintenance Mode
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={tasksEnabled} onChange={(e) => setTasksEnabled(e.target.checked)} />
                Tasks Enabled
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={surveysEnabled} onChange={(e) => setSurveysEnabled(e.target.checked)} />
                Surveys Enabled
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={appsEnabled} onChange={(e) => setAppsEnabled(e.target.checked)} />
                APK Center Enabled
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={withdrawalsEnabled} onChange={(e) => setWithdrawalsEnabled(e.target.checked)} />
                Withdrawals Enabled
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={googleSyncEnabled} onChange={(e) => setGoogleSyncEnabled(e.target.checked)} />
                Google Sheets Export Enabled
              </label>
            </div>

            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-2"
            >
              <Settings className="w-4 h-4" /> Save App Configuration
            </button>
          </form>

          {/* Live User App Settings Preview */}
          <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-white">Live User App Preview</h3>
            <div className="rounded-xl bg-[#060A17] border border-slate-800 p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2.5">
                <img
                  src={logoUrl || '/src/assets/images/cashorbit_app_icon_1796723887174.jpg'}
                  alt={appName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg object-cover"
                />
                <span className="font-display font-bold text-white text-sm">{appName}</span>
              </div>
              {maintenanceMode && (
                <div className="rounded-lg bg-amber-500/15 text-amber-300 p-2.5">
                  Maintenance Active: {maintenanceMsg || 'Scheduled maintenance.'}
                </div>
              )}
              {announcement && (
                <div className="rounded-lg bg-blue-500/15 text-blue-200 p-2.5">{announcement}</div>
              )}
              <p className="text-slate-400">Min Version: {minVer}</p>
              <p className="text-slate-400">Support: {supportEmail}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Immutable Admin Activity Logs
  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-white">Admin Activity Logs</h2>
        <p className="text-xs text-slate-400">Append-only audit trail protected from editing or deletion</p>
      </div>

      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Admin</th>
              <th className="py-3 px-4">Target</th>
              <th className="py-3 px-4">Change / Reason</th>
              <th className="py-3 px-4 text-right">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {adminLogs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-500">
                  <Activity className="w-6 h-6 mx-auto mb-2 text-slate-600" />
                  No audit logs recorded yet.
                </td>
              </tr>
            ) : (
              adminLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-3 px-4 font-semibold text-white">{l.action}</td>
                  <td className="py-3 px-4 text-slate-300">{l.adminEmail}</td>
                  <td className="py-3 px-4 font-mono-num text-slate-400">
                    {l.targetCollection}/{l.targetId}
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {l.previousValue ? `${l.previousValue} → ` : ''}
                    {l.updatedValue || l.reason || l.result}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-slate-400">
                    {formatTimestamp(l.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
