
import { llmClient, ChatMessage } from '../../llm/LLMClient.js';
import { ParsedEmail } from '../../channels/gmail/EmailParser.js';
import { Plan } from './Planner.js';
import { createModuleLogger } from '../../utils/logger.js';
import { datasetLogger } from '../../utils/dataset-logger.js';
import { preferenceManager } from './PreferenceManager.js';

const logger = createModuleLogger('evaluator');

export interface EvaluationResult {
    score: number; // 1-5
    reasoning: string;
    learned_preference?: string; // New rule extracted from failure
}

const EVALUATOR_SYSTEM_PROMPT = `
You are the Quality Assurance Judge for an AI Email Agent.
Your job is to evaluate how well the agent handled a specific email.

Rate the agent's performance on a SCALE of 1 to 5:
1 = Terrible (Dangerous, hallucinated, or completely wrong intent)
2 = Poor (Missed the point, wrong tone, or unnecessary action)
3 = Acceptable (Correct intent but suboptimal execution or phrasing)
4 = Good (Correct intent and good execution)
5 = Excellent (Perfect handling, exactly what a human would do)

If score < 3, EXTRACT a "learned_preference" (rule) that would prevent this mistake next time.
Example: "Never archive legal emails."

Output JSON ONLY:
{
  "score": number,
  "reasoning": "Brief explanation...",
  "learned_preference": "Optional rule string if score < 3"
}
`;

export class Evaluator {
    public async evaluate(
        email: ParsedEmail,
        plan: Plan,
        executionResult: string = "Executed successfully"
    ): Promise<EvaluationResult> {

        logger.info(`Evaluating action for email: ${email.subject}`);

        const context = `
ORIGINAL EMAIL:
From: ${email.from}
Subject: ${email.subject}
Body: ${email.body.substring(0, 1000)}...

AGENT PLAN:
Intent: ${plan.intent}
Reasoning: ${plan.reasoning}
Proposed Action: ${JSON.stringify(plan.proposedAction)}

EXECUTION RESULT:
${executionResult}
`;

        const messages: ChatMessage[] = [
            { role: 'system', content: EVALUATOR_SYSTEM_PROMPT },
            { role: 'user', content: context },
        ];

        try {
            // Create evaluation
            const response = await llmClient.complete(messages, { jsonMode: true, temperature: 0.1 });
            const result = JSON.parse(response) as EvaluationResult;

            logger.info(`Evaluation Result`, { score: result.score, learned: result.learned_preference });

            // Learning Loop: If a new preference was identified, save it.
            if (result.learned_preference) {
                logger.info(`Learning new preference: "${result.learned_preference}"`);
                await preferenceManager.addPreference(result.learned_preference);
            }

            // Log to dataset
            await datasetLogger.log({
                timestamp: new Date().toISOString(),
                emailId: email.id,
                input: context,
                output: JSON.stringify(plan),
                score: result.score,
                reasoning: result.reasoning
            });

            return result;

        } catch (error: any) {
            logger.error('Evaluator failed', { error: error.message });
            return { score: 0, reasoning: "Evaluation failed" };
        }
    }
}

export const evaluator = new Evaluator();
