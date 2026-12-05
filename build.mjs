// Bundles every source into one self-contained HTML file.
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const dev = process.argv.includes('--dev');
const r = await esbuild.build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: !dev, write: false, target: 'es2020', legalComments: 'eof', charset: 'utf8', logLevel: 'warning' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/ui/page.html', 'utf8').replace('/*__BUNDLE__*/', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/world-beyond-the-waves.html', html);
// the same page under the name static hosts look for
writeFileSync('dist/index.html', html);
console.log('dist/world-beyond-the-waves.html', (html.length / 1024).toFixed(0) + ' KB');
