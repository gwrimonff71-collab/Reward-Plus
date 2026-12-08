export type UserStatus = 'active' | 'suspended' | 'deletion_requested';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  status: UserStatus;
  availableCoins: number;
  pendingCoins: number;
  lifetimeCoins: number;
  redeemedCoins: number;
  todayCoins: number;
  todayTasksCount: number;
  lastActiveDate?: string;
  language?: 'en' | 'bn';
  notificationsEnabled?: boolean;
  suspiciousFlags?: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export type AdminRole = 'super_admin' | 'moderator' | 'finance_admin';

export interface AdminUser {
  uid: string;
  email: string;
  displayName?: string;
  role: AdminRole;
  active: boolean;
  createdAt: unknown;
}

export type TaskCategory = 'website' | 'reading' | 'promotional' | 'app_discovery' | 'daily' | 'custom';
export type TaskVerificationMethod = 'screenshot_proof' | 'link_proof' | 'manual_review' | 'verified_callback';
export type TaskStatus = 'active' | 'paused' | 'archived';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  instructions: string;
  category: TaskCategory;
  rewardCoins: number;
  verificationMethod: TaskVerificationMethod;
  requiredProof?: string;
  targetUrl?: string;
  maxCompletions: number;
  completedCount: number;
  startDate?: string;
  deadline?: string;
  status: TaskStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface TaskSubmission {
  id: string;
  taskId: string;
  taskTitle: string;
  uid: string;
  userEmail?: string;
  proofText?: string;
  proofImageUrl?: string;
  rewardCoins: number;
  status: SubmissionStatus;
  rejectionReason?: string;
  reviewedBy?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export type SurveyStatus = 'active' | 'paused' | 'expired' | 'archived';

export interface SurveyItem {
  id: string;
  title: string;
  description: string;
  provider: string;
  surveyUrl: string;
  estimatedMinutes: number;
  rewardCoins: number;
  eligibility?: string;
  verificationMode: 'server_callback' | 'provider_api';
  maxCompletions: number;
  completedCount: number;
  pendingCount?: number;
  rejectedCount?: number;
  expiresAt?: string;
  status: SurveyStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export type SurveySessionStatus = 'initiated' | 'pending_verification' | 'verified' | 'rejected' | 'expired';

export interface SurveySession {
  id: string;
  surveyId: string;
  surveyTitle: string;
  uid: string;
  transactionId: string;
  rewardCoins: number;
  status: SurveySessionStatus;
  providerMessage?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AppListing {
  id: string;
  appName: string;
  packageName: string;
  category: string;
  description: string;
  version: string;
  fileSizeBytes: number;
  iconUrl?: string;
  apkDownloadUrl: string;
  rewardCoins: number;
  verificationMethod: 'none' | 'attribution_callback' | 'admin_verified';
  downloadCount: number;
  status: 'published' | 'unpublished' | 'suspended';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AppDownloadEvent {
  id: string;
  appId: string;
  appName?: string;
  uid: string;
  attributionStatus: 'started' | 'verified' | 'none';
  createdAt: unknown;
}

export type AdFormat = 'banner' | 'native' | 'interstitial' | 'app_open' | 'rewarded';

export interface AdPlacement {
  id: string;
  provider: string;
  format: AdFormat;
  placementName: string;
  adUnitId?: string;
  enabled: boolean;
  testMode: boolean;
  frequencyCapPerHour: number;
  minCooldownSeconds: number;
  dailyRewardLimit: number;
  rewardCoins: number;
  isIncentivizedApproved: boolean;
  updatedAt: unknown;
}

export interface RewardAdSession {
  id: string;
  placementId: string;
  uid: string;
  transactionId: string;
  rewardCoins: number;
  status: 'initiated' | 'verified' | 'unavailable' | 'rejected';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface RewardSettings {
  coinsPerUnit: number;
  currencySymbol: string;
  currencyCode: string;
  unitCashValue: number;
  minWithdrawalCoins: number;
  maxWithdrawalCoins: number;
  dailyEarningLimitCoins: number;
  dailyWithdrawalLimitCount: number;
  maxTaskRewardCoins?: number;
  maxSurveyRewardCoins?: number;
  rewardExpirationDays?: number;
  updatedAt: unknown;
}

export interface PayoutMethod {
  id: string;
  name: string;
  minCoins: number;
  maxCoins: number;
  processingFeePercent: number;
  accountLabel: string;
  accountPlaceholder?: string;
  enabled: boolean;
  updatedAt: unknown;
}

export type TransactionType =
  | 'task_reward'
  | 'survey_reward'
  | 'app_reward'
  | 'rewarded_ad'
  | 'withdrawal_reserve'
  | 'withdrawal_refund'
  | 'admin_credit'
  | 'admin_debit';

export interface TransactionItem {
  id: string;
  uid: string;
  type: TransactionType;
  coinAmount: number;
  status: 'verified' | 'pending' | 'reversed';
  relatedId?: string;
  note?: string;
  createdAt: unknown;
}

export type WithdrawalStatus = 'pending' | 'approved' | 'paid' | 'rejected';

export interface WithdrawalRequest {
  id: string;
  uid: string;
  userName: string;
  methodId: string;
  methodName: string;
  accountDetailsMasked: string;
  accountDetailsHash?: string;
  coinAmount: number;
  grossCashAmount: number;
  feeCashAmount: number;
  netCashAmount: number;
  currencySymbol: string;
  status: WithdrawalStatus;
  paymentReference?: string;
  adminNote?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export type NotificationCategory = 'task' | 'survey' | 'reward' | 'withdrawal' | 'announcement' | 'maintenance';

export interface NotificationItem {
  id: string;
  targetUid: string;
  category: NotificationCategory;
  title: string;
  message: string;
  readBy?: string[];
  isRead: boolean;
  scheduledFor?: string;
  createdAt: unknown;
}

export interface SupportTicket {
  id: string;
  uid: string;
  userEmail?: string;
  subject: string;
  message: string;
  type: 'support' | 'account_deletion';
  status: 'open' | 'in_review' | 'resolved';
  adminReply?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AppConfig {
  appName: string;
  logoUrl?: string;
  supportEmail: string;
  privacyPolicyUrl?: string;
  termsUrl?: string;
  maintenanceMode: boolean;
  maintenanceMessage?: string;
  minAppVersion: string;
  publicAnnouncement?: string;
  features?: {
    surveysEnabled?: boolean;
    tasksEnabled?: boolean;
    appsEnabled?: boolean;
    withdrawalsEnabled?: boolean;
    googleSyncEnabled?: boolean;
  };
  updatedAt: unknown;
}

export interface AdminLog {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  previousValue?: string;
  updatedValue?: string;
  reason?: string;
  result: 'success' | 'failed';
  createdAt: unknown;
}
