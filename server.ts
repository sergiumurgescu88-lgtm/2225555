import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  authenticateUser,
  bootstrapAdminAccount,
  findUserById,
  hasClaimedAdmin,
  isEnvAdminPasscodeConfigured,
  issueTokenPair,
  listAllUsers,
  registerUser,
  requestPasswordReset,
  resetPasswordWithToken,
  revokeToken,
  rotateRefreshSession,
  sanitizeUser,
  setUserRoleById,
  updateUserAccount,
  upsertOAuthUser,
  verifyAccessToken,
  verifyUserEmail,
} from './lib/authServer.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  buildProviderAuthorizeUrl,
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  exchangeOAuthCode,
  getSessionToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
  type OAuthProvider,
} from './lib/oauth.ts';
import { hasPermission } from './lib/rbac.ts';
import {
  cancelUserSubscription,
  createOrUpdateSubscription,
  getInvoiceById,
  getOrCreateSubscription,
  getStripeClient,
  handleStripeWebhookEvent,
  listInvoicesForSubscription,
  updateSubscriptionPaymentMethod,
} from './lib/stripe.ts';
import {
  dispatchInvoiceEmail,
  generateInvoicePdfBuffer,
} from './lib/invoice.ts';
import {
  getDunningRecord,
  retryDunningPayment,
  triggerPaymentFailure,
} from './lib/dunning.ts';
import {
  getAffiliateDashboard,
  requestAffiliatePayout,
  trackAffiliateReferral,
} from './lib/affiliate.ts';
import {
  affiliatePayoutSchema,
  affiliateTrackSchema,
  cancelSubscriptionSchema,
  checkoutPayloadSchema,
  dunningRetrySchema,
  updatePaymentMethodPayloadSchema,
} from './lib/billingValidation.ts';
import {
  dispatchMasterTradeSignal,
  getCopyTradingStats,
  getMasterTraderById,
  getTraderDashboardData,
  listMasterTraders,
  listTraderApplications,
  manageTraderFollower,
  registerCopyTradeBroadcaster,
  reviewTraderApplication,
  startCopyRelationship,
  stopCopyRelationship,
  submitTraderApplication,
  togglePauseCopyRelationship,
  updateCopyRelationshipSettings,
  updateTraderDashboardSettings,
} from './lib/copyTrading.ts';
import {
  dispatchMasterTradeSchema,
  manageFollowerSchema,
  pauseCopySchema,
  reviewApplicationSchema,
  startCopySchema,
  stopCopySchema,
  traderApplicationSchema,
  traderDashboardUpdateSchema,
  updateCopySettingsSchema,
} from './lib/copyTradingValidation.ts';

const app = express();
app.set('trust proxy', 1);

// Mount Stripe webhook BEFORE express.json() so signature verification receives exact raw bytes
app.post(
  '/api/webhooks/stripe',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    try {
      const signature =
        typeof req.headers['stripe-signature'] === 'string'
          ? req.headers['stripe-signature']
          : undefined;
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(JSON.stringify(req.body ?? {}));

      const result = await handleStripeWebhookEvent(rawBody, signature);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Webhook signature verification failed.',
      });
    }
  }
);

app.use(express.json());
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function isMutationOriginAllowed(req: Request): boolean {
  const origin = req.headers.origin;
  const fwdHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : undefined) || req.headers.host;

  if (!origin) {
    // Allow server-to-server / same-origin non-browser requests only if X-Requested-With is explicitly set
    return req.headers['x-requested-with'] === 'AurumDeskClient';
  }
  return isAllowedRequestOrigin(origin, fwdHost);
}

function getAuthenticatedUser(req: Request) {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : undefined;
  const cookieToken = req.cookies?.[ACCESS_TOKEN_COOKIE] as string | undefined;
  const token = bearerToken || cookieToken;
  if (!token) return null;

  const payload = verifyAccessToken(token);
  if (!payload) return null;
  return findUserById(payload.sub);
}

function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string
): void {
  res.cookie(ACCESS_TOKEN_COOKIE, accessToken, {
    ...BASE_COOKIE_OPTIONS,
    maxAge: 15 * 60 * 1000,
  });
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    ...BASE_COOKIE_OPTIONS,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_TOKEN_COOKIE, BASE_COOKIE_OPTIONS);
  res.clearCookie(REFRESH_TOKEN_COOKIE, BASE_COOKIE_OPTIONS);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
}

/* ============================================================================
 * Auth REST Routes (/api/auth/*)
 * ========================================================================== */

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email and password.' });
      return;
    }

    const result = await authenticateUser(parsed.data.email, parsed.data.password);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    res.json({
      user: result.user,
      token: result.accessToken,
      expiresIn: result.expiresIn,
    });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Authentication failed.',
    });
  }
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2).max(80),
  username: z.string().min(2).max(40),
  subscription: z.enum(['free', 'pro', 'elite']).default('free'),
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed. Password must be at least 8 characters.',
      });
      return;
    }

    const result = await registerUser(parsed.data);
    res.status(201).json({
      user: result.user,
      message: 'Verification code dispatched to your email.',
      verificationCodePreview: result.verificationCodePreview,
    });
  } catch (err) {
    res.status(409).json({
      error: err instanceof Error ? err.message : 'Registration failed.',
    });
  }
});

const verifySchema = z.object({
  email: z.string().email(),
  code: z.string().min(4).max(10),
});

app.post('/api/auth/verify-email', (req, res) => {
  try {
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and 6-digit code are required.' });
      return;
    }

    const result = verifyUserEmail(parsed.data.email, parsed.data.code);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    res.json({
      user: result.user,
      token: result.accessToken,
      expiresIn: result.expiresIn,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Verification failed.',
    });
  }
});

app.post('/api/auth/refresh', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE] as string | undefined;
  if (!refreshToken) {
    res.status(401).json({ error: 'No active refresh session.' });
    return;
  }

  const rotated = rotateRefreshSession(refreshToken);
  if (!rotated) {
    clearAuthCookies(res);
    res.status(401).json({ error: 'Refresh token expired or revoked.' });
    return;
  }

  setAuthCookies(res, rotated.accessToken, rotated.refreshToken);
  res.json({
    user: rotated.user,
    token: rotated.accessToken,
    expiresIn: rotated.expiresIn,
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const accessToken = req.cookies?.[ACCESS_TOKEN_COOKIE] as string | undefined;
  const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE] as string | undefined;
  const oauthSid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;

  revokeToken(accessToken);
  revokeToken(refreshToken);
  deleteSessionToken(oauthSid);
  clearAuthCookies(res);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email : '';
  if (!email.includes('@')) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const result = requestPasswordReset(email);
  res.json({
    ok: true,
    message: 'Check your email for password reset instructions.',
    resetTokenPreview: result.resetTokenPreview,
  });
});

app.post('/api/auth/reset-password', async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  const newPassword =
    typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!token || newPassword.length < 8) {
    res
      .status(400)
      .json({ error: 'Reset token and password (min 8 chars) are required.' });
    return;
  }

  try {
    await resetPasswordWithToken(token, newPassword);
    res.json({ ok: true, message: 'Password updated. You may now sign in.' });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to reset password.',
    });
  }
});

app.get('/api/auth/bootstrap-status', (_req, res) => {
  res.json({
    adminClaimed: hasClaimedAdmin(),
    passcodeRequired: isEnvAdminPasscodeConfigured(),
  });
});

app.post('/api/auth/bootstrap-admin', async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    name: z.string().min(2).max(80),
    password: z.string().min(8),
    passcode: z.string().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Valid admin email, name, and 8+ character password are required.',
    });
    return;
  }

  try {
    const result = await bootstrapAdminAccount(parsed.data);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    res.status(201).json({
      user: result.user,
      token: result.accessToken,
      expiresIn: result.expiresIn,
    });
  } catch (err) {
    res.status(403).json({
      error: err instanceof Error ? err.message : 'Admin setup denied.',
    });
  }
});

app.patch('/api/auth/me', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const schema = z.object({
    name: z.string().min(2).max(80).optional(),
    subscription: z.enum(['free', 'pro', 'elite']).optional(),
    avatar: z.string().url().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update payload.' });
    return;
  }

  const updated = updateUserAccount(user.id, parsed.data);
  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: updated });
});

/* ============================================================================
 * OAuth 2.0 Endpoints (Google + GitHub)
 * ========================================================================== */

app.get('/api/auth/url', (req, res) => {
  const rawProvider = req.query['provider'];
  const provider: OAuthProvider =
    rawProvider === 'google' ? 'google' : 'github';

  const { state, nonce } = createOAuthState(provider);
  const { url, missingEnv } = buildProviderAuthorizeUrl(provider, state);

  if (!url) {
    res.status(500).json({
      error: `${missingEnv} is not configured in Settings > Secrets.`,
    });
    return;
  }

  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_OPTIONS,
    maxAge: 10 * 60 * 1000,
  });
  res.json({ url });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error =
    typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code =
    typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state =
    typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

  const stateResult = consumeOAuthState(state, stateNonce);
  if (error || !code || !stateResult.valid || !stateResult.provider) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const profile = await exchangeOAuthCode(stateResult.provider, code);
    const userRecord = upsertOAuthUser({
      provider: profile.provider,
      email: profile.email,
      name: profile.name,
      avatar: profile.avatar,
    });

    const oauthSessionId = crypto.randomBytes(32).toString('hex');
    saveSessionToken(
      oauthSessionId,
      profile.accessToken,
      profile.provider,
      userRecord.id
    );

    const tokens = issueTokenPair(userRecord);
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    res.cookie(SESSION_COOKIE_NAME, oauthSessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'OAuth token exchange failed'));
  }
});

app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const refresh = req.cookies?.[REFRESH_TOKEN_COOKIE] as string | undefined;
  const oauthActive = Boolean(getSessionToken(sid));
  const rotated = !oauthActive && refresh ? rotateRefreshSession(refresh) : null;
  res.json({
    connected: oauthActive || Boolean(rotated),
  });
});

/* ============================================================================
 * RBAC Protected Admin Routes (/api/admin/users)
 * ========================================================================== */

app.get('/api/admin/users', (req, res) => {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!hasPermission(user.role, 'users:manage')) {
    res.status(403).json({ error: 'Administrator role required.' });
    return;
  }
  res.json({ users: listAllUsers() });
});

app.patch('/api/admin/users', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!hasPermission(user.role, 'users:manage')) {
    res.status(403).json({ error: 'Administrator role required.' });
    return;
  }

  const schema = z.object({
    userId: z.string().min(1),
    role: z.enum(['user', 'trader', 'admin']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid userId and role are required.' });
    return;
  }

  const updated = setUserRoleById(parsed.data.userId, parsed.data.role);
  if (!updated) {
    res.status(404).json({ error: 'Target user not found.' });
    return;
  }

  res.json({ user: updated });
});

/* ============================================================================
 * Subscription Billing, Invoice PDF, Dunning & Affiliate Routes
 * ========================================================================== */

function resolveBillingSubject(req: Request): {
  userId: string;
  email: string;
  name: string;
  isAuthenticated: boolean;
} {
  const user = getAuthenticatedUser(req);
  if (user) {
    return {
      userId: user.id,
      email: user.email,
      name: user.name,
      isAuthenticated: true,
    };
  }
  return {
    userId: 'preview_trader',
    email: 'dumdumkebab@gmail.com',
    name: 'Marcus Vance',
    isAuthenticated: false,
  };
}

app.get('/api/billing/overview', (req, res) => {
  const subject = resolveBillingSubject(req);
  const subscription = getOrCreateSubscription(
    subject.userId,
    subject.email,
    subject.name
  );
  const invoices = listInvoicesForSubscription(subscription.id);
  const dunning = getDunningRecord(
    subject.userId,
    subscription.customerId,
    subject.email
  );
  res.json({
    subscription,
    invoices,
    dunning,
    stripeConfigured: Boolean(getStripeClient()),
  });
});

app.post('/api/billing/checkout', async (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = checkoutPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error:
        'Invalid checkout submission. Ensure terms are accepted and card details are tokenized.',
    });
    return;
  }

  if (parsed.data.plan !== 'free' && !parsed.data.paymentMethod) {
    res.status(400).json({
      error: 'A tokenized payment method is required for paid plans.',
    });
    return;
  }

  const subject = resolveBillingSubject(req);
  const result = await createOrUpdateSubscription({
    userId: subject.userId,
    email: subject.email,
    name: parsed.data.paymentMethod?.cardholderName || subject.name,
    plan: parsed.data.plan,
    cycle: parsed.data.cycle,
    promoCode: parsed.data.promoCode,
    paymentMethod: parsed.data.paymentMethod,
  });

  const emailDispatch = await dispatchInvoiceEmail(result.invoice);
  const dunning = getDunningRecord(
    subject.userId,
    result.subscription.customerId,
    subject.email
  );

  res.status(201).json({
    subscription: result.subscription,
    invoice: result.invoice,
    invoices: listInvoicesForSubscription(result.subscription.id),
    dunning,
    emailDispatch,
  });
});

app.post('/api/billing/subscription/payment-method', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = updatePaymentMethodPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid tokenized payment method payload.',
    });
    return;
  }

  const subject = resolveBillingSubject(req);
  getOrCreateSubscription(subject.userId, subject.email, subject.name);
  const updated = updateSubscriptionPaymentMethod(
    subject.userId,
    parsed.data.paymentMethod
  );

  if (!updated) {
    res.status(404).json({ error: 'Subscription not found.' });
    return;
  }
  res.json({ subscription: updated });
});

app.post('/api/billing/subscription/cancel', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = cancelSubscriptionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please select a cancellation reason.' });
    return;
  }

  const subject = resolveBillingSubject(req);
  getOrCreateSubscription(subject.userId, subject.email, subject.name);
  const updated = cancelUserSubscription(subject.userId, parsed.data.reason);

  if (!updated) {
    res.status(404).json({ error: 'Subscription not found.' });
    return;
  }
  res.json({ subscription: updated });
});

app.get('/api/billing/invoices/:id/pdf', async (req, res) => {
  const subject = resolveBillingSubject(req);
  const subscription = getOrCreateSubscription(
    subject.userId,
    subject.email,
    subject.name
  );
  const invoice = getInvoiceById(req.params.id);
  if (!invoice || invoice.customerId !== subscription.customerId) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }

  try {
    const pdfBuffer = await generateInvoicePdfBuffer(invoice);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="AurumDesk-${invoice.invoiceNumber}.pdf"`
    );
    res.send(pdfBuffer);
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error ? err.message : 'Unable to generate invoice PDF.',
    });
  }
});

app.post('/api/billing/dunning/simulate-failure', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const subject = resolveBillingSubject(req);
  const sub = getOrCreateSubscription(subject.userId, subject.email, subject.name);
  const amountDue =
    sub.plan === 'elite'
      ? sub.cycle === 'yearly'
        ? 1430.4
        : 149
      : sub.plan === 'pro'
      ? sub.cycle === 'yearly'
        ? 470.4
        : 49
      : 49;

  const dunning = triggerPaymentFailure({
    userId: subject.userId,
    customerId: sub.customerId,
    email: subject.email,
    amountDue,
  });

  const refreshedSub = getOrCreateSubscription(
    subject.userId,
    subject.email,
    subject.name
  );
  res.json({ dunning, subscription: refreshedSub });
});

app.post('/api/billing/dunning/retry', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = dunningRetrySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid dunning retry request.' });
    return;
  }

  const subject = resolveBillingSubject(req);
  const sub = getOrCreateSubscription(subject.userId, subject.email, subject.name);
  getDunningRecord(subject.userId, sub.customerId, subject.email);

  const dunning = retryDunningPayment({
    userId: subject.userId,
    succeed: parsed.data.succeed ?? false,
  });

  const refreshedSub = getOrCreateSubscription(
    subject.userId,
    subject.email,
    subject.name
  );
  res.json({ dunning, subscription: refreshedSub });
});

app.get('/api/affiliate', (req, res) => {
  const subject = resolveBillingSubject(req);
  res.json(getAffiliateDashboard(subject.userId));
});

app.post('/api/affiliate/track', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = affiliateTrackSchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: 'Valid referral email and plan are required.' });
    return;
  }

  const subject = resolveBillingSubject(req);
  const updated = trackAffiliateReferral({
    userId: subject.userId,
    referredEmail: parsed.data.referredEmail,
    plan: parsed.data.plan,
  });
  res.status(201).json(updated);
});

app.post('/api/affiliate/payout', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = affiliatePayoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Valid payout method, destination, and amount are required.',
    });
    return;
  }

  const subject = resolveBillingSubject(req);
  try {
    const updated = requestAffiliatePayout({
      userId: subject.userId,
      method: parsed.data.method,
      destination: parsed.data.destination,
      amount: parsed.data.amount,
    });
    res.status(201).json(updated);
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error ? err.message : 'Unable to process payout request.',
    });
  }
});

/* ============================================================================
 * Copy Trading Engine, Trader Applications & Trader Dashboard Routes
 * ========================================================================== */

app.get('/api/copy-trading/traders', (_req, res) => {
  res.json({ traders: listMasterTraders() });
});

app.get('/api/copy-trading/traders/:id', (req, res) => {
  const trader = getMasterTraderById(req.params.id);
  if (!trader) {
    res.status(404).json({ error: 'Trader profile not found.' });
    return;
  }
  res.json({ trader });
});

app.get('/api/copy-trading/stats', (req, res) => {
  const subject = resolveBillingSubject(req);
  res.json(getCopyTradingStats(subject.userId));
});

app.post('/api/copy-trading/start', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = startCopySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Valid trader, account, subscription tier, and risk settings (0.1% - 2.0%) are required.',
    });
    return;
  }

  const subject = resolveBillingSubject(req);
  try {
    const result = startCopyRelationship({
      userId: subject.userId,
      email: subject.email,
      name: subject.name,
      masterTraderId: parsed.data.masterTraderId,
      accountId: parsed.data.accountId,
      tier: parsed.data.tier,
      settings: parsed.data.settings,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Unable to start copy trading subscription.',
    });
  }
});

app.post('/api/copy-trading/stop', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = stopCopySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid stop request payload.' });
    return;
  }

  const subject = resolveBillingSubject(req);
  try {
    const stats = stopCopyRelationship({
      userId: subject.userId,
      relationshipId: parsed.data.relationshipId,
      closeAllPositions: parsed.data.closeAllPositions,
    });
    res.json(stats);
  } catch (err) {
    res.status(404).json({
      error: err instanceof Error ? err.message : 'Relationship not found.',
    });
  }
});

app.post('/api/copy-trading/pause', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = pauseCopySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Relationship ID is required.' });
    return;
  }

  const subject = resolveBillingSubject(req);
  try {
    const stats = togglePauseCopyRelationship({
      userId: subject.userId,
      relationshipId: parsed.data.relationshipId,
    });
    res.json(stats);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to toggle pause.',
    });
  }
});

app.post('/api/copy-trading/settings', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = updateCopySettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Valid relationship ID and risk settings (0.1% - 2.0%) are required.',
    });
    return;
  }

  const subject = resolveBillingSubject(req);
  try {
    const stats = updateCopyRelationshipSettings({
      userId: subject.userId,
      relationshipId: parsed.data.relationshipId,
      settings: parsed.data.settings,
    });
    res.json(stats);
  } catch (err) {
    res.status(404).json({
      error: err instanceof Error ? err.message : 'Unable to update copy settings.',
    });
  }
});

app.post('/api/copy-trading/dispatch-master-trade', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = dispatchMasterTradeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid master signal payload.' });
    return;
  }

  const subject = resolveBillingSubject(req);
  try {
    const stats = dispatchMasterTradeSignal({
      userId: subject.userId,
      ...parsed.data,
    });
    res.json(stats);
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error ? err.message : 'Unable to execute master signal.',
    });
  }
});

app.get('/api/traders/apply', (_req, res) => {
  res.json({ applications: listTraderApplications() });
});

app.post('/api/traders/apply', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = traderApplicationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Complete all trader application steps and accept the agreement.',
    });
    return;
  }

  const subject = resolveBillingSubject(req);
  const application = submitTraderApplication(subject.userId, parsed.data);
  res.status(201).json({
    application,
    applications: listTraderApplications(),
  });
});

app.patch('/api/traders/apply', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const authUser = getAuthenticatedUser(req);
  if (!authUser || !hasPermission(authUser.role, 'users:manage')) {
    res.status(403).json({
      error: 'Administrator role required to approve or reject trader applications.',
    });
    return;
  }

  const parsed = reviewApplicationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid review payload.' });
    return;
  }

  try {
    const application = reviewTraderApplication(parsed.data);
    res.json({
      application,
      applications: listTraderApplications(),
    });
  } catch (err) {
    res.status(404).json({
      error: err instanceof Error ? err.message : 'Application not found.',
    });
  }
});

app.get('/api/trader-dashboard', (req, res) => {
  const traderId =
    typeof req.query['traderId'] === 'string'
      ? req.query['traderId']
      : 'elena-rostova';
  res.json(getTraderDashboardData(traderId));
});

app.patch('/api/trader-dashboard', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = traderDashboardUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid trader desk update payload.' });
    return;
  }

  const traderId =
    typeof req.query['traderId'] === 'string'
      ? req.query['traderId']
      : 'elena-rostova';
  res.json(
    updateTraderDashboardSettings({
      traderId,
      ...parsed.data,
    })
  );
});

app.post('/api/trader-dashboard/followers', (req, res) => {
  if (!isMutationOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }

  const parsed = manageFollowerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid follower moderation request.' });
    return;
  }

  const traderId =
    typeof req.query['traderId'] === 'string'
      ? req.query['traderId']
      : 'elena-rostova';
  res.json(
    manageTraderFollower({
      traderId,
      ...parsed.data,
    })
  );
});

/* ============================================================================
 * Vite Middleware (Dev) or Static Assets (Prod) + WebSocket Server on Port 3000
 * ========================================================================== */

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/copy-trading',
  });

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'copy_trade:connected',
        timestamp: new Date().toISOString(),
      })
    );
  });

  registerCopyTradeBroadcaster((event) => {
    const serialized = JSON.stringify(event);
    wss.clients.forEach((client) => {
      if (client.readyState === 1) {
        client.send(serialized);
      }
    });
  });

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
