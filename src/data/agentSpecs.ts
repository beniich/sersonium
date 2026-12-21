import type { Agent } from '../types/agent';

export interface AgentTechnicalSpec {
  sources: { source: string; dataType: string; description: string }[];
  contextualInputs: { fromAgent: string; detail: string }[];
  sampleInputJson: Record<string, unknown>;
  outputs: { targetAgent: string; payloadType: string; description: string }[];
  sampleOutputJson: Record<string, unknown>;
  algorithms: { title: string; summary: string; formula?: string; signals: string[] }[];
  pipelineSteps: string[];
}

const SPECIFIC_AGENT_SPECS: Record<string, AgentTechnicalSpec> = {
  r1: {
    sources: [
      {
        source: 'TikTok Creative Center',
        dataType: 'JSON Stream',
        description: 'Trending audio hooks, velocity metrics, and breakout hashtags.',
      },
      {
        source: 'TikTok Sound Graph',
        dataType: 'Time Series',
        description: 'Hourly acceleration curves across target niches.',
      },
      {
        source: 'Creator Watchlist',
        dataType: 'Feed RSS/API',
        description: 'Top 200 tracked category creators and viral format shifts.',
      },
      {
        source: 'Audience Engagement Logs',
        dataType: 'Event Stream',
        description: 'Share-to-view ratios and completion percentiles.',
      },
      {
        source: 'Cross-Platform Signals',
        dataType: 'Webhook',
        description: 'Early trend crossover between Reels, Shorts, and TikTok.',
      },
    ],
    contextualInputs: [
      {
        fromAgent: 'Loop Feeder',
        detail: 'Previously winning campaign angles and retention winners.',
      },
      {
        fromAgent: 'Audience Listener',
        detail: 'Active customer pain keywords to match against emerging sounds.',
      },
    ],
    sampleInputJson: {
      niche: 'B2B SaaS & CAFM',
      windowHours: 24,
      minVelocityMultiplier: 2.4,
    },
    outputs: [
      {
        targetAgent: 'Post Writer',
        payloadType: 'TrendBrief',
        description: 'Top 5 ranked hook templates with example scripts.',
      },
      {
        targetAgent: 'Visual Designer',
        payloadType: 'StyleCue',
        description: 'Visual framing and thumbnail pacing directives.',
      },
      {
        targetAgent: 'Video Editor',
        payloadType: 'CutTemplate',
        description: 'Audio beat markers and 3-second hook structure.',
      },
      {
        targetAgent: 'Scheduler',
        payloadType: 'PublishWindow',
        description: 'Peak velocity posting windows by timezone.',
      },
      {
        targetAgent: 'Weekly Digest',
        payloadType: 'TelemetrySummary',
        description: 'Aggregated trend breakout performance metrics.',
      },
    ],
    sampleOutputJson: {
      topHook: 'Stop managing facilities on spreadsheets',
      trendScore: 94.2,
      recommendedFormat: '18s problem-agitate-solve',
    },
    algorithms: [
      {
        title: 'Breakout Trend Velocity Scoring',
        summary: 'Ranks emerging formats by acceleration relative to niche baseline.',
        formula: 'Trend Score = (Velocity_24h * 0.45) + (CompletionRate * 0.35) + (ShareRatio * 0.20)',
        signals: ['24h velocity', 'completion rate', 'share ratio', 'audio reuse count'],
      },
      {
        title: 'Format Saturation Decay',
        summary: 'Penalizes overused hooks once creator adoption crosses saturation threshold.',
        signals: ['creator saturation', 'engagement decay slope'],
      },
    ],
    pipelineSteps: [
      'Ingest multi-source creative and velocity streams',
      'Normalize engagement signals against 14-day niche baseline',
      'Compute composite Trend Score and filter saturated formats',
      'Route prioritized TrendBrief payloads to Content and Publish pillars',
    ],
  },
  r2: {
    sources: [
      {
        source: 'Reddit Subreddit Firehose',
        dataType: 'JSON API',
        description: 'High-signal B2B, operations, and software threads.',
      },
      {
        source: 'Support Ticket Transcripts',
        dataType: 'Text Corpus',
        description: 'Anonymized customer onboarding hurdles and questions.',
      },
      {
        source: 'Review Mining Feed',
        dataType: 'Structured JSON',
        description: 'G2, Capterra, and Trustpilot competitor pain reviews.',
      },
    ],
    contextualInputs: [
      {
        fromAgent: 'Call Tracker',
        detail: 'Verbatim buyer objections captured on discovery calls.',
      },
      {
        fromAgent: 'Comment Miner',
        detail: 'Recurring pre-purchase questions from social threads.',
      },
    ],
    sampleInputJson: {
      subreddits: ['r/facilitymanagement', 'r/saas', 'r/operations'],
      lookbackDays: 7,
    },
    outputs: [
      {
        targetAgent: 'Post Writer',
        payloadType: 'PainCluster',
        description: 'Ranked customer pain points with verbatim quotes.',
      },
      {
        targetAgent: 'FAQ Responder',
        payloadType: 'KnowledgeGap',
        description: 'Unanswered buyer questions requiring docs.',
      },
    ],
    sampleOutputJson: {
      topPainCluster: 'Disconnected GMAO & ERP billing',
      painScore: 89.5,
      verbatimCount: 34,
    },
    algorithms: [
      {
        title: 'Intent & Frustration Clustering',
        summary: 'Quantifies urgency and commercial value of recurring audience pains.',
        formula: 'Pain Score = (Frequency * 0.40) + (SentimentIntensity * 0.35) + (BuyerIntent * 0.25)',
        signals: ['mention frequency', 'sentiment polarity', 'buying intent keywords'],
      },
    ],
    pipelineSteps: [
      'Collect community discussions and review threads',
      'Cluster semantically similar pain expressions',
      'Compute Pain Score and extract verbatim buyer phrasing',
      'Dispatch PainCluster insights to Research and Content agents',
    ],
  },
};

export function getAgentTechnicalSpec(agent: Agent, groupId: string): AgentTechnicalSpec {
  if (SPECIFIC_AGENT_SPECS[agent.id]) {
    return SPECIFIC_AGENT_SPECS[agent.id];
  }
  const domain = agent.platform || groupId;
  return {
    sources: [
      {
        source: `${domain} Live Connector`,
        dataType: 'JSON API',
        description: `Real-time operational feed ingested by ${agent.name}.`,
      },
      {
        source: 'Workspace Telemetry Store',
        dataType: 'Event Log',
        description: 'Historical run outcomes, latency records, and contextual memory.',
      },
    ],
    contextualInputs: [
      {
        fromAgent: 'Loop Feeder',
        detail: 'Latest prioritized campaign and operational performance signals.',
      },
    ],
    sampleInputJson: {
      agentId: agent.id,
      pillar: groupId,
      platform: agent.platform ?? 'Orbit',
      mode: 'autonomous',
    },
    outputs: [
      {
        targetAgent: 'Weekly Digest',
        payloadType: 'ExecutionArtifact',
        description: `Structured deliverables and telemetry produced by ${agent.name}.`,
      },
      {
        targetAgent: 'Approval Desk',
        payloadType: 'SignOffCheck',
        description: 'Compliance and quality check summary prior to downstream dispatch.',
      },
    ],
    sampleOutputJson: {
      agent: agent.name,
      status: 'success',
      confidence: 0.96,
      artifactsGenerated: 3,
    },
    algorithms: [
      {
        title: `${agent.name} Priority Scoring`,
        summary: `Evaluates signal quality, SLA alignment, and expected impact for ${domain}.`,
        formula: 'Priority = (SignalConfidence * 0.50) + (SlaImpact * 0.30) + (Urgency * 0.20)',
        signals: ['signal confidence', 'SLA weight', 'freshness'],
      },
    ],
    pipelineSteps: [
      `Ingest ${domain} context and validate schema`,
      `Execute ${agent.name} domain heuristics and Gemini reasoning`,
      'Validate Zero-Trust constraints and record audit telemetry',
      'Publish structured payload to downstream Orbit agents',
    ],
  };
}
