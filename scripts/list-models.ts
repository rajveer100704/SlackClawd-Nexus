
import 'dotenv/config';
import { GoogleGenerativeAI } from '@google/generative-ai';

async function main() {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
        console.error('No GEMINI_API_KEY found in .env');
        return;
    }

    console.log('Querying available models...');
    try {
        // Fetch via REST if SDK doesn't have listModels easily exposed or just to be raw
        // Actually SDK has it in recent versions? 
        // Let's use a simple fetch to the API directly to be sure what the key sees.

        const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`;
        const response = await fetch(url);
        const data = await response.json();

        if (data.models) {
            console.log('✅ Available Models:');
            data.models.forEach((m: any) => {
                if (m.name.includes('gemini') || m.name.includes('embedding')) {
                    console.log(m.name.replace('models/', ''));
                }
            });
        } else {
            console.error('❌ Failed to list models:', data);
        }

    } catch (e) {
        console.error('Error:', e);
    }
}

main();
