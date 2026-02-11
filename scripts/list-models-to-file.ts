
import 'dotenv/config';
import fs from 'fs';

async function main() {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
        console.error('No GEMINI_API_KEY found in .env');
        return;
    }

    console.log('Querying available models...');
    try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`;
        const response = await fetch(url);
        const data = await response.json();

        if (data.models) {
            const modelNames = data.models
                .map((m: any) => m.name.replace('models/', ''))
                .filter((n: string) => n.includes('gemini'));

            fs.writeFileSync('available_models.txt', modelNames.join('\n'));
            console.log('✅ Models written to available_models.txt');
        } else {
            console.error('❌ Failed to list models:', data);
        }

    } catch (e) {
        console.error('Error:', e);
    }
}

main();
