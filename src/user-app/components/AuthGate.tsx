import React, { useState } from 'react';
import { signOut, User } from 'firebase/auth';
import { AlertCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { auth } from '../../shared/firebase';
import { signInWithGoogleWorkspace } from '../../shared/workspace';

interface Props {
  appName: string;
  currentUser: User | null;
  accountStatus?: 'active' | 'suspended' | 'deletion_requested';
  onWorkspaceTokenReady: () => void;
}

export const AuthGate: React.FC<Props> = ({
  appName,
  currentUser,
  accountStatus,
  onWorkspaceTokenReady,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogleWorkspace();
      onWorkspaceTokenReady();
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (raw.includes('auth/popup-closed-by-user')) {
        setError('Sign-in popup was closed before completing. Tap Sign in with Google to try again.');
      } else if (raw.includes('auth/popup-blocked')) {
        setError('Sign-in popup was blocked by your browser. Please allow popups and try again.');
      } else {
        setError(raw);
      }
    } finally {
      setLoading(false);
    }
  };

  // Suspended or deletion requested screen
  if (currentUser && (accountStatus === 'suspended' || accountStatus === 'deletion_requested')) {
    return (
      <div className="min-h-screen bg-[#060A17] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#0E1629] border border-red-500/30 p-6 space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-white">
            {accountStatus === 'suspended' ? 'Account Suspended' : 'Account Deletion Requested'}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            {accountStatus === 'suspended'
              ? 'Your account access has been paused by the moderation team due to policy or verification review. Earning and withdrawal features are disabled.'
              : 'Your account is scheduled for deletion. Earning and withdrawal features are locked.'}
          </p>
          <p className="text-xs font-mono-num text-slate-400">UID: {currentUser.uid}</p>
          <button
            onClick={() => signOut(auth)}
            className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // Fallback if an unverified session exists
  if (currentUser && !currentUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[#060A17] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-white">Google Verification Required</h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Please sign in with a verified Google account to access tasks, surveys, and withdrawals.
          </p>
          <button
            onClick={() => signOut(auth)}
            className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
          >
            Switch Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#060A17] text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-3xl bg-[#0E1629] border border-slate-800 p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3.5">
          <img
            src="/src/assets/images/cashorbit_app_icon_1796723887174.jpg"
            alt={appName}
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-2xl object-cover border border-slate-700"
          />
          <div>
            <h1 className="font-display text-xl font-bold text-white">{appName}</h1>
            <p className="text-xs text-slate-400">Secure Earning &amp; Reward Account</p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#060A17] border border-slate-800 p-4 flex items-start gap-3 text-xs text-slate-300 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <span>
            Sign in instantly with your verified Google account to unlock tasks, surveys, coin wallet tracking, and Google Sheets earnings exports.
          </span>
        </div>

        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 flex items-start gap-2.5 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleGoogleLogin}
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
                {loading ? 'Signing in with Google...' : 'Sign in with Google'}
              </span>
            </div>
          </button>
          <p className="text-[11px] text-slate-400 text-center">
            Protected by Firebase Authentication &amp; Google Account verification
          </p>
        </div>
      </div>
    </div>
  );
};
