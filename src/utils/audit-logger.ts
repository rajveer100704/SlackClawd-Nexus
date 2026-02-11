
import { createModuleLogger } from './logger.js';
import fs from 'fs';
import path from 'path';

const logger = createModuleLogger('audit');

export interface AuditEntry {
    timestamp: string;
    traceId: string; // Unique ID for the email/action cycle
    actor: string; // 'Planner', 'Critic', 'AgentRunner', 'Evaluator'
    action: string;
    details: Record<string, any>;
    status: 'SUCCESS' | 'FAILURE' | 'WARNING';
}

export class AuditLogger {
    private logPath: string;

    constructor() {
        const dataDir = path.join(process.cwd(), 'data', 'audit');
        if (!fs.existsSync(dataDir)) {
            fs.mkdirSync(dataDir, { recursive: true });
        }
        // Rotate logs by day
        const date = new Date().toISOString().split('T')[0];
        this.logPath = path.join(dataDir, `audit-${date}.jsonl`);
    }

    public async log(entry: Omit<AuditEntry, 'timestamp'>): Promise<void> {
        const fullEntry: AuditEntry = {
            timestamp: new Date().toISOString(),
            ...entry
        };

        try {
            const line = JSON.stringify(fullEntry) + '\n';
            await fs.promises.appendFile(this.logPath, line, 'utf8');
            logger.debug(`Audit: ${entry.actor} - ${entry.action}`);
        } catch (error: any) {
            logger.error('Failed to write audit log', { error: error.message });
        }
    }
}

export const auditLogger = new AuditLogger();
