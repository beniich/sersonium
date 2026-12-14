import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import type {
  AvatarAccent,
  OrgMember,
  Organization,
  UserNotificationPreferences,
} from '../../data/organizations';
import { authApi } from '../../services/orbitApiClient';
import { formatQuotaCompact } from '../../utils/organizations';

type ProfileTab = 'identity' | 'preferences' | 'security';

interface ProfileViewProps {
  user: OrgMember;
  activeOrg: Organization | null;
  isGoogleConnected: boolean;
  connectedEmail: string | null;
  isDark: boolean;
  onToggleDark: () => void;
  onUserUpdated: (user: OrgMember) => void;
  onOpenGoogleModal: () => void;
  onOpenSubscriptionModal: () => void;
  onLogout: () => Promise<void>;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

const AVATAR_ACCENT_OPTIONS: {
  id: AvatarAccent;
  label: string;
  swatchClass: string;
  surfaceClass: string;
}[] = [
  {
    id: 'slate',
    label: 'Slate',
    swatchClass: 'bg-slate-800 dark:bg-slate-200',
    surfaceClass: 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900',
  },
  {
    id: 'cobalt',
    label: 'Cobalt',
    swatchClass: 'bg-[#0066FF]',
    surfaceClass: 'bg-[#0056D2] text-white dark:bg-[#2563EB] dark:text-white',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    swatchClass: 'bg-emerald-700',
    surfaceClass: 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white',
  },
  {
    id: 'terracotta',
    label: 'Terracotta',
    swatchClass: 'bg-[#C2410C]',
    surfaceClass: 'bg-[#B45309] text-white dark:bg-[#D97706] dark:text-white',
  },
];

const TIMEZONE_OPTIONS = [
  { value: 'Europe/Paris', label: 'Europe / Paris (UTC+1/+2)' },
  { value: 'Africa/Casablanca', label: 'Africa / Casablanca (UTC+1)' },
  { value: 'Europe/London', label: 'Europe / London (UTC+0/+1)' },
  { value: 'America/New_York', label: 'America / New York (UTC-5/-4)' },
  { value: 'UTC', label: 'Coordinated Universal Time (UTC)' },
];

const DEFAULT_NOTIFICATIONS: UserNotificationPreferences = {
  emailDigest: true,
  approvalAlerts: true,
  securityAlerts: true,
};

function resizeAvatarImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      reject(new Error('Accepted formats: PNG, JPEG, or WebP.'));
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      reject(new Error('Photo must not exceed 4 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing unavailable.'));
          return;
        }
        const minDim = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - minDim) / 2);
        const sy = Math.max(0, (img.height - minDim) / 2);
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function formatReadableDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function computeInitialsPreview(name: string, fallback: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return fallback || 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ProfileView({
  user,
  activeOrg,
  isGoogleConnected,
  connectedEmail,
  isDark,
  onToggleDark,
  onUserUpdated,
  onOpenGoogleModal,
  onOpenSubscriptionModal,
  onLogout,
  onNotify,
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<ProfileTab>('identity');

  // Profile form state
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [jobTitle, setJobTitle] = useState(user.jobTitle ?? '');
  const [department, setDepartment] = useState(user.department ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [location, setLocation] = useState(user.location ?? '');
  const [bio, setBio] = useState(user.bio ?? '');
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(user.avatarDataUrl ?? null);
  const [avatarAccent, setAvatarAccent] = useState<AvatarAccent>(user.avatarAccent ?? 'slate');
  const [language, setLanguage] = useState<'fr' | 'en'>(user.language ?? 'en');
  const [timezone, setTimezone] = useState(user.timezone ?? 'Europe/Paris');
  const [notifications, setNotifications] = useState<UserNotificationPreferences>(
    user.notifications ?? DEFAULT_NOTIFICATIONS
  );

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync local draft when backing user prop changes from server refresh
  useEffect(() => {
    setName(user.name);
    setEmail(user.email);
    setJobTitle(user.jobTitle ?? '');
    setDepartment(user.department ?? '');
    setPhone(user.phone ?? '');
    setLocation(user.location ?? '');
    setBio(user.bio ?? '');
    setAvatarDataUrl(user.avatarDataUrl ?? null);
    setAvatarAccent(user.avatarAccent ?? 'slate');
    setLanguage(user.language ?? 'en');
    setTimezone(user.timezone ?? 'Europe/Paris');
    setNotifications(user.notifications ?? DEFAULT_NOTIFICATIONS);
  }, [user]);

  const isDirty = useMemo(() => {
    const baseNotif = user.notifications ?? DEFAULT_NOTIFICATIONS;
    return (
      name.trim() !== user.name ||
      email.trim().toLowerCase() !== user.email.toLowerCase() ||
      jobTitle.trim() !== (user.jobTitle ?? '') ||
      department.trim() !== (user.department ?? '') ||
      phone.trim() !== (user.phone ?? '') ||
      location.trim() !== (user.location ?? '') ||
      bio.trim() !== (user.bio ?? '') ||
      (avatarDataUrl ?? null) !== (user.avatarDataUrl ?? null) ||
      avatarAccent !== (user.avatarAccent ?? 'slate') ||
      language !== (user.language ?? 'en') ||
      timezone !== (user.timezone ?? 'Europe/Paris') ||
      notifications.emailDigest !== baseNotif.emailDigest ||
      notifications.approvalAlerts !== baseNotif.approvalAlerts ||
      notifications.securityAlerts !== baseNotif.securityAlerts
    );
  }, [
    name,
    email,
    jobTitle,
    department,
    phone,
    location,
    bio,
    avatarDataUrl,
    avatarAccent,
    language,
    timezone,
    notifications,
    user,
  ]);

  const activeAccentConfig =
    AVATAR_ACCENT_OPTIONS.find((opt) => opt.id === avatarAccent) ?? AVATAR_ACCENT_OPTIONS[0];
  const previewInitials = computeInitialsPreview(name, user.initials);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileFeedback(null);
    try {
      const dataUrl = await resizeAvatarImage(file);
      setAvatarDataUrl(dataUrl);
    } catch (err) {
      setProfileFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Unable to load this photo.',
      });
    }
  };

  const handleResetDraft = () => {
    setName(user.name);
    setEmail(user.email);
    setJobTitle(user.jobTitle ?? '');
    setDepartment(user.department ?? '');
    setPhone(user.phone ?? '');
    setLocation(user.location ?? '');
    setBio(user.bio ?? '');
    setAvatarDataUrl(user.avatarDataUrl ?? null);
    setAvatarAccent(user.avatarAccent ?? 'slate');
    setLanguage(user.language ?? 'en');
    setTimezone(user.timezone ?? 'Europe/Paris');
    setNotifications(user.notifications ?? DEFAULT_NOTIFICATIONS);
    setProfileFeedback(null);
  };

  const handleSaveProfile = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (savingProfile) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName) {
      setProfileFeedback({ tone: 'error', message: 'Full name is required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setProfileFeedback({ tone: 'error', message: 'Invalid work email address.' });
      return;
    }

    setSavingProfile(true);
    setProfileFeedback(null);

    try {
      const res = await authApi.updateProfile({
        name: trimmedName,
        email: trimmedEmail,
        jobTitle: jobTitle.trim(),
        department: department.trim(),
        phone: phone.trim(),
        location: location.trim(),
        bio: bio.trim(),
        avatarDataUrl,
        avatarAccent,
        language,
        timezone,
        notifications,
      });
      onUserUpdated(res.user);
      setProfileFeedback({
        tone: 'success',
        message: 'Profile updated and synced to your workspace.',
      });
      onNotify('success', 'Your profile information has been saved.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to update profile.';
      setProfileFeedback({ tone: 'error', message: msg });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;
    setPasswordFeedback(null);

    if (user.hasPassword !== false && !currentPassword) {
      setPasswordFeedback({
        tone: 'error',
        message: 'Please enter your current password.',
      });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordFeedback({
        tone: 'error',
        message: 'New password must be at least 8 characters.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        tone: 'error',
        message: 'New password confirmation does not match.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      const res = await authApi.changePassword({
        currentPassword: user.hasPassword !== false ? currentPassword : undefined,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onUserUpdated({ ...user, hasPassword: res.hasPassword });
      setPasswordFeedback({
        tone: 'success',
        message: 'Password updated successfully.',
      });
      onNotify('success', 'Password changed.');
    } catch (err) {
      setPasswordFeedback({
        tone: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Error changing password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const pwdHasLength = newPassword.length >= 8;
  const pwdHasUpperOrNum = /[A-Z0-9]/.test(newPassword);

  return (
    <div
      data-testid="user-profile-view"
      className="w-full max-w-[1200px] mx-auto pb-8 space-y-6"
    >
      {/* Editorial Top Identity Banner */}
      <section className="rounded-2xl bg-white dark:bg-[#1a1c1f] border border-slate-200/90 dark:border-white/[0.08] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-5 min-w-0">
            {/* Avatar Frame */}
            <div className="relative shrink-0">
              {avatarDataUrl ? (
                <img
                  src={avatarDataUrl}
                  alt={name || user.name}
                  className="w-20 h-20 rounded-2xl object-cover border border-slate-200 dark:border-white/15"
                />
              ) : (
                <div
                  className={`w-20 h-20 rounded-2xl flex items-center justify-center text-2xl font-bold tracking-tight transition-colors ${activeAccentConfig.surfaceClass}`}
                >
                  {previewInitials}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleAvatarSelected(e)}
                className="hidden"
                aria-label="Upload profile photo"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Change profile photo"
                title="Upload a photo (PNG, JPEG, WebP)"
                className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-xl bg-white dark:bg-[#25282c] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-100 hover:border-slate-400 dark:hover:border-white/30 flex items-center justify-center shadow-xs transition cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Identity Typography & Clean Unboxed Metadata */}
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  {name.trim() || user.name}
                </h2>
                {isDirty && (
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
                    Unsaved changes
                  </span>
                )}
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 truncate">
                {jobTitle.trim() || 'SENSORIUM Operator'}
                {department.trim() ? ` · ${department.trim()}` : ''}
              </p>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {user.role}
                </span>
                {activeOrg && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activeOrg.name}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>Member since {formatReadableDate(user.createdAt)}</span>
              </div>
            </div>
          </div>

          {/* Primary Save Action Cluster */}
          {activeTab !== 'security' && (
            <div className="flex items-center gap-2.5 shrink-0">
              {isDirty && (
                <button
                  type="button"
                  onClick={handleResetDraft}
                  disabled={savingProfile}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSaveProfile()}
                disabled={savingProfile || !isDirty}
                data-testid="profile-save-button"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {savingProfile ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Main 12-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Summary & Workspace Context Rail */}
        <aside className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#1a1c1f] border border-slate-200/90 dark:border-white/[0.08] p-6 space-y-6">
          {/* Avatar Appearance Controls */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              Avatar Appearance
            </h3>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {AVATAR_ACCENT_OPTIONS.map((opt) => {
                  const selected = avatarAccent === opt.id && !avatarDataUrl;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setAvatarAccent(opt.id);
                        if (avatarDataUrl) setAvatarDataUrl(null);
                      }}
                      title={`${opt.label} monogram`}
                      aria-label={`${opt.label} monogram color`}
                      className={`w-7 h-7 rounded-lg ${opt.swatchClass} flex items-center justify-center transition cursor-pointer ${
                        selected
                          ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-[#1a1c1f]'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5 text-white dark:text-slate-900" />}
                    </button>
                  );
                })}
              </div>

              {avatarDataUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarDataUrl(null)}
                  className="inline-flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove photo</span>
                </button>
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-white/[0.06]" />

          {/* Clean Hairline Account Metadata */}
          <div className="space-y-3.5 text-xs">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              Account Information
            </h3>

            <dl className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-2 shrink-0">
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email</span>
                </dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 truncate text-right">
                  {email || user.email}
                </dd>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-2 shrink-0">
                  <Phone className="w-3.5 h-3.5" />
                  <span>Phone</span>
                </dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 truncate text-right tabular-nums">
                  {phone.trim() || 'Not specified'}
                </dd>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-2 shrink-0">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Site</span>
                </dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 truncate text-right">
                  {location.trim() || 'Not specified'}
                </dd>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Last login</dt>
                <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums">
                  {formatReadableDate(user.lastLoginAt)}
                </dd>
              </div>

              {activeOrg && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Workspace quota</dt>
                  <dd className="font-mono text-[11px] text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatQuotaCompact(activeOrg.quotaUsed)} /{' '}
                    {formatQuotaCompact(activeOrg.quotaLimit)}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <div className="border-t border-slate-100 dark:border-white/[0.06]" />

          {/* Secondary Account Actions */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={onOpenSubscriptionModal}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] transition cursor-pointer"
            >
              <span>Subscription &amp; Billing</span>
              <span className="text-[11px] text-slate-400 font-mono">
                {activeOrg?.plan ?? 'Starter'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void onLogout()}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/30 transition cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </span>
            </button>
          </div>
        </aside>

        {/* Right Structured Editor */}
        <section className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#1a1c1f] border border-slate-200/90 dark:border-white/[0.08] overflow-hidden">
          {/* Segmented Tab Navigation */}
          <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="User profile sections"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#111317] border border-slate-200/70 dark:border-white/[0.06]"
            >
              {(
                [
                  { id: 'identity', label: 'Identity & Contact', icon: UserIcon },
                  { id: 'preferences', label: 'Preferences', icon: Sun },
                  { id: 'security', label: 'Security', icon: ShieldCheck },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setProfileFeedback(null);
                      setPasswordFeedback(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-[#25282c] text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-6 sm:p-8">
            {/* Inline Feedback Banner */}
            {profileFeedback && activeTab !== 'security' && (
              <div
                role="status"
                className={`mb-6 px-4 py-3 rounded-xl border text-xs font-medium ${
                  profileFeedback.tone === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
                }`}
              >
                {profileFeedback.message}
              </div>
            )}

            {/* TAB 1: IDENTITY & CONTACT */}
            {activeTab === 'identity' && (
              <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={80}
                      required
                      placeholder="Alexandre Benichou"
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40 transition"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Work Email
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      maxLength={120}
                      required
                      placeholder="name@company.com"
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40 transition"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-job-title"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Job Title / Role
                    </label>
                    <input
                      id="profile-job-title"
                      type="text"
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      maxLength={80}
                      placeholder="Director of Operations & CAFM"
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40 transition"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-department"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Department / Division
                    </label>
                    <input
                      id="profile-department"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      maxLength={80}
                      placeholder="Engineering & Maintenance"
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40 transition"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-phone"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Phone
                    </label>
                    <input
                      id="profile-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      maxLength={32}
                      placeholder="+33 6 12 34 56 78"
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-slate-900 dark:focus:border-white/40 transition"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-location"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Site / City
                    </label>
                    <input
                      id="profile-location"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      maxLength={80}
                      placeholder="Paris · La Défense Campus"
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40 transition"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="profile-bio"
                      className="text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Bio &amp; Operational Responsibilities
                    </label>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {bio.length}/400
                    </span>
                  </div>
                  <textarea
                    id="profile-bio"
                    rows={4}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={400}
                    placeholder="Describe your operational scope, supervised sites, or team guidelines..."
                    className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40 transition resize-none"
                  />
                </div>
              </form>
            )}

            {/* TAB 2: PREFERENCES */}
            {activeTab === 'preferences' && (
              <div className="space-y-8">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="profile-language"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Preferred Language
                    </label>
                    <select
                      id="profile-language"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as 'fr' | 'en')}
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40"
                    >
                      <option value="en">English</option>
                      <option value="fr">French</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-timezone"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Time Zone
                    </label>
                    <select
                      id="profile-timezone"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40"
                    >
                      {TIMEZONE_OPTIONS.map((tz) => (
                        <option key={tz.value} value={tz.value}>
                          {tz.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="border-t border-slate-100 dark:border-white/[0.06] pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Display Theme
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Switch between editorial light mode and high-contrast dark mode.
                    </p>
                  </div>

                  <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#111317] border border-slate-200/70 dark:border-white/[0.06] shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (isDark) onToggleDark();
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        !isDark
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>Light</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isDark) onToggleDark();
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        isDark
                          ? 'bg-[#25282c] text-white shadow-2xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>Dark</span>
                    </button>
                  </div>
                </div>

                <div className="border-t border-slate-100 dark:border-white/[0.06] pt-6 space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Operational Notifications
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Choose which alerts are sent for your tenant.
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {(
                      [
                        {
                          key: 'emailDigest',
                          title: 'Email Activity Digest',
                          desc: 'Daily summary of Orbit runs and generated deliverables.',
                        },
                        {
                          key: 'approvalAlerts',
                          title: 'Human Approval Alerts',
                          desc: 'Immediate notification when an agent requests validation.',
                        },
                        {
                          key: 'securityAlerts',
                          title: 'Zero-Trust Security Alerts',
                          desc: 'Password changes, logins, and IAM updates.',
                        },
                      ] as const
                    ).map((item) => {
                      const enabled = notifications[item.key];
                      return (
                        <div
                          key={item.key}
                          className="py-3.5 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white">
                              {item.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {item.desc}
                            </div>
                          </div>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            aria-label={item.title}
                            onClick={() =>
                              setNotifications((prev) => ({
                                ...prev,
                                [item.key]: !prev[item.key],
                              }))
                            }
                            className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                              enabled
                                ? 'bg-slate-900 dark:bg-white'
                                : 'bg-slate-200 dark:bg-white/15'
                            }`}
                          >
                            <span
                              className={`block w-5 h-5 rounded-full transition-transform ${
                                enabled
                                  ? 'translate-x-4 bg-white dark:bg-slate-900'
                                  : 'translate-x-0 bg-white dark:bg-slate-300'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: SECURITY & PASSWORD */}
            {activeTab === 'security' && (
              <div className="space-y-8">
                {/* Google Identity Link Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100 dark:border-white/[0.06]">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Google Workspace Identity
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isGoogleConnected
                        ? `Linked Google account: ${connectedEmail || user.googleEmail || user.email}`
                        : 'No Google account linked to this session.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenGoogleModal}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.12] text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.05] transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isGoogleConnected ? 'Manage Google Link' : 'Link Google'}
                  </button>
                </div>

                {/* Password Form */}
                <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-5">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      <span>
                        {user.hasPassword !== false
                          ? 'Change Password'
                          : 'Set Local Password'}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {user.hasPassword !== false
                        ? 'Choose a strong password of at least 8 characters.'
                        : 'Your account was created via Google. Add a password to sign in with email as well.'}
                    </p>
                  </div>

                  {passwordFeedback && (
                    <div
                      role="status"
                      className={`px-4 py-3 rounded-xl border text-xs font-medium ${
                        passwordFeedback.tone === 'success'
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
                          : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      {passwordFeedback.message}
                    </div>
                  )}

                  {user.hasPassword !== false && (
                    <div>
                      <label
                        htmlFor="profile-current-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Current Password
                      </label>
                      <div className="relative">
                        <input
                          id="profile-current-password"
                          type={showCurrentPwd ? 'text' : 'password'}
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          autoComplete="current-password"
                          className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] pl-3.5 pr-10 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPwd((v) => !v)}
                          aria-label={
                            showCurrentPwd
                              ? 'Hide current password'
                              : 'Show current password'
                          }
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                        >
                          {showCurrentPwd ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="profile-new-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        New Password
                      </label>
                      <div className="relative">
                        <input
                          id="profile-new-password"
                          type={showNewPwd ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          autoComplete="new-password"
                          className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] pl-3.5 pr-10 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPwd((v) => !v)}
                          aria-label={
                            showNewPwd
                              ? 'Hide new password'
                              : 'Show new password'
                          }
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                        >
                          {showNewPwd ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="profile-confirm-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Confirm Password
                      </label>
                      <input
                        id="profile-confirm-password"
                        type={showNewPwd ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        className="w-full rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-slate-900 dark:focus:border-white/40"
                      />
                    </div>
                  </div>

                  {/* Clean text validation criteria */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span
                      className={
                        pwdHasLength ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''
                      }
                    >
                      8 characters minimum
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        pwdHasUpperOrNum
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : ''
                      }
                    >
                      Uppercase or digit recommended
                    </span>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={savingPassword || !newPassword || !confirmPassword}
                      data-testid="profile-password-submit"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {savingPassword ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Updating...</span>
                        </>
                      ) : (
                        <span>Update Password</span>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
