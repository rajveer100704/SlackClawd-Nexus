
import express from 'express';
import bodyParser from 'body-parser';
import { config } from '../config/index.js';
import { createModuleLogger } from '../utils/logger.js';
import { authRouter } from './auth-routes.js';

const logger = createModuleLogger('webhook-server');



export const webhookRouter = express.Router();

let onNotificationCallback: ((data: any) => Promise<void>) | null = null;

export const webhookService = {
    registerNotificationHandler(handler: (data: any) => Promise<void>): void {
        onNotificationCallback = handler;
    }
};

// Middleware
webhookRouter.use(bodyParser.json());

// Routes
const path = config.server.webhookPath; // e.g. /gmail/webhook

// 1. Webhook Endpoint
webhookRouter.post(path, async (req, res) => {
    logger.debug('Received webhook request', { headers: req.headers });

    // 1. Verification (optional but recommended)
    if (config.gmail.webhookSecret) {
        const token = req.query.token || req.body.token;
        if (token !== config.gmail.webhookSecret) {
            logger.warn('Webhook authentication failed');
            res.status(403).send('Invalid token');
            return;
        }
    }

    // 2. Pub/Sub Payload Decoding
    try {
        const message = req.body.message;
        if (!message || !message.data) {
            logger.warn('Invalid Pub/Sub message format');
            res.status(400).send('Invalid format');
            return;
        }

        const dataBuffer = Buffer.from(message.data, 'base64');
        const dataStr = dataBuffer.toString('utf-8');
        const eventData = JSON.parse(dataStr);

        logger.info('Received Gmail Event', {
            historyId: eventData.historyId,
            emailAddress: eventData.emailAddress
        });

        // 3. Process Notification
        if (onNotificationCallback) {
            // Process asynchronously to return 200 OK quickly to Pub/Sub
            onNotificationCallback(eventData).catch(err => {
                logger.error('Error processing notification', { error: err.message });
            });
        }

        res.status(200).send('OK');

    } catch (error: any) {
        logger.error('Failed to parse webhook payload', { error: error.message });
        res.status(400).send('Parse error');
    }
});

// 2. Root Endpoint (Health/Info)
webhookRouter.get('/', (_req, res) => {
    res.send('AI Email Agent is running. <a href="/auth/google">Login with Google</a>');
});

// 3. Auth Routes (Attached here for backwards compatibility if needed, but better in http-server)
// We will attach authRouter in http-server.ts instead to be cleaner.

