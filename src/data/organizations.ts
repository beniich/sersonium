import type { PlanCode } from './plans';

export type OrgPlan = 'Free' | 'Starter' | 'Staging' | 'Active Pass' | 'Pro' | 'Enterprise';
export type AvatarAccent = 'slate' | 'cobalt' | 'emerald' | 'terracotta';

export interface UserNotificationPreferences {
  emailDigest: boolean;
  approvalAlerts: boolean;
  securityAlerts: boolean;
}

export interface Organization {
  id: string;
  name: string;
  initials: string;
  plan: OrgPlan;
  planCode?: PlanCode;
  membersCount: number;
  quotaUsed: number;
  quotaLimit: number;
  passDaysLeft?: number;
  passHoursLeft?: number;
  accentTone?: 'lime' | 'neutral';
  subscriptionStatus?: 'active' | 'trialing' | 'pending' | 'canceled' | 'inactive' | 'past_due';
  subscriptionCycle?: 'monthly' | 'yearly';
  subscriptionExpiresAt?: string | null;
  paypalSubscriptionId?: string | null;
  trialType?: '7d_card' | 'gmail_7d' | 'none' | string | null;
  trialUsedAt?: string | null;
  trialEndsAt?: string | null;
  gmailTrialUsedAt?: string | null;
  gmailTrialEmail?: string | null;
}

export interface OrgMember {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: 'Owner' | 'Admin' | 'Operator' | 'Viewer' | 'Member';
  initials: string;
  isActive: boolean;
  hasPassword?: boolean;
  googleConnected?: boolean;
  googleEmail?: string | null;
  lastLoginAt?: string | null;
  createdAt?: string;
  jobTitle?: string;
  department?: string;
  phone?: string;
  location?: string;
  bio?: string;
  avatarDataUrl?: string | null;
  avatarAccent?: AvatarAccent;
  language?: 'fr' | 'en';
  timezone?: string;
  notifications?: UserNotificationPreferences;
}

export const INITIAL_ORGANIZATIONS: Organization[] = [
  {
    id: 'org-entreprise-m',
    name: 'Enterprise M',
    initials: 'EM',
    plan: 'Enterprise',
    planCode: 'ENTERPRISE',
    membersCount: 42,
    quotaUsed: 14200,
    quotaLimit: 100000,
    passDaysLeft: 28,
    passHoursLeft: 12,
    accentTone: 'lime',
    subscriptionStatus: 'active',
    subscriptionCycle: 'monthly',
  },
  {
    id: 'org-studio-nova',
    name: 'Studio Nova',
    initials: 'SN',
    plan: 'Pro',
    planCode: 'PRO',
    membersCount: 12,
    quotaUsed: 6400,
    quotaLimit: 25000,
    passDaysLeft: 18,
    passHoursLeft: 4,
    accentTone: 'neutral',
    subscriptionStatus: 'active',
    subscriptionCycle: 'monthly',
  },
  {
    id: 'org-acme-staging',
    name: 'Acme Corp Dev',
    initials: 'AC',
    plan: 'Staging',
    planCode: 'PASS',
    membersCount: 6,
    quotaUsed: 2100,
    quotaLimit: 50000,
    passDaysLeft: 9,
    passHoursLeft: 16,
    accentTone: 'neutral',
    subscriptionStatus: 'trialing',
    subscriptionCycle: 'monthly',
  },
  {
    id: 'org-personal',
    name: 'Personal / Sandbox',
    initials: 'PS',
    plan: 'Free',
    planCode: 'FREE',
    membersCount: 1,
    quotaUsed: 120,
    quotaLimit: 10000,
    passDaysLeft: 0,
    passHoursLeft: 0,
    accentTone: 'neutral',
    subscriptionStatus: 'active',
    subscriptionCycle: 'monthly',
  },
];

export const INITIAL_MEMBERS: OrgMember[] = [
  {
    id: 'mem-1',
    tenantId: 'org-entreprise-m',
    name: 'Alexandre Benichou',
    email: 'beniich.contact@gmail.com',
    role: 'Owner',
    initials: 'AB',
    isActive: true,
    googleConnected: true,
    googleEmail: 'beniich.contact@gmail.com',
  },
  {
    id: 'mem-2',
    tenantId: 'org-entreprise-m',
    name: 'Camille Laurent',
    email: 'camille@sensorium-cafm.io',
    role: 'Admin',
    initials: 'CL',
    isActive: true,
  },
  {
    id: 'mem-3',
    tenantId: 'org-entreprise-m',
    name: 'Thomas Moreau',
    email: 'thomas@sensorium-cafm.io',
    role: 'Operator',
    initials: 'TM',
    isActive: true,
  },
];
