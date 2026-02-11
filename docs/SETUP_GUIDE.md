# 🛠️ Setup & Configuration Guide

This guide will help you fix the "missing scope" error and enable optional features like Memory and Gmail integration.

## 🚨 Critical Fix: Slack Scopes

The error `missing_scope: needed: channels:read` occurs because the "Channels: Read" permission is missing.

### Step 1: Update App Manifest
We have created a `manifest.json` file in the root of your project that contains the correct configuration.

1.  Go to [**Slack API Apps Dashboard**](https://api.slack.com/apps).
2.  Click on your app (e.g., "Slack AI Assistant v2").
3.  In the left sidebar, click **"App Manifest"** (under Features).
4.  Click the **"JSON"** tab.
5.  **Copy** the entire content of the `manifest.json` file in your project root.
6.  **Paste** it into the editor on the webpage, replacing existing content.
7.  Click **"Save Changes"**.

### Step 2: Reinstall App
1.  After saving, you will see a banner saying "Your permissions have changed".
2.  Click **"Reinstall to Workspace"**.
3.  Allow the new permissions.

### Step 3: Restart Bot
1.  Stop the current process (Ctrl+C).
2.  Run `npm run dev` again.
3.  Verify the log says: `Found X channels to index` (where X > 0).

---

## 🧠 Optional: Enable Long-Term Memory (mem0)

To enable personalization and memory across conversations:

1.  Get an API Key from [**mem0.ai**](https://app.mem0.ai/).
2.  Open your `.env` file.
3.  Add/Update:
    ```env
    MEMORY_ENABLED=true
    MEM0_API_KEY=m0-xxxxxxxxxxxxxxxxx
    ```
4.  Restart the bot.

---

## 📧 Optional: Gmail Integration

To enable reading and summarizing emails:

1.  **Credentials**: Ensure `credentials.json` is in the `config/` folder (downloaded from Google Cloud Console).
2.  **Tokens**: Run `npm run auth:google` to generate tokens if you haven't already.
3.  **Real-time Updates (Pub/Sub)**:
    *   The error `Resource not found (resource=gmail-events)` means the Pub/Sub topic doesn't exist.
    *   Go to **Google Cloud Console > Pub/Sub > Topics**.
    *   Create a topic named `gmail-events`.
    *   Update `.env`:
        ```env
        GMAIL_TOPIC_NAME=projects/YOUR_PROJECT_ID/topics/gmail-events
        ```
    *   Give `gmail-api-push@system.gserviceaccount.com` permission to publish to this topic.

---

## 🔌 Optional: MCP Tools (GitHub & Notion)

To enable external tools:

1.  **GitHub**:
    *   Generate a Personal Access Token (Classic) with `repo` scope.
    *   Update `.env`: `GITHUB_PERSONAL_ACCESS_TOKEN=ghp_xxxx`
2.  **Notion**:
    *   Create an Integration in Notion.
    *   Update `.env`: `NOTION_API_TOKEN=secret_xxxx`

---

## ✅ Verification
Once configured, you can test in Slack:
- **Test RAG**: "Summarize what we discussed about the login bug."
- **Test Memory**: "My favorite coding language is TypeScript." then "What is my favorite language?"
- **Test Tools**: "Check the status of the 'main' branch in the repo."
