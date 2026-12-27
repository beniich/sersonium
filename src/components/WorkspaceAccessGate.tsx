import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Crown,
  Lock,
  LogIn,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Clock,
  AlertTriangle,
  ExternalLink,
  Globe,
} from 'lucide-react';
import type { OrgMember, Organization } from '../data/organizations';
import {
  type BillingCycle,
  PLAN_CATALOG,
  type PlanCode,
  type PlanDefinition,
} from '../data/plans';
import { bridgeApi, paypalApi } from '../services/apiClient';
import { signInWithGoogleForGmailTrial } from '../services/googleAuth';
import { formatQuotaCompact } from '../utils/organizations';
import { GoogleTrialButton } from './GoogleTrialButton';

interface WorkspaceAccessGateProps {
  authUser: OrgMember | null;
  activeOrg: Organization | null;
  onRegisterUser: (params: {
    name: string;
    email: string;
    password: string;
    organizationName: string;
    invitationToken?: string;
    requireSubscription?: boolean;
  }) => Promise<void>;
  onLoginUser: (params: { email: string; password: string }) => Promise<void>;
  onDemoLogin?: () => Promise<void>;
  onSyncOrganization: (org: Organization) => void;
  onLogoutUser: () => Promise<void>;
  onGmailTrial: (params: {
    googleAccessToken?: string;
    firebaseIdToken: string;
  }) => Promise<void>;
  onNotify: (tone: 'success' | 'error', message: string) => void;
  onOpenVitrine?: () => void;
}

export function WorkspaceAccessGate({
  authUser,
  activeOrg,
  onRegisterUser,
  onLoginUser,
  onDemoLogin,
  onSyncOrganization,
  onLogoutUser,
  onGmailTrial,
  onNotify,
  onOpenVitrine,
}: WorkspaceAccessGateProps) {
  const [authTab, setAuthTab] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [invitationToken, setInvitationToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [plans, setPlans] = useState<PlanDefinition[]>(PLAN_CATALOG);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [pendingOrder, setPendingOrder] = useState<{
    orderId: string;
    planCode: PlanCode;
    amountEur: number;
    cycle: BillingCycle;
    mode?: string;
    requiresApproval?: boolean;
    approveUrl?: string | null;
  } | null>(null);
  const [subBusy, setSubBusy] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const [gmailBusy, setGmailBusy] = useState(false);
  const gmailInFlightRef = useRef(false);
  const isOwnerOrAdmin = authUser?.role === 'Owner' || authUser?.role === 'Admin';

  useEffect(() => {
    let mounted = true;
    void bridgeApi
      .getPlans()
      .then((res) => {
        if (mounted && Array.isArray(res.plans) && res.plans.length > 0) {
          setPlans(res.plans);
        }
      })
      .catch(() => {
        // retain catalog defaults
      });
    return () => {
      mounted = false;
    };
  }, []);

  const hasValidSubscription = Boolean(
    activeOrg &&
      (activeOrg.subscriptionStatus === 'active' ||
        activeOrg.subscriptionStatus === 'trialing')
  );

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authTab === 'register') {
        if (!name.trim() || !email.trim() || password.length < 8) {
          setAuthError('Full name, valid email, and password (8+ chars) are required.');
          setAuthBusy(false);
          return;
        }
        if (!invitationToken.trim() && !organizationName.trim()) {
          setAuthError('Provide an organization name or an invitation token.');
          setAuthBusy(false);
          return;
        }
        await onRegisterUser({
          name: name.trim(),
          email: email.trim(),
          password,
          organizationName: organizationName.trim(),
          invitationToken: invitationToken.trim() || undefined,
          requireSubscription: true,
        });
      } else {
        if (!email.trim() || !password) {
          setAuthError('Email and password are required.');
          setAuthBusy(false);
          return;
        }
        await onLoginUser({
          email: email.trim(),
          password,
        });
      }
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleActivateTrial = async () => {
    setSubBusy(true);
    setSubError(null);
    try {
      const res = await bridgeApi.activateTrial();
      onSyncOrganization(res.organization);
      onNotify('success', '10-Day Discovery Pass activated. Workspace unlocked.');
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Unable to activate Discovery Pass.');
    } finally {
      setSubBusy(false);
    }
  };

  const handleGmailTrialClick = async () => {
    if (gmailInFlightRef.current) return;
    gmailInFlightRef.current = true;
    setGmailBusy(true);
    setAuthError(null);
    setSubError(null);
    try {
      const googleAuthResult = await signInWithGoogleForGmailTrial();
      if (!authUser) {
        await onGmailTrial({
          googleAccessToken: googleAuthResult.googleAccessToken,
          firebaseIdToken: googleAuthResult.firebaseIdToken,
        });
      } else {
        const res = await bridgeApi.activateGmailTrial({
          googleAccessToken: googleAuthResult.googleAccessToken,
          firebaseIdToken: googleAuthResult.firebaseIdToken,
        });
        onSyncOrganization(res.organization);
        onNotify(
          'success',
          `24h trial activated with Gmail (${res.googleEmail}). Workspace unlocked.`
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to activate the 24h Gmail trial.';
      if (!authUser) {
        setAuthError(message);
      } else {
        setSubError(message);
      }
    } finally {
      gmailInFlightRef.current = false;
      setGmailBusy(false);
    }
  };

  const handleQuickDemoRegister = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (onDemoLogin) {
        await onDemoLogin();
      } else {
        const suffix = Date.now().toString(36).slice(-5);
        await onRegisterUser({
          name: 'Demo Operator',
          email: `demo.${suffix}@sensorium.local`,
          password: `DemoPass!${suffix}99`,
          organizationName: `Demo Workspace ${suffix.toUpperCase()}`,
          requireSubscription: false,
        });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to create demo account.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleActivateFree = async () => {
    setSubBusy(true);
    setSubError(null);
    try {
      const res = await bridgeApi.activateFree();
      onSyncOrganization(res.organization);
      onNotify('success', 'Free Starter plan activated. Workspace unlocked.');
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Unable to activate Free Starter.');
    } finally {
      setSubBusy(false);
    }
  };

  const handleActivateFreeMonthly = async () => {
    setSubBusy(true);
    setSubError(null);
    try {
      const res = await bridgeApi.activateFreeMonthly();
      onSyncOrganization(res.organization);
      onNotify('success', 'Free 1 Mois (sans quota IA) activé. Espace de travail déverrouillé.');
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Impossible d’activer Free 1 Mois.');
    } finally {
      setSubBusy(false);
    }
  };

  const handleStartPayPalOrder = async (planCode: PlanCode) => {
    if (planCode === 'FREE') {
      await handleActivateFree();
      return;
    }
    if (planCode === 'FREE_MONTHLY') {
      await handleActivateFreeMonthly();
      return;
    }
    setSubBusy(true);
    setSubError(null);
    try {
      const order = await paypalApi.createOrder({
        planCode,
        cycle: billingCycle,
      });
      setPendingOrder({
        orderId: order.orderId,
        planCode: order.planCode,
        amountEur: order.amountEur,
        cycle: order.cycle,
        mode: order.mode,
        requiresApproval: order.requiresApproval,
        approveUrl: order.approveUrl,
      });
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Unable to create PayPal order.');
    } finally {
      setSubBusy(false);
    }
  };

  const handleCaptureOrder = async () => {
    if (!pendingOrder) return;
    setSubBusy(true);
    setSubError(null);
    try {
      const captured = await paypalApi.captureOrder(pendingOrder.orderId);
      onSyncOrganization(captured.organization);
      setPendingOrder(null);
      onNotify(
        'success',
        `Subscription confirmed (€${pendingOrder.amountEur}). Workspace unlocked.`
      );
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'PayPal capture failed.');
    } finally {
      setSubBusy(false);
    }
  };

  return (
    <div
      data-purpose="workspace-access-gate"
      className="flex-1 flex items-center justify-center py-6 px-2 sm:px-4"
    >
      <div className="w-full max-w-4xl bg-white dark:bg-[#1a1c1f] rounded-[24px] border border-slate-200/80 dark:border-white/[0.08] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.16)] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.75)] p-5 sm:p-8 space-y-6">
        {/* Header with new logo & security status */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-white/[0.08]">
          <div className="flex items-center gap-4">
            <div className="w-[144px] h-10 overflow-hidden flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/sersonium_logo_af344a89.png"
                alt="SENSORIUM CAFM PRO"
                className="w-[164px] h-[164px] max-w-none shrink-0 object-contain dark:invert dark:brightness-110"
              />
            </div>
            <div className="hidden sm:block h-7 w-px bg-slate-200 dark:bg-white/10" />
            <div className="text-xs text-[#8E929C]">
              Live multi-tenant workspace · Zero mock data
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {onOpenVitrine && (
              <button
                type="button"
                onClick={onOpenVitrine}
                data-testid="gate-open-vitrine-button"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-[11px] font-semibold transition"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>View Product Showcase</span>
              </button>
            )}
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-[#282a2d] border border-slate-200 dark:border-white/10 text-[11px] font-medium text-slate-700 dark:text-white/80">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 dark:text-[#4edea3]" />
              <span>Authenticated + Active Subscription Required</span>
            </div>
          </div>
        </div>

        {/* 2-Step Onboarding Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* STEP 1: REGISTRATION OR SIGN IN */}
          <section className="lg:col-span-5 rounded-2xl p-4 sm:p-5 bg-[#F8F9FA] dark:bg-[#141619] border border-slate-200/80 dark:border-white/[0.07] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center ${
                    authUser
                      ? 'bg-emerald-500 text-white'
                      : 'bg-[#111317] dark:bg-white text-white dark:text-[#111317]'
                  }`}
                >
                  {authUser ? <CheckCircle2 className="w-3.5 h-3.5" /> : '1'}
                </span>
                <div>
                  <h2 className="text-xs font-bold text-slate-900 dark:text-white">
                    Account &amp; Organization
                  </h2>
                  <p className="text-[11px] text-[#8E929C]">
                    Register or sign in to access your tenant
                  </p>
                </div>
              </div>
            </div>

            {authUser ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#1e2023] border border-emerald-500/30 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {authUser.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-[#4edea3] text-[10px] font-semibold">
                      Authenticated
                    </span>
                  </div>
                  <div className="text-[11px] text-[#8E929C] truncate">{authUser.email}</div>
                  {activeOrg && (
                    <div className="text-[11px] font-medium text-slate-700 dark:text-white/80 pt-1">
                      Organization: <span className="font-bold">{activeOrg.name}</span> ({authUser.role})
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void onLogoutUser()}
                  className="text-[11px] text-[#8E929C] hover:text-rose-500 transition font-medium"
                >
                  Switch account / Sign out
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <GoogleTrialButton
                  busy={gmailBusy}
                  disabled={authBusy}
                  onClick={() => void handleGmailTrialClick()}
                  label="24h Free Gmail Trial"
                  sublabel="Instant Google Sign-In · 24h free trial"
                />

                <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-[#8E929C]">
                  <span className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
                  <span>or with email</span>
                  <span className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
                </div>

                <form onSubmit={handleAuthSubmit} className="space-y-3">
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#282a2d]">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('register');
                      setAuthError(null);
                    }}
                    className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                      authTab === 'register'
                        ? 'bg-white dark:bg-[#1a1c1f] text-slate-900 dark:text-white shadow-xs'
                        : 'text-[#8E929C]'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Register
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('login');
                      setAuthError(null);
                    }}
                    className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                      authTab === 'login'
                        ? 'bg-white dark:bg-[#1a1c1f] text-slate-900 dark:text-white shadow-xs'
                        : 'text-[#8E929C]'
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Sign in
                  </button>
                </div>

                {authTab === 'register' && (
                  <>
                    <div>
                      <label htmlFor="gate-name" className="block text-[11px] font-medium text-[#8E929C] mb-1">
                        Full name
                      </label>
                      <input
                        id="gate-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Alex Martin"
                        className="w-full bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-slate-400 dark:focus:border-white/30"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="gate-org" className="block text-[11px] font-medium text-[#8E929C] mb-1">
                          Organization
                        </label>
                        <input
                          id="gate-org"
                          type="text"
                          value={organizationName}
                          onChange={(e) => setOrganizationName(e.target.value)}
                          placeholder="Acme Ops"
                          className="w-full bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-slate-400 dark:focus:border-white/30"
                        />
                      </div>
                      <div>
                        <label htmlFor="gate-invite" className="block text-[11px] font-medium text-[#8E929C] mb-1">
                          Invite token (opt.)
                        </label>
                        <input
                          id="gate-invite"
                          type="text"
                          value={invitationToken}
                          onChange={(e) => setInvitationToken(e.target.value)}
                          placeholder="Token"
                          className="w-full bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:border-slate-400 dark:focus:border-white/30"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="gate-email" className="block text-[11px] font-medium text-[#8E929C] mb-1">
                    Work email
                  </label>
                  <input
                    id="gate-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.io"
                    className="w-full bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-slate-400 dark:focus:border-white/30"
                  />
                </div>

                <div>
                  <label htmlFor="gate-password" className="block text-[11px] font-medium text-[#8E929C] mb-1">
                    Password (8+ characters)
                  </label>
                  <input
                    id="gate-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-slate-400 dark:focus:border-white/30"
                  />
                </div>

                {authError && (
                  <div className="text-[11px] text-rose-500 flex flex-wrap items-center justify-between gap-2">
                    <span>{authError}</span>
                    {authTab === 'register' && authError.toLowerCase().includes('already exists') && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab('login');
                          setAuthError(null);
                        }}
                        className="underline font-semibold text-slate-900 dark:text-white"
                      >
                        Switch to Sign in
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 rounded-xl bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition"
                >
                  {authBusy
                    ? 'Authenticating...'
                    : authTab === 'register'
                      ? 'Create account & continue'
                      : 'Sign in'}
                </button>

                <button
                  type="button"
                  disabled={authBusy || gmailBusy}
                  onClick={() => void handleQuickDemoRegister()}
                  className="w-full py-2 rounded-xl border border-amber-300/70 dark:border-amber-400/30 bg-amber-50/70 dark:bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100/70 dark:hover:bg-amber-500/20 disabled:opacity-50 transition flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Accès Démo Instantané (Pass 10 jours)</span>
                </button>
              </form>
              </div>
            )}
          </section>

          {/* STEP 2: SUBSCRIPTION ACTIVATION */}
          <section
            className={`lg:col-span-7 rounded-2xl p-4 sm:p-5 bg-[#F8F9FA] dark:bg-[#141619] border border-slate-200/80 dark:border-white/[0.07] space-y-4 transition ${
              !authUser ? 'opacity-65 pointer-events-none select-none' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center ${
                    hasValidSubscription
                      ? 'bg-emerald-500 text-white'
                      : authUser
                        ? 'bg-[#111317] dark:bg-white text-white dark:text-[#111317]'
                        : 'bg-slate-300 dark:bg-white/15 text-slate-600 dark:text-white/50'
                  }`}
                >
                  {hasValidSubscription ? <CheckCircle2 className="w-3.5 h-3.5" /> : '2'}
                </span>
                <div>
                  <h2 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>Activate Subscription</span>
                    {!authUser && <Lock className="w-3 h-3 text-[#8E929C]" />}
                  </h2>
                  <p className="text-[11px] text-[#8E929C]">
                    Choose a plan or activate the 10-Day Discovery Pass to unlock workspace data
                  </p>
                </div>
              </div>

              <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-[#282a2d] p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-2 py-1 rounded-lg font-medium transition ${
                    billingCycle === 'monthly'
                      ? 'bg-white dark:bg-[#1a1c1f] text-slate-900 dark:text-white shadow-2xs'
                      : 'text-[#8E929C]'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`px-2 py-1 rounded-lg font-medium transition ${
                    billingCycle === 'yearly'
                      ? 'bg-white dark:bg-[#1a1c1f] text-slate-900 dark:text-white shadow-2xs'
                      : 'text-[#8E929C]'
                  }`}
                >
                  Annual
                </button>
              </div>
            </div>

            {/* Canceled or Expired Status Banner */}
            {authUser &&
              activeOrg &&
              (activeOrg.subscriptionStatus === 'canceled' ||
                activeOrg.subscriptionStatus === 'past_due' ||
                (activeOrg.trialEndsAt &&
                  new Date(activeOrg.trialEndsAt).getTime() <= Date.now() &&
                  activeOrg.subscriptionStatus !== 'active')) && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {activeOrg.subscriptionStatus === 'canceled'
                      ? 'Your subscription has been canceled. Select a plan below to unlock your workspace data.'
                      : activeOrg.trialType === 'gmail_24h'
                        ? 'Your 24h Gmail trial has expired. Choose a plan to continue.'
                        : 'Your trial or payment period has expired. Activate a plan to unlock the workspace.'}
                  </span>
                </div>
              )}

            {/* 24h Gmail Trial */}
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-[#4edea3]/10 border border-emerald-200 dark:border-[#4edea3]/25 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="w-4 h-4 text-emerald-600 dark:text-[#4edea3] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold text-emerald-950 dark:text-[#4edea3]">
                      24h Free Trial with Gmail
                    </div>
                    <div className="text-[11px] text-emerald-800/80 dark:text-[#c4c7c9]">
                      Unlock all 36 agents and 100k PRO runs for 24 hours
                    </div>
                  </div>
                </div>
              </div>
              {activeOrg?.gmailTrialUsedAt ? (
                <div className="text-[11px] font-medium text-emerald-800 dark:text-[#4edea3]">
                  24h Gmail trial already used ({activeOrg.gmailTrialEmail ?? 'Google account'})
                </div>
              ) : (
                <GoogleTrialButton
                  compact
                  busy={gmailBusy}
                  disabled={subBusy || !authUser || !isOwnerOrAdmin}
                  onClick={() => void handleGmailTrialClick()}
                  label="24h Free Gmail Trial"
                />
              )}
            </div>

            {authUser && !isOwnerOrAdmin && (
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#282a2d] border border-slate-200 dark:border-white/10 text-[11px] text-slate-700 dark:text-[#c4c7c9]">
                Your role (<span className="font-semibold">{authUser.role}</span>) has read-only billing access. Contact an administrator (<span className="font-semibold">Owner</span> / <span className="font-semibold">Admin</span>) to activate a plan.
              </div>
            )}

            {/* 10-Day Discovery Pass */}
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300/60 dark:border-amber-400/30 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-amber-900 dark:text-amber-200">
                    10-Day Discovery Pass
                  </div>
                  <div className="text-[11px] text-amber-700 dark:text-amber-300/80">
                    Unlock all 36 agents &amp; 100k PRO runs immediately
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={subBusy || !authUser || !isOwnerOrAdmin || Boolean(activeOrg?.trialUsedAt)}
                onClick={() => void handleActivateTrial()}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-semibold shrink-0 disabled:opacity-50"
              >
                {activeOrg?.trialUsedAt ? 'Used' : 'Activate Pass'}
              </button>
            </div>

            {/* Plans */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {plans.map((tier) => {
                const price =
                  billingCycle === 'yearly'
                    ? (tier.priceYearlyEur ?? tier.priceAnnual)
                    : (tier.priceMonthlyEur ?? tier.priceMonthly);
                return (
                  <div
                    key={tier.code}
                    className="p-3 rounded-xl bg-white dark:bg-[#1e2023] border border-slate-200 dark:border-white/10 flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                        <span>{tier.displayName ?? tier.name}</span>
                        {tier.code !== 'FREE' && <Crown className="w-3.5 h-3.5 text-amber-500" />}
                      </div>
                      <div className="text-base font-bold mt-1 tabular-nums text-slate-900 dark:text-white">
                        {price === 0
                          ? '€0/mo'
                          : `€${price}/${billingCycle === 'yearly' ? 'yr' : 'mo'}`}
                      </div>
                      <div className="text-[10px] text-[#8E929C] mt-1">
                        {formatQuotaCompact(tier.quotaLimit)} runs · {tier.maxUsers} seats
                      </div>
                    </div>

                    {tier.code === 'FREE' || tier.code === 'FREE_MONTHLY' ? (
                      <button
                        type="button"
                        disabled={subBusy || !authUser || !isOwnerOrAdmin}
                        onClick={() =>
                          void (tier.code === 'FREE_MONTHLY'
                            ? handleActivateFreeMonthly()
                            : handleActivateFree())
                        }
                        className="w-full py-1.5 px-2.5 rounded-lg bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-[11px] font-semibold hover:opacity-90 disabled:opacity-50"
                      >
                        {tier.code === 'FREE_MONTHLY' ? 'Activer 1 Mois (0 €)' : 'Activate Free'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={subBusy || !authUser || !isOwnerOrAdmin}
                        onClick={() => void handleStartPayPalOrder(tier.code)}
                        className="w-full py-1.5 px-2.5 rounded-lg bg-[#0070BA] hover:bg-[#005ea6] text-white text-[11px] font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>Subscribe</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {pendingOrder && (
              <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sky-900 dark:text-sky-200">
                        PayPal {pendingOrder.planCode} · €{pendingOrder.amountEur.toFixed(2)}
                      </span>
                      {!pendingOrder.requiresApproval && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-200/70 dark:bg-sky-800/60 text-sky-900 dark:text-sky-200 text-[10px] font-semibold">
                          Sandbox Preview
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-sky-700 dark:text-sky-300/80">
                      {pendingOrder.orderId}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingOrder(null)}
                      className="px-2.5 py-1 rounded-lg text-[11px] text-[#8E929C]"
                    >
                      Cancel
                    </button>
                    {pendingOrder.requiresApproval && pendingOrder.approveUrl && (
                      <a
                        href={pendingOrder.approveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <span>Approve on PayPal</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={subBusy}
                      onClick={() => void handleCaptureOrder()}
                      className="px-3 py-1.5 rounded-lg bg-[#0070BA] text-white text-[11px] font-semibold disabled:opacity-50"
                    >
                      {subBusy ? 'Confirming...' : 'Confirm Payment'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {subError && <p className="text-[11px] text-rose-500">{subError}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
