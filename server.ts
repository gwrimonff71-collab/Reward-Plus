import express, { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

const PORT = 3000;

// Initialize firebase-admin strictly for verifyIdToken() (needs no IAM per admin-sdk guide)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

// In-memory rate limiter for security-sensitive validation routes
const rateLimits = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateLimits.get(key);
  if (!entry || entry.resetAt < now) {
    rateLimits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

interface AuthenticatedRequest extends Request {
  decodedToken?: {
    uid: string;
    email?: string;
    email_verified?: boolean;
  };
}

async function requireFirebaseAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  const idToken = header.slice('Bearer '.length).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.decodedToken = {
      uid: decoded.uid,
      email: decoded.email,
      email_verified: decoded.email_verified,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'CashOrbit & APK NOVA API' });
  });

  // Server-side validation & cryptographic session ID generator for surveys & rewarded ads
  app.post('/api/sessions/create', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.decodedToken!.uid;
    if (!req.decodedToken?.email_verified) {
      res.status(403).json({ error: 'Email verification is required before starting earning sessions.' });
      return;
    }
    if (!checkRateLimit(`session_${uid}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many session requests. Please wait a minute.' });
      return;
    }

    const { kind, targetId } = req.body as { kind?: 'survey' | 'rewarded_ad'; targetId?: string };
    if (!kind || !['survey', 'rewarded_ad'].includes(kind) || !targetId || !/^[a-zA-Z0-9_\-]{1,128}$/.test(targetId)) {
      res.status(400).json({ error: 'Invalid session payload.' });
      return;
    }

    const transactionId = `tx_${kind}_${crypto.randomBytes(10).toString('hex')}`;
    const signingSecret =
      (kind === 'rewarded_ad'
        ? process.env.REWARD_AD_CALLBACK_SECRET
        : process.env.SURVEY_CALLBACK_SECRET) || crypto.randomBytes(16).toString('hex');
    const signature = crypto
      .createHmac('sha256', signingSecret)
      .update(`${uid}:${targetId}:${transactionId}`)
      .digest('hex')
      .slice(0, 24);

    res.json({
      transactionId,
      verificationDigest: signature,
      issuedAt: new Date().toISOString(),
    });
  });

  // Server-side withdrawal calculation, account masking & validation
  app.post('/api/withdrawals/validate', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.decodedToken!.uid;
    if (!req.decodedToken?.email_verified) {
      res.status(403).json({ error: 'Verify your email before requesting a withdrawal.' });
      return;
    }
    if (!checkRateLimit(`withdraw_${uid}`, 5, 60_000)) {
      res.status(429).json({ error: 'Withdrawal rate limit reached. Try again shortly.' });
      return;
    }

    const {
      coinAmount,
      availableCoins,
      minCoins,
      maxCoins,
      coinsPerUnit,
      unitCashValue,
      processingFeePercent,
      accountDetails,
    } = req.body as Record<string, unknown>;

    const coins = Number(coinAmount);
    const balance = Number(availableCoins);
    const min = Number(minCoins);
    const max = Number(maxCoins);
    const perUnit = Number(coinsPerUnit);
    const unitCash = Number(unitCashValue);
    const feePct = Number(processingFeePercent || 0);
    const account = typeof accountDetails === 'string' ? accountDetails.trim() : '';

    if (!Number.isInteger(coins) || coins <= 0) {
      res.status(400).json({ error: 'Coin amount must be a positive whole number.' });
      return;
    }
    if (coins < min || coins > max) {
      res.status(400).json({ error: `Withdrawal must be between ${min} and ${max} coins.` });
      return;
    }
    if (coins > balance) {
      res.status(400).json({ error: 'Insufficient available coin balance.' });
      return;
    }
    if (account.length < 5 || account.length > 120) {
      res.status(400).json({ error: 'Enter valid payout account details.' });
      return;
    }
    if (perUnit <= 0 || unitCash <= 0 || feePct < 0 || feePct > 50) {
      res.status(400).json({ error: 'Invalid reward settings configuration.' });
      return;
    }

    const grossCash = Number(((coins / perUnit) * unitCash).toFixed(2));
    const feeCash = Number(((grossCash * feePct) / 100).toFixed(2));
    const netCash = Number((grossCash - feeCash).toFixed(2));

    if (netCash <= 0) {
      res.status(400).json({ error: 'Net payable cash must be greater than zero.' });
      return;
    }

    const accountHash = crypto.createHash('sha256').update(account).digest('hex').slice(0, 32);
    const masked =
      account.length <= 4
        ? '****'
        : `${account.slice(0, 3)}****${account.slice(-3)}`;

    res.json({
      valid: true,
      withdrawalId: `wd_${crypto.randomBytes(8).toString('hex')}`,
      grossCashAmount: grossCash,
      feeCashAmount: feeCash,
      netCashAmount: netCash,
      accountDetailsMasked: masked,
      accountDetailsHash: accountHash,
    });
  });

  // Verify third-party HMAC callback signature (surveys & rewarded ads)
  app.post('/api/callbacks/verify-signature', (req, res) => {
    const kind = req.header('x-callback-kind') === 'rewarded_ad' ? 'rewarded_ad' : 'survey';
    const secret =
      kind === 'rewarded_ad'
        ? process.env.REWARD_AD_CALLBACK_SECRET
        : process.env.SURVEY_CALLBACK_SECRET;
    const signature = req.header('x-provider-signature') || '';
    if (!secret) {
      res.status(503).json({
        verified: false,
        error: `${kind === 'rewarded_ad' ? 'Rewarded ad' : 'Survey'} callback secret is not configured in server environment.`,
      });
      return;
    }
    const raw = JSON.stringify(req.body ?? {});
    const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    const isMatch =
      signature.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
    res.status(isMatch ? 200 : 401).json({ verified: isMatch, kind });
  });

  app.post('/api/callbacks/verify-rewarded-ad', (req, res) => {
    const secret = process.env.REWARD_AD_CALLBACK_SECRET;
    const signature = req.header('x-admob-signature') || req.header('x-provider-signature') || '';
    if (!secret) {
      res.status(503).json({
        verified: false,
        error: 'Rewarded ad callback secret is not configured in server environment.',
      });
      return;
    }
    const raw = JSON.stringify(req.body ?? {});
    const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    const isMatch =
      signature.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
    res.status(isMatch ? 200 : 401).json({ verified: isMatch });
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    const stripViteClient = (html: string) =>
      html.replace(/<script\s+type="module"\s+src="\/@vite\/client"><\/script>\s*/gi, '');

    app.get(['/admin', '/admin/', '/admin.html'], async (req, res, next) => {
      try {
        const htmlPath = path.resolve(process.cwd(), 'admin.html');
        let html = fs.readFileSync(htmlPath, 'utf-8');
        html = stripViteClient(await vite.transformIndexHtml(req.originalUrl, html));
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });

    app.get('*', async (req, res, next) => {
      try {
        const htmlPath = path.resolve(process.cwd(), 'index.html');
        let html = fs.readFileSync(htmlPath, 'utf-8');
        html = stripViteClient(await vite.transformIndexHtml(req.originalUrl, html));
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(['/admin', '/admin/', '/admin.html'], (_req, res) => {
      res.sendFile(path.join(distDir, 'admin.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CashOrbit & APK NOVA server listening on http://localhost:${PORT}`);
  });
}

startServer();
