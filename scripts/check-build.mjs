// Mapbox is 1.6 MB. It must load on demand, never as part of the first page.
// A chunking change can undo that without any visible error, so check it.
import { readdirSync, readFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
const entry = html.match(/<script type="module"[^>]+src="\/(assets\/[^"]+)"/)?.[1];
const mapbox = readdirSync('dist/assets').find((file) => /^mapbox-.*\.js$/.test(file));
if (!entry || !mapbox) throw new Error('check-build: entry or mapbox bundle not found');

const importsMapbox = new RegExp(`(?:import|from)\\s*["']\\./${mapbox.replaceAll('.', '\\.')}["']`);
if (html.includes(mapbox) || importsMapbox.test(readFileSync(`dist/${entry}`, 'utf8'))) {
  throw new Error('check-build: the first page loads Mapbox. Check manualChunks in vite.config.ts.');
}
