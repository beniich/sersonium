import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Play,
  Plus,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import {
  getNativeIngestionSchemas,
  resolveIngestionSchema,
  type IngestionApiKeySummary,
} from '../../data/ingestionSchemas';
import { SENSORIUM_RUBRIQUES } from '../../data/sensoriumCatalog';
import { ingestApi } from '../../services/apiClient';
import { IngestionTargetPicker } from '../IngestionTargetPicker';

interface ApiConnectorsTabProps {
  isAdmin: boolean;
  targetId: string;
  onTargetChange: (targetId: string) => void;
  onDataMutated: (info: { touchedClaims?: boolean; touchedInventory?: boolean }) => void;
  onNotify: (tone: 'success' | 'error', message: string) => void;
}

type SnippetLang = 'curl' | 'json' | 'js';

function buildSampleRecord(targetId: string): Record<string, unknown> {
  const schema = resolveIngestionSchema(targetId);
  if (!schema) return {};
  const sample: Record<string, unknown> = {};
  for (const field of schema.fields) {
    if (field.example !== undefined && field.example !== '') {
      sample[field.key] = field.example;
    } else if (field.required) {
      if (field.type === 'number') sample[field.key] = 1;
      else if (field.type === 'boolean') sample[field.key] = true;
      else if (field.options?.length) sample[field.key] = field.options[0];
      else sample[field.key] = `Sample ${field.label}`;
    }
  }
  return sample;
}

export function ApiConnectorsTab({
  isAdmin,
  targetId,
  onTargetChange,
  onDataMutated,
  onNotify,
}: ApiConnectorsTabProps) {
  const [keys, setKeys] = useState<IngestionApiKeySummary[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);

  const [newLabel, setNewLabel] = useState('');
  const [scopeMode, setScopeMode] = useState<'all' | 'native' | 'rubrique'>('all');
  const [selectedNatives, setSelectedNatives] = useState<string[]>([]);
  const [selectedRubrique, setSelectedRubrique] = useState<string>(SENSORIUM_RUBRIQUES[0]?.id ?? '');
  const [expiresInDays, setExpiresInDays] = useState<string>('90');
  const [isCreating, setIsCreating] = useState(false);
  const [revealedKey, setRevealedKey] = useState<{ label: string; plainKey: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [snippetLang, setSnippetLang] = useState<SnippetLang>('curl');
  const [testApiKey, setTestApiKey] = useState('');
  const [testPayloadText, setTestPayloadText] = useState(() =>
    JSON.stringify({ targetId, dryRun: true, record: buildSampleRecord(targetId) }, null, 2)
  );
  const [isTesting, setIsTesting] = useState(false);
  const [testResponse, setTestResponse] = useState<{ status: number; body: string } | null>(null);

  const nativeSchemas = useMemo(() => getNativeIngestionSchemas(), []);
  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/orbit-v1/ingest/webhook`
      : '/api/orbit-v1/ingest/webhook';

  const loadKeys = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingKeys(true);
    try {
      const res = await ingestApi.listApiKeys();
      setKeys(res.keys);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load API keys.');
    } finally {
      setLoadingKeys(false);
    }
  }, [isAdmin, onNotify]);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  useEffect(() => {
    setTestPayloadText(
      JSON.stringify({ targetId, record: buildSampleRecord(targetId) }, null, 2)
    );
  }, [targetId]);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onNotify('error', 'Clipboard copy was blocked by the browser.');
    }
  };

  const snippetBody = useMemo(
    () => JSON.stringify({ targetId, record: buildSampleRecord(targetId) }, null, 2),
    [targetId]
  );

  const snippetCode = useMemo(() => {
    if (snippetLang === 'json') return snippetBody;
    if (snippetLang === 'js') {
      return `const res = await fetch('${webhookUrl}', {\n  method: 'POST',\n  headers: {\n    'Content-Type': 'application/json',\n    'Authorization': 'Bearer <YOUR_INGESTION_KEY>',\n    'x-idempotency-key': crypto.randomUUID(),\n  },\n  body: JSON.stringify(${snippetBody}),\n});\nconsole.log(await res.json());`;
    }
    return `curl -X POST '${webhookUrl}' \\\n  -H 'Content-Type: application/json' \\\n  -H 'Authorization: Bearer <YOUR_INGESTION_KEY>' \\\n  -H 'x-idempotency-key: evt-001' \\\n  -d '${snippetBody.replace(/'/g, "'\\''")}'`;
  }, [snippetLang, snippetBody, webhookUrl]);

  if (!isAdmin) {
    return (
      <div
        data-testid="api-connectors-restricted"
        className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-8 text-center space-y-2"
      >
        <Lock className="w-5 h-5 text-[#8E929C] mx-auto" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
          API connectors are restricted to administrators
        </h2>
        <p className="text-xs text-[#8E929C] max-w-md mx-auto">
          Creating and revoking ingestion API keys (IoT, BMS, ERP) is reserved for Owner and Admin roles.
        </p>
      </div>
    );
  }

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) {
      onNotify('error', 'Enter a label to identify the key (e.g. BMS Gateway).');
      return;
    }
    const allowedTargets =
      scopeMode === 'all'
        ? ['*']
        : scopeMode === 'native'
          ? selectedNatives.length > 0
            ? selectedNatives
            : ['*']
          : selectedRubrique
            ? [`rubrique:${selectedRubrique}`]
            : ['*'];

    const daysNum = expiresInDays ? Number(expiresInDays) : null;
    setIsCreating(true);
    try {
      const created = await ingestApi.createApiKey({
        label,
        allowedTargets,
        expiresInDays: daysNum && Number.isFinite(daysNum) && daysNum > 0 ? daysNum : null,
      });
      setRevealedKey({ label: created.key.label, plainKey: created.plainKey });
      setTestApiKey(created.plainKey);
      setNewLabel('');
      setSelectedNatives([]);
      await loadKeys();
      onNotify('success', `Key "${created.key.label}" created. Copy it now.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error creating API key.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleRevoke = async (key: IngestionApiKeySummary) => {
    try {
      await ingestApi.revokeApiKey(key.id);
      await loadKeys();
      onNotify('success', `Key "${key.label}" revoked.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to revoke key.');
    }
  };

  const handleRunTest = async (dryRun: boolean) => {
    if (!testApiKey.trim()) {
      onNotify('error', 'Paste or generate an ingestion key to test the webhook.');
      return;
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(testPayloadText) as Record<string, unknown>;
    } catch {
      onNotify('error', 'Test JSON payload is invalid.');
      return;
    }
    setIsTesting(true);
    try {
      const res = await ingestApi.callWebhookTest(testApiKey, { ...parsed, dryRun });
      setTestResponse({ status: res.status, body: JSON.stringify(res.data, null, 2) });
      await loadKeys();
      if (!dryRun && res.ok) {
        const respData = (res.data ?? {}) as { touchedClaims?: boolean; touchedInventory?: boolean };
        onDataMutated({
          touchedClaims: Boolean(respData.touchedClaims),
          touchedInventory: Boolean(respData.touchedInventory),
        });
        onNotify('success', 'Live webhook request accepted.');
      }
    } catch (err) {
      setTestResponse({
        status: 0,
        body: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="api-connectors-tab">
      {/* Create API key */}
      <section className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[#111317] dark:text-white">
            Webhook Ingestion Keys (IoT, BMS, ERP)
          </h2>
        </div>

        <form onSubmit={(e) => void handleCreateKey(e)} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="apikey-label-input"
              className="block text-xs font-medium text-slate-700 dark:text-[#c4c7c9] mb-1.5"
            >
              Key Label
            </label>
            <input
              id="apikey-label-input"
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="e.g. North Tower BMS Gateway"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-sm text-[#111317] dark:text-white"
            />
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="apikey-scope-select"
              className="block text-xs font-medium text-slate-700 dark:text-[#c4c7c9] mb-1.5"
            >
              Allowed Scope
            </label>
            <select
              id="apikey-scope-select"
              value={scopeMode}
              onChange={(e) => setScopeMode(e.target.value as 'all' | 'native' | 'rubrique')}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-sm text-[#111317] dark:text-white"
            >
              <option value="all">All services (*)</option>
              <option value="native">Selected native modules</option>
              <option value="rubrique">One full category</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="apikey-expiry-select"
              className="block text-xs font-medium text-slate-700 dark:text-[#c4c7c9] mb-1.5"
            >
              Expiration
            </label>
            <select
              id="apikey-expiry-select"
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-sm text-[#111317] dark:text-white"
            >
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="365">1 year</option>
              <option value="">No expiration</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={isCreating}
              data-testid="apikey-create-button"
              className="w-full h-10 px-4 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] disabled:opacity-55 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isCreating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Generate Key</span>
            </button>
          </div>
        </form>

        {scopeMode === 'native' && (
          <div className="flex flex-wrap gap-2 pt-1">
            {nativeSchemas.map((s) => {
              const checked = selectedNatives.includes(s.targetId);
              return (
                <label
                  key={s.targetId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-[#d0d3d8] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setSelectedNatives((prev) =>
                        e.target.checked
                          ? [...prev, s.targetId]
                          : prev.filter((id) => id !== s.targetId)
                      )
                    }
                    className="accent-[#EA580C]"
                  />
                  <span>{s.shortLabel}</span>
                </label>
              );
            })}
          </div>
        )}

        {scopeMode === 'rubrique' && (
          <div className="max-w-md pt-1">
            <select
              aria-label="Allowed category"
              value={selectedRubrique}
              onChange={(e) => setSelectedRubrique(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-xs text-[#111317] dark:text-white"
            >
              {SENSORIUM_RUBRIQUES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({r.count} services)
                </option>
              ))}
            </select>
          </div>
        )}

        {revealedKey && (
          <div
            data-testid="apikey-revealed-callout"
            className="rounded-xl border border-[#EA580C]/50 bg-[#EA580C]/5 p-4 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs">
                <span className="font-semibold text-[#111317] dark:text-white">
                  Key created ({revealedKey.label})
                </span>
                <span className="text-[#8E929C]">
                  {' '}— Shown once. Store it securely in your secrets vault.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setRevealedKey(null)}
                aria-label="Hide generated key"
                className="text-[#8E929C] hover:text-[#111317] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <code
                data-testid="apikey-plain-value"
                className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-[#111317] border border-slate-200 dark:border-white/[0.1] text-xs font-mono text-[#111317] dark:text-white break-all select-all"
              >
                {revealedKey.plainKey}
              </code>
              <button
                type="button"
                onClick={() => void copyText('plain', revealedKey.plainKey)}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-xs font-medium text-[#111317] dark:text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copiedId === 'plain' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'plain' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Keys Table */}
        <div className="overflow-x-auto pt-2">
          {loadingKeys ? (
            <p className="text-xs text-[#8E929C] py-4 text-center">Loading keys…</p>
          ) : keys.length === 0 ? (
            <p className="text-xs text-[#8E929C] py-4 text-center">
              No active ingestion keys for this organization.
            </p>
          ) : (
            <table className="w-full text-left border-collapse text-xs" data-testid="apikeys-table">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#8E929C]">
                  <th className="py-2 pr-3">Label</th>
                  <th className="py-2 pr-3">Prefix</th>
                  <th className="py-2 pr-3">Scope</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Requests</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {keys.map((k) => (
                  <tr key={k.id} className="h-10">
                    <td className="py-2 pr-3 font-medium text-[#111317] dark:text-white">{k.label}</td>
                    <td className="py-2 pr-3 font-mono text-[#8E929C]">{k.keyPrefix.replace(/[….]+$/, '')}…</td>
                    <td className="py-2 pr-3 text-[#8E929C] truncate max-w-[200px]">
                      {k.allowedTargets.includes('*')
                        ? 'All (*)'
                        : `${k.allowedTargets.length} target(s)`}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={
                          k.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : 'text-[#8E929C]'
                        }
                      >
                        {k.status === 'active' ? 'Active' : 'Revoked'}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-[#8E929C]">
                      {k.requestCount}
                    </td>
                    <td className="py-2 text-right">
                      {k.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleRevoke(k)}
                          aria-label={`Revoke key ${k.label}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-medium cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Endpoint & Interactive Tester */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section className="lg:col-span-6 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Webhook className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#111317] dark:text-white">
              Endpoint &amp; examples
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-white/[0.08] text-xs font-mono text-[#111317] dark:text-white truncate">
              POST {webhookUrl}
            </code>
            <button
              type="button"
              onClick={() => void copyText('url', webhookUrl)}
              aria-label="Copy webhook URL"
              className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-[#d0d3d8] cursor-pointer"
            >
              {copiedId === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          <IngestionTargetPicker
            label="Example for target"
            value={targetId}
            onChange={onTargetChange}
            testId="api-target-picker"
          />

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="inline-flex items-center gap-3 text-xs">
              {(
                [
                  { id: 'curl', label: 'cURL' },
                  { id: 'json', label: 'JSON' },
                  { id: 'js', label: 'JavaScript' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSnippetLang(tab.id)}
                  className={`cursor-pointer ${
                    snippetLang === tab.id
                      ? 'font-semibold text-[#111317] dark:text-white underline underline-offset-4 decoration-[#EA580C]'
                      : 'text-[#8E929C]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void copyText('snippet', snippetCode)}
              className="text-xs text-[#8E929C] hover:text-[#111317] dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedId === 'snippet' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copiedId === 'snippet' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <pre className="p-3 rounded-xl bg-[#0C0E11] text-[#e2e4e9] text-[11px] font-mono overflow-x-auto leading-relaxed max-h-72">
            <code>{snippetCode}</code>
          </pre>
        </section>

        <section className="lg:col-span-6 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#16181d] p-5 space-y-3.5">
          <h3 className="text-sm font-semibold text-[#111317] dark:text-white">
            Interactive webhook tester
          </h3>

          <div>
            <label
              htmlFor="webhook-test-key"
              className="block text-xs font-medium text-slate-700 dark:text-[#c4c7c9] mb-1.5"
            >
              Ingestion Key (Bearer)
            </label>
            <input
              id="webhook-test-key"
              type="password"
              value={testApiKey}
              onChange={(e) => setTestApiKey(e.target.value)}
              placeholder="sens_ing_…"
              autoComplete="off"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-xs font-mono text-[#111317] dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="webhook-test-payload"
              className="block text-xs font-medium text-slate-700 dark:text-[#c4c7c9] mb-1.5"
            >
              JSON Body
            </label>
            <textarea
              id="webhook-test-payload"
              rows={8}
              value={testPayloadText}
              onChange={(e) => setTestPayloadText(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141619] text-xs font-mono text-[#111317] dark:text-white resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isTesting}
              onClick={() => void handleRunTest(true)}
              data-testid="webhook-test-dryrun-button"
              className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-semibold text-[#111317] dark:text-white hover:bg-slate-50 dark:hover:bg-white/[0.04] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>Simulate (dry-run)</span>
            </button>
            <button
              type="button"
              disabled={isTesting}
              onClick={() => void handleRunTest(false)}
              data-testid="webhook-test-real-button"
              className="h-10 px-4 rounded-xl bg-[#EA580C] hover:bg-[#dc4e07] disabled:opacity-55 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Send (live)</span>
            </button>
          </div>

          {testResponse && (
            <div className="space-y-1 pt-1" data-testid="webhook-test-response">
              <div className="text-[11px] font-mono text-[#8E929C] tabular-nums">
                HTTP{' '}
                <span
                  data-testid="webhook-test-status"
                  className={
                    testResponse.status >= 200 && testResponse.status < 300
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-rose-600 dark:text-rose-400 font-semibold'
                  }
                >
                  {testResponse.status}
                </span>
              </div>
              <pre className="p-3 rounded-xl bg-[#0C0E11] text-[#e2e4e9] text-[11px] font-mono overflow-x-auto max-h-52">
                <code>{testResponse.body}</code>
              </pre>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
