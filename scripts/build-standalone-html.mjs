import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const distIndexPath = path.join(distDir, 'index.html');
const logoSvgPath = path.join(rootDir, 'public', 'syt-logo.svg');
const outputPath = path.join(rootDir, 'sirdaryo-yuridik-texnikumi.html');

if (!fs.existsSync(distIndexPath)) {
  console.error('dist/index.html topilmadi. Avval "npm run build" buyrug‘ini bajaring.');
  process.exit(1);
}

let html = fs.readFileSync(distIndexPath, 'utf8');

// 1. Convert SVG logo to inline Base64 Data URI
let logoDataUri = '';
if (fs.existsSync(logoSvgPath)) {
  const svgRaw = fs.readFileSync(logoSvgPath, 'utf8');
  logoDataUri = `data:image/svg+xml;base64,${Buffer.from(svgRaw, 'utf8').toString('base64')}`;
}

// 2. Inline all linked CSS stylesheets from dist/assets/
html = html.replace(
  /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
  (match, href) => {
    if (/^https?:\/\//i.test(href)) return match;
    const cleanRel = href.replace(/^\/+/, '');
    const cssPath = path.join(distDir, cleanRel);
    if (!fs.existsSync(cssPath)) return match;
    let cssContent = fs.readFileSync(cssPath, 'utf8');
    if (logoDataUri) {
      cssContent = cssContent.replaceAll('/syt-logo.svg', logoDataUri);
    }
    return `<style>\n${cssContent}\n</style>`;
  }
);

// 3. Inline all bundled JS scripts from dist/assets/
html = html.replace(
  /<script\b[^>]*src=["']([^"']+)["'][^>]*><\/script>/gi,
  (match, src) => {
    if (/^https?:\/\//i.test(src)) return match;
    const cleanRel = src.replace(/^\/+/, '');
    const jsPath = path.join(distDir, cleanRel);
    if (!fs.existsSync(jsPath)) return match;
    let jsContent = fs.readFileSync(jsPath, 'utf8');
    if (logoDataUri) {
      jsContent = jsContent.replaceAll('/syt-logo.svg', logoDataUri);
    }
    // Escape closing script tags inside JS string literals so HTML parser never terminates early
    jsContent = jsContent.replace(/<\/script/gi, '<\\/script');
    return `<script type="module">\n${jsContent}\n</script>`;
  }
);

// 4. Replace remaining /syt-logo.svg references in HTML (favicon, apple-touch-icon)
if (logoDataUri) {
  html = html.replaceAll('/syt-logo.svg', logoDataUri);
}

// 5. Remove modulepreload links if any remain
html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*\/?>\s*/gi, '');

fs.writeFileSync(outputPath, html, 'utf8');

const sizeKb = (fs.statSync(outputPath).size / 1024).toFixed(1);
console.log(`Standalone HTML yaratildi: ${outputPath} (${sizeKb} KB)`);
