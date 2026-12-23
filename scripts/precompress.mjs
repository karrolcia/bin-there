// Stores .br and .gz copies next to each bundle, so the server can send the
// smallest version without compressing it again for every visitor.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/precompress.mjs <dir>');

for (const name of readdirSync(dir).filter((file) => /\.(js|css|svg)$/.test(file))) {
  const path = join(dir, name);
  const source = readFileSync(path);
  const params = { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: source.length };
  writeFileSync(`${path}.br`, brotliCompressSync(source, { params }));
  writeFileSync(`${path}.gz`, gzipSync(source, { level: 9 }));
}
