
import 'dotenv/config';

console.log('🔧 Applying Polyfills...');
if (typeof (global as any).window === 'undefined') {
    (global as any).window = global;
}

async function runVerification() {
    try {
        console.log('🚀 Starting Verification Script...');

        // Dynamic imports
        const { initializeDatabase, closeDatabase, getOrCreateSession } = await import('../src/memory/database.js');
        const { initializeMemory } = await import('../src/memory-ai/mem0-client.js');
        const { initializeMCP, shutdownMCP } = await import('../src/mcp/client.js');
        const { processMessage, getAllTools } = await import('../src/agents/agent.js');
        const { createModuleLogger } = await import('../src/utils/logger.js');

        const logger = createModuleLogger('verify-agent');

        // 1. Initialize
        console.log('📦 Initializing Database...');
        initializeDatabase();

        console.log('🧠 Initializing Memory...');
        await initializeMemory();

        console.log('🔌 Initializing MCP...');
        await initializeMCP();

        // 2. Create Session
        const sessionId = 'verify-session-' + Date.now();
        const userId = 'U-VERIFY-USER';

        console.log(`📝 Creating session: ${sessionId}`);
        // This inserts the session into DB, satisfying FK constraints
        getOrCreateSession(userId, null, null);
        // Note: getOrCreateSession generates a derived ID usually, but here we might need to rely on its logic
        // OR just manually insert context if getOrCreateSession logic is complex.
        // Let's check getOrCreateSession signature in database.ts
        // It derives ID from inputs. If we want a specific ID, we might need to Hack it or just use what it returns.

        // Actually, looking at database.ts:
        // getOrCreateSession(userId, channelId, threadTs) -> derives ID "dm:UserId" or "channel:ChannelId"
        // My manual context has specific ID. 

        // I should probably use the ID returned by getOrCreateSession OR insert my specific ID manually.
        // Let's insert manually using `db.prepare` if I had access to `db` instance from here, but I don't easily.
        // I will call getOrCreateSession and use the Returned Context.

        const session = getOrCreateSession(userId, null, null);
        console.log(`✅ Session created/found: ${session.id}`);

        const context = {
            sessionId: session.id, // Use the REAL session ID
            userId: userId,
            channelId: null,
            threadTs: null,
            userName: 'VerificationUser'
        };

        // 3. Test Conversation
        const msg1 = "Hi! My favorite color is #FF5733.";
        console.log(`\n🧑 User: ${msg1}`);
        const res1 = await processMessage(msg1, context as any);
        console.log(`🤖 Bot: ${res1.content}`);
        console.log(`   (Memory Used: ${res1.memoryUsed})`);

        // Wait
        console.log('⏳ Waiting 5s for memory sync...');
        await new Promise(r => setTimeout(r, 5000));

        // 4. Test Memory Retrieval
        const msg2 = "What is my favorite color?";
        console.log(`\n🧑 User: ${msg2}`);
        const res2 = await processMessage(msg2, context as any);
        console.log(`🤖 Bot: ${res2.content}`);

        if (res2.content.includes('#FF5733') || res2.content.toLowerCase().includes('orange')) {
            console.log('\n✅ SUCCESS: Memory retrieval worked!');
        } else {
            console.warn('\n⚠️ WARNING: Memory retrieval might have failed.');
        }

        // 5. Test Tools
        const msg3 = "Do you have access to GitHub tools?";
        console.log(`\n🧑 User: ${msg3}`);
        const res3 = await processMessage(msg3, context as any);
        console.log(`🤖 Bot: ${res3.content}`);

        await shutdownMCP();
        closeDatabase();

    } catch (error) {
        console.error('❌ Verification Failed:', error);
        process.exit(1);
    }
}

runVerification();
