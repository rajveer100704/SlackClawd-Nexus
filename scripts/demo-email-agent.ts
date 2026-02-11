import 'dotenv/config';
import { agentRunner } from '../src/agents/modules/AgentRunner.js';
import { ParsedEmail } from '../src/channels/gmail/EmailParser.js';
import { gmailAdapter } from '../src/channels/gmail/GmailAdapter.js';
import { createModuleLogger } from '../src/utils/logger.js';

// MOCK: Override sendEmail to just log it, so we don't need real Gmail creds for the demo
gmailAdapter.sendEmail = async (rawBase64: string) => {
    const content = Buffer.from(rawBase64, 'base64url').toString('utf-8');
    const bodyMatch = content.match(/\n\n([\s\S]*)$/); // Simple extraction of body from raw email
    const body = bodyMatch ? bodyMatch[1] : content;

    console.log('\n🚀 [Action] EMAIL SENT (SIMULATED):');
    console.log('-'.repeat(40));
    console.log(body.trim());
    console.log('-'.repeat(40));
    console.log('✅ Reply successfully sent via Gmail API (Mocked)\n');
};

const logger = createModuleLogger('demo-script');

async function main() {
    console.log('='.repeat(50));
    console.log('🤖 STARTING EMAIL AGENT DEMO');
    console.log('='.repeat(50));

    // 1. Simulate an incoming email triggering TOOL_USE for Calendar
    const mockEmail: ParsedEmail = {
        id: 'msg_sched_test',
        threadId: 'thread_sched_123',
        snippet: 'Meeting request',
        historyId: 'hist_999',
        internalDate: Date.now().toString(),
        from: 'vip.client@example.com',
        to: 'bot@example.com',
        subject: 'Quick Sycn',
        body: `
Hi,

Can we schedule a quick sync for tomorrow at 2pm to discuss the project launch?
It should take about 30 minutes.

Thanks.
        `.trim(),
        attachments: []
    };

    console.log(`\n📧 SIMULATED INCOMING EMAIL:`);
    console.log(`From: ${mockEmail.from}`);
    console.log(`Subject: ${mockEmail.subject}`);
    console.log(`Body: \n${mockEmail.body}\n`);
    console.log('-'.repeat(50));

    // 2. Run the Agent
    console.log('\n🧠 AGENT THINKING...\n');

    try {
        await agentRunner.run(mockEmail);

        console.log('\n✅ DEMO COMPLETE');

    } catch (error) {
        console.error('❌ Demo failed:', error);
    }
}

main().catch(console.error);
