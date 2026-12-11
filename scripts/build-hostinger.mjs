import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_HTML_DIR = path.join(ROOT_DIR, 'public_html');
const DOMAINS_CONFIG_PATH = path.join(ROOT_DIR, 'config', 'hostinger-domains.json');

if (!fs.existsSync(DIST_DIR) || !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error('[Hostinger Build] Error: dist/index.html not found. Run vite build first.');
  process.exit(1);
}

// Reset and bind public_html directly from compiled dist/
fs.rmSync(PUBLIC_HTML_DIR, { recursive: true, force: true });
fs.mkdirSync(PUBLIC_HTML_DIR, { recursive: true });
fs.cpSync(DIST_DIR, PUBLIC_HTML_DIR, { recursive: true });

// Write Hostinger Apache/LiteSpeed .htaccess for SPA routing, MIME safety, compression & headers
const htaccessContent = `# SWI Core & CEK Alignment Architecture — Hostinger public_html Configuration (cek.swi-sms.si)
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /

  # Preserve API reverse-proxy / Node.js routes if mounted
  RewriteRule ^api(/.*)?$ - [L]

  # Serve existing files and directories directly
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]

  # SPA fallback to index.html
  RewriteRule ^ index.html [L]
</IfModule>

<IfModule mod_headers.c>
  Header set X-Content-Type-Options "nosniff"
  Header set X-Frame-Options "SAMEORIGIN"
  Header set Referrer-Policy "strict-origin-when-cross-origin"
  Header set X-Hosted-Domain "cek.swi-sms.si"
  <FilesMatch "^(index\\.html|sw\\.js|manifest\\.json)$">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
  </FilesMatch>
  <FilesMatch "\\.(js|css|svg|png|jpg|jpeg|webp|woff2?)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/css application/javascript application/json image/svg+xml
</IfModule>
`;

fs.writeFileSync(path.join(PUBLIC_HTML_DIR, '.htaccess'), htaccessContent, 'utf-8');

const robotsTxt = `User-agent: *
Allow: /

# Canonical Host: https://cek.swi-sms.si/
`;
fs.writeFileSync(path.join(PUBLIC_HTML_DIR, 'robots.txt'), robotsTxt, 'utf-8');
fs.writeFileSync(path.join(DIST_DIR, 'robots.txt'), robotsTxt, 'utf-8');

// Copy regional domain topology into public_html/hostinger-nodes.json for static hosting fallback
if (fs.existsSync(DOMAINS_CONFIG_PATH)) {
  const domainCfg = JSON.parse(fs.readFileSync(DOMAINS_CONFIG_PATH, 'utf-8'));
  const enriched = {
    ...domainCfg,
    primaryDomain: domainCfg.primaryDomain || 'cek.swi-sms.si',
    primaryUrl: domainCfg.primaryUrl || 'https://cek.swi-sms.si',
    builtAtUtc: new Date().toISOString(),
    boundWebRoot: 'public_html',
    spaFallback: '.htaccess'
  };
  fs.writeFileSync(
    path.join(PUBLIC_HTML_DIR, 'hostinger-nodes.json'),
    JSON.stringify(enriched, null, 2),
    'utf-8'
  );
  // Keep dist/ aligned as well
  fs.writeFileSync(
    path.join(DIST_DIR, 'hostinger-nodes.json'),
    JSON.stringify(enriched, null, 2),
    'utf-8'
  );
}

// Build distributable Hostinger archive (swi-hostinger-public_html.zip & .tar.gz) inside dist/
const zipOutPath = path.join(DIST_DIR, 'swi-hostinger-public_html.zip');
const tarOutPath = path.join(DIST_DIR, 'swi-hostinger-public_html.tar.gz');

try {
  execSync(
    `python3 -c "import os, zipfile; root='${PUBLIC_HTML_DIR.replace(/\\/g, '/')}'; out='${zipOutPath.replace(/\\/g, '/')}'; zf=zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED); [zf.write(os.path.join(r,f), os.path.relpath(os.path.join(r,f), root)) for r,_,fs in os.walk(root) for f in fs]; zf.close()"`,
    { stdio: 'pipe' }
  );
} catch {
  // Fallback skipped if python3 not available
}

try {
  execSync(`tar -czf "${tarOutPath}" -C "${PUBLIC_HTML_DIR}" .`, { stdio: 'pipe' });
} catch {
  // Ignore if tar unavailable
}

console.log('[Hostinger Build] Bound public_html/ rebuilt successfully from dist/');
console.log('[Hostinger Build] Generated public_html/.htaccess & public_html/hostinger-nodes.json');
if (fs.existsSync(zipOutPath)) {
  console.log(`[Hostinger Build] Upload archive ready: ${path.relative(ROOT_DIR, zipOutPath)}`);
}
