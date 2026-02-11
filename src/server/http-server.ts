
import express from 'express';
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { config } from '../config/index.js';
import { createModuleLogger } from '../utils/logger.js';

const logger = createModuleLogger('http-server');

// 1️⃣ There must be ONE Express app
export const expressApp = express();

// 3️⃣ Passport MUST be initialized on the SAME app
expressApp.use(passport.initialize());

// Configure Passport
if (config.gmail.clientId && config.gmail.clientSecret) {
    passport.use(
        new GoogleStrategy(
            {
                clientID: config.gmail.clientId,
                clientSecret: config.gmail.clientSecret,
                callbackURL: config.gmail.redirectUri || '/auth/google/callback',
                scope: ['https://www.googleapis.com/auth/gmail.modify', 'https://www.googleapis.com/auth/pubsub', 'https://www.googleapis.com/auth/userinfo.email'],
            },
            (accessToken: string, refreshToken: string, profile: any, done: (err: any, user?: any) => void) => {
                // In this app, we might just be printing credentials or storing them.
                // For now, we'll pass the tokens through to the callback.
                logger.info('Google OAuth successful', { email: profile.emails?.[0]?.value });
                return done(null, { profile, accessToken, refreshToken });
            }
        )
    );

    // Serialization (required if using sessions, but we might just use it for the callback)
    passport.serializeUser((user: any, done: (err: any, id?: any) => void) => done(null, user));
    passport.deserializeUser((obj: any, done: (err: any, user?: any) => void) => done(null, obj));
} else {
    logger.warn('Google OAuth not configured: Missing Client ID or Secret');
}

// Export a function to start the server AFTER Bolt is attached
let server: any;

export function startServer() {
    const port = config.server.port;
    server = expressApp.listen(port, () => {
        logger.info(`HTTP Server running on port ${port}`);
    });
    return server;
}

export function stopServer() {
    if (server) {
        server.close();
        logger.info('HTTP Server stopped');
    }
}
