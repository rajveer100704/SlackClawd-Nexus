
import 'dotenv/config';
import { GoogleGenerativeAI } from '@google/generative-ai';

async function verifyGemini() {
    try {
        console.log('Testing Gemini API...');
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) throw new Error('GEMINI_API_KEY not found');
        console.log('API Key detected (starts with):', apiKey.substring(0, 5));

        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash-lite-001' });

        console.log('Generating content...');
        const result = await model.generateContent('Say hello');
        console.log('Response:', result.response.text());
        console.log('✅ Gemini API works!');
    } catch (error: any) {
        console.error('❌ Gemini Failed:', error.message);
        if (error.response) {
            console.error('Details:', JSON.stringify(error.response, null, 2));
        }
    }
}

verifyGemini();
