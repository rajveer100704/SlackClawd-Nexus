/**
 * Slack AI Assistant v2 - Main Entry Point
 */

import { config } from './config/index.js';
import { createModuleLogger } from './utils/logger.js';

// Polyfill for mem0ai which incorrectly assumes browser environment
if (typeof global.window === 'undefined') {
  (global as any).window = global;
}

import { initializeDatabase, closeDatabase } from './memory/database.js';
import { startSlackApp, stopSlackApp, postMessage } from './channels/slack.js';
import { taskScheduler } from './tools/scheduler.js';

// RAG imports
import {
  initializeVectorStore,
  startIndexer,
  stopIndexer,
  getDocumentCount,
} from './rag/index.js';

// Memory imports (mem0)
import { initializeMemory, isMemoryEnabled } from './memory-ai/index.js';

// MCP imports
import {
  initializeMCP,
  shutdownMCP,
  isMCPEnabled,
  getConnectedServers,
} from './mcp/index.js';

// Gmail imports
import { startServer, stopServer, expressApp } from './server/http-server.js';
import { webhookRouter, webhookService } from './server/webhook.js';
import { authRouter } from './server/auth-routes.js';
import { gmailAdapter } from './channels/gmail/GmailAdapter.js';
import { emailParser } from './channels/gmail/EmailParser.js';
import { agentRunner } from './agents/modules/AgentRunner.js';
import { indexEmail } from './rag/email-indexer.js';

const logger = createModuleLogger('main');

async function main(): Promise<void> {
  logger.info('='.repeat(50));
  logger.info('Starting Slack AI Assistant v2');
  logger.info('='.repeat(50));

  try {
    // 1. Database
    logger.info('Initializing database...');
    initializeDatabase();
    logger.info('✅ Database initialized');

    // 2. RAG
    if (config.rag.enabled) {
      logger.info('Initializing RAG system...');
      await initializeVectorStore();
      const docCount = await getDocumentCount();
      logger.info(`✅ Vector store initialized (${docCount} documents)`);
      startIndexer();
      logger.info('✅ Background indexer started');
    }

    // 3. Memory
    if (config.memory.enabled) {
      logger.info('Initializing memory system (mem0)...');
      await initializeMemory();
      if (isMemoryEnabled()) {
        logger.info('✅ Memory system initialized');
      } else {
        logger.warn('⚠️ Memory system failed (continuing)');
      }
    }

    // 4. MCP
    logger.info('Initializing MCP servers...');
    await initializeMCP();
    if (isMCPEnabled()) {
      logger.info(`✅ MCP initialized: ${getConnectedServers().join(', ')}`);
    }

    // 5. Scheduler
    logger.info('Starting task scheduler...');
    taskScheduler.start();
    logger.info('✅ Task scheduler started');

    // 6. Gmail + Webhook + Auth
    // Attach Routes to Shared Express App BEFORE starting
    expressApp.use('/auth', authRouter);
    expressApp.use(webhookRouter); // Webhook router handles its own paths

    if (config.gmail.clientId) {
      logger.info('Initializing Gmail Adapter...');
      await gmailAdapter.connect();

      webhookService.registerNotificationHandler(async () => {
        logger.info('🔔 Gmail notification received');

        try {
          const history = await gmailAdapter.getChanges();
          logger.info(`Found ${history.length} history records`);

          for (const record of history) {
            if (!record.messagesAdded) continue;

            for (const msgRef of record.messagesAdded) {
              logger.info(`📥 Processing message ${msgRef.message.id}`);

              try {
                const rawMsg = await gmailAdapter.getMessage(msgRef.message.id);
                const email = await emailParser.parse(rawMsg, gmailAdapter);

                logger.info(
                  `📧 Email Parsed: "${email.subject}" from ${email.from}`
                );

                /**
                 * 🔔 DEMO FEATURE: Gmail → Slack Notification
                 */
                if (
                  config.slack.botToken &&
                  config.slack.defaultChannel
                ) {
                  try {
                    await postMessage({
                      channel: config.slack.defaultChannel,
                      text: `📧 *New Email Received*\n*From:* ${email.from}\n*Subject:* ${email.subject}`,
                    });
                    logger.info('📣 Email notification posted to Slack');
                  } catch (err: any) {
                    logger.warn('Failed to post email to Slack', {
                      error: err.message,
                    });
                  }
                }

                // Index for RAG
                await indexEmail(email);

                // Trigger agent (optional but powerful)
                await agentRunner.run(email);

              } catch (msgError: any) {
                logger.error(`Failed to process individual message ${msgRef.message.id}`, { error: msgError.message });
              }
            }
          }
        } catch (error: any) {
          logger.error('Error processing Gmail notification', {
            error: error.message,
          });
        }
      });

      // Start the Shared HTTP Server
      startServer();
      logger.info('✅ Shared HTTP Server started (Webhook + Auth)');
    } else {
      // Even if Gmail is not enabled, we might want to start server for Slack OAuth/Interactive components if needed
      // But here we only used it for Gmail Auth/Webhook.
      // However, Slack Bolt might attach its own routes to expressApp.
      // If config.gmail.clientId is missing, do we still start?
      // Yes, because we refactored Slack to use expressApp too (via ExpressReceiver).
      startServer();
      logger.info('✅ Shared HTTP Server started (Slack Only)');
    }

    // 7. Slack App
    if (config.slack.botToken) {
      logger.info('Starting Slack app...');
      await startSlackApp();
      logger.info('✅ Slack app started');
    }

    // Ready
    logger.info('='.repeat(50));
    logger.info('🚀 Slack AI Assistant v2 is running!');
    logger.info('='.repeat(50));
    logger.info('Features enabled:');
    logger.info(`  • RAG: ${config.rag.enabled ? '✅' : '❌'}`);
    logger.info(
      `  • Memory: ${config.memory.enabled && isMemoryEnabled() ? '✅' : '❌'
      }`
    );
    logger.info(
      `  • MCP: ${isMCPEnabled() ? '✅ ' + getConnectedServers().join(', ') : '❌'
      }`
    );
    logger.info(`  • Task Scheduler: ✅`);
    logger.info(`  • AI Model: ${config.ai.defaultModel}`);
    logger.info('='.repeat(50));
    logger.info('Press Ctrl+C to stop');
  } catch (error: any) {
    logger.error('Failed to start application', { error: error.message });
    process.exit(1);
  }
}

/**
 * Graceful shutdown
 */
async function shutdown(signal: string): Promise<void> {
  logger.info(`\n${signal} received, shutting down gracefully...`);

  try {
    stopServer();

    if (config.slack.botToken) {
      await stopSlackApp();
    }

    await shutdownMCP();

    if (config.rag.enabled) {
      stopIndexer();
    }

    taskScheduler.stop();
    closeDatabase();

    logger.info('✅ Shutdown complete');
    process.exit(0);
  } catch (error: any) {
    logger.error('Shutdown error', { error: error.message });
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', {
    error: error.message,
    stack: error.stack,
  });
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', { reason });
});

// 🚀 Start app
main();
