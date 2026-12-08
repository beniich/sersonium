import type { OrgPlan } from './organizations.ts';

export type PlanCode = 'FREE' | 'FREE_MONTHLY' | 'PASS' | 'PRO' | 'ENTERPRISE';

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
  FREE_MONTHLY: {
    code: 'FREE_MONTHLY',
    name: 'Free 1 Mois (Sans IA)',
    displayName: 'Free 1 Mois (Sans Quota IA)',
    tierRank: 0,
    priceMonthly: 0,
    priceMonthlyEur: 0,
    priceAnnual: 0,
    priceYearlyEur: 0,
    quotaLimit: 0,
    maxUsers: 2,
    description: 'Accès Cockpit ERP & CAFM pendant 1 mois (30 jours) sans quota de jetons IA.',
    features: [
      'Accès Cockpit ERP & CAFM (30 jours)',
      'Catalogue 128 services & télémétrie',
      '0 jeton IA (sans quota IA)',
    ],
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
export const PLAN_CATALOG: PlanDefinition[] = [PLANS.FREE_MONTHLY, PLANS.FREE, PLANS.PASS, PLANS.ENTERPRISE];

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
  if (upper === 'FREE_MONTHLY' || upper === 'FREE_NO_AI') return 'FREE_MONTHLY';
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

// ── Compatibilité ERP classique (SettingsPage / PricingPage) ────────────────
export type PlanId = 'free' | 'silver' | 'pro' | 'enterprise';

export interface PlanDefinitionERP {
  id: PlanId;
  tier: PlanId;
  tierKey: 'FREE' | 'FREE_MONTHLY' | 'STARTER' | 'SILVER' | 'PRO' | 'ENTERPRISE';
  name: string;
  tagline: string;
  price: number;
  yearlyPrice: number;
  period: string;
  badgeLabel?: string;
  recommended?: boolean;
  features: string[];
  limitations?: string[];
  badgeColor: string;
  accentColor: string;
  borderClass: string;
  buttonLabel: string;
}

export const ERP_PLANS: PlanDefinitionERP[] = [
  {
    id: 'free',
    tier: 'free',
    tierKey: 'FREE_MONTHLY',
    name: 'Free 1 Mois (Sans IA)',
    tagline: 'Accès Cockpit 30 jours sans quota IA',
    price: 0,
    yearlyPrice: 0,
    period: '1 mois',
    badgeLabel: 'Gratuit · 1 Mois',
    features: [
      'Accès Cockpit ERP & CAFM (30 jours)',
      'Catalogue 128 services & télémétrie',
      '0 jeton IA (sans quota IA)',
      'Support communauté (48h)',
    ],
    limitations: ['Sans quota de jetons IA (0 jeton)', 'Pas de temps réel Kafka'],
    badgeColor: 'text-emerald-400',
    accentColor: '#10b981',
    borderClass: 'border-emerald-500/30',
    buttonLabel: 'Activer Free 1 Mois (0 €)',
  },
  {
    id: 'silver',
    tier: 'silver',
    tierKey: 'SILVER',
    name: 'BIM Foundation',
    tagline: 'Pour les pilotes et déploiements PME',
    price: 49,
    yearlyPrice: 39,
    period: 'par mois',
    badgeLabel: 'Starter',
    features: [
      '1 Jumeau spatial statique',
      "Télémétrie d'énergie basique",
      '100 000 jetons IA / mois',
      '5 nœuds Edge réels',
      'Support e-mail (24h)',
      'Audit logs 7 jours',
    ],
    badgeColor: 'text-blue-400',
    accentColor: '#3b82f6',
    borderClass: 'border-blue-500/20',
    buttonLabel: 'Choisir BIM Foundation',
  },
  {
    id: 'pro',
    tier: 'pro',
    tierKey: 'PRO',
    name: 'Hypervision Twin',
    tagline: 'Pour les équipes opérationnelles avancées',
    price: 99,
    yearlyPrice: 79,
    period: 'par mois',
    badgeLabel: 'Le Plus Populaire',
    recommended: true,
    features: [
      'Jumeaux 3D immersifs illimités',
      'Pipeline Kafka temps réel sub-seconde',
      '1 000 000 jetons IA / mois',
      'Rapports ESG CSRD automatisés',
      'ZTNA Zero-Trust Network Access',
      'Alertes prédictives ML',
      'Support prioritaire (4h)',
    ],
    badgeColor: 'text-orange-400',
    accentColor: '#f97316',
    borderClass: 'border-orange-500/20',
    buttonLabel: 'Débloquer Hypervision Pro',
  },
  {
    id: 'enterprise',
    tier: 'enterprise',
    tierKey: 'ENTERPRISE',
    name: 'Sovereign Fleet',
    tagline: 'Déploiement souverain sur site',
    price: 299,
    yearlyPrice: 239,
    period: 'par mois',
    badgeLabel: 'Enterprise',
    features: [
      'Appliance souveraine on-premises',
      'HSM chiffrement matériel ZTNA',
      'Jetons IA illimités (100M/mois)',
      'SLA 99.99% + support dédié 24/7',
      'CSRD / DORA / NIS2 compliance',
      'Multi-site fleet management',
      'Custom API + webhooks',
      'Audit forensique illimité',
    ],
    badgeColor: 'text-purple-400',
    accentColor: '#a855f7',
    borderClass: 'border-purple-500/20',
    buttonLabel: 'Déployer Enterprise',
  },
];

export const getPlanById = (id: PlanId): PlanDefinitionERP =>
  ERP_PLANS.find((p) => p.id === id) ?? ERP_PLANS[0];

export const getPlanByTierKey = (tierKey: string): PlanDefinitionERP =>
  ERP_PLANS.find((p) => p.tierKey === tierKey.toUpperCase()) ?? ERP_PLANS[0];
