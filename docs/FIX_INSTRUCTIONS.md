# 🛠️ Integration Fix Instructions

Follow these steps to fully enable Memory, MCP, and Gmail features.

## 1. Fix Memory (mem0) 🧠

Your `.env` file is missing the `MEM0_API_KEY`. The log explicitly says it is required.

1.  Open `.env` file.
2.  Add the following line (replace with your actual key):
    ```env
    MEM0_API_KEY=m0-your-actual-api-key-here
    ```
    *(If you don't have one, sign up at [mem0.ai](https://app.mem0.ai/))*

## 2. Fix MCP (GitHub/Notion) 🔌

I have patched the code to fix the `spawn npx ENOENT` error on Windows.

1.  **Verify**: Ensure you have valid tokens in `.env`:
    *   `GITHUB_PERSONAL_ACCESS_TOKEN`
    *   `NOTION_API_TOKEN`
2.  **Restart**: After I finish applying changes, restart the app.

## 3. Fix Gmail Real-Time Updates 📧

The error `Resource not found: gmail-events` means the Google Cloud Pub/Sub topic does not exist.

**You must create this manually:**

1.  Go to [Google Cloud Console > Pub/Sub > Topics](https://console.cloud.google.com/cloudpub/topic/list).
2.  Select your project: `deft-axon-486817-b5` (from your logs).
3.  Click **Create Topic**.
4.  ID: `gmail-events`.
5.  Click **Create**.
6.  **Grant Permission**:
    *   Select the checkbox next to `gmail-events`.
    *   Click **Permissions** (or "Show Info Panel" -> "Add Principal").
    *   Add Principal: `gmail-api-push@system.gserviceaccount.com`
    *   Role: **Pub/Sub Publisher**.
    *   Save.

## Summary Checklist
- [ ] Added `MEM0_API_KEY` to `.env`.
- [ ] Configured `gmail-events` topic in Google Cloud.
- [ ] Restarted app (`npm run dev`).
