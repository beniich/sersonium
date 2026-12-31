import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  ChevronDown,
  Search,
  Check,
  Plus,
  Settings,
  Users,
  LogIn,
  LogOut,
  Globe,
  Crown,
  UserPlus,
  Zap,
  LayoutGrid,
  Layers,
  CheckCircle2,
  Clock,
  Bot,
  Eye,
  Calculator,
  Laptop,
  User,
  ClipboardList,
  SlidersHorizontal,
  Warehouse,
  QrCode,
  Smartphone,
  UploadCloud,
  Navigation,
  Shield,
} from 'lucide-react';
import type { OrgMember, Organization } from '../data/organizations';
import {
  filterOrganizations,
  formatOrgMetaSubtitle,
} from '../utils/organizations';
import { resolveAuthHeaderVisibility } from '../utils/authHeaderState';
import type { WorkspaceView } from '../types/agent';

export type TopBarModalType =
  | 'create-org'
  | 'org-settings'
  | 'members'
  | 'subscription'
  | 'google'
  | 'signin'
  | 'signup'
  | null;

interface TopNavBarProps {
  organizations: Organization[];
  activeOrg: Organization | null;
  isWorkspaceUnlocked: boolean;
  onSelectOrg: (orgId: string) => void;
  onOpenModal: (modal: TopBarModalType) => void;
  onOpenVitrine: () => void;
  onNavigateView: (view: WorkspaceView) => void;
  activeView: WorkspaceView;
  isGoogleConnected: boolean;
  connectedEmail: string | null;
  totalAgents: number;
  totalServices: number;
  workflowsCount: number;
  pendingApprovalsCount: number;
  openClaimsCount?: number;
  inventoryAlertCount?: number;
  membersCount?: number;
  onOpenPreview: () => void;
  authUser?: OrgMember | null;
  onOpenDesktopAppModal: () => void;
}

export function TopNavBar({
  organizations,
  activeOrg,
  isWorkspaceUnlocked,
  onSelectOrg,
  onOpenModal,
  onOpenVitrine,
  onNavigateView,
  activeView,
  isGoogleConnected,
  connectedEmail,
  totalAgents,
  totalServices,
  workflowsCount,
  pendingApprovalsCount,
  openClaimsCount = 0,
  inventoryAlertCount = 0,
  membersCount = 0,
  onOpenPreview,
  authUser = null,
  onOpenDesktopAppModal,
}: TopNavBarProps) {
  const [isOrgMenuOpen, setIsOrgMenuOpen] = useState(false);
  const [orgSearchQuery, setOrgSearchQuery] = useState('');
  const [isLauncherOpen, setIsLauncherOpen] = useState(false);

  const orgWrapperRef = useRef<HTMLDivElement | null>(null);
  const launcherWrapperRef = useRef<HTMLDivElement | null>(null);

  const filteredOrgs = useMemo(
    () => filterOrganizations(organizations, orgSearchQuery),
    [organizations, orgSearchQuery]
  );

  const authHeader = resolveAuthHeaderVisibility({
    isAuthenticated: Boolean(authUser),
  });

  useEffect(() => {
    if (!isOrgMenuOpen && !isLauncherOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        isOrgMenuOpen &&
        orgWrapperRef.current &&
        !orgWrapperRef.current.contains(e.target as Node)
      ) {
        setIsOrgMenuOpen(false);
      }
      if (
        isLauncherOpen &&
        launcherWrapperRef.current &&
        !launcherWrapperRef.current.contains(e.target as Node)
      ) {
        setIsLauncherOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOrgMenuOpen(false);
        setIsLauncherOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOrgMenuOpen, isLauncherOpen]);

  return (
    <div
      data-purpose="top-navigation-bar"
      className="flex flex-wrap lg:flex-nowrap items-center justify-between px-2.5 py-1.5 border-b border-black/[0.06] dark:border-white/[0.06] text-xs font-medium select-none overflow-visible gap-1.5 relative z-30"
    >
      {/* Left Cluster: Main Brand Logo (Module Launcher) + Enterprise M Dropdown */}
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        {/* Main Brand Logo / App Launcher Button */}
        <div className="relative shrink-0" ref={launcherWrapperRef}>
          <button
            type="button"
            onClick={() => {
              setIsLauncherOpen((v) => !v);
              setIsOrgMenuOpen(false);
            }}
            aria-expanded={isLauncherOpen}
            aria-haspopup="menu"
            aria-label="SENSORIUM CAFM PRO — Workspace launcher"
            title="SENSORIUM CAFM PRO — Switch workspace module"
            className="h-8 rounded-xl px-1.5 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer"
          >
            {/* Compact Lockup on extra-small screens */}
            <span className="sm:hidden w-[88px] h-6 overflow-hidden flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/sersonium_logo_af344a89.png"
                alt="SENSORIUM CAFM PRO"
                className="w-[100px] h-[100px] max-w-none shrink-0 object-contain dark:invert dark:brightness-110"
              />
            </span>
            {/* Full Main Logo on sm+ screens */}
            <span className="hidden sm:flex w-[124px] h-7 overflow-hidden items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/sersonium_logo_af344a89.png"
                alt="SENSORIUM CAFM PRO"
                className="w-[142px] h-[142px] max-w-none shrink-0 object-contain dark:invert dark:brightness-110"
              />
            </span>
          </button>

          {isLauncherOpen && (
            <div
              role="menu"
              aria-label="Workspace modules"
              className="absolute top-full left-0 mt-2 w-64 bg-white dark:bg-[#16181d] border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl shadow-black/20 dark:shadow-black/80 p-2 z-50"
            >
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] flex items-center justify-between">
                <span>Fieldnote Modules</span>
                {!isWorkspaceUnlocked && (
                  <span className="text-[9px] text-amber-500 font-bold">LOCKED</span>
                )}
              </div>
              <div className="mt-1 space-y-0.5">
                {[
                  { id: 'overview' as WorkspaceView, label: 'Overview', meta: isWorkspaceUnlocked ? 'Dashboard' : 'Locked', icon: LayoutGrid },
                  { id: 'erp' as WorkspaceView, label: 'ERP Global', meta: isWorkspaceUnlocked ? 'UEM · WAF · S3 · Infra' : 'Locked', icon: Shield },
                  { id: 'orbit' as WorkspaceView, label: 'Agent Orbit', meta: isWorkspaceUnlocked ? `${totalAgents} agents` : 'Locked', icon: Bot },
                  { id: 'services' as WorkspaceView, label: 'Services & Categories', meta: isWorkspaceUnlocked ? `${totalServices} APIs` : 'Locked', icon: Layers },
                  { id: 'claims' as WorkspaceView, label: 'CAFM Claims', meta: isWorkspaceUnlocked ? `${openClaimsCount} open` : 'Locked', icon: ClipboardList },
                  { id: 'inventory' as WorkspaceView, label: 'Stock & Inventory', meta: !isWorkspaceUnlocked ? 'Locked' : inventoryAlertCount > 0 ? `${inventoryAlertCount} alerts` : 'Stock', icon: Warehouse },
                  { id: 'inventory-settings' as WorkspaceView, label: 'Stock & QR Settings', meta: !isWorkspaceUnlocked ? 'Locked' : authUser?.role === 'Owner' ? 'QR & Rules' : 'Read-only', icon: QrCode },
                  { id: 'field' as WorkspaceView, label: 'Field Mode', meta: isWorkspaceUnlocked ? 'QR & Offline' : 'Locked', icon: Smartphone },
                  { id: 'fleet' as WorkspaceView, label: 'GeoFleet', meta: isWorkspaceUnlocked ? 'GPS · iButton' : 'Locked', icon: Navigation },
                  { id: 'ingest' as WorkspaceView, label: 'Import & Data', meta: isWorkspaceUnlocked ? 'CSV · AI · API' : 'Locked', icon: UploadCloud },
                  { id: 'cafm-settings' as WorkspaceView, label: 'CAFM Settings', meta: !isWorkspaceUnlocked ? 'Locked' : authUser?.role === 'Owner' ? 'Superadmin' : 'Read-only', icon: SlidersHorizontal },
                  { id: 'vitrine' as WorkspaceView, label: 'Showcase', meta: 'Showcase', icon: Globe },
                  { id: 'calculator' as WorkspaceView, label: 'Quota Calculator', meta: 'Tokens & API', icon: Calculator },
                  { id: 'workflows' as WorkspaceView, label: 'Workflows', meta: isWorkspaceUnlocked ? `${workflowsCount}` : 'Locked', icon: Zap },
                  { id: 'approvals' as WorkspaceView, label: 'Approvals', meta: isWorkspaceUnlocked ? `${pendingApprovalsCount} pending` : 'Locked', icon: CheckCircle2 },
                  { id: 'history' as WorkspaceView, label: 'Run history', meta: isWorkspaceUnlocked ? 'Logs' : 'Locked', icon: Clock },
                  { id: 'users' as WorkspaceView, label: 'Multi-users', meta: isWorkspaceUnlocked ? `${membersCount} members` : 'Locked', icon: Users },
                  { id: 'profile' as WorkspaceView, label: 'My Profile', meta: isWorkspaceUnlocked ? 'Account' : 'Locked', icon: User },
                ].map((item) => {
                  const Icon = item.icon;
                  const isVitrine = item.id === 'vitrine';
                  const isCurrent = (isWorkspaceUnlocked || isVitrine) && activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsLauncherOpen(false);
                        if (isVitrine) {
                          onOpenVitrine();
                          return;
                        }
                        if (!isWorkspaceUnlocked) {
                          onOpenModal(authUser ? 'subscription' : 'signup');
                          return;
                        }
                        onNavigateView(item.id);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs transition ${
                        isCurrent
                          ? 'bg-slate-100 dark:bg-white/[0.08] text-slate-900 dark:text-white font-semibold'
                          : 'text-slate-600 dark:text-white/80 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5 opacity-80" />
                        <span>{item.label}</span>
                      </span>
                      <span className="text-[10px] text-[#8E929C] font-mono tabular-nums">
                        {item.meta}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="hidden sm:block h-4 w-px bg-slate-300/80 dark:bg-white/15 shrink-0" />

        {/* Organization Dropdown Wrapper (Auth/Subscription Aware) */}
        <div className="relative shrink-0" id="org-dropdown-wrapper" ref={orgWrapperRef}>
          {activeOrg && authUser ? (
            <button
              type="button"
              id="org-dropdown-trigger"
              aria-expanded={isOrgMenuOpen}
              aria-haspopup="true"
              onClick={() => {
                setIsOrgMenuOpen((v) => !v);
                setIsLauncherOpen(false);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white/90 text-[11px] font-semibold shadow-2xs transition group cursor-pointer whitespace-nowrap"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isWorkspaceUnlocked
                    ? 'bg-[#84cc16] dark:bg-[#c6ff00] shadow-[0_0_8px_rgba(132,204,22,0.65)] dark:shadow-[0_0_8px_#c6ff00]'
                    : 'bg-amber-400'
                }`}
              />
              <span className="max-w-[110px] 2xl:max-w-[130px] truncate">{activeOrg.name}</span>
              {!isWorkspaceUnlocked && (
                <span className="text-[9px] font-bold uppercase text-amber-600 dark:text-amber-300">
                  Pending
                </span>
              )}
              <ChevronDown
                id="org-dropdown-chevron"
                className={`w-3.5 h-3.5 text-slate-400 dark:text-white/50 group-hover:text-slate-700 dark:group-hover:text-white/80 transition-transform duration-200 ${
                  isOrgMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenModal('signup')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-white/75 text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
            >
              <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-white/30 shrink-0" />
              <span>Workspace locked</span>
            </button>
          )}

          {isOrgMenuOpen && activeOrg && (
            <div
              id="org-dropdown-menu"
              role="menu"
              aria-label="Organizations and workspaces"
              className="absolute top-full left-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-[#16181d] border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl shadow-black/20 dark:shadow-black/80 backdrop-blur-md p-2.5 z-50"
            >
              {/* Header & Search */}
              <div className="px-2 pt-1 pb-2 border-b border-slate-100 dark:border-white/[0.08]">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-white/70 uppercase tracking-wider mb-2">
                  <span>Organizations &amp; Workspaces</span>
                  <span className="text-[10px] text-slate-400 dark:text-white/40 font-mono tabular-nums">
                    {organizations.length} workspaces
                  </span>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-white/40 pointer-events-none" />
                  <input
                    type="text"
                    value={orgSearchQuery}
                    onChange={(e) => setOrgSearchQuery(e.target.value)}
                    placeholder="Search workspace..."
                    aria-label="Search workspace"
                    className="w-full bg-slate-100 dark:bg-[#1e2023] text-xs rounded-xl pl-8 pr-3 py-1.5 border border-slate-200 dark:border-white/[0.08] focus:border-slate-400 dark:focus:border-white/30 focus:bg-white dark:focus:bg-[#282a2d] focus:outline-none placeholder:text-slate-400 dark:placeholder:text-white/30 text-slate-900 dark:text-[#e2e2e6] transition"
                  />
                </div>
              </div>

              {/* Organizations List */}
              <div className="py-1.5 space-y-1 max-h-56 overflow-y-auto">
                {filteredOrgs.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-[#8E929C]">
                    No workspace found for &ldquo;{orgSearchQuery}&rdquo;
                  </div>
                ) : (
                  filteredOrgs.map((org) => {
                    const isActive = org.id === activeOrg.id;
                    return (
                      <button
                        key={org.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isActive}
                        onClick={() => {
                          onSelectOrg(org.id);
                          setIsOrgMenuOpen(false);
                          setOrgSearchQuery('');
                        }}
                        className={`w-full flex items-center justify-between p-2 rounded-xl cursor-pointer group transition text-left ${
                          isActive
                            ? 'bg-slate-100/90 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.09]'
                            : 'hover:bg-slate-50 dark:hover:bg-white/[0.04] border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                              isActive
                                ? 'bg-gradient-to-br from-[#84cc16]/25 to-[#10b981]/20 dark:from-[#c6ff00]/30 dark:to-[#4edea3]/20 border border-lime-500/40 dark:border-[#c6ff00]/40 text-lime-700 dark:text-[#c6ff00]'
                                : 'bg-slate-100 dark:bg-[#282a2d] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-white/80 group-hover:border-slate-300 dark:group-hover:border-white/20'
                            }`}
                          >
                            {org.initials}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {org.name}
                              </span>
                              {isActive && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#84cc16] dark:bg-[#c6ff00] dark:shadow-[0_0_6px_#c6ff00]" />
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-[#c4c7c9] truncate">
                              {formatOrgMetaSubtitle(org)}
                            </div>
                          </div>
                        </div>

                        {isActive ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-lime-100 dark:bg-[#c6ff00]/15 text-lime-700 dark:text-[#c6ff00] border border-lime-300 dark:border-[#c6ff00]/30 uppercase tracking-tight">
                              Active
                            </span>
                            <Check className="w-4 h-4 text-lime-600 dark:text-[#c6ff00]" />
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400 dark:text-white/30 group-hover:text-slate-700 dark:group-hover:text-white/60 font-mono shrink-0">
                            Switch
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="border-t border-slate-100 dark:border-white/[0.08] my-1" />

              {/* Quick Actions Section */}
              <div className="py-1 space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsOrgMenuOpen(false);
                    onOpenModal('create-org');
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition text-left cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-[#4edea3]" />
                  <span>Create or join organization</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsOrgMenuOpen(false);
                    onOpenModal('org-settings');
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition text-left cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-slate-400 dark:text-white/50" />
                  <span className="truncate">Workspace settings ({activeOrg.name})</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsOrgMenuOpen(false);
                    onOpenModal('members');
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition text-left cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-slate-400 dark:text-white/50" />
                  <span>Manage members &amp; roles</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsOrgMenuOpen(false);
                    if (isWorkspaceUnlocked) {
                      onNavigateView('profile');
                    } else {
                      onOpenModal(authUser ? 'subscription' : 'signup');
                    }
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition text-left cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-slate-400 dark:text-white/50" />
                  <span>Mon profil</span>
                </button>
              </div>

              {/* Footer Action */}
              <div className="border-t border-slate-100 dark:border-white/[0.08] pt-1.5 mt-1 flex items-center justify-between px-2">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsOrgMenuOpen(false);
                    onOpenModal('signup');
                  }}
                  className="flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400/90 hover:text-rose-700 dark:hover:text-rose-300 py-1 transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Switch account / Sign out</span>
                </button>
                <span className="text-[10px] text-slate-400 dark:text-white/30 font-mono">
                  v2.4.1
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Cluster: Workspace controls when unlocked, Auth & Billing always accessible */}
      <div className="flex flex-wrap lg:flex-nowrap items-center gap-1 2xl:gap-1.5 min-w-0 max-w-full">
        {isWorkspaceUnlocked && (
          <>
            <button
              type="button"
              onClick={onOpenPreview}
              title="Open Results Preview window"
              data-testid="topbar-preview-button"
              className="flex items-center gap-1 px-2 2xl:px-2.5 py-1 rounded-full bg-[#FDF0EA] dark:bg-orange-500/15 hover:bg-[#FCE4D8] dark:hover:bg-orange-500/25 border border-[#D96B43]/35 text-[#B84A24] dark:text-orange-200 text-[11px] font-semibold transition whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5 text-[#D96B43] shrink-0" />
              <span>Preview</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateView('users')}
              title="Multi-User Manager & Roles"
              data-testid="topbar-users-button"
              className={`hidden sm:flex items-center gap-1 px-2 2xl:px-2.5 py-1 rounded-full border text-[11px] transition whitespace-nowrap shrink-0 ${
                activeView === 'users'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-[#111317] border-transparent font-semibold'
                  : 'bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>Users</span>
              <span className="text-[10px] opacity-75 tabular-nums">({membersCount})</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onOpenVitrine}
          title="SENSORIUM CAFM PRO Showcase"
          data-testid="topbar-vitrine-button"
          className={`flex items-center gap-1 px-2 2xl:px-2.5 py-1 rounded-full border text-[11px] transition whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'vitrine'
              ? 'bg-[#EA580C] text-white border-transparent font-semibold'
              : 'bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          <Globe className={`w-3.5 h-3.5 shrink-0 ${activeView === 'vitrine' ? 'text-white' : 'text-[#EA580C]'}`} />
          <span>Showcase</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateView('calculator')}
          title="Token & API Quota Calculator"
          data-testid="topbar-calculator-button"
          className={`flex items-center gap-1 px-2 2xl:px-2.5 py-1 rounded-full border text-[11px] transition whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'calculator'
              ? 'bg-[#EA580C] text-white border-transparent font-semibold'
              : 'bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          <Calculator className={`w-3.5 h-3.5 shrink-0 ${activeView === 'calculator' ? 'text-white' : 'text-[#EA580C]'}`} />
          <span>Calculator</span>
        </button>

        <button
          type="button"
          onClick={onOpenDesktopAppModal}
          title="Install Desktop App (Full Software) & Action Plan"
          data-testid="topbar-install-pc-button"
          className="flex items-center gap-1 px-2 2xl:px-2.5 py-1 rounded-full bg-gradient-to-r from-orange-500/15 to-amber-500/15 dark:from-orange-500/25 dark:to-amber-500/25 hover:from-orange-500/25 hover:to-amber-500/25 border border-orange-500/40 text-orange-700 dark:text-orange-300 text-[11px] font-semibold transition whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          <Laptop className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
          <span>Desktop App</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenModal('subscription')}
          className="hidden sm:flex items-center gap-1 px-2 2xl:px-2.5 py-1 rounded-full bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] border border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white text-[11px] transition whitespace-nowrap shrink-0"
        >
          <Crown className="w-3.5 h-3.5 text-slate-500 dark:text-white/60 shrink-0" />
          <span>Billing</span>
        </button>

        {isWorkspaceUnlocked && (
          <button
            type="button"
            onClick={() => onOpenModal('google')}
            title={connectedEmail ? `Connected: ${connectedEmail}` : 'Connect a Google account'}
            className="hidden md:flex items-center gap-1 px-2 2xl:px-2.5 py-1 rounded-full bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] border border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white text-[11px] transition whitespace-nowrap shrink-0"
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                fill="#EA4335"
              />
            </svg>
            <span>
              {isGoogleConnected ? (
                <>
                  Google<span className="hidden xl:inline"> Connected</span>
                </>
              ) : (
                <>
                  <span className="hidden xl:inline">Connect </span>Google
                </>
              )}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigateView('erp')}
          title="Basculer vers l'ERP Global SENSORIUM (UEM, WAF, S3, Infra)"
          data-testid="topbar-erp-button"
          className={`flex items-center gap-1.5 px-2.5 2xl:px-3 py-1 rounded-full text-[11px] font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'erp'
              ? 'bg-[#EA580C] text-white shadow-xs'
              : 'bg-[#111317] dark:bg-white text-white dark:text-[#111317] hover:opacity-90'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
          <span>Vue ERP</span>
        </button>

        {authHeader.showSignUp && (
          <button
            type="button"
            onClick={() => onOpenModal('signup')}
            title="Create or manage account"
            data-testid="topbar-signup-button"
            data-auth-action="signup"
            className="flex items-center gap-1.5 px-2.5 2xl:px-3 py-1 rounded-full border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white text-[11px] font-medium transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5 text-slate-500 dark:text-white/60 shrink-0" />
            <span>Sign up</span>
          </button>
        )}

        {authHeader.showProfile && authUser ? (
          <button
            type="button"
            onClick={() => {
              if (isWorkspaceUnlocked) {
                onNavigateView('profile');
              } else {
                onOpenModal('signup');
              }
            }}
            title={isWorkspaceUnlocked ? 'Open my profile' : 'Manage active account'}
            data-testid="topbar-auth-button"
            className={`hidden md:flex items-center gap-1.5 px-2 2xl:px-2.5 py-1 rounded-full border text-[11px] transition whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'profile'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-[#111317] border-transparent font-semibold'
                : 'bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            {authUser.avatarDataUrl ? (
              <img
                src={authUser.avatarDataUrl}
                alt={authUser.name}
                className="w-4 h-4 rounded-full object-cover shrink-0"
              />
            ) : (
              <span className="w-4 h-4 rounded-full bg-slate-200 dark:bg-white/15 text-[9px] font-bold flex items-center justify-center shrink-0">
                {authUser.initials}
              </span>
            )}
            <span className="font-semibold max-w-[96px] truncate">{authUser.name}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenModal('signin')}
            title="Sign in to your account"
            data-testid="topbar-auth-button"
            data-auth-action="signin"
            className="flex items-center gap-1.5 px-2.5 2xl:px-3 py-1 rounded-full border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#1e2023] hover:bg-slate-50 dark:hover:bg-[#282a2d] text-slate-700 dark:text-white/80 hover:text-slate-950 dark:hover:text-white text-[11px] font-medium transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5 text-slate-500 dark:text-white/60 shrink-0" />
            <span>Sign in</span>
          </button>
        )}
      </div>
    </div>
  );
}
