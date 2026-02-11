

import Groq from 'groq-sdk';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { config } from '../config/index.js';
import { createModuleLogger } from '../utils/logger.js';

const logger = createModuleLogger('llm-client');

export interface ChatMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

export interface CompletionOptions {
    model?: string;
    temperature?: number;
    jsonMode?: boolean;
}

export class LLMClient {
    private groq?: Groq;
    private genAI?: GoogleGenerativeAI;
    private provider: 'groq' | 'ollama' | 'openai' | 'anthropic' | 'gemini';

    constructor() {
        this.provider = (config.llm.provider as any);

        if (this.provider === 'groq') {
            this.groq = new Groq({ apiKey: config.llm.groqApiKey });
        } else if (this.provider === 'gemini' || config.ai.geminiApiKey) {
            // Auto-fallback/enable if API key is present
            this.genAI = new GoogleGenerativeAI(config.ai.geminiApiKey || '');
            if (!this.provider) {
                // Force provider if not set but key is there
                this.provider = 'gemini';
            }
        }
        // Ollama uses REST API, no SDK needed for simple usage
    }

    public async complete(messages: ChatMessage[], options: CompletionOptions = {}): Promise<string> {
        const model = options.model || config.llm.model;

        // Map common model names if needed
        let targetModel = model;
        if (this.provider === 'gemini' && !model.startsWith('gemini')) {
            targetModel = 'gemini-flash-latest';
        }

        logger.debug(`Calling LLM (${this.provider})`, { model: targetModel, messageCount: messages.length });

        try {
            if (this.provider === 'gemini') {
                return this.completeGemini(messages, targetModel, options);
            } else if (this.provider === 'groq') {
                return this.completeGroq(messages, model, options);
            } else if (this.provider === 'ollama') {
                return this.completeOllama(messages, model, options);
            } else {
                // Fallback to Gemini if available
                if (this.genAI) {
                    return this.completeGemini(messages, 'gemini-flash-latest', options);
                }
                throw new Error(`Provider ${this.provider} not implemented yet or configured in LLMClient`);
            }
        } catch (error: any) {
            logger.error('LLM completion failed', { error: error.message });
            throw error;
        }
    }

    private async completeGemini(messages: ChatMessage[], model: string, options: CompletionOptions): Promise<string> {
        if (!this.genAI) throw new Error('Gemini client not initialized');

        const generativeModel = this.genAI.getGenerativeModel({
            model: model,
            generationConfig: {
                temperature: options.temperature ?? 0.7,
                responseMimeType: options.jsonMode ? 'application/json' : 'text/plain',
            }
        });

        // Convert messages to Gemini format
        // Gemini expects: { role: 'user' | 'model', parts: [{ text: string }] }
        // System prompt is separate in systemInstruction (supported in newer SDKs) but we can prepend it for now or use systemInstruction if we reconstruct.
        // For simplicity with this SDK version, we'll try to use the chat history method.

        const history = messages.slice(0, -1).map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }]
        }));

        const lastMessage = messages[messages.length - 1];
        const msgText = lastMessage.content;

        // Handle system prompt if present (Gemini treats system prompt differently)
        const systemMessage = messages.find(m => m.role === 'system');
        let finalModel = generativeModel;

        if (systemMessage) {
            finalModel = this.genAI.getGenerativeModel({
                model: model,
                systemInstruction: systemMessage.content,
                generationConfig: {
                    temperature: options.temperature ?? 0.7,
                    responseMimeType: options.jsonMode ? 'application/json' : 'text/plain',
                }
            });
            // Remove system message from history to avoid confusion
            const filteredHistory = history.filter((_, idx) => messages[idx].role !== 'system');

            const chat = finalModel.startChat({
                history: filteredHistory
            });
            const result = await chat.sendMessage(msgText);
            return result.response.text();

        } else {
            const chat = finalModel.startChat({
                history: history
            });
            const result = await chat.sendMessage(msgText);
            return result.response.text();
        }
    }

    private async completeGroq(messages: ChatMessage[], model: string, options: CompletionOptions): Promise<string> {
        if (!this.groq) throw new Error('Groq client not initialized');

        const completion = await this.groq.chat.completions.create({
            messages: messages as any[],
            model: model,
            temperature: options.temperature ?? 0.7,
            response_format: options.jsonMode ? { type: 'json_object' } : undefined,
        });

        return completion.choices[0]?.message?.content || '';
    }

    private async completeOllama(messages: ChatMessage[], model: string, options: CompletionOptions): Promise<string> {
        const url = `${config.llm.ollamaBaseUrl}/api/chat`;
        const body = {
            model: model,
            messages: messages,
            stream: false,
            format: options.jsonMode ? 'json' : undefined,
            options: {
                temperature: options.temperature,
            },
        };

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });

        if (!response.ok) {
            throw new Error(`Ollama request failed: ${response.statusText}`);
        }

        const data: any = await response.json();
        return data.message?.content || '';
    }
}

export const llmClient = new LLMClient();
