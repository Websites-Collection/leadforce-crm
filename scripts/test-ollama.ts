import dotenv from 'dotenv';
import { handleAgentRun } from '../src/shared/leadforceApi.ts';

dotenv.config({ path: ['.env.local', '.env'], quiet: true });

const apiKey = process.env.OLLAMA_API_KEY?.trim();
if (!apiKey) {
  console.error('OLLAMA_API_KEY is missing. Add OLLAMA_API_KEY="..." to .env.local and re-run.');
  process.exit(1);
}

const result = await handleAgentRun(
  {
    mode: 'briefing',
    provider: 'ollama',
    context: {
      clients: [
        {
          name: 'Azusa Unified School District',
          company: 'K-12 California',
          pipelineValue: 120000,
          replyRate: 11.4,
        },
      ],
      openTasks: [{ title: 'Follow up with verified educators', priority: 'High', status: 'Pending' }],
      newSignals: [{ company: 'Azusa Unified School District', title: 'District directory verified', confidence: 92 }],
      activeContacts: 336,
    },
  },
  {
    OLLAMA_API_KEY: apiKey,
    OLLAMA_MODEL: process.env.OLLAMA_MODEL || 'glm-5.3-flash',
  },
);

console.log(JSON.stringify(result, null, 2));
if (result.status !== 200 || (result.body as { fallback?: boolean }).fallback) {
  process.exit(1);
}
