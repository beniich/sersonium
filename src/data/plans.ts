export type PlanCode = 'FREE' | 'FREE_MONTHLY' | 'PASS' | 'PRO' | 'ENTERPRISE';
export type BillingCycle = 'monthly' | 'yearly';

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  displayName: string;
  tierRank: number;
  priceMonthlyEur: number;
  priceYearlyEur: number;
  priceMonthly: number;
  priceAnnual: number;
  quotaLimit: number;
  maxUsers: number;
  description: string;
  features: string[];
}

export const PLAN_BY_CODE: Record<PlanCode, PlanDefinition> = {
  FREE: {
    code: 'FREE',
    name: 'Free Starter',
    displayName: 'Free Starter',
    tierRank: 0,
    priceMonthlyEur: 0,
    priceYearlyEur: 0,
    priceMonthly: 0,
    priceAnnual: 0,
    quotaLimit: 10_000,
    maxUsers: 2,
    description: 'Essential access for exploring 36 AI agents and basic workflows.',
    features: ['36 AI Agents Orbit', '10,000 monthly quota', 'Up to 2 team members'],
  },
  FREE_MONTHLY: {
    code: 'FREE_MONTHLY',
    name: 'Free 1 Mois (Sans IA)',
    displayName: 'Free 1 Mois (Sans Quota IA)',
    tierRank: 0,
    priceMonthlyEur: 0,
    priceYearlyEur: 0,
    priceMonthly: 0,
    priceAnnual: 0,
    quotaLimit: 0,
    maxUsers: 2,
    description: 'Accès Cockpit ERP & CAFM pendant 1 mois (30 jours) sans quota IA.',
    features: ['Accès Cockpit 30 jours', 'Catalogue 128 services', '0 jeton IA'],
  },
  PASS: {
    code: 'PASS',
    name: 'Active Pass',
    displayName: 'Active Pass',
    tierRank: 1,
    priceMonthlyEur: 99,
    priceYearlyEur: 986,
    priceMonthly: 99,
    priceAnnual: 986,
    quotaLimit: 100_000,
    maxUsers: 10,
    description: 'Supervision package with live AI orchestration and 100k monthly quota.',
    features: ['100,000 monthly quota', 'Up to 10 team members', 'Priority SLA support'],
  },
  PRO: {
    code: 'PRO',
    name: 'Pro Operations',
    displayName: 'Pro Operations',
    tierRank: 2,
    priceMonthlyEur: 299,
    priceYearlyEur: 2978,
    priceMonthly: 299,
    priceAnnual: 2978,
    quotaLimit: 1_000_000,
    maxUsers: 50,
    description: 'Full sovereign multi-tenant automation with DORA compliance.',
    features: ['1,000,000 monthly quota', 'Up to 50 team members', 'DORA audit & RBAC'],
  },
  ENTERPRISE: {
    code: 'ENTERPRISE',
    name: 'Enterprise M',
    displayName: 'Enterprise M',
    tierRank: 3,
    priceMonthlyEur: 599,
    priceYearlyEur: 5980,
    priceMonthly: 599,
    priceAnnual: 5980,
    quotaLimit: 10_000_000,
    maxUsers: 250,
    description: 'Enterprise sovereign cloud deployment with dedicated SRE support.',
    features: ['10,000,000 monthly quota', 'Up to 250 team members', '24/7 SRE & custom SSO'],
  },
};

export const PLAN_CATALOG: PlanDefinition[] = [
  PLAN_BY_CODE.FREE,
  PLAN_BY_CODE.PASS,
  PLAN_BY_CODE.PRO,
  PLAN_BY_CODE.ENTERPRISE,
];

export function normalizePlanCode(raw?: string | null): PlanCode {
  const upper = (raw ?? '').trim().toUpperCase();
  if (upper === 'FREE_MONTHLY' || upper === 'FREE_NO_AI') {
    return 'FREE_MONTHLY';
  }
  if (upper === 'PASS' || upper === 'ACTIVE PASS' || upper === 'STAGING' || upper === 'STARTER') {
    return 'PASS';
  }
  if (upper === 'PRO' || upper === 'PRO OPERATIONS') {
    return 'PRO';
  }
  if (upper === 'ENTERPRISE' || upper === 'ENTERPRISE M' || upper === 'ENTERPRISE ULTRA') {
    return 'ENTERPRISE';
  }
  return 'FREE';
}

export function normalizeBillingCycle(raw?: unknown): BillingCycle {
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'yearly' || lower === 'annual') {
      return 'yearly';
    }
  }
  return 'monthly';
}

export function getPlanAmountEur(code: PlanCode, cycle: BillingCycle): number {
  const plan = PLAN_BY_CODE[code] ?? PLAN_BY_CODE.FREE;
  return cycle === 'yearly' ? plan.priceYearlyEur : plan.priceMonthlyEur;
}

export function planCodeToOrgPlanLabel(
  code: PlanCode
): 'Free' | 'Active Pass' | 'Pro' | 'Enterprise' {
  switch (code) {
    case 'PASS':
      return 'Active Pass';
    case 'PRO':
      return 'Pro';
    case 'ENTERPRISE':
      return 'Enterprise';
    case 'FREE':
    default:
      return 'Free';
  }
}
