
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
    addDocuments,
    search,
    deleteDocuments,
    initializeVectorStore,
    clearAll,
    getDocumentCount,
    Document
} from './vectorstore.js';
import { existsSync, rmSync, mkdirSync } from 'fs';
import { join } from 'path';

// Mock config to use a temp directory for tests
vi.mock('../config/index.js', () => ({
    config: {
        rag: {
            vectorDbPath: './temp-test-db'
        },
        ai: {
            openaiApiKey: 'test-key'
        },
        app: {
            logLevel: 'error'
        }
    }
}));

describe('Vector Store', () => {
    const testDir = './temp-test-db';

    beforeEach(async () => {
        // Ensure clean state
        if (existsSync(testDir)) {
            rmSync(testDir, { recursive: true, force: true });
        }
        mkdirSync(testDir, { recursive: true });
        await initializeVectorStore();
        await clearAll();
    });

    afterEach(() => {
        // Cleanup
        if (existsSync(testDir)) {
            rmSync(testDir, { recursive: true, force: true });
        }
    });

    it('should add and retrieve documents', async () => {
        const doc: Document = {
            id: 'test-doc-1',
            text: 'This is a test document about AI',
            embedding: [0.1, 0.2, 0.3], // Simplified embedding
            metadata: {
                timestamp: new Date().toISOString(),
                channelName: 'general',
                indexedAt: new Date().toISOString()
            }
        };

        await addDocuments([doc]);

        const count = await getDocumentCount();
        expect(count).toBe(1);

        // Search for it (exact match simulation since we mocked cosineSim? No, real cosineSim used)
        // We'll just check if search returns it with same embedding
        const results = await search([0.1, 0.2, 0.3], { limit: 1 });
        expect(results).toHaveLength(1);
        expect(results[0].id).toBe('test-doc-1');
        expect(results[0].text).toBe(doc.text);
    });

    it('should filter results by channel', async () => {
        const docs: Document[] = [
            {
                id: 'doc-general',
                text: 'General content',
                embedding: [1, 0, 0],
                metadata: {
                    timestamp: new Date().toISOString(),
                    channelName: 'general',
                    indexedAt: new Date().toISOString()
                }
            },
            {
                id: 'doc-random',
                text: 'Random content',
                embedding: [1, 0, 0], // Same embedding to ensure score matches
                metadata: {
                    timestamp: new Date().toISOString(),
                    channelName: 'random',
                    indexedAt: new Date().toISOString()
                }
            }
        ];

        await addDocuments(docs);

        // Search restricted to 'general'
        const results = await search([1, 0, 0], { channelName: 'general' });
        expect(results).toHaveLength(1);
        expect(results[0].id).toBe('doc-general');
    });

    it('should delete documents', async () => {
        const doc: Document = {
            id: 'to-delete',
            text: 'Delete me',
            embedding: [0, 0, 0],
            metadata: {
                timestamp: new Date().toISOString(),
                indexedAt: new Date().toISOString()
            }
        };

        await addDocuments([doc]);
        expect(await getDocumentCount()).toBe(1);

        await deleteDocuments(['to-delete']);
        expect(await getDocumentCount()).toBe(0);
    });
});
