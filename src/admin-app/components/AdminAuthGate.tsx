import React, { useState } from 'react';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { auth, db } from '../../shared/firebase';

interface Props {
  currentUser: User | null;
  isAuthorizedAdmin: boolean;
  checkingAdmin: boolean;
  onClaimedAdmin: () => void;
}

export const AdminAuthGate: React.FC<Props> = ({
  currentUser,
  isAuthorizedAdmin,
  checkingAdmin,
  onClaimedAdmin,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleAdminSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'Admin Google Sign-In failed.';
      if (raw.includes('auth/popup-closed-by-user')) {
        setError('Sign-in popup was closed before completing. Tap Sign in with Admin Google Account to retry.');
      } else if (raw.includes('auth/popup-blocked')) {
        setError('Popup was blocked by your browser. Please allow popups and try again.');
      } else {
        setError(raw);
      }
    } finally {
      setLoading(false);
    }
  };

  // Attempt server-verified admin record initialization (Firestore Rules strictly enforce isBootstrappedAdmin())
  const handleActivateAdminSession = async () => {
    if (!currentUser) return;
    setLoading(true);
    setError(null);
    try {
      await setDoc(doc(db, 'admins', currentUser.uid), {
        uid: currentUser.uid,
        email: currentUser.email || '',
        displayName: currentUser.displayName || 'APK NOVA Admin',
        role: 'super_admin',
        active: true,
        createdAt: serverTimestamp(),
      });
      onClaimedAdmin();
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message.includes('Missing or insufficient permissions')
          ? 'Unauthorized Access: Your Google account does not have APK NOVA Admin permissions.'
          : err instanceof Error
          ? err.message
          : 'Authorization check failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  if (currentUser && checkingAdmin) {
    return (
      <div className="min-h-screen bg-[#060A17] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <img
            src="/src/assets/images/apknova_admin_emblem_1796723886809.jpg"
            alt="APK NOVA"
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-2xl mx-auto border border-slate-800"
          />
          <p className="text-xs text-slate-400">Verifying APK NOVA Admin permissions...</p>
        </div>
      </div>
    );
  }

  if (currentUser && !isAuthorizedAdmin) {
    return (
      <div className="min-h-screen bg-[#060A17] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-[#0E1629] border border-slate-800 p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-violet-600/15 text-violet-400 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">Admin Role Verification</h2>
              <p className="text-xs text-slate-400">{currentUser.email}</p>
            </div>
          </div>

          <p className="text-sm text-slate-300 leading-relaxed">
            Ordinary User App accounts cannot access APK NOVA. If you are an authorized administrator, verify your admin role with Firebase security rules below.
          </p>

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              onClick={handleActivateAdminSession}
              disabled={loading || !currentUser.emailVerified}
              className="w-full min-h-[46px] rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              {loading ? 'Verifying with Firestore...' : 'Verify Admin Role'}
            </button>
            <button
              onClick={() => signOut(auth)}
              className="w-full min-h-[44px] rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-slate-300"
            >
              Sign Out &amp; Switch Google Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060A17] text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-3xl bg-[#0E1629] border border-slate-800 p-7 space-y-6">
        <div className="flex items-center gap-3.5">
          <img
            src="/src/assets/images/apknova_admin_emblem_1796723886809.jpg"
            alt="APK NOVA Admin Control Center"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-2xl object-cover border border-violet-500/30"
          />
          <div>
            <h1 className="font-display text-lg font-bold tracking-tight text-white">APK NOVA</h1>
            <p className="text-xs text-violet-300 font-medium">Ultimate Admin Control Center</p>
          </div>
        </div>

        <div className="rounded-xl bg-[#060A17] border border-slate-800 p-4 flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
          <Lock className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
          <span>
            Restricted to authorized administrators. Sign in with your authorized Google account to verify your admin role via Firebase security rules.
          </span>
        </div>

        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleGoogleAdminSignIn}
            disabled={loading}
            className="gsi-material-button"
          >
            <div className="gsi-material-button-state" />
            <div className="gsi-material-button-content-wrapper">
              <div className="gsi-material-button-icon">
                <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
              </div>
              <span className="gsi-material-button-contents">
                {loading ? 'Signing in...' : 'Sign in with Admin Google Account'}
              </span>
            </div>
          </button>
          <p className="text-[11px] text-slate-400 text-center">
            Verified via Firebase Authentication &amp; Firestore admin role enforcement
          </p>
        </div>
      </div>
    </div>
  );
};
