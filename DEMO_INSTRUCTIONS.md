# 🎥 Live Demo Instructions

Follow these steps to demonstrate the **Slack-ClawdBot** capabilities live.

## 1. Preparation
- Ensure `npm run dev` is running in your terminal.
- Have Slack open and ready.
- Have Notion and GitHub open in your browser to show side-by-side effects.

## 2. Demo Flow

### A. The "Smart" Assistant (Memory)
**Action:** DM the bot in Slack.
**Prompt:** "Hi! My name is [Your Name] and I'm a developer working on the [Project Name] project."
**Response:** Bot acknowledges and saves this to memory.
**Verification:** Ask "What do you know about me?" -> Bot recalls name and project.

### B. Coding Agent (GitHub MCP)
**Action:** Ask the bot to check code.
**Prompt:** "Can you check the `README.md` file in the `VizuaraAILabs/Slack-ClawdBot` repository?"
**Response:** Bot uses `github_get_file_contents` to read the file and summarizes it.
**Wow Factor:** "Now create a new issue in that repo called 'Demo Bug' saying 'This is a test'." -> Bot creates the issue live. Show it on GitHub!

### C. Knowledge Agent (Notion MCP)
**Action:** interacting with knowledge base.
**Prompt:** "Create a new page in my Notion called 'Meeting Notes' with the content 'Discussed verification steps'."
**Response:** Bot creates the page.
**Verification:** Show the new page appears instantly in Notion.

### D. Real-time Email (Gmail)
**Action:** Send an email to your connected Gmail address.
**Subject:** "Urgent: Server Down"
**Result:** Bot instantly posts a notification in your Slack channel (via Pub/Sub).

## 3. Wrap Up
**Prompt:** "Summarize what we just did."
**Response:** Bot uses its context window to explain the actions it took.

---
**Tips:**
- If the bot is slow, explain that it's "thinking" using the Gemini 1.5 Pro model.
- If a tool fails, check the terminal logs for error details.
