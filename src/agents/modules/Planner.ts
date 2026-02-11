
import { llmClient, ChatMessage } from '../../llm/LLMClient.js';
import { ParsedEmail } from '../../channels/gmail/EmailParser.js';
import { createModuleLogger } from '../../utils/logger.js';
import { preferenceManager } from './PreferenceManager.js';

import { SLACK_TOOLS } from '../agent.js';
import { CALENDAR_TOOLS } from '../../tools/calendar-tools.js';
import { DRIVE_TOOLS } from '../../tools/drive-tools.js';

const logger = createModuleLogger('planner');

export interface Plan {
    intent: 'REPLY' | 'ARCHIVE' | 'FORWARD' | 'NO_ACTION' | 'TOOL_USE' | 'UNKNOWN';
    reasoning: string;
    confidence: number; // 0.0 to 1.0
    proposedAction: {
        toolName?: string;
        args?: Record<string, any>;
        draftBody?: string; // For replies
    };
}

const PLANNER_SYSTEM_PROMPT = `
You are the Brain of an autonomous Email Agent.
Your job is to analyze incoming emails and create a STRUCTURED PLAN.

You have access to the following tools:
${SLACK_TOOLS.map(t => `- ${t.name}: ${t.description}`).join('\n')}
${CALENDAR_TOOLS.map(t => `- ${t.name}: ${t.description}`).join('\n')}
${DRIVE_TOOLS.map(t => `- ${t.name}: ${t.description}`).join('\n')}
(And potentially more tools for GitHub/Notion via MCP)

Output JSON ONLY with this schema:
{
  "intent": "REPLY" | "ARCHIVE" | "FORWARD" | "NO_ACTION" | "TOOL_USE" | "UNKNOWN",
  "reasoning": "Brief explanation of why...",
  "confidence": 0.0 to 1.0,
  "proposedAction": {
    "toolName": "optional_tool_to_call",
    "args": { ...arguments... },
    "draftBody": "optional response text if replying"
  }
}

RULES:
1. "confidence" must reflect certainty. If unsure, lower it.
2. If it's a newsletter/spam, intent is "ARCHIVE", confidence 0.9+.
3. If it requires a reply, draft a polite body in "draftBody".
4. If the user asks to perform an action (e.g., "Check GitHub", "Schedule meeting", "Create Doc"), use "TOOL_USE" and specify "toolName" and "args".
5. Use "calendar_create_event" for scheduling meetings.
6. Use "drive_create_doc" or "drive_list_files" for file operations.
`;

export class Planner {
    public async analyze(email: ParsedEmail): Promise<Plan> {
        logger.info(`Planning for email: ${email.subject}`);

        // Fetch relevant preferences
        const preferences = await preferenceManager.getRelevantPreferences(email.body + " " + email.subject);
        const prefBlock = preferences.length > 0
            ? `\nUSER PREFERENCES (MUST FOLLOW):\n${preferences.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n`
            : "";

        const systemPrompt = `
${PLANNER_SYSTEM_PROMPT}

CURRENT TIME: ${new Date().toISOString()}

RULES:
1. "confidence" must reflect certainty. If unsure, lower it.
2. If it's a newsletter/spam, intent is "ARCHIVE", confidence 0.9+.
3. If it requires a reply, draft a polite body in "draftBody".
4. If the user asks to perform an action (e.g., "Check GitHub", "Schedule meeting", "Create Doc"), use "TOOL_USE" and specify "toolName" and "args".
5. Use "calendar_create_event" for scheduling meetings.
6. Use "drive_create_doc" or "drive_list_files" for file operations.
7. CRITICAL: For Dates/Times, calculate the exact ISO 8601 string (e.g., "2023-10-27T14:00:00Z") based on the current time provided below. Do NOT use relative terms like "tomorrow".
8. CRITICAL: For "calendar_create_event", ALWAYS include the value of 'email.to' (the bot's email) in the "attendees" list.
`;

        const userMessage = `
Sender: ${email.from}
Subject: ${email.subject}
Body:
${email.body.substring(0, 2000)}... (truncated)

${prefBlock}
`;

        const messages: ChatMessage[] = [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
        ];

        try {
            const response = await llmClient.complete(messages, { jsonMode: true, temperature: 0.1 });
            const plan = JSON.parse(response) as Plan;

            logger.info(`Plan generated`, { intent: plan.intent, confidence: plan.confidence });
            return plan;
        } catch (error: any) {
            logger.error('Planner failed', { error: error.message });
            // Return safe fallback
            return {
                intent: 'UNKNOWN',
                reasoning: 'Planner failed to parse LLM response',
                confidence: 0,
                proposedAction: {}
            };
        }
    }
}

export const planner = new Planner();
