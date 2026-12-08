import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Megaphone, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type { AdFormat, AdPlacement } from '../../shared/types';
import { clampString, generateSafeId } from '../../shared/validation';
import { recordAdminLog } from '../utils/audit';

interface Props {
  adminUid: string;
  adminEmail: string;
  placements: AdPlacement[];
}

export const AdControlCenter: React.FC<Props> = ({ adminUid, adminEmail, placements }) => {
  const [provider, setProvider] = useState('Google AdMob');
  const [format, setFormat] = useState<AdFormat>('banner');
  const [placementName, setPlacementName] = useState('');
  const [adUnitId, setAdUnitId] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [testMode, setTestMode] = useState(true);
  const [frequencyCapPerHour, setFrequencyCapPerHour] = useState('6');
  const [minCooldownSeconds, setMinCooldownSeconds] = useState('60');
  const [dailyRewardLimit, setDailyRewardLimit] = useState('5');
  const [rewardCoins, setRewardCoins] = useState('0');
  const [isIncentivizedApproved, setIsIncentivizedApproved] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSavePlacement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    // Enforce AdMob & network policy: ordinary Banner/Interstitial/App Open ads cannot reward coins
    const effectiveIncentivized = format === 'rewarded' ? isIncentivizedApproved : false;
    const effectiveReward = effectiveIncentivized ? Math.max(0, Math.floor(Number(rewardCoins) || 0)) : 0;

    if (format !== 'rewarded' && (isIncentivizedApproved || Number(rewardCoins) > 0)) {
      setError('Policy Enforcement: Ordinary Banner, Native, Interstitial, and App Open ads must not reward users with coins.');
      return;
    }

    const id = generateSafeId(`ad_${format}`);
    try {
      await setDoc(doc(db, 'adSettings', id), {
        id,
        provider: clampString(provider, 80),
        format,
        placementName: clampString(placementName, 120),
        adUnitId: clampString(adUnitId, 200),
        enabled,
        testMode,
        frequencyCapPerHour: Math.max(0, Math.floor(Number(frequencyCapPerHour) || 0)),
        minCooldownSeconds: Math.max(0, Math.floor(Number(minCooldownSeconds) || 0)),
        dailyRewardLimit: Math.max(0, Math.floor(Number(dailyRewardLimit) || 0)),
        rewardCoins: effectiveReward,
        isIncentivizedApproved: effectiveIncentivized,
        updatedAt: serverTimestamp(),
      });

      await recordAdminLog({
        adminUid,
        adminEmail,
        action: 'ad_config_update',
        targetCollection: 'adSettings',
        targetId: id,
        updatedValue: `${provider} ${format} (${enabled ? 'enabled' : 'disabled'})`,
        result: 'success',
      });

      setSuccess(`Placement "${placementName}" saved and synced to User App.`);
      setPlacementName('');
      setAdUnitId('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `adSettings/${id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-white">Advertisement Control Center</h2>
        <p className="text-xs text-slate-400">
          Configure official Google AdMob units, frequency caps, cooldowns, and policy-compliant rewarded placements
        </p>
      </div>

      <div className="rounded-2xl bg-blue-600/10 border border-blue-500/25 p-4 flex items-start gap-3 text-xs text-blue-200">
        <ShieldCheck className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Policy Guard: Ordinary Banner, Interstitial, Native, and App Open placements never award coins. Only approved Rewarded Ads verified by trusted server-side callbacks can issue coins.
        </p>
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

      <form onSubmit={handleSavePlacement} className="rounded-2xl bg-[#0E1629] border border-slate-800 p-5 space-y-4">
        <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-violet-400" /> Add / Configure Ad Placement
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            required
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            placeholder="Provider (e.g. Google AdMob)"
            className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
          />
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as AdFormat)}
            className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
          >
            <option value="banner">Banner Ad</option>
            <option value="native">Native Ad</option>
            <option value="interstitial">Interstitial Ad</option>
            <option value="app_open">App Open Ad</option>
            <option value="rewarded">Rewarded Ad</option>
          </select>
          <input
            required
            value={placementName}
            onChange={(e) => setPlacementName(e.target.value)}
            placeholder="Placement name (e.g. Home Banner)"
            className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white"
          />
          <input
            value={adUnitId}
            onChange={(e) => setAdUnitId(e.target.value)}
            placeholder="Official Ad Unit ID (ca-app-pub-...)"
            className="sm:col-span-2 min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
          />
          <input
            type="number"
            min={0}
            value={frequencyCapPerHour}
            onChange={(e) => setFrequencyCapPerHour(e.target.value)}
            placeholder="Hourly frequency cap"
            className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
          />
          <input
            type="number"
            min={0}
            value={minCooldownSeconds}
            onChange={(e) => setMinCooldownSeconds(e.target.value)}
            placeholder="Cooldown seconds"
            className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
          />
          <input
            type="number"
            min={0}
            value={dailyRewardLimit}
            onChange={(e) => setDailyRewardLimit(e.target.value)}
            placeholder="Daily limit"
            className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num"
          />
          <input
            type="number"
            min={0}
            disabled={format !== 'rewarded'}
            value={format === 'rewarded' ? rewardCoins : '0'}
            onChange={(e) => setRewardCoins(e.target.value)}
            placeholder="Reward coins (Rewarded only)"
            className="min-h-[42px] rounded-xl bg-[#060A17] border border-slate-800 px-3 text-xs text-white font-mono-num disabled:opacity-40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-300">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Placement Enabled
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={testMode} onChange={(e) => setTestMode(e.target.checked)} />
            Test Mode
          </label>
          {format === 'rewarded' && (
            <label className="flex items-center gap-2 cursor-pointer text-blue-300">
              <input
                type="checkbox"
                checked={isIncentivizedApproved}
                onChange={(e) => setIsIncentivizedApproved(e.target.checked)}
              />
              Approved Incentivized SSV Placement
            </label>
          )}
        </div>

        <button
          type="submit"
          className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
        >
          Save Ad Placement
        </button>
      </form>

      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 divide-y divide-slate-800/80">
        {placements.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Megaphone className="w-7 h-7 text-slate-600 mx-auto" />
            <p className="text-sm text-slate-400">No ad placements configured yet.</p>
          </div>
        ) : (
          placements.map((p) => (
            <div key={p.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  {p.placementName}{' '}
                  <span className="text-xs text-slate-400 font-normal">
                    ({p.provider} · {p.format.toUpperCase()})
                  </span>
                </p>
                <p className="text-xs text-slate-400 font-mono-num">
                  Unit: {p.adUnitId || 'Not set'} · Cooldown {p.minCooldownSeconds}s · Cap {p.frequencyCapPerHour}/hr ·{' '}
                  {p.testMode ? 'Test' : 'Live'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={async () => {
                    await setDoc(
                      doc(db, 'adSettings', p.id),
                      { ...p, enabled: !p.enabled, updatedAt: serverTimestamp() },
                      { merge: true }
                    );
                    await recordAdminLog({
                      adminUid,
                      adminEmail,
                      action: 'ad_toggle',
                      targetCollection: 'adSettings',
                      targetId: p.id,
                      updatedValue: String(!p.enabled),
                      result: 'success',
                    });
                  }}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold ${
                    p.enabled ? 'bg-emerald-600/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {p.enabled ? 'Enabled' : 'Disabled'}
                </button>
                <button
                  onClick={async () => {
                    await deleteDoc(doc(db, 'adSettings', p.id));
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
    </div>
  );
};
