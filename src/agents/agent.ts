/**
 * RAG-Enhanced AI Agent with Long-Term Memory and MCP Integration
 * 
 * This agent integrates:
 * 1. RAG (Retrieval Augmented Generation) - for Slack message history
 * 2. mem0 Long-Term Memory - for user preferences and context
 * 3. MCP (Model Context Protocol) - for GitHub, Notion, and other tools
 * 
 * HOW MCP WORKS:
 * --------------
 * 1. On startup, connects to configured MCP servers (GitHub, Notion)
 * 2. Discovers available tools from each server
 * 3. Merges MCP tools with Slack tools for the LLM
 * 4. Routes tool calls to the appropriate handler
 * 
 * EXAMPLE:
 * --------
 * 1. User: "Create a GitHub issue for the login bug"
 * 2. Agent: [calls github_create_issue tool]
 * 3. Response: "Created issue #42: 'Fix login timeout bug'"
 */

import {
  GoogleGenerativeAI,
  FunctionDeclaration,
  SchemaType,
  FunctionResponsePart
} from '@google/generative-ai';
import { config } from '../config/index.js';
import { createModuleLogger } from '../utils/logger.js';
import { getSessionHistory, addMessage, Message } from '../memory/database.js';
import {
  shouldUseRAG,
  retrieve,
  buildContextString,
  parseQueryFilters,
} from '../rag/index.js';
import {
  sendMessage,
  findChannel,
  listUsers,
  listChannels,
  getChannelHistory,
  formatMessagesForContext,
  scheduleMessage,
  setReminder,
} from '../tools/slack-actions.js';
import { taskScheduler } from '../tools/scheduler.js';

// Memory imports (mem0)
import {
  addMemory,
  searchMemory,
  getAllMemories,
  deleteMemory,
  deleteAllMemories,
  buildMemoryContext,
  isMemoryEnabled,
} from '../memory-ai/index.js';

// MCP imports
import {
  getAllMCPTools,
  executeMCPTool,
  parseToolName,
  isMCPEnabled,
  mcpToolsToGemini,
  formatMCPResult,
} from '../mcp/index.js';

// Google Workspace Tools
import { CALENDAR_TOOLS, executeCalendarTool } from '../tools/calendar-tools.js';
import { DRIVE_TOOLS, executeDriveTool } from '../tools/drive-tools.js';


const logger = createModuleLogger('agent');

// Initialize clients
const genAI = new GoogleGenerativeAI(config.ai.geminiApiKey || '');

/**
 * System prompt that explains RAG and MCP capabilities.
 * The agent knows it has access to historical Slack messages and external tools.
 */
const SYSTEM_PROMPT = `You are a helpful AI assistant integrated into Slack.

## MANDATORY TOOL USAGE - READ CAREFULLY:

You have access to GitHub and Notion via tools. You MUST use them.
... (Same as before)

## Available Tool Categories:
- github_* : 26 tools for GitHub (repos, issues, PRs, files, etc.)
- notion_* : 21 tools for Notion (search, pages, databases)
- Slack tools: search_knowledge_base, send_message, get_channel_history, etc.

## Response Format:
- Be concise
- Use Slack formatting: *bold*, _italic_, \`code\`
- For GitHub/Notion results, format nicely with links`;

// Helper to create simple string property schema
// Cast to any to avoid strict Schema validation issues in SDK types
const stringProp = (desc: string): any => ({
  type: SchemaType.STRING,
  description: desc,
});

// Helper to create number property schema
const numberProp = (desc: string): any => ({
  type: SchemaType.NUMBER,
  description: desc,
});

/**
 * Slack tool definitions for Gemini function calling.
 */
export const SLACK_TOOLS: FunctionDeclaration[] = [
  {
    name: 'search_knowledge_base',
    description: 'PRIORITY TOOL: Search through indexed Slack message history using semantic search.',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        query: stringProp('The search query - what to look for'),
        channel_name: stringProp('Optional: limit search to a specific channel'),
        limit: numberProp('Number of results (default 10)'),
      },
      required: ['query'],
    },
  },
  {
    name: 'send_message',
    description: 'Send a message to a Slack user or channel immediately',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        target: stringProp('Channel name (e.g., "general") or user name'),
        message: stringProp('The message to send'),
      },
      required: ['target', 'message'],
    },
  },
  {
    name: 'get_channel_history',
    description: 'Get LIVE recent messages from a Slack channel.',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        channel_name: stringProp('Channel name without # prefix'),
        limit: numberProp('Number of messages (default 20)'),
      },
      required: ['channel_name'],
    },
  },
  {
    name: 'schedule_message',
    description: 'Schedule a one-time message to be sent later',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        target: stringProp('Channel or user name'),
        message: stringProp('Message to send'),
        send_at: stringProp('ISO 8601 timestamp with timezone'),
      },
      required: ['target', 'message', 'send_at'],
    },
  },
  {
    name: 'schedule_recurring_message',
    description: 'Schedule a recurring message (daily, weekly, etc.)',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        target: stringProp('Channel name'),
        message: stringProp('Message to send'),
        schedule: stringProp('Schedule like "every day at 10am"'),
      },
      required: ['target', 'message', 'schedule'],
    },
  },
  {
    name: 'set_reminder',
    description: 'Set a reminder for the user',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        text: stringProp('Reminder text'),
        time: stringProp('When to remind'),
      },
      required: ['text', 'time'],
    },
  },
  {
    name: 'list_channels',
    description: 'List all accessible Slack channels',
    parameters: { type: SchemaType.OBJECT, properties: {} },
  },
  {
    name: 'list_users',
    description: 'List all users in the workspace',
    parameters: { type: SchemaType.OBJECT, properties: {} },
  },
  // Memory Tools
  {
    name: 'get_my_memories',
    description: 'Show the user what the bot remembers about them.',
    parameters: { type: SchemaType.OBJECT, properties: {} },
  },
  {
    name: 'remember_this',
    description: 'Explicitly store something the user wants you to remember.',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        fact: stringProp('The fact to remember about the user'),
      },
      required: ['fact'],
    },
  },
  {
    name: 'forget_about',
    description: 'Delete specific memories.',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        topic: stringProp('Topic or fact to forget'),
      },
      required: ['topic'],
    },
  },
  {
    name: 'forget_everything',
    description: 'Delete ALL memories about the user.',
    parameters: { type: SchemaType.OBJECT, properties: {} },
  },
];

/**
 * Get all available tools (Slack + MCP) formatted for Gemini.
 */
export function getAllTools(): FunctionDeclaration[] {
  const allTools = [...SLACK_TOOLS, ...CALENDAR_TOOLS, ...DRIVE_TOOLS];

  // Add MCP tools if available
  if (isMCPEnabled()) {
    const mcpTools = getAllMCPTools();
    const geminiMcpTools = mcpToolsToGemini(mcpTools);
    allTools.push(...geminiMcpTools);
    logger.info(`Total tools available: ${allTools.length} (${SLACK_TOOLS.length} Slack + ${geminiMcpTools.length} MCP)`);
  } else {
    logger.debug(`MCP not enabled, using ${SLACK_TOOLS.length} Slack tools only`);
  }

  return allTools;
}

export interface AgentContext {
  sessionId: string;
  userId: string;
  channelId: string | null;
  threadTs: string | null;
  channelName?: string;
  userName?: string;
}

export interface AgentResponse {
  content: string;
  shouldThread: boolean;
  ragUsed: boolean;
  sourcesCount: number;
  memoryUsed: boolean;
  memoriesCount: number;
}

/**
 * Execute a tool call.
 */
export async function executeTool(
  name: string,
  args: any,
  context: AgentContext
): Promise<string> {
  logger.info(`Executing tool: ${name}`, { args });

  try {
    if (name.startsWith('calendar_')) {
      return executeCalendarTool(name, args);
    }
    if (name.startsWith('drive_')) {
      return executeDriveTool(name, args);
    }

    switch (name) {
      case 'search_knowledge_base': {
        const filters = parseQueryFilters(args.query);
        const channelName = args.channel_name || filters.channelName;
        const query = args.query.replace(/<@[A-Z0-9]+>/g, '').trim();

        const results = await retrieve(query, {
          limit: (args.limit as number) || 10,
          channelName: channelName,
          minScore: 0.3,
        });

        if (results.results.length === 0) return 'No relevant messages found.';
        return results.results.map(r => r.formatted).join('\n');
      }

      case 'send_message': {
        const result = await sendMessage(args.target, args.message);
        return result.success ? "Message sent" : `Failed: ${result.error}`;
      }

      case 'get_channel_history': {
        const channel = await findChannel(args.channel_name);
        if (!channel) return "Channel not found";
        const history = await getChannelHistory(channel.id, args.limit || 20);
        return formatMessagesForContext(history);
      }

      case 'schedule_message': {
        const sendAt = new Date(args.send_at);
        if (isNaN(sendAt.getTime())) return "Invalid date format";
        const result = await scheduleMessage(args.target, args.message, sendAt);
        return result.success ? "Message scheduled" : `Failed: ${result.error}`;
      }

      case 'schedule_recurring_message': {
        // Simplified logic for migration
        const channel = await findChannel(args.target.replace(/^#/, ''));
        if (!channel) return "Channel not found";

        const cron = "0 9 * * *"; // Default to daily 9am

        const task = await taskScheduler.scheduleTask(context.userId, channel.id, args.message, null, cron);
        return `Scheduled recurring message task #${task.id}`;
      }

      case 'set_reminder': {
        const result = await setReminder(context.userId, args.text, args.time);
        return result.success ? "Reminder set" : "Failed";
      }

      case 'list_channels':
        return (await listChannels()).map(c => `#${c.name}`).join(', ');

      case 'list_users':
        return (await listUsers()).map(u => u.name).join(', ');

      case 'get_my_memories': {
        if (!isMemoryEnabled()) return 'Memory disabled';
        const memories = await getAllMemories(context.userId);
        return memories.map((m, i) => `${i + 1}. ${m.memory}`).join('\n') || "No memories yet.";
      }

      case 'remember_this': {
        if (!isMemoryEnabled()) return 'Memory disabled';
        await addMemory([{ role: 'user', content: args.fact }], context.userId);
        return "Remembered.";
      }

      case 'forget_about': {
        if (!isMemoryEnabled()) return 'Memory disabled';
        const memories = await searchMemory(args.topic, context.userId, 5);
        for (const m of memories) { if (m.id) await deleteMemory(m.id); }
        return `Forgot ${memories.length} items.`;
      }

      case 'forget_everything': {
        if (!isMemoryEnabled()) return 'Memory disabled';
        await deleteAllMemories(context.userId);
        return "Forgot everything.";
      }

      default: {
        const mcpParsed = parseToolName(name);
        if (mcpParsed) {
          const result = await executeMCPTool(mcpParsed.serverName, mcpParsed.toolName, args);
          return formatMCPResult(result);
        }
        return `Unknown tool: ${name}`;
      }
    }
  } catch (err: any) {
    return `Error: ${err.message}`;
  }
}

export async function processMessage(
  userMessage: string,
  context: AgentContext
): Promise<AgentResponse> {
  logger.info(`Processing message for session: ${context.sessionId}`);
  addMessage(context.sessionId, 'user', userMessage);

  // RAG Check
  let ragContext = '';
  if (shouldUseRAG(userMessage)) {
    try {
      const results = await retrieve(userMessage, { limit: 5 });
      if (results.results.length > 0) ragContext = buildContextString(results.results);
    } catch (e) { logger.error('RAG failed'); }
  }

  // Memory Check
  let memoryContext = '';
  if (isMemoryEnabled()) {
    const memories = await searchMemory(userMessage, context.userId, 5);
    if (memories.length > 0) memoryContext = buildMemoryContext(memories);
  }

  const history = getSessionHistory(context.sessionId);
  const contents = history.slice(-10).map(msg => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }]
  }));

  contents.push({ role: 'user', parts: [{ text: userMessage }] });

  let fullSystemPrompt = SYSTEM_PROMPT;
  if (ragContext) fullSystemPrompt += `\n\nCONTEXT FROM SLACK HISTORY:\n${ragContext}`;
  if (memoryContext) fullSystemPrompt += `\n\nUSER MEMORIES:\n${memoryContext}`;

  const tools = getAllTools();
  const model = genAI.getGenerativeModel({
    model: config.ai.defaultModel || 'gemini-1.5-flash',
    systemInstruction: fullSystemPrompt,
    tools: [{ functionDeclarations: tools }],
  });

  const chat = model.startChat({
    history: contents.slice(0, -1), // All except last
  });

  let validResponse = false;
  let finalContent = '';
  let maxTurns = 5;

  let result = await chat.sendMessage(userMessage);

  while (!validResponse && maxTurns > 0) {
    maxTurns--;
    const response = result.response;
    const calls = response.functionCalls();

    if (calls && calls.length > 0) {
      const parts: FunctionResponsePart[] = [];
      for (const call of calls) {
        const toolResult = await executeTool(call.name, call.args, context);
        parts.push({
          functionResponse: {
            name: call.name,
            response: { content: toolResult }
          }
        });
      }
      result = await chat.sendMessage(parts);
    } else {
      finalContent = response.text();
      validResponse = true;
    }
  }

  addMessage(context.sessionId, 'assistant', finalContent);
  if (isMemoryEnabled()) {
    addMemory([{ role: 'user', content: userMessage }, { role: 'assistant', content: finalContent }], context.userId).catch(console.error);
  }

  return {
    content: finalContent,
    shouldThread: false,
    ragUsed: !!ragContext,
    sourcesCount: 0,
    memoryUsed: !!memoryContext,
    memoriesCount: 0
  };
}

export async function summarizeThread(messages: Message[], _context: AgentContext): Promise<string> {
  const model = genAI.getGenerativeModel({ model: config.ai.defaultModel || 'gemini-1.5-flash' });
  const text = messages.map(m => `${m.role}: ${m.content}`).join('\n');
  const result = await model.generateContent(`Summarize this:\n${text}`);
  return result.response.text();
}
