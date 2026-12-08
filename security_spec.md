# Security Specification & Threat Model — CashOrbit & APK NOVA

## 1. Data Invariants
1. **Balance Integrity**: A user (`users/{uid}`) can NEVER modify `availableCoins`, `pendingCoins`, `lifetimeCoins`, `redeemedCoins`, `todayCoins`, `todayTasksCount`, `status`, or `suspiciousFlags` via client writes.
2. **Immutable Ledger (`transactions`)**: Once created, no transaction document can ever be modified or deleted by any client (even admins cannot delete or alter historical ledger entries).
3. **Immutable Audit Trail (`adminLogs`)**: Admin activity logs are append-only by verified admins and cannot be modified or deleted.
4. **Privilege Separation (`admins`)**: Ordinary users can NEVER create, update, or list `admins` documents. Only verified admins (or the verified bootstrapped project owner during initial claim) can manage `admins`.
5. **PII & Owner Isolation**: Users can only read/list their own `users/{uid}`, `taskSubmissions`, `surveySessions`, `rewardAdSessions`, `appDownloads`, `transactions`, `withdrawals`, `supportTickets`, and notifications targeted to their `uid` or `'all'`.
6. **Workflow Terminal State Locking**: Once `taskSubmissions`, `surveySessions`, `rewardAdSessions`, or `withdrawals` reach a terminal state (`approved`, `paid`, `rejected`, `verified`), ordinary users cannot mutate them.
7. **Server Timestamps**: All `createdAt` and `updatedAt` fields on user-created documents must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Credit Coins**: Authenticated user updates `users/{myUid}` with `{ availableCoins: 999999 }`. -> Expect `PERMISSION_DENIED`.
2. **Self-Promote to Admin**: Authenticated user creates `admins/{myUid}` with `{ role: 'super_admin', active: true }`. -> Expect `PERMISSION_DENIED`.
3. **Read Another User's PII**: User A reads `users/{userB}` or lists `withdrawals` where `uid == userB`. -> Expect `PERMISSION_DENIED`.
4. **Fake Ledger Credit**: User creates `transactions/{txId}` with `{ uid: myUid, type: 'task_reward', coinAmount: 5000 }`. -> Expect `PERMISSION_DENIED`.
5. **Self-Approve Task Proof**: User updates `taskSubmissions/{subId}` setting `{ status: 'approved' }`. -> Expect `PERMISSION_DENIED`.
6. **Self-Verify Survey Session**: User updates `surveySessions/{sessionId}` setting `{ status: 'verified' }`. -> Expect `PERMISSION_DENIED`.
7. **Modify Ad Config**: Non-admin user updates `adSettings/banner_home` with `{ enabled: false }`. -> Expect `PERMISSION_DENIED`.
8. **Shadow Field Injection**: User creates `supportTickets/{id}` with extra ghost field `{ isAdminResolved: true }`. -> Expect `PERMISSION_DENIED`.
9. **ID Poisoning**: User creates `taskSubmissions/{200-char-string}` or invalid chars `../admin`. -> Expect `PERMISSION_DENIED`.
10. **Email Spoofing**: Unverified token (`email_verified: false`) matching admin email attempts to read `adminLogs`. -> Expect `PERMISSION_DENIED`.
11. **Timestamp Forgery**: User creates `taskSubmissions/{id}` with backdated `createdAt`. -> Expect `PERMISSION_DENIED`.
12. **Withdrawal Status Hijack**: User updates `withdrawals/{wId}` setting `{ status: 'paid' }`. -> Expect `PERMISSION_DENIED`.
