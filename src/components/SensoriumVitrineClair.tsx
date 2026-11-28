import React, { useState } from 'react';
import {
  Building2,
  Lock,
  Box,
  Wrench,
  ShieldCheck,
  FileText,
  Clock,
  Radio,
  CheckCircle2,
  ArrowRight,
  ChevronDown,
  Globe,
  Menu,
  X,
  Play,
  Check,
  Send,
  Cloud,
  FileCheck,
  Cpu,
  LayoutDashboard,
  Sparkles,
  UserCheck,
  LogOut,
  Receipt
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { logout } from '../firebase';
import authService from '../services/auth.service';
import TrialService from '../services/trial.service';
import { GoogleLogoIcon } from './ShowcaseViewer';
import { PageEnergie } from './vitrine/PageEnergie';
import { PageSecurite } from './vitrine/PageSecurite';
import { PageConformite } from './vitrine/PageConformite';
import { PageFonctionnalites } from './vitrine/PageFonctionnalites';
import { PageCloud } from './vitrine/PageCloud';
import { SensoriumAuthModal } from './SensoriumAuthModal';

type VitrinePage = 'accueil' | 'plateforme' | 'fonctionnalites' | 'securite' | 'conformite' | 'cloud' | 'apropos' | 'contact';

interface SensoriumVitrineClairProps {
  onSignIn?: () => void;
  onEnterDashboard: () => void;
  onEnterDemo?: () => void;
  onNavigate?: (path: any) => void;
  onLaunchCockpit?: () => void;
  onOpenPricing?: () => void;
  user?: User | null;
  isDark?: boolean;
  toggleTheme?: () => void;
}

export const SensoriumVitrineClair: React.FC<SensoriumVitrineClairProps> = ({
  onSignIn,
  onEnterDashboard,
  onEnterDemo,
  onNavigate,
  onLaunchCockpit,
  onOpenPricing,
  user,
  isDark = false,
  toggleTheme,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeLang, setActiveLang] = useState<'FR' | 'EN'>('FR');
  const [isDemoModalOpen, setIsDemoModalOpen] = useState(false);
  const [demoForm, setDemoForm] = useState({ name: '', email: '', company: '', phone: '', message: '' });
  const [demoSubmitted, setDemoSubmitted] = useState(false);
  const [activePage, setActivePage] = useState<VitrinePage>('accueil');

  // Gestion d'authentification et Inscription (Registration Guard)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'register' | 'login' | 'demo'>('register');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const [registeredUser, setRegisteredUser] = useState<{ name: string; email: string; company?: string; role?: string } | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('sensorium_registered_user');
        if (saved) return JSON.parse(saved);
      } catch { }
    }
    return null;
  });

  // Profil effectif connectÃ© (prioritÃ© Ã  Firebase Auth, sinon compte enregistrÃ©)
  const effectiveUser = user ? {
    name: user.displayName || user.email?.split('@')[0] || 'Utilisateur',
    email: user.email || '',
    photoURL: user.photoURL,
    company: registeredUser?.company || 'SENSORIUM Client',
    isGoogle: true
  } : registeredUser ? {
    name: registeredUser.name,
    email: registeredUser.email,
    photoURL: null,
    company: registeredUser.company,
    isGoogle: false
  } : null;

  // Connexion Google OAuth SSO sans redirection automatique vers le dashboard
  const handleGoogleLogin = async () => {
    try {
      setIsLoggingIn(true);
      if (onSignIn) {
        await onSignIn();
      } else {
        await authService.loginWithGoogle();
      }
    } catch (err) {
      console.warn("[Vitrine] Google login error:", err);
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Sas d'accÃ¨s au dashboard : si pas encore enregistrÃ© / connectÃ©, ouvrir la modale d'inscription
  const handleRequireAuthOrEnter = (tab: 'register' | 'login' | 'demo' = 'register') => {
    if (effectiveUser) {
      onEnterDashboard();
    } else {
      setAuthModalTab(tab);
      setIsAuthModalOpen(true);
    }
  };

  // AccÃ¨s immÃ©diat et fluide au Dashboard DÃ©mo avec Pass 10 Jours Enterprise dÃ©bloquÃ©
  const handleLaunchDemo = () => {
    TrialService.activate10DayFreeTrial();
    authService.loginAsDemo();
    setRegisteredUser({
      name: "Visiteur DÃ©mo (Pass 10 Jours)",
      email: "demo@sensorium.cloudindustrie.com",
      company: "SENSORIUM DÃ©mo Corp",
      role: "Administrateur Enterprise (Essai 10 Jours)"
    });
    if (onEnterDemo) {
      onEnterDemo();
    } else {
      onEnterDashboard();
    }
  };

  const handleAuthSuccess = (userData?: any) => {
    if (userData) {
      setRegisteredUser(userData);
    }
    // L'utilisateur reste sur la vitrine avec son compte authentifiÃ©
  };

  const handleUserLogout = async () => {
    try {
      await logout();
    } catch {}
    try {
      authService.logout();
    } catch {}
    localStorage.removeItem('sensorium_registered_user');
    localStorage.removeItem('sensorium_user_session');
    localStorage.removeItem('sensorium_auth_user');
    setRegisteredUser(null);
    setIsUserDropdownOpen(false);
    window.dispatchEvent(new CustomEvent('sensorium:profile_updated'));
  };

  const navigateTo = (page: VitrinePage) => {
    setActivePage(page);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDemoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDemoSubmitted(true);
    setTimeout(() => {
      setIsDemoModalOpen(false);
      setDemoSubmitted(false);
      setDemoForm({ name: '', email: '', company: '', phone: '', message: '' });
    }, 2200);
  };

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-white text-slate-900 font-['Inter',sans-serif] selection:bg-[#e0822d]/20 selection:text-[#e0822d] relative antialiased">

      {/* â”€â”€ BANNIÃˆRE PASS DÃ‰COUVERTE 10 JOURS TOUS SERVICES â”€â”€ */}
      <div className="w-full bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white px-3 py-2 text-center text-xs border-b border-orange-500/25 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
        <span className="flex items-center gap-1.5 font-medium">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse shrink-0" />
          <span>Offre SpÃ©ciale : <strong>10 Jours d'accÃ¨s gratuit</strong> Ã  TOUS les services (Cockpit 3D, 36 Agents IA, GMAO, TÃ©lÃ©mÃ©trie)</span>
        </span>
        <button
          onClick={handleLaunchDemo}
          className="px-3 py-1 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-110 font-bold text-[11px] shadow-sm transition-all cursor-pointer whitespace-nowrap"
        >
          Activer mon Pass 10 Jours â†’
        </button>
      </div>

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
          1. HEADER / NAVBAR
      â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <header className="sticky top-0 w-full z-50 bg-white/95 backdrop-blur-md border-b border-slate-100 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">

          {/* Logo SENSORIUM CAFM PRO */}
          <div className="flex items-center gap-2 cursor-pointer shrink-0" onClick={() => scrollTo('accueil')}>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center bg-white shadow-xs border border-slate-200 overflow-hidden p-1 shrink-0">
              <img src="/logo-cafm-pro.png" alt="SENSORIUM Icon" className="w-full h-full object-contain" />
            </div>
            <div className="flex flex-col text-left shrink-0">
              <span className="font-['Manrope'] font-extrabold text-sm tracking-tight text-slate-900 leading-none whitespace-nowrap">
                SENSORIUM
              </span>
              <span className="text-[9px] tracking-[0.2em] font-semibold text-slate-500 uppercase mt-0.5 whitespace-nowrap">
                CAFM PRO
              </span>
            </div>
          </div>

          {/* Navigation Links â€” desktop only (â‰¥ xl = 1280px) */}
          <nav className="hidden xl:flex flex-1 items-center justify-center gap-3 2xl:gap-5 text-xs font-medium text-slate-600">
            <button onClick={() => navigateTo('accueil')} className={`whitespace-nowrap ${activePage === 'accueil' ? 'text-slate-900 font-semibold border-b-2 border-[#e0822d]' : 'hover:text-slate-900 transition-colors'} cursor-pointer pb-1`}>
              Accueil
            </button>
            <button onClick={() => navigateTo('plateforme')} className={`whitespace-nowrap flex items-center gap-1 ${activePage === 'plateforme' ? 'text-slate-900 font-semibold border-b-2 border-[#e0822d]' : 'hover:text-slate-900 transition-colors'} cursor-pointer pb-1`}>
              Plateforme <ChevronDown className="w-3 h-3 text-slate-400 mt-0.5" />
            </button>
            <button onClick={() => navigateTo('fonctionnalites')} className={`whitespace-nowrap ${activePage === 'fonctionnalites' ? 'text-slate-900 font-semibold border-b-2 border-[#e0822d]' : 'hover:text-slate-900 transition-colors'} cursor-pointer pb-1`}>
              FonctionnalitÃ©s
            </button>
            <button onClick={() => navigateTo('securite')} className={`whitespace-nowrap flex items-center gap-1 ${activePage === 'securite' ? 'text-slate-900 font-semibold border-b-2 border-[#e0822d]' : 'hover:text-slate-900 transition-colors'} cursor-pointer pb-1`}>
              SÃ©curitÃ© <ChevronDown className="w-3 h-3 text-slate-400 mt-0.5" />
            </button>
            <button onClick={() => navigateTo('conformite')} className={`whitespace-nowrap flex items-center gap-1 ${activePage === 'conformite' ? 'text-slate-900 font-semibold border-b-2 border-[#e0822d]' : 'hover:text-slate-900 transition-colors'} cursor-pointer pb-1`}>
              ConformitÃ© <ChevronDown className="w-3 h-3 text-slate-400 mt-0.5" />
            </button>
            <button onClick={() => navigateTo('cloud')} className={`whitespace-nowrap flex items-center gap-1 ${activePage === 'cloud' ? 'text-slate-900 font-semibold border-b-2 border-[#e0822d]' : 'hover:text-slate-900 transition-colors'} cursor-pointer pb-1`}>
              Cloud <ChevronDown className="w-3 h-3 text-slate-400 mt-0.5" />
            </button>
            <button onClick={() => navigateTo('apropos')} className={`whitespace-nowrap flex items-center gap-1 ${activePage === 'apropos' ? 'text-slate-900 font-semibold border-b-2 border-[#e0822d]' : 'hover:text-slate-900 transition-colors'} cursor-pointer pb-1`}>
              Ã€ propos <ChevronDown className="w-3 h-3 text-slate-400 mt-0.5" />
            </button>
            <button onClick={() => navigateTo('contact')} className={`whitespace-nowrap ${activePage === 'contact' ? 'text-slate-900 font-semibold border-b-2 border-[#e0822d]' : 'hover:text-slate-900 transition-colors'} cursor-pointer pb-1`}>
              Contact
            </button>
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 shrink-0">

            {/* â”€â”€ Desktop actions (â‰¥ xl) â”€â”€ */}
            {effectiveUser ? (
              <div className="relative hidden xl:flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setIsUserDropdownOpen(!isUserDropdownOpen)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-50 hover:bg-orange-100/80 border border-orange-200 text-xs transition-all cursor-pointer shadow-xs"
                >
                  {effectiveUser.photoURL ? (
                    <img src={effectiveUser.photoURL} alt="Avatar" className="w-5 h-5 rounded-full object-cover border border-orange-300 shrink-0" />
                  ) : (
                    <UserCheck className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                  )}
                  <span className="font-bold text-slate-800 truncate max-w-[110px]">{effectiveUser.name}</span>
                  <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                </button>

                {isUserDropdownOpen && (
                  <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl bg-white border border-slate-200 shadow-2xl p-2 z-50 animate-in fade-in slide-in-from-top-1 duration-150 text-left">
                    <div className="p-3 border-b border-slate-100 mb-1">
                      <p className="text-xs font-bold text-slate-900 truncate">{effectiveUser.name}</p>
                      <p className="text-[10px] text-slate-500 font-mono truncate">{effectiveUser.email}</p>
                      <span className="inline-block mt-1 text-[9px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                        âœ“ Compte VÃ©rifiÃ© &amp; ConnectÃ©
                      </span>
                    </div>
                    <button onClick={() => { setIsUserDropdownOpen(false); onEnterDashboard(); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-700 hover:bg-slate-50 transition cursor-pointer text-left">
                      <LayoutDashboard size={14} className="text-orange-500" />
                      <span>Tableau de Bord &amp; Cockpit</span>
                    </button>
                    <button onClick={() => { setIsUserDropdownOpen(false); if (onOpenPricing) onOpenPricing(); else window.location.href = "/pricing"; }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-slate-700 hover:bg-slate-50 transition cursor-pointer text-left">
                      <Receipt size={14} className="text-cyan-600" />
                      <span>Factures &amp; Quotas IA</span>
                    </button>
                    <div className="border-t border-slate-100 my-1" />
                    <button onClick={handleUserLogout}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-rose-600 hover:bg-rose-50 transition cursor-pointer text-left">
                      <LogOut size={14} />
                      <span>Se DÃ©connecter</span>
                    </button>
                  </div>
                )}

                <button onClick={onEnterDashboard}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-['Manrope'] font-bold text-xs shadow-sm hover:shadow-md transition-all cursor-pointer whitespace-nowrap">
                  <LayoutDashboard className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span>Mon Dashboard</span>
                </button>
              </div>
            ) : (
              <div className="hidden xl:flex items-center gap-1.5 shrink-0">
                <button onClick={handleGoogleLogin} disabled={isLoggingIn}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-orange-600 px-3 py-1.5 rounded-full bg-white border border-slate-200 hover:border-orange-300 shadow-xs transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  title="Se connecter avec votre compte Google / Gmail">
                  <GoogleLogoIcon size={14} />
                  <span>{isLoggingIn ? "Connexion..." : "Connexion"}</span>
                </button>
                <button onClick={onEnterDashboard}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-['Manrope'] font-bold text-xs shadow-sm hover:shadow-md transition-all cursor-pointer whitespace-nowrap"
                  title="AccÃ©der au Dashboard opÃ©rationnel">
                  <LayoutDashboard className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span>Dashboard</span>
                </button>
              </div>
            )}

            {/* Bouton Pass 10 Jours Gratuit â€” desktop */}
            <button
              onClick={handleLaunchDemo}
              className="hidden xl:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-gradient-to-r from-[#e0822d] to-amber-500 hover:brightness-110 text-white font-['Manrope'] font-bold text-xs tracking-wide shadow-sm shadow-orange-500/25 hover:shadow-md transition-all cursor-pointer whitespace-nowrap"
              title="Activer 10 jours d'accÃ¨s gratuit Ã  tous les services"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-200" />
              <span>Pass 10 Jours Gratuit</span>
            </button>

            {/* Language Switcher â€” desktop uniquement */}
            <div
              className="hidden xl:flex items-center gap-1 text-xs font-semibold text-slate-600 pl-1 cursor-pointer hover:text-slate-900 select-none whitespace-nowrap"
              onClick={() => setActiveLang(activeLang === 'FR' ? 'EN' : 'FR')}
            >
              <span>{activeLang}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>

            {/* â”€â”€ Mobile: icÃ´nes compactes + hamburger (< xl) â”€â”€ */}
            <div className="flex xl:hidden items-center gap-1.5 shrink-0">
              {/* Bouton Pass 10 Jours compact */}
              <button
                onClick={handleLaunchDemo}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-500/10 hover:bg-orange-500/20 text-orange-600 font-bold text-[11px] border border-orange-300/60 transition cursor-pointer whitespace-nowrap"
                title="Pass Gratuit 10 Jours"
              >
                <Sparkles className="w-3 h-3 text-orange-600" />
                <span>Pass 10J</span>
              </button>

              {/* Bouton Dashboard compact (icÃ´ne seule) */}
              <button
                onClick={onEnterDashboard}
                className="p-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition cursor-pointer"
                title="AccÃ©der au Dashboard"
              >
                <LayoutDashboard className="w-4 h-4 text-orange-400" />
              </button>

              {/* Hamburger */}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="p-2 text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
                aria-label="Menu"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>

          </div>

        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden px-6 py-4 bg-white border-b border-slate-100 space-y-3 text-left animate-in slide-in-from-top-2 duration-150">
            {(['accueil', 'plateforme', 'fonctionnalites', 'securite', 'conformite', 'cloud', 'apropos', 'contact'] as VitrinePage[]).map((page) => (
              <button key={page} onClick={() => navigateTo(page)} className={`block text-sm w-full text-left py-1 capitalize ${activePage === page ? 'font-semibold text-orange-600' : 'text-slate-600'}`}>
                {page === 'fonctionnalites' ? 'FonctionnalitÃ©s' : page === 'apropos' ? 'Ã€ propos' : page.charAt(0).toUpperCase() + page.slice(1)}
              </button>
            ))}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              {/* AccÃ¨s Pass Gratuit 10 Jours en tÃªte de tiroir */}
              <button
                onClick={() => { setMobileMenuOpen(false); handleLaunchDemo(); }}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-white font-bold text-xs shadow-md shadow-orange-500/20 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-200" />
                <span>ðŸŽ Activer le Pass Gratuit 10 Jours (Tous Services)</span>
              </button>
              {!effectiveUser ? (
                <button
                  onClick={() => { setMobileMenuOpen(false); handleGoogleLogin(); }}
                  disabled={isLoggingIn}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-white border border-slate-200 text-slate-800 font-bold text-xs shadow-sm"
                >
                  <GoogleLogoIcon size={16} />
                  <span>{isLoggingIn ? "Connexion..." : "Connexion avec Google"}</span>
                </button>
              ) : (
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-orange-50 border border-orange-200 text-xs">
                  <div className="truncate">
                    <p className="font-bold text-slate-800">{effectiveUser.name}</p>
                    <p className="text-[10px] text-slate-500">{effectiveUser.email}</p>
                  </div>
                  <button
                    onClick={() => { setMobileMenuOpen(false); handleUserLogout(); }}
                    className="text-xs text-rose-600 font-semibold hover:underline"
                  >
                    DÃ©connexion
                  </button>
                </div>
              )}
              <button
                onClick={() => { setMobileMenuOpen(false); onEnterDashboard(); }}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-slate-900 text-white font-bold text-xs shadow-md"
              >
                <LayoutDashboard className="w-4 h-4 text-orange-400" />
                <span>{effectiveUser ? `Mon Dashboard (${effectiveUser.name})` : 'AccÃ©der au Dashboard'}</span>
              </button>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-400">Langue</span>
                <button onClick={() => setActiveLang(activeLang === 'FR' ? 'EN' : 'FR')} className="text-xs font-semibold text-slate-700 px-2 py-1 rounded bg-slate-100">
                  {activeLang}
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
          SUB-PAGES ROUTER
      â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {activePage === 'plateforme' && <main><PageEnergie onOpenDemo={() => setIsDemoModalOpen(true)} /></main>}
      {activePage === 'fonctionnalites' && <main><PageFonctionnalites onOpenDemo={() => setIsDemoModalOpen(true)} onEnterDashboard={onEnterDashboard} /></main>}
      {activePage === 'securite' && <main><PageSecurite onOpenDemo={() => setIsDemoModalOpen(true)} onEnterDashboard={onEnterDashboard} /></main>}
      {activePage === 'conformite' && <main><PageConformite onOpenDemo={() => setIsDemoModalOpen(true)} /></main>}
      {activePage === 'cloud' && <main><PageCloud onOpenDemo={() => setIsDemoModalOpen(true)} /></main>}
      {activePage === 'apropos' && (
        <main>
          <div className="min-h-[70vh] bg-white">
            <section className="py-20 bg-gradient-to-b from-slate-50 to-white border-b border-slate-100">
              <div className="max-w-4xl mx-auto px-4 sm:px-8 text-center space-y-6">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-orange-100/80 border border-orange-200 text-orange-700 text-xs font-bold uppercase tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
                  Ã€ PROPOS DE SENSORIUM
                </div>
                <h1 className="font-['Manrope'] font-extrabold text-4xl sm:text-5xl text-slate-900 tracking-tight leading-tight">
                  Une plateforme pensÃ©e pour l'excellence opÃ©rationnelle
                </h1>
                <p className="text-slate-600 text-base sm:text-lg leading-relaxed max-w-2xl mx-auto">
                  SENSORIUM CAFM PRO est nÃ© de la conviction que la gestion des infrastructures mÃ©rite une technologie de niveau enterprise â€” souveraine, traÃ§able et conforme aux normes les plus exigeantes.
                </p>
              </div>
            </section>
            <section className="py-16 bg-white">
              <div className="max-w-7xl mx-auto px-4 sm:px-8">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  {[
                    { icon: 'ðŸŽ¯', title: 'Notre Mission', desc: "Fournir aux gestionnaires d'infrastructures une plateforme unifiÃ©e, sÃ©curisÃ©e et conforme qui automatise les processus et garantit la traÃ§abilitÃ© totale." },
                    { icon: 'ðŸ”¬', title: 'Notre Vision', desc: 'Devenir la rÃ©fÃ©rence europÃ©enne des solutions CAFM souveraines, en combinant IA prÃ©dictive, conformitÃ© DORA/RGPD et infrastructure cloud haute disponibilitÃ©.' },
                    { icon: 'ðŸ’¡', title: 'Nos Valeurs', desc: 'Transparence, sÃ©curitÃ© by design, excellence opÃ©rationnelle et accompagnement personnalisÃ© de chaque client dans sa transformation numÃ©rique.' },
                  ].map((v) => (
                    <div key={v.title} className="p-8 rounded-2xl bg-slate-50 border border-slate-200/80 hover:border-orange-300/50 hover:bg-orange-50/20 transition-all">
                      <div className="text-4xl mb-4">{v.icon}</div>
                      <h3 className="font-['Manrope'] font-bold text-lg text-slate-900 mb-3">{v.title}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{v.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
            <section className="py-12 bg-slate-900 text-white">
              <div className="max-w-7xl mx-auto px-4 sm:px-8">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 text-center">
                  {[
                    { val: '500+', label: 'BÃ¢timents & sites gÃ©rÃ©s' },
                    { val: '99,99%', label: 'SLA garanti' },
                    { val: '< 200ms', label: 'Temps de rÃ©ponse' },
                    { val: '100%', label: 'SouverainetÃ© des donnÃ©es' },
                  ].map((s) => (
                    <div key={s.label}>
                      <div className="text-3xl font-black text-orange-400 mb-1">{s.val}</div>
                      <div className="text-xs text-slate-400">{s.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
            <section className="py-16 bg-white border-t border-slate-100">
              <div className="max-w-2xl mx-auto px-4 text-center space-y-6">
                <h2 className="font-['Manrope'] font-bold text-3xl text-slate-900">Rejoignez des centaines d'organisations qui nous font confiance</h2>
                <p className="text-slate-500 text-sm">PrÃªt Ã  moderniser votre gestion opÃ©rationnelle ? Parlons-en.</p>
                <button onClick={() => setIsDemoModalOpen(true)} className="inline-flex items-center gap-2 px-8 py-4 rounded-full bg-gradient-to-r from-orange-500 to-orange-600 text-white font-bold shadow-xl shadow-orange-500/30 hover:brightness-105 transition-all">
                  Demander une dÃ©mo â†’
                </button>
              </div>
            </section>
          </div>
        </main>
      )}
      {activePage === 'contact' && (
        <main>
          <div className="min-h-[60vh] flex items-center justify-center bg-white">
            <div className="text-center space-y-6 max-w-md px-6">
              <div className="text-6xl">ðŸ“§</div>
              <h2 className="text-3xl font-black text-slate-900">Contactez-nous</h2>
              <p className="text-slate-500 text-sm">Notre Ã©quipe est disponible pour rÃ©pondre Ã  toutes vos questions sur SENSORIUM CAFM PRO.</p>
              <button onClick={() => setIsDemoModalOpen(true)} className="inline-flex items-center gap-2 bg-gradient-to-r from-orange-500 to-orange-600 text-white font-bold px-6 py-3.5 rounded-xl shadow-lg shadow-orange-500/30 transition hover:brightness-105">
                Demander une dÃ©mo â†’
              </button>
            </div>
          </div>
        </main>
      )}

      {activePage === 'accueil' && (
        <main>
          {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            2. HERO SECTION
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
          <section id="accueil" className="relative w-full overflow-hidden bg-gradient-to-b from-slate-50/70 via-white to-white pt-12 sm:pt-20 pb-20">
            <div className="max-w-7xl mx-auto px-4 sm:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">

                {/* Left Column (5 cols) */}
                <div className="lg:col-span-5 space-y-6 text-left">

                  {/* Pre-title */}
                  <div className="text-[11px] font-mono font-bold tracking-[0.2em] text-slate-500 uppercase flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#e0822d]" />
                    <span>SENSORIUM CAFM PRO</span>
                  </div>

                  {/* Main Headline */}
                  <h1 className="font-['Manrope'] font-extrabold text-3xl sm:text-4xl lg:text-[42px] leading-[1.15] text-slate-900 tracking-tight">
                    La supervision opÃ©rationnelle au service de votre performance
                  </h1>

                  {/* Subtitle */}
                  <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-lg font-normal">
                    Une plateforme unifiÃ©e pour la gestion des infrastructures, la maintenance, la sÃ©curitÃ©, la conformitÃ© et la traÃ§abilitÃ©.
                  </p>

                  {/* 4 Feature Pills in a row */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-700 shadow-2xs">
                      <Box className="w-3.5 h-3.5 text-[#e0822d]" />
                      <span>CAFM / GMAO</span>
                    </div>
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-700 shadow-2xs">
                      <Lock className="w-3.5 h-3.5 text-[#e0822d]" />
                      <span>SÃ©curitÃ© &amp; AccÃ¨s</span>
                    </div>
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-700 shadow-2xs">
                      <FileCheck className="w-3.5 h-3.5 text-[#e0822d]" />
                      <span>ConformitÃ© &amp; Audit</span>
                    </div>
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-700 shadow-2xs">
                      <Cloud className="w-3.5 h-3.5 text-[#e0822d]" />
                      <span>Cloud &amp; IoT</span>
                    </div>
                  </div>

                  {/* 2 Action Buttons */}
                  <div className="flex flex-wrap items-center gap-3 pt-3">
                    <button
                      onClick={handleLaunchDemo}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-110 text-white font-['Manrope'] font-bold text-xs tracking-wide shadow-md shadow-orange-500/25 hover:shadow-lg transition-all cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-amber-200" />
                      <span>AccÃ©der en DÃ©mo Directe</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      onClick={onEnterDashboard}
                      className="inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-['Manrope'] font-semibold text-xs shadow-md hover:shadow-lg transition-all cursor-pointer group"
                    >
                      <div className="w-5 h-5 rounded-full bg-orange-500 flex items-center justify-center text-white">
                        <LayoutDashboard className="w-3 h-3 group-hover:scale-110 transition-transform" />
                      </div>
                      <span>{effectiveUser ? 'Ouvrir mon Dashboard' : 'AccÃ©der au Dashboard'}</span>
                    </button>
                  </div>

                </div>

                {/* Right Column: Master Hero Visual (7 cols) */}
                <div className="lg:col-span-7 relative min-w-0 max-w-full">
                  <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-slate-200/80 bg-slate-900 group">
                    <img
                      src="/banners/banner-1.png"
                      alt="SENSORIUM CAFM Pro â€” Architecture d'audit immuable et traÃ§abilitÃ©"
                      className="w-full h-[400px] sm:h-[480px] object-cover object-center filter contrast-[1.02] brightness-[0.98] group-hover:scale-101 transition-transform duration-700"
                      loading="eager"
                    />
                    {/* Subtle Gradient vignette */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent pointer-events-none" />
                  </div>
                </div>

              </div>
            </div>
          </section>

          {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            3. SECTION "NOS MODULES" (Horizontal Split Layout)
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
          <section id="plateforme" className="py-20 bg-white border-t border-slate-100">
            <div className="max-w-7xl mx-auto px-4 sm:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">

                {/* Left Column: Headlines (4 cols) */}
                <div className="lg:col-span-4 space-y-4 text-left lg:sticky lg:top-28">
                  <div className="text-xs font-mono font-bold tracking-wider text-[#e0822d] uppercase">
                    âœ¦ NOS MODULES
                  </div>
                  <h2 className="font-['Manrope'] font-bold text-3xl sm:text-4xl text-slate-900 tracking-tight leading-tight">
                    Une plateforme complÃ¨te pour une gestion intelligente
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    SENSORIUM CAFM PRO centralise vos donnÃ©es et automatise vos processus pour une supervision en temps rÃ©el, fiable et sÃ©curisÃ©e.
                  </p>
                  <div className="pt-2">
                    <button
                      onClick={onEnterDashboard}
                      className="inline-flex items-center gap-2 text-xs font-bold text-[#e0822d] hover:text-[#c66e20] transition-colors cursor-pointer"
                    >
                      <span>Explorer toutes les fonctionnalitÃ©s</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Right Column: 2x3 Grid of 6 Cards (8 cols) */}
                <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">

                  {/* Card 1: Gestion des actifs */}
                  <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md transition-all text-left flex flex-col justify-between group">
                    <div className="space-y-3">
                      <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-200/60 flex items-center justify-center text-[#e0822d] group-hover:scale-105 transition-transform">
                        <Box className="w-5 h-5" />
                      </div>
                      <h3 className="font-['Manrope'] font-bold text-base text-slate-900">
                        Gestion des actifs
                      </h3>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Inventaire, cycle de vie, maintenance
                      </p>
                    </div>
                  </div>

                  {/* Card 2: Maintenance (GMAO) */}
                  <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md transition-all text-left flex flex-col justify-between group">
                    <div className="space-y-3">
                      <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-200/60 flex items-center justify-center text-[#e0822d] group-hover:scale-105 transition-transform">
                        <Wrench className="w-5 h-5" />
                      </div>
                      <h3 className="font-['Manrope'] font-bold text-base text-slate-900">
                        Maintenance (GMAO)
                      </h3>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Planification, interventions, coÃ»ts
                      </p>
                    </div>
                  </div>

                  {/* Card 3: Gestion des accÃ¨s */}
                  <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md transition-all text-left flex flex-col justify-between group">
                    <div className="space-y-3">
                      <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-200/60 flex items-center justify-center text-[#e0822d] group-hover:scale-105 transition-transform">
                        <Lock className="w-5 h-5" />
                      </div>
                      <h3 className="font-['Manrope'] font-bold text-base text-slate-900">
                        Gestion des accÃ¨s
                      </h3>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        RBAC, SSO, identitÃ© numÃ©rique
                      </p>
                    </div>
                  </div>

                  {/* Card 4: TraÃ§abilitÃ© & Audit */}
                  <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md transition-all text-left flex flex-col justify-between group">
                    <div className="space-y-3">
                      <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-200/60 flex items-center justify-center text-[#e0822d] group-hover:scale-105 transition-transform">
                        <FileText className="w-5 h-5" />
                      </div>
                      <h3 className="font-['Manrope'] font-bold text-base text-slate-900">
                        TraÃ§abilitÃ© &amp; Audit
                      </h3>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Registres immuables, preuves rÃ©glementaires
                      </p>
                    </div>
                  </div>

                  {/* Card 5: ConformitÃ© DORA */}
                  <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md transition-all text-left flex flex-col justify-between group">
                    <div className="space-y-3">
                      <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-200/60 flex items-center justify-center text-[#e0822d] group-hover:scale-105 transition-transform">
                        <Clock className="w-5 h-5" />
                      </div>
                      <h3 className="font-['Manrope'] font-bold text-base text-slate-900">
                        ConformitÃ© DORA
                      </h3>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        ContrÃ´les, rapports, continuitÃ© d'activitÃ©
                      </p>
                    </div>
                  </div>

                  {/* Card 6: Supervision temps rÃ©el */}
                  <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md transition-all text-left flex flex-col justify-between group">
                    <div className="space-y-3">
                      <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-200/60 flex items-center justify-center text-[#e0822d] group-hover:scale-105 transition-transform">
                        <Radio className="w-5 h-5" />
                      </div>
                      <h3 className="font-['Manrope'] font-bold text-base text-slate-900">
                        Supervision temps rÃ©el
                      </h3>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        IoT, capteurs, tableaux de bord
                      </p>
                    </div>
                  </div>

                </div>

              </div>
            </div>
          </section>

          {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            4. SECTION "SÃ‰CURITÃ‰ & IDENTITÃ‰"
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
          <section id="securite" className="py-20 bg-slate-50/60 border-t border-slate-100">
            <div className="max-w-7xl mx-auto px-4 sm:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">

                {/* Left Column: Visual (7 cols) */}
                <div className="lg:col-span-7 relative">
                  <div className="relative rounded-2xl overflow-hidden shadow-xl border border-slate-200 bg-slate-900 group">
                    <img
                      src="/banners/banner-2.png"
                      alt="SENSORIUM CAFM Pro â€” SÃ©curitÃ© intelligente et confiance totale"
                      className="w-full h-[380px] sm:h-[440px] object-cover object-center filter contrast-[1.02] brightness-[0.98]"
                      loading="lazy"
                    />
                  </div>
                </div>

                {/* Right Column: Text & Checklist (5 cols) */}
                <div className="lg:col-span-5 space-y-6 text-left">

                  <div className="text-xs font-mono font-bold tracking-wider text-[#e0822d] uppercase">
                    âœ¦ SÃ‰CURITÃ‰ &amp; IDENTITÃ‰
                  </div>

                  <h2 className="font-['Manrope'] font-bold text-3xl sm:text-4xl text-slate-900 tracking-tight leading-tight">
                    Une identitÃ© maÃ®trisÃ©e, une confiance renforcÃ©e
                  </h2>

                  <p className="text-sm text-slate-600 leading-relaxed font-normal">
                    ContrÃ´lez les accÃ¨s, protÃ©gez vos donnÃ©es et assurez une authentification continue avec des technologies de pointe (RBAC, SSO, mTLS, MFA).
                  </p>

                  <ul className="space-y-3.5 pt-1 text-xs sm:text-sm text-slate-700">
                    <li className="flex items-center gap-3">
                      <div className="w-5 h-5 rounded-full bg-[#e0822d] flex items-center justify-center text-white shrink-0 shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                      <span>RBAC dynamique et granulaire</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <div className="w-5 h-5 rounded-full bg-[#e0822d] flex items-center justify-center text-white shrink-0 shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                      <span>SSO / MFA / mTLS</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <div className="w-5 h-5 rounded-full bg-[#e0822d] flex items-center justify-center text-white shrink-0 shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                      <span>TraÃ§abilitÃ© complÃ¨te des accÃ¨s</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <div className="w-5 h-5 rounded-full bg-[#e0822d] flex items-center justify-center text-white shrink-0 shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                      <span>DÃ©tection des anomalies et prÃ©vention des fraudes</span>
                    </li>
                  </ul>

                  <div className="pt-2">
                    <button
                      onClick={() => { if (onNavigate) onNavigate('security'); else onEnterDashboard(); }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-slate-300 hover:border-slate-400 bg-white text-slate-800 text-xs font-semibold shadow-2xs hover:shadow-xs transition-all cursor-pointer"
                    >
                      <span>En savoir plus</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#e0822d]" />
                    </button>
                  </div>

                </div>

              </div>
            </div>
          </section>

          {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            5. SECTION "CONFORMITÃ‰ DORA"
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
          <section id="conformite" className="py-20 bg-white border-t border-slate-100">
            <div className="max-w-7xl mx-auto px-4 sm:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">

                {/* Left Column: Headlines & Checklist (6 cols) */}
                <div className="lg:col-span-6 space-y-6 text-left">

                  <div className="text-xs font-mono font-bold tracking-wider text-[#e0822d] uppercase">
                    âœ¦ CONFORMITÃ‰
                  </div>

                  <h2 className="font-['Manrope'] font-bold text-3xl sm:text-4xl text-slate-900 tracking-tight leading-tight">
                    DORA et plus encore
                  </h2>

                  <p className="text-sm text-slate-600 leading-relaxed font-normal">
                    Anticipez les rÃ©glementations et gardez une longueur d'avance avec une plateforme pensÃ©e dÃ¨s l'origine pour la conformitÃ©.
                  </p>

                  <ul className="space-y-3.5 pt-1 text-xs sm:text-sm text-slate-700">
                    <li className="flex items-center gap-3">
                      <div className="w-5 h-5 rounded-full bg-[#e0822d] flex items-center justify-center text-white shrink-0 shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                      <span>DORA Art. 24 â€“ Gestion des risques TIC</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <div className="w-5 h-5 rounded-full bg-[#e0822d] flex items-center justify-center text-white shrink-0 shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                      <span>Audit et rapports automatisÃ©s</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <div className="w-5 h-5 rounded-full bg-[#e0822d] flex items-center justify-center text-white shrink-0 shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                      <span>Preuves immuables et horodatÃ©es</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <div className="w-5 h-5 rounded-full bg-[#e0822d] flex items-center justify-center text-white shrink-0 shadow-xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                      <span>ISO 27001 / RGPD / Normes sectorielles</span>
                    </li>
                  </ul>

                  <div className="pt-2">
                    <button
                      onClick={() => { if (onNavigate) onNavigate('compliance'); else onEnterDashboard(); }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-slate-300 hover:border-slate-400 bg-white text-slate-800 text-xs font-semibold shadow-2xs hover:shadow-xs transition-all cursor-pointer"
                    >
                      <span>DÃ©couvrir la conformitÃ©</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#e0822d]" />
                    </button>
                  </div>

                </div>

                {/* Right Column: Holographic Card + Shield (6 cols) */}
                <div className="lg:col-span-6">
                  <div className="relative rounded-2xl p-8 sm:p-10 bg-gradient-to-br from-slate-900 via-slate-950 to-neutral-900 text-white shadow-xl border border-slate-800 overflow-hidden flex flex-col sm:flex-row items-center justify-between gap-8">

                    <div className="absolute -right-20 -top-20 w-64 h-64 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />

                    <div className="space-y-4 text-left z-10">
                      <div className="text-xs font-mono font-bold tracking-wider text-amber-300 uppercase">
                        DORA Art. 24 Compliance
                      </div>
                      <ul className="space-y-2.5 text-xs text-slate-300 font-medium">
                        <li className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 text-amber-400" />
                          <span>Risk Management</span>
                        </li>
                        <li className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 text-amber-400" />
                          <span>Incident Reporting</span>
                        </li>
                        <li className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 text-amber-400" />
                          <span>Testing &amp; Resilience</span>
                        </li>
                        <li className="flex items-center gap-2.5">
                          <Check className="w-4 h-4 text-amber-400" />
                          <span>Third-Party Management</span>
                        </li>
                      </ul>
                    </div>

                    <div className="relative z-10 flex items-center justify-center shrink-0">
                      <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-amber-500/10 border border-amber-400/30 flex items-center justify-center shadow-[0_0_50px_rgba(245,158,11,0.25)]">
                        <div className="w-24 h-24 rounded-full bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shadow-lg">
                          <Check className="w-12 h-12 text-white stroke-[2.5]" />
                        </div>
                      </div>
                    </div>

                  </div>
                </div>

              </div>
            </div>
          </section>

          {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            6. BANDEAU DE STATISTIQUES (4 colonnes)
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
          <section id="apropos" className="py-12 bg-slate-50/80 border-y border-slate-200/80">
            <div className="max-w-7xl mx-auto px-4 sm:px-8">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 text-left">

                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#e0822d] shadow-2xs shrink-0">
                    <Building2 className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-['Manrope'] text-2xl sm:text-3xl font-extrabold text-slate-900">500+</div>
                    <div className="text-xs text-slate-500">BÃ¢timents &amp; sites gÃ©rÃ©s</div>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#e0822d] shadow-2xs shrink-0">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-['Manrope'] text-2xl sm:text-3xl font-extrabold text-slate-900">99,99%</div>
                    <div className="text-xs text-slate-500">DisponibilitÃ© de la plateforme</div>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#e0822d] shadow-2xs shrink-0">
                    <Clock className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-['Manrope'] text-2xl sm:text-3xl font-extrabold text-slate-900">&lt; 200 ms</div>
                    <div className="text-xs text-slate-500">Temps de rÃ©ponse audit</div>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#e0822d] shadow-2xs shrink-0">
                    <Globe className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-['Manrope'] text-2xl sm:text-3xl font-extrabold text-slate-900">100%</div>
                    <div className="text-xs text-slate-500">SouverainetÃ© des donnÃ©es</div>
                  </div>
                </div>

              </div>
            </div>
          </section>

          {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            7. CALL TO ACTION FINAL & BANNIÃˆRE PRE-FOOTER
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
          <section id="contact" className="py-16 bg-[#121316] text-white relative overflow-hidden">
            <div
              className="absolute inset-0 opacity-25 pointer-events-none bg-cover bg-center"
              style={{ backgroundImage: `url('/banners/banner-3.png')` }}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0c0d0f] via-[#121316]/95 to-[#0c0d0f]" />

            <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">

                {/* Left Column: Brand Statement (4 cols) */}
                <div className="lg:col-span-4 space-y-4 text-left">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/10 border border-white/20 p-1">
                      <img src="/logo-cafm-pro.png" alt="SENSORIUM" className="w-full h-full object-contain" />
                    </div>
                    <div>
                      <div className="font-['Manrope'] font-extrabold text-base tracking-tight text-white leading-none">
                        SENSORIUM
                      </div>
                      <div className="text-[10px] tracking-[0.25em] font-semibold text-orange-400 uppercase mt-0.5">
                        CAFM PRO
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
                    Plus qu'une plateforme, un Ã©cosystÃ¨me de confiance pour vos infrastructures.
                  </p>
                </div>

                {/* Right Column: CTA Box (8 cols) */}
                <div className="lg:col-span-8 p-8 sm:p-10 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md text-left flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-md">
                    <h3 className="font-['Manrope'] font-bold text-2xl text-white tracking-tight">
                      PrÃªt Ã  transformer votre gestion opÃ©rationnelle ?
                    </h3>
                    <p className="text-xs text-slate-400">
                      Contactez notre Ã©quipe pour une dÃ©monstration personnalisÃ©e.
                    </p>
                  </div>

                  <div className="shrink-0">
                    <button
                      onClick={() => setIsDemoModalOpen(true)}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#e0822d] hover:bg-[#c66e20] text-white font-['Manrope'] font-semibold text-xs tracking-wide shadow-lg shadow-orange-500/25 transition-all cursor-pointer"
                    >
                      <span>Demander une dÃ©mo</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

              </div>

              {/* Horizontal Mini Menu in Pre-Footer */}
              <div className="mt-10 pt-6 border-t border-white/10 flex flex-wrap items-center justify-end gap-6 text-xs text-slate-400">
                <button onClick={() => navigateTo('accueil')} className="hover:text-white transition-colors cursor-pointer">Accueil</button>
                <button onClick={() => navigateTo('plateforme')} className="hover:text-white transition-colors cursor-pointer">Plateforme</button>
                <button onClick={() => navigateTo('securite')} className="hover:text-white transition-colors cursor-pointer">SÃ©curitÃ©</button>
                <button onClick={() => navigateTo('conformite')} className="hover:text-white transition-colors cursor-pointer">ConformitÃ©</button>
                <button onClick={() => navigateTo('cloud')} className="hover:text-white transition-colors cursor-pointer">Cloud</button>
                <button onClick={() => navigateTo('apropos')} className="hover:text-white transition-colors cursor-pointer">Ã€ propos</button>
                <button onClick={() => navigateTo('contact')} className="hover:text-white transition-colors cursor-pointer">Contact</button>
              </div>

            </div>
          </section>
        </main>
      )}

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
          8. FOOTER
      â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <footer className="py-6 bg-white border-t border-slate-100 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-orange-50 border border-orange-200 overflow-hidden p-0.5 shrink-0">
              <img src="/logo-cafm-pro.png" alt="SENSORIUM" className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="font-['Manrope'] font-bold text-xs text-slate-800 leading-none block">SENSORIUM</span>
              <span className="text-[9px] tracking-widest font-semibold text-slate-400 uppercase">CAFM PRO</span>
            </div>
          </div>
          {/* Links */}
          <div className="flex items-center gap-5">
            <button onClick={() => { }} className="hover:text-slate-800 transition-colors cursor-pointer">Mentions lÃ©gales</button>
            <span>|</span>
            <button onClick={() => { }} className="hover:text-slate-800 transition-colors cursor-pointer">Politique de confidentialitÃ©</button>
            <span>|</span>
            <span className="text-slate-700 font-medium cursor-pointer" onClick={() => setActiveLang(activeLang === 'FR' ? 'EN' : 'FR')}>
              {activeLang === 'FR' ? 'FranÃ§ais' : 'English'} â–¾
            </span>
          </div>
          {/* Social Icons */}
          <div className="flex items-center gap-3">
            <a href="https://www.linkedin.com/company/sensorium-cafm" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-orange-100 hover:text-orange-600 flex items-center justify-center transition-colors text-slate-500">
              <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" /></svg>
            </a>
            <a href="https://www.youtube.com/@sensoriumcafm" target="_blank" rel="noopener noreferrer" aria-label="YouTube" className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-orange-100 hover:text-orange-600 flex items-center justify-center transition-colors text-slate-500">
              <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" /></svg>
            </a>
            <a href="https://x.com/sensoriumcafm" target="_blank" rel="noopener noreferrer" aria-label="Twitter/X" className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-orange-100 hover:text-orange-600 flex items-center justify-center transition-colors text-slate-500">
              <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
            </a>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-8 mt-3 text-center text-[11px] text-slate-400">
          Â© 2025 SENSORIUM CAFM PRO. Tous droits rÃ©servÃ©s.
        </div>
      </footer>

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
          9. MODAL : DEMANDER UNE DÃ‰MO
      â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {isDemoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden text-left relative">
            <button
              onClick={() => setIsDemoModalOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="p-8">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-[#e0822d]">
                  <Send className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-['Manrope'] font-bold text-xl text-slate-900">Demander une dÃ©monstration</h3>
                  <p className="text-xs text-slate-500">DÃ©couvrez SENSORIUM CAFM PRO avec un expert produit</p>
                </div>
              </div>

              {/* AccÃ¨s DÃ©mo ImmÃ©diat en 1 clic */}
              <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50/60 border border-orange-200 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-orange-600" />
                      AccÃ¨s DÃ©mo ImmÃ©diat
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Explorez le Dashboard complet en direct sans attente (Cockpit 3D, Agent Orbit, GMAO).
                    </p>
                  </div>
                  <button
                    onClick={() => { setIsDemoModalOpen(false); handleLaunchDemo(); }}
                    type="button"
                    className="shrink-0 px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-110 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>Lancer la DÃ©mo</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="relative flex items-center justify-center my-4">
                <div className="border-t border-slate-200 w-full" />
                <span className="bg-white px-2 text-[10px] uppercase font-semibold text-slate-400 absolute">ou Ã©changer avec un expert</span>
              </div>

              {demoSubmitted ? (
                <div className="py-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h4 className="font-bold text-slate-900 text-base">Demande enregistrÃ©e avec succÃ¨s !</h4>
                  <p className="text-xs text-slate-600">Un conseiller technique vous recontactera sous 24 heures.</p>
                </div>
              ) : (
                <form onSubmit={handleDemoSubmit} className="space-y-4 text-xs">
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Nom complet *</label>
                    <input
                      type="text"
                      required
                      value={demoForm.name}
                      onChange={e => setDemoForm({ ...demoForm, name: e.target.value })}
                      placeholder="Ex : Adam Benaich"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 outline-none focus:border-orange-500 transition-colors"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">Email professionnel *</label>
                      <input
                        type="email"
                        required
                        value={demoForm.email}
                        onChange={e => setDemoForm({ ...demoForm, email: e.target.value })}
                        placeholder="adam@entreprise.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 outline-none focus:border-orange-500 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">TÃ©lÃ©phone</label>
                      <input
                        type="tel"
                        value={demoForm.phone}
                        onChange={e => setDemoForm({ ...demoForm, phone: e.target.value })}
                        placeholder="+33 6 12 34 56 78"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 outline-none focus:border-orange-500 transition-colors"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Organisation / Entreprise *</label>
                    <input
                      type="text"
                      required
                      value={demoForm.company}
                      onChange={e => setDemoForm({ ...demoForm, company: e.target.value })}
                      placeholder="Ex : Airbus, Caisse des DÃ©pÃ´ts, TotalEnergies"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 outline-none focus:border-orange-500 transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Message ou besoins spÃ©cifiques</label>
                    <textarea
                      rows={3}
                      value={demoForm.message}
                      onChange={e => setDemoForm({ ...demoForm, message: e.target.value })}
                      placeholder="PrÃ©cisez votre parc immobilier ou vos objectifs (DORA, GMAO, supervision...)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 outline-none focus:border-orange-500 transition-colors resize-none"
                    />
                  </div>
                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsDemoModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      className="px-6 py-2.5 rounded-full bg-[#e0822d] hover:bg-[#c66e20] text-white font-semibold cursor-pointer shadow-md shadow-orange-500/20"
                    >
                      Envoyer ma demande
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modale d'Authentification & Inscription Entreprise (Registration) */}
      <SensoriumAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
        defaultTab={authModalTab}
      />

      {/* Bouton d'accÃ¨s rapide flottant au Dashboard */}
      <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 max-w-[calc(100vw-2rem)]">
        <button
          onClick={onEnterDashboard}
          className="flex items-center gap-2 sm:gap-2.5 px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-full bg-slate-900/95 hover:bg-slate-900 text-white text-xs font-bold shadow-2xl border border-slate-700/80 backdrop-blur-md hover:scale-105 transition-all group cursor-pointer whitespace-nowrap"
          title="Basculer vers le Dashboard exÃ©cutif"
        >
          <div className="relative shrink-0">
            <LayoutDashboard className="w-4 h-4 text-orange-400 group-hover:rotate-6 transition-transform" />
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-500" />
          </div>
          <span className="hidden xs:inline sm:inline">{effectiveUser ? 'Mon Dashboard Live' : 'AccÃ©der au Dashboard'}</span>
          <span className="xs:hidden sm:hidden">Dashboard</span>
          <ArrowRight className="w-3.5 h-3.5 text-orange-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
        </button>
      </div>

    </div>
  );
};

