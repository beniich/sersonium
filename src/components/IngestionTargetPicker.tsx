import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Database, Layers, Search, X } from 'lucide-react';
import {
  listIngestionTargets,
  type IngestionTargetOption,
} from '../data/ingestionSchemas';

interface IngestionTargetPickerProps {
  value: string;
  onChange: (targetId: string) => void;
  label?: string;
  id?: string;
  disabled?: boolean;
  touchFriendly?: boolean;
  placeholder?: string;
  testId?: string;
}

export function IngestionTargetPicker({
  value,
  onChange,
  label,
  id,
  disabled = false,
  touchFriendly = false,
  placeholder = 'Select a module or service…',
  testId = 'ingestion-target-picker',
}: IngestionTargetPickerProps) {
  const autoId = useId();
  const controlId = id ?? `target-picker-${autoId}`;
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const allTargets = useMemo(() => listIngestionTargets(), []);

  const selected = useMemo(
    () => allTargets.find((t) => t.targetId === value) ?? null,
    [allTargets, value]
  );

  const { nativeMatches, groupedServices, totalMatches } = useMemo(() => {
    const q = query
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    const matches = (opt: IngestionTargetOption) => {
      if (!q) return true;
      const hay = `${opt.label} ${opt.shortLabel} ${opt.categoryLabel} ${opt.targetId}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return hay.includes(q);
    };

    const natives = allTargets.filter((t) => t.group === 'native' && matches(t));
    const services = allTargets.filter((t) => t.group === 'service' && matches(t));

    const byRubrique = new Map<string, IngestionTargetOption[]>();
    for (const svc of services) {
      const bucket = byRubrique.get(svc.categoryLabel) ?? [];
      bucket.push(svc);
      byRubrique.set(svc.categoryLabel, bucket);
    }

    return {
      nativeMatches: natives,
      groupedServices: Array.from(byRubrique.entries()),
      totalMatches: natives.length + services.length,
    };
  }, [allTargets, query]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 20);
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelect = (targetId: string) => {
    onChange(targetId);
    setIsOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {label && (
        <label
          htmlFor={controlId}
          className="block text-xs font-medium text-slate-700 dark:text-[#c4c7c9] mb-1.5"
        >
          {label}
        </label>
      )}
      <button
        id={controlId}
        type="button"
        disabled={disabled}
        data-testid={testId}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-left transition-colors hover:border-slate-300 dark:hover:border-white/20 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/35 disabled:opacity-50 cursor-pointer ${
          touchFriendly ? 'min-h-[44px] py-2' : 'h-10'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {selected?.group === 'native' ? (
            <Database className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
          ) : (
            <Layers className="w-4 h-4 text-[#8E929C] shrink-0" aria-hidden="true" />
          )}
          {selected ? (
            <span className="min-w-0 flex items-baseline gap-1.5 truncate">
              <span className="text-sm font-medium text-[#111317] dark:text-white truncate">
                {selected.label}
              </span>
              <span className="hidden sm:inline text-[11px] text-[#8E929C] truncate">
                · {selected.categoryLabel}
              </span>
            </span>
          ) : (
            <span className="text-sm text-[#8E929C] truncate">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#8E929C] shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={label ?? 'Choose an ingestion target'}
          className="absolute left-0 right-0 mt-1.5 z-40 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#16181d] shadow-xl shadow-black/15 dark:shadow-black/60 overflow-hidden"
        >
          <div className="p-2 border-b border-slate-100 dark:border-white/[0.08] flex items-center gap-2">
            <Search className="w-4 h-4 text-[#8E929C] shrink-0 ml-1" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search across 6 native modules and 128 services…"
              aria-label="Filter modules and services"
              className="flex-1 bg-transparent text-sm text-[#111317] dark:text-white placeholder:text-[#8E929C] focus:outline-none py-1"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="p-1 text-[#8E929C] hover:text-[#111317] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto py-1">
            {totalMatches === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-[#8E929C]">
                No module or service matches "{query}".
              </div>
            ) : (
              <>
                {nativeMatches.length > 0 && (
                  <div className="pb-1">
                    <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8E929C]">
                      Native Field Modules ({nativeMatches.length})
                    </div>
                    {nativeMatches.map((opt) => {
                      const active = opt.targetId === value;
                      return (
                        <button
                          key={opt.targetId}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => handleSelect(opt.targetId)}
                          className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#EA580C]/10 text-[#111317] dark:text-white font-semibold'
                              : 'text-slate-700 dark:text-[#d6d9de] hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Database className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                            <span className="truncate">{opt.label}</span>
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {groupedServices.map(([rubriqueTitle, items]) => (
                  <div
                    key={rubriqueTitle}
                    className="pt-1 pb-1 border-t border-slate-100 dark:border-white/[0.06]"
                  >
                    <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8E929C] flex items-center justify-between">
                      <span className="truncate">{rubriqueTitle}</span>
                      <span className="font-mono tabular-nums ml-2 shrink-0">{items.length}</span>
                    </div>
                    {items.map((opt) => {
                      const active = opt.targetId === value;
                      return (
                        <button
                          key={opt.targetId}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => handleSelect(opt.targetId)}
                          className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#EA580C]/10 text-[#111317] dark:text-white font-semibold'
                              : 'text-slate-700 dark:text-[#d6d9de] hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
