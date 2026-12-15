import { GoogleGenAI } from '@google/genai/web';
import { Ollama } from 'ollama/browser';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_DECISION_MODEL = 'gemini-decision-1';
export const DEFAULT_WORKERS_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const DEFAULT_HERMES_MODEL = 'hermes';
export const DEFAULT_OLLAMA_MODEL = 'glm-5.3-flash';
export const DEFAULT_OLLAMA_HOST = 'https://ollama.com';
export const VALID_THINKING_LEVELS = ['low', 'medium', 'high', 'xhigh'] as const;
export type GeminiThinkingLevel = (typeof VALID_THINKING_LEVELS)[number];

export interface WorkersAiBindingLike {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

export interface LeadforceApiEnv {
  AI?: WorkersAiBindingLike;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_THINKING_LEVEL?: string;
  OLLAMA_API_KEY?: string;
  OLLAMA_MODEL?: string;
  CLOUDFLARE_AI_MODEL?: string;
  HERMES_AI_BASE_URL?: string;
  HERMES_AI_API_KEY?: string;
  HERMES_AI_MODEL?: string;
  NEON_DATABASE_URL?: string;
  SENDLY_API_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_DATABASE_URL?: string;
  CLOUDFLARE_WORKER_URL?: string;
  INGEST_API_KEY?: string;
  CRAWL_API_URL?: string;
  REQUIRE_CLOUDFLARE_ACCESS?: string;
  CF_ACCESS_AUD?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
}

export interface IntegrationHealthItem {
  id: 'neon' | 'local-agent' | 'sendly' | 'supabase' | 'cloudflare';
  name: string;
  role: string;
  configured: boolean;
  state: 'Connected' | 'Standby' | 'Error';
  detail: string;
  envVar: string;
}

export type AgentMode = 'briefing' | 'analyze-signal' | 'analyze-contact' | 'draft-reply';
export type ScoreTargetKind = 'signal' | 'contact';

export interface ApiResult<T = unknown> {
  status: number;
  body: T;
}

export interface InteractionsClientLike {
  interactions: {
    create(params: Record<string, unknown>): Promise<{
      id?: string;
      status?: string;
      output_text?: string | null;
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; text?: string }>;
      }>;
      usage?: {
        total_input_tokens?: number;
        total_output_tokens?: number;
        total_tokens?: number;
      };
    }>;
  };
}

export interface DecisionsClientLike {
  decisions: {
    create(params: Record<string, unknown>): Promise<{
      answers?: Record<
        string,
        | { type: 'noul'; noul: number; confidence: number }
        | { type: 'choice'; choice: string; probabilities?: Record<string, number>; confidence: number }
        | {
            type: 'score';
            score: number;
            probabilities?: Record<string, number>;
            legend?: Record<string, string>;
            confidence: number;
          }
      >;
      usage?: {
        total_input_tokens?: number;
        total_output_tokens?: number;
        total_tokens?: number;
      };
    }>;
  };
}

export interface CalibratedScoreResult {
  kind: ScoreTargetKind;
  api: 'decisions-v1beta' | 'cloudflare-workers-ai' | 'hermes-openai-v1' | 'ollama-cloud';
  provider?: 'gemini' | 'ollama' | 'hermes' | 'workers-ai' | 'fallback';
  model: string;
  pursueProbability: number;
  pursueConfidence: number;
  priority: 'immediate' | 'nurture' | 'monitor' | 'disqualify';
  priorityConfidence: number;
  readinessScore: number;
  readinessMax: number;
  readinessLabel: string;
  generatedAt: string;
  fallback?: boolean;
}

interface NormalizedClientContext {
  name: string;
  company: string;
  pipelineValue: number;
  replyRate: number;
}

interface NormalizedTaskContext {
  title: string;
  priority: string;
  status: string;
}

interface NormalizedSignalContext {
  company: string;
  title: string;
  confidence: number;
}

interface NormalizedAgentContext {
  clients: NormalizedClientContext[];
  openTasks: NormalizedTaskContext[];
  newSignals: NormalizedSignalContext[];
  activeContacts: number;
  title: string;
  company: string;
  category: string;
  confidence: number;
  summary: string;
  district: string;
  name: string;
  stage: string;
  notes: string;
  prospect: string;
  client: string;
  subject: string;
  inboundMessage: string;
}

const DEPRECATED_MODEL_PATTERNS = [
  /^gemini-1\.5-/i,
  /^gemini-2\.0-/i,
  /^gemini-2\.5-/i,
  /^gemini-3-pro-preview$/i,
  /^gemini-3\.5-flash$/i,
  /^gemini-3\.7-flash$/i,
  /^gemini-4-argon$/i,
];

const AGENT_SYSTEM_INSTRUCTION =
  'You are a pragmatic B2B outbound agency operations assistant. Keep responses crisp, factual, and strictly grounded in the provided CRM records.';

const AGENT_RESPONSE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Main concise output or drafted reply text.',
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 3 short, concrete next actions.',
    },
  },
  required: ['summary', 'recommendations'],
};

const DECISION_SCORE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    pursueProbability: {
      type: 'number',
      description: 'Calibrated probability between 0.01 and 0.99 that outbound should pursue now.',
    },
    pursueConfidence: {
      type: 'number',
      description: 'Confidence between 0.01 and 0.99 in pursueProbability.',
    },
    priority: {
      type: 'string',
      enum: ['immediate', 'nurture', 'monitor', 'disqualify'],
      description: 'Outbound routing priority tier.',
    },
    priorityConfidence: {
      type: 'number',
      description: 'Confidence between 0.01 and 0.99 in priority.',
    },
    readinessScore: {
      type: 'number',
      description: 'Commercial outbound readiness score between 0 and 3.',
    },
  },
  required: ['pursueProbability', 'pursueConfidence', 'priority', 'priorityConfidence', 'readinessScore'],
};

const READINESS_RUBRIC = [
  'Low readiness: weak buying context, unverified role, or no timely trigger.',
  'Emerging readiness: relevant account fit, but needs discovery and stakeholder mapping.',
  'Actionable readiness: clear trigger or active reply requiring timely outbound execution.',
  'Immediate readiness: strong buying intent or executive engagement ready to book now.',
] as const;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asCleanString(value: unknown, fallback = '', maxLen = 500): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function asFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function resolveGeminiModel(rawModel?: string): string {
  const candidate = rawModel?.trim();
  if (!candidate) return DEFAULT_GEMINI_MODEL;
  if (DEPRECATED_MODEL_PATTERNS.some((pattern) => pattern.test(candidate))) {
    return DEFAULT_GEMINI_MODEL;
  }
  return candidate;
}

export function resolveWorkersAiModel(rawModel?: string): string {
  const candidate = rawModel?.trim();
  return candidate || DEFAULT_WORKERS_AI_MODEL;
}

export function resolveThinkingLevel(rawLevel?: string): GeminiThinkingLevel {
  const candidate = rawLevel?.trim().toLowerCase();
  if (candidate && (VALID_THINKING_LEVELS as readonly string[]).includes(candidate)) {
    return candidate as GeminiThinkingLevel;
  }
  return 'medium';
}

export function getGeminiClient(
  env: LeadforceApiEnv,
  options?: { apiVersion?: 'v1' | 'v1beta' },
): GoogleGenAI | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    ...(options?.apiVersion ? { apiVersion: options.apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
      fetch: (...args) => globalThis.fetch(...(args as Parameters<typeof globalThis.fetch>)),
    },
  });
}

export interface OllamaClientLike {
  chat(params: {
    model: string;
    messages: Array<{ role: string; content: string }>;
    format?: unknown;
    stream?: false;
  }): Promise<{ message?: { content?: string } }>;
}

export function getOllamaClient(env: LeadforceApiEnv): Ollama | null {
  const apiKey = env.OLLAMA_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new Ollama({
    host: DEFAULT_OLLAMA_HOST,
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });
}

function resolveHermesChatCompletionsUrl(rawBaseUrl?: string): string | null {
  const trimmed = rawBaseUrl?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (cleanPath.endsWith('/chat/completions')) {
      return parsed.toString();
    }
    if (cleanPath.endsWith('/v1')) {
      parsed.pathname = `${cleanPath}/chat/completions`;
      return parsed.toString();
    }
    parsed.pathname = `${cleanPath}/v1/chat/completions`;
    return parsed.toString();
  } catch {
    return null;
  }
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function extractStructuredObject(rawResult: unknown): Record<string, unknown> | null {
  if (isPlainObject(rawResult)) {
    if (isPlainObject(rawResult.response)) {
      return rawResult.response;
    }
    if (typeof rawResult.response === 'string' && rawResult.response.trim()) {
      const parsed = JSON.parse(stripJsonCodeFences(rawResult.response)) as unknown;
      return isPlainObject(parsed) ? parsed : null;
    }
    if (Array.isArray(rawResult.choices) && rawResult.choices.length > 0) {
      const first = rawResult.choices[0];
      if (isPlainObject(first) && isPlainObject(first.message)) {
        const content = first.message.content;
        if (isPlainObject(content)) return content;
        if (typeof content === 'string' && content.trim()) {
          const parsed = JSON.parse(stripJsonCodeFences(content)) as unknown;
          return isPlainObject(parsed) ? parsed : null;
        }
      }
    }
    if ('summary' in rawResult || 'pursueProbability' in rawResult) {
      return rawResult;
    }
  }
  if (typeof rawResult === 'string' && rawResult.trim()) {
    const parsed = JSON.parse(stripJsonCodeFences(rawResult)) as unknown;
    return isPlainObject(parsed) ? parsed : null;
  }
  return null;
}

function extractInteractionText(interaction: {
  output_text?: string | null;
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim().length > 0) {
    return interaction.output_text.trim();
  }
  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  const textParts: string[] = [];
  for (const step of steps) {
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (const part of step.content) {
      if (part?.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
        textParts.push(part.text);
      }
    }
  }
  return textParts.join('').trim();
}

async function probeHttpEndpoint(urlStr: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, detail: 'Unsupported URL protocol' };
    }
    const response = await globalThis.fetch(parsed.toString(), {
      method: 'HEAD',
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok || response.status < 500) {
      return { ok: true, detail: `Endpoint reachable (HTTP ${response.status})` };
    }
    return { ok: false, detail: `Endpoint returned HTTP ${response.status}` };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Request failed';
    return { ok: false, detail: `Endpoint unreachable (${message})` };
  }
}

function validatePostgresDsn(dsn: string): { ok: boolean; detail: string } {
  try {
    const parsed = new URL(dsn);
    if (parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:') {
      return { ok: true, detail: `Configured for host ${parsed.hostname}` };
    }
    return { ok: false, detail: 'Invalid PostgreSQL connection string' };
  } catch {
    return { ok: false, detail: 'Malformed PostgreSQL URL' };
  }
}

export async function collectIntegrationHealth(
  env: LeadforceApiEnv,
  options?: { runtime?: 'worker' | 'express' },
): Promise<IntegrationHealthItem[]> {
  const neonUrl = env.NEON_DATABASE_URL?.trim() || '';
  const sendlyUrl = env.SENDLY_API_URL?.trim() || '';
  const supabaseUrl = env.SUPABASE_URL?.trim() || '';
  const supabaseDsn = env.SUPABASE_DATABASE_URL?.trim() || '';
  const workerUrl = env.CLOUDFLARE_WORKER_URL?.trim() || '';
  const hermesUrl = env.HERMES_AI_BASE_URL?.trim() || '';
  const geminiReady = Boolean(getGeminiClient(env));
  const ollamaReady = Boolean(getOllamaClient(env));
  const workersAiReady = Boolean(env.AI && typeof env.AI.run === 'function');
  const activeGeminiModel = resolveGeminiModel(env.GEMINI_MODEL);
  const activeOllamaModel = env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;
  const activeWorkersAiModel = resolveWorkersAiModel(env.CLOUDFLARE_AI_MODEL);
  const isExpress = options?.runtime === 'express';

  const neonResult = neonUrl ? validatePostgresDsn(neonUrl) : null;
  const supabaseDsnResult = supabaseDsn ? validatePostgresDsn(supabaseDsn) : null;
  const [sendlyResult, supabaseResult, workerResult, hermesResult] = await Promise.all([
    sendlyUrl ? probeHttpEndpoint(sendlyUrl) : Promise.resolve(null),
    supabaseUrl ? probeHttpEndpoint(supabaseUrl) : Promise.resolve(null),
    workerUrl ? probeHttpEndpoint(workerUrl) : Promise.resolve(null),
    hermesUrl ? probeHttpEndpoint(hermesUrl) : Promise.resolve(null),
  ]);

  let localAgentConfigured = false;
  let localAgentState: IntegrationHealthItem['state'] = 'Standby';
  let localAgentRole = `Gemini Interactions (${activeGeminiModel})`;
  let localAgentDetail = isExpress
    ? 'Deterministic local fallback active; set GEMINI_API_KEY or HERMES_AI_BASE_URL in .env.local to enable live AI'
    : 'Deterministic local fallback active; set GEMINI_API_KEY or HERMES_AI_BASE_URL in Secrets to enable live AI';
  let localAgentEnvVar = 'GEMINI_API_KEY';

  if (geminiReady) {
    localAgentConfigured = true;
    localAgentState = 'Connected';
    localAgentRole = `Gemini Interactions (${activeGeminiModel})`;
    localAgentDetail = workersAiReady
      ? `Gemini Interactions (${activeGeminiModel}) & Decisions (${DEFAULT_DECISION_MODEL}) active; Workers AI backup ready`
      : `Gemini Interactions API (${activeGeminiModel}) & Decisions API (${DEFAULT_DECISION_MODEL}) active`;
  } else if (ollamaReady) {
    localAgentConfigured = true;
    localAgentState = 'Connected';
    localAgentRole = `Ollama Cloud (${activeOllamaModel})`;
    localAgentDetail = `Ollama Cloud API (${DEFAULT_OLLAMA_HOST}) active with model ${activeOllamaModel}`;
    localAgentEnvVar = 'OLLAMA_API_KEY';
  } else if (hermesUrl && hermesResult?.ok) {
    localAgentConfigured = true;
    localAgentState = 'Connected';
    localAgentRole = `Hermes AI Gateway (${env.HERMES_AI_MODEL?.trim() || DEFAULT_HERMES_MODEL})`;
    localAgentDetail = `Connected to Hermes AI gateway (${hermesResult.detail})`;
    localAgentEnvVar = 'HERMES_AI_BASE_URL';
  } else if (workersAiReady) {
    localAgentConfigured = true;
    localAgentState = 'Connected';
    localAgentRole = `Workers AI (${activeWorkersAiModel})`;
    localAgentDetail =
      'Cloudflare Workers AI edge binding active; set GEMINI_API_KEY or HERMES_AI_BASE_URL to switch provider';
    localAgentEnvVar = 'AI / GEMINI_API_KEY';
  } else if (hermesUrl && hermesResult && !hermesResult.ok) {
    localAgentConfigured = true;
    localAgentState = 'Error';
    localAgentRole = 'Hermes AI Gateway';
    localAgentDetail = hermesResult.detail;
    localAgentEnvVar = 'HERMES_AI_BASE_URL';
  }

  const supabaseConfigured = Boolean(supabaseUrl || supabaseDsn);
  const supabaseState: IntegrationHealthItem['state'] = supabaseResult
    ? supabaseResult.ok
      ? 'Connected'
      : 'Error'
    : supabaseDsnResult
    ? supabaseDsnResult.ok
      ? 'Connected'
      : 'Error'
    : 'Standby';
  const supabaseDetail = supabaseResult
    ? supabaseDsnResult?.ok
      ? `${supabaseResult.detail}; Postgres mirror ready`
      : supabaseResult.detail
    : supabaseDsnResult
    ? supabaseDsnResult.detail
    : 'Set SUPABASE_URL to enable external warehouse sync';

  const cfConfigured = Boolean(workerUrl || workersAiReady);
  const cfState: IntegrationHealthItem['state'] = workerResult
    ? workerResult.ok
      ? 'Connected'
      : 'Error'
    : workersAiReady
    ? 'Connected'
    : 'Standby';
  const cfDetail = workerResult
    ? workerResult.detail
    : workersAiReady
    ? `Workers Edge Runtime & AI binding (${activeWorkersAiModel}) active`
    : isExpress
    ? 'Express worker adapter ready; set CLOUDFLARE_WORKER_URL for edge dispatch'
    : 'Workers edge runtime active; set CLOUDFLARE_WORKER_URL for external dispatch';

  return [
    {
      id: 'neon',
      name: 'Neon',
      role: 'PostgreSQL Adapter',
      configured: Boolean(neonUrl),
      state: neonResult ? (neonResult.ok ? 'Connected' : 'Error') : 'Standby',
      detail: neonResult
        ? neonResult.detail
        : 'Primary cloud store active; set NEON_DATABASE_URL to mirror SQL',
      envVar: 'NEON_DATABASE_URL',
    },
    {
      id: 'local-agent',
      name: 'Local Agent',
      role: localAgentRole,
      configured: localAgentConfigured,
      state: localAgentState,
      detail: localAgentDetail,
      envVar: localAgentEnvVar,
    },
    {
      id: 'sendly',
      name: 'Sendly',
      role: 'Outbound Delivery',
      configured: Boolean(sendlyUrl),
      state: sendlyResult ? (sendlyResult.ok ? 'Connected' : 'Error') : 'Standby',
      detail: sendlyResult
        ? sendlyResult.detail
        : 'Sequence drafts queued locally; set SENDLY_API_URL to dispatch',
      envVar: 'SENDLY_API_URL',
    },
    {
      id: 'supabase',
      name: 'Supabase',
      role: 'Archive Mirror',
      configured: supabaseConfigured,
      state: supabaseState,
      detail: supabaseDetail,
      envVar: 'SUPABASE_URL',
    },
    {
      id: 'cloudflare',
      name: 'Cloudflare',
      role: workersAiReady ? 'Workers Edge + AI' : 'Workers Edge Runtime',
      configured: cfConfigured,
      state: cfState,
      detail: cfDetail,
      envVar: 'CLOUDFLARE_WORKER_URL',
    },
  ];
}

export function normalizeAgentContext(
  rawContext: Record<string, unknown>,
): NormalizedAgentContext {
  const rawClients = Array.isArray(rawContext.clients) ? rawContext.clients : [];
  const clients: NormalizedClientContext[] = rawClients
    .filter(isPlainObject)
    .slice(0, 50)
    .map((item) => ({
      name: asCleanString(item.name, 'Client Account', 120),
      company: asCleanString(item.company, 'Client Organization', 140),
      pipelineValue: Math.max(0, asFiniteNumber(item.pipelineValue, 0)),
      replyRate: Math.max(0, asFiniteNumber(item.replyRate, 0)),
    }));

  const rawTasks = Array.isArray(rawContext.openTasks) ? rawContext.openTasks : [];
  const openTasks: NormalizedTaskContext[] = rawTasks
    .filter(isPlainObject)
    .slice(0, 50)
    .map((item) => ({
      title: asCleanString(item.title, 'Open queue action', 180),
      priority: asCleanString(item.priority, 'Medium', 40),
      status: asCleanString(item.status, 'Pending', 40),
    }));

  const rawSignals = Array.isArray(rawContext.newSignals) ? rawContext.newSignals : [];
  const newSignals: NormalizedSignalContext[] = rawSignals
    .filter(isPlainObject)
    .slice(0, 50)
    .map((item) => ({
      company: asCleanString(item.company, 'Target Account', 140),
      title: asCleanString(item.title, 'Buying Signal', 180),
      confidence: Math.min(100, Math.max(0, Math.round(asFiniteNumber(item.confidence, 0)))),
    }));

  return {
    clients,
    openTasks,
    newSignals,
    activeContacts: Math.max(0, Math.round(asFiniteNumber(rawContext.activeContacts, 0))),
    title: asCleanString(rawContext.title, '', 180),
    company: asCleanString(rawContext.company, '', 140),
    category: asCleanString(rawContext.category, '', 80),
    confidence: Math.min(100, Math.max(0, Math.round(asFiniteNumber(rawContext.confidence, 0)))),
    summary: asCleanString(rawContext.summary, '', 500),
    district: asCleanString(rawContext.district, '', 120),
    name: asCleanString(rawContext.name, '', 120),
    stage: asCleanString(rawContext.stage, '', 80),
    notes: asCleanString(rawContext.notes, '', 600),
    prospect: asCleanString(rawContext.prospect, '', 120),
    client: asCleanString(rawContext.client, '', 120),
    subject: asCleanString(rawContext.subject, '', 180),
    inboundMessage: asCleanString(rawContext.inboundMessage, '', 600),
  };
}

export function buildFallbackAgentResponse(
  mode: AgentMode,
  ctx: NormalizedAgentContext,
): { summary: string; recommendations: string[] } {
  if (mode === 'briefing') {
    const totalPipeline = ctx.clients.reduce((sum, c) => sum + c.pipelineValue, 0);
    const topClient = [...ctx.clients].sort((a, b) => b.pipelineValue - a.pipelineValue)[0] || null;
    const priorityRank = (priority: string) => {
      const normalized = priority.toLowerCase();
      if (normalized === 'high') return 0;
      if (normalized === 'medium') return 1;
      return 2;
    };
    const topTask =
      [...ctx.openTasks].sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority))[0] ||
      null;
    const topSignal = [...ctx.newSignals].sort((a, b) => b.confidence - a.confidence)[0] || null;

    const hasRecords =
      ctx.clients.length > 0 || ctx.openTasks.length > 0 || ctx.newSignals.length > 0;

    const summary = hasRecords
      ? `Active briefing across ${ctx.clients.length} client account(s) ($${Math.round(totalPipeline).toLocaleString('en-US')} tracked pipeline), ${ctx.openTasks.length} open queue task(s), and ${ctx.newSignals.length} active buying signal(s)${
          topClient ? `, led by ${topClient.name} (${topClient.company})` : ''
        }.`
      : 'Local Agent briefing ready: no active client accounts, open queue tasks, or buying signals were supplied in the current snapshot.';

    const recommendations: string[] = [];
    if (topClient) {
      recommendations.push(
        `Review pipeline pacing and ${topClient.replyRate.toFixed(1)}% reply rate for ${topClient.name} at ${topClient.company}.`,
      );
    }
    if (topTask) {
      recommendations.push(
        `Complete ${topTask.priority.toLowerCase()} priority queue action: ${topTask.title} (${topTask.status}).`,
      );
    }
    if (topSignal) {
      recommendations.push(
        `Prioritize ${topSignal.confidence}% confidence signal at ${topSignal.company}: ${topSignal.title}.`,
      );
    }
    if (ctx.activeContacts > 0 && recommendations.length < 3) {
      recommendations.push(
        `Audit ${ctx.activeContacts} active pipeline contact(s) for next-touch sequence readiness.`,
      );
    }
    if (recommendations.length === 0) {
      recommendations.push(
        'Add a client account, buying signal, or queue task to generate account-specific pipeline actions.',
        "Review Today's Work Queue and incoming buying signals before outbound dispatch.",
      );
    }

    return { summary, recommendations: recommendations.slice(0, 4) };
  }

  if (mode === 'analyze-signal') {
    const company = ctx.company || 'Target Account';
    const title = ctx.title || 'Active buying signal';
    const category = ctx.category || 'Buying Signal';
    const categoryLabel = category.toLowerCase().endsWith('signal') ? category : `${category} signal`;
    const district = ctx.district || 'Primary Territory';
    const confidenceClause = ctx.confidence > 0 ? ` at ${ctx.confidence}% confidence` : '';
    const detailClause = ctx.summary
      ? `: ${ctx.summary}`
      : '. Outbound timing is favorable while this trigger is active.';

    return {
      summary: `${company} triggered a ${categoryLabel} ("${title}")${confidenceClause} in ${district}${detailClause}`,
      recommendations: [
        `Open outreach to ${company}'s revenue or operations leader referencing "${title}" in the opening line.`,
        `Position a 15-minute discovery call focused on ${district} execution tied to this ${category.toLowerCase()} trigger.`,
        `Convert the ${company} signal into a qualified contact and enroll them in a targeted 3-step sequence.`,
      ],
    };
  }

  if (mode === 'analyze-contact') {
    const name = ctx.name || 'Target Contact';
    const title = ctx.title || 'Executive';
    const company = ctx.company || 'Target Account';
    const stage = ctx.stage || 'Qualified';
    const district = ctx.district || 'Primary Territory';
    const notesClause = ctx.notes
      ? ` Recorded context: ${ctx.notes.slice(0, 160)}`
      : ' No prior call notes recorded; align outreach to role priorities and active buying triggers.';

    return {
      summary: `${name} (${title} at ${company}) is currently in the ${stage} stage within ${district}.${notesClause}`,
      recommendations: [
        `Send a tailored ${
          stage === 'Booked' || stage === 'Replied'
            ? 'confirmation and agenda note'
            : 'next-touch outbound message'
        } to ${name} tailored to ${title} priorities at ${company}.`,
        `Qualify timeline, buying committee stakeholders, and current pipeline bottlenecks in ${district}.`,
        `Verify contact deliverability and log call prep notes before advancing beyond ${stage}.`,
      ],
    };
  }

  const prospect = ctx.prospect || 'there';
  const firstName = ctx.prospect ? ctx.prospect.split(/\s+/)[0] : '';
  const company = ctx.company || 'your team';
  const client = ctx.client || 'LeadForce Operations';
  const subject = ctx.subject || 'your outbound inquiry';

  const greeting = firstName ? `Hi ${firstName},` : 'Hello,';
  const bodyLine = ctx.inboundMessage
    ? `Thanks for following up on ${subject}. Looking at your note from ${company}, I can share a concise overview of how we structure outbound pipeline coverage and next-quarter execution.`
    : `Thanks for reaching out regarding ${subject} at ${company}. I would be glad to share how we structure targeted outbound campaigns and pipeline benchmarks for teams at your stage.`;
  const closing = `Would Tuesday or Thursday morning work for a brief 15-minute call?\n\nBest regards,\n${client}`;

  return {
    summary: `${greeting}\n\n${bodyLine}\n\n${closing}`,
    recommendations: [
      `Review the draft for ${prospect === 'there' ? company : `${prospect} (${company})`} and send from Campaign Inbox.`,
      `Update inquiry status to Replied or Booked once a call slot is confirmed.`,
    ],
  };
}

function clampProbability(value: number): number {
  return Math.round(Math.min(0.99, Math.max(0.01, value)) * 100) / 100;
}

function parseAgentPayload(parsed: Record<string, unknown>): {
  summary: string;
  recommendations: string[];
} {
  const summary = asCleanString(parsed.summary, '', 4000);
  if (!summary) {
    throw new Error('Empty summary returned from AI model');
  }

  const recommendations = Array.isArray(parsed.recommendations)
    ? parsed.recommendations
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
        .slice(0, 4)
    : [];

  return { summary, recommendations };
}

function parseScorePayload(
  kind: ScoreTargetKind,
  parsed: Record<string, unknown>,
  api: CalibratedScoreResult['api'],
  provider: CalibratedScoreResult['provider'],
  model: string,
): CalibratedScoreResult {
  const pursueProbability = clampProbability(asFiniteNumber(parsed.pursueProbability, Number.NaN));
  if (Number.isNaN(pursueProbability)) {
    throw new Error('Missing pursueProbability in AI score payload');
  }
  const pursueConfidence = clampProbability(asFiniteNumber(parsed.pursueConfidence, 0.78));
  const priorityConfidence = clampProbability(asFiniteNumber(parsed.priorityConfidence, 0.75));
  const allowedPriorities = ['immediate', 'nurture', 'monitor', 'disqualify'] as const;
  const rawPriority = typeof parsed.priority === 'string' ? parsed.priority.trim().toLowerCase() : '';
  const priority: CalibratedScoreResult['priority'] = (allowedPriorities as readonly string[]).includes(
    rawPriority,
  )
    ? (rawPriority as CalibratedScoreResult['priority'])
    : pursueProbability >= 0.8
    ? 'immediate'
    : pursueProbability >= 0.6
    ? 'nurture'
    : pursueProbability >= 0.35
    ? 'monitor'
    : 'disqualify';

  const rawReadiness = asFiniteNumber(parsed.readinessScore, pursueProbability * 3);
  const readinessScore = Math.round(Math.min(3, Math.max(0, rawReadiness)) * 100) / 100;
  const rubricIdx = Math.min(3, Math.max(0, Math.round(readinessScore)));

  return {
    kind,
    api,
    provider,
    model,
    pursueProbability,
    pursueConfidence,
    priority,
    priorityConfidence,
    readinessScore,
    readinessMax: 3,
    readinessLabel: READINESS_RUBRIC[rubricIdx],
    generatedAt: new Date().toISOString(),
  };
}

export function buildFallbackDecisionScore(
  kind: ScoreTargetKind,
  ctx: NormalizedAgentContext,
): CalibratedScoreResult {
  let pursueProbability = 0.55;

  if (kind === 'signal') {
    const base = ctx.confidence > 0 ? ctx.confidence / 100 : 0.62;
    const categoryBonus = /funding|hiring|expansion|executive/i.test(ctx.category) ? 0.08 : 0;
    const summaryBonus = ctx.summary.length > 30 ? 0.05 : 0;
    pursueProbability = clampProbability(base * 0.85 + categoryBonus + summaryBonus);
  } else {
    const stageScore: Record<string, number> = {
      booked: 0.96,
      replied: 0.88,
      sequenced: 0.72,
      qualified: 0.76,
      'signal detected': 0.58,
    };
    const base = stageScore[ctx.stage.toLowerCase()] ?? 0.6;
    const roleBonus = /\b(vp|chief|c[a-z]o|head|director|founder)\b/i.test(ctx.title) ? 0.08 : 0;
    const notesBonus = ctx.notes.length > 20 ? 0.05 : 0;
    pursueProbability = clampProbability(base + roleBonus + notesBonus);
  }

  const priority: CalibratedScoreResult['priority'] =
    pursueProbability >= 0.8
      ? 'immediate'
      : pursueProbability >= 0.6
      ? 'nurture'
      : pursueProbability >= 0.35
      ? 'monitor'
      : 'disqualify';

  const readinessScore = Math.round(Math.min(3, Math.max(0, pursueProbability * 3)) * 100) / 100;
  const rubricIdx = Math.min(3, Math.max(0, Math.round(readinessScore)));

  return {
    kind,
    api: 'decisions-v1beta',
    provider: 'fallback',
    model: DEFAULT_DECISION_MODEL,
    pursueProbability,
    pursueConfidence: 0.72,
    priority,
    priorityConfidence: 0.7,
    readinessScore,
    readinessMax: 3,
    readinessLabel: READINESS_RUBRIC[rubricIdx],
    generatedAt: new Date().toISOString(),
    fallback: true,
  };
}

async function runHermesChatJson(
  url: string,
  model: string,
  apiKey: string | undefined,
  systemPrompt: string,
  userPrompt: string,
): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey?.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  const response = await globalThis.fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) {
    throw new Error(`Hermes gateway returned HTTP ${response.status}`);
  }
  const raw = (await response.json()) as unknown;
  const extracted = extractStructuredObject(raw);
  if (!extracted) {
    throw new Error('Invalid JSON structure from Hermes AI gateway');
  }
  return extracted;
}

export async function handleIntegrationsHealth(
  env: LeadforceApiEnv,
  options?: { runtime?: 'worker' | 'express' },
): Promise<ApiResult> {
  try {
    const items = await collectIntegrationHealth(env, options);
    return {
      status: 200,
      body: {
        checkedAt: new Date().toISOString(),
        items,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Health check failed';
    return { status: 500, body: { error: message } };
  }
}

export async function handleAgentRun(
  rawBody: unknown,
  env: LeadforceApiEnv,
  onFallback?: (reason: string) => void,
  clientOverride?: InteractionsClientLike | null,
  ollamaOverride?: OllamaClientLike | null,
): Promise<ApiResult> {
  const body = isPlainObject(rawBody) ? rawBody : {};
  const mode = typeof body.mode === 'string' ? body.mode.trim() : '';

  if (
    mode !== 'briefing' &&
    mode !== 'analyze-signal' &&
    mode !== 'analyze-contact' &&
    mode !== 'draft-reply'
  ) {
    return { status: 400, body: { error: 'Unsupported Local Agent mode.' } };
  }

  const rawContext = isPlainObject(body.context) ? body.context : {};
  const normalizedContext = normalizeAgentContext(rawContext);
  const previousInteractionId = asCleanString(body.previousInteractionId, '', 200);
  const followUp = asCleanString(body.followUp, '', 1000);
  // Interactions are retained by Google when stored, so storage is opt-in; follow-ups need it.
  const storeInteraction = previousInteractionId ? true : body.store === true;
  const requestedProvider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
  const geminiModel = resolveGeminiModel(env.GEMINI_MODEL);
  const ollamaModel = env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;
  const workersAiModel = resolveWorkersAiModel(env.CLOUDFLARE_AI_MODEL);
  const hermesModel = env.HERMES_AI_MODEL?.trim() || DEFAULT_HERMES_MODEL;
  const thinkingLevel = resolveThinkingLevel(env.GEMINI_THINKING_LEVEL);

  let serializedContext = '{}';
  try {
    serializedContext = JSON.stringify(rawContext).slice(0, 6000);
  } catch {
    serializedContext = JSON.stringify(normalizedContext).slice(0, 6000);
  }

  let prompt = '';
  if (followUp && previousInteractionId) {
    prompt = `Follow-up request for ${mode}: ${followUp}\nUpdated workspace context: ${serializedContext}`;
  } else if (mode === 'briefing') {
    prompt = `You are the LeadForce CRM Local Agent for a B2B outbound sales agency.
Review this live workspace snapshot and produce:
1. A concise 1-2 sentence executive summary of today's priorities.
2. Up to 3 concrete recommended next actions referencing the exact client names, companies, or queue tasks present.
Workspace snapshot: ${serializedContext}`;
  } else if (mode === 'analyze-signal') {
    prompt = `You are the LeadForce CRM Local Agent. Analyze this B2B buying signal and produce:
1. Why this signal matters right now (1-2 sentences).
2. A concrete outbound opener angle and recommended next step.
Signal data: ${serializedContext}`;
  } else if (mode === 'analyze-contact') {
    prompt = `You are the LeadForce CRM Local Agent. Review this B2B contact record and produce:
1. A concise account prep summary (1-2 sentences).
2. A recommended next outbound touch or qualification question.
Contact data: ${serializedContext}`;
  } else {
    prompt = `You are the LeadForce CRM Local Agent. Draft a concise, natural, executive-ready email reply (under 90 words) for this prospect inquiry. Do not include placeholder brackets unless clearly needed.
Inquiry data: ${serializedContext}`;
  }

  // 1. Gemini Interactions API (primary when GEMINI_API_KEY is configured and ollama not explicitly requested)
  const ai: InteractionsClientLike | null =
    requestedProvider === 'ollama'
      ? null
      : clientOverride !== undefined
      ? clientOverride
      : (getGeminiClient(env) as unknown as InteractionsClientLike | null);

  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: geminiModel,
        input: prompt,
        system_instruction: AGENT_SYSTEM_INSTRUCTION,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: AGENT_RESPONSE_JSON_SCHEMA,
        },
        generation_config: {
          thinking_level: thinkingLevel,
        },
        store: storeInteraction,
        ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
      });

      const raw = extractInteractionText(interaction) || '{}';
      const parsed = JSON.parse(stripJsonCodeFences(raw)) as unknown;
      if (!isPlainObject(parsed)) {
        throw new Error('Invalid JSON structure from Gemini Interactions API');
      }

      const { summary, recommendations } = parseAgentPayload(parsed);
      return {
        status: 200,
        body: {
          mode,
          provider: 'gemini',
          api: 'interactions-v1',
          model: geminiModel,
          ...(interaction.id ? { interactionId: interaction.id } : {}),
          summary,
          recommendations,
          ...(interaction.usage ? { usage: interaction.usage } : {}),
          generatedAt: new Date().toISOString(),
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini Interactions request failed';
      onFallback?.(message);
    }
  }

  // 2. Ollama Cloud API (https://ollama.com, model glm-5.3-flash)
  const ollamaClient: OllamaClientLike | null =
    ollamaOverride !== undefined
      ? ollamaOverride
      : (getOllamaClient(env) as unknown as OllamaClientLike | null);
  if (ollamaClient) {
    try {
      const response = await ollamaClient.chat({
        model: ollamaModel,
        messages: [
          {
            role: 'system',
            content: `${AGENT_SYSTEM_INSTRUCTION} Respond ONLY with a valid JSON object containing "summary" (string) and "recommendations" (array of 1-3 short strings).`,
          },
          { role: 'user', content: prompt },
        ],
        format: AGENT_RESPONSE_JSON_SCHEMA,
        stream: false,
      });
      const content = response.message?.content ?? '{}';
      const parsed = JSON.parse(stripJsonCodeFences(content)) as unknown;
      if (!isPlainObject(parsed)) {
        throw new Error('Invalid JSON structure from Ollama Cloud');
      }
      const { summary, recommendations } = parseAgentPayload(parsed);
      return {
        status: 200,
        body: {
          mode,
          provider: 'ollama',
          api: 'ollama-cloud',
          model: ollamaModel,
          summary,
          recommendations,
          generatedAt: new Date().toISOString(),
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ollama Cloud request failed';
      onFallback?.(message);
    }
  }

  // 2. Hermes OpenAI-compatible AI Gateway (when HERMES_AI_BASE_URL is configured)
  const hermesUrl = resolveHermesChatCompletionsUrl(env.HERMES_AI_BASE_URL);
  if (hermesUrl) {
    try {
      const parsed = await runHermesChatJson(
        hermesUrl,
        hermesModel,
        env.HERMES_AI_API_KEY,
        `${AGENT_SYSTEM_INSTRUCTION} Respond ONLY with a valid JSON object containing "summary" (string) and "recommendations" (array of 1-3 short strings).`,
        prompt,
      );
      const { summary, recommendations } = parseAgentPayload(parsed);
      return {
        status: 200,
        body: {
          mode,
          provider: 'hermes',
          api: 'hermes-openai-v1',
          model: hermesModel,
          summary,
          recommendations,
          generatedAt: new Date().toISOString(),
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Hermes gateway request failed';
      onFallback?.(message);
    }
  }

  // 3. Cloudflare Workers AI binding (`env.AI`) with JSON Mode
  if (env.AI && typeof env.AI.run === 'function') {
    try {
      const rawResult = await env.AI.run(workersAiModel, {
        messages: [
          {
            role: 'system',
            content: `${AGENT_SYSTEM_INSTRUCTION} Return valid JSON matching the requested schema.`,
          },
          { role: 'user', content: prompt },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: AGENT_RESPONSE_JSON_SCHEMA,
        },
        max_tokens: 768,
      });

      const parsed = extractStructuredObject(rawResult);
      if (!parsed) {
        throw new Error('Invalid JSON structure from Cloudflare Workers AI');
      }

      const { summary, recommendations } = parseAgentPayload(parsed);
      return {
        status: 200,
        body: {
          mode,
          provider: 'workers-ai',
          api: 'cloudflare-workers-ai',
          model: workersAiModel,
          summary,
          recommendations,
          generatedAt: new Date().toISOString(),
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Cloudflare Workers AI request failed';
      onFallback?.(message);
    }
  }

  // 4. Deterministic fallback
  const fallbackResult = buildFallbackAgentResponse(mode, normalizedContext);
  return {
    status: 200,
    body: {
      mode,
      provider: 'fallback',
      api: 'interactions-v1',
      model: geminiModel,
      summary: fallbackResult.summary,
      recommendations: fallbackResult.recommendations,
      generatedAt: new Date().toISOString(),
      fallback: true,
    },
  };
}

export async function handleAgentScore(
  rawBody: unknown,
  env: LeadforceApiEnv,
  onFallback?: (reason: string) => void,
  betaClientOverride?: DecisionsClientLike | null,
  ollamaOverride?: OllamaClientLike | null,
): Promise<ApiResult> {
  const body = isPlainObject(rawBody) ? rawBody : {};
  const kind = typeof body.kind === 'string' ? body.kind.trim() : '';

  if (kind !== 'signal' && kind !== 'contact') {
    return { status: 400, body: { error: 'Unsupported score kind. Expected "signal" or "contact".' } };
  }

  const rawContext = isPlainObject(body.context) ? body.context : {};
  const normalizedContext = normalizeAgentContext(rawContext);
  const requestedProvider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';

  let serializedContext = '{}';
  try {
    serializedContext = JSON.stringify(rawContext).slice(0, 6000);
  } catch {
    serializedContext = JSON.stringify(normalizedContext).slice(0, 6000);
  }

  const input = `LeadForce CRM ${kind} record:\n${serializedContext}`;

  // 1. Gemini Decisions API (`gemini-decision-1`, v1beta)
  const betaAi: DecisionsClientLike | null =
    requestedProvider === 'ollama'
      ? null
      : betaClientOverride !== undefined
      ? betaClientOverride
      : (getGeminiClient(env, { apiVersion: 'v1beta' }) as unknown as DecisionsClientLike | null);

  if (betaAi) {
    try {
      const result = await betaAi.decisions.create({
        model: DEFAULT_DECISION_MODEL,
        input,
        questions: {
          should_pursue: {
            type: 'noul',
            instructions:
              kind === 'signal'
                ? 'Should the outbound agency actively pursue this buying signal right now?'
                : 'Is this contact worth active outbound pursuit or follow-up right now?',
            criteria: {
              true_description: 'Timely B2B buying context, relevant role, or clear expansion/engagement trigger.',
              false_description: 'Stale, irrelevant, low-fit, or already disqualified record.',
            },
          },
          routing_priority: {
            type: 'choice',
            instructions: 'Which outbound routing tier best fits this CRM record?',
            criteria: {
              disqualify: 'Poor ICP fit or explicit opt-out; do not spend SDR time.',
              immediate: 'High-intent or executive signal ready for same-day outreach.',
              monitor: 'Interesting early context, but wait for a stronger trigger.',
              nurture: 'Good fit; enroll in multi-touch outbound sequence.',
            },
          },
          readiness: {
            type: 'score',
            instructions: 'Rate commercial outbound readiness from lowest (0) to highest (3).',
            criteria: [...READINESS_RUBRIC],
          },
        },
      });

      const pursue = result.answers?.should_pursue;
      const priorityAns = result.answers?.routing_priority;
      const readinessAns = result.answers?.readiness;

      if (
        !pursue ||
        pursue.type !== 'noul' ||
        !priorityAns ||
        priorityAns.type !== 'choice' ||
        !readinessAns ||
        readinessAns.type !== 'score'
      ) {
        throw new Error('Incomplete answer set from Gemini Decisions API');
      }

      const payload = parseScorePayload(
        kind,
        {
          pursueProbability: pursue.noul,
          pursueConfidence: pursue.confidence,
          priority: priorityAns.choice,
          priorityConfidence: priorityAns.confidence,
          readinessScore: readinessAns.score,
        },
        'decisions-v1beta',
        'gemini',
        DEFAULT_DECISION_MODEL,
      );

      return { status: 200, body: payload };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini Decisions request failed';
      onFallback?.(message);
    }
  }

  const scorePrompt = `Evaluate this B2B outbound CRM ${kind} record and return calibrated JSON scoring:
- pursueProbability: 0.01 to 0.99 probability outbound should pursue now
- pursueConfidence: 0.01 to 0.99 confidence
- priority: one of "immediate", "nurture", "monitor", "disqualify"
- priorityConfidence: 0.01 to 0.99 confidence
- readinessScore: 0.0 to 3.0 (0=low, 1=emerging, 2=actionable, 3=immediate)
${input}`;

  // 2. Ollama Cloud API (https://ollama.com, model glm-5.3-flash)
  const ollamaClient: OllamaClientLike | null =
    ollamaOverride !== undefined
      ? ollamaOverride
      : (getOllamaClient(env) as unknown as OllamaClientLike | null);
  if (ollamaClient) {
    const ollamaModel = env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL;
    try {
      const response = await ollamaClient.chat({
        model: ollamaModel,
        messages: [
          {
            role: 'system',
            content: 'You are a calibrated B2B outbound triage scorer. Respond ONLY with valid JSON.',
          },
          { role: 'user', content: scorePrompt },
        ],
        format: DECISION_SCORE_JSON_SCHEMA,
        stream: false,
      });
      const content = response.message?.content ?? '{}';
      const parsed = JSON.parse(stripJsonCodeFences(content)) as unknown;
      if (!isPlainObject(parsed)) {
        throw new Error('Invalid JSON structure from Ollama Cloud scoring');
      }
      return {
        status: 200,
        body: parseScorePayload(kind, parsed, 'ollama-cloud', 'ollama', ollamaModel),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ollama Cloud scoring failed';
      onFallback?.(message);
    }
  }

  // 2. Hermes OpenAI-compatible Gateway
  const hermesUrl = resolveHermesChatCompletionsUrl(env.HERMES_AI_BASE_URL);
  if (hermesUrl) {
    const hermesModel = env.HERMES_AI_MODEL?.trim() || DEFAULT_HERMES_MODEL;
    try {
      const parsed = await runHermesChatJson(
        hermesUrl,
        hermesModel,
        env.HERMES_AI_API_KEY,
        'You are a calibrated B2B outbound triage scorer. Respond ONLY with valid JSON.',
        scorePrompt,
      );
      return {
        status: 200,
        body: parseScorePayload(kind, parsed, 'hermes-openai-v1', 'hermes', hermesModel),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Hermes scoring request failed';
      onFallback?.(message);
    }
  }

  // 3. Cloudflare Workers AI binding (`env.AI`)
  if (env.AI && typeof env.AI.run === 'function') {
    const workersAiModel = resolveWorkersAiModel(env.CLOUDFLARE_AI_MODEL);
    try {
      const rawResult = await env.AI.run(workersAiModel, {
        messages: [
          {
            role: 'system',
            content: 'You are a calibrated B2B outbound triage scorer. Return valid JSON matching the schema.',
          },
          { role: 'user', content: scorePrompt },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: DECISION_SCORE_JSON_SCHEMA,
        },
        max_tokens: 256,
      });

      const parsed = extractStructuredObject(rawResult);
      if (!parsed) {
        throw new Error('Invalid JSON structure from Cloudflare Workers AI scoring');
      }

      return {
        status: 200,
        body: parseScorePayload(kind, parsed, 'cloudflare-workers-ai', 'workers-ai', workersAiModel),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Cloudflare Workers AI scoring failed';
      onFallback?.(message);
    }
  }

  // 4. Deterministic fallback
  return {
    status: 200,
    body: buildFallbackDecisionScore(kind, normalizedContext),
  };
}

export async function handleWorkersSync(
  rawBody: unknown,
  env: LeadforceApiEnv,
): Promise<ApiResult> {
  const body = isPlainObject(rawBody) ? rawBody : undefined;
  if (!body || typeof body.action !== 'string' || typeof body.entity !== 'string') {
    return {
      status: 400,
      body: { error: 'Invalid sync payload: action and entity strings are required.' },
    };
  }

  const workerUrl = env.CLOUDFLARE_WORKER_URL?.trim() || '';
  if (!workerUrl) {
    return {
      status: 200,
      body: {
        forwarded: false,
        mode: 'firestore-primary',
        message:
          'Saved in primary workspace. Configure CLOUDFLARE_WORKER_URL to mirror events to Cloudflare Workers.',
      },
    };
  }

  try {
    const parsed = new URL(workerUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        status: 400,
        body: { error: 'Configured CLOUDFLARE_WORKER_URL has an invalid protocol.' },
      };
    }

    const upstream = await globalThis.fetch(parsed.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'leadforce-crm',
        action: body.action.slice(0, 64),
        entity: body.entity.slice(0, 64),
        summary: typeof body.summary === 'string' ? body.summary.slice(0, 240) : '',
        timestamp: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    });

    return {
      status: 200,
      body: {
        forwarded: upstream.ok,
        mode: 'cloudflare-worker',
        statusCode: upstream.status,
        message: upstream.ok
          ? 'Event dispatched to Cloudflare Worker endpoint.'
          : `Worker responded with HTTP ${upstream.status}.`,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Worker dispatch failed';
    return { status: 502, body: { error: message } };
  }
}
