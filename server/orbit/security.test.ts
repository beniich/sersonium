import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createAppServer } from '../server';
import { hashPassword, verifyPassword } from './services/password';
import {
  issueAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  verifyAccessToken,
} from './services/jwt';
import { flushStore, resetMemoryCacheForTests, withStoreTransaction } from './store';
import { closeKvStore } from './services/redisStore';

const STORE_FILE = path.resolve(process.cwd(), 'data/orchestrator-store.json');

test('password service hashes and verifies passwords with scrypt + timingSafeEqual', async () => {
  const hash = await hashPassword('SensoriumProd#2026');
  assert.ok(hash.includes(':'));
  assert.equal(await verifyPassword('SensoriumProd#2026', hash), true);
  assert.equal(await verifyPassword('WrongPassword!', hash), false);
  assert.equal(await verifyPassword('anything', null), false);
});

test('JWT access tokens and single-use refresh token rotation detect reuse', async () => {
  const access = issueAccessToken({
    id: 'usr-test-1',
    name: 'Alice Owner',
    tenantId: 'org-test-1',
    role: 'Owner',
    email: 'owner@sensorium.test',
  });
  const payload = verifyAccessToken(access);
  assert.ok(payload);
  assert.equal(payload.sub, 'usr-test-1');
  assert.equal(payload.tenantId, 'org-test-1');
  assert.equal(verifyAccessToken(`${access}tamper`), null);

  const { refreshToken } = await issueRefreshToken('usr-test-1', 'org-test-1');
  const firstRotate = await rotateRefreshToken(refreshToken);
  assert.equal(firstRotate.ok, true);
  if (!firstRotate.ok) return;

  // Reusing the already-rotated refresh token must fail and revoke family
  const reuseAttempt = await rotateRefreshToken(refreshToken);
  assert.equal(reuseAttempt.ok, false);
  if (!reuseAttempt.ok) {
    assert.equal(reuseAttempt.reason, 'reused');
  }

  // Subsequent rotation on nextRefreshToken must also fail due to family revocation
  const afterRevoke = await rotateRefreshToken(firstRotate.nextRefreshToken);
  assert.equal(afterRevoke.ok, false);
});

test('End-to-end production security, multi-tenant IAM, PayPal checkout, webhook idempotency & fail-closed quota gates', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  resetMemoryCacheForTests();

  const app = await createAppServer({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated mutation is blocked (401)
    const unauthRes = await fetch(`${baseUrl}/api/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupId: 'research', name: 'Blocked' }),
    });
    assert.equal(unauthRes.status, 401);

    // 2. Register Owner A in Org A (FREE plan)
    const regARes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice Owner',
        email: 'alice@orga.test',
        password: 'Password!123',
        organizationName: 'Org Alpha',
      }),
    });
    assert.equal(regARes.status, 201);
    const regAData = (await regARes.json()) as {
      accessToken: string;
      refreshToken: string;
      csrfToken: string;
      user: { id: string; role: string };
      organization: { id: string; planCode: string; quotaLimit: number };
    };
    assert.equal(regAData.user.role, 'Owner');
    assert.equal(regAData.organization.planCode, 'FREE');
    assert.equal(regAData.organization.quotaLimit, 10000);

    // Duplicate email rejected with 409
    const dupRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice Clone',
        email: 'alice@orga.test',
        password: 'Password!123',
        organizationName: 'Org Clone',
      }),
    });
    assert.equal(dupRes.status, 409);

    // Login check (valid + invalid)
    const badLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@orga.test', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@orga.test', password: 'Password!123' }),
    });
    assert.equal(goodLogin.status, 200);

    // 3. CSRF middleware enforces header on mutations
    const missingCsrf = await fetch(`${baseUrl}/api/v1/iam/invitations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Bob', email: 'bob@orga.test', role: 'Operator' }),
    });
    assert.equal(missingCsrf.status, 403);

    // Invite Bob with valid CSRF token (seat 2 of 2 in FREE plan)
    const inviteBob = await fetch(`${baseUrl}/api/v1/iam/invitations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'x-csrf-token': regAData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Bob Op', email: 'bob@orga.test', role: 'Operator' }),
    });
    assert.equal(inviteBob.status, 201);
    const inviteData = (await inviteBob.json()) as { invitationToken: string };
    assert.ok(inviteData.invitationToken.length > 10);

    // 3rd user invite exceeds FREE maxUsers=2 -> 402
    const inviteThird = await fetch(`${baseUrl}/api/v1/iam/invitations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'x-csrf-token': regAData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Charlie', email: 'charlie@orga.test', role: 'Viewer' }),
    });
    assert.equal(inviteThird.status, 402);

    // Email mismatch with invitation token -> 403
    const mismatchJoin = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Impostor',
        email: 'impostor@orga.test',
        password: 'Password!123',
        organizationName: '',
        invitationToken: inviteData.invitationToken,
      }),
    });
    assert.equal(mismatchJoin.status, 403);

    // Valid invitation join -> 201, Operator in Org Alpha
    const bobJoin = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bob Op',
        email: 'bob@orga.test',
        password: 'Password!123',
        organizationName: '',
        invitationToken: inviteData.invitationToken,
      }),
    });
    assert.equal(bobJoin.status, 201);
    const bobData = (await bobJoin.json()) as {
      accessToken: string;
      csrfToken: string;
      user: { role: string };
      organization: { id: string };
    };
    assert.equal(bobData.organization.id, regAData.organization.id);
    assert.equal(bobData.user.role, 'Operator');

    // Operator cannot create IAM invitations or billing mutations (403 RBAC)
    const bobInvite = await fetch(`${baseUrl}/api/v1/iam/invitations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bobData.accessToken}`,
        'x-csrf-token': bobData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Eve', email: 'eve@orga.test', role: 'Viewer' }),
    });
    assert.equal(bobInvite.status, 403);

    const bobCreateOrder = await fetch(`${baseUrl}/api/v1/paypal/create-order`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bobData.accessToken}`,
        'x-csrf-token': bobData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ planCode: 'PRO', cycle: 'monthly' }),
    });
    assert.equal(bobCreateOrder.status, 403);

    const bobCancelSub = await fetch(`${baseUrl}/api/v1/bridge/cancel-subscription`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bobData.accessToken}`,
        'x-csrf-token': bobData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(bobCancelSub.status, 403);

    // 4. Pass 10 Jours single-use test
    const trial1 = await fetch(`${baseUrl}/api/v1/bridge/activate-trial`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'x-csrf-token': regAData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(trial1.status, 200);
    const trial2 = await fetch(`${baseUrl}/api/v1/bridge/activate-trial`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'x-csrf-token': regAData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(trial2.status, 409);

    // 5. PayPal create-order + capture-order + cross-tenant protection
    const orderRes = await fetch(`${baseUrl}/api/v1/paypal/create-order`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'x-csrf-token': regAData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ planCode: 'PRO', cycle: 'monthly' }),
    });
    assert.equal(orderRes.status, 201);
    const orderData = (await orderRes.json()) as { orderId: string; amountEur: number };
    assert.equal(orderData.amountEur, 299);

    // Register Org B to verify tenant isolation on PayPal capture & IAM
    const regBRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Xavier Beta',
        email: 'xavier@orgb.test',
        password: 'Password!123',
        organizationName: 'Org Beta',
      }),
    });
    assert.equal(regBRes.status, 201);
    const regBData = (await regBRes.json()) as {
      accessToken: string;
      csrfToken: string;
    };

    const crossCapture = await fetch(`${baseUrl}/api/v1/paypal/capture-order`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regBData.accessToken}`,
        'x-csrf-token': regBData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orderId: orderData.orderId }),
    });
    assert.equal(crossCapture.status, 404);

    // Org A captures its own PayPal order -> upgrades to PRO & records invoice
    const captureRes = await fetch(`${baseUrl}/api/v1/paypal/capture-order`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'x-csrf-token': regAData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orderId: orderData.orderId }),
    });
    assert.equal(captureRes.status, 200);
    const captureData = (await captureRes.json()) as {
      organization: { planCode: string; subscriptionStatus: string };
    };
    assert.equal(captureData.organization.planCode, 'PRO');
    assert.equal(captureData.organization.subscriptionStatus, 'active');

    // Re-capturing the same orderId is idempotent and does not duplicate invoices
    const duplicateCapture = await fetch(`${baseUrl}/api/v1/paypal/capture-order`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'x-csrf-token': regAData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orderId: orderData.orderId }),
    });
    assert.equal(duplicateCapture.status, 200);
    const dupCaptureData = (await duplicateCapture.json()) as { alreadyCaptured?: boolean };
    assert.equal(dupCaptureData.alreadyCaptured, true);

    const summaryRes = await fetch(`${baseUrl}/api/v1/manage/billing/summary`, {
      headers: { Authorization: `Bearer ${regAData.accessToken}` },
    });
    assert.equal(summaryRes.status, 200);
    const summaryData = (await summaryRes.json()) as { invoices: { amountEur: number }[] };
    assert.equal(summaryData.invoices.length, 1);
    assert.equal(summaryData.invoices[0].amountEur, 299);

    // 6. Quota gate & Webhook idempotency + fail-closed status
    const wh1 = await fetch(`${baseUrl}/webhooks/paypal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'WH-EVT-001',
        event_type: 'PAYMENT.SALE.DENIED',
        resource: { custom_id: regAData.organization.id },
      }),
    });
    assert.equal(wh1.status, 200);
    const wh1Data = (await wh1.json()) as { duplicate: boolean };
    assert.equal(wh1Data.duplicate, false);

    // Duplicate webhook event is idempotent
    const wh2 = await fetch(`${baseUrl}/webhooks/paypal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'WH-EVT-001',
        event_type: 'PAYMENT.SALE.DENIED',
        resource: { custom_id: regAData.organization.id },
      }),
    });
    assert.equal(wh2.status, 200);
    const wh2Data = (await wh2.json()) as { duplicate: boolean };
    assert.equal(wh2Data.duplicate, true);

    // Org A is now past_due -> agent run must fail closed with 402
    const blockedRun = await fetch(`${baseUrl}/api/agents/r1/run`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'x-csrf-token': regAData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Run test' }),
    });
    assert.equal(blockedRun.status, 402);

    // Org B with exhausted quota also gets 402 QUOTA_EXCEEDED
    await withStoreTransaction((state) => {
      const orgB = state.organizations.find((o) => o.name === 'Org Beta');
      if (orgB) {
        orgB.quotaUsed = orgB.quotaLimit;
      }
    });
    const quotaRun = await fetch(`${baseUrl}/api/agents/r1/run`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regBData.accessToken}`,
        'x-csrf-token': regBData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Run test' }),
    });
    assert.equal(quotaRun.status, 402);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeKvStore();
    await flushStore();
    resetMemoryCacheForTests();
    if (originalRaw === null) {
      await fs.rm(STORE_FILE, { force: true });
    } else {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    }
  }
});

test('GET /api/state enforces authentication and active/trialing subscription before exposing data', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  resetMemoryCacheForTests();

  const app = await createAppServer({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated /api/state returns 401
    const anonRes = await fetch(`${baseUrl}/api/state`);
    assert.equal(anonRes.status, 401);

    // 2. Register with requireSubscription: true -> pending status
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Pending Owner',
        email: 'pending@sensorium.test',
        password: 'Password!123',
        organizationName: 'Pending Corp',
        requireSubscription: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = (await regRes.json()) as {
      accessToken: string;
      csrfToken: string;
      organization: { id: string; subscriptionStatus: string; quotaLimit: number };
    };
    assert.equal(regData.organization.subscriptionStatus, 'pending');
    assert.equal(regData.organization.quotaLimit, 0);

    // 3. /api/state returns 402 SUBSCRIPTION_REQUIRED while pending
    const pendingStateRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(pendingStateRes.status, 402);

    // 4. Activate Free Starter -> unlocks /api/state
    const activateRes = await fetch(`${baseUrl}/api/v1/bridge/activate-free`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(activateRes.status, 200);
    const activateData = (await activateRes.json()) as {
      organization: { subscriptionStatus: string; quotaLimit: number };
    };
    assert.equal(activateData.organization.subscriptionStatus, 'active');
    assert.equal(activateData.organization.quotaLimit, 10000);

    // 5. /api/state now succeeds (200) with real tenant-scoped data
    const unlockedRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(unlockedRes.status, 200);
    const stateData = (await unlockedRes.json()) as {
      organization: { name: string };
      members: { email: string }[];
      groups: unknown[];
      workflows: unknown[];
      googleConnected: boolean;
    };
    assert.equal(stateData.organization.name, 'Pending Corp');
    assert.equal(stateData.members.length, 1);
    assert.equal(stateData.members[0].email, 'pending@sensorium.test');
    assert.equal(stateData.googleConnected, false);
    assert.ok(Array.isArray(stateData.groups) && stateData.groups.length === 6);

    // 6. Subscription status endpoint returns trial & quota metadata
    const subStatusRes = await fetch(`${baseUrl}/api/v1/bridge/subscription-status`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(subStatusRes.status, 200);
    const subStatus = (await subStatusRes.json()) as {
      subscriptionStatus: string;
      gmailTrialUsed: boolean;
      hasAccess: boolean;
    };
    assert.equal(subStatus.subscriptionStatus, 'active');
    assert.equal(subStatus.gmailTrialUsed, false);
    assert.equal(subStatus.hasAccess, true);

    // 7. Gmail 24h trial endpoints reject missing or invalid tokens (fail-closed)
    const missingGmailRes = await fetch(`${baseUrl}/api/v1/auth/gmail-trial`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(missingGmailRes.status, 401);

    const invalidBridgeGmailRes = await fetch(`${baseUrl}/api/v1/bridge/activate-gmail-trial`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        googleAccessToken: 'invalid-google-token',
        firebaseIdToken: 'invalid-firebase-token',
      }),
    });
    assert.equal(invalidBridgeGmailRes.status, 401);

    // 8. Annual billing cycle ('annual') normalizes to 'yearly' (986 EUR) with 365-day expiration
    const annualOrderRes = await fetch(`${baseUrl}/api/v1/paypal/create-order`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ planCode: 'PASS', cycle: 'annual' }),
    });
    assert.equal(annualOrderRes.status, 201);
    const annualOrder = (await annualOrderRes.json()) as {
      orderId: string;
      cycle: string;
      amountEur: number;
    };
    assert.equal(annualOrder.cycle, 'yearly');
    assert.equal(annualOrder.amountEur, 986);

    const annualCapture = await fetch(`${baseUrl}/api/v1/paypal/capture-order`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orderId: annualOrder.orderId }),
    });
    assert.equal(annualCapture.status, 200);
    const annualOrg = (
      (await annualCapture.json()) as {
        organization: { subscriptionExpiresAt?: string; subscriptionCycle?: string };
      }
    ).organization;
    assert.equal(annualOrg.subscriptionCycle, 'yearly');
    assert.ok(
      annualOrg.subscriptionExpiresAt &&
        Date.parse(annualOrg.subscriptionExpiresAt) - Date.now() > 300 * 24 * 60 * 60 * 1000
    );

    // 9. Expired paid subscription is rejected on /api/state (402 SUBSCRIPTION_EXPIRED)
    await withStoreTransaction((state) => {
      const target = state.organizations.find((o) => o.id === regData.organization.id);
      if (target) {
        target.subscriptionExpiresAt = new Date(Date.now() - 60_000).toISOString();
      }
    });
    const expiredStateRes = await fetch(`${baseUrl}/api/state`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(expiredStateRes.status, 402);

    // 10. Cancel subscription transitions to canceled, resets quotaLimit=0, & locks /api/state (402)
    const cancelRes = await fetch(`${baseUrl}/api/v1/bridge/cancel-subscription`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(cancelRes.status, 200);
    const cancelData = (await cancelRes.json()) as {
      organization: { subscriptionStatus: string; passHoursLeft: number; quotaLimit: number };
    };
    assert.equal(cancelData.organization.subscriptionStatus, 'canceled');
    assert.equal(cancelData.organization.passHoursLeft, 0);
    assert.equal(cancelData.organization.quotaLimit, 0);

    const lockedAfterCancel = await fetch(`${baseUrl}/api/state`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(lockedAfterCancel.status, 402);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeKvStore();
    await flushStore();
    resetMemoryCacheForTests();
    if (originalRaw === null) {
      await fs.rm(STORE_FILE, { force: true });
    } else {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    }
  }
});

test('Audit remediations block paid-plan self-activation, Owner escalation, spoofed Google links, unverified webhooks, and ungated workspace endpoints', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  resetMemoryCacheForTests();

  const app = await createAppServer({ skipVite: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Registering with paid planCode without requireSubscription must stay pending with quotaLimit 0
    const paidRegRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Enterprise Attempt',
        email: 'ent@audit.test',
        password: 'Password!123',
        organizationName: 'Enterprise Pending Org',
        planCode: 'ENTERPRISE',
      }),
    });
    assert.equal(paidRegRes.status, 201);
    const paidReg = (await paidRegRes.json()) as {
      accessToken: string;
      csrfToken: string;
      user: { id: string };
      organization: { id: string; planCode: string; subscriptionStatus: string; quotaLimit: number };
    };
    assert.equal(paidReg.organization.planCode, 'ENTERPRISE');
    assert.equal(paidReg.organization.subscriptionStatus, 'pending');
    assert.equal(paidReg.organization.quotaLimit, 0);

    // 2. Permissions-Policy header allows same-origin camera for QR scanner
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(
      healthRes.headers.get('permissions-policy'),
      'camera=(self), microphone=(), geolocation=()'
    );

    // 3. Pending organization is blocked (402) across all workspace routers and CRUD routes
    const pendingHeaders = {
      Authorization: `Bearer ${paidReg.accessToken}`,
      'x-csrf-token': paidReg.csrfToken,
      'x-request-timestamp': String(Date.now()),
      'Content-Type': 'application/json',
    };
    const [claimsRes, invRes, svcRes, wafRes, agentCreateRes, wfCreateRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/claims`, { headers: { Authorization: pendingHeaders.Authorization } }),
      fetch(`${baseUrl}/api/v1/inventory`, { headers: { Authorization: pendingHeaders.Authorization } }),
      fetch(`${baseUrl}/api/v1/services/telemetry`, { headers: { Authorization: pendingHeaders.Authorization } }),
      fetch(`${baseUrl}/api/v1/security/waf/status`, { headers: { Authorization: pendingHeaders.Authorization } }),
      fetch(`${baseUrl}/api/agents`, {
        method: 'POST',
        headers: pendingHeaders,
        body: JSON.stringify({ groupId: 'research', name: 'Blocked Agent' }),
      }),
      fetch(`${baseUrl}/api/workflows`, {
        method: 'POST',
        headers: pendingHeaders,
        body: JSON.stringify({ name: 'Blocked Workflow' }),
      }),
    ]);
    assert.equal(claimsRes.status, 402);
    assert.equal(invRes.status, 402);
    assert.equal(svcRes.status, 402);
    assert.equal(wafRes.status, 402);
    assert.equal(agentCreateRes.status, 402);
    assert.equal(wfCreateRes.status, 402);

    // 4. Unverified PayPal activation webhook is rejected (401)
    const unverifiedActivationWh = await fetch(`${baseUrl}/webhooks/paypal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'WH-SPOOF-ACTIVATE-1',
        event_type: 'BILLING.SUBSCRIPTION.ACTIVATED',
        resource: { custom_id: paidReg.organization.id, plan_code: 'ENTERPRISE' },
      }),
    });
    assert.equal(unverifiedActivationWh.status, 401);

    // 5. Google link rejects spoofed email without verified OAuth/Firebase token (401)
    const spoofGoogleLink = await fetch(`${baseUrl}/api/v1/auth/google-link`, {
      method: 'POST',
      headers: pendingHeaders,
      body: JSON.stringify({ connected: true, email: 'victim@gmail.com' }),
    });
    assert.equal(spoofGoogleLink.status, 401);

    // 6. Activate Free Starter on original org, then test POST /api/v1/orgs with paid plan
    const activateFreeRes = await fetch(`${baseUrl}/api/v1/bridge/activate-free`, {
      method: 'POST',
      headers: pendingHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(activateFreeRes.status, 200);

    // Invite an Admin and ensure Admin cannot escalate self or Operator to Owner (403)
    const inviteAdminRes = await fetch(`${baseUrl}/api/v1/iam/invitations`, {
      method: 'POST',
      headers: pendingHeaders,
      body: JSON.stringify({ name: 'Bob Admin', email: 'bobadmin@audit.test', role: 'Admin' }),
    });
    assert.equal(inviteAdminRes.status, 201);
    const { invitationToken } = (await inviteAdminRes.json()) as { invitationToken: string };

    const adminJoinRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bob Admin',
        email: 'bobadmin@audit.test',
        password: 'Password!123',
        organizationName: '',
        invitationToken,
      }),
    });
    assert.equal(adminJoinRes.status, 201);
    const adminSession = (await adminJoinRes.json()) as {
      accessToken: string;
      csrfToken: string;
      user: { id: string; role: string };
    };
    assert.equal(adminSession.user.role, 'Admin');

    const escalateRes = await fetch(
      `${baseUrl}/api/v1/iam/members/${adminSession.user.id}/role`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminSession.accessToken}`,
          'x-csrf-token': adminSession.csrfToken,
          'x-request-timestamp': String(Date.now()),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'Owner' }),
      }
    );
    assert.equal(escalateRes.status, 403);

    // 7. Creating a paid org via POST /api/v1/orgs starts pending with 0 quota and rotates refreshToken
    const createPaidOrgRes = await fetch(`${baseUrl}/api/v1/orgs`, {
      method: 'POST',
      headers: pendingHeaders,
      body: JSON.stringify({ name: 'Second Paid Org', plan: 'Enterprise M' }),
    });
    assert.equal(createPaidOrgRes.status, 201);
    const createdOrgData = (await createPaidOrgRes.json()) as {
      organization: { id: string; subscriptionStatus: string; quotaLimit: number };
      accessToken: string;
      refreshToken: string;
    };
    assert.equal(createdOrgData.organization.subscriptionStatus, 'pending');
    assert.equal(createdOrgData.organization.quotaLimit, 0);
    assert.ok(createdOrgData.refreshToken && createdOrgData.refreshToken.length > 20);

    // Refresh works cleanly for the newly created org context
    const refreshNewOrgRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: createdOrgData.refreshToken }),
    });
    assert.equal(refreshNewOrgRes.status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeKvStore();
    await flushStore();
    resetMemoryCacheForTests();
    if (originalRaw === null) {
      await fs.rm(STORE_FILE, { force: true });
    } else {
      await fs.writeFile(STORE_FILE, originalRaw, 'utf8');
    }
  }
});


