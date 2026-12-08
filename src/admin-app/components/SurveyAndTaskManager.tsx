import React, { useState } from 'react';
import { deleteDoc, doc, increment, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { AlertCircle, Check, CheckCircle2, ClipboardList, Edit3, ExternalLink, FileCheck2, Pause, Play, Plus, Trash2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type {
  SurveyItem,
  SurveySession,
  SurveyStatus,
  TaskCategory,
  TaskItem,
  TaskStatus,
  TaskSubmission,
  TaskVerificationMethod,
  UserProfile,
} from '../../shared/types';
import { clampString, FIELD_LIMITS, formatTimestamp, generateSafeId } from '../../shared/validation';
import { recordAdminLog } from '../utils/audit';

interface Props {
  mode: 'surveys' | 'tasks';
  adminUid: string;
  adminEmail: string;
  surveys: SurveyItem[];
  surveySessions: SurveySession[];
  tasks: TaskItem[];
  submissions: TaskSubmission[];
}

export const SurveyAndTaskManager: React.FC<Props> = ({
  mode,
  adminUid,
  adminEmail,
  surveys,
  surveySessions,
  tasks,
  submissions,
}) => {
  const [subTab, setSubTab] = useState<'list' | 'queue'>('list');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Task Editor State
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [tTitle, setTTitle] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tInstructions, setTInstructions] = useState('');
  const [tCategory, setTCategory] = useState<TaskCategory>('website');
  const [tReward, setTReward] = useState('100');
  const [tMethod, setTMethod] = useState<TaskVerificationMethod>('screenshot_proof');
  const [tRequiredProof, setTRequiredProof] = useState('Screenshot showing completed action');
  const [tUrl, setTUrl] = useState('');
  const [tMax, setTMax] = useState('500');
  const [tDeadline, setTDeadline] = useState('');
  const [tStatus, setTStatus] = useState<TaskStatus>('active');

  // Survey Editor State
  const [showSurveyModal, setShowSurveyModal] = useState(false);
  const [editingSurveyId, setEditingSurveyId] = useState<string | null>(null);
  const [sTitle, setSTitle] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sProvider, setSProvider] = useState('');
  const [sUrl, setSUrl] = useState('');
  const [sMinutes, setSMinutes] = useState('5');
  const [sReward, setSReward] = useState('250');
  const [sEligibility, setSEligibility] = useState('Verified users 18+');
  const [sMode, setSMode] = useState<'server_callback' | 'provider_api'>('server_callback');
  const [sMax, setSMax] = useState('300');
  const [sExpires, setSExpires] = useState('');
  const [sStatus, setSStatus] = useState<SurveyStatus>('active');

  // Rejection Reason Modal
  const [rejectingSub, setRejectingSub] = useState<TaskSubmission | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const openNewTask = () => {
    setEditingTaskId(null);
    setTTitle('');
    setTDesc('');
    setTInstructions('');
    setTCategory('website');
    setTReward('100');
    setTMethod('screenshot_proof');
    setTRequiredProof('Screenshot showing completed action');
    setTUrl('');
    setTMax('500');
    setTDeadline('');
    setTStatus('active');
    setShowTaskModal(true);
  };

  const openEditTask = (t: TaskItem) => {
    setEditingTaskId(t.id);
    setTTitle(t.title);
    setTDesc(t.description);
    setTInstructions(t.instructions);
    setTCategory(t.category);
    setTReward(String(t.rewardCoins));
    setTMethod(t.verificationMethod);
    setTRequiredProof(t.requiredProof || '');
    setTUrl(t.targetUrl || '');
    setTMax(String(t.maxCompletions));
    setTDeadline(t.deadline || '');
    setTStatus(t.status);
    setShowTaskModal(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const id = editingTaskId || generateSafeId('tsk');
    try {
      const existing = tasks.find((x) => x.id === id);
      const payload = {
        id,
        title: clampString(tTitle, FIELD_LIMITS.titleMax),
        description: clampString(tDesc, FIELD_LIMITS.descriptionMax),
        instructions: clampString(tInstructions, FIELD_LIMITS.instructionsMax),
        category: tCategory,
        rewardCoins: Math.max(0, Math.floor(Number(tReward) || 0)),
        verificationMethod: tMethod,
        requiredProof: clampString(tRequiredProof, 500),
        targetUrl: clampString(tUrl, FIELD_LIMITS.urlMax),
        maxCompletions: Math.max(1, Math.floor(Number(tMax) || 1)),
        completedCount: existing?.completedCount ?? 0,
        startDate: existing?.startDate || new Date().toISOString().slice(0, 10),
        deadline: clampString(tDeadline, 40),
        status: tStatus,
        createdAt: existing?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'tasks', id), payload, { merge: Boolean(editingTaskId) });
      await recordAdminLog({
        adminUid,
        adminEmail,
        action: editingTaskId ? 'task_update' : 'task_publish',
        targetCollection: 'tasks',
        targetId: id,
        updatedValue: `${payload.title} (${payload.status})`,
        result: 'success',
      });
      setSuccess(`Task "${payload.title}" saved.`);
      setShowTaskModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `tasks/${id}`);
    }
  };

  const handleReviewSubmission = async (sub: TaskSubmission, decision: 'approved' | 'rejected', reason = '') => {
    setError(null);
    setSuccess(null);
    setBusyId(sub.id);
    try {
      await runTransaction(db, async (tx) => {
        const subRef = doc(db, 'taskSubmissions', sub.id);
        const subSnap = await tx.get(subRef);
        if (!subSnap.exists()) throw new Error('Submission not found.');
        if (subSnap.data().status !== 'pending') throw new Error('Submission already reviewed.');

        if (decision === 'approved') {
          const userRef = doc(db, 'users', sub.uid);
          const userSnap = await tx.get(userRef);
          if (!userSnap.exists()) throw new Error('User not found.');
          const u = userSnap.data() as UserProfile;

          const txId = `tx_task_${sub.id}`;
          tx.set(doc(db, 'transactions', txId), {
            id: txId,
            uid: sub.uid,
            type: 'task_reward',
            coinAmount: sub.rewardCoins,
            status: 'verified',
            relatedId: sub.taskId,
            note: clampString(`Verified task: ${sub.taskTitle}`, 400),
            createdAt: serverTimestamp(),
          });

          tx.update(userRef, {
            availableCoins: u.availableCoins + sub.rewardCoins,
            lifetimeCoins: u.lifetimeCoins + sub.rewardCoins,
            todayCoins: u.todayCoins + sub.rewardCoins,
            todayTasksCount: u.todayTasksCount + 1,
            updatedAt: serverTimestamp(),
          });

          tx.update(doc(db, 'tasks', sub.taskId), {
            completedCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(subRef, {
          status: decision,
          rejectionReason: decision === 'rejected' ? clampString(reason || 'Proof insufficient', 500) : '',
          reviewedBy: adminUid,
          updatedAt: serverTimestamp(),
        });
      });

      await recordAdminLog({
        adminUid,
        adminEmail,
        action: decision === 'approved' ? 'task_proof_approve' : 'task_proof_reject',
        targetCollection: 'taskSubmissions',
        targetId: sub.id,
        updatedValue: decision,
        reason: decision === 'rejected' ? reason : `Credited ${sub.rewardCoins} coins`,
        result: 'success',
      });

      setSuccess(`Submission ${decision} for ${sub.taskTitle}.`);
      setRejectingSub(null);
      setRejectReason('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to review submission.');
    } finally {
      setBusyId(null);
    }
  };

  const openNewSurvey = () => {
    setEditingSurveyId(null);
    setSTitle('');
    setSDesc('');
    setSProvider('');
    setSUrl('');
    setSMinutes('5');
    setSReward('250');
    setSEligibility('Verified users');
    setSMode('server_callback');
    setSMax('300');
    setSExpires('');
    setSStatus('active');
    setShowSurveyModal(true);
  };

  const openEditSurvey = (s: SurveyItem) => {
    setEditingSurveyId(s.id);
    setSTitle(s.title);
    setSDesc(s.description);
    setSProvider(s.provider);
    setSUrl(s.surveyUrl);
    setSMinutes(String(s.estimatedMinutes));
    setSReward(String(s.rewardCoins));
    setSEligibility(s.eligibility || '');
    setSMode(s.verificationMode);
    setSMax(String(s.maxCompletions));
    setSExpires(s.expiresAt || '');
    setSStatus(s.status);
    setShowSurveyModal(true);
  };

  const handleSaveSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const id = editingSurveyId || generateSafeId('srv');
    try {
      const existing = surveys.find((x) => x.id === id);
      const payload = {
        id,
        title: clampString(sTitle, FIELD_LIMITS.titleMax),
        description: clampString(sDesc, FIELD_LIMITS.descriptionMax),
        provider: clampString(sProvider, 100),
        surveyUrl: clampString(sUrl, FIELD_LIMITS.urlMax),
        estimatedMinutes: Math.max(1, Math.min(180, Math.floor(Number(sMinutes) || 5))),
        rewardCoins: Math.max(0, Math.floor(Number(sReward) || 0)),
        eligibility: clampString(sEligibility, 500),
        verificationMode: sMode,
        maxCompletions: Math.max(1, Math.floor(Number(sMax) || 1)),
        completedCount: existing?.completedCount ?? 0,
        pendingCount: existing?.pendingCount ?? 0,
        rejectedCount: existing?.rejectedCount ?? 0,
        expiresAt: clampString(sExpires, 40),
        status: sStatus,
        createdAt: existing?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'surveys', id), payload, { merge: Boolean(editingSurveyId) });
      await recordAdminLog({
        adminUid,
        adminEmail,
        action: editingSurveyId ? 'survey_update' : 'survey_publish',
        targetCollection: 'surveys',
        targetId: id,
        updatedValue: `${payload.title} (${payload.status})`,
        result: 'success',
      });
      setSuccess(`Survey "${payload.title}" saved.`);
      setShowSurveyModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `surveys/${id}`);
    }
  };

  const handleVerifySurveySession = async (session: SurveySession, decision: 'verified' | 'rejected') => {
    setBusyId(session.id);
    setError(null);
    setSuccess(null);
    try {
      await runTransaction(db, async (tx) => {
        const sRef = doc(db, 'surveySessions', session.id);
        const sSnap = await tx.get(sRef);
        if (!sSnap.exists()) throw new Error('Survey session missing.');
        if (sSnap.data().status === 'verified' || sSnap.data().status === 'rejected') {
          throw new Error('Survey session already finalized.');
        }

        if (decision === 'verified') {
          const userRef = doc(db, 'users', session.uid);
          const uSnap = await tx.get(userRef);
          if (!uSnap.exists()) throw new Error('User not found.');
          const u = uSnap.data() as UserProfile;

          const txId = `tx_srv_${session.id}`;
          tx.set(doc(db, 'transactions', txId), {
            id: txId,
            uid: session.uid,
            type: 'survey_reward',
            coinAmount: session.rewardCoins,
            status: 'verified',
            relatedId: session.surveyId,
            note: clampString(`Verified survey: ${session.surveyTitle}`, 400),
            createdAt: serverTimestamp(),
          });
          tx.update(userRef, {
            availableCoins: u.availableCoins + session.rewardCoins,
            lifetimeCoins: u.lifetimeCoins + session.rewardCoins,
            todayCoins: u.todayCoins + session.rewardCoins,
            updatedAt: serverTimestamp(),
          });
          tx.update(doc(db, 'surveys', session.surveyId), {
            completedCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(doc(db, 'surveys', session.surveyId), {
            rejectedCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(sRef, {
          status: decision,
          providerMessage: decision === 'verified' ? 'Verified completion approved' : 'Provider verification rejected',
          updatedAt: serverTimestamp(),
        });
      });

      await recordAdminLog({
        adminUid,
        adminEmail,
        action: `survey_session_${decision}`,
        targetCollection: 'surveySessions',
        targetId: session.id,
        updatedValue: decision,
        result: 'success',
      });
      setSuccess(`Survey session ${session.transactionId} marked ${decision}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update survey session.');
    } finally {
      setBusyId(null);
    }
  };

  const pendingSubmissions = submissions.filter((s) => s.status === 'pending');
  const openSurveySessions = surveySessions.filter((s) => s.status === 'initiated' || s.status === 'pending_verification');

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-white">
            {mode === 'tasks' ? 'Task Management & Proof Review' : 'Survey Management Center'}
          </h2>
          <p className="text-xs text-slate-400">
            {mode === 'tasks'
              ? 'Publish tasks and verify user-uploaded proof before crediting coins'
              : 'Configure authorized partner surveys and verify completion callbacks'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[#0E1629] border border-slate-800">
            <button
              onClick={() => setSubTab('list')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold ${
                subTab === 'list' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {mode === 'tasks' ? `Tasks (${tasks.length})` : `Surveys (${surveys.length})`}
            </button>
            <button
              onClick={() => setSubTab('queue')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold ${
                subTab === 'queue' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {mode === 'tasks'
                ? `Proof Queue (${pendingSubmissions.length})`
                : `Sessions (${openSurveySessions.length})`}
            </button>
          </div>
          <button
            onClick={mode === 'tasks' ? openNewTask : openNewSurvey}
            className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {mode === 'tasks' ? 'New Task' : 'New Survey'}
          </button>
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

      {mode === 'tasks' && subTab === 'list' && (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
          {tasks.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <ClipboardList className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm text-slate-400">No tasks created yet. Click &ldquo;New Task&rdquo; to publish one.</p>
            </div>
          ) : (
            tasks.map((t) => (
              <div key={t.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="capitalize text-blue-400">{t.category.replace('_', ' ')}</span>
                    <span>·</span>
                    <span className="font-mono-num">{t.rewardCoins} coins</span>
                    <span>·</span>
                    <span className="font-mono-num">
                      {t.completedCount}/{t.maxCompletions}
                    </span>
                    <span>·</span>
                    <span className={t.status === 'active' ? 'text-emerald-400' : 'text-amber-400'}>{t.status}</span>
                  </div>
                  <p className="text-sm font-semibold text-white">{t.title}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() =>
                      updateDoc(doc(db, 'tasks', t.id), {
                        status: t.status === 'active' ? 'paused' : 'active',
                        updatedAt: serverTimestamp(),
                      })
                    }
                    className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-1"
                  >
                    {t.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {t.status === 'active' ? 'Pause' : 'Activate'}
                  </button>
                  <button
                    onClick={() => openEditTask(t)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    onClick={async () => {
                      await deleteDoc(doc(db, 'tasks', t.id));
                      await recordAdminLog({
                        adminUid,
                        adminEmail,
                        action: 'task_delete',
                        targetCollection: 'tasks',
                        targetId: t.id,
                        result: 'success',
                      });
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {mode === 'tasks' && subTab === 'queue' && (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
          {submissions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">No task proof submissions yet.</div>
          ) : (
            submissions.map((sub) => (
              <div key={sub.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono-num text-blue-400">+{sub.rewardCoins} coins</span>
                    <span>·</span>
                    <span>{sub.userEmail || sub.uid}</span>
                    <span>·</span>
                    <span
                      className={`font-semibold capitalize ${
                        sub.status === 'approved'
                          ? 'text-emerald-400'
                          : sub.status === 'rejected'
                          ? 'text-red-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {sub.status}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-white">{sub.taskTitle}</p>
                  {sub.proofText && <p className="text-xs text-slate-300">Proof: {sub.proofText}</p>}
                  {sub.proofImageUrl && (
                    <a
                      href={sub.proofImageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-400 hover:underline"
                    >
                      View Uploaded Screenshot <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {sub.rejectionReason && (
                    <p className="text-xs text-red-400">Rejection reason: {sub.rejectionReason}</p>
                  )}
                </div>

                {sub.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleReviewSubmission(sub, 'approved')}
                      disabled={busyId === sub.id}
                      className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5"
                    >
                      <Check className="w-4 h-4" /> Approve
                    </button>
                    <button
                      onClick={() => {
                        setRejectingSub(sub);
                        setRejectReason('');
                      }}
                      disabled={busyId === sub.id}
                      className="min-h-[40px] px-4 rounded-xl border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-300"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {mode === 'surveys' && subTab === 'list' && (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
          {surveys.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FileCheck2 className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm text-slate-400">No surveys configured yet. Click &ldquo;New Survey&rdquo; to publish one.</p>
            </div>
          ) : (
            surveys.map((s) => (
              <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>{s.provider}</span>
                    <span>·</span>
                    <span className="font-mono-num text-blue-400">{s.rewardCoins} coins</span>
                    <span>·</span>
                    <span className="font-mono-num">
                      {s.completedCount}/{s.maxCompletions} completed · {s.rejectedCount || 0} rejected
                    </span>
                    <span>·</span>
                    <span className={s.status === 'active' ? 'text-emerald-400' : 'text-amber-400'}>{s.status}</span>
                  </div>
                  <p className="text-sm font-semibold text-white">{s.title}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() =>
                      updateDoc(doc(db, 'surveys', s.id), {
                        status: s.status === 'active' ? 'paused' : 'active',
                        updatedAt: serverTimestamp(),
                      })
                    }
                    className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    {s.status === 'active' ? 'Pause' : 'Publish'}
                  </button>
                  <button
                    onClick={() => openEditSurvey(s)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    Edit
                  </button>
                  <button
                    onClick={async () => {
                      await deleteDoc(doc(db, 'surveys', s.id));
                      await recordAdminLog({
                        adminUid,
                        adminEmail,
                        action: 'survey_delete',
                        targetCollection: 'surveys',
                        targetId: s.id,
                        result: 'success',
                      });
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {mode === 'surveys' && subTab === 'queue' && (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
          {surveySessions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">No tracked survey sessions yet.</div>
          ) : (
            surveySessions.map((s) => (
              <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-white">{s.surveyTitle}</p>
                  <p className="text-xs text-slate-400 font-mono-num">
                    TX: {s.transactionId} · UID: {s.uid} · {formatTimestamp(s.createdAt)}
                  </p>
                  <p className="text-xs text-slate-400">Status: {s.status}</p>
                </div>
                {(s.status === 'initiated' || s.status === 'pending_verification') && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleVerifySurveySession(s, 'verified')}
                      disabled={busyId === s.id}
                      className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                    >
                      Confirm Provider Verification
                    </button>
                    <button
                      onClick={() => handleVerifySurveySession(s, 'rejected')}
                      disabled={busyId === s.id}
                      className="min-h-[38px] px-3.5 rounded-xl border border-red-500/40 text-xs font-semibold text-red-300"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Task Editor Modal */}
      {showTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveTask}
            className="w-full max-w-xl rounded-3xl bg-[#0E1629] border border-slate-800 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">
                {editingTaskId ? 'Edit Task' : 'Publish New Task'}
              </h3>
              <button type="button" onClick={() => setShowTaskModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={tTitle}
                onChange={(e) => setTTitle(e.target.value)}
                placeholder="Task title"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <select
                value={tCategory}
                onChange={(e) => setTCategory(e.target.value as TaskCategory)}
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              >
                <option value="website">Website Visit</option>
                <option value="reading">Content Reading</option>
                <option value="promotional">Approved Promotional</option>
                <option value="app_discovery">App Discovery</option>
                <option value="daily">Daily Activity</option>
                <option value="custom">Custom Task</option>
              </select>
              <input
                type="number"
                required
                min={0}
                value={tReward}
                onChange={(e) => setTReward(e.target.value)}
                placeholder="Reward coins"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
              <input
                type="number"
                required
                min={1}
                value={tMax}
                onChange={(e) => setTMax(e.target.value)}
                placeholder="Max completions"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
              <select
                value={tMethod}
                onChange={(e) => setTMethod(e.target.value as TaskVerificationMethod)}
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              >
                <option value="screenshot_proof">Screenshot Proof</option>
                <option value="link_proof">Link Proof</option>
                <option value="manual_review">Manual Review</option>
                <option value="verified_callback">Verified Callback</option>
              </select>
              <select
                value={tStatus}
                onChange={(e) => setTStatus(e.target.value as TaskStatus)}
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="archived">Archived</option>
              </select>
              <input
                type="url"
                value={tUrl}
                onChange={(e) => setTUrl(e.target.value)}
                placeholder="Target URL (optional)"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                type="date"
                value={tDeadline}
                onChange={(e) => setTDeadline(e.target.value)}
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
            </div>
            <input
              value={tRequiredProof}
              onChange={(e) => setTRequiredProof(e.target.value)}
              placeholder="Required proof description"
              className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />
            <textarea
              required
              rows={2}
              value={tDesc}
              onChange={(e) => setTDesc(e.target.value)}
              placeholder="Task summary description"
              className="w-full rounded-xl bg-[#060A17] border border-slate-800 p-3 text-xs text-white"
            />
            <textarea
              required
              rows={3}
              value={tInstructions}
              onChange={(e) => setTInstructions(e.target.value)}
              placeholder="Step-by-step completion instructions"
              className="w-full rounded-xl bg-[#060A17] border border-slate-800 p-3 text-xs text-white"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
            >
              Save &amp; Publish Task
            </button>
          </form>
        </div>
      )}

      {/* Survey Editor Modal */}
      {showSurveyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveSurvey}
            className="w-full max-w-xl rounded-3xl bg-[#0E1629] border border-slate-800 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">
                {editingSurveyId ? 'Edit Survey' : 'Publish New Survey'}
              </h3>
              <button type="button" onClick={() => setShowSurveyModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={sTitle}
                onChange={(e) => setSTitle(e.target.value)}
                placeholder="Survey title"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                required
                value={sProvider}
                onChange={(e) => setSProvider(e.target.value)}
                placeholder="Authorized provider (e.g. BitLabs)"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                type="url"
                required
                value={sUrl}
                onChange={(e) => setSUrl(e.target.value)}
                placeholder="Authorized survey URL (https://...)"
                className="sm:col-span-2 min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                type="number"
                required
                min={1}
                value={sMinutes}
                onChange={(e) => setSMinutes(e.target.value)}
                placeholder="Estimated minutes"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
              <input
                type="number"
                required
                min={0}
                value={sReward}
                onChange={(e) => setSReward(e.target.value)}
                placeholder="Reward coins"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
              <input
                type="number"
                required
                min={1}
                value={sMax}
                onChange={(e) => setSMax(e.target.value)}
                placeholder="Max completions"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
              <select
                value={sMode}
                onChange={(e) => setSMode(e.target.value as 'server_callback' | 'provider_api')}
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              >
                <option value="server_callback">Server Callback</option>
                <option value="provider_api">Provider API</option>
              </select>
              <input
                type="date"
                value={sExpires}
                onChange={(e) => setSExpires(e.target.value)}
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <select
                value={sStatus}
                onChange={(e) => setSStatus(e.target.value as SurveyStatus)}
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="expired">Expired</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <input
              value={sEligibility}
              onChange={(e) => setSEligibility(e.target.value)}
              placeholder="Eligibility requirements"
              className="w-full min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
            />
            <textarea
              required
              rows={3}
              value={sDesc}
              onChange={(e) => setSDesc(e.target.value)}
              placeholder="Survey description"
              className="w-full rounded-xl bg-[#060A17] border border-slate-800 p-3 text-xs text-white"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
            >
              Save &amp; Publish Survey
            </button>
          </form>
        </div>
      )}

      {/* Task Proof Rejection Reason Modal */}
      {rejectingSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0E1629] border border-slate-800 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white">Reject Task Proof</h3>
            <p className="text-xs text-slate-400">Provide a clear rejection reason for {rejectingSub.taskTitle}:</p>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Screenshot did not show account username"
              className="w-full rounded-xl bg-[#060A17] border border-slate-800 p-3 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRejectingSub(null)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-700 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={() => handleReviewSubmission(rejectingSub, 'rejected', rejectReason)}
                disabled={!rejectReason.trim() || busyId === rejectingSub.id}
                className="min-h-[40px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
