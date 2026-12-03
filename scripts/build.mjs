import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { makeSourceArchive } from './source-archive.mjs';

const root = resolve(import.meta.dirname, '..');
const read = name => readFile(resolve(root, name));
const filenames = ['index.html', 'styles.css', 'app.js', 'hero.js', 'section-motion.js', 'route-data.js', 'route-map.js', 'photo-viewer.js', 'account.js', 'credits.html', 'booking-return.html',
  ...(await readdir(resolve(root, 'public/assets'))).map(file => 'assets/' + file)];
const types = { html:'text/html; charset=utf-8', css:'text/css; charset=utf-8', js:'text/javascript; charset=utf-8', webp:'image/webp' };
const assetSources = await Promise.all(filenames.map(async file => ({
  name:'public/' + file,
  asset:'/' + (file === 'booking-return.html' ? 'booking-return' : file),
  bytes:await read('public/' + file),
  type:types[file.split('.').at(-1)]
})));
const assets = Object.fromEntries(assetSources.map(({asset, type, bytes}) => [
  asset, {type, data:bytes.toString('base64')}
]));
const extraNames = ['README.md', '.gitignore', 'public/tours.js', 'scripts/build.mjs',
  'scripts/source-archive.mjs', 'scripts/preview.mjs', 'worker/index.mjs', 'worker/auth.mjs', 'drizzle/0000_bookings.sql'];
const extraSources = await Promise.all(extraNames.map(async name => ({name, bytes:await read(name)})));
const hostingManifest = '.openai/hosting.json';
try {
  extraSources.push({name:hostingManifest, bytes:await read(hostingManifest)});
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const archive = makeSourceArchive([...assetSources, ...extraSources]);
await mkdir(resolve(root, 'dist/server'), {recursive:true});
await writeFile(resolve(root, 'dist/server/index.js'), [
  await read('public/tours.js'),
  'const siteAssets = ' + JSON.stringify(assets) + ';',
  'const sourceArchive = ' + JSON.stringify(archive) + ';',
  await read('worker/auth.mjs'),
  await read('worker/index.mjs')
].join('\n'));
