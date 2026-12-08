import React, { useState } from 'react';
import { signOut } from 'firebase/auth';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  LogOut,
  Shield,
  Trash2,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type { AppConfig, NotificationItem, UserProfile } from '../../shared/types';
import { clampString, FIELD_LIMITS, formatTimestamp, generateSafeId } from '../../shared/validation';
import { clearWorkspaceAccessToken } from '../../shared/workspace';

interface NotificationsProps {
  uid: string;
  notifications: NotificationItem[];
}

export const NotificationsPanel: React.FC<NotificationsProps> = ({ uid, notifications }) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleMarkRead = async (n: NotificationItem) => {
    setBusyId(n.id);
    try {
      const nextReadBy = Array.from(new Set([...(n.readBy || []), uid]));
      await updateDoc(doc(db, 'notifications', n.id), {
        isRead: n.targetUid === uid ? true : n.isRead,
        readBy: nextReadBy,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${n.id}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-white">Notification Center</h2>
        <p className="text-xs text-slate-400">Real-time task, survey, reward, withdrawal, and system updates</p>
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-10 text-center space-y-2">
          <Bell className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-300">No notifications yet</p>
          <p className="text-xs text-slate-500">Announcements and payout status alerts appear here.</p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
          {notifications.map((n) => {
            const read = n.isRead || (n.readBy || []).includes(uid);
            return (
              <div key={n.id} className="p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="capitalize text-blue-400 font-medium">{n.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTimestamp(n.createdAt)}</span>
                    {!read && <span className="text-amber-400 font-semibold">· Unread</span>}
                  </div>
                  <h3 className="text-sm font-semibold text-white">{n.title}</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{n.message}</p>
                </div>
                {!read && (
                  <button
                    onClick={() => handleMarkRead(n)}
                    disabled={busyId === n.id}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Read
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ProfileProps {
  profile: UserProfile;
  appConfig: AppConfig | null;
}

export const ProfileAndSettings: React.FC<ProfileProps> = ({ profile, appConfig }) => {
  const [language, setLanguage] = useState<'en' | 'bn'>(profile.language || 'en');
  const [notifEnabled, setNotifEnabled] = useState<boolean>(profile.notificationsEnabled ?? true);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sendingTicket, setSendingTicket] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSavePrefs = async (nextLang: 'en' | 'bn', nextNotif: boolean) => {
    setSavingPrefs(true);
    setFeedback(null);
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        language: nextLang,
        notificationsEnabled: nextNotif,
        updatedAt: serverTimestamp(),
      });
      setLanguage(nextLang);
      setNotifEnabled(nextNotif);
      setFeedback('Settings updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingTicket(true);
    setFeedback(null);
    try {
      const id = generateSafeId('tkt');
      await setDoc(doc(db, 'supportTickets', id), {
        id,
        uid: profile.uid,
        userEmail: profile.email,
        subject: clampString(subject, FIELD_LIMITS.subjectMax),
        message: clampString(message, FIELD_LIMITS.messageMax),
        type: 'support',
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSubject('');
      setMessage('');
      setFeedback('Support ticket submitted. Our team will review your request.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'supportTickets');
    } finally {
      setSendingTicket(false);
    }
  };

  const handleRequestDeletion = async () => {
    try {
      const id = generateSafeId('del');
      await setDoc(doc(db, 'supportTickets', id), {
        id,
        uid: profile.uid,
        userEmail: profile.email,
        subject: 'Account Deletion Request',
        message: `User ${profile.uid} requested permanent account deletion.`,
        type: 'account_deletion',
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', profile.uid), {
        status: 'deletion_requested',
        updatedAt: serverTimestamp(),
      });
      setConfirmDelete(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
    }
  };

  const handleLogout = async () => {
    clearWorkspaceAccessToken();
    await signOut(auth);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src={profile.photoURL || '/src/assets/images/default_user_avatar_1796723888061.jpg'}
            alt={profile.displayName}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-slate-700"
          />
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-white">{profile.displayName}</h2>
            <p className="text-xs text-slate-400">{profile.email}</p>
            <p className="text-[11px] font-mono-num text-slate-400">
              UID: {profile.uid} · Status: <span className="text-emerald-400">{profile.status}</span>
            </p>
            <p className="text-[11px] text-slate-500">Joined {formatTimestamp(profile.createdAt)}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="min-h-[44px] px-4 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-2 self-start sm:self-auto"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex items-center gap-2 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Preferences & Legal */}
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-5">
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-blue-400" />
            Preferences &amp; Policies
          </h3>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-white">App Language</p>
              <p className="text-xs text-slate-400">Default interface language preference</p>
            </div>
            <select
              value={language}
              disabled={savingPrefs}
              onChange={(e) => handleSavePrefs(e.target.value as 'en' | 'bn', notifEnabled)}
              className="min-h-[40px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            >
              <option value="en">English</option>
              <option value="bn">Bangla (Preference)</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-white">Push &amp; Reward Alerts</p>
              <p className="text-xs text-slate-400">Receive task, survey, and payout updates</p>
            </div>
            <button
              onClick={() => handleSavePrefs(language, !notifEnabled)}
              disabled={savingPrefs}
              className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                notifEnabled ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {notifEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-2.5 text-xs">
            <a
              href={appConfig?.privacyPolicyUrl || '#privacy'}
              target={appConfig?.privacyPolicyUrl ? '_blank' : undefined}
              rel="noopener noreferrer"
              className="flex items-center justify-between py-1.5 text-slate-300 hover:text-white"
            >
              <span>Privacy Policy</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={appConfig?.termsUrl || '#terms'}
              target={appConfig?.termsUrl ? '_blank' : undefined}
              rel="noopener noreferrer"
              className="flex items-center justify-between py-1.5 text-slate-300 hover:text-white"
            >
              <span>Terms &amp; Conditions</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {appConfig?.supportEmail && (
              <p className="text-slate-400 pt-1">
                Support Email: <span className="text-slate-200">{appConfig.supportEmail}</span>
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-800">
            <button
              onClick={() => setConfirmDelete(true)}
              className="min-h-[44px] w-full rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-300 flex items-center justify-center gap-2 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              Request Account Deletion
            </button>
          </div>
        </div>

        {/* Contact Support */}
        <form onSubmit={handleSubmitTicket} className="rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-blue-400" />
            Contact Support
          </h3>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Subject</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={FIELD_LIMITS.subjectMax}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Withdrawal inquiry or task verification"
              className="w-full min-h-[44px] rounded-xl bg-[#060A17] border border-slate-800 focus:border-blue-500 focus:outline-none px-3.5 text-sm text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Message</label>
            <textarea
              rows={4}
              required
              minLength={5}
              maxLength={FIELD_LIMITS.messageMax}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe your issue clearly..."
              className="w-full rounded-xl bg-[#060A17] border border-slate-800 focus:border-blue-500 focus:outline-none p-3.5 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            disabled={sendingTicket}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
          >
            {sendingTicket ? 'Sending Ticket...' : 'Submit Support Ticket'}
          </button>
        </form>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white">Request Account Deletion?</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Submitting this request will mark your account as <span className="text-red-400 font-semibold">deletion_requested</span> and immediately lock earning features.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setConfirmDelete(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={handleRequestDeletion}
                className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
              >
                Confirm Deletion Request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
