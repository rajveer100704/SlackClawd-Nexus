
import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../../config/index.js';
import { createModuleLogger } from '../../utils/logger.js';

const logger = createModuleLogger('google-client');

class GoogleClient {
    private auth: OAuth2Client;
    private initialized: boolean = false;
    public gmail: any;
    public calendar: any;
    public drive: any;

    constructor() {
        this.auth = new google.auth.OAuth2(
            config.gmail.clientId,
            config.gmail.clientSecret,
            config.gmail.redirectUri
        );

        if (config.gmail.refreshToken) {
            this.auth.setCredentials({
                refresh_token: config.gmail.refreshToken,
            });
            this.initialized = true;
        } else {
            logger.warn('No Google Refresh Token found. Google integrations will be disabled.');
        }

        // Initialize APIs
        this.gmail = google.gmail({ version: 'v1', auth: this.auth });
        this.calendar = google.calendar({ version: 'v3', auth: this.auth });
        this.drive = google.drive({ version: 'v3', auth: this.auth });
    }

    public getAuth(): OAuth2Client {
        return this.auth;
    }

    public isInitialized(): boolean {
        return this.initialized;
    }
}

export const googleClient = new GoogleClient();
