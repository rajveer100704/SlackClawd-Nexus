
import fs from 'fs';
import path from 'path';
import { createModuleLogger } from './logger.js';

const logger = createModuleLogger('dataset-logger');

export interface FineTuningExample {
    timestamp: string;
    emailId: string;
    input: string; // The prompt/email context
    output: string; // The agent's plan/action
    score: number; // 1-5
    reasoning: string; // Evaluator's reasoning
}

export class DatasetLogger {
    private filePath: string;

    constructor(filename: string = 'fine_tuning_dataset.jsonl') {
        const dataDir = path.join(process.cwd(), 'data');
        if (!fs.existsSync(dataDir)) {
            fs.mkdirSync(dataDir, { recursive: true });
        }
        this.filePath = path.join(dataDir, filename);
    }

    public async log(example: FineTuningExample): Promise<void> {
        try {
            const line = JSON.stringify(example) + '\n';
            await fs.promises.appendFile(this.filePath, line, 'utf8');
            logger.debug(`Logged fine-tuning example for ${example.emailId}, Score: ${example.score}`);
        } catch (error: any) {
            logger.error('Failed to log dataset example', { error: error.message });
        }
    }
}

export const datasetLogger = new DatasetLogger();
