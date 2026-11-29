import type { Agent } from '../types/agent';

export interface AlgorithmItem {
  title: string;
  summary: string;
  formula?: string;
  signals: string[];
}

export interface AgentTechnicalSpec {
  agentId: string;
  agentName: string;
  sources: { name: string; source: string; dataType: string; description: string }[];
  inputs: { name: string; type: string; description: string; targetAgent?: string; payloadType?: string }[];
  outputs: { targetAgent: string; payloadType: string; description: string }[];
  contextualInputs: { fromAgent: string; detail: string }[];
  sampleInputJson: Record<string, unknown>;
  sampleOutputJson: Record<string, unknown>;
  algorithms: AlgorithmItem[];
  pipelineSteps: string[];
}

export function getAgentTechnicalSpec(agent: Agent, _groupId: string = 'research'): AgentTechnicalSpec {
  return {
    agentId: agent.id,
    agentName: agent.name,
    sources: [
      { name: 'TikTok For You Feed', source: 'TikTok API', dataType: 'Video + Metadata', description: 'Trending videos, audio hooks, hashtags, and engagement metrics.' },
      { name: 'TikTok Creative Center', source: 'Official Trend API', dataType: 'Audio & Hashtags', description: 'Viral sounds and rising effect predictions.' },
    ],
    inputs: [
      { name: 'Primary Stream', type: 'JSON Stream', description: 'Incoming webhook or scraped stream payload' },
      { name: 'Configuration Params', type: 'JSON', description: 'Agent tuning parameters and thresholds' },
    ],
    outputs: [
      { targetAgent: 'Topic Router', payloadType: 'JSON / Markdown', description: 'Processed deliverable artifact and normalized scoring payload' },
      { targetAgent: 'Metrics Collector', payloadType: 'Array[String]', description: 'Execution timeline, latency, and telemetry metrics' },
    ],
    contextualInputs: [
      { fromAgent: 'Loop Feeder', detail: 'Winning angle feedback and retention benchmarks from prior iteration loop' },
      { fromAgent: 'Orchestrator Policy', detail: 'Zero-Trust tenant bounds and quota guardrails' },
    ],
    sampleInputJson: { niche: 'saas', window: '48h', threshold: 1.8 },
    sampleOutputJson: { status: 'success', confidence: 0.96, signalsDetected: 4 },
    algorithms: [
      { title: 'Trend Score Algorithm', summary: 'Calculates velocity and spread', formula: 'Trend Score = (Engagement * 1.5) + Velocity', signals: ['Velocity', 'Z-Score'] },
      { title: 'Pain Score Engine', summary: 'Quantifies audience friction', formula: 'Pain Score = Frequency * SentimentWeight', signals: ['Frequency', 'Sentiment'] },
    ],
    pipelineSteps: [
      'Ingest and normalize raw multi-source input streams',
      'Execute model inference with Zero-Trust token gating',
      'Validate outputs against brand guidelines and compliance rules',
      'Dispatch deliverables to review desk and downstream queues',
    ],
  };
}
