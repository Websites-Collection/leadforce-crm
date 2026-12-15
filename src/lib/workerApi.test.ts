import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DECISION_MODEL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OLLAMA_MODEL,
  buildFallbackAgentResponse,
  buildFallbackDecisionScore,
  getOllamaClient,
  handleAgentRun,
  handleAgentScore,
  handleIntegrationsHealth,
  handleWorkersSync,
  isPlainObject,
  normalizeAgentContext,
  resolveGeminiModel,
  resolveThinkingLevel,
  type CalibratedScoreResult,
  type DecisionsClientLike,
  type InteractionsClientLike,
  type OllamaClientLike,
} from '../shared/leadforceApi';

test('isPlainObject rejects null, arrays, and primitives', () => {
  assert.equal(isPlainObject(null), false);
  assert.equal(isPlainObject(undefined), false);
  assert.equal(isPlainObject([]), false);
  assert.equal(isPlainObject('str'), false);
  assert.equal(isPlainObject(123), false);
  assert.equal(isPlainObject({}), true);
});

test('resolveGeminiModel upgrades deprecated models and preserves current models', () => {
  assert.equal(resolveGeminiModel(undefined), DEFAULT_GEMINI_MODEL);
  assert.equal(resolveGeminiModel(''), DEFAULT_GEMINI_MODEL);
  assert.equal(resolveGeminiModel('gemini-2.5-flash'), DEFAULT_GEMINI_MODEL);
  assert.equal(resolveGeminiModel('gemini-2.0-flash'), DEFAULT_GEMINI_MODEL);
  assert.equal(resolveGeminiModel('gemini-1.5-pro'), DEFAULT_GEMINI_MODEL);
  assert.equal(resolveGeminiModel('gemini-4-argon'), DEFAULT_GEMINI_MODEL);
  assert.equal(resolveGeminiModel('gemini-4-neon'), 'gemini-4-neon');
  assert.equal(resolveGeminiModel('gemini-4-carbon'), 'gemini-4-carbon');
  assert.equal(resolveGeminiModel('gemini-3.5-flash-lite'), 'gemini-3.5-flash-lite');
});

test('resolveThinkingLevel validates Gemini 4 thinking levels and rejects minimal', () => {
  assert.equal(resolveThinkingLevel(undefined), 'medium');
  assert.equal(resolveThinkingLevel('minimal'), 'medium');
  assert.equal(resolveThinkingLevel('LOW'), 'low');
  assert.equal(resolveThinkingLevel('high'), 'high');
  assert.equal(resolveThinkingLevel('xhigh'), 'xhigh');
});

test('normalizeAgentContext safely coerces nested garbage fields', () => {
  const normalized = normalizeAgentContext({
    clients: 'bad' as unknown,
    openTasks: [null, 42, { title: 123, priority: null, status: {} }],
    newSignals: [
      { company: 99, title: null, confidence: 'Infinity' },
      { confidence: -50 },
      { confidence: 999 },
    ],
    activeContacts: 'NaN',
    confidence: Number.POSITIVE_INFINITY,
  });

  assert.deepEqual(normalized.clients, []);
  assert.equal(normalized.openTasks.length, 1);
  assert.deepEqual(normalized.openTasks[0], {
    title: 'Open queue action',
    priority: 'Medium',
    status: 'Pending',
  });
  assert.equal(normalized.newSignals.length, 3);
  assert.equal(normalized.newSignals[0].confidence, 0);
  assert.equal(normalized.newSignals[1].confidence, 0);
  assert.equal(normalized.newSignals[2].confidence, 100);
  assert.equal(normalized.activeContacts, 0);
  assert.equal(normalized.confidence, 0);
});

test('handleAgentRun rejects non-object and invalid-mode payloads with 400', async () => {
  for (const badBody of [undefined, null, [], 123, 'str', {}, { mode: 'unknown', context: {} }]) {
    const res = await handleAgentRun(badBody, {});
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, { error: 'Unsupported Local Agent mode.' });
  }
});

test('handleAgentRun calls Gemini Interactions API with structured output and previous_interaction_id', async () => {
  const calls: Record<string, unknown>[] = [];
  const mockClient: InteractionsClientLike = {
    interactions: {
      async create(params) {
        calls.push(params);
        return {
          id: 'int_test_001',
          status: 'completed',
          output_text: JSON.stringify({
            summary: 'Prioritize Ryan Cahill enterprise security outreach today.',
            recommendations: ['Review Aegis hiring signal', 'Approve Northstar email sequence'],
          }),
          usage: { total_input_tokens: 120, total_output_tokens: 45, total_tokens: 165 },
        };
      },
    },
  };

  const res = await handleAgentRun(
    {
      mode: 'briefing',
      previousInteractionId: 'int_prev_000',
      followUp: 'Focus on enterprise security accounts.',
      context: {
        clients: [{ name: 'Ryan Cahill', company: 'Northstar', pipelineValue: 284000, replyRate: 14.8 }],
      },
    },
    { GEMINI_MODEL: 'gemini-4-hydrogen', GEMINI_THINKING_LEVEL: 'high' },
    undefined,
    mockClient,
  );

  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, 'gemini-4-hydrogen');
  assert.equal(calls[0].previous_interaction_id, 'int_prev_000');
  assert.equal(calls[0].store, true); // follow-ups always need a stored interaction
  assert.deepEqual(calls[0].generation_config, { thinking_level: 'high' });
  assert.equal((calls[0].response_format as { mime_type?: string }).mime_type, 'application/json');

  const body = res.body as {
    api: string;
    model: string;
    interactionId: string;
    summary: string;
    recommendations: string[];
    fallback?: boolean;
  };
  assert.equal(body.api, 'interactions-v1');
  assert.equal(body.model, 'gemini-4-hydrogen');
  assert.equal(body.interactionId, 'int_test_001');
  assert.equal(body.fallback, undefined);
  assert.match(body.summary, /Ryan Cahill/);
  assert.equal(body.recommendations.length, 2);
});

test('handleAgentRun extracts text from interaction.steps when output_text is omitted and falls back on errors', async () => {
  const stepsClient: InteractionsClientLike = {
    interactions: {
      async create() {
        return {
          id: 'int_steps_002',
          status: 'completed',
          steps: [
            {
              type: 'model_output',
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    summary: 'Steps-derived signal insight.',
                    recommendations: ['Book intro call'],
                  }),
                },
              ],
            },
          ],
        };
      },
    },
  };

  const okRes = await handleAgentRun(
    { mode: 'analyze-signal', context: { company: 'Acme', title: 'Series B' } },
    {},
    undefined,
    stepsClient,
  );
  assert.equal(okRes.status, 200);
  assert.equal((okRes.body as { summary: string }).summary, 'Steps-derived signal insight.');

  let fallbackReason = '';
  const failingClient: InteractionsClientLike = {
    interactions: {
      async create() {
        throw new Error('upstream 503');
      },
    },
  };
  const fallbackRes = await handleAgentRun(
    { mode: 'analyze-signal', context: { company: 'Acme', title: 'Series B' } },
    {},
    (reason) => {
      fallbackReason = reason;
    },
    failingClient,
  );
  assert.equal(fallbackRes.status, 200);
  assert.equal(fallbackReason, 'upstream 503');
  assert.equal((fallbackRes.body as { fallback?: boolean }).fallback, true);
});

test('handleAgentRun returns deterministic fallback across all 4 modes with rich and empty contexts', async () => {
  const modes = ['briefing', 'analyze-signal', 'analyze-contact', 'draft-reply'] as const;

  for (const mode of modes) {
    const emptyRes = await handleAgentRun({ mode, context: {} }, { GEMINI_API_KEY: 'MY_GEMINI_API_KEY' });
    assert.equal(emptyRes.status, 200);
    const body = emptyRes.body as {
      mode: string;
      api: string;
      summary: string;
      recommendations: string[];
      generatedAt: string;
      fallback?: boolean;
    };
    assert.equal(body.mode, mode);
    assert.equal(body.api, 'interactions-v1');
    assert.equal(body.fallback, true);
    assert.ok(body.summary.length > 0);
    assert.ok(Array.isArray(body.recommendations) && body.recommendations.length >= 1 && body.recommendations.length <= 4);
    assert.ok(!Number.isNaN(Date.parse(body.generatedAt)));
  }

  const richBriefing = await handleAgentRun(
    {
      mode: 'briefing',
      context: {
        clients: [{ name: 'Ryan Cahill', company: 'Northstar', pipelineValue: 284000, replyRate: 14.8 }],
        openTasks: [{ title: 'Review buying signals', priority: 'High', status: 'Pending' }],
        newSignals: [{ company: 'Aegis', title: 'Hiring SDRs', confidence: 94 }],
      },
    },
    {},
  );
  assert.equal(richBriefing.status, 200);
  assert.match((richBriefing.body as { summary: string }).summary, /Ryan Cahill/);

  const garbageBriefing = await handleAgentRun(
    {
      mode: 'briefing',
      context: {
        clients: 'bad',
        openTasks: [null, 42],
        confidence: Number.NaN,
      },
    },
    {},
  );
  assert.equal(garbageBriefing.status, 200);
  assert.equal((garbageBriefing.body as { fallback?: boolean }).fallback, true);
});

test('handleAgentScore validates kind, calls Gemini Decisions API, and supports deterministic fallback', async () => {
  for (const badBody of [null, {}, { kind: 'invoice' }]) {
    const res = await handleAgentScore(badBody, {});
    assert.equal(res.status, 400);
  }

  const calls: Record<string, unknown>[] = [];
  const mockDecisionsClient: DecisionsClientLike = {
    decisions: {
      async create(params) {
        calls.push(params);
        return {
          answers: {
            should_pursue: { type: 'noul', noul: 0.92, confidence: 0.95 },
            routing_priority: { type: 'choice', choice: 'immediate', confidence: 0.91 },
            readiness: { type: 'score', score: 2.8, confidence: 0.88 },
          },
        };
      },
    },
  };

  const liveRes = await handleAgentScore(
    {
      kind: 'signal',
      context: { company: 'Aegis', title: 'Series B + Hiring SDRs', confidence: 94 },
    },
    {},
    undefined,
    mockDecisionsClient,
  );
  assert.equal(liveRes.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, DEFAULT_DECISION_MODEL);

  const liveBody = liveRes.body as CalibratedScoreResult;
  assert.equal(liveBody.api, 'decisions-v1beta');
  assert.equal(liveBody.model, DEFAULT_DECISION_MODEL);
  assert.equal(liveBody.pursueProbability, 0.92);
  assert.equal(liveBody.priority, 'immediate');
  assert.equal(liveBody.readinessScore, 2.8);
  assert.equal(liveBody.fallback, undefined);

  const fallbackRes = await handleAgentScore(
    { kind: 'contact', context: { name: 'Jordan Lee', title: 'VP Revenue', stage: 'Replied', notes: 'Wants pilot.' } },
    {},
  );
  assert.equal(fallbackRes.status, 200);
  const fallbackBody = fallbackRes.body as CalibratedScoreResult;
  assert.equal(fallbackBody.fallback, true);
  assert.equal(fallbackBody.priority, 'immediate');
  assert.ok(fallbackBody.pursueProbability >= 0.8);

  const heuristic = buildFallbackDecisionScore('signal', normalizeAgentContext({ confidence: 20 }));
  assert.equal(heuristic.priority, 'disqualify');
});

test('buildFallbackAgentResponse bounds recommendations between 1 and 4 items', () => {
  const ctx = normalizeAgentContext({
    clients: [{ name: 'A', company: 'B', pipelineValue: 100, replyRate: 10 }],
    openTasks: [{ title: 'T', priority: 'High', status: 'Pending' }],
    newSignals: [{ company: 'C', title: 'S', confidence: 90 }],
    activeContacts: 10,
  });
  const res = buildFallbackAgentResponse('briefing', ctx);
  assert.ok(res.recommendations.length <= 4);
});

test('handleWorkersSync validates action and entity strings and returns local fallback when unconfigured', async () => {
  for (const invalid of [null, [], {}, { action: 123, entity: 'contact' }, { action: 'sync', entity: null }]) {
    const res = await handleWorkersSync(invalid, {});
    assert.equal(res.status, 400);
  }

  const okRes = await handleWorkersSync({ action: 'contact_created', entity: 'contact', summary: 'Test' }, {});
  assert.equal(okRes.status, 200);
  assert.deepEqual(okRes.body, {
    forwarded: false,
    mode: 'firestore-primary',
    message: 'Saved in primary workspace. Configure CLOUDFLARE_WORKER_URL to mirror events to Cloudflare Workers.',
  });
});

test('handleAgentRun and handleAgentScore use Cloudflare Workers AI binding when Gemini key is absent', async () => {
  const aiCalls: Array<{ model: string; inputs: Record<string, unknown> }> = [];
  const mockAi = {
    async run(model: string, inputs: Record<string, unknown>) {
      aiCalls.push({ model, inputs });
      const rf = inputs.response_format as { json_schema?: { required?: string[] } } | undefined;
      if (rf?.json_schema?.required?.includes('pursueProbability')) {
        return {
          response: {
            pursueProbability: 0.87,
            pursueConfidence: 0.84,
            priority: 'immediate',
            priorityConfidence: 0.85,
            readinessScore: 2.6,
          },
        };
      }
      return {
        response: {
          summary: 'Workers AI briefing: prioritize Ryan Cahill enterprise follow-up.',
          recommendations: ['Approve Northstar sequence', 'Call Aegis VP Sales'],
        },
      };
    },
  };

  const runRes = await handleAgentRun(
    { mode: 'briefing', context: { clients: [{ name: 'Ryan Cahill', company: 'Northstar', pipelineValue: 284000, replyRate: 14.8 }] } },
    { AI: mockAi },
  );
  assert.equal(runRes.status, 200);
  const runBody = runRes.body as { provider: string; api: string; model: string; summary: string; fallback?: boolean };
  assert.equal(runBody.provider, 'workers-ai');
  assert.equal(runBody.api, 'cloudflare-workers-ai');
  assert.equal(runBody.model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  assert.equal(runBody.fallback, undefined);
  assert.match(runBody.summary, /Workers AI briefing/);

  const scoreRes = await handleAgentScore(
    { kind: 'signal', context: { company: 'Aegis', title: 'Hiring SDRs', confidence: 94 } },
    { AI: mockAi },
  );
  assert.equal(scoreRes.status, 200);
  const scoreBody = scoreRes.body as CalibratedScoreResult;
  assert.equal(scoreBody.provider, 'workers-ai');
  assert.equal(scoreBody.api, 'cloudflare-workers-ai');
  assert.equal(scoreBody.priority, 'immediate');
  assert.equal(scoreBody.pursueProbability, 0.87);
  assert.equal(scoreBody.fallback, undefined);

  const healthRes = await handleIntegrationsHealth({ AI: mockAi });
  assert.equal(healthRes.status, 200);
  const items = (healthRes.body as { items: Array<{ id: string; state: string }> }).items;
  assert.equal(items.find((i) => i.id === 'local-agent')?.state, 'Connected');
  assert.equal(items.find((i) => i.id === 'cloudflare')?.state, 'Connected');
  assert.equal(aiCalls.length, 2);
});

test('handleAgentRun and handleAgentScore support Ollama Cloud (glm-5.3-flash) via official client', async () => {
  assert.equal(getOllamaClient({}), null);
  assert.ok(getOllamaClient({ OLLAMA_API_KEY: 'test-ollama-key' }) !== null);

  const calls: Array<{ model: string; stream?: false }> = [];
  const mockOllama: OllamaClientLike = {
    async chat(params) {
      calls.push({ model: params.model, stream: params.stream });
      const isScore = params.messages.some((m) => /triage scorer/i.test(m.content));
      if (isScore) {
        return {
          message: {
            content: JSON.stringify({
              pursueProbability: 0.9,
              pursueConfidence: 0.86,
              priority: 'immediate',
              priorityConfidence: 0.88,
              readinessScore: 2.7,
            }),
          },
        };
      }
      return {
        message: {
          content: JSON.stringify({
            summary: 'Ollama Cloud briefing: prioritize Azusa Unified verified educators.',
            recommendations: ['Launch sequence for Azusa Unified', 'Review high-priority queue'],
          }),
        },
      };
    },
  };

  const runRes = await handleAgentRun(
    { mode: 'briefing', provider: 'ollama', context: { activeContacts: 336 } },
    { OLLAMA_MODEL: DEFAULT_OLLAMA_MODEL },
    undefined,
    undefined,
    mockOllama,
  );
  assert.equal(runRes.status, 200);
  const runBody = runRes.body as { provider: string; api: string; model: string; summary: string; fallback?: boolean };
  assert.equal(runBody.provider, 'ollama');
  assert.equal(runBody.api, 'ollama-cloud');
  assert.equal(runBody.model, 'glm-5.3-flash');
  assert.equal(runBody.fallback, undefined);
  assert.match(runBody.summary, /Ollama Cloud briefing/);

  const scoreRes = await handleAgentScore(
    { kind: 'signal', provider: 'ollama', context: { company: 'Azusa Unified', confidence: 92 } },
    {},
    undefined,
    undefined,
    mockOllama,
  );
  assert.equal(scoreRes.status, 200);
  const scoreBody = scoreRes.body as CalibratedScoreResult;
  assert.equal(scoreBody.provider, 'ollama');
  assert.equal(scoreBody.api, 'ollama-cloud');
  assert.equal(scoreBody.model, 'glm-5.3-flash');
  assert.equal(scoreBody.priority, 'immediate');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].model, 'glm-5.3-flash');
  assert.equal(calls[0].stream, false);
});

test('handleIntegrationsHealth reports all 5 integrations in Standby when unconfigured', async () => {
  const res = await handleIntegrationsHealth({});
  assert.equal(res.status, 200);
  const body = res.body as { checkedAt: string; items: Array<{ id: string; state: string; configured: boolean }> };
  assert.ok(!Number.isNaN(Date.parse(body.checkedAt)));
  assert.deepEqual(
    body.items.map((i) => i.id),
    ['neon', 'local-agent', 'sendly', 'supabase', 'cloudflare'],
  );
  assert.ok(body.items.every((i) => i.state === 'Standby' && i.configured === false));
});

test('handleAgentRun only stores Gemini interactions when the caller opts in', async () => {
  const stored: unknown[] = [];
  const client = {
    interactions: {
      async create(params: Record<string, unknown>) {
        stored.push(params.store);
        return { id: 'int_1', output_text: JSON.stringify({ summary: 's', recommendations: ['r'] }) };
      },
    },
  };
  const ctx = { clients: [] };
  await handleAgentRun({ mode: 'briefing', context: ctx }, {}, undefined, client as never);
  await handleAgentRun({ mode: 'briefing', context: ctx, store: false }, {}, undefined, client as never);
  await handleAgentRun({ mode: 'briefing', context: ctx, store: true }, {}, undefined, client as never);
  assert.deepEqual(stored, [false, false, true]);
});
