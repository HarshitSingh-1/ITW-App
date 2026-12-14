const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WWW_DIR = path.join(ROOT, 'www');

// Only clean app runtime files get packaged into the APK
const APP_FILES = [
    'index.html',
    'login.html',
    'onboarding.html',
    'wallet.html',
    'history.html',
    'admin.html',
    'scanner.html',
    'app.js',
    'certificate.js',
    'style.css'
];

// Map remote CDN scripts to local bundled vendor files for offline APK resilience
const CDN_TO_LOCAL = {
    'https://cdn.tailwindcss.com': 'vendor/tailwindcss.js',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2': 'vendor/supabase.js',
    'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js': 'vendor/qrcode.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js': 'vendor/html2canvas.min.js',
    'https://unpkg.com/html5-qrcode': 'vendor/html5-qrcode.min.js',
    'https://cdn.jsdelivr.net/npm/chart.js': 'vendor/chart.umd.min.js'
};

function cleanDir(dir) {
    if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
    }
    fs.mkdirSync(dir, { recursive: true });
}

function copyDir(src, dest) {
    if (!fs.existsSync(src)) return;
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, entry.name);
        const d = path.join(dest, entry.name);
        if (entry.isDirectory()) {
            copyDir(s, d);
        } else {
            fs.copyFileSync(s, d);
        }
    }
}

cleanDir(WWW_DIR);

for (const file of APP_FILES) {
    const srcPath = path.join(ROOT, file);
    const destPath = path.join(WWW_DIR, file);
    if (!fs.existsSync(srcPath)) {
        console.warn(`Skipping missing file: ${file}`);
        continue;
    }

    if (file.endsWith('.html')) {
        let html = fs.readFileSync(srcPath, 'utf8');
        for (const [cdnUrl, localPath] of Object.entries(CDN_TO_LOCAL)) {
            html = html.split(cdnUrl).join(localPath);
        }
        fs.writeFileSync(destPath, html, 'utf8');
    } else {
        fs.copyFileSync(srcPath, destPath);
    }
}

// Copy bundled vendor scripts into www/vendor
copyDir(path.join(ROOT, 'vendor'), path.join(WWW_DIR, 'vendor'));

console.log(`Built clean mobile web bundle at ${WWW_DIR}`);
