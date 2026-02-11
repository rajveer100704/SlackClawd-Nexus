import { createRequire } from 'module';
import type { App as AppType, LogLevel as LogLevelType, ExpressReceiver as ExpressReceiverType } from '@slack/bolt';

const require = createRequire(import.meta.url);
const { App, LogLevel, ExpressReceiver } = require('@slack/bolt') as {
  App: typeof AppType;
  LogLevel: typeof LogLevelType;
  ExpressReceiver: typeof ExpressReceiverType;
};
import { WebClient } from '@slack/web-api';
import { config } from '../config/index.js';
import { createModuleLogger } from '../utils/logger.js';
import { expressApp } from '../server/http-server.js';
import {
  getOrCreateSession,
  isUserApproved,
  generatePairingCode,
  approvePairing,
} from '../memory/database.js';
import { processMessage, summarizeThread, AgentContext } from '../agents/agent.js';
import { taskScheduler } from '../tools/scheduler.js';

const logger = createModuleLogger('slack');

// 2️⃣ Bolt MUST attach to THIS SAME app
// Create ExpressReceiver using the SHARED express app
const receiver = new ExpressReceiver({
  signingSecret: config.slack.signingSecret!,
  app: expressApp,
});

// Initialize Slack Bolt App
// Fix: You cannot supply a custom receiver when socketMode is set to true.
// We infer socketMode based on the presence of an appToken (typical for Dev/Socket Mode).
// If appToken is missing, we assume HTTP mode (Production) and attach the receiver.
const useSocketMode = !!config.slack.appToken;

export const slackApp = new App({
  token: config.slack.botToken,
  // Only attach the custom receiver if we are NOT using Socket Mode.
  // The receiver still attaches routes to expressApp in its constructor, so shared port works.
  receiver: useSocketMode ? undefined : receiver,
  logLevel: config.app.logLevel === 'debug' ? LogLevel.DEBUG : LogLevel.INFO,
  socketMode: useSocketMode,
  appToken: config.slack.appToken,
});

// We need to verify if Bolt + ExpressReceiver + SocketMode works.
// Yes, it does. ExpressReceiver acts as the web server for custom routes (like OAuth), 
// while SocketMode handles Slack events.

// WebClient for additional API calls (REUSE THIS)
export const webClient = new WebClient(config.slack.botToken);

// Bot user ID (populated on startup)
let botUserId: string | null = null;

// ============================================
// Helper Functions
// ============================================

async function getBotUserId(): Promise<string> {
  if (botUserId) return botUserId;

  const authResult = await webClient.auth.test();
  botUserId = authResult.user_id as string;
  return botUserId;
}

function isBotMentioned(text: string, botId: string): boolean {
  return text.includes(`<@${botId}>`);
}

function removeBotMention(text: string, botId: string): string {
  return text.replace(new RegExp(`<@${botId}>\\s*`, 'g'), '').trim();
}

async function sendTypingIndicator(channelId: string): Promise<void> {
  if (!config.features.typingIndicator) return;
  logger.debug(`Typing indicator requested for ${channelId}`);
}

async function addReaction(
  channelId: string,
  timestamp: string,
  emoji: string
): Promise<void> {
  if (!config.features.reactions) return;

  try {
    await webClient.reactions.add({
      channel: channelId,
      timestamp,
      name: emoji,
    });
  } catch (error) {
    logger.debug(`Failed to add reaction ${emoji}`, { error });
  }
}

async function removeReaction(
  channelId: string,
  timestamp: string,
  emoji: string
): Promise<void> {
  try {
    await webClient.reactions.remove({
      channel: channelId,
      timestamp,
      name: emoji,
    });
  } catch (error) {
    logger.debug(`Failed to remove reaction ${emoji}`, { error });
  }
}

function isDirectMessage(channelId: string): boolean {
  return channelId.startsWith('D');
}

async function isChannelAllowed(channelId: string): Promise<boolean> {
  if (config.security.allowedChannels.includes('*')) return true;
  if (config.security.allowedChannels.includes(channelId)) return true;
  return false;
}

async function getUserInfo(userId: string): Promise<{ name: string; realName: string }> {
  try {
    const result = await webClient.users.info({ user: userId });
    return {
      name: result.user?.name || 'unknown',
      realName: result.user?.real_name || result.user?.name || 'unknown',
    };
  } catch {
    return { name: 'unknown', realName: 'unknown' };
  }
}

async function getChannelInfo(channelId: string): Promise<{ name: string }> {
  try {
    const result = await webClient.conversations.info({ channel: channelId });
    return { name: result.channel?.name || 'unknown' };
  } catch {
    return { name: 'unknown' };
  }
}

// ============================================
// Message Handlers
// ============================================

slackApp.message(async ({ message, say }) => {
  // Cast message to specific type because Bolt's type definition for message is broad
  const msg = message as any;

  // Ignore bot messages
  if (msg.bot_id || msg.subtype === 'bot_message') return;

  const text = msg.text || '';
  const channelId = msg.channel;
  const userId = msg.user;
  const threadTs = msg.thread_ts || msg.ts; // Use thread_ts if reply, else use ts (start of thread)

  try {
    const botId = await getBotUserId();
    const isDM = isDirectMessage(channelId);
    const mentioned = isBotMentioned(text, botId);

    // 1. Check if we should respond
    if (!isDM && !mentioned) return;

    // 2. Security Check (Channels)
    if (!isDM && !(await isChannelAllowed(channelId))) {
      logger.warn(`Ignored message in unauthorized channel: ${channelId}`);
      return;
    }

    // 3. Pairing Logic (for DMs)
    if (isDM && config.security.dmPolicy === 'pairing') {
      const approved = await isUserApproved(userId);
      if (!approved) {
        // Check if they sent a code
        if (text.trim().length === 6 && /^\d+$/.test(text.trim())) {
          const success = await approvePairing(text.trim(), userId);
          if (success) {
            await say("✅ *Pairing successful!* I am now linked to your account.");
            const userInfo = await getUserInfo(userId);
            logger.info(`User paired: ${userInfo.name} (${userId})`);
          } else {
            await say("❌ *Invalid pairing code.* Please check the server logs or ask admin.");
          }
          return;
        }

        // Not approved, send instructions
        const code = await generatePairingCode(userId);
        logger.warn(`User ${userId} requested pairing. Code: ${code}`); // Log for admin to see
        await say(`⚠️ *Device Authorization Required*\n\nYour User ID: \`${userId}\`\nThis bot is in protected mode. Please enter the pairing code displayed in the server logs to continue.`);
        return;
      }
    }

    // 4. Processing
    await sendTypingIndicator(channelId);
    await addReaction(channelId, msg.ts, 'thinking_face');

    const cleanText = removeBotMention(text, botId);
    const userInfo = await getUserInfo(userId);
    const channelInfo = await getChannelInfo(channelId);

    // Get Session ID (User+Channel specific)
    const session = getOrCreateSession(userId, channelId, threadTs || null);

    const context: AgentContext = {
      sessionId: session.id,
      userId,
      channelId: channelId || null,
      threadTs: threadTs || null,
      userName: userInfo.name,
      channelName: channelInfo.name,
    };

    logger.info(`Processing message from ${userInfo.name}: "${cleanText.substring(0, 50)}..."`);

    const response = await processMessage(cleanText, context);

    // Remove thinking face
    await removeReaction(channelId, msg.ts, 'thinking_face');

    // Post response
    await say({
      text: response.content,
      thread_ts: threadTs
    });

  } catch (error: any) {
    logger.error('Error handling message', { error: error.message });
    await removeReaction(channelId, msg.ts, 'thinking_face');
    await addReaction(channelId, msg.ts, 'x');
    await say(`❌ *Internal Error*: ${error.message}`);
  }
});

// ============================================
// Event: App Home Opened
// ============================================

slackApp.event('app_home_opened', async ({ event, client }) => {
  logger.debug(`App Home opened by ${event.user}`);
});

// ============================================
// Startup
// ============================================

export async function startSlackApp(): Promise<void> {
  try {
    await slackApp.start();

    // Get and cache bot user ID
    const botId = await getBotUserId();
    logger.info(`Slack app started! Bot user ID: ${botId}`);
  } catch (error) {
    logger.error('Failed to start Slack app', { error });
    throw error;
  }
}

export async function stopSlackApp(): Promise<void> {
  taskScheduler.stop();
  await slackApp.stop();
  logger.info('Slack app stopped');
}

/**
 * ============================================================
 * 🔔 NEW EXPORT: postMessage
 * Used by Gmail Adapter, Scheduler, Agents, Demos
 * ============================================================
 */
export async function postMessage(params: {
  channel: string;
  text: string;
}): Promise<void> {
  try {
    await webClient.chat.postMessage({
      channel: params.channel,
      text: params.text,
    });
  } catch (error: any) {
    logger.error('Failed to post Slack message', {
      error: error.message,
    });
    throw error;
  }
}