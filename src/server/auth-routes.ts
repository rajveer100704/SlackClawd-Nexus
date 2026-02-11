
import express from 'express';
import passport from 'passport';
import { createModuleLogger } from '../utils/logger.js';

const logger = createModuleLogger('auth-routes');
const router = express.Router();

// 1. Redirect to Google
// 4️⃣ OAuth routes MUST be attached BEFORE listen()
// (Routes are attached in http-server.ts or index.ts via this router, which is fine as long as listen() is called after)
router.get('/google',
    passport.authenticate('google', {
        scope: [
            'https://www.googleapis.com/auth/gmail.modify',
            'https://www.googleapis.com/auth/pubsub',
            'https://www.googleapis.com/auth/userinfo.email'
        ],
        accessType: 'offline', // Request refresh token
        prompt: 'consent',     // Force consent to get refresh token
    })
);

// 2. Callback
router.get('/google/callback',
    passport.authenticate('google', {
        failureRedirect: '/auth/error',
        session: false // We might not want sessions if we just want the token
    }),
    (req, res) => {
        // Successful authentication
        const user = req.user as any;
        const tokens = user?.accessToken ? {
            access_token: user.accessToken,
            refresh_token: user.refreshToken, // Might be undefined if not returned
            // Passport strategies treat 'refreshToken' variously. 
            // The Google Strategy returns: (accessToken, refreshToken, profile, done)
            // We passed { profile, accessToken, refreshToken } to done().
        } : {};

        // Display credentials safely
        const html = `
    <h1>Auth Successful!</h1>
    <p>Please update your <code>.env</code> file with the following:</p>
    <pre style="background: #f4f4f4; padding: 15px; border-radius: 5px;">
GMAIL_REFRESH_TOKEN=${user?.refreshToken || 'Not returned (Context: Already granted?)'}
    </pre>
    <p><i>Note: access_token is ephemeral and managed automatically.</i></p>
    <a href="/">Go Home</a>
    `;

        logger.info('Successfully retrieved OAuth tokens via Passport');
        res.send(html);
    }
);

router.get('/error', (req, res) => {
    res.status(500).send('Authentication Failed');
});

// Legacy /install route for backward compatibility (redirects to /google)
router.get('/install', (req, res) => {
    res.redirect('/auth/google');
});

export const authRouter = router;
