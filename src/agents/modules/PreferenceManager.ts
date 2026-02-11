
import { createModuleLogger } from '../../utils/logger.js';
import { createEmbedding } from '../../rag/embeddings.js';
import {
    addDocuments,
    search,
    initializeVectorStore,
    DocumentMetadata
} from '../../rag/vectorstore.js';

const logger = createModuleLogger('preference-manager');

export class PreferenceManager {

    /**
     * Save a new user preference/rule.
     * e.g. "Always decline meetings on Fridays"
     */
    public async addPreference(rule: string): Promise<void> {
        try {
            await initializeVectorStore();

            const embedding = await createEmbedding(rule);
            const id = `pref-${Date.now()}`;

            const metadata: DocumentMetadata = {
                channelName: 'Preferences', // Virtual bucket
                channelId: 'prefs',
                userId: 'user',
                userName: 'User',
                timestamp: new Date().toISOString(),
                messageTs: id,
                from: 'User',
                subject: 'Rule',
                indexedAt: new Date().toISOString()
            };

            await addDocuments([{
                id,
                text: rule,
                embedding,
                metadata
            }]);

            logger.info(`Added new preference: "${rule}"`);
        } catch (error: any) {
            logger.error('Failed to add preference', { error: error.message });
        }
    }

    /**
     * Get relevant preferences for a given context (email text).
     */
    public async getRelevantPreferences(contextText: string, limit: number = 3): Promise<string[]> {
        try {
            await initializeVectorStore();

            const embedding = await createEmbedding(contextText);
            const results = await search(embedding, { limit });

            // Filter for only 'Preferences' channel
            const rules = results
                .filter(doc => doc.metadata.channelName === 'Preferences')
                .map(doc => doc.text);

            logger.debug(`Found ${rules.length} relevant preferences`);
            return rules;
        } catch (error: any) {
            logger.error('Failed to get preferences', { error: error.message });
            return [];
        }
    }
}

export const preferenceManager = new PreferenceManager();
