// ALWAYS load .env first (MOST RELIABLE WITH TSX + WINDOWS)
import "dotenv/config";

import { google } from "googleapis";
import { createServer } from "http";
import open from "open";
import { URL } from "url";

/* -------------------------------------------------
   Read environment variables
------------------------------------------------- */
const CLIENT_ID = process.env.GMAIL_CLIENT_ID;
const CLIENT_SECRET = process.env.GMAIL_CLIENT_SECRET;
const REDIRECT_URI =
  process.env.GMAIL_REDIRECT_URI || "http://localhost:3000/oauth2callback";

/* -------------------------------------------------
   Validate environment variables
------------------------------------------------- */
if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
  console.error("❌ Missing Gmail OAuth environment variables");
  console.error("Required in .env:");
  console.error("  GMAIL_CLIENT_ID");
  console.error("  GMAIL_CLIENT_SECRET");
  console.error("  GMAIL_REDIRECT_URI");
  process.exit(1);
}

/* -------------------------------------------------
   OAuth Client
------------------------------------------------- */
const oauth2Client = new google.auth.OAuth2(
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI
);

/* -------------------------------------------------
   OAuth Scopes (MUST match consent screen)
------------------------------------------------- */
const SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/drive",
];

/* -------------------------------------------------
   Main OAuth Flow
------------------------------------------------- */
async function main() {
  const server = createServer(async (req, res) => {
    try {
      if (!req.url) return;

      if (req.url.startsWith("/oauth2callback")) {
        const fullUrl = new URL(req.url, "http://localhost:3000");
        const code = fullUrl.searchParams.get("code");

        if (!code) {
          res.end("❌ No authorization code found.");
          return;
        }

        console.log("✅ Authorization code received");
        console.log("🔁 Exchanging for tokens...");

        const { tokens } = await oauth2Client.getToken(code);

        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(
          "<h1>Authentication successful</h1><p>You can close this tab.</p>"
        );

        console.log("\n==================================================");
        console.log("🔑 COPY THIS INTO YOUR .env FILE");
        console.log("==================================================");

        if (tokens.refresh_token) {
          console.log(`GMAIL_REFRESH_TOKEN=${tokens.refresh_token}`);
        } else {
          console.warn(
            "⚠️ No refresh token returned.\n" +
              "➡️ Go to https://myaccount.google.com/permissions\n" +
              "➡️ Remove this app\n" +
              "➡️ Run this script again"
          );
        }

        console.log("==================================================\n");

        server.close();
        process.exit(0);
      }
    } catch (err) {
      console.error("❌ OAuth error:", err);
      res.end("Authentication error");
      server.close();
      process.exit(1);
    }
  });

  server.listen(3000, () => {
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: "offline", // REQUIRED
      prompt: "consent",      // FORCE refresh token
      scope: SCOPES,
    });

    console.log("\n🚀 Opening browser for Google authentication...\n");
    console.log(authUrl);
    open(authUrl);
  });
}

main();
