import { googleClient } from '../google/google-client.js';
import { config } from '../../config/index.js';
import { createModuleLogger } from '../../utils/logger.js';

const logger = createModuleLogger('gmail-adapter');

export class GmailAdapter {
    private gmail: any;
    private historyId: string | null = null;

    constructor() {
        this.gmail = googleClient.gmail;
    }

    /**
     * Initialize Gmail connection and start watching for updates.
     */
    public async connect(): Promise<void> {
        try {
            logger.info('Connecting to Gmail...');

            // 1. Verify credentials by getting profile
            const profile = await this.gmail.users.getProfile({ userId: 'me' });
            this.historyId = profile.data.historyId;
            logger.info(`Connected to Gmail. User: ${profile.data.emailAddress}, HistoryId: ${this.historyId}`);

            // 2. Refresh Watch
            await this.refreshWatch();

        } catch (error: any) {
            logger.error('Failed to connect to Gmail', { error: error.message });
            throw error;
        }
    }

    /**
     * Setup/Refresh Gmail Watch (expires every 7 days, good to refresh on startup)
     */
    public async refreshWatch(): Promise<void> {
        if (!config.gmail.topicName) {
            logger.warn('No GMAIL_TOPIC_NAME configured. Skipping watch setup.');
            return;
        }

        try {
            logger.info(`Setting up watch on topic: ${config.gmail.topicName}`);
            const res = await this.gmail.users.watch({
                userId: 'me',
                requestBody: {
                    labelIds: ['INBOX'],
                    topicName: config.gmail.topicName,
                    labelFilterAction: 'include',
                },
            });
            this.historyId = res.data.historyId;
            logger.info(`Gmail Watch active. Expiration: ${new Date(parseInt(res.data.expiration || '0')).toLocaleString()}`);
        } catch (error: any) {
            // CRITICAL FIX: Don't crash if Topic doesn't exist. User might not have set it up yet.
            logger.warn('Failed to setup Gmail watch (Real-time updates disabled). Pub/Sub topic likely missing.', { error: error.message });
            logger.warn('Please create the Pub/Sub topic manually if you want real-time emails.');
            // Do NOT throw error, allow app to start
        }
    }

    public async stopWatch(): Promise<void> {
        try {
            await this.gmail.users.stop({ userId: 'me' });
            logger.info('Gmail Watch stopped');
        } catch (error: any) {
            logger.error('Failed to stop watch', { error: error.message });
        }
    }

    /**
     * Fetch changes since the last known historyId.
     */
    public async getChanges(startHistoryId?: string): Promise<any[]> {
        const startId = startHistoryId || this.historyId;
        if (!startId) {
            logger.warn('No historyId available to fetch changes.');
            return [];
        }

        try {
            const response = await this.gmail.users.history.list({
                userId: 'me',
                startHistoryId: startId,
                historyTypes: ['messageAdded'],
            });

            // Update local historyId to the new one provided in response (or keep old if none)
            if (response.data.historyId) {
                this.historyId = response.data.historyId;
            }

            return response.data.history || [];
        } catch (error: any) {
            logger.error('Failed to fetch history', { error: error.message });
            return [];
        }
    }

    public async getMessage(messageId: string): Promise<any> {
        try {
            const res = await this.gmail.users.messages.get({
                userId: 'me',
                id: messageId,
                format: 'full',
            });
            return res.data;
        } catch (error: any) {
            logger.error(`Failed to get message ${messageId}`, { error: error.message });
            throw error;
        }
    }

    public async getAttachment(messageId: string, attachmentId: string): Promise<string> {
        try {
            const res = await this.gmail.users.messages.attachments.get({
                userId: 'me',
                messageId: messageId,
                id: attachmentId,
            });
            return res.data.data; // Base64url string
        } catch (error: any) {
            logger.error(`Failed to get attachment ${attachmentId}`, { error: error.message });
            throw error;
        }
    }

    public async sendEmail(rawBase64: string): Promise<void> {
        try {
            await this.gmail.users.messages.send({
                userId: 'me',
                requestBody: {
                    raw: rawBase64,
                },
            });
            logger.info('Email sent successfully');
        } catch (error: any) {
            logger.error('Failed to send email', { error: error.message });
            throw error;
        }
    }
}

export const gmailAdapter = new GmailAdapter();
