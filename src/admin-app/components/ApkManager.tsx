import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { AlertCircle, CheckCircle2, Edit3, Plus, Smartphone, Trash2, Upload, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType, storage } from '../../shared/firebase';
import type { AppListing } from '../../shared/types';
import { clampString, formatBytes, generateSafeId, isValidHttpUrl } from '../../shared/validation';
import { recordAdminLog } from '../utils/audit';

interface Props {
  adminUid: string;
  adminEmail: string;
  apps: AppListing[];
}

export const ApkManager: React.FC<Props> = ({ adminUid, adminEmail, apps }) => {
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [appName, setAppName] = useState('');
  const [packageName, setPackageName] = useState('');
  const [category, setCategory] = useState('Utilities');
  const [description, setDescription] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [apkUrl, setApkUrl] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [fileSizeBytes, setFileSizeBytes] = useState<number>(0);
  const [rewardCoins, setRewardCoins] = useState('0');
  const [verificationMethod, setVerificationMethod] = useState<'none' | 'attribution_callback' | 'admin_verified'>('none');
  const [status, setStatus] = useState<'published' | 'unpublished' | 'suspended'>('published');

  const [apkProgress, setApkProgress] = useState<number | null>(null);
  const [iconProgress, setIconProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openNew = () => {
    setEditingId(null);
    setAppName('');
    setPackageName('');
    setCategory('Utilities');
    setDescription('');
    setVersion('1.0.0');
    setApkUrl('');
    setIconUrl('');
    setFileSizeBytes(0);
    setRewardCoins('0');
    setVerificationMethod('none');
    setStatus('published');
    setError(null);
    setShowModal(true);
  };

  const openEdit = (item: AppListing) => {
    setEditingId(item.id);
    setAppName(item.appName);
    setPackageName(item.packageName);
    setCategory(item.category);
    setDescription(item.description);
    setVersion(item.version);
    setApkUrl(item.apkDownloadUrl);
    setIconUrl(item.iconUrl || '');
    setFileSizeBytes(item.fileSizeBytes);
    setRewardCoins(String(item.rewardCoins));
    setVerificationMethod(item.verificationMethod);
    setStatus(item.status);
    setError(null);
    setShowModal(true);
  };

  const handleUploadFile = async (file: File, kind: 'apk' | 'icon') => {
    setError(null);
    const id = editingId || 'draft';

    if (kind === 'apk') {
      if (!file.name.toLowerCase().endsWith('.apk')) {
        setError('Invalid file extension. Only .apk files are permitted.');
        return;
      }
      if (file.size <= 0 || file.size > 150 * 1024 * 1024) {
        setError('APK file size must be between 1 byte and 150 MB.');
        return;
      }
      setFileSizeBytes(file.size);
    } else {
      if (!file.type.startsWith('image/')) {
        setError('App icon must be an image file (PNG/JPG/WebP).');
        return;
      }
    }

    const path =
      kind === 'apk'
        ? `apks/${id}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
        : `appIcons/${id}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    const task = uploadBytesResumable(ref(storage, path), file);
    try {
      const url = await new Promise<string>((resolve, reject) => {
        task.on(
          'state_changed',
          (snap) => {
            const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
            if (kind === 'apk') setApkProgress(pct);
            else setIconProgress(pct);
          },
          (err) => reject(err),
          async () => resolve(await getDownloadURL(task.snapshot.ref))
        );
      });
      if (kind === 'apk') setApkUrl(url);
      else setIconUrl(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Firebase Storage upload failed.');
    } finally {
      if (kind === 'apk') setApkProgress(null);
      else setIconProgress(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!isValidHttpUrl(apkUrl)) {
      setError('Upload an APK file or provide a valid HTTPS download URL before publishing.');
      return;
    }
    if (fileSizeBytes <= 0) {
      setError('APK file size must be greater than zero.');
      return;
    }

    setSaving(true);
    const id = editingId || generateSafeId('app');
    try {
      const existing = apps.find((a) => a.id === id);
      const payload = {
        id,
        appName: clampString(appName, 120),
        packageName: clampString(packageName, 160),
        category: clampString(category, 80),
        description: clampString(description, 2000),
        version: clampString(version, 40),
        fileSizeBytes: Math.max(1, Math.floor(fileSizeBytes)),
        iconUrl: clampString(iconUrl, 1500),
        apkDownloadUrl: clampString(apkUrl, 1500),
        rewardCoins: Math.max(0, Math.floor(Number(rewardCoins) || 0)),
        verificationMethod,
        downloadCount: existing?.downloadCount ?? 0,
        status,
        createdAt: existing?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'apps', id), payload, { merge: Boolean(editingId) });
      await recordAdminLog({
        adminUid,
        adminEmail,
        action: editingId ? 'apk_update' : 'apk_publish',
        targetCollection: 'apps',
        targetId: id,
        updatedValue: `${payload.appName} v${payload.version} (${payload.status})`,
        result: 'success',
      });

      setSuccess(`App "${payload.appName}" saved (${payload.status}).`);
      setShowModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `apps/${id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-white">APK App Management</h2>
          <p className="text-xs text-slate-400">
            Upload APK files &amp; icons from phone or desktop to Firebase Storage and publish remotely
          </p>
        </div>
        <button
          onClick={openNew}
          className="min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Publish APK
        </button>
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

      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
        {apps.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Smartphone className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm text-slate-400">No APK listings yet. Click &ldquo;Publish APK&rdquo; to upload.</p>
          </div>
        ) : (
          apps.map((item) => (
            <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {item.iconUrl ? (
                  <img
                    src={item.iconUrl}
                    alt={item.appName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-slate-700"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-violet-600/15 text-violet-400 flex items-center justify-center">
                    <Smartphone className="w-5 h-5" />
                  </div>
                )}
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-white">
                    {item.appName} <span className="text-xs text-slate-400 font-mono-num">v{item.version}</span>
                  </p>
                  <p className="text-xs text-slate-400 font-mono-num">
                    {item.packageName} · {formatBytes(item.fileSizeBytes)} · {item.downloadCount} downloads ·{' '}
                    <span className={item.status === 'published' ? 'text-emerald-400' : 'text-amber-400'}>
                      {item.status}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() =>
                    updateDoc(doc(db, 'apps', item.id), {
                      status: item.status === 'published' ? 'unpublished' : 'published',
                      updatedAt: serverTimestamp(),
                    })
                  }
                  className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
                >
                  {item.status === 'published' ? 'Unpublish' : 'Publish'}
                </button>
                <button
                  onClick={() => openEdit(item)}
                  className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  onClick={async () => {
                    await deleteDoc(doc(db, 'apps', item.id));
                    await recordAdminLog({
                      adminUid,
                      adminEmail,
                      action: 'apk_delete',
                      targetCollection: 'apps',
                      targetId: item.id,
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

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl rounded-3xl bg-[#0E1629] border border-slate-800 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">
                {editingId ? 'Edit APK Listing' : 'Upload & Publish APK'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                placeholder="App name"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                required
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="Package name (e.g. com.example.app)"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
              <input
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Category"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="Version (e.g. 1.2.0)"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
              <input
                type="number"
                required
                min={0}
                value={rewardCoins}
                onChange={(e) => setRewardCoins(e.target.value)}
                placeholder="Reward coins (0 if none)"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
              <select
                value={verificationMethod}
                onChange={(e) => setVerificationMethod(e.target.value as 'none' | 'attribution_callback' | 'admin_verified')}
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              >
                <option value="none">No Reward (Direct APK)</option>
                <option value="attribution_callback">Attribution Callback</option>
                <option value="admin_verified">Admin Verified</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-[#060A17] border border-slate-800 p-4">
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-violet-400" /> Upload APK (.apk)
                </label>
                <input
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadFile(f, 'apk');
                  }}
                  className="block w-full text-xs text-slate-300"
                />
                {apkProgress !== null && <p className="text-xs text-blue-400 font-mono-num">Uploading APK: {apkProgress}%</p>}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-blue-400" /> Upload App Icon
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadFile(f, 'icon');
                  }}
                  className="block w-full text-xs text-slate-300"
                />
                {iconProgress !== null && <p className="text-xs text-blue-400 font-mono-num">Uploading Icon: {iconProgress}%</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                type="url"
                value={apkUrl}
                onChange={(e) => setApkUrl(e.target.value)}
                placeholder="APK Download URL"
                className="sm:col-span-2 min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <input
                type="number"
                required
                min={1}
                value={fileSizeBytes || ''}
                onChange={(e) => setFileSizeBytes(Number(e.target.value))}
                placeholder="File size (bytes)"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="url"
                value={iconUrl}
                onChange={(e) => setIconUrl(e.target.value)}
                placeholder="App icon URL (optional)"
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              />
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'published' | 'unpublished' | 'suspended')}
                className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
              >
                <option value="published">Published</option>
                <option value="unpublished">Unpublished</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="App description and release notes"
              className="w-full rounded-xl bg-[#060A17] border border-slate-800 p-3 text-xs text-white"
            />

            <button
              type="submit"
              disabled={saving || apkProgress !== null || iconProgress !== null}
              className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {saving ? 'Saving APK Listing...' : 'Save App Listing'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
