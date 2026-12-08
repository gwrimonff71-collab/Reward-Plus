import * as crypto from 'node:crypto';
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';

initializeApp();
const db = getFirestore();

async function assertAdmin(uid: string | undefined) {
  if (!uid) throw new HttpsError('unauthenticated', 'Authentication required.');
  const adminDoc = await db.collection('admins').doc(uid).get();
  if (!adminDoc.exists || adminDoc.data()?.active !== true) {
    throw new HttpsError('permission-denied', 'Admin privileges required.');
  }
  return adminDoc.data()!;
}

function verifyHmacSignature(payload: string, signature: string | undefined, secret: string | undefined): boolean {
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

/**
 * 1. Verified Survey Provider Callback (Prevents duplicate claims & client spoofing)
 */
export const verifySurveyCallback = onRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const signature = req.header('x-provider-signature');
  const rawBody = JSON.stringify(req.body ?? {});
  if (!verifyHmacSignature(rawBody, signature, process.env.SURVEY_CALLBACK_SECRET)) {
    res.status(401).json({ error: 'Invalid provider signature' });
    return;
  }

  const { transactionId, status, providerMessage } = req.body as {
    transactionId?: string;
    status?: 'completed' | 'rejected';
    providerMessage?: string;
  };

  if (!transactionId || !status) {
    res.status(400).json({ error: 'Missing transactionId or status' });
    return;
  }

  await db.runTransaction(async (tx) => {
    const sessionRef = db.collection('surveySessions').doc(transactionId);
    const sessionSnap = await tx.get(sessionRef);
    if (!sessionSnap.exists) throw new Error('Survey session not found');

    const session = sessionSnap.data()!;
    if (session.status === 'verified' || session.status === 'rejected') {
      return; // Idempotent duplicate claim prevention
    }

    const userRef = db.collection('users').doc(session.uid);
    const surveyRef = db.collection('surveys').doc(session.surveyId);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists || userSnap.data()?.status !== 'active') {
      throw new Error('User account inactive');
    }

    if (status === 'completed') {
      const rewardCoins = Number(session.rewardCoins) || 0;
      const ledgerRef = db.collection('transactions').doc(`tx_${transactionId}`);
      tx.set(ledgerRef, {
        id: `tx_${transactionId}`,
        uid: session.uid,
        type: 'survey_reward',
        coinAmount: rewardCoins,
        status: 'verified',
        relatedId: session.surveyId,
        note: `Verified survey completion: ${session.surveyTitle}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.update(userRef, {
        availableCoins: FieldValue.increment(rewardCoins),
        lifetimeCoins: FieldValue.increment(rewardCoins),
        todayCoins: FieldValue.increment(rewardCoins),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(surveyRef, {
        completedCount: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(sessionRef, {
        status: 'verified',
        providerMessage: providerMessage ?? 'Verified by survey provider callback',
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      tx.update(surveyRef, {
        rejectedCount: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(sessionRef, {
        status: 'rejected',
        providerMessage: providerMessage ?? 'Rejected by provider',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  });

  res.status(200).json({ ok: true });
});

/**
 * 2. Admin Task Proof Approval / Rejection with Atomic Ledger Credit
 */
export const reviewTaskSubmission = onCall(async (request) => {
  await assertAdmin(request.auth?.uid);
  const { submissionId, decision, rejectionReason } = request.data as {
    submissionId: string;
    decision: 'approved' | 'rejected';
    rejectionReason?: string;
  };

  if (!submissionId || !['approved', 'rejected'].includes(decision)) {
    throw new HttpsError('invalid-argument', 'Invalid submission review request.');
  }

  await db.runTransaction(async (tx) => {
    const subRef = db.collection('taskSubmissions').doc(submissionId);
    const subSnap = await tx.get(subRef);
    if (!subSnap.exists) throw new HttpsError('not-found', 'Submission not found.');
    const sub = subSnap.data()!;
    if (sub.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'Submission already reviewed.');
    }

    const userRef = db.collection('users').doc(sub.uid);
    const taskRef = db.collection('tasks').doc(sub.taskId);

    if (decision === 'approved') {
      const reward = Number(sub.rewardCoins) || 0;
      const txId = `tx_task_${submissionId}`;
      tx.set(db.collection('transactions').doc(txId), {
        id: txId,
        uid: sub.uid,
        type: 'task_reward',
        coinAmount: reward,
        status: 'verified',
        relatedId: sub.taskId,
        note: `Verified task: ${sub.taskTitle}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.update(userRef, {
        availableCoins: FieldValue.increment(reward),
        lifetimeCoins: FieldValue.increment(reward),
        todayCoins: FieldValue.increment(reward),
        todayTasksCount: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(taskRef, {
        completedCount: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.update(subRef, {
      status: decision,
      rejectionReason: decision === 'rejected' ? (rejectionReason || 'Proof did not meet requirements') : '',
      reviewedBy: request.auth!.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { success: true };
});

/**
 * 3. Atomic Withdrawal Processing (Approve / Mark Paid / Reject with Refund)
 */
export const processWithdrawal = onCall(async (request) => {
  await assertAdmin(request.auth?.uid);
  const { withdrawalId, nextStatus, paymentReference, adminNote } = request.data as {
    withdrawalId: string;
    nextStatus: 'approved' | 'paid' | 'rejected';
    paymentReference?: string;
    adminNote?: string;
  };

  if (!withdrawalId || !['approved', 'paid', 'rejected'].includes(nextStatus)) {
    throw new HttpsError('invalid-argument', 'Invalid withdrawal status transition.');
  }

  await db.runTransaction(async (tx) => {
    const wRef = db.collection('withdrawals').doc(withdrawalId);
    const wSnap = await tx.get(wRef);
    if (!wSnap.exists) throw new HttpsError('not-found', 'Withdrawal not found.');
    const w = wSnap.data()!;
    if (!['pending', 'approved'].includes(w.status)) {
      throw new HttpsError('failed-precondition', 'Withdrawal is already finalized.');
    }

    const userRef = db.collection('users').doc(w.uid);

    if (nextStatus === 'rejected') {
      const refundTxId = `tx_refund_${withdrawalId}`;
      tx.set(db.collection('transactions').doc(refundTxId), {
        id: refundTxId,
        uid: w.uid,
        type: 'withdrawal_refund',
        coinAmount: w.coinAmount,
        status: 'verified',
        relatedId: withdrawalId,
        note: `Withdrawal rejected & refunded: ${adminNote || 'Admin review'}`,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.update(userRef, {
        availableCoins: FieldValue.increment(w.coinAmount),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (nextStatus === 'paid') {
      if (!paymentReference?.trim()) {
        throw new HttpsError('invalid-argument', 'Payment reference is required before marking paid.');
      }
      tx.update(userRef, {
        redeemedCoins: FieldValue.increment(w.coinAmount),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.update(wRef, {
      status: nextStatus,
      paymentReference: paymentReference ?? w.paymentReference ?? '',
      adminNote: adminNote ?? w.adminNote ?? '',
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { success: true };
});

/**
 * 4. Grant Admin Custom Claim (Server-side RBAC enforcement)
 */
export const setAdminRoleClaim = onCall(async (request) => {
  await assertAdmin(request.auth?.uid);
  const { targetUid, role, active } = request.data as {
    targetUid: string;
    role: 'super_admin' | 'moderator' | 'finance_admin';
    active: boolean;
  };
  await getAuth().setCustomUserClaims(targetUid, { admin: active, role });
  return { success: true };
});

/**
 * 5. Send FCM Broadcast Notification
 */
export const sendPushAnnouncement = onCall(async (request) => {
  await assertAdmin(request.auth?.uid);
  const { title, message, topic } = request.data as { title: string; message: string; topic?: string };
  await getMessaging().send({
    topic: topic || 'cashorbit_all',
    notification: { title, body: message },
  });
  return { sent: true };
});

/**
 * 6. Verified Rewarded Ad SSV Callback (Uses REWARD_AD_CALLBACK_SECRET)
 */
export const verifyRewardedAdCallback = onRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const signature = req.header('x-admob-signature') || req.header('x-provider-signature');
  const rawBody = JSON.stringify(req.body ?? {});
  if (!verifyHmacSignature(rawBody, signature, process.env.REWARD_AD_CALLBACK_SECRET)) {
    res.status(401).json({ error: 'Invalid rewarded ad signature' });
    return;
  }

  const { transactionId, status } = req.body as {
    transactionId?: string;
    status?: 'verified' | 'rejected';
  };
  if (!transactionId || !status) {
    res.status(400).json({ error: 'Missing transactionId or status' });
    return;
  }

  await db.runTransaction(async (tx) => {
    const sessionRef = db.collection('rewardAdSessions').doc(transactionId);
    const sessionSnap = await tx.get(sessionRef);
    if (!sessionSnap.exists) throw new Error('Rewarded ad session not found');

    const session = sessionSnap.data()!;
    if (session.status === 'verified' || session.status === 'rejected') {
      return;
    }

    const userRef = db.collection('users').doc(session.uid);
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists || userSnap.data()?.status !== 'active') {
      throw new Error('User account inactive');
    }

    if (status === 'verified') {
      const rewardCoins = Number(session.rewardCoins) || 0;
      const ledgerRef = db.collection('transactions').doc(`tx_${transactionId}`);
      tx.set(ledgerRef, {
        id: `tx_${transactionId}`,
        uid: session.uid,
        type: 'rewarded_ad',
        coinAmount: rewardCoins,
        status: 'verified',
        relatedId: session.placementId,
        note: 'Verified SSV rewarded ad completion',
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.update(userRef, {
        availableCoins: FieldValue.increment(rewardCoins),
        lifetimeCoins: FieldValue.increment(rewardCoins),
        todayCoins: FieldValue.increment(rewardCoins),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(sessionRef, {
        status: 'verified',
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      tx.update(sessionRef, {
        status: 'rejected',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  });

  res.status(200).json({ ok: true });
});
