import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Database,
  Expand,
  Lock,
  Mail,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { SensoriumRubrique } from '../types/agent';
import {
  type DemoRequestInput,
  VITRINE_CATEGORY_TABS,
  VITRINE_CROPPED_ASSETS,
  VITRINE_HERO_ASSETS,
  type VitrineCategory,
  type VitrineVisualAsset,
  filterVitrineAssets,
  validateDemoRequest,
} from '../data/vitrineCatalog';

interface ShowcaseVitrineViewProps {
  isWorkspaceUnlocked: boolean;
  onAccessPlatform: () => void;
  onStartGmailTrial?: () => void;
  onStartEmailDemo?: () => void;
  onExplorePillar?: (pillar: SensoriumRubrique['pillar']) => void;
  onBackToGate?: () => void;
}

const ASSET_BY_ID: Record<string, VitrineVisualAsset> = Object.fromEntries(
  VITRINE_CROPPED_ASSETS.map((a) => [a.id, a])
);

const MODULE_BENTO_ITEMS: {
  num: string;
  title: string;
  desc: string;
  highlights: string[];
  assetId: string;
  spanClass: string;
}[] = [
  {
    num: '01',
    title: 'Digital Twin & Asset Lifecycle',
    desc: 'Centralize your complete equipment inventory, 3D/BIM schematics, and technical asset lifecycles in one unified interface.',
    highlights: ['Real-time inventory', 'Lifecycle & warranties', 'Interactive 3D floorplans'],
    assetId: 'tech-05',
    spanClass: 'lg:col-span-7',
  },
  {
    num: '02',
    title: 'Preventive Maintenance & CMMS',
    desc: 'Schedule field interventions, automate preventive maintenance routines, and keep OPEX budgets under control.',
    highlights: ['Mobile work orders', 'Vendor SLA tracking'],
    assetId: 'tech-06',
    spanClass: 'lg:col-span-5',
  },
  {
    num: '03',
    title: 'Multi-Site & Campus Portfolio',
    desc: 'Operate all commercial, industrial, and logistics sites from one centralized command center.',
    highlights: ['Multi-subsidiary consolidation', 'Energy KPIs'],
    assetId: 'tech-01',
    spanClass: 'lg:col-span-4',
  },
  {
    num: '04',
    title: 'IoT & Building Sensor Supervision',
    desc: 'Continuously collect HVAC telemetry, power consumption, space occupancy, and technical alerts.',
    highlights: ['BMS / SCADA telemetry', 'Real-time threshold alerts'],
    assetId: 'tech-02',
    spanClass: 'lg:col-span-4',
  },
  {
    num: '05',
    title: 'Automation & Workflow Engine',
    desc: 'Intelligent orchestrator for escalations, notifications, and automated work order ticket creation.',
    highlights: ['Automated routing', 'Field synchronization'],
    assetId: 'saas-06',
    spanClass: 'lg:col-span-4',
  },
];

export function ShowcaseVitrineView({
  isWorkspaceUnlocked,
  onAccessPlatform,
  onStartGmailTrial,
  onStartEmailDemo,
  onExplorePillar,
  onBackToGate,
}: ShowcaseVitrineViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<VitrineCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeAsset, setActiveAsset] = useState<VitrineVisualAsset | null>(null);
  const [cmsMode, setCmsMode] = useState<'showcase' | 'editorial'>('showcase');

  const [cmsArticles, setCmsArticles] = useState<
    Array<{
      id: string;
      title: string;
      slug: string;
      category: string;
      status: 'Published' | 'Draft' | 'Archived';
      author: string;
      updatedAt: string;
      body: string;
    }>
  >([
    {
      id: 'art-1',
      title: 'SENSORIUM CAFM Pro v4.2 Release Notes',
      slug: 'sensorium-cafm-pro-v4-2-release-notes',
      category: 'CAFM & CMMS',
      status: 'Published',
      author: 'Alexandre Benichou',
      updatedAt: '2026-12-10 11:30',
      body: 'Major upgrade introducing 128 microservices telemetry supervision, 3D BIM digital twin integration, and automated preventive maintenance dispatching.',
    },
    {
      id: 'art-2',
      title: 'Zero-Trust ZTNA & DORA Art. 24 Compliance Guide',
      slug: 'zero-trust-ztna-dora-compliance',
      category: 'Security & Access',
      status: 'Published',
      author: 'Security Operations',
      updatedAt: '2026-12-09 16:45',
      body: 'Comprehensive guide on continuous mTLS verification, token bucket rate limiting, and multi-tenant isolation standards.',
    },
    {
      id: 'art-3',
      title: 'Multi-Site Portfolio Optimization Best Practices',
      slug: 'multi-site-portfolio-optimization',
      category: 'Analytics & BI',
      status: 'Draft',
      author: 'Asset Management',
      updatedAt: '2026-12-08 14:10',
      body: 'How to consolidate commercial real estate portfolios, track vendor SLAs, and eliminate maintenance cost overruns.',
    },
  ]);
  const [activeArticleId, setActiveArticleId] = useState<string>('art-1');
  const [newArtTitle, setNewArtTitle] = useState('');
  const [newArtCategory, setNewArtCategory] = useState('CAFM & CMMS');
  const [newArtBody, setNewArtBody] = useState('');

  const [demoForm, setDemoForm] = useState<DemoRequestInput>({
    fullName: '',
    email: '',
    company: '',
    moduleFocus: 'Full CAFM Pro Platform',
    message: '',
  });
  const [demoErrors, setDemoErrors] = useState<Partial<Record<keyof DemoRequestInput, string>>>({});
  const [demoSubmitted, setDemoSubmitted] = useState<DemoRequestInput | null>(null);

  const demoSectionRef = useRef<HTMLElement | null>(null);
  const modulesSectionRef = useRef<HTMLElement | null>(null);
  const securitySectionRef = useRef<HTMLElement | null>(null);
  const cloudSectionRef = useRef<HTMLElement | null>(null);
  const gallerySectionRef = useRef<HTMLElement | null>(null);

  const filteredAssets = useMemo(
    () => filterVitrineAssets(VITRINE_CROPPED_ASSETS, selectedCategory, searchQuery),
    [selectedCategory, searchQuery]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<VitrineCategory, number> = {
      all: VITRINE_CROPPED_ASSETS.length,
      cafm: 0,
      security: 0,
      compliance: 0,
      cloud: 0,
      analytics: 0,
    };
    for (const item of VITRINE_CROPPED_ASSETS) {
      counts[item.category] += 1;
    }
    return counts;
  }, []);

  const scrollToSection = (ref: React.RefObject<HTMLElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmitDemo = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateDemoRequest(demoForm);
    setDemoErrors(validation.errors);
    if (!validation.valid) return;
    setDemoSubmitted({
      ...demoForm,
      fullName: demoForm.fullName.trim(),
      email: demoForm.email.trim(),
      company: demoForm.company.trim(),
      message: demoForm.message?.trim() ?? '',
    });
  };

  return (
    <div
      data-testid="showcase-vitrine-view"
      className="shrink-0 w-full bg-white dark:bg-[#141619] rounded-[22px] border border-slate-200/80 dark:border-white/[0.08] shadow-xs overflow-x-clip text-[#111317] dark:text-[#e8eaed]"
    >
      {/* Showcase Header Navigation (3-Zone Clean Bar) */}
      <header className="sticky top-0 z-20 rounded-t-[22px] bg-white/95 dark:bg-[#141619]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.08] px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 min-w-0">
          {onBackToGate && (
            <button
              type="button"
              onClick={onBackToGate}
              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#EA580C] dark:hover:text-orange-400 transition whitespace-nowrap"
            >
              ← Sign In
            </button>
          )}
          <div className="w-[126px] h-8 overflow-hidden flex items-center justify-center shrink-0">
            <img
              src={VITRINE_HERO_ASSETS.logo}
              alt="SENSORIUM CAFM PRO"
              className="w-[144px] h-[144px] max-w-none shrink-0 object-contain dark:invert dark:brightness-110"
            />
          </div>
        </div>

        <nav
          aria-label="Showcase navigation"
          className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600 dark:text-slate-300"
        >
          <button
            type="button"
            onClick={() => scrollToSection(modulesSectionRef)}
            className="hover:text-[#EA580C] dark:hover:text-orange-400 transition"
          >
            Platform
          </button>
          <button
            type="button"
            onClick={() => scrollToSection(securitySectionRef)}
            className="hover:text-[#EA580C] dark:hover:text-orange-400 transition"
          >
            Security &amp; DORA
          </button>
          <button
            type="button"
            onClick={() => scrollToSection(cloudSectionRef)}
            className="hover:text-[#EA580C] dark:hover:text-orange-400 transition"
          >
            Sovereign Cloud
          </button>
          <button
            type="button"
            onClick={() => scrollToSection(gallerySectionRef)}
            className="hover:text-[#EA580C] dark:hover:text-orange-400 transition"
          >
            Solutions Gallery ({VITRINE_CROPPED_ASSETS.length})
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setCmsMode(cmsMode === 'showcase' ? 'editorial' : 'showcase')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
              cmsMode === 'editorial'
                ? 'bg-[#EA580C] text-white shadow-sm'
                : 'bg-orange-50 dark:bg-orange-950/40 text-[#EA580C] border border-[#EA580C]/30 hover:bg-orange-100'
            }`}
          >
            {cmsMode === 'showcase' ? 'CMS Editorial Studio' : 'Public Showcase View'}
          </button>
          <button
            type="button"
            onClick={onAccessPlatform}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-white/[0.06] transition whitespace-nowrap"
          >
            {isWorkspaceUnlocked ? 'Open PRO Workspace' : 'Access Platform'}
          </button>
          <button
            type="button"
            onClick={() => scrollToSection(demoSectionRef)}
            className="px-4 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <span>Request a Demo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {cmsMode === 'editorial' && (
        <div className="p-6 lg:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 dark:bg-[#1a1c20] p-4 rounded-xl border border-slate-200 dark:border-white/10">
            <div>
              <h2 className="text-base font-bold text-[#111317] dark:text-white">
                CMS Editorial & Content Management Studio
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Manage release notes, technical documentation, compliance guides, and public portal announcements.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const id = `art-${Date.now()}`;
                  const newArt = {
                    id,
                    title: newArtTitle.trim() || 'New CAFM Technical Article',
                    slug: (newArtTitle.trim() || 'new-cafm-article').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                    category: newArtCategory,
                    status: 'Draft' as const,
                    author: 'Admin Editor',
                    updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
                    body: newArtBody.trim() || 'Enter article content and documentation guidelines here...',
                  };
                  setCmsArticles([newArt, ...cmsArticles]);
                  setActiveArticleId(id);
                  setNewArtTitle('');
                  setNewArtBody('');
                }}
                className="px-3.5 py-2 rounded-lg bg-[#EA580C] text-white text-xs font-semibold hover:bg-[#C2410C] transition"
              >
                + New Article
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                Articles &amp; Pages ({cmsArticles.length})
              </h3>
              <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                {cmsArticles.map((art) => {
                  const isSelected = art.id === activeArticleId;
                  return (
                    <div
                      key={art.id}
                      onClick={() => setActiveArticleId(art.id)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition ${
                        isSelected
                          ? 'bg-orange-50/70 dark:bg-orange-950/30 border-[#EA580C]/40 shadow-xs'
                          : 'bg-white dark:bg-[#181a1e] border-slate-200 dark:border-white/10 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                          {art.category}
                        </span>
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded ${
                            art.status === 'Published'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {art.status}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-[#111317] dark:text-white line-clamp-1">
                        {art.title}
                      </h4>
                      <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
                        <span>{art.author}</span>
                        <span>{art.updatedAt}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">Quick Article Creator</h4>
                <input
                  type="text"
                  placeholder="Article title..."
                  value={newArtTitle}
                  onChange={(e) => setNewArtTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#141619] text-xs"
                />
                <select
                  value={newArtCategory}
                  onChange={(e) => setNewArtCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#141619] text-xs"
                >
                  <option value="CAFM & CMMS">CAFM & CMMS</option>
                  <option value="Security & Access">Security & Access</option>
                  <option value="Analytics & BI">Analytics & BI</option>
                  <option value="Cloud & Network">Cloud & Network</option>
                </select>
              </div>
            </div>

            <div className="lg:col-span-8 bg-slate-50 dark:bg-[#1a1c20] p-6 rounded-2xl border border-slate-200 dark:border-white/10 space-y-4">
              {(() => {
                const current = cmsArticles.find((a) => a.id === activeArticleId) ?? cmsArticles[0];
                if (!current) return <div>No article selected.</div>;
                return (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
                      <div>
                        <div className="text-[11px] font-semibold text-[#EA580C] uppercase tracking-wider">
                          Editing slug: /{current.slug}
                        </div>
                        <input
                          type="text"
                          value={current.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCmsArticles(
                              cmsArticles.map((a) => (a.id === current.id ? { ...a, title: val } : a))
                            );
                          }}
                          className="text-lg font-bold bg-transparent text-[#111317] dark:text-white border-b border-transparent hover:border-slate-300 focus:border-[#EA580C] outline-none w-full"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={current.status}
                          onChange={(e) => {
                            const st = e.target.value as 'Published' | 'Draft' | 'Archived';
                            setCmsArticles(
                              cmsArticles.map((a) => (a.id === current.id ? { ...a, status: st } : a))
                            );
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#141619] text-xs font-semibold"
                        >
                          <option value="Published">Published</option>
                          <option value="Draft">Draft</option>
                          <option value="Archived">Archived</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setCmsArticles(cmsArticles.filter((a) => a.id !== current.id));
                            if (cmsArticles.length > 1) {
                              const remaining = cmsArticles.filter((a) => a.id !== current.id);
                              setActiveArticleId(remaining[0].id);
                            }
                          }}
                          className="p-1.5 rounded-lg bg-red-100 dark:bg-red-950/60 text-red-600 hover:bg-red-200 transition"
                          title="Delete article"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Article Content (Markdown / HTML Supported)
                      </label>
                      <textarea
                        rows={12}
                        value={current.body}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCmsArticles(
                            cmsArticles.map((a) =>
                              a.id === current.id
                                ? {
                                    ...a,
                                    body: val,
                                    updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
                                  }
                                : a
                            )
                          );
                        }}
                        className="w-full p-4 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#141619] text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/40"
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-200 dark:border-white/10">
                      <span>Author: {current.author}</span>
                      <span>Last updated: {current.updatedAt}</span>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {cmsMode === 'showcase' && (
        <>
      <section className="relative px-4 sm:px-8 lg:px-12 py-10 lg:py-14 bg-gradient-to-b from-[#FAFBFD] to-white dark:from-[#181b20] dark:to-[#141619] border-b border-slate-100 dark:border-white/[0.06]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="text-[11px] font-semibold tracking-[0.16em] uppercase text-[#EA580C]">
              SENSORIUM CAFM PRO · European Platform
            </div>

            <h1 className="text-[clamp(2rem,3.6vw,3.25rem)] font-bold tracking-tight leading-[1.08] text-[#111317] dark:text-white">
              Operational supervision built to accelerate your{' '}
              <span className="text-[#EA580C]">performance</span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              A unified platform to manage your real estate infrastructure, CMMS maintenance,
              Zero-Trust access control, DORA Art. 24 compliance, and real-time traceability.
            </p>

            {/* Unboxed Architectural Capability Highlights (Zero-Pill Discipline) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-y border-slate-200/80 dark:border-white/[0.08] py-3.5 text-xs">
              <div className="space-y-0.5">
                <div className="font-semibold text-[#111317] dark:text-white">CAFM / CMMS</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Assets &amp; 3D</div>
              </div>
              <div className="space-y-0.5">
                <div className="font-semibold text-[#111317] dark:text-white">Security &amp; Access</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">RBAC · mTLS</div>
              </div>
              <div className="space-y-0.5">
                <div className="font-semibold text-[#111317] dark:text-white">Compliance</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">DORA &amp; ISO</div>
              </div>
              <div className="space-y-0.5">
                <div className="font-semibold text-[#111317] dark:text-white">Cloud &amp; IoT</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Sovereign 24/7</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => scrollToSection(demoSectionRef)}
                className="px-5 py-3 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition"
              >
                <span>Request a Demo</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {!isWorkspaceUnlocked && onStartGmailTrial ? (
                <button
                  type="button"
                  onClick={onStartGmailTrial}
                  className="px-5 py-3 rounded-xl bg-white dark:bg-[#1e2126] border border-slate-300 dark:border-white/15 hover:border-slate-400 text-[#111317] dark:text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition"
                >
                  <Mail className="w-4 h-4 text-[#EA580C]" />
                  <span>24h Free Trial with Gmail</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onAccessPlatform}
                  className="px-5 py-3 rounded-xl bg-white dark:bg-[#1e2126] border border-slate-300 dark:border-white/15 hover:border-slate-400 text-[#111317] dark:text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition"
                >
                  <span>Explore Platform</span>
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden border border-slate-200/90 dark:border-white/10 shadow-[0_24px_60px_-20px_rgba(17,19,23,0.18)] bg-slate-100 dark:bg-[#1e2023]">
              <img
                src={VITRINE_HERO_ASSETS.campus}
                alt="Connected smart campus supervised by SENSORIUM CAFM PRO"
                referrerPolicy="no-referrer"
                className="w-full aspect-video object-cover block"
              />
              <div className="bg-white/95 dark:bg-[#141619]/95 border-t border-slate-200/80 dark:border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-semibold text-[#111317] dark:text-white">
                  Campus Hypervision &amp; Smart Buildings
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  99.99% SLA · &lt; 200 ms audit
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. CORE MODULES — ASYMMETRIC BENTO GRID */}
      <section
        ref={modulesSectionRef}
        id="vitrine-modules"
        className="scroll-mt-16 px-4 sm:px-8 lg:px-12 py-12 lg:py-16 border-b border-slate-100 dark:border-white/[0.06]"
      >
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#EA580C]">
                Core Business Modules
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111317] dark:text-white">
                A complete platform for intelligent operations
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                SENSORIUM CAFM PRO centralizes your operational data and automates workflows from
                field maintenance all the way to regulatory reporting.
              </p>
            </div>
            <button
              type="button"
              onClick={() => scrollToSection(gallerySectionRef)}
              className="self-start md:self-auto px-4 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold text-[#111317] dark:text-white hover:border-[#EA580C] transition inline-flex items-center gap-1.5"
            >
              <span>Explore all 28 module visuals</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#EA580C]" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {MODULE_BENTO_ITEMS.map((item) => {
              const asset = ASSET_BY_ID[item.assetId];
              return (
                <article
                  key={item.num}
                  className={`${item.spanClass} rounded-2xl border border-slate-200/90 dark:border-white/10 bg-[#FAFBFD] dark:bg-[#1a1d22] overflow-hidden flex flex-col justify-between group hover:border-[#EA580C]/50 transition`}
                >
                  {asset && (
                    <button
                      type="button"
                      onClick={() => setActiveAsset(asset)}
                      className="relative w-full aspect-[16/9] overflow-hidden bg-slate-100 dark:bg-[#111317] text-left focus:outline-none"
                      aria-label={`Enlarge ${item.title} visual`}
                    >
                      <img
                        src={asset.src}
                        alt={asset.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </button>
                  )}
                  <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-mono text-[#EA580C] font-semibold">
                        <span>{item.num}. MODULE</span>
                        <button
                          type="button"
                          onClick={() => asset && setActiveAsset(asset)}
                          className="text-slate-400 hover:text-[#EA580C] transition"
                          aria-label={`Inspect ${item.title}`}
                        >
                          <Expand className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <h3 className="text-base font-bold text-[#111317] dark:text-white">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>

                    <ul className="pt-2 border-t border-slate-200/70 dark:border-white/[0.07] space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                      {item.highlights.map((hl) => (
                        <li key={hl} className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                          <span>{hl}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. SECURITY, IDENTITY & DORA ART. 24 COMPLIANCE */}
      <section
        ref={securitySectionRef}
        id="vitrine-security"
        className="scroll-mt-16 px-4 sm:px-8 lg:px-12 py-12 lg:py-16 bg-[#F8F9FA] dark:bg-[#111317] border-b border-slate-100 dark:border-white/[0.06]"
      >
        <div className="max-w-7xl mx-auto space-y-12">
          {/* Split A: Security & Identity */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 grid grid-cols-2 gap-3">
              {(['tech-04', 'tech-07', 'saas-02', 'saas-11'] as const).map((id) => {
                const asset = ASSET_BY_ID[id];
                if (!asset) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveAsset(asset)}
                    className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1a1d22] text-left group hover:border-[#EA580C]/60 transition"
                  >
                    <img
                      src={asset.src}
                      alt={asset.title}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/3] object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="px-3 py-2 text-[11px] font-semibold text-[#111317] dark:text-white truncate">
                      {asset.title}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-6 space-y-4">
              <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#EA580C]">
                Security &amp; Identity
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111317] dark:text-white">
                Governed identity, reinforced trust
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Control every physical and digital access point with a dynamic RBAC matrix, strong
                SSO / MFA / mTLS authentication, and continuous anomaly detection.
              </p>
              <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 pt-1">
                {[
                  'Dynamic granular RBAC matrix (SuperAdmin, Tenant Admin, Facility Manager)',
                  'SSO gateway, MFA enforcement, and mutual TLS certificates',
                  'End-to-end traceability of biometric site access and Cloud sessions',
                  'Strict multi-tenant isolation with zero cross-tenant data mixing',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Split B: DORA Art. 24 Compliance */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pt-6 border-t border-slate-200/80 dark:border-white/[0.08]">
            <div className="lg:col-span-5 space-y-4">
              <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#EA580C]">
                Regulatory Compliance
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111317] dark:text-white">
                DORA Art. 24 &amp; continuous auditing
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Stay ahead of European regulatory requirements with tamper-proof timestamped logs,
                resilience testing, and critical vendor mapping.
              </p>
              <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                {[
                  'DORA Art. 24 — ICT risk management & operational continuity',
                  'Immutable, timestamped regulatory audit trails',
                  'ISO 27001, GDPR, and industry standards compliance',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() =>
                  onExplorePillar
                    ? onExplorePillar('Showcase & Solutions')
                    : scrollToSection(demoSectionRef)
                }
                className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#1e2126] border border-slate-300 dark:border-white/15 text-xs font-semibold text-[#111317] dark:text-white hover:border-[#EA580C] transition inline-flex items-center gap-1.5"
              >
                <span>Explore Compliance</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#EA580C]" />
              </button>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['saas-12', 'tech-11', 'saas-10'] as const).map((id) => {
                const asset = ASSET_BY_ID[id];
                if (!asset) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveAsset(asset)}
                    className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1a1d22] text-left group hover:border-[#EA580C]/60 transition flex flex-col"
                  >
                    <img
                      src={asset.src}
                      alt={asset.title}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/3] object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="p-3 space-y-1">
                      <div className="text-xs font-bold text-[#111317] dark:text-white">
                        {asset.title}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {asset.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 4. SOVEREIGN CLOUD INFRASTRUCTURE & UNIFIED DASHBOARD */}
      <section
        ref={cloudSectionRef}
        id="vitrine-cloud"
        className="scroll-mt-16 px-4 sm:px-8 lg:px-12 py-12 lg:py-16 border-b border-slate-100 dark:border-white/[0.06]"
      >
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#EA580C]">
                Sovereign Cloud &amp; Infrastructure
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111317] dark:text-white">
                Powerful, resilient, and sovereign cloud infrastructure
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Multi-zone architecture engineered for maximum availability: geo-replication,
                automated backups, and real-time supervision in one executive dashboard.
              </p>

              {/* 4 Telemetry Metrics */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                {[
                  { value: '99.99%', label: 'Guaranteed uptime' },
                  { value: '< 50 ms', label: 'Cloud network latency' },
                  { value: '10 Tbps', label: 'Bandwidth capacity' },
                  { value: '24/7', label: 'Continuous monitoring' },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="p-3.5 rounded-xl border border-slate-200/90 dark:border-white/10 bg-[#FAFBFD] dark:bg-[#1a1d22]"
                  >
                    <div className="text-xl font-bold tabular-nums text-[#111317] dark:text-white">
                      {metric.value}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {metric.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-[0_20px_50px_-18px_rgba(0,0,0,0.2)] bg-slate-100 dark:bg-[#1a1d22]">
                <img
                  src={VITRINE_HERO_ASSETS.dashboard}
                  alt="SENSORIUM CAFM PRO futuristic executive dashboard interface"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-video object-cover block"
                />
              </div>
            </div>
          </div>

          {/* 3-Node Architecture Flow + Cropped Cloud Visuals */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                icon: Cloud,
                step: 'Hybrid Cloud Layer',
                title: 'Multi-Cloud Orchestration',
                desc: 'Deploy on AWS, Azure, Google Cloud, or dedicated sovereign hosting with automatic failover.',
                assetId: 'saas-01',
              },
              {
                icon: Server,
                step: 'Datacenter Layer',
                title: 'Tier IV Redundant Datacenters',
                desc: 'Cross-site synchronous replication, hardware encryption, and DDoS network isolation.',
                assetId: 'saas-03',
              },
              {
                icon: Database,
                step: 'Edge & Supervision Layer',
                title: 'Ultra-Fast Network & Hypervision',
                desc: 'Distributed edge nodes and 24/7 operations command center for your 36 AI agents.',
                assetId: 'tech-08',
              },
            ].map((node) => {
              const Icon = node.icon;
              const asset = ASSET_BY_ID[node.assetId];
              return (
                <div
                  key={node.step}
                  className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-[#FAFBFD] dark:bg-[#1a1d22] overflow-hidden flex flex-col"
                >
                  {asset && (
                    <button
                      type="button"
                      onClick={() => setActiveAsset(asset)}
                      className="w-full aspect-[16/10] overflow-hidden bg-slate-100 dark:bg-[#111317] group"
                      aria-label={`View ${node.title}`}
                    >
                      <img
                        src={asset.src}
                        alt={asset.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </button>
                  )}
                  <div className="p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#EA580C]">
                      <Icon className="w-3.5 h-3.5" />
                      <span>{node.step}</span>
                    </div>
                    <h3 className="text-sm font-bold text-[#111317] dark:text-white">
                      {node.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {node.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. FULL SOLUTIONS GALLERY (ALL 28 CROPPED ASSETS) */}
      <section
        ref={gallerySectionRef}
        id="vitrine-galerie"
        className="scroll-mt-16 px-4 sm:px-8 lg:px-12 py-12 lg:py-16 bg-[#F8F9FA] dark:bg-[#111317] border-b border-slate-100 dark:border-white/[0.06]"
      >
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#EA580C]">
                Visual Module Ecosystem · {VITRINE_CROPPED_ASSETS.length} Solutions
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111317] dark:text-white">
                Every SENSORIUM technology building block
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Filter by functional domain and click any card to inspect its business scope.
              </p>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search a module..."
                aria-label="Search showcase modules"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#1a1d22] border border-slate-200 dark:border-white/10 text-xs text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
              />
            </div>
          </div>

          {/* Category Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter visuals by domain"
            className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-3"
          >
            {VITRINE_CATEGORY_TABS.map((tab) => {
              const isSelected = selectedCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedCategory(tab.id)}
                  className={`cursor-pointer px-3.5 py-1.5 rounded-lg text-xs font-semibold transition tabular-nums ${
                    isSelected
                      ? 'bg-[#111317] dark:bg-white text-white dark:text-[#111317]'
                      : 'bg-white dark:bg-[#1a1d22] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-[#EA580C]/50'
                  }`}
                >
                  {tab.label} ({categoryCounts[tab.id]})
                </button>
              );
            })}
          </div>

          {filteredAssets.length === 0 ? (
            <div className="p-10 rounded-2xl border border-dashed border-slate-300 dark:border-white/15 text-center space-y-2">
              <p className="text-sm font-semibold text-[#111317] dark:text-white">
                No visual matches &ldquo;{searchQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('all');
                  setSearchQuery('');
                }}
                className="text-xs font-semibold text-[#EA580C] hover:underline"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div
              data-testid="vitrine-gallery-grid"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              {filteredAssets.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => setActiveAsset(asset)}
                  data-testid={`vitrine-card-${asset.id}`}
                  className="cursor-pointer group rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#1a1d22] overflow-hidden text-left flex flex-col hover:border-[#EA580C]/60 hover:shadow-md transition"
                >
                  <div className="relative w-full aspect-[16/10] overflow-hidden bg-slate-100 dark:bg-[#0c0e11]">
                    <img
                      src={asset.src}
                      alt={asset.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                    />
                  </div>
                  <div className="p-3.5 space-y-1 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#EA580C]">
                        {asset.categoryLabel}
                      </div>
                      <h3 className="text-xs font-bold text-[#111317] dark:text-white leading-snug">
                        {asset.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {asset.subtitle}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 6. IMPACT PROOF, TESTIMONIAL & DEMO REQUEST FORM */}
      <section
        ref={demoSectionRef}
        id="vitrine-demo"
        className="scroll-mt-16 px-4 sm:px-8 lg:px-12 py-12 lg:py-16"
      >
        <div className="max-w-7xl mx-auto space-y-12">
          {/* 4 Impact Figures */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-b border-slate-200/80 dark:border-white/[0.08] pb-10">
            {[
              { value: '500+', label: 'Managed buildings & sites' },
              { value: '99.99%', label: 'Platform availability' },
              { value: '< 200 ms', label: 'Audit query response time' },
              { value: '100%', label: 'Data sovereignty' },
            ].map((stat) => (
              <div key={stat.label} className="space-y-1">
                <div className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-[#111317] dark:text-white">
                  {stat.value}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">{stat.label}</div>
              </div>
            ))}
          </div>

          {/* Testimonial + Interactive Demo Capture Form */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-6">
              <blockquote className="p-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-[#FAFBFD] dark:bg-[#1a1d22] space-y-4">
                <p className="text-base font-medium text-[#111317] dark:text-white leading-relaxed">
                  &ldquo;SENSORIUM transformed our operational management. A powerful platform,
                  native DORA compliance, and exceptional engineering support.&rdquo;
                </p>
                <footer className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-white/[0.07]">
                  <div>
                    <div className="text-xs font-bold text-[#111317] dark:text-white">
                      Pierre Dubois
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Infrastructure Director · Industrial Group
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-[#EA580C] font-semibold">
                    Verified Customer
                  </div>
                </footer>
              </blockquote>

              <div className="grid grid-cols-2 gap-3">
                {(['saas-16', 'saas-14'] as const).map((id) => {
                  const asset = ASSET_BY_ID[id];
                  if (!asset) return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveAsset(asset)}
                      className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1a1d22] text-left group"
                    >
                      <img
                        src={asset.src}
                        alt={asset.title}
                        referrerPolicy="no-referrer"
                        className="w-full aspect-[16/10] object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <div className="px-3 py-2 text-[11px] font-semibold text-[#111317] dark:text-white truncate">
                        {asset.title}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Demo Request Form */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-[#FAFBFD] dark:bg-[#1a1d22] p-6 sm:p-8">
              {demoSubmitted ? (
                <div
                  data-testid="vitrine-demo-confirmation"
                  className="space-y-4 py-4"
                >
                  <div className="inline-flex items-center gap-2 text-emerald-600 dark:text-[#4edea3] text-sm font-bold">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Walkthrough request recorded</span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    Thank you, <span className="font-semibold">{demoSubmitted.fullName}</span> (
                    {demoSubmitted.company}). A SENSORIUM CAFM PRO specialist will contact you within
                    24 hours at <span className="font-mono text-xs">{demoSubmitted.email}</span> to
                    walk through &ldquo;{demoSubmitted.moduleFocus}&rdquo;.
                  </p>
                  {!isWorkspaceUnlocked && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      This contact request does not unlock the workspace automatically. To open a live demo account right now, choose one of the instant activation options below:
                    </p>
                  )}
                  <div className="flex flex-wrap gap-3 pt-2">
                    {!isWorkspaceUnlocked && onStartEmailDemo && (
                      <button
                        type="button"
                        data-testid="vitrine-instant-demo-button"
                        onClick={onStartEmailDemo}
                        className="px-4 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Create Instant Demo Account (10-Day Free Pass)</span>
                      </button>
                    )}
                    {!isWorkspaceUnlocked && onStartGmailTrial && (
                      <button
                        type="button"
                        onClick={onStartGmailTrial}
                        className="px-4 py-2.5 rounded-xl bg-[#111317] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <span>Start 24h Gmail Trial Now</span>
                      </button>
                    )}
                    {isWorkspaceUnlocked && (
                      <button
                        type="button"
                        onClick={onAccessPlatform}
                        className="px-4 py-2.5 rounded-xl bg-[#111317] dark:bg-white text-white dark:text-[#111317] text-xs font-semibold transition"
                      >
                        Access Platform
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDemoSubmitted(null)}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Edit Request
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitDemo} noValidate className="space-y-4">
                  <div className="space-y-1.5">
                    <h3 className="text-xl font-bold text-[#111317] dark:text-white">
                      Ready to transform your operational management?
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Schedule a personalized walkthrough of SENSORIUM CAFM PRO with our solutions
                      architects.
                    </p>
                    {!isWorkspaceUnlocked && onStartEmailDemo && (
                      <button
                        type="button"
                        onClick={onStartEmailDemo}
                        className="text-[11px] font-semibold text-[#EA580C] hover:underline inline-flex items-center gap-1 pt-0.5"
                      >
                        <span>Want instant access now? Create a free 10-Day Demo Pass</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="demo-fullname"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Full name *
                      </label>
                      <input
                        id="demo-fullname"
                        type="text"
                        value={demoForm.fullName}
                        onChange={(e) => {
                          setDemoForm((prev) => ({ ...prev, fullName: e.target.value }));
                          setDemoErrors((prev) => ({ ...prev, fullName: undefined }));
                        }}
                        placeholder="Pierre Dubois"
                        className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
                      />
                      {demoErrors.fullName && (
                        <p className="text-[11px] text-rose-600 mt-1">{demoErrors.fullName}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="demo-email"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Work email *
                      </label>
                      <input
                        id="demo-email"
                        type="email"
                        value={demoForm.email}
                        onChange={(e) => {
                          setDemoForm((prev) => ({ ...prev, email: e.target.value }));
                          setDemoErrors((prev) => ({ ...prev, email: undefined }));
                        }}
                        placeholder="p.dubois@company.com"
                        className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
                      />
                      {demoErrors.email && (
                        <p className="text-[11px] text-rose-600 mt-1">{demoErrors.email}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="demo-company"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Company / Organization *
                      </label>
                      <input
                        id="demo-company"
                        type="text"
                        value={demoForm.company}
                        onChange={(e) => {
                          setDemoForm((prev) => ({ ...prev, company: e.target.value }));
                          setDemoErrors((prev) => ({ ...prev, company: undefined }));
                        }}
                        placeholder="Industrial Group"
                        className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
                      />
                      {demoErrors.company && (
                        <p className="text-[11px] text-rose-600 mt-1">{demoErrors.company}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="demo-module"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Priority module
                      </label>
                      <select
                        id="demo-module"
                        value={demoForm.moduleFocus}
                        onChange={(e) =>
                          setDemoForm((prev) => ({ ...prev, moduleFocus: e.target.value }))
                        }
                        className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
                      >
                        <option value="Full CAFM Pro Platform">
                          Full CAFM Pro Platform
                        </option>
                        <option value="CMMS & Preventive Maintenance">
                          CMMS &amp; Preventive Maintenance
                        </option>
                        <option value="RBAC Security & DORA Compliance">
                          RBAC Security &amp; DORA Compliance
                        </option>
                        <option value="Sovereign Cloud Infrastructure">
                          Sovereign Cloud Infrastructure
                        </option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="demo-message"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Context or site count (optional)
                    </label>
                    <textarea
                      id="demo-message"
                      rows={2}
                      value={demoForm.message}
                      onChange={(e) =>
                        setDemoForm((prev) => ({ ...prev, message: e.target.value }))
                      }
                      placeholder="e.g. 12 commercial sites, DORA compliance rollout, and BMS supervision..."
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#141619] border border-slate-200 dark:border-white/10 text-xs text-[#111317] dark:text-white focus:outline-none focus:border-[#EA580C]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Lock className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Data hosted in Europe · No obligation</span>
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <span>Submit Request</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* QUIET FOOTER */}
      <footer className="rounded-b-[22px] bg-[#111317] text-slate-300 px-4 sm:px-8 lg:px-12 py-6 border-t border-white/10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <div className="w-[108px] h-7 overflow-hidden flex items-center justify-center shrink-0">
              <img
                src={VITRINE_HERO_ASSETS.logo}
                alt="SENSORIUM CAFM PRO"
                className="w-[122px] h-[122px] max-w-none shrink-0 object-contain invert brightness-110"
              />
            </div>
            <span className="text-[11px] text-slate-400 hidden sm:inline">
              Innovate · Supervise · Secure
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[11px] text-slate-400">
            <button
              type="button"
              onClick={() => scrollToSection(modulesSectionRef)}
              className="hover:text-white transition"
            >
              Platform
            </button>
            <button
              type="button"
              onClick={() => scrollToSection(securitySectionRef)}
              className="hover:text-white transition"
            >
              Security
            </button>
            <button
              type="button"
              onClick={() => scrollToSection(cloudSectionRef)}
              className="hover:text-white transition"
            >
              Cloud
            </button>
            <button
              type="button"
              onClick={() => scrollToSection(gallerySectionRef)}
              className="hover:text-white transition"
            >
              Solutions
            </button>
          </div>

          <div className="text-[11px] text-slate-400">
            © 2026 SENSORIUM CAFM PRO. All rights reserved.
          </div>
        </div>
      </footer>

      {/* LIGHTBOX DETAIL MODAL FOR CROPPED VISUALS */}
      {activeAsset && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="vitrine-modal-title"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setActiveAsset(null)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-[#1a1c1f] rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-slate-100 dark:bg-[#0c0e11]">
              <img
                src={activeAsset.src}
                alt={activeAsset.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-[380px] object-cover block"
              />
              <button
                type="button"
                onClick={() => setActiveAsset(null)}
                aria-label="Close preview"
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 sm:p-6 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#EA580C]">
                {activeAsset.categoryLabel} · {activeAsset.targetPillar}
              </div>
              <h3
                id="vitrine-modal-title"
                className="text-lg font-bold text-[#111317] dark:text-white"
              >
                {activeAsset.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeAsset.subtitle}
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeAsset.targetPillar;
                    setActiveAsset(null);
                    if (isWorkspaceUnlocked && onExplorePillar) {
                      onExplorePillar(target);
                    } else {
                      scrollToSection(demoSectionRef);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <span>
                    {isWorkspaceUnlocked
                      ? `Open ${activeAsset.targetPillar}`
                      : 'Request a Demo for This Module'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}
