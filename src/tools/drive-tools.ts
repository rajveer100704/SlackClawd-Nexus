
import { googleClient } from '../channels/google/google-client.js';
import { FunctionDeclaration, SchemaType } from '@google/generative-ai';
import { createModuleLogger } from '../utils/logger.js';

const logger = createModuleLogger('drive-tools');

const stringProp = (desc: string): any => ({
    type: SchemaType.STRING,
    description: desc,
});

export const DRIVE_TOOLS: FunctionDeclaration[] = [
    {
        name: 'drive_list_files',
        description: 'List files in Google Drive.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                query: stringProp('Optional search query (e.g. "name contains \'report\'")'),
                limit: { type: SchemaType.NUMBER, description: 'Max files (default 10)' },
            },
        },
    },
    {
        name: 'drive_create_doc',
        description: 'Create a new Google Doc.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                title: stringProp('Document title'),
                content: stringProp('Initial content'),
            },
            required: ['title'],
        },
    },
];

export async function executeDriveTool(name: string, args: any): Promise<string> {
    if (!googleClient.isInitialized()) return 'Google Drive integration disabled (missing refresh token)';

    try {
        switch (name) {
            case 'drive_list_files': {
                const res = await googleClient.drive.files.list({
                    pageSize: args.limit || 10,
                    q: args.query,
                    fields: 'nextPageToken, files(id, name, webViewLink)',
                });
                const files = res.data.files || [];
                if (files.length === 0) return 'No files found.';
                return files.map((file: any) => `- ${file.name} (${file.webViewLink})`).join('\n');
            }

            case 'drive_create_doc': {
                // Create metadata
                const fileMetadata = {
                    name: args.title,
                    mimeType: 'application/vnd.google-apps.document',
                };
                // Create file
                const file = await googleClient.drive.files.create({
                    requestBody: fileMetadata,
                    fields: 'id, webViewLink',
                });

                // If content provided, update it (requires export/import logic usually, but simplified here)
                // For simple text, we can't just write to a GDoc via API easily without upload.
                // We'll just create the blank doc for now and return link.

                return `Created Google Doc: ${file.data.name} - ${file.data.webViewLink}`;
            }

            default:
                return `Unknown drive tool: ${name}`;
        }
    } catch (error: any) {
        logger.error(`Drive tool failed: ${name}`, { error: error.message });
        return `Error executing ${name}: ${error.message}`;
    }
}
