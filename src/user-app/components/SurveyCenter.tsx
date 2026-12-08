import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Clock, ExternalLink, FileCheck2, ShieldAlert } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type { SurveyItem, SurveySession } from '../../shared/types';
import { formatTimestamp, generateSafeId, isValidHttpUrl } from '../../shared/validation';

interface Props {
  uid: string;
  surveys: SurveyItem[];
  sessions: SurveySession[];
  enabled?: boolean;
}

export const SurveyCenter: React.FC<Props> = ({ uid, surveys, sessions, enabled = true }) => {
  const [tab, setTab] = useState<'available' | 'history'>('available');
  const [startingId, setStartingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  if (!enabled) {
    return (
      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-8 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h2 className="font-display text-lg font-semibold text-white">Surveys Temporarily Unavailable</h2>
        <p className="text-sm text-slate-400">Survey Center has been paused by administrator configuration.</p>
      </div>
    );
  }

  const handleStartSurvey = async (survey: SurveyItem) => {
    setError(null);
    setBanner(null);

    if (survey.status !== 'active') {
      setError('This survey is no longer active.');
      return;
    }
    if (survey.expiresAt && new Date(survey.expiresAt).getTime() < Date.now()) {
      setError('This survey has expired.');
      return;
    }
    if (survey.completedCount >= survey.maxCompletions) {
      setError('This survey has reached its maximum completion limit.');
      return;
    }
    const alreadyVerified = sessions.some(
      (s) => s.surveyId === survey.id && (s.status === 'verified' || s.status === 'pending_verification')
    );
    if (alreadyVerified) {
      setError('You already have a verified or pending completion for this survey.');
      return;
    }
    if (!isValidHttpUrl(survey.surveyUrl)) {
      setError('Survey provider URL is invalid or unavailable.');
      return;
    }

    setStartingId(survey.id);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Please sign in again to start this survey.');

      const res = await fetch('/api/sessions/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ kind: 'survey', targetId: survey.id }),
      });
      const data = (await res.json()) as { transactionId?: string; error?: string };
      if (!res.ok || !data.transactionId) {
        throw new Error(data.error || 'Could not initialize secure survey session.');
      }

      const sessionId = generateSafeId('srv');
      await setDoc(doc(db, 'surveySessions', sessionId), {
        id: sessionId,
        surveyId: survey.id,
        surveyTitle: survey.title,
        uid,
        transactionId: data.transactionId,
        rewardCoins: survey.rewardCoins,
        status: 'initiated',
        providerMessage: 'Session started. Awaiting verified provider callback.',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const target = new URL(survey.surveyUrl);
      target.searchParams.set('tx_id', data.transactionId);
      target.searchParams.set('uid', uid);
      window.open(target.toString(), '_blank', 'noopener,noreferrer');

      setBanner(
        `Survey session ${data.transactionId} started. Coins will be credited only after verified completion from ${survey.provider}.`
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'surveySessions');
      }
      setError(err instanceof Error ? err.message : 'Unable to launch survey.');
    } finally {
      setStartingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Survey Center</h2>
          <p className="text-xs text-slate-400">
            Every survey creates a unique tracked transaction ID verified by the backend
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#0E1629] border border-slate-800 self-start">
          <button
            onClick={() => setTab('available')}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'available' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Available ({surveys.length})
          </button>
          <button
            onClick={() => setTab('history')}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'history' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            History ({sessions.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 flex items-start gap-2.5 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {banner && (
        <div className="rounded-xl bg-blue-500/10 border border-blue-500/30 p-3.5 flex items-start gap-2.5 text-xs text-blue-200">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
          <span>{banner}</span>
        </div>
      )}

      {tab === 'available' ? (
        surveys.length === 0 ? (
          <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-10 text-center space-y-2">
            <FileCheck2 className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-300">No surveys available right now</p>
            <p className="text-xs text-slate-500">New partner surveys published by Admin appear here automatically.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {surveys.map((survey) => {
              const isExpired = survey.expiresAt ? new Date(survey.expiresAt).getTime() < Date.now() : false;
              const isFull = survey.completedCount >= survey.maxCompletions;
              const disabled = isExpired || isFull || startingId === survey.id;

              return (
                <div
                  key={survey.id}
                  className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        {survey.provider} · {survey.estimatedMinutes} min · {survey.verificationMode.replace('_', ' ')}
                      </span>
                      <span className="font-mono-num text-blue-400 font-semibold">
                        +{survey.rewardCoins.toLocaleString()} coins
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-white">{survey.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{survey.description}</p>
                    {survey.eligibility && (
                      <p className="text-[11px] text-slate-400 pt-1">
                        Eligibility: <span className="text-slate-300">{survey.eligibility}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
                    <span className="text-xs text-slate-400 font-mono-num">
                      {survey.completedCount}/{survey.maxCompletions} completed
                    </span>
                    <button
                      onClick={() => handleStartSurvey(survey)}
                      disabled={disabled}
                      className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white flex items-center gap-2 transition-colors whitespace-nowrap"
                    >
                      {isExpired
                        ? 'Expired'
                        : isFull
                        ? 'Limit Reached'
                        : startingId === survey.id
                        ? 'Creating Session...'
                        : 'Start Survey'}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : sessions.length === 0 ? (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-10 text-center space-y-2">
          <Clock className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-300">No survey sessions yet</p>
          <p className="text-xs text-slate-500">Your started and verified survey sessions will be tracked here.</p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
          {sessions.map((s) => (
            <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">{s.surveyTitle}</p>
                <p className="text-xs text-slate-400 font-mono-num">
                  TX: {s.transactionId} · {formatTimestamp(s.createdAt)}
                </p>
                {s.providerMessage && <p className="text-xs text-slate-400">{s.providerMessage}</p>}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono-num text-xs text-slate-300">{s.rewardCoins} coins</span>
                <span
                  className={`text-xs font-semibold capitalize ${
                    s.status === 'verified'
                      ? 'text-emerald-400'
                      : s.status === 'rejected' || s.status === 'expired'
                      ? 'text-red-400'
                      : 'text-amber-400'
                  }`}
                >
                  {s.status.replace('_', ' ')}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
