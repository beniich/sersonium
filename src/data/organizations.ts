export type OrgPlan =
  | 'FREE'
  | 'Active Pass'
  | 'Enterprise M'
  | 'Free'
  | 'Pro'
  | 'Enterprise'
  | 'Starter'
  | 'Staging';

export type AvatarAccent = 'slate' | 'cobalt' | 'emerald' | 'terracotta';

export interface UserNotificationPreferences {
  emailDigest: boolean;
  approvalAlerts: boolean;
  securityAlerts: boolean;
}

export interface Organization {
  id: string;
  name: string;
  plan: OrgPlan;
  planCode?: string;
  initials: string;
  quotaLimit: number;
  quotaUsed: number;
  passActive?: boolean;
  passExpiresAt?: string;
  subscriptionStatus?: string;
  subscriptionCycle?: string;
  subscriptionExpiresAt?: string | null;
  paypalSubscriptionId?: string | null;
  membersCount: number;
  trialUsedAt?: string | null;
  trialEndsAt?: string | null;
  trialType?: 'gmail_24h' | 'discovery_10d' | null;
  gmailTrialUsedAt?: string | null;
  gmailTrialEmail?: string | null;
  passDaysLeft?: number;
  passHoursLeft?: number;
  accentTone?: string;
}

export interface OrgMember {
  id: string;
  name: string;
  email: string;
  role: 'Owner' | 'Admin' | 'Member' | 'Operator' | 'Viewer';
  tenantId: string;
  initials: string;
  isActive: boolean;
  hasPassword?: boolean;
  googleConnected?: boolean;
  googleEmail?: string | null;
  lastActive?: string;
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
    id: 'org-enterprise-m',
    name: 'Enterprise M',
    plan: 'Enterprise M',
    planCode: 'ENTERPRISE',
    initials: 'EM',
    quotaLimit: 1000000,
    quotaUsed: 154000,
    passActive: true,
    passExpiresAt: '2026-12-31T23:59:59Z',
    subscriptionStatus: 'active',
    membersCount: 4,
    passDaysLeft: 10,
    passHoursLeft: 12,
  },
  {
    id: 'org-alpha-labs',
    name: 'Alpha Labs AI',
    plan: 'Active Pass',
    planCode: 'PASS',
    initials: 'AL',
    quotaLimit: 100000,
    quotaUsed: 38200,
    passActive: true,
    passExpiresAt: '2026-12-10T12:00:00Z',
    subscriptionStatus: 'active',
    membersCount: 2,
    passDaysLeft: 7,
    passHoursLeft: 4,
  },
  {
    id: 'org-nexus-corp',
    name: 'Nexus Corp',
    plan: 'FREE',
    planCode: 'FREE',
    initials: 'NC',
    quotaLimit: 10000,
    quotaUsed: 2150,
    passActive: false,
    subscriptionStatus: 'free',
    membersCount: 1,
    passDaysLeft: 0,
    passHoursLeft: 0,
  },
  {
    id: 'org-vanguard',
    name: 'Vanguard Media',
    plan: 'Active Pass',
    planCode: 'PASS',
    initials: 'VM',
    quotaLimit: 100000,
    quotaUsed: 78900,
    passActive: true,
    passExpiresAt: '2026-12-15T18:30:00Z',
    subscriptionStatus: 'active',
    membersCount: 3,
    passDaysLeft: 9,
    passHoursLeft: 22,
  },
];

export const INITIAL_MEMBERS: OrgMember[] = [
  {
    id: 'usr-dana',
    name: 'Dana Kim',
    email: 'dana.kim@sensorium.test',
    role: 'Owner',
    tenantId: 'org-enterprise-m',
    initials: 'DK',
    isActive: true,
    lastActive: 'Just now',
  },
  {
    id: 'usr-alex',
    name: 'Alex Rivera',
    email: 'alex@alphalabs.test',
    role: 'Admin',
    tenantId: 'org-alpha-labs',
    initials: 'AR',
    isActive: true,
    lastActive: '5m ago',
  },
  {
    id: 'usr-sarah',
    name: 'Sarah Chen',
    email: 'sarah@nexuscorp.test',
    role: 'Member',
    tenantId: 'org-nexus-corp',
    initials: 'SC',
    isActive: false,
    lastActive: '2h ago',
  },
  {
    id: 'usr-marc',
    name: 'Marc Vane',
    email: 'marc@vanguard.test',
    role: 'Admin',
    tenantId: 'org-vanguard',
    initials: 'MV',
    isActive: true,
    lastActive: '12m ago',
  },
];
