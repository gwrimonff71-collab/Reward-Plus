import {
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import { auth } from './firebase';
import type { TransactionItem, UserProfile, WithdrawalRequest } from './types';
import { formatTimestamp } from './validation';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

const workspaceProvider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => workspaceProvider.addScope(scope));
workspaceProvider.setCustomParameters({ prompt: 'consent' });

// In-memory access token cache only (never localStorage or sessionStorage)
let isSigningIn = false;
let cachedWorkspaceAccessToken: string | null = null;

export function initWorkspaceAuthListener(
  onSignedIn?: (user: User, hasWorkspaceToken: boolean) => void,
  onSignedOut?: () => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (!isSigningIn && !cachedWorkspaceAccessToken) {
        cachedWorkspaceAccessToken = null;
      }
      onSignedIn?.(user, Boolean(cachedWorkspaceAccessToken));
    } else {
      cachedWorkspaceAccessToken = null;
      onSignedOut?.();
    }
  });
}

export async function signInWithGoogleWorkspace(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, workspaceProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Workspace access token.');
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedWorkspaceAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

export async function exportEarningsToGoogleSheets(
  profile: UserProfile,
  transactions: TransactionItem[],
  withdrawals: WithdrawalRequest[],
  accessToken: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; sheetTitle: string }> {
  const title = `CashOrbit Earnings Ledger - ${new Date().toISOString().slice(0, 10)}`;

  // 1. Create a new spreadsheet
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: 'Earnings Ledger' } }, { properties: { title: 'Withdrawals' } }],
    }),
  });
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Google Sheets creation failed (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  // Never hardcode "Sheet1": inspect actual returned tab titles
  const ledgerTab = created.sheets?.[0]?.properties?.title || 'Earnings Ledger';
  const withdrawTab = created.sheets?.[1]?.properties?.title || 'Withdrawals';

  const ledgerRows: (string | number)[][] = [
    ['CashOrbit Account Summary', profile.displayName, profile.email, `UID: ${profile.uid}`],
    ['Available Coins', profile.availableCoins, 'Lifetime Coins', profile.lifetimeCoins, 'Redeemed Coins', profile.redeemedCoins],
    [],
    ['Transaction ID', 'Type', 'Coins', 'Status', 'Related ID', 'Note', 'Date'],
    ...transactions.map((t) => [
      t.id,
      t.type,
      t.coinAmount,
      t.status,
      t.relatedId || '-',
      t.note || '-',
      formatTimestamp(t.createdAt),
    ]),
  ];

  const withdrawalRows: (string | number)[][] = [
    ['Withdrawal ID', 'Method', 'Account', 'Coins', 'Net Cash', 'Status', 'Reference', 'Date'],
    ...withdrawals.map((w) => [
      w.id,
      w.methodName,
      w.accountDetailsMasked,
      w.coinAmount,
      `${w.currencySymbol}${w.netCashAmount.toFixed(2)}`,
      w.status,
      w.paymentReference || '-',
      formatTimestamp(w.createdAt),
    ]),
  ];

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: `'${ledgerTab}'!A1`, values: ledgerRows },
          { range: `'${withdrawTab}'!A1`, values: withdrawalRows },
        ],
      }),
    }
  );

  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`Google Sheets write failed (${batchRes.status}): ${errText}`);
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitle: title,
  };
}
