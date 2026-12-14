import React, { useState } from 'react';
import { Download, CheckCircle, ShieldCheck, Terminal, X, ArrowRight, Laptop } from 'lucide-react';
import { usePWAInstall } from '../../utils/usePWAInstall';

interface DesktopAppActionPlanModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function DesktopAppActionPlanModal({ isOpen, onClose }: DesktopAppActionPlanModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installStatus, setInstallStatus] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleTriggerInstall = async () => {
    try {
      const success = await install();
      if (success) {
        setInstallStatus('Application installed successfully on your computer! You can launch it from your desktop or Start menu.');
      } else {
        setInstallStatus('Installation was canceled or is not supported directly by this browser.');
      }
    } catch {
      setInstallStatus('Error during PWA installation.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto animate-fadeIn">
      <div className="relative w-full max-w-3xl bg-white dark:bg-[#16181d] border border-slate-200 dark:border-white/15 rounded-3xl shadow-2xl overflow-hidden text-slate-900 dark:text-white my-8">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 dark:border-white/10 bg-slate-50/50 dark:bg-[#1e2023]/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#EA580C]/15 dark:bg-orange-500/20 text-[#EA580C] dark:text-orange-400 flex items-center justify-center font-bold">
              <Laptop className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">Action Plan — Desktop App &amp; Full Software Installation</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Turn SENSORIUM CAFM PRO into a native desktop application (PWA)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          
          {/* Quick Install Action Banner */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-orange-500/10 via-amber-500/5 to-transparent border border-orange-500/30 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center md:text-left">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-500/20 text-orange-600 dark:text-orange-300 text-[10px] font-bold uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5" /> Virtual Desktop &amp; Offline Mode
              </div>
              <h3 className="text-sm font-bold">1-Click Direct Installation</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {isInstalled
                  ? 'The application is already installed on this device and running in native desktop mode!'
                  : isInstallable
                  ? 'Click below to install SENSORIUM CAFM PRO as a standalone desktop app on Windows, macOS, or Linux.'
                  : isIOS
                  ? "On iOS (Safari), tap the Share button and select 'Add to Home Screen'."
                  : "Open your browser menu (Chrome / Edge) and select 'Install SENSORIUM CAFM PRO'."}
              </p>
            </div>

            {!isInstalled && (
              <button
                type="button"
                onClick={handleTriggerInstall}
                className="px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#d54e05] text-white text-xs font-semibold shadow-lg shadow-orange-500/25 flex items-center gap-2 transition shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Install Desktop App</span>
              </button>
            )}

            {isInstalled && (
              <div className="px-4 py-2 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle className="w-4 h-4" />
                <span>Already Installed (Desktop Mode)</span>
              </div>
            )}
          </div>

          {installStatus && (
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300 font-medium">
              {installStatus}
            </div>
          )}

          {/* Action Plan Steps */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Action Plan &amp; Technical Specifications</h4>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              
              {/* Step 1 */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#1e2023] border border-slate-200/60 dark:border-white/10 space-y-2">
                <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs">
                  01
                </div>
                <h5 className="text-xs font-bold">PWA &amp; Service Worker</h5>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Smart caching of static assets and the SENSORIUM CAFM PRO interface for instant startup and full offline resilience.
                </p>
              </div>

              {/* Step 2 */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#1e2023] border border-slate-200/60 dark:border-white/10 space-y-2">
                <div className="w-8 h-8 rounded-xl bg-orange-500/15 text-orange-600 dark:text-orange-400 flex items-center justify-center font-bold text-xs">
                  02
                </div>
                <h5 className="text-xs font-bold">Standalone Window</h5>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Runs outside browser tabs with its own dedicated title bar, desktop shortcut icon, and direct OS integration.
                </p>
              </div>

              {/* Step 3 */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#1e2023] border border-slate-200/60 dark:border-white/10 space-y-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-xs">
                  03
                </div>
                <h5 className="text-xs font-bold">Security &amp; Sync</h5>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Secure authentication, encrypted local storage, and automatic cloud synchronization as soon as connectivity returns.
                </p>
              </div>

            </div>
          </div>

          {/* Browser instructions summary */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#1e2023] border border-slate-200/60 dark:border-white/10 space-y-3">
            <h5 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#EA580C]" /> Browser Installation Guide
            </h5>
            <ul className="text-xs space-y-2 text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <ArrowRight className="w-3.5 h-3.5 text-[#EA580C] shrink-0 mt-0.5" />
                <span><strong>Google Chrome / Brave (PC/Mac):</strong> Click the install icon (computer with arrow) in the address bar, or open menu (⋮) &gt; &ldquo;Install SENSORIUM CAFM PRO&rdquo;.</span>
              </li>
              <li className="flex items-start gap-2">
                <ArrowRight className="w-3.5 h-3.5 text-[#EA580C] shrink-0 mt-0.5" />
                <span><strong>Microsoft Edge (Windows):</strong> Click the install icon in the URL bar or open menu (...) &gt; &ldquo;Apps&rdquo; &gt; &ldquo;Install this site as an app&rdquo;.</span>
              </li>
              <li className="flex items-start gap-2">
                <ArrowRight className="w-3.5 h-3.5 text-[#EA580C] shrink-0 mt-0.5" />
                <span><strong>Safari (macOS / iOS):</strong> Open the Share menu &gt; &ldquo;Add to Dock&rdquo; or &ldquo;Add to Home Screen&rdquo;.</span>
              </li>
            </ul>
          </div>

        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-white/10 bg-slate-50/50 dark:bg-[#1e2023]/50">
          <span className="text-[11px] text-slate-400 font-mono">SENSORIUM CAFM PRO — Desktop PWA Engine v2.4</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-xs font-semibold transition"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
}
