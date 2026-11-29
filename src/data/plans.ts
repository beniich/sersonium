import type { OrgPlan } from './organizations.ts';

export type PlanCode = 'FREE' | 'PASS' | 'PRO' | 'ENTERPRISE';

export type BillingCycle = 'monthly' | 'annual' | 'yearly';

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  displayName?: string;
  tierRank: number;
  priceMonthly: number;
  priceMonthlyEur?: number;
  priceAnnual: number;
  priceYearlyEur?: number;
  quotaLimit: number;
  maxUsers: number;
  description: string;
  features: string[];
}

export const PLANS: Record<PlanCode, PlanDefinition> = {
  FREE: {
    code: 'FREE',
    name: 'Free Starter',
    displayName: 'Free Starter',
    tierRank: 0,
    priceMonthly: 0,
    priceMonthlyEur: 0,
    priceAnnual: 0,
    priceYearlyEur: 0,
    quotaLimit: 10000,
    maxUsers: 2,
    description: 'Essential access for exploring 36 AI agents and basic workflow runs.',
    features: ['36 AI Agents Orbit', '10,000 requests monthly quota', 'Standard community support'],
  },
  PASS: {
    code: 'PASS',
    name: 'Active Pass',
    displayName: 'Active Pass',
    tierRank: 1,
    priceMonthly: 99,
    priceMonthlyEur: 99,
    priceAnnual: 986,
    priceYearlyEur: 986,
    quotaLimit: 100000,
    maxUsers: 10,
    description: 'Full-throttle operational access with priority agent execution and active passes.',
    features: ['Unlimited 36 Agent runs', '100,000 monthly quota', 'Stripe & HubSpot live sync', 'Priority support'],
  },
  PRO: {
    code: 'PRO',
    name: 'Active Pass',
    displayName: 'Active Pass',
    tierRank: 1,
    priceMonthly: 99,
    priceMonthlyEur: 99,
    priceAnnual: 986,
    priceYearlyEur: 986,
    quotaLimit: 100000,
    maxUsers: 10,
    description: 'Full-throttle operational access with priority agent execution and active passes.',
    features: ['Unlimited 36 Agent runs', '100,000 monthly quota', 'Stripe & HubSpot live sync', 'Priority support'],
  },
  ENTERPRISE: {
    code: 'ENTERPRISE',
    name: 'Enterprise M',
    displayName: 'Enterprise M',
    tierRank: 2,
    priceMonthly: 299,
    priceMonthlyEur: 299,
    priceAnnual: 2978,
    priceYearlyEur: 2978,
    quotaLimit: 1000000,
    maxUsers: 999,
    description: 'Dedicated Zero-Trust multi-tenant infrastructure with custom SLA and unlimited throughput.',
    features: ['Unlimited quota', 'Dedicated tenant isolation', 'Custom agent orchestration', '24/7 SLA guarantee'],
  },
};

export const PLAN_BY_CODE: Record<string, PlanDefinition> = PLANS;
export const PLAN_CATALOG: PlanDefinition[] = [PLANS.FREE, PLANS.PASS, PLANS.ENTERPRISE];

export function normalizeBillingCycle(cycle?: unknown): 'monthly' | 'yearly' {
  if (typeof cycle === 'string') {
    const lower = cycle.trim().toLowerCase();
    if (lower === 'yearly' || lower === 'annual') {
      return 'yearly';
    }
  }
  return 'monthly';
}

export function normalizePlanCode(code?: string): PlanCode {
  if (!code) return 'FREE';
  const upper = code.toUpperCase();
  if (upper === 'PRO') return 'PRO';
  if (upper === 'PASS' || upper === 'ACTIVE PASS' || upper === 'ACTIVE') return 'PASS';
  if (upper === 'ENTERPRISE' || upper === 'ENTERPRISE M') return 'ENTERPRISE';
  return 'FREE';
}

export function planCodeToOrgPlanLabel(code?: string): OrgPlan {
  const normalized = normalizePlanCode(code);
  if (normalized === 'PASS' || normalized === 'PRO') return 'Active Pass';
  if (normalized === 'ENTERPRISE') return 'Enterprise M';
  return 'FREE';
}

export function getPlanAmountEur(code: PlanCode, cycle: BillingCycle = 'monthly'): number {
  const plan = PLANS[code] || PLANS.FREE;
  return normalizeBillingCycle(cycle) === 'yearly'
    ? (plan.priceYearlyEur ?? plan.priceAnnual)
    : (plan.priceMonthlyEur ?? plan.priceMonthly);
}
