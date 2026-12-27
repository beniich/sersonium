import React, { useEffect, useState } from 'react';
import {
  FileScan,
  FileSpreadsheet,
  History,
  Smartphone,
  Webhook,
} from 'lucide-react';
import {
  NATIVE_TARGET_IDS,
  canSubmitFieldRole,
  isAdminRole,
} from '../data/ingestionSchemas';
import type { OrgMember } from '../data/organizations';
import type { OfflineQueueItem } from '../utils/offlineIngestQueue';
import type { OfflineSyncController } from './FieldCaptureView';
import { AiExtractTab } from './ingest/AiExtractTab';
import { ApiConnectorsTab } from './ingest/ApiConnectorsTab';
import { BulkImportTab } from './ingest/BulkImportTab';
import { JournalQueueTab } from './ingest/JournalQueueTab';

export type IngestionHubTab = 'import' | 'ai' | 'api' | 'journal';

interface DataIngestionHubViewProps {
  currentUser: OrgMember | null;
  aiConfigured: boolean;
  offlineSync: OfflineSyncController;
  initialTab?: IngestionHubTab | null;
  initialTargetId?: string | null;
  initialAiDraft?: OfflineQueueItem | null;
  onConsumeInitialParams?: () => void;
  onOpenFieldMode: (targetId?: string) => void;
  onDataMutated: (info: { touchedClaims?: boolean; touchedInventory?: boolean }) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

const TABS: Array<{ id: IngestionHubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'import', label: 'Import File', icon: FileSpreadsheet },
  { id: 'ai', label: 'AI Extraction', icon: FileScan },
  { id: 'api', label: 'API & Connectors', icon: Webhook },
  { id: 'journal', label: 'Log & Queue', icon: History },
];

export function DataIngestionHubView({
  currentUser,
  aiConfigured,
  offlineSync,
  initialTab,
  initialTargetId,
  initialAiDraft,
  onConsumeInitialParams,
  onOpenFieldMode,
  onDataMutated,
  onNotify,
}: DataIngestionHubViewProps) {
  const isAdmin = isAdminRole(currentUser?.role);
  const canSubmit = canSubmitFieldRole(currentUser?.role);

  const [activeTab, setActiveTab] = useState<IngestionHubTab>(() =>
    initialTab ?? (isAdmin ? 'import' : canSubmit ? 'ai' : 'journal')
  );
  const [targetId, setTargetId] = useState<string>(
    initialTargetId || NATIVE_TARGET_IDS.INVENTORY_ITEMS
  );
  const [pendingDraft, setPendingDraft] = useState<OfflineQueueItem | null>(
    initialAiDraft ?? null
  );
  const [journalRefreshToken, setJournalRefreshToken] = useState(0);

  useEffect(() => {
    if (!initialTab && !initialTargetId && !initialAiDraft) return;
    if (initialTab) setActiveTab(initialTab);
    if (initialTargetId) setTargetId(initialTargetId);
    if (initialAiDraft) {
      setPendingDraft(initialAiDraft);
      setActiveTab('ai');
    }
    onConsumeInitialParams?.();
  }, [initialTab, initialTargetId, initialAiDraft, onConsumeInitialParams]);

  const handleMutated = (info: { touchedClaims?: boolean; touchedInventory?: boolean }) => {
    setJournalRefreshToken((n) => n + 1);
    onDataMutated(info);
  };

  return (
    <div className="space-y-4" data-testid="data-ingestion-hub-view">
      {/* Header Toolbar with 4 segmented tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Import and ingestion channels"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#16181d] border border-slate-200/80 dark:border-white/[0.08]"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`ingest-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-[#24272c] text-[#111317] dark:text-white font-semibold border border-slate-200/80 dark:border-white/[0.08]'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${active ? 'text-[#EA580C]' : ''}`}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                {tab.id === 'journal' && offlineSync.totalPendingCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-[#EA580C]">
                    ({offlineSync.totalPendingCount})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onOpenFieldMode(targetId)}
          data-testid="hub-open-field-mode-button"
          className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#16181d] hover:bg-slate-50 dark:hover:bg-white/[0.05] text-xs font-semibold text-[#111317] dark:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#EA580C]" />
          <span>Field Mode</span>
        </button>
      </div>

      {activeTab === 'import' && (
        <BulkImportTab
          isAdmin={isAdmin}
          targetId={targetId}
          onTargetChange={setTargetId}
          onOpenFieldMode={() => onOpenFieldMode(targetId)}
          onOpenJournal={() => {
            setJournalRefreshToken((n) => n + 1);
            setActiveTab('journal');
          }}
          onDataMutated={handleMutated}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'ai' && (
        <AiExtractTab
          canSubmit={canSubmit}
          aiConfigured={aiConfigured}
          targetId={targetId}
          onTargetChange={setTargetId}
          offlineSync={offlineSync}
          initialDraft={pendingDraft}
          onConsumeInitialDraft={() => setPendingDraft(null)}
          onDataMutated={handleMutated}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'api' && (
        <ApiConnectorsTab
          isAdmin={isAdmin}
          targetId={targetId}
          onTargetChange={setTargetId}
          onDataMutated={handleMutated}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'journal' && (
        <JournalQueueTab
          isAdmin={isAdmin}
          offlineSync={offlineSync}
          refreshToken={journalRefreshToken}
          onOpenAiDraft={(draft) => {
            setPendingDraft(draft);
            setTargetId(draft.targetId);
            setActiveTab('ai');
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
