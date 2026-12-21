import React, { useMemo, useState } from 'react';
import { Activity, ArrowUpDown, Bot } from 'lucide-react';
import { resolveServiceItemImage } from '../data/serviceImages';
import type { Agent } from '../types/agent';
import type { EnrichedSensoriumService } from '../utils/servicesAnalytics';

type SortField = 'index' | 'name' | 'rubrique' | 'latency' | 'status';
type SortDirection = 'asc' | 'desc';

interface ServicesRoleDirectoryTableProps {
  services: EnrichedSensoriumService[];
  agentById: Map<string, Agent & { groupTitle: string }>;
  onInspectService: (serviceId: string) => void;
  onInspectAgent: (agentId: string) => void;
  onSelectRubrique: (rubriqueId: string) => void;
}

const STATUS_RANK: Record<EnrichedSensoriumService['status'], number> = {
  degraded: 0,
  standby: 1,
  online: 2,
};

export function ServicesRoleDirectoryTable({
  services,
  agentById,
  onInspectService,
  onInspectAgent,
  onSelectRubrique,
}: ServicesRoleDirectoryTableProps) {
  const [sortField, setSortField] = useState<SortField>('index');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const indexedServices = useMemo(
    () => services.map((svc, idx) => ({ svc, catalogIndex: idx + 1 })),
    [services]
  );

  const sortedRows = useMemo(() => {
    const rows = [...indexedServices];
    rows.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'index':
          cmp = a.catalogIndex - b.catalogIndex;
          break;
        case 'name':
          cmp = a.svc.name.localeCompare(b.svc.name);
          break;
        case 'rubrique':
          cmp = a.svc.rubriqueTitle.localeCompare(b.svc.rubriqueTitle);
          break;
        case 'latency':
          cmp = a.svc.latencyMs - b.svc.latencyMs;
          break;
        case 'status':
          cmp = STATUS_RANK[a.svc.status] - STATUS_RANK[b.svc.status];
          break;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [indexedServices, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'latency' ? 'desc' : 'asc');
    }
  };

  if (services.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Complete service and role directory"
      data-testid="services-role-directory-table"
      className="bg-white dark:bg-[#1e2023] rounded-[20px] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white dark:border-white/[0.06] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs sm:text-sm font-bold text-[#111317] dark:text-white">
            Service &amp; Orchestrator Role Matrix
          </h2>
          <p className="text-[11px] text-[#8E929C]">
            Full inventory of {services.length} displayed microservices, their functional roles, API endpoints, and assigned AI agents.
          </p>
        </div>
        <div className="text-[11px] font-mono tabular-nums text-[#8E929C]">
          Showing {sortedRows.length} entries
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 dark:border-white/[0.06] bg-[#F8F9FA] dark:bg-[#16181b] text-[11px] font-semibold text-[#8E929C]">
              <th className="py-2.5 pl-4 pr-2 w-12">
                <button
                  type="button"
                  onClick={() => handleSort('index')}
                  className="inline-flex items-center gap-1 hover:text-[#111317] dark:hover:text-white whitespace-nowrap"
                >
                  <span>#</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 min-w-[270px]">
                <button
                  type="button"
                  onClick={() => handleSort('name')}
                  className="inline-flex items-center gap-1 hover:text-[#111317] dark:hover:text-white whitespace-nowrap"
                >
                  <span>Service &amp; Functional Role</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 min-w-[180px]">
                <button
                  type="button"
                  onClick={() => handleSort('rubrique')}
                  className="inline-flex items-center gap-1 hover:text-[#111317] dark:hover:text-white whitespace-nowrap"
                >
                  <span>Category &amp; Pillar</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 px-3 min-w-[240px]">
                Linked AI Agent &amp; Role
              </th>
              <th className="py-2.5 px-3 w-36">
                <button
                  type="button"
                  onClick={() => handleSort('latency')}
                  className="inline-flex items-center gap-1 hover:text-[#111317] dark:hover:text-white whitespace-nowrap"
                >
                  <span>Health &amp; Latency</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-2.5 pl-2 pr-4 text-right w-24">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
            {sortedRows.map(({ svc, catalogIndex }) => {
              const agent = agentById.get(svc.linkedAgentId);
              const statusLabel =
                svc.status === 'degraded'
                  ? 'Degraded'
                  : svc.status === 'standby'
                    ? 'Standby'
                    : 'Online';

              const serviceVisual = resolveServiceItemImage(
                svc.rubriqueId,
                svc.id,
                svc.name
              );

              return (
                <tr
                  key={svc.id}
                  data-testid={`role-matrix-row-${svc.id}`}
                  className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors align-top"
                >
                  <td className="py-3 pl-4 pr-2 font-mono text-[11px] text-[#8E929C] tabular-nums">
                    {String(catalogIndex).padStart(3, '0')}
                  </td>

                  <td className="py-3 px-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-12 h-8 rounded-md overflow-hidden border border-slate-200/80 dark:border-white/[0.08] bg-slate-100 dark:bg-[#282a2d] shrink-0 mt-0.5">
                        <img
                          src={serviceVisual.src}
                          alt={serviceVisual.alt}
                          referrerPolicy="no-referrer"
                          data-testid={`role-matrix-image-${svc.id}`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#111317] dark:text-white">
                          {svc.name}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-[#c4c7c9] leading-relaxed mt-0.5">
                          {svc.summary}
                        </p>
                        <div className="text-[10px] font-mono text-[#8E929C] mt-1">
                          {svc.endpoint}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => onSelectRubrique(svc.rubriqueId)}
                      className="text-left font-medium text-[#111317] dark:text-white hover:text-[#D96B43] transition-colors"
                    >
                      {svc.rubriqueTitle}
                    </button>
                    <div className="text-[11px] text-[#8E929C] mt-0.5">
                      {svc.pillar} · {svc.rubriqueCluster}
                    </div>
                  </td>

                  <td className="py-3 px-3">
                    {agent ? (
                      <div>
                        <button
                          type="button"
                          onClick={() => onInspectAgent(agent.id)}
                          className="inline-flex items-center gap-1.5 font-semibold text-[#111317] dark:text-white hover:text-[#D96B43] transition-colors"
                        >
                          <Bot
                            className="w-3.5 h-3.5 text-[#D96B43] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{agent.name}</span>
                          <span className="text-[10px] font-mono font-normal text-[#8E929C]">
                            · {agent.groupTitle}
                          </span>
                        </button>
                        <p className="text-[11px] text-slate-600 dark:text-[#c4c7c9] leading-relaxed mt-0.5">
                          {agent.description}
                        </p>
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#8E929C]">
                        Multi-Agent Router
                      </span>
                    )}
                  </td>

                  <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#111317] dark:text-white">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          svc.status === 'degraded'
                            ? 'bg-amber-400'
                            : svc.status === 'standby'
                              ? 'bg-slate-400'
                              : 'bg-emerald-500 dark:bg-[#4edea3]'
                        }`}
                      />
                      <span>{statusLabel}</span>
                    </div>
                    <div className="text-[11px] text-[#8E929C] mt-0.5">
                      {svc.latencyMs}ms · {svc.uptimePct.toFixed(1)}%
                    </div>
                  </td>

                  <td className="py-3 pl-2 pr-4 text-right">
                    <button
                      type="button"
                      onClick={() => onInspectService(svc.id)}
                      data-testid={`matrix-inspect-${svc.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-[11px] font-medium text-slate-700 dark:text-[#e2e2e6] whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Activity className="w-3 h-3 text-[#D96B43]" />
                      <span>Inspect</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
