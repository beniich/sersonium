import React from 'react';

interface AgentOrbitStubProps {
  isDark?: boolean;
  onToggleTheme?: () => void;
  user?: unknown;
  onNavigateToERP?: () => void;
}

export default function AgentOrbit({ onNavigateToERP }: AgentOrbitStubProps) {
  return (
    <div className="p-8 text-center">
      <button
        type="button"
        onClick={onNavigateToERP}
        className="px-4 py-2 rounded-xl bg-[#EA580C] text-white text-xs font-semibold cursor-pointer"
      >
        Ouvrir ERP Global
      </button>
    </div>
  );
}
