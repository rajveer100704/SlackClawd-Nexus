import { createModuleLogger } from '../../utils/logger.js';
import { Buffer } from 'buffer';
import pdf from 'pdf-parse';
import { GmailAdapter } from './GmailAdapter.js';

const logger = createModuleLogger('email-parser');

export interface ParsedEmail {
    id: string;
    threadId: string;
    snippet: string;
    historyId: string;
    internalDate: string;
    from: string;
    to: string;
    subject: string;
    body: string; // Plain text preferred, else HTML converted to text
    html?: string;
    attachments: {
        filename: string;
        mimeType: string;
        attachmentId: string;
        size: number;
    }[];
}

export class EmailParser {
    /**
     * Parse a full Gmail Message resource into a logical structure.
     * Optionally fetches and parses PDF attachments if gmailAdapter is provided.
     */
    public async parse(message: any, gmailAdapter?: GmailAdapter): Promise<ParsedEmail> {
        try {
            const headers = message.payload.headers || [];
            const getHeader = (name: string) => headers.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

            const parts = [message.payload];
            let body = '';
            let html = '';
            const attachments: any[] = [];

            // Recursive function to traverse MIME parts
            const traverseParts = (parts: any[]) => {
                if (!parts) return;

                for (const part of parts) {
                    if (part.mimeType === 'text/plain' && part.body?.data) {
                        body += this.decodeBase64(part.body.data);
                    } else if (part.mimeType === 'text/html' && part.body?.data) {
                        html += this.decodeBase64(part.body.data);
                    } else if (part.filename && part.body?.attachmentId) {
                        attachments.push({
                            filename: part.filename,
                            mimeType: part.mimeType,
                            attachmentId: part.body.attachmentId,
                            size: part.body.size,
                        });
                    }

                    if (part.parts) {
                        traverseParts(part.parts);
                    }
                }
            };

            traverseParts(parts);

            // OCR Handling (PDFs)
            if (gmailAdapter && attachments.length > 0) {
                for (const att of attachments) {
                    if (att.mimeType === 'application/pdf' && att.attachmentId) {
                        try {
                            logger.info(`Extracting text from PDF attachment: ${att.filename}`);
                            const base64Data = await gmailAdapter.getAttachment(message.id, att.attachmentId);
                            const buffer = Buffer.from(base64Data, 'base64');
                            const data = await pdf(buffer);

                            if (data.text) {
                                body += `\n\n--- [Attachment: ${att.filename}] ---\n${data.text}\n-----------------------------------\n`;
                            }
                        } catch (err: any) {
                            logger.warn(`Failed to parse PDF ${att.filename}`, { error: err.message });
                        }
                    }
                }
            }

            // Fallback: if no text/plain found, try to strip HTML
            if (!body && html) {
                body = html.replace(/<[^>]*>?/gm, ''); // Simple strip
            }

            return {
                id: message.id,
                threadId: message.threadId,
                snippet: message.snippet,
                historyId: message.historyId,
                internalDate: message.internalDate,
                from: getHeader('from'),
                to: getHeader('to'),
                subject: getHeader('subject'),
                body: body.trim(),
                html: html.trim(),
                attachments,
            };

        } catch (error: any) {
            logger.error('Failed to parse email', { id: message.id, error: error.message });
            throw error;
        }
    }

    private decodeBase64(data: string): string {
        return Buffer.from(data, 'base64url').toString('utf-8');
    }
}

export const emailParser = new EmailParser();
