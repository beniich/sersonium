import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { ArrowLeft, LayoutGrid } from 'lucide-react';
import ErpApp from './App';

interface ErpShellProps {
  onBackToOrbit: () => void;
}

export function ErpShell({ onBackToOrbit }: ErpShellProps) {
  return (
    <div className="relative w-full min-h-[calc(100vh-5rem)] rounded-2xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17]">
      <div className="flex items-center justify-between px-4 py-2 bg-[#111317] text-white border-b border-white/10">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <LayoutGrid className="w-4 h-4 text-[#EA580C]" />
          <span>SENSORIUM ERP Global (UEM, WAF/Zero-Trust, MinIO S3, Compute, Network, Infrastructure)</span>
        </div>
        <button
          type="button"
          onClick={onBackToOrbit}
          data-testid="erp-back-to-orbit"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Orbit Cockpit</span>
        </button>
      </div>
      <MemoryRouter initialEntries={['/overview']}>
        <ErpApp onBackToOrbit={onBackToOrbit} />
      </MemoryRouter>
    </div>
  );
}

export default ErpShell;
