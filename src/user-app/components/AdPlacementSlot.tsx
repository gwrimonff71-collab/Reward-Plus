import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Info, PlayCircle, ShieldCheck } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../../shared/firebase';
import type { AdPlacement } from '../../shared/types';
import { generateSafeId } from '../../shared/validation';

interface Props {
  placement?: AdPlacement;
  format: 'banner' | 'native' | 'rewarded';
  uid: string;
}

/**
 * Policy-Compliant Ad Placement Renderer:
 * - Never creates fake ad impressions or fake creatives.
 * - Never rewards ordinary banner/native/interstitial views or clicks.
 * - Respects Admin enable/disable toggles, cooldowns, and frequency caps.
 * - Gracefully shows "Advertisement currently unavailable" when disabled or no inventory exists.
 */
export const AdPlacementSlot: React.FC<Props> = ({ placement, format, uid }) => {
  const [sessionState, setSessionState] = useState<'idle' | 'starting' | 'pending' | 'unavailable' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastShownTs, setLastShownTs] = useState<number>(0);

  if (!placement || !placement.enabled) {
    return (
      <div className="rounded-2xl bg-[#0E1629] border border-slate-800/80 p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-800/80 text-slate-400 flex items-center justify-center shrink-0">
            <Info className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-300">Advertisement currently unavailable</p>
            <p className="text-[11px] text-slate-500">
              {format === 'rewarded'
                ? 'Rewarded placement is paused or has no verified inventory.'
                : 'No active placement configured by publisher.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (format === 'rewarded') {
    const cooldownMs = (placement.minCooldownSeconds || 60) * 1000;
    const isCoolingDown = lastShownTs > 0 && Date.now() - lastShownTs < cooldownMs;

    const handleStartRewardedAd = async () => {
      if (!placement.isIncentivizedApproved) {
        setSessionState('unavailable');
        setStatusMessage('This placement is not approved for incentivized rewards.');
        return;
      }
      if (isCoolingDown) {
        setStatusMessage(`Please wait ${placement.minCooldownSeconds}s cooldown between eligible placements.`);
        return;
      }
      setSessionState('starting');
      setStatusMessage(null);
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) throw new Error('Authentication required.');

        const res = await fetch('/api/sessions/create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ kind: 'rewarded_ad', targetId: placement.id }),
        });
        const data = (await res.json()) as { transactionId?: string; error?: string };
        if (!res.ok || !data.transactionId) {
          throw new Error(data.error || 'Unable to start rewarded session.');
        }

        const sessionId = generateSafeId('rad');
        await setDoc(doc(db, 'rewardAdSessions', sessionId), {
          id: sessionId,
          placementId: placement.id,
          uid,
          transactionId: data.transactionId,
          rewardCoins: placement.rewardCoins,
          status: 'initiated',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        setLastShownTs(Date.now());
        setSessionState('pending');
        setStatusMessage(
          `Session ${data.transactionId} initialized (${placement.provider} · Unit ${placement.adUnitId || 'Unconfigured'}). Coins are credited only after trusted SSV callback verification.`
        );
      } catch (err: unknown) {
        if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
          handleFirestoreError(err, OperationType.CREATE, 'rewardAdSessions');
        }
        setSessionState('error');
        setStatusMessage(err instanceof Error ? err.message : 'Advertisement currently unavailable.');
      }
    };

    return (
      <div className="rounded-2xl bg-[#0E1629] border border-slate-800 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{placement.provider}</span>
              <span aria-hidden="true">·</span>
              <span>{placement.testMode ? 'Test Mode' : 'Live Unit'}</span>
              <span aria-hidden="true">·</span>
              <span>Cap {placement.dailyRewardLimit}/day</span>
            </div>
            <h3 className="text-sm font-semibold text-white">{placement.placementName}</h3>
            <p className="text-xs text-slate-400">
              {placement.isIncentivizedApproved
                ? `Eligible reward: ${placement.rewardCoins} coins after verified provider callback.`
                : 'Non-incentivized placement (no coin reward).'}
            </p>
          </div>
          <button
            onClick={handleStartRewardedAd}
            disabled={sessionState === 'starting' || !placement.adUnitId}
            className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-semibold text-white flex items-center gap-2 transition-colors shrink-0"
          >
            <PlayCircle className="w-4 h-4" />
            {placement.adUnitId ? (sessionState === 'starting' ? 'Starting...' : 'Check Ad') : 'Unavailable'}
          </button>
        </div>

        {!placement.adUnitId && (
          <p className="text-xs text-amber-400">
            Advertisement currently unavailable: Official publisher Ad Unit ID has not been configured yet.
          </p>
        )}
        {statusMessage && (
          <div className="rounded-xl bg-[#060A17] border border-slate-800 p-3 text-xs text-slate-300 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>
    );
  }

  // Ordinary Banner / Native placement slot (strictly non-rewarded)
  return (
    <div className="rounded-2xl bg-[#0E1629] border border-slate-800/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div className="space-y-0.5">
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <span>Sponsored Slot</span>
          <span aria-hidden="true">·</span>
          <span>{placement.provider}</span>
          <span aria-hidden="true">·</span>
          <span>{placement.format.toUpperCase()}</span>
          {placement.testMode && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400">Test Mode</span>
            </>
          )}
        </div>
        <p className="text-xs text-slate-300">
          {placement.adUnitId
            ? `Publisher Ad Unit Ready (${placement.adUnitId}) — Ordinary ad placements do not grant coin rewards.`
            : 'Advertisement currently unavailable — Waiting for official publisher SDK unit.'}
        </p>
      </div>
    </div>
  );
};
