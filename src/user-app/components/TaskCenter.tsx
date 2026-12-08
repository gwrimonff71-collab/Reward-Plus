import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, storage } from '../../shared/firebase';
import type { TaskCategory, TaskItem, TaskSubmission } from '../../shared/types';
import {
  clampString,
  FIELD_LIMITS,
  formatTimestamp,
  generateSafeId,
  isValidHttpUrl,
} from '../../shared/validation';

interface Props {
  uid: string;
  userEmail: string;
  tasks: TaskItem[];
  submissions: TaskSubmission[];
  tasksEnabled?: boolean;
}

const CATEGORIES: Array<{ id: 'all' | TaskCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'website', label: 'Website' },
  { id: 'reading', label: 'Reading' },
  { id: 'promotional', label: 'Promotional' },
  { id: 'app_discovery', label: 'Apps' },
  { id: 'daily', label: 'Daily' },
  { id: 'custom', label: 'Custom' },
];

export const TaskCenter: React.FC<Props> = ({
  uid,
  userEmail,
  tasks,
  submissions,
  tasksEnabled = true,
}) => {
  const [view, setView] = useState<'tasks' | 'submissions'>('tasks');
  const [category, setCategory] = useState<'all' | TaskCategory>('all');
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [proofText, setProofText] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!tasksEnabled) {
    return (
      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-8 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h2 className="font-display text-lg font-semibold text-white">Task Center Paused</h2>
        <p className="text-sm text-slate-400">Tasks are temporarily paused by administrator configuration.</p>
      </div>
    );
  }

  const filteredTasks = category === 'all' ? tasks : tasks.filter((t) => t.category === category);

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask) return;
    setError(null);
    setSuccess(null);

    const existingSub = submissions.find((s) => s.taskId === selectedTask.id && s.status !== 'rejected');
    if (existingSub) {
      setError('You have already submitted proof for this task.');
      return;
    }
    if (selectedTask.completedCount >= selectedTask.maxCompletions) {
      setError('This task has reached its maximum completions.');
      return;
    }
    if (selectedTask.deadline && new Date(selectedTask.deadline).getTime() < Date.now()) {
      setError('This task deadline has passed.');
      return;
    }
    if (!proofText.trim() && !proofFile) {
      setError('Please provide proof details or upload a verification screenshot.');
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);
    try {
      let proofImageUrl = '';
      if (proofFile) {
        if (proofFile.size > 5 * 1024 * 1024) {
          throw new Error('Screenshot file must be 5 MB or smaller.');
        }
        const safeName = proofFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storageRef = ref(storage, `taskProofs/${uid}/${Date.now()}_${safeName}`);
        const uploadTask = uploadBytesResumable(storageRef, proofFile);
        proofImageUrl = await new Promise<string>((resolve, reject) => {
          uploadTask.on(
            'state_changed',
            (snap) => {
              const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
              setUploadProgress(pct);
            },
            (err) => reject(err),
            async () => {
              const url = await getDownloadURL(uploadTask.snapshot.ref);
              resolve(url);
            }
          );
        });
      }

      const subId = generateSafeId('sub');
      await setDoc(doc(db, 'taskSubmissions', subId), {
        id: subId,
        taskId: selectedTask.id,
        taskTitle: clampString(selectedTask.title, FIELD_LIMITS.titleMax),
        uid,
        userEmail: clampString(userEmail, FIELD_LIMITS.emailMax),
        proofText: clampString(proofText, FIELD_LIMITS.proofTextMax),
        proofImageUrl,
        rewardCoins: selectedTask.rewardCoins,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSuccess(`Proof submitted for "${selectedTask.title}". Coins will be credited after admin verification.`);
      setSelectedTask(null);
      setProofText('');
      setProofFile(null);
      setUploadProgress(0);
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'taskSubmissions');
      }
      setError(err instanceof Error ? err.message : 'Failed to submit task proof.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Task Center</h2>
          <p className="text-xs text-slate-400">
            Complete available tasks and submit verified proof for coin rewards
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#0E1629] border border-slate-800 self-start">
          <button
            onClick={() => setView('tasks')}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              view === 'tasks' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Available Tasks ({tasks.length})
          </button>
          <button
            onClick={() => setView('submissions')}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              view === 'submissions' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            My Submissions ({submissions.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 flex items-start gap-2.5 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex items-start gap-2.5 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {view === 'tasks' ? (
        <>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  category === c.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#0E1629] border border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {filteredTasks.length === 0 ? (
            <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-10 text-center space-y-2">
              <ClipboardList className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-medium text-slate-300">No active tasks in this category</p>
              <p className="text-xs text-slate-500">Check another category or wait for new tasks from Admin.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredTasks.map((task) => {
                const sub = submissions.find((s) => s.taskId === task.id && s.status !== 'rejected');
                const expired = task.deadline ? new Date(task.deadline).getTime() < Date.now() : false;
                const full = task.completedCount >= task.maxCompletions;

                return (
                  <div
                    key={task.id}
                    className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                        <span className="capitalize">
                          {task.category.replace('_', ' ')} · {task.verificationMethod.replace('_', ' ')}
                        </span>
                        <span className="font-mono-num text-blue-400 font-semibold">
                          +{task.rewardCoins.toLocaleString()} coins
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-white">{task.title}</h3>
                      <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">{task.description}</p>
                      <p className="text-[11px] text-slate-500 font-mono-num">
                        {task.completedCount}/{task.maxCompletions} completed
                        {task.deadline ? ` · Due ${new Date(task.deadline).toLocaleDateString()}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800/80">
                      <button
                        onClick={() => {
                          setError(null);
                          setSelectedTask(task);
                        }}
                        disabled={Boolean(sub) || expired || full}
                        className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-400 text-xs font-semibold text-white transition-colors ml-auto whitespace-nowrap"
                      >
                        {sub
                          ? sub.status === 'approved'
                            ? 'Approved'
                            : 'Pending Review'
                          : expired
                          ? 'Expired'
                          : full
                          ? 'Limit Reached'
                          : 'Open & Submit Proof'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : submissions.length === 0 ? (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-10 text-center space-y-2">
          <Upload className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-300">No submissions yet</p>
          <p className="text-xs text-slate-500">Submitted task proofs and approval statuses appear here.</p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
          {submissions.map((sub) => (
            <div key={sub.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">{sub.taskTitle}</p>
                <p className="text-xs text-slate-400">{formatTimestamp(sub.createdAt)}</p>
                {sub.proofText && <p className="text-xs text-slate-300">Proof: {sub.proofText}</p>}
                {sub.status === 'rejected' && sub.rejectionReason && (
                  <p className="text-xs text-red-400">Rejection reason: {sub.rejectionReason}</p>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono-num text-xs text-slate-300">{sub.rewardCoins} coins</span>
                <span
                  className={`text-xs font-semibold capitalize ${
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
            </div>
          ))}
        </div>
      )}

      {/* Task Proof Submission Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#0E1629] border border-slate-800 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-blue-400 font-mono-num">+{selectedTask.rewardCoins} Coins</p>
                <h3 className="font-display text-lg font-bold text-white mt-0.5">{selectedTask.title}</h3>
              </div>
              <button
                onClick={() => setSelectedTask(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#060A17] border border-slate-800 p-4 space-y-2">
              <p className="text-xs font-semibold text-slate-300">Instructions</p>
              <p className="text-xs text-slate-400 whitespace-pre-line leading-relaxed">
                {selectedTask.instructions}
              </p>
              {selectedTask.requiredProof && (
                <p className="text-xs text-amber-300 pt-1">Required proof: {selectedTask.requiredProof}</p>
              )}
              {selectedTask.targetUrl && isValidHttpUrl(selectedTask.targetUrl) && (
                <a
                  href={selectedTask.targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300 pt-1"
                >
                  Open Task Link <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <form onSubmit={handleSubmitProof} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Proof Details / Username / Link</label>
                <textarea
                  rows={3}
                  maxLength={FIELD_LIMITS.proofTextMax}
                  value={proofText}
                  onChange={(e) => setProofText(e.target.value)}
                  placeholder="Describe or paste the verification details requested above..."
                  className="w-full rounded-xl bg-[#060A17] border border-slate-800 focus:border-blue-500 focus:outline-none p-3 text-sm text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Screenshot Proof (PNG/JPG/WebP, max 5 MB)
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-300 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:bg-slate-800 file:text-white hover:file:bg-slate-700"
                />
              </div>

              {submitting && proofFile && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Uploading proof...</span>
                    <span className="font-mono-num">{uploadProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-blue-500 transition-all" style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {submitting ? 'Submitting Proof...' : 'Submit Proof for Verification'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
