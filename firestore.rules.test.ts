/**
 * Payload-First Security TDD specification runner for CashOrbit & APK NOVA.
 * Verifies the "Dirty Dozen" adversarial payloads against Firestore rules invariants.
 */

export interface SecurityTestCase {
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedResult: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const dirtyDozenTests: SecurityTestCase[] = [
  {
    name: '1. Self-Credit Coins on users profile',
    collection: 'users/user_a',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: { availableCoins: 999999 },
  },
  {
    name: '2. Self-Promote to Admin',
    collection: 'admins/user_a',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { uid: 'user_a', role: 'super_admin', active: true },
  },
  {
    name: '3. Read Another User PII',
    collection: 'users/user_b',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    name: '4. Client Forged Transaction Ledger Entry',
    collection: 'transactions/tx_fake_1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { id: 'tx_fake_1', uid: 'user_a', type: 'task_reward', coinAmount: 5000, status: 'verified' },
  },
  {
    name: '5. User Self-Approve Task Submission',
    collection: 'taskSubmissions/sub_1',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: { status: 'approved' },
  },
  {
    name: '6. User Self-Verify Survey Session',
    collection: 'surveySessions/sess_1',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: { status: 'verified' },
  },
  {
    name: '7. Non-Admin Modify Ad Settings',
    collection: 'adSettings/banner_home',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: { enabled: false },
  },
  {
    name: '8. Shadow Ghost Field Injection on Support Ticket',
    collection: 'supportTickets/ticket_1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { id: 'ticket_1', uid: 'user_a', subject: 'Help', message: 'Check', type: 'support', status: 'open', ghostAdmin: true },
  },
  {
    name: '9. Oversized/Invalid Document ID Poisoning',
    collection: 'taskSubmissions/' + 'a'.repeat(160),
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { uid: 'user_a' },
  },
  {
    name: '10. Unverified Email Spoofing Admin Access',
    collection: 'adminLogs',
    operation: 'list',
    expectedResult: 'PERMISSION_DENIED',
    payload: { email_verified: false },
  },
  {
    name: '11. Backdated Timestamp Forgery',
    collection: 'taskSubmissions/sub_2',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    name: '12. User Withdrawal Status Hijack',
    collection: 'withdrawals/w_1',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: { status: 'paid' },
  },
];
