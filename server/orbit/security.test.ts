import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createOrbitTestApp } from './mount.ts';
import { hashPassword, verifyPassword } from './services/password.ts';
import {
  issueAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  verifyAccessToken,
} from './services/jwt.ts';
import { flushStore, resetMemoryCacheForTests, withStoreTransaction } from './store.ts';
import { closeKvStore } from './services/redisStore.ts';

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

  const app = await createOrbitTestApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated mutation is blocked (401)
    const unauthRes = await fetch(`${baseUrl}/api/orbit-v1/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupId: 'research', name: 'Blocked' }),
    });
    assert.equal(unauthRes.status, 401);

    // 2. Register Owner A in Org A (FREE plan)
    const regARes = await fetch(`${baseUrl}/api/orbit-v1/auth/register`, {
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
    const dupRes = await fetch(`${baseUrl}/api/orbit-v1/auth/register`, {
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
    const badLogin = await fetch(`${baseUrl}/api/orbit-v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@orga.test', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await fetch(`${baseUrl}/api/orbit-v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@orga.test', password: 'Password!123' }),
    });
    assert.equal(goodLogin.status, 200);

    // 3. CSRF middleware enforces header on mutations
    const missingCsrf = await fetch(`${baseUrl}/api/orbit-v1/iam/invitations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regAData.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Bob', email: 'bob@orga.test', role: 'Operator' }),
    });
    assert.equal(missingCsrf.status, 403);

    // Invite Bob with valid CSRF token (seat 2 of 2 in FREE plan)
    const inviteBob = await fetch(`${baseUrl}/api/orbit-v1/iam/invitations`, {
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
    const inviteThird = await fetch(`${baseUrl}/api/orbit-v1/iam/invitations`, {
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
    const mismatchJoin = await fetch(`${baseUrl}/api/orbit-v1/auth/register`, {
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
    const bobJoin = await fetch(`${baseUrl}/api/orbit-v1/auth/register`, {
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
    const bobInvite = await fetch(`${baseUrl}/api/orbit-v1/iam/invitations`, {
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

    const bobCreateOrder = await fetch(`${baseUrl}/api/orbit-v1/paypal/create-order`, {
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

    const bobCancelSub = await fetch(`${baseUrl}/api/orbit-v1/bridge/cancel-subscription`, {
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
    const trial1 = await fetch(`${baseUrl}/api/orbit-v1/bridge/activate-trial`, {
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
    const trial2 = await fetch(`${baseUrl}/api/orbit-v1/bridge/activate-trial`, {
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
    const orderRes = await fetch(`${baseUrl}/api/orbit-v1/paypal/create-order`, {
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
    assert.equal(orderData.amountEur, 99);

    // Register Org B to verify tenant isolation on PayPal capture & IAM
    const regBRes = await fetch(`${baseUrl}/api/orbit-v1/auth/register`, {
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

    const crossCapture = await fetch(`${baseUrl}/api/orbit-v1/paypal/capture-order`, {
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
    const captureRes = await fetch(`${baseUrl}/api/orbit-v1/paypal/capture-order`, {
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
    const duplicateCapture = await fetch(`${baseUrl}/api/orbit-v1/paypal/capture-order`, {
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

    const summaryRes = await fetch(`${baseUrl}/api/orbit-v1/manage/billing/summary`, {
      headers: { Authorization: `Bearer ${regAData.accessToken}` },
    });
    assert.equal(summaryRes.status, 200);
    const summaryData = (await summaryRes.json()) as { invoices: { amountEur: number }[] };
    assert.equal(summaryData.invoices.length, 1);
    assert.equal(summaryData.invoices[0].amountEur, 99);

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
    const blockedRun = await fetch(`${baseUrl}/api/orbit-v1/agents/r1/run`, {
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
    const quotaRun = await fetch(`${baseUrl}/api/orbit-v1/agents/r1/run`, {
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

  const app = await createOrbitTestApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated /api/state returns 401
    const anonRes = await fetch(`${baseUrl}/api/orbit-v1/state`);
    assert.equal(anonRes.status, 401);

    // 2. Register with requireSubscription: true -> pending status
    const regRes = await fetch(`${baseUrl}/api/orbit-v1/auth/register`, {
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
    const pendingStateRes = await fetch(`${baseUrl}/api/orbit-v1/state`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(pendingStateRes.status, 402);

    // 4. Activate Free Starter -> unlocks /api/state
    const activateRes = await fetch(`${baseUrl}/api/orbit-v1/bridge/activate-free`, {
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
    const unlockedRes = await fetch(`${baseUrl}/api/orbit-v1/state`, {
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
    const subStatusRes = await fetch(`${baseUrl}/api/orbit-v1/bridge/subscription-status`, {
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
    const missingGmailRes = await fetch(`${baseUrl}/api/orbit-v1/auth/gmail-trial`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(missingGmailRes.status, 401);

    const invalidBridgeGmailRes = await fetch(`${baseUrl}/api/orbit-v1/bridge/activate-gmail-trial`, {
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
    const annualOrderRes = await fetch(`${baseUrl}/api/orbit-v1/paypal/create-order`, {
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

    const annualCapture = await fetch(`${baseUrl}/api/orbit-v1/paypal/capture-order`, {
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
    const expiredStateRes = await fetch(`${baseUrl}/api/orbit-v1/state`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(expiredStateRes.status, 402);

    // 10. Cancel subscription transitions to canceled, resets quotaLimit=0, & locks /api/state (402)
    const cancelRes = await fetch(`${baseUrl}/api/orbit-v1/bridge/cancel-subscription`, {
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

    const lockedAfterCancel = await fetch(`${baseUrl}/api/orbit-v1/state`, {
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

test('Service telemetry, refresh probes, stats aggregation & 4-phase reflection endpoints', async () => {
  const originalRaw = await fs.readFile(STORE_FILE, 'utf8').catch(() => null);
  await fs.rm(STORE_FILE, { force: true });
  resetMemoryCacheForTests();

  const app = await createOrbitTestApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const reg = await fetch(`${baseUrl}/api/orbit-v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Telemetry Tester',
        email: 'telemetry@example.com',
        password: 'Str0ng!TelemetryPass',
        organizationName: 'Org Telemetry',
      }),
    });
    assert.equal(reg.status, 201);
    const regData = (await reg.json()) as {
      accessToken: string;
      csrfToken: string;
    };

    const statusRes = await fetch(`${baseUrl}/api/orbit-v1/services/status`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as {
      checkedAt: string;
      stats: { totalServices: number; availabilityPct: number };
      services: Array<{ id: string; rubriqueId: string; status: string; latencyMs: number }>;
    };
    assert.equal(statusBody.services.length, 128);
    assert.equal(statusBody.stats.totalServices, 128);
    assert.ok(statusBody.stats.availabilityPct > 0);

    const firstServiceId = statusBody.services[0].id;
    const firstRubriqueId = statusBody.services[0].rubriqueId;

    const statsRes = await fetch(`${baseUrl}/api/orbit-v1/services/stats?window=7d`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(statsRes.status, 200);
    const statsBody = (await statsRes.json()) as {
      stats: {
        window: string;
        byPillar: unknown[];
        byRubrique: unknown[];
      };
    };
    assert.equal(statsBody.stats.window, '7d');
    assert.ok(statsBody.stats.byPillar.length >= 4);
    assert.equal(statsBody.stats.byRubrique.length, 20);

    const refreshRes = await fetch(
      `${baseUrl}/api/orbit-v1/services/${encodeURIComponent(firstServiceId)}/refresh`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${regData.accessToken}`,
          'x-csrf-token': regData.csrfToken,
          'x-request-timestamp': String(Date.now()),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      }
    );
    assert.equal(refreshRes.status, 200);
    const refreshBody = (await refreshRes.json()) as {
      service: { id: string; checksCount: number };
    };
    assert.equal(refreshBody.service.id, firstServiceId);
    assert.ok(refreshBody.service.checksCount >= 1);

    const reflectRes = await fetch(
      `${baseUrl}/api/orbit-v1/services/${encodeURIComponent(firstServiceId)}/reflect`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${regData.accessToken}`,
          'x-csrf-token': regData.csrfToken,
          'x-request-timestamp': String(Date.now()),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      }
    );
    assert.equal(reflectRes.status, 200);
    const reflectBody = (await reflectRes.json()) as {
      reflection: { serviceId: string; steps: Array<{ phase: string }> };
    };
    assert.equal(reflectBody.reflection.serviceId, firstServiceId);
    assert.equal(reflectBody.reflection.steps.length, 4);

    const reflectAllRes = await fetch(`${baseUrl}/api/orbit-v1/services/reflect-all`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(reflectAllRes.status, 200);
    const reflectAllBody = (await reflectAllRes.json()) as {
      reflection: { serviceId: string; steps: Array<{ phase: string }> };
    };
    assert.equal(reflectAllBody.reflection.serviceId, 'catalog-global');
    assert.equal(reflectAllBody.reflection.steps.length, 4);

    // Operational Action Plan & Remediation
    const planRes = await fetch(`${baseUrl}/api/orbit-v1/services/operational-plan`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(planRes.status, 200);
    const planBody = (await planRes.json()) as {
      plan: {
        totalServices: number;
        checks: {
          serverProbes: { total: number };
          linkedAgents: { total: number };
          aiCopilotReady: { configured: boolean };
          zeroTrustReady: { enforced: boolean };
        };
        steps: Array<{ id: string; autoExecutable: boolean }>;
      };
    };
    assert.equal(planBody.plan.totalServices, 128);
    assert.equal(planBody.plan.checks.serverProbes.total, 128);
    assert.ok(planBody.plan.checks.linkedAgents.total > 0);
    assert.equal(planBody.plan.checks.zeroTrustReady.enforced, true);

    const remediateRes = await fetch(`${baseUrl}/api/orbit-v1/services/remediate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ scope: 'all' }),
    });
    assert.equal(remediateRes.status, 200);
    const remediateBody = (await remediateRes.json()) as {
      scope: string;
      executedStepIds: string[];
      plan: {
        onlineServices: number;
        totalServices: number;
        steps: Array<{ autoExecutable: boolean }>;
      };
      stats: { onlineCount: number };
    };
    assert.equal(remediateBody.scope, 'all');
    assert.equal(remediateBody.plan.totalServices, 128);
    // No auto-executable pending steps should remain after global remediation
    assert.equal(
      remediateBody.plan.steps.filter((s) => s.autoExecutable).length,
      0
    );

    // Scope reflection (rubrique)
    const scopeRes = await fetch(`${baseUrl}/api/orbit-v1/services/reflect-scope`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ scopeType: 'rubrique', targetId: firstRubriqueId }),
    });
    assert.equal(scopeRes.status, 200);
    const scopeBody = (await scopeRes.json()) as {
      reflection: {
        scopeType: string;
        criticalityScore: number;
        impactedWorkflows: string[];
        steps: unknown[];
      };
    };
    assert.equal(scopeBody.reflection.scopeType, 'rubrique');
    assert.ok(scopeBody.reflection.criticalityScore >= 5);
    assert.ok(Array.isArray(scopeBody.reflection.impactedWorkflows));
    assert.equal(scopeBody.reflection.steps.length, 4);

    // Studio Documentaire Double Volet: invalid format rejected + valid CSV execute + follow-up + persistence
    const badStudioRes = await fetch(`${baseUrl}/api/orbit-v1/studio/execute`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        agentId: 'r1',
        prompt: 'Test invalid attachment',
        attachments: [
          {
            id: 'att-bad',
            name: 'malware.exe',
            fileType: 'exe',
            mimeType: 'application/octet-stream',
            sizeBytes: 120,
          },
        ],
      }),
    });
    assert.equal(badStudioRes.status, 400);

    const studioExecRes = await fetch(`${baseUrl}/api/orbit-v1/studio/execute`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        agentId: 'r1',
        prompt: 'Analyse le bordereau CSV et génère les livrables.',
        attachments: [
          {
            id: 'att-csv-1',
            name: 'bpde-lot1.csv',
            fileType: 'csv',
            mimeType: 'text/csv',
            sizeBytes: 64,
            extractedText: 'Poste;Montant\nLot CVC;12500\nLot GTB;8400',
          },
        ],
      }),
    });
    assert.equal(studioExecRes.status, 200);
    const studioExecBody = (await studioExecRes.json()) as {
      session: {
        id: string;
        messages: Array<{ role: string; reasoningSteps?: unknown[] }>;
        artifacts: Array<{ tabTitle: string; sections: unknown[] }>;
      };
      run: { studioSessionId?: string };
    };
    assert.ok(studioExecBody.session.id.startsWith('studio-'));
    assert.equal(studioExecBody.session.messages.length, 2);
    assert.ok(studioExecBody.session.artifacts.length >= 2);
    assert.equal(studioExecBody.run.studioSessionId, studioExecBody.session.id);

    const studioFollowUpRes = await fetch(`${baseUrl}/api/orbit-v1/studio/execute`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        agentId: 'r1',
        sessionId: studioExecBody.session.id,
        prompt: 'Ajoute un résumé financier.',
        attachments: [],
      }),
    });
    assert.equal(studioFollowUpRes.status, 200);
    const studioFollowUpBody = (await studioFollowUpRes.json()) as {
      session: { messages: unknown[] };
    };
    assert.equal(studioFollowUpBody.session.messages.length, 4);

    const listSessionsRes = await fetch(`${baseUrl}/api/orbit-v1/studio/sessions`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(listSessionsRes.status, 200);
    const listSessionsBody = (await listSessionsRes.json()) as {
      sessions: Array<{ id: string }>;
    };
    assert.ok(listSessionsBody.sessions.some((s) => s.id === studioExecBody.session.id));

    // Unknown Orbit API endpoint must return JSON 404 (not HTML)
    const missingRouteRes = await fetch(`${baseUrl}/api/orbit-v1/route-inexistante`);
    assert.equal(missingRouteRes.status, 404);
    assert.ok(
      (missingRouteRes.headers.get('content-type') ?? '').includes('application/json')
    );
    const missingRouteBody = (await missingRouteRes.json()) as { error?: string };
    assert.ok(missingRouteBody.error);

    // Activate 1-month FREE_MONTHLY plan without AI quota (quotaLimit = 0)
    const freeMonthlyRes = await fetch(
      `${baseUrl}/api/orbit-v1/bridge/activate-free-monthly`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${regData.accessToken}`,
          'x-csrf-token': regData.csrfToken,
          'x-request-timestamp': String(Date.now()),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      }
    );
    assert.equal(freeMonthlyRes.status, 200);
    const freeMonthlyBody = (await freeMonthlyRes.json()) as {
      ok: boolean;
      organization: { planCode: string; quotaLimit: number; passDaysLeft: number };
    };
    assert.equal(freeMonthlyBody.ok, true);
    assert.equal(freeMonthlyBody.organization.planCode, 'FREE_MONTHLY');
    assert.equal(freeMonthlyBody.organization.quotaLimit, 0);
    assert.equal(freeMonthlyBody.organization.passDaysLeft, 30);

    // AI agent execution must be blocked (402) when AI quota is 0
    const blockedAiRun = await fetch(`${baseUrl}/api/orbit-v1/agents/r1/run`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Should fail without AI quota' }),
    });
    assert.equal(blockedAiRun.status, 402);

    // Merged CAFM Claims & Inventory modules work under FREE_MONTHLY (without AI)
    const claimsListRes = await fetch(`${baseUrl}/api/orbit-v1/claims`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(claimsListRes.status, 200);
    const claimsListBody = (await claimsListRes.json()) as { claims: unknown[] };
    assert.ok(Array.isArray(claimsListBody.claims));

    const claimCreateRes = await fetch(`${baseUrl}/api/orbit-v1/claims`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Fuite CTA niveau 2',
        description: 'Pression chute sur centrale traitement air.',
        category: 'HVAC',
        impact: 'high',
        urgency: 'urgent',
        siteName: 'Campus Nord',
      }),
    });
    assert.equal(claimCreateRes.status, 201);
    const claimCreateBody = (await claimCreateRes.json()) as {
      claim: { id: string; title: string };
    };
    assert.equal(claimCreateBody.claim.title, 'Fuite CTA niveau 2');

    const invListRes = await fetch(`${baseUrl}/api/orbit-v1/inventory`, {
      headers: { Authorization: `Bearer ${regData.accessToken}` },
    });
    assert.equal(invListRes.status, 200);
    const invListBody = (await invListRes.json()) as { items: unknown[] };
    assert.ok(Array.isArray(invListBody.items));

    const invCreateRes = await fetch(`${baseUrl}/api/orbit-v1/inventory`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sku: 'FLT-F7-TEST',
        name: 'Filtre F7 CTA',
        category: 'HVAC',
        quantity: 12,
        minThreshold: 4,
        unitCostEur: 45,
        warehouse: 'Magasin Central',
      }),
    });
    assert.equal(invCreateRes.status, 201);
    const invCreateBody = (await invCreateRes.json()) as {
      item: { id: string; sku: string };
    };
    assert.equal(invCreateBody.item.sku, 'FLT-F7-TEST');

    // Profile PATCH /api/orbit-v1/auth/me updates user profile
    const profilePatchRes = await fetch(`${baseUrl}/api/orbit-v1/auth/me`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${regData.accessToken}`,
        'x-csrf-token': regData.csrfToken,
        'x-request-timestamp': String(Date.now()),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jobTitle: 'Directeur Exploitation',
        location: 'Lyon, FR',
        avatarAccent: 'emerald',
      }),
    });
    assert.equal(profilePatchRes.status, 200);
    const profilePatchBody = (await profilePatchRes.json()) as {
      user: { jobTitle?: string; location?: string; avatarAccent?: string };
    };
    assert.equal(profilePatchBody.user.jobTitle, 'Directeur Exploitation');
    assert.equal(profilePatchBody.user.location, 'Lyon, FR');
    assert.equal(profilePatchBody.user.avatarAccent, 'emerald');

    // Admin cannot escalate a member (or themselves) to Owner (403)
    const adminPasswordHash = await hashPassword('Password!123');
    const adminUserId = 'usr-admin-esc-test';
    await withStoreTransaction((state) => {
      state.users.push({
        id: adminUserId,
        name: 'Admin Escalation Test',
        email: 'admin-esc@studio.test',
        passwordHash: adminPasswordHash,
        role: 'Admin',
        tenantId: regData.organization.id,
        initials: 'AE',
        isActive: true,
        createdAt: new Date().toISOString(),
        lastActive: 'Just now',
      });
    });

    const adminLoginRes = await fetch(`${baseUrl}/api/orbit-v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin-esc@studio.test',
        password: 'Password!123',
      }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminLoginBody = (await adminLoginRes.json()) as {
      accessToken: string;
      csrfToken: string;
    };

    const escalateRes = await fetch(
      `${baseUrl}/api/orbit-v1/iam/members/${adminUserId}/role`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminLoginBody.accessToken}`,
          'x-csrf-token': adminLoginBody.csrfToken,
          'x-request-timestamp': String(Date.now()),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'Owner' }),
      }
    );
    assert.equal(escalateRes.status, 403);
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

