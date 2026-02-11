import { z } from 'zod';
import * as dotenv from 'dotenv';

dotenv.config();

// Helper to parse comma-separated env vars
function parseArrayFromEnv(val?: string): string[] {
  if (!val) return [];
  return val.split(',').map(s => s.trim()).filter(s => s.length > 0);
}

// Configuration schema with validation
const ConfigSchema = z.object({
  // Slack Configuration
  slack: z.object({
    botToken: z.string().optional(),
    appToken: z.string().optional(),
    userToken: z.string().optional(),
    signingSecret: z.string().optional(),
    defaultChannel: z.string().optional(),
  }),

  // Gmail Configuration
  gmail: z.object({
    clientId: z.string().optional(),
    clientSecret: z.string().optional(),
    redirectUri: z.string().optional(),
    refreshToken: z.string().optional(),
    topicName: z.string().optional(),
    projectId: z.string().optional(),
    webhookSecret: z.string().optional(),
  }),

  // Webhook Server Configuration
  server: z.object({
    port: z.number().default(3000),
    webhookPath: z.string().default('/gmail/webhook'),
    publicUrl: z.string().optional(),
  }),

  // LLM Configuration
  llm: z.object({
    provider: z.enum(['groq', 'ollama', 'openai', 'anthropic', 'gemini']).default('groq'),
    groqApiKey: z.string().optional(),
    ollamaBaseUrl: z.string().default('http://localhost:11434'),
    model: z.string().default('llama3-70b-8192'),
  }),

  // AI Model Configuration
  ai: z.object({
    anthropicApiKey: z.string().optional(),
    openaiApiKey: z.string().optional(),
    geminiApiKey: z.string().optional(),
    defaultModel: z.string().default('gemini-2.5-flash'),
  }),

  // RAG Configuration
  rag: z.object({
    enabled: z.boolean().default(true),
    embeddingModel: z.string().default('text-embedding-3-small'),
    vectorDbPath: z.string().default('./data/chroma'),
    indexIntervalHours: z.number().default(1),
    maxResults: z.number().default(10),
    minSimilarity: z.number().default(0.5),
  }),

  // Memory Configuration
  memory: z.object({
    enabled: z.boolean().default(true),
    extractionModel: z.string().default('gpt-4o-mini'),
  }),

  // App Configuration
  app: z.object({
    logLevel: z.string().default('info'),
    databasePath: z.string().default('./data/assistant.db'),
    maxHistoryMessages: z.number().default(50),
    sessionTimeoutMinutes: z.number().default(60),
  }),

  // Security Configuration
  security: z.object({
    dmPolicy: z.string().default('pairing'),
    allowedUsers: z.array(z.string()).default([]),
    allowedChannels: z.array(z.string()).default([]),
  }),

  // Features Configuration
  features: z.object({
    threadSummary: z.boolean().default(true),
    taskScheduler: z.boolean().default(true),
    reactions: z.boolean().default(true),
    typingIndicator: z.boolean().default(true),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

function loadConfig(): Config {
  const rawConfig = {
    slack: {
      botToken: process.env.SLACK_BOT_TOKEN,
      appToken: process.env.SLACK_APP_TOKEN,
      userToken: process.env.SLACK_USER_TOKEN,
      signingSecret: process.env.SLACK_SIGNING_SECRET,
      defaultChannel: process.env.SLACK_DEFAULT_CHANNEL,
    },
    gmail: {
      clientId: process.env.GMAIL_CLIENT_ID,
      clientSecret: process.env.GMAIL_CLIENT_SECRET,
      redirectUri: process.env.GMAIL_REDIRECT_URI,
      refreshToken: process.env.GMAIL_REFRESH_TOKEN,
      topicName: process.env.GMAIL_TOPIC_NAME,
      projectId: process.env.GOOGLE_PROJECT_ID,
      webhookSecret: process.env.WEBHOOK_SECRET,
    },
    server: {
      port: parseInt(process.env.PORT || '3000', 10),
      webhookPath: process.env.WEBHOOK_PATH || '/gmail/webhook',
      publicUrl: process.env.PUBLIC_URL,
    },
    llm: {
      provider: process.env.LLM_PROVIDER || 'groq',
      groqApiKey: process.env.GROQ_API_KEY,
      ollamaBaseUrl: process.env.OLLAMA_BASE_URL,
      model: process.env.LLM_MODEL,
    },
    ai: {
      anthropicApiKey: process.env.ANTHROPIC_API_KEY,
      openaiApiKey: process.env.OPENAI_API_KEY,
      geminiApiKey: process.env.GEMINI_API_KEY,
      defaultModel: process.env.DEFAULT_MODEL || 'gemini-1.5-flash',
    },
    rag: {
      enabled: process.env.RAG_ENABLED !== 'false',
      embeddingModel: process.env.RAG_EMBEDDING_MODEL,
      vectorDbPath: process.env.RAG_VECTOR_DB_PATH,
      indexIntervalHours: parseInt(process.env.RAG_INDEX_INTERVAL_HOURS || '1', 10),
      maxResults: parseInt(process.env.RAG_MAX_RESULTS || '10', 10),
      minSimilarity: parseFloat(process.env.RAG_MIN_SIMILARITY || '0.5'),
    },
    memory: {
      enabled: process.env.MEMORY_ENABLED !== 'false',
      extractionModel: process.env.MEMORY_EXTRACTION_MODEL,
    },
    app: {
      logLevel: process.env.LOG_LEVEL,
      databasePath: process.env.DATABASE_PATH,
      maxHistoryMessages: parseInt(process.env.MAX_HISTORY_MESSAGES || '50', 10),
      sessionTimeoutMinutes: parseInt(process.env.SESSION_TIMEOUT_MINUTES || '60', 10),
    },
    security: {
      dmPolicy: process.env.DM_POLICY,
      allowedUsers: parseArrayFromEnv(process.env.ALLOWED_USERS),
      allowedChannels: parseArrayFromEnv(process.env.ALLOWED_CHANNELS),
    },
    features: {
      threadSummary: process.env.ENABLE_THREAD_SUMMARY !== 'false',
      taskScheduler: process.env.ENABLE_TASK_SCHEDULER !== 'false',
      reactions: process.env.ENABLE_REACTIONS !== 'false',
      typingIndicator: process.env.ENABLE_TYPING_INDICATOR !== 'false',
    },
  };

  const result = ConfigSchema.safeParse(rawConfig);

  if (!result.success) {
    console.error('Configuration validation failed:');
    result.error.errors.forEach((err) => {
      console.error(`  - ${err.path.join('.')}: ${err.message}`);
    });
    process.exit(1);
  }

  // Validate that at least one AI provider is configured
  const ai = result.data.ai;
  const llm = result.data.llm;

  if (!ai.anthropicApiKey && !ai.openaiApiKey && !ai.geminiApiKey && !llm.groqApiKey && llm.provider !== 'ollama') {
    // Don't crash immediately in dev if not strictly required, but warn.
    // However, for agent to work we need something.
    console.warn('WARNING: No primary AI provider API keys found (Gemini/Anthropic/OpenAI/Groq). Agent may trigger errors.');
  }

  return result.data;
}

export const config = loadConfig();
