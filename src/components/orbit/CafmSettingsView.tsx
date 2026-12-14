import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Building2,
  Check,
  Clock,
  Layers,
  List,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  type CafmClaim,
  type CafmDefaultParams,
  type CafmRubriqueConfig,
  type CafmSettings,
  type CafmSiteConfig,
  type CafmTeamConfig,
  type ClaimImpact,
  type ClaimPriority,
  type ClaimUrgency,
  buildDefaultCafmDefaults,
  buildDefaultCafmSettings,
  normalizeCafmSettings,
} from '../../data/cafmClaims';
import type { OrgMember } from '../../data/organizations';
import { claimsApi } from '../../services/orbitApiClient';

interface CafmSettingsViewProps {
  settings: CafmSettings;
  claims: CafmClaim[];
  currentUser: OrgMember | null;
  onSettingsChange: (settings: CafmSettings) => void;
  onClaimsChange: (claims: CafmClaim[]) => void;
  onBackToClaims: () => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
  onAuthError?: (status: number, message: string) => boolean;
}

type SettingsTab = 'rubriques' | 'sites' | 'teams' | 'sla';

export function CafmSettingsView({
  settings,
  claims,
  currentUser,
  onSettingsChange,
  onClaimsChange,
  onBackToClaims,
  onNotify,
  onAuthError,
}: CafmSettingsViewProps) {
  const isSuperadmin = currentUser?.role === 'Owner';

  const normalizedSettings = useMemo(() => normalizeCafmSettings(settings), [settings]);

  const [activeTab, setActiveTab] = useState<SettingsTab>('rubriques');
  const [draft, setDraft] = useState<CafmSettings>(() => structuredClone(normalizedSettings));
  const [busy, setBusy] = useState<'save' | 'reset' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [customDefaultMode, setCustomDefaultMode] = useState<{
    category: boolean;
    site: boolean;
    team: boolean;
  }>({ category: false, site: false, team: false });

  // Track original rubrique names by id so renaming propagates cleanly on save
  const [initialRubriqueNames, setInitialRubriqueNames] = useState<Record<string, string>>(() =>
    Object.fromEntries(normalizedSettings.rubriques.map((r) => [r.id, r.name]))
  );

  // New Rubrique form state initialized from defaults
  const [newRubCode, setNewRubCode] = useState('');
  const [newRubName, setNewRubName] = useState('');
  const [newRubDesc, setNewRubDesc] = useState('');
  const [newRubTeam, setNewRubTeam] = useState(() => normalizedSettings.defaults.defaultTeam ?? '');
  const [newRubPriority, setNewRubPriority] = useState<ClaimPriority>(
    () => normalizedSettings.defaults.defaultPriority
  );
  const [newRubSlaHours, setNewRubSlaHours] = useState(() =>
    normalizedSettings.defaults.defaultSlaHours
      ? String(normalizedSettings.defaults.defaultSlaHours)
      : ''
  );

  useEffect(() => {
    setDraft(structuredClone(normalizedSettings));
    setInitialRubriqueNames(
      Object.fromEntries(normalizedSettings.rubriques.map((r) => [r.id, r.name]))
    );
    setNewRubTeam(normalizedSettings.defaults.defaultTeam ?? '');
    setNewRubPriority(normalizedSettings.defaults.defaultPriority);
    setNewRubSlaHours(
      normalizedSettings.defaults.defaultSlaHours
        ? String(normalizedSettings.defaults.defaultSlaHours)
        : ''
    );
  }, [normalizedSettings]);

  // New Site form state
  const [newSiteName, setNewSiteName] = useState('');
  const [newSiteBuildings, setNewSiteBuildings] = useState('Main Building');
  const [newSiteFloors, setNewSiteFloors] = useState('GF, L+01, L+02');

  // New Team form state
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamLead, setNewTeamLead] = useState('');

  const claimsCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of claims) {
      map.set(c.category, (map.get(c.category) ?? 0) + 1);
    }
    return map;
  }, [claims]);

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(normalizedSettings),
    [draft, normalizedSettings]
  );

  const hasDefaultsChanges = useMemo(
    () => JSON.stringify(draft.defaults) !== JSON.stringify(normalizedSettings.defaults),
    [draft.defaults, normalizedSettings.defaults]
  );

  const factoryDefaults = useMemo(() => buildDefaultCafmDefaults(), []);
  const defaultsDifferFromFactory = useMemo(
    () => JSON.stringify(draft.defaults) !== JSON.stringify(factoryDefaults),
    [draft.defaults, factoryDefaults]
  );

  const updateDefaults = (patch: Partial<CafmDefaultParams>) => {
    if (!isSuperadmin) return;
    setDraft((prev) => ({
      ...prev,
      defaults: {
        ...prev.defaults,
        ...patch,
      },
    }));
    if (!newRubName.trim()) {
      if (patch.defaultTeam !== undefined) setNewRubTeam(patch.defaultTeam ?? '');
      if (patch.defaultPriority !== undefined) setNewRubPriority(patch.defaultPriority);
      if (patch.defaultSlaHours !== undefined) {
        setNewRubSlaHours(patch.defaultSlaHours ? String(patch.defaultSlaHours) : '');
      }
    }
  };

  const handleApiError = (err: unknown, fallback: string) => {
    const errObj = err as { status?: number; message?: string };
    const message = errObj?.message || fallback;
    if (errObj?.status && onAuthError?.(errObj.status, message)) {
      return;
    }
    onNotify('error', message);
  };

  const handleAddRubrique = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperadmin) return;
    const name = newRubName.trim();
    if (!name) return;
    if (draft.rubriques.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
      onNotify('error', `Category "${name}" already exists.`);
      return;
    }
    const parsedSla = Number(newRubSlaHours);
    const nextItem: CafmRubriqueConfig = {
      id: `rub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      code:
        newRubCode.trim().toUpperCase().slice(0, 10) ||
        name
          .replace(/[^a-zA-Z0-9]/g, '')
          .slice(0, 4)
          .toUpperCase() ||
        'RUB',
      name,
      description: newRubDesc.trim(),
      defaultTeam: newRubTeam.trim() || null,
      defaultPriority: newRubPriority,
      slaOverrideHours:
        Number.isFinite(parsedSla) && parsedSla > 0 ? Math.round(parsedSla) : null,
      active: true,
      order: draft.rubriques.length + 1,
    };
    setDraft((prev) => ({
      ...prev,
      rubriques: [...prev.rubriques, nextItem],
    }));
    setNewRubCode('');
    setNewRubName('');
    setNewRubDesc('');
    setNewRubTeam(draft.defaults.defaultTeam ?? '');
    setNewRubPriority(draft.defaults.defaultPriority);
    setNewRubSlaHours(
      draft.defaults.defaultSlaHours ? String(draft.defaults.defaultSlaHours) : ''
    );
  };

  const handleMoveRubrique = (index: number, direction: -1 | 1) => {
    if (!isSuperadmin) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= draft.rubriques.length) return;
    setDraft((prev) => {
      const next = [...prev.rubriques];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return {
        ...prev,
        rubriques: next.map((r, i) => ({ ...r, order: i + 1 })),
      };
    });
  };

  const handleDeleteRubrique = (id: string) => {
    if (!isSuperadmin) return;
    if (draft.rubriques.length <= 1) {
      onNotify('error', 'At least one CAFM category must be kept.');
      return;
    }
    setDraft((prev) => ({
      ...prev,
      rubriques: prev.rubriques
        .filter((r) => r.id !== id)
        .map((r, i) => ({ ...r, order: i + 1 })),
    }));
  };

  const handleAddSite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperadmin) return;
    const siteName = newSiteName.trim();
    if (!siteName) return;
    const buildings = newSiteBuildings
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const floors = newSiteFloors
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const nextSite: CafmSiteConfig = {
      id: `site-${Date.now()}`,
      siteName,
      buildings: buildings.length > 0 ? buildings : ['Main Building'],
      floors: floors.length > 0 ? floors : ['GF'],
      active: true,
    };
    setDraft((prev) => ({ ...prev, sites: [...prev.sites, nextSite] }));
    setNewSiteName('');
  };

  const handleAddTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperadmin) return;
    const team = newTeamName.trim();
    if (!team) return;
    const nextTeam: CafmTeamConfig = {
      id: `team-${Date.now()}`,
      team,
      lead: newTeamLead.trim() || 'Team Lead',
      active: true,
    };
    setDraft((prev) => ({ ...prev, teams: [...prev.teams, nextTeam] }));
    setNewTeamName('');
    setNewTeamLead('');
  };

  const handleSave = async () => {
    if (!isSuperadmin || busy) return;
    const activeRubriques = draft.rubriques.filter((r) => r.active && r.name.trim());
    if (activeRubriques.length === 0) {
      onNotify('error', 'Enable at least one CAFM category before saving.');
      return;
    }
    const renames = draft.rubriques
      .map((r) => ({
        from: initialRubriqueNames[r.id] ?? '',
        to: r.name.trim(),
      }))
      .filter((pair) => pair.from && pair.to && pair.from !== pair.to);

    setBusy('save');
    try {
      const res = await claimsApi.updateSettings({
        rubriques: draft.rubriques,
        sites: draft.sites,
        teams: draft.teams,
        slaRules: draft.slaRules,
        defaults: draft.defaults,
        approvalThresholdEur: draft.approvalThresholdEur,
        autoEscalateP1: draft.autoEscalateP1,
        allowManualPriorityOverride: draft.allowManualPriorityOverride,
        renames,
      });
      onSettingsChange(res.settings);
      onClaimsChange(res.claims);
      onNotify(
        'success',
        `CAFM configuration and default parameters saved (${res.settings.rubriques.filter((r) => r.active).length} active categories).`
      );
    } catch (err) {
      handleApiError(err, 'Failed to save CAFM settings.');
    } finally {
      setBusy(null);
    }
  };

  const handleResetDefaults = async () => {
    if (!isSuperadmin || busy) return;
    setBusy('reset');
    try {
      const res = await claimsApi.resetSettings();
      onSettingsChange(res.settings);
      onClaimsChange(res.claims);
      setConfirmReset(false);
      onNotify('success', 'CAFM referential reset to IBM standard defaults.');
    } catch (err) {
      const fallback = buildDefaultCafmSettings();
      setDraft(fallback);
      setConfirmReset(false);
      handleApiError(err, 'Unable to reset settings on server.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4 pb-8" data-testid="cafm-settings-view">
      {/* Top Superadmin Governance & Action Header */}
      <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBackToClaims}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#8E929C] hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>CAFM Claims Console</span>
              </button>
              <span className="text-[#8E929C]">/</span>
              {isSuperadmin ? (
                <span
                  data-testid="superadmin-badge"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Superadmin (Owner) · Editing allowed</span>
                </span>
              ) : (
                <span
                  data-testid="readonly-badge"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px] font-semibold"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Read-only · Superadmin (Owner) required</span>
                </span>
              )}
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              CAFM Categories &amp; Referential Administration
            </h2>
            <p className="text-xs text-[#8E929C]">
              Customize CAFM service categories, default teams, sites, and SLA thresholds linked to the claims manager.
              {settings.updatedBy ? (
                <span className="ml-2 font-mono text-[11px]">
                  Last updated: {settings.updatedBy}
                </span>
              ) : null}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSuperadmin && (
              <>
                {confirmReset ? (
                  <div className="flex items-center gap-1.5 bg-rose-500/10 border border-rose-500/30 rounded-full px-2.5 py-1">
                    <button
                      type="button"
                      onClick={handleResetDefaults}
                      disabled={busy !== null}
                      className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      Confirm reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="text-[11px] text-[#8E929C] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#16181d] text-xs font-medium text-slate-700 dark:text-[#e2e2e6] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={busy !== null || !hasUnsavedChanges}
                  data-testid="save-cafm-settings-button"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#141518] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold hover:opacity-90 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {busy === 'save'
                      ? 'Saving...'
                      : hasUnsavedChanges
                        ? 'Save Settings'
                        : 'Up to date'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {!isSuperadmin && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Your current role (<strong>{currentUser?.role ?? 'Unknown'}</strong>) allows read-only access to the CAFM referential. Only a <strong>Superadmin (Owner)</strong> can modify or delete categories and SLA rules.
            </span>
          </div>
        )}

        {/* Settings Sub-tabs */}
        <div
          role="tablist"
          aria-label="CAFM settings sections"
          className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-100 dark:bg-[#16181d] border border-slate-200/70 dark:border-white/[0.06]"
        >
          {(
            [
              {
                id: 'rubriques' as SettingsTab,
                label: `CAFM Categories (${draft.rubriques.length})`,
                icon: Layers,
              },
              {
                id: 'sites' as SettingsTab,
                label: `Sites & Buildings (${draft.sites.length})`,
                icon: Building2,
              },
              {
                id: 'teams' as SettingsTab,
                label: `Technical Teams (${draft.teams.length})`,
                icon: Users,
              },
              {
                id: 'sla' as SettingsTab,
                label: 'SLA Tiers & WO Rules',
                icon: Clock,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#282a2d] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-[#8E929C] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: CAFM CATEGORIES */}
      {activeTab === 'rubriques' && (
        <div className="space-y-4">
          {/* Default CAFM Parameters */}
          <div
            data-testid="cafm-defaults-card"
            className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#EA580C]" />
                  <span>Default Parameters (Tickets &amp; New Categories)</span>
                  {isSuperadmin ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                      Editable · Superadmin
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                      Read-only
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#8E929C] mt-0.5">
                  Select from configured presets or click the edit icon to customize any default value pre-filled on new claims and categories.
                </p>
              </div>
              {isSuperadmin && (
                <div className="flex flex-wrap items-center gap-2">
                  {defaultsDifferFromFactory && (
                    <button
                      type="button"
                      onClick={() => updateDefaults(buildDefaultCafmDefaults())}
                      disabled={busy !== null}
                      data-testid="reset-defaults-button"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#16181d] text-[11px] font-medium text-slate-700 dark:text-[#e2e2e6] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Defaults</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={busy !== null || !hasUnsavedChanges}
                    data-testid="save-defaults-button"
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-semibold transition cursor-pointer disabled:cursor-not-allowed ${
                      hasDefaultsChanges || hasUnsavedChanges
                        ? 'bg-[#EA580C] hover:bg-[#DC4E07] text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-[#16181d] text-[#8E929C] border border-slate-200 dark:border-white/[0.08] opacity-70'
                    }`}
                  >
                    <Save className="w-3 h-3" />
                    <span>
                      {busy === 'save'
                        ? 'Saving...'
                        : hasDefaultsChanges || hasUnsavedChanges
                          ? 'Save Default Parameters'
                          : 'Saved'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Default Category */}
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C]">
                    Default Category
                  </label>
                  {isSuperadmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomDefaultMode((m) => ({ ...m, category: !m.category }))
                      }
                      title={
                        customDefaultMode.category
                          ? 'Switch to category dropdown'
                          : 'Edit custom category text'
                      }
                      data-testid="toggle-custom-default-category"
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[#EA580C] hover:underline cursor-pointer"
                    >
                      {customDefaultMode.category ? (
                        <>
                          <List className="w-3 h-3" />
                          <span>List</span>
                        </>
                      ) : (
                        <>
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                {customDefaultMode.category && isSuperadmin ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      list="cafm-default-categories-list"
                      value={draft.defaults.defaultCategory}
                      data-testid="default-category-input"
                      placeholder="Custom default category..."
                      onChange={(e) => updateDefaults({ defaultCategory: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-[#16181d] border border-[#EA580C]/50 rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                    />
                    <datalist id="cafm-default-categories-list">
                      {draft.rubriques.map((r) => (
                        <option key={r.id} value={r.name} />
                      ))}
                    </datalist>
                  </div>
                ) : (
                  <select
                    disabled={!isSuperadmin}
                    value={draft.defaults.defaultCategory}
                    data-testid="default-category-select"
                    onChange={(e) => updateDefaults({ defaultCategory: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-70"
                  >
                    {!draft.rubriques.some((r) => r.name === draft.defaults.defaultCategory) &&
                      draft.defaults.defaultCategory && (
                        <option value={draft.defaults.defaultCategory}>
                          {draft.defaults.defaultCategory} (Custom)
                        </option>
                      )}
                    {draft.rubriques.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.code ? `[${r.code}] ` : ''}
                        {r.name}
                        {r.active ? '' : ' (Inactive)'}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Default Site */}
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C]">
                    Default Site
                  </label>
                  {isSuperadmin && (
                    <button
                      type="button"
                      onClick={() => setCustomDefaultMode((m) => ({ ...m, site: !m.site }))}
                      title={
                        customDefaultMode.site
                          ? 'Switch to site dropdown'
                          : 'Edit custom site text'
                      }
                      data-testid="toggle-custom-default-site"
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[#EA580C] hover:underline cursor-pointer"
                    >
                      {customDefaultMode.site ? (
                        <>
                          <List className="w-3 h-3" />
                          <span>List</span>
                        </>
                      ) : (
                        <>
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                {customDefaultMode.site && isSuperadmin ? (
                  <>
                    <input
                      type="text"
                      list="cafm-default-sites-list"
                      value={draft.defaults.defaultSite}
                      data-testid="default-site-input"
                      placeholder="Custom default site..."
                      onChange={(e) => updateDefaults({ defaultSite: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-[#16181d] border border-[#EA580C]/50 rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                    />
                    <datalist id="cafm-default-sites-list">
                      {draft.sites.map((s) => (
                        <option key={s.id} value={s.siteName} />
                      ))}
                    </datalist>
                  </>
                ) : (
                  <select
                    disabled={!isSuperadmin}
                    value={draft.defaults.defaultSite}
                    data-testid="default-site-select"
                    onChange={(e) => updateDefaults({ defaultSite: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-70"
                  >
                    {!draft.sites.some((s) => s.siteName === draft.defaults.defaultSite) &&
                      draft.defaults.defaultSite && (
                        <option value={draft.defaults.defaultSite}>
                          {draft.defaults.defaultSite} (Custom)
                        </option>
                      )}
                    {draft.sites.map((s) => (
                      <option key={s.id} value={s.siteName}>
                        {s.siteName}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Default Team */}
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C]">
                    Default Team
                  </label>
                  {isSuperadmin && (
                    <button
                      type="button"
                      onClick={() => setCustomDefaultMode((m) => ({ ...m, team: !m.team }))}
                      title={
                        customDefaultMode.team
                          ? 'Switch to team dropdown'
                          : 'Edit custom team text'
                      }
                      data-testid="toggle-custom-default-team"
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[#EA580C] hover:underline cursor-pointer"
                    >
                      {customDefaultMode.team ? (
                        <>
                          <List className="w-3 h-3" />
                          <span>List</span>
                        </>
                      ) : (
                        <>
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                {customDefaultMode.team && isSuperadmin ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      list="cafm-default-teams-list"
                      value={draft.defaults.defaultTeam ?? ''}
                      data-testid="default-team-input"
                      placeholder="None (Manual Triage)"
                      onChange={(e) =>
                        updateDefaults({ defaultTeam: e.target.value ? e.target.value : null })
                      }
                      className="w-full bg-slate-50 dark:bg-[#16181d] border border-[#EA580C]/50 rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                    />
                    {draft.defaults.defaultTeam && (
                      <button
                        type="button"
                        onClick={() => updateDefaults({ defaultTeam: null })}
                        title="Clear default team (Manual Triage)"
                        className="p-2 rounded-xl border border-slate-200 dark:border-white/[0.08] text-[#8E929C] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <datalist id="cafm-default-teams-list">
                      {draft.teams
                        .filter((t) => t.active)
                        .map((t) => (
                          <option key={t.id} value={t.team} />
                        ))}
                    </datalist>
                  </div>
                ) : (
                  <select
                    disabled={!isSuperadmin}
                    value={draft.defaults.defaultTeam ?? ''}
                    data-testid="default-team-select"
                    onChange={(e) => updateDefaults({ defaultTeam: e.target.value || null })}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-70"
                  >
                    <option value="">None (Manual Triage)</option>
                    {draft.defaults.defaultTeam &&
                      !draft.teams.some(
                        (t) => t.active && t.team === draft.defaults.defaultTeam
                      ) && (
                        <option value={draft.defaults.defaultTeam}>
                          {draft.defaults.defaultTeam} (Custom)
                        </option>
                      )}
                    {draft.teams
                      .filter((t) => t.active)
                      .map((t) => (
                        <option key={t.id} value={t.team}>
                          {t.team}
                        </option>
                      ))}
                  </select>
                )}
              </div>

              {/* Default Priority */}
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                  Default Priority
                </label>
                <select
                  disabled={!isSuperadmin}
                  value={draft.defaults.defaultPriority}
                  data-testid="default-priority-select"
                  onChange={(e) =>
                    updateDefaults({ defaultPriority: e.target.value as ClaimPriority })
                  }
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white disabled:opacity-70"
                >
                  <option value="P1">P1 · Critical</option>
                  <option value="P2">P2 · High</option>
                  <option value="P3">P3 · Medium</option>
                  <option value="P4">P4 · Low</option>
                </select>
              </div>

              {/* Default Impact */}
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                  Default Impact
                </label>
                <select
                  disabled={!isSuperadmin}
                  value={draft.defaults.defaultImpact}
                  data-testid="default-impact-select"
                  onChange={(e) =>
                    updateDefaults({ defaultImpact: e.target.value as ClaimImpact })
                  }
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-70"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              {/* Default Urgency */}
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                  Default Urgency
                </label>
                <select
                  disabled={!isSuperadmin}
                  value={draft.defaults.defaultUrgency}
                  data-testid="default-urgency-select"
                  onChange={(e) =>
                    updateDefaults({ defaultUrgency: e.target.value as ClaimUrgency })
                  }
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-2 text-xs text-slate-900 dark:text-white disabled:opacity-70"
                >
                  <option value="immediate">Immediate</option>
                  <option value="urgent">Urgent</option>
                  <option value="normal">Normal</option>
                  <option value="planned">Planned</option>
                </select>
              </div>

              {/* Dedicated SLA (Hours) */}
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                  Default Dedicated SLA (Hours)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={720}
                    disabled={!isSuperadmin}
                    value={draft.defaults.defaultSlaHours ?? ''}
                    placeholder="Auto (inherited from SLA priority tier)"
                    title="Default dedicated SLA (hours)"
                    data-testid="default-sla-hours-input"
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      updateDefaults({
                        defaultSlaHours:
                          e.target.value && Number.isFinite(n) && n > 0
                            ? Math.min(720, Math.round(n))
                            : null,
                      });
                    }}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white disabled:opacity-70"
                  />
                  {isSuperadmin && draft.defaults.defaultSlaHours !== null && (
                    <button
                      type="button"
                      onClick={() => updateDefaults({ defaultSlaHours: null })}
                      title="Revert to automatic SLA"
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.08] text-[11px] font-medium text-[#8E929C] hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Auto</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {isSuperadmin && (
            <form
              onSubmit={handleAddRubrique}
              className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#EA580C]" />
                <span>Add New CAFM Category</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                    Code
                  </label>
                  <input
                    type="text"
                    value={newRubCode}
                    onChange={(e) => setNewRubCode(e.target.value)}
                    placeholder="e.g. HVAC"
                    maxLength={10}
                    data-testid="new-rubrique-code"
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs font-mono uppercase text-slate-900 dark:text-white"
                  />
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                    Category Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newRubName}
                    onChange={(e) => setNewRubName(e.target.value)}
                    placeholder="e.g. Energy & Solar PV"
                    data-testid="new-rubrique-name"
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                    Default Team
                  </label>
                  <select
                    value={newRubTeam}
                    onChange={(e) => setNewRubTeam(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="">None (Manual Triage)</option>
                    {draft.teams
                      .filter((t) => t.active)
                      .map((t) => (
                        <option key={t.id} value={t.team}>
                          {t.team}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                    Default Priority
                  </label>
                  <select
                    value={newRubPriority}
                    onChange={(e) => setNewRubPriority(e.target.value as ClaimPriority)}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                  >
                    <option value="P1">P1 · Critical</option>
                    <option value="P2">P2 · High</option>
                    <option value="P3">P3 · Medium</option>
                    <option value="P4">P4 · Low</option>
                  </select>
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                    Dedicated SLA (h)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={newRubSlaHours}
                    onChange={(e) => setNewRubSlaHours(e.target.value)}
                    placeholder="Auto"
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-10">
                  <input
                    type="text"
                    value={newRubDesc}
                    onChange={(e) => setNewRubDesc(e.target.value)}
                    placeholder="Technical scope of this category (covered assets, instructions)..."
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="lg:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    data-testid="add-rubrique-button"
                    className="w-full px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#DC4E07] text-white text-xs font-semibold transition cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Categories Editor List */}
          <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                Configured Business Categories ({draft.rubriques.length})
              </span>
              <span className="text-[11px] text-[#8E929C]">
                Renaming a category automatically updates linked claims when saved.
              </span>
            </div>

            <div className="hidden md:grid md:grid-cols-12 gap-2.5 px-3.5 py-2 bg-slate-50/80 dark:bg-[#16181d]/70 border-b border-slate-100 dark:border-white/[0.06] text-[10px] font-semibold uppercase tracking-wider text-[#8E929C]">
              <div className="md:col-span-2">Code</div>
              <div className="md:col-span-3">Category Name</div>
              <div className="md:col-span-3">Default Team</div>
              <div className="md:col-span-2">Priority · SLA (h)</div>
              <div className="md:col-span-2 text-right">Tickets · Status</div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {draft.rubriques.map((rub, index) => {
                const linkedCount =
                  claimsCountByCategory.get(initialRubriqueNames[rub.id] ?? rub.name) ?? 0;
                return (
                  <div
                    key={rub.id}
                    data-testid={`rubrique-row-${rub.id}`}
                    className={`p-3.5 space-y-2.5 transition ${
                      rub.active ? '' : 'opacity-60 bg-slate-50/50 dark:bg-white/[0.01]'
                    }`}
                  >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                      {/* Order + Code */}
                      <div className="md:col-span-2 flex items-center gap-1.5">
                        <div className="flex flex-col">
                          <button
                            type="button"
                            disabled={!isSuperadmin || index === 0}
                            onClick={() => handleMoveRubrique(index, -1)}
                            aria-label="Move up"
                            className="p-0.5 text-[#8E929C] hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={!isSuperadmin || index === draft.rubriques.length - 1}
                            onClick={() => handleMoveRubrique(index, 1)}
                            aria-label="Move down"
                            className="p-0.5 text-[#8E929C] hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                        <input
                          type="text"
                          disabled={!isSuperadmin}
                          value={rub.code}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase().slice(0, 10);
                            setDraft((prev) => ({
                              ...prev,
                              rubriques: prev.rubriques.map((item) =>
                                item.id === rub.id ? { ...item, code: val } : item
                              ),
                            }));
                          }}
                          className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-slate-900 dark:text-white disabled:opacity-70"
                        />
                      </div>

                      {/* Name */}
                      <div className="md:col-span-3">
                        <input
                          type="text"
                          disabled={!isSuperadmin}
                          value={rub.name}
                          data-testid={`rubrique-name-input-${rub.id}`}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraft((prev) => ({
                              ...prev,
                              defaults:
                                prev.defaults.defaultCategory === rub.name
                                  ? { ...prev.defaults, defaultCategory: val }
                                  : prev.defaults,
                              rubriques: prev.rubriques.map((item) =>
                                item.id === rub.id ? { ...item, name: val } : item
                              ),
                            }));
                          }}
                          className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white disabled:opacity-70"
                        />
                      </div>

                      {/* Default Team */}
                      <div className="md:col-span-3">
                        <select
                          disabled={!isSuperadmin}
                          value={rub.defaultTeam ?? ''}
                          onChange={(e) => {
                            const val = e.target.value || null;
                            setDraft((prev) => ({
                              ...prev,
                              rubriques: prev.rubriques.map((item) =>
                                item.id === rub.id ? { ...item, defaultTeam: val } : item
                              ),
                            }));
                          }}
                          className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-slate-800 dark:text-[#e2e2e6] disabled:opacity-70"
                        >
                          <option value="">No default team</option>
                          {draft.teams.map((t) => (
                            <option key={t.id} value={t.team}>
                              {t.team}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Priority + SLA override */}
                      <div className="md:col-span-2 flex items-center gap-1.5">
                        <select
                          disabled={!isSuperadmin}
                          value={rub.defaultPriority}
                          onChange={(e) => {
                            const val = e.target.value as ClaimPriority;
                            setDraft((prev) => ({
                              ...prev,
                              rubriques: prev.rubriques.map((item) =>
                                item.id === rub.id ? { ...item, defaultPriority: val } : item
                              ),
                            }));
                          }}
                          className="w-16 bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-1.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white disabled:opacity-70"
                        >
                          <option value="P1">P1</option>
                          <option value="P2">P2</option>
                          <option value="P3">P3</option>
                          <option value="P4">P4</option>
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={720}
                          disabled={!isSuperadmin}
                          value={rub.slaOverrideHours ?? ''}
                          placeholder="SLA h"
                          title="Dedicated SLA window (hours)"
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            setDraft((prev) => ({
                              ...prev,
                              rubriques: prev.rubriques.map((item) =>
                                item.id === rub.id
                                  ? {
                                      ...item,
                                      slaOverrideHours:
                                        e.target.value && Number.isFinite(n) && n > 0
                                          ? Math.round(n)
                                          : null,
                                    }
                                  : item
                              ),
                            }));
                          }}
                          className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900 dark:text-white disabled:opacity-70"
                        />
                      </div>

                      {/* Linked Claims + Active toggle + Delete */}
                      <div className="md:col-span-2 flex items-center justify-end gap-2">
                        <span
                          title="Linked claims"
                          className="text-[11px] font-mono tabular-nums text-[#8E929C]"
                        >
                          {linkedCount} tickets
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={rub.active}
                          disabled={!isSuperadmin}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              rubriques: prev.rubriques.map((item) =>
                                item.id === rub.id
                                  ? { ...item, active: !item.active }
                                  : item
                              ),
                            }))
                          }
                          className={`px-2 py-1 rounded-md border text-[10px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                            rub.active
                              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-200/60 dark:bg-white/[0.06] border-slate-300 dark:border-white/10 text-slate-600 dark:text-[#8E929C]'
                          }`}
                        >
                          {rub.active ? 'Active' : 'Inactive'}
                        </button>
                        {isSuperadmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRubrique(rub.id)}
                            aria-label={`Delete ${rub.name}`}
                            className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      disabled={!isSuperadmin}
                      value={rub.description}
                      placeholder="Technical scope description..."
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((prev) => ({
                          ...prev,
                          rubriques: prev.rubriques.map((item) =>
                            item.id === rub.id ? { ...item, description: val } : item
                          ),
                        }));
                      }}
                      className="w-full bg-slate-50/70 dark:bg-[#16181d]/70 border border-slate-200/70 dark:border-white/[0.06] rounded-lg px-2.5 py-1 text-[11px] text-slate-600 dark:text-[#c4c7c9] disabled:opacity-70"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SITES & BUILDINGS */}
      {activeTab === 'sites' && (
        <div className="space-y-4">
          {isSuperadmin && (
            <form
              onSubmit={handleAddSite}
              className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
            >
              <div className="md:col-span-4">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                  New Property Site *
                </label>
                <input
                  type="text"
                  required
                  value={newSiteName}
                  onChange={(e) => setNewSiteName(e.target.value)}
                  placeholder="e.g. Bordeaux-Euratlantique Campus"
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                  Buildings (comma-separated)
                </label>
                <input
                  type="text"
                  value={newSiteBuildings}
                  onChange={(e) => setNewSiteBuildings(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                  Floors (comma-separated)
                </label>
                <input
                  type="text"
                  value={newSiteFloors}
                  onChange={(e) => setNewSiteFloors(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#DC4E07] text-white text-xs font-semibold cursor-pointer"
                >
                  + Add Site
                </button>
              </div>
            </form>
          )}

          <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06]">
            {draft.sites.map((site) => (
              <div key={site.id} className="p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div className="md:col-span-3">
                  <label className="block text-[10px] text-[#8E929C] uppercase mb-1">Site</label>
                  <input
                    type="text"
                    disabled={!isSuperadmin}
                    value={site.siteName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        defaults:
                          prev.defaults.defaultSite === site.siteName
                            ? { ...prev.defaults, defaultSite: val }
                            : prev.defaults,
                        sites: prev.sites.map((s) =>
                          s.id === site.id ? { ...s, siteName: val } : s
                        ),
                      }));
                    }}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[10px] text-[#8E929C] uppercase mb-1">
                    Buildings
                  </label>
                  <input
                    type="text"
                    disabled={!isSuperadmin}
                    value={site.buildings.join(', ')}
                    onChange={(e) => {
                      const arr = e.target.value
                        .split(',')
                        .map((b) => b.trim())
                        .filter(Boolean);
                      setDraft((prev) => ({
                        ...prev,
                        sites: prev.sites.map((s) =>
                          s.id === site.id
                            ? { ...s, buildings: arr.length ? arr : ['Building A'] }
                            : s
                        ),
                      }));
                    }}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-[#e2e2e6]"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[10px] text-[#8E929C] uppercase mb-1">
                    Floors
                  </label>
                  <input
                    type="text"
                    disabled={!isSuperadmin}
                    value={site.floors.join(', ')}
                    onChange={(e) => {
                      const arr = e.target.value
                        .split(',')
                        .map((f) => f.trim())
                        .filter(Boolean);
                      setDraft((prev) => ({
                        ...prev,
                        sites: prev.sites.map((s) =>
                          s.id === site.id ? { ...s, floors: arr.length ? arr : ['GF'] } : s
                        ),
                      }));
                    }}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-[#e2e2e6]"
                  />
                </div>
                <div className="md:col-span-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={!isSuperadmin}
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        sites: prev.sites.map((s) =>
                          s.id === site.id ? { ...s, active: !s.active } : s
                        ),
                      }))
                    }
                    className={`px-2 py-1 rounded-md border text-[10px] font-semibold cursor-pointer ${
                      site.active
                        ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200/60 dark:bg-white/[0.06] border-slate-300 text-[#8E929C]'
                    }`}
                  >
                    {site.active ? 'Active' : 'Inactive'}
                  </button>
                  {isSuperadmin && draft.sites.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          sites: prev.sites.filter((s) => s.id !== site.id),
                        }))
                      }
                      className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: TECHNICAL TEAMS */}
      {activeTab === 'teams' && (
        <div className="space-y-4">
          {isSuperadmin && (
            <form
              onSubmit={handleAddTeam}
              className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
            >
              <div className="md:col-span-5">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                  Technical Team Name *
                </label>
                <input
                  type="text"
                  required
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="e.g. Solar Energy & EV Charging Cell"
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-5">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] mb-1">
                  Team Lead
                </label>
                <input
                  type="text"
                  value={newTeamLead}
                  onChange={(e) => setNewTeamLead(e.target.value)}
                  placeholder="e.g. Youssef Alami"
                  className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#DC4E07] text-white text-xs font-semibold cursor-pointer"
                >
                  + Add
                </button>
              </div>
            </form>
          )}

          <div className="rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06]">
            {draft.teams.map((t) => (
              <div key={t.id} className="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                <div className="md:col-span-5">
                  <input
                    type="text"
                    disabled={!isSuperadmin}
                    value={t.team}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        defaults:
                          prev.defaults.defaultTeam === t.team
                            ? { ...prev.defaults, defaultTeam: val }
                            : prev.defaults,
                        teams: prev.teams.map((item) =>
                          item.id === t.id ? { ...item, team: val } : item
                        ),
                      }));
                    }}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
                  />
                </div>
                <div className="md:col-span-5">
                  <input
                    type="text"
                    disabled={!isSuperadmin}
                    value={t.lead}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        teams: prev.teams.map((item) =>
                          item.id === t.id ? { ...item, lead: val } : item
                        ),
                      }));
                    }}
                    className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-[#e2e2e6]"
                  />
                </div>
                <div className="md:col-span-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={!isSuperadmin}
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        teams: prev.teams.map((item) =>
                          item.id === t.id ? { ...item, active: !item.active } : item
                        ),
                      }))
                    }
                    className={`px-2 py-1 rounded-md border text-[10px] font-semibold cursor-pointer ${
                      t.active
                        ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200/60 dark:bg-white/[0.06] border-slate-300 text-[#8E929C]'
                    }`}
                  >
                    {t.active ? 'Active' : 'Inactive'}
                  </button>
                  {isSuperadmin && draft.teams.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          teams: prev.teams.filter((item) => item.id !== t.id),
                        }))
                      }
                      className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: SLA TIERS & WORK ORDER RULES */}
      {activeTab === 'sla' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E929C]">
              Contractual Deadlines by Priority (P1 – P4)
            </h3>
            <div className="space-y-2.5">
              {(['P1', 'P2', 'P3', 'P4'] as ClaimPriority[]).map((prio) => {
                const rule = draft.slaRules[prio];
                return (
                  <div
                    key={prio}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center rounded-xl bg-slate-50 dark:bg-[#16181d] border border-slate-200/70 dark:border-white/[0.06] p-3"
                  >
                    <div className="sm:col-span-4 font-mono text-xs font-bold text-slate-900 dark:text-white">
                      {rule.label}
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] text-[#8E929C] mb-0.5">
                        Response (min)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={10080}
                        disabled={!isSuperadmin}
                        value={rule.responseMinutes}
                        onChange={(e) => {
                          const n = Math.max(5, Number(e.target.value) || 5);
                          setDraft((prev) => ({
                            ...prev,
                            slaRules: {
                              ...prev.slaRules,
                              [prio]: { ...prev.slaRules[prio], responseMinutes: n },
                            },
                          }));
                        }}
                        className="w-full bg-white dark:bg-[#23252a] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] text-[#8E929C] mb-0.5">
                        Resolution (hours)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={720}
                        disabled={!isSuperadmin}
                        value={rule.resolutionHours}
                        onChange={(e) => {
                          const n = Math.max(1, Number(e.target.value) || 1);
                          setDraft((prev) => ({
                            ...prev,
                            slaRules: {
                              ...prev.slaRules,
                              [prio]: { ...prev.slaRules[prio], resolutionHours: n },
                            },
                          }));
                        }}
                        className="w-full bg-white dark:bg-[#23252a] border border-slate-200 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#1e2023] border border-slate-200/80 dark:border-white/[0.08] p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8E929C]">
              Governance &amp; Work Order Thresholds
            </h3>

            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-white mb-1">
                WO Financial Approval Threshold (€)
              </label>
              <p className="text-[11px] text-[#8E929C] mb-1.5">
                Any Work Order exceeding this amount automatically creates a request in the Approvals queue.
              </p>
              <input
                type="number"
                min={0}
                disabled={!isSuperadmin}
                value={draft.approvalThresholdEur}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    approvalThresholdEur: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full bg-slate-50 dark:bg-[#16181d] border border-slate-200 dark:border-white/[0.08] rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#16181d] border border-slate-200/70 dark:border-white/[0.06] cursor-pointer">
              <input
                type="checkbox"
                disabled={!isSuperadmin}
                checked={draft.autoEscalateP1}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, autoEscalateP1: e.target.checked }))
                }
                className="mt-0.5 rounded"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Auto-escalate P1 tickets
                </div>
                <div className="text-[11px] text-[#8E929C]">
                  Triggers management on-call alerts immediately when a P1 critical claim is created.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#16181d] border border-slate-200/70 dark:border-white/[0.06] cursor-pointer">
              <input
                type="checkbox"
                disabled={!isSuperadmin}
                checked={draft.allowManualPriorityOverride}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    allowManualPriorityOverride: e.target.checked,
                  }))
                }
                className="mt-0.5 rounded"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Allow manual priority override
                </div>
                <div className="text-[11px] text-[#8E929C]">
                  Allows operators to override the priority computed by the Impact × Urgency matrix.
                </div>
              </div>
            </label>
          </div>
        </div>
      )}

      {/* Sticky Save Bar when unsaved edits exist */}
      {isSuperadmin && hasUnsavedChanges && (
        <div
          data-testid="cafm-unsaved-bar"
          className="sticky bottom-3 z-20 rounded-2xl bg-[#141518] dark:bg-[#23252a] text-white border border-white/10 shadow-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
        >
          <span className="text-xs font-medium text-white/90">
            Pending changes to default parameters or the CAFM referential.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => setDraft(structuredClone(normalizedSettings))}
              className="px-3 py-1.5 rounded-full border border-white/20 text-xs font-medium text-white/85 hover:bg-white/10 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#EA580C] hover:bg-[#DC4E07] text-white text-xs font-semibold transition cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{busy === 'save' ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
