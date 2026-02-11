
import { ParsedEmail } from '../../channels/gmail/EmailParser.js';
import { Buffer } from 'buffer';
import { planner } from './Planner.js';
import { critic } from './Critic.js';
import { evaluator } from './Evaluator.js';
import { executeTool } from '../agent.js';
import { gmailAdapter } from '../../channels/gmail/GmailAdapter.js';
import { createModuleLogger } from '../../utils/logger.js';
import { auditLogger } from '../../utils/audit-logger.js';

const logger = createModuleLogger('agent-runner');

export class AgentRunner {
    public async run(email: ParsedEmail): Promise<void> {
        logger.info(`Running agent for email: ${email.subject}`);

        // 1. Plan
        const plan = await planner.analyze(email);
        await auditLogger.log({
            traceId: email.id,
            actor: 'Planner',
            action: 'Plan Generated',
            details: { intent: plan.intent, confidence: plan.confidence },
            status: 'SUCCESS'
        });

        // 2. Critic
        const critique = await critic.evaluate(email, plan);
        await auditLogger.log({
            traceId: email.id,
            actor: 'Critic',
            action: 'Plan Critiqued',
            details: { approved: critique.approved, score: critique.score, reason: critique.reason },
            status: critique.approved ? 'SUCCESS' : 'WARNING'
        });

        if (!critique.approved) {
            logger.warn(`Plan rejected by Critic`, { reason: critique.reason, score: critique.score });
            return;
        }

        if (plan.confidence < 0.8) {
            logger.info(`Confidence too low (${plan.confidence}) for auto-execution. Attempting draft.`);
            await auditLogger.log({
                traceId: email.id,
                actor: 'AgentRunner',
                action: 'Low Confidence - Draft',
                details: { confidence: plan.confidence },
                status: 'WARNING'
            });

            if (plan.intent === 'REPLY' && plan.proposedAction.draftBody) {
                await this.createDraft(email, plan.proposedAction.draftBody);
                await evaluator.evaluate(email, plan, "Created Draft (Low Confidence)");
            }
            return;
        }

        // 3. Execute High Confidence Action
        logger.info(`Executing Approved Plan (${plan.intent})`);
        await auditLogger.log({
            traceId: email.id,
            actor: 'AgentRunner',
            action: 'Executing Plan',
            details: { intent: plan.intent },
            status: 'SUCCESS'
        });

        let executionResult = "Executed successfully";
        try {
            switch (plan.intent) {
                case 'REPLY':
                    if (plan.proposedAction.draftBody) {
                        await this.sendReply(email, plan.proposedAction.draftBody);
                        executionResult = "Sent Reply";
                    }
                    break;
                case 'ARCHIVE':
                    // await gmailAdapter.archive(email.id); // Implement archive in adapter
                    logger.info('Archiving email (simulation)');
                    executionResult = "Archived Email";
                    break;

                case 'TOOL_USE':
                    if (plan.proposedAction.toolName) {
                        logger.info(`Executing Tool: ${plan.proposedAction.toolName}`);
                        const toolResult = await executeTool(
                            plan.proposedAction.toolName,
                            plan.proposedAction.args || {},
                            {
                                sessionId: 'email_' + email.id,
                                userId: email.from, // Use sender as user ID
                                channelId: null,
                                threadTs: null
                            }
                        );
                        logger.info(`Tool Output: ${toolResult}`);
                        executionResult = `Executed Tool ${plan.proposedAction.toolName}: ${toolResult}`;

                        // Optional: Reply with tool output
                        // if (plan.proposedAction.draftBody) { ... }
                    }
                    break;
                default:
                    logger.info(`No automated action for intent: ${plan.intent}`);
                    executionResult = "No Action Taken";
            }

            // 4. Self-Evaluation
            const evalResult = await evaluator.evaluate(email, plan, executionResult);
            await auditLogger.log({
                traceId: email.id,
                actor: 'Evaluator',
                action: 'Self-Evaluation',
                details: { score: evalResult.score, learned: evalResult.learned_preference },
                status: 'SUCCESS'
            });

        } catch (error: any) {
            logger.error('Execution failed', { error: error.message });
            await auditLogger.log({
                traceId: email.id,
                actor: 'AgentRunner',
                action: 'Execution Error',
                details: { error: error.message },
                status: 'FAILURE'
            });
            await evaluator.evaluate(email, plan, `Execution Failed: ${error.message}`);
        }
    }

    private async sendReply(originalEmail: ParsedEmail, body: string): Promise<void> {
        // Construct raw email
        const subject = originalEmail.subject.startsWith('Re:') ? originalEmail.subject : `Re: ${originalEmail.subject}`;
        const raw = [
            `To: ${originalEmail.from}`,
            `Subject: ${subject}`,
            `In-Reply-To: ${originalEmail.id}`,
            `References: ${originalEmail.id}`,
            '',
            body
        ].join('\n');

        const encoded = Buffer.from(raw).toString('base64url');
        await gmailAdapter.sendEmail(encoded);
    }

    private async createDraft(_originalEmail: ParsedEmail, body: string): Promise<void> {
        logger.info('Creating Draft (Simulation)', { bodySnippet: body.substring(0, 50) });
        // In real impl: call gmail.users.drafts.create
    }
}

export const agentRunner = new AgentRunner();
