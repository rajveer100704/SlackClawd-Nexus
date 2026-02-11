
import { ParsedEmail } from '../channels/gmail/EmailParser.js';
import { createModuleLogger } from '../utils/logger.js';
import { createEmbedding, preprocessText } from './embeddings.js';
import {
    addDocuments,
    documentExists,
    DocumentMetadata,
    initializeVectorStore
} from './vectorstore.js';

const logger = createModuleLogger('email-indexer');

/**
 * Index a single parsed email.
 */
export async function indexEmail(email: ParsedEmail): Promise<boolean> {
    try {
        await initializeVectorStore();

        // Use body, or snippet if body is empty
        const textToIndex = email.body || email.snippet;
        const processedText = preprocessText(textToIndex);

        if (processedText.length < 10) {
            logger.debug(`Email body too short to index: ${email.id}`);
            return false;
        }

        const docId = `email:${email.id}`;
        if (await documentExists(docId)) {
            logger.debug(`Email already indexed: ${email.id}`);
            return false; // Already indexed
        }

        const embedding = await createEmbedding(processedText);

        const metadata: DocumentMetadata = {
            timestamp: new Date(parseInt(email.internalDate)).toISOString(),
            indexedAt: new Date().toISOString(),

            // Email fields
            emailId: email.id,
            from: email.from,
            subject: email.subject,
            channelName: 'Email', // Virtual channel name
            userName: email.from, // Map sender to userName
            hasAttachments: email.attachments.length > 0
        };

        await addDocuments([{
            id: docId,
            text: processedText,
            embedding,
            metadata,
        }]);

        logger.info(`Indexed email: ${email.subject} (${docId})`);
        return true;
    } catch (error: any) {
        logger.error(`Failed to index email ${email.id}`, { error: error.message });
        return false;
    }
}
