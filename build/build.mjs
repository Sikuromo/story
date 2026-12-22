// Builds the public copy of the site into dist/.
// The readable source stays in this (private) repository; dist/ holds only
// the scrambled code that readers' browsers download.
//
// What goes into dist/: index.html (minified, script obfuscated), sw.js (minified),
// manifest, icons and vendor/ (third-party libraries, copied as they are).
// story.json and assets/ are NOT copied: they live in the public site repository,
// where the writer saves them directly.
import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { minify as minifyHtml } from 'html-minifier-terser';
import { minify as terse } from 'terser';
import JavaScriptObfuscator from 'javascript-obfuscator';

const root = new URL('..', import.meta.url).pathname;
const out = root + 'dist/';

// The page script is wrapped in a function first, so its top-level names become
// local and get scrambled too (the script uses no globals of its own from outside).
const obfuscate = code => JavaScriptObfuscator.obfuscate(`(()=>{\n${code}\n})();`, {
  compact: true,
  target: 'browser',
  renameGlobals: false,
  identifierNamesGenerator: 'hexadecimal',
  stringArray: true,
  stringArrayThreshold: 0.75,
  stringArrayEncoding: ['base64'],
  stringArrayRotate: true,
  stringArrayShuffle: true,
  splitStrings: false,
  // Heavy options (control-flow flattening, dead code, self-defending) are left off:
  // they slow the page down, and the floating-image effects need every frame.
  controlFlowFlattening: false,
  deadCodeInjection: false,
  selfDefending: false,
  unicodeEscapeSequence: false,
  sourceMap: false,
}).getObfuscatedCode();

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

// index.html: minify markup and CSS, then obfuscate the inline script.
let html = await readFile(root + 'index.html', 'utf8');
let scripts = 0;
html = await minifyHtml(html, {
  collapseWhitespace: true,
  conservativeCollapse: true,
  removeComments: true,
  minifyCSS: true,
  minifyJS: (code, inline) => {
    if (inline) return code; // attribute handlers: leave alone
    scripts++;
    return obfuscate(code);
  },
});
if (!scripts) throw new Error('No <script> found in index.html: nothing was obfuscated.');
await writeFile(out + 'index.html', html);

// Service worker: minify and mangle.
const sw = await terse(await readFile(root + 'sw.js', 'utf8'), { compress: true, mangle: true, format: { comments: false } });
await writeFile(out + 'sw.js', sw.code);

for (const f of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png']) await cp(root + f, out + f);
await cp(root + 'vendor', out + 'vendor', { recursive: true });

console.log(`Built dist/ (${scripts} script obfuscated, index.html ${(html.length / 1024).toFixed(0)} KB).`);
