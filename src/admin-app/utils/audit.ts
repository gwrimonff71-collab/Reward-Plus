import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../shared/firebase';
import { clampString, generateSafeId } from '../../shared/validation';

export async function recordAdminLog(params: {
  adminUid: string;
  adminEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  previousValue?: string;
  updatedValue?: string;
  reason?: string;
  result: 'success' | 'failed';
}): Promise<void> {
  const id = generateSafeId('log');
  try {
    await setDoc(doc(db, 'adminLogs', id), {
      id,
      adminUid: params.adminUid,
      adminEmail: clampString(params.adminEmail, 200),
      action: clampString(params.action, 100),
      targetCollection: clampString(params.targetCollection, 80),
      targetId: clampString(params.targetId, 128),
      previousValue: clampString(params.previousValue || '', 1000),
      updatedValue: clampString(params.updatedValue || '', 1000),
      reason: clampString(params.reason || '', 500),
      result: params.result,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminLogs/${id}`);
  }
}
