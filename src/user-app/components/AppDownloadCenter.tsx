import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Download, ShieldAlert, Smartphone, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type { AppListing } from '../../shared/types';
import { clampString, formatBytes, generateSafeId, isValidHttpUrl } from '../../shared/validation';

interface Props {
  uid: string;
  apps: AppListing[];
  enabled?: boolean;
}

export const AppDownloadCenter: React.FC<Props> = ({ uid, apps, enabled = true }) => {
  const [selectedApp, setSelectedApp] = useState<AppListing | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!enabled) {
    return (
      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-8 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h2 className="font-display text-lg font-semibold text-white">App Download Center Paused</h2>
        <p className="text-sm text-slate-400">APK listings are temporarily unavailable.</p>
      </div>
    );
  }

  const handleDownloadApk = async (appItem: AppListing) => {
    setError(null);
    setNotice(null);

    if (appItem.status !== 'published' || !isValidHttpUrl(appItem.apkDownloadUrl)) {
      setError('APK download URL is unavailable or has been suspended.');
      return;
    }

    setDownloadingId(appItem.id);
    setProgress(null);

    try {
      const eventId = generateSafeId('dl');
      await setDoc(doc(db, 'appDownloads', eventId), {
        id: eventId,
        appId: appItem.id,
        appName: clampString(appItem.appName, 120),
        uid,
        attributionStatus: appItem.verificationMethod === 'none' ? 'none' : 'started',
        createdAt: serverTimestamp(),
      });

      // Attempt streamed progress when CORS allows; otherwise trigger direct browser download safely
      try {
        const resp = await fetch(appItem.apkDownloadUrl);
        if (resp.ok && resp.body) {
          const total = Number(resp.headers.get('content-length')) || appItem.fileSizeBytes;
          const reader = resp.body.getReader();
          const chunks: Uint8Array[] = [];
          let received = 0;

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              received += value.length;
              if (total > 0) setProgress(Math.min(100, Math.round((received / total) * 100)));
            }
          }

          const blob = new Blob(chunks as BlobPart[], { type: 'application/vnd.android.package-archive' });
          const blobUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = blobUrl;
          a.download = `${appItem.packageName}_v${appItem.version}.apk`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(blobUrl);
        } else {
          window.open(appItem.apkDownloadUrl, '_blank', 'noopener,noreferrer');
        }
      } catch {
        window.open(appItem.apkDownloadUrl, '_blank', 'noopener,noreferrer');
      }

      setNotice(
        appItem.rewardCoins > 0 && appItem.verificationMethod !== 'none'
          ? `Download started for ${appItem.appName}. Coins (${appItem.rewardCoins}) require verified attribution completion—no coins are credited on click.`
          : `Download started for ${appItem.appName}.`
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'appDownloads');
      }
      setError(err instanceof Error ? err.message : 'Unable to start APK download.');
    } finally {
      setDownloadingId(null);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-white">App Download Center</h2>
        <p className="text-xs text-slate-400">
          Direct APK releases published by Admin · No fake countdowns or forced redirects
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 flex items-start gap-2.5 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-blue-500/10 border border-blue-500/30 p-3.5 flex items-start gap-2.5 text-xs text-blue-200">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
          <span>{notice}</span>
        </div>
      )}

      {apps.length === 0 ? (
        <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-10 text-center space-y-2">
          <Smartphone className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-300">No published apps yet</p>
          <p className="text-xs text-slate-500">Approved APK listings published by Admin appear here in real time.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {apps.map((appItem) => (
            <div
              key={appItem.id}
              className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                {appItem.iconUrl ? (
                  <img
                    src={appItem.iconUrl}
                    alt={appItem.appName}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-2xl object-cover border border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-blue-600/15 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                    <Smartphone className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span>
                      {appItem.category} · v{appItem.version} · {formatBytes(appItem.fileSizeBytes)}
                    </span>
                    {appItem.rewardCoins > 0 && appItem.verificationMethod !== 'none' && (
                      <span className="font-mono-num text-blue-400 font-semibold shrink-0">
                        +{appItem.rewardCoins} coins
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-base font-bold text-white truncate">{appItem.appName}</h3>
                  <p className="text-xs text-slate-400 line-clamp-2">{appItem.description}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
                <button
                  onClick={() => setSelectedApp(appItem)}
                  className="min-h-[44px] px-3 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  View Details
                </button>
                <button
                  onClick={() => handleDownloadApk(appItem)}
                  disabled={downloadingId === appItem.id}
                  className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-xs font-semibold text-white flex items-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  {downloadingId === appItem.id
                    ? progress !== null
                      ? `Downloading ${progress}%`
                      : 'Preparing...'
                    : 'Download APK'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedApp && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#0E1629] border border-slate-800 p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                {selectedApp.iconUrl ? (
                  <img
                    src={selectedApp.iconUrl}
                    alt={selectedApp.appName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-2xl object-cover border border-slate-700"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-2xl bg-blue-600/15 text-blue-400 flex items-center justify-center">
                    <Smartphone className="w-6 h-6" />
                  </div>
                )}
                <div>
                  <h3 className="font-display text-lg font-bold text-white">{selectedApp.appName}</h3>
                  <p className="text-xs text-slate-400 font-mono-num">
                    {selectedApp.packageName} · v{selectedApp.version}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedApp(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">{selectedApp.description}</p>

            <div className="grid grid-cols-3 gap-3 rounded-xl bg-[#060A17] border border-slate-800 p-3.5 text-center">
              <div>
                <p className="text-[11px] text-slate-400">Size</p>
                <p className="font-mono-num text-xs font-semibold text-white mt-0.5">
                  {formatBytes(selectedApp.fileSizeBytes)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Downloads</p>
                <p className="font-mono-num text-xs font-semibold text-white mt-0.5">
                  {selectedApp.downloadCount.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Reward</p>
                <p className="font-mono-num text-xs font-semibold text-blue-400 mt-0.5">
                  {selectedApp.rewardCoins > 0 ? `${selectedApp.rewardCoins} coins` : 'None'}
                </p>
              </div>
            </div>

            <button
              onClick={() => handleDownloadApk(selectedApp)}
              disabled={downloadingId === selectedApp.id}
              className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              {downloadingId === selectedApp.id ? 'Starting Download...' : 'Download APK File'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
