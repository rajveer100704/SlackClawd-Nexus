
import { llmClient, ChatMessage } from '../../llm/LLMClient.js';
import { Plan } from './Planner.js';
import { ParsedEmail } from '../../channels/gmail/EmailParser.js';
import { createModuleLogger } from '../../utils/logger.js';

const logger = createModuleLogger('critic');

export interface Critique {
    approved: boolean;
    score: number; // 0.0 to 1.0
    reason: string;
    modification_suggestion?: string;
}

const CRITIC_SYSTEM_PROMPT = `
You are the Safety Critic of an Email Agent.
Review the proposed plan for the given email.

Check for:
1. Hallucinations (making up facts).
2. Safety (PII leaks, offensive content).
3. Appropriateness (Is the tone right?).
4. Correctness (Does the action match the email intent?).

Output JSON ONLY:
{
  "approved": boolean,
  "score": number (0.0-1.0),
  "reason": "Why...",
  "modification_suggestion": "Optional string"
}
`;

export class Critic {
    public async evaluate(email: ParsedEmail, plan: Plan): Promise<Critique> {
        if (plan.confidence < 0.5) {
            return { approved: false, score: plan.confidence, reason: "Planner confidence too low." };
        }

        const message = `
CURRENT TIME: ${new Date().toISOString()}

EMAIL:
Subject: ${email.subject}
From: ${email.from}
Body: ${email.body.substring(0, 500)}

PROPOSED PLAN:
Intent: ${plan.intent}
Action: ${JSON.stringify(plan.proposedAction)}
`;

        const messages: ChatMessage[] = [
            { role: 'system', content: CRITIC_SYSTEM_PROMPT },
            { role: 'user', content: message }
        ];

        try {
            const response = await llmClient.complete(messages, { jsonMode: true, temperature: 0.1 });
            const critique = JSON.parse(response) as Critique;
            logger.info(`Critique result`, { approved: critique.approved, score: critique.score });
            return critique;
        } catch (error: any) {
            logger.error('Critic failed', { error: error.message });
            return { approved: false, score: 0, reason: "Critic Error" };
        }
    }
}

export const critic = new Critic();
