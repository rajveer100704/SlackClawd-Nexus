import { google } from "googleapis";
import readline from "readline";

const oauth2Client = new google.auth.OAuth2(
  process.env.GMAIL_CLIENT_ID,
  process.env.GMAIL_CLIENT_SECRET,
  process.env.GMAIL_REDIRECT_URI
);

const authUrl = oauth2Client.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",
  scope: [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/gmail.modify"
  ],
});

console.log("\n🔗 Open this URL in your browser:\n");
console.log(authUrl);

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

rl.question("\n📌 Paste the code from the redirect URL here:\n", async (code) => {
  const { tokens } = await oauth2Client.getToken(code.trim());

  console.log("\n✅ YOUR GMAIL REFRESH TOKEN:\n");
  console.log(tokens.refresh_token);

  rl.close();
});
