import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pkgPath = path.resolve(__dirname, '../node_modules/passport-google-oauth20/package.json');

try {
    if (fs.existsSync(pkgPath)) {
        const pkgContent = fs.readFileSync(pkgPath, 'utf8');
        const pkg = JSON.parse(pkgContent);

        if (pkg.main === './lib') {
            pkg.main = './lib/index.js';
            fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2));
            console.log('✅ Fixed passport-google-oauth20 main field');
        } else {
            console.log('ℹ️ passport-google-oauth20 main field already fixed or different:', pkg.main);
        }
    } else {
        console.warn('⚠️ passport-google-oauth20 package.json not found at:', pkgPath);
    }
} catch (error) {
    console.error('❌ Error fixing passport-google-oauth20:', error);
}
