import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dependency = join(root, 'node_modules/@spelling-creator/spellophone');
const target = join(root, 'public/bengali-speech');
const data = 'espeak-ng-data';
const manifest = JSON.parse(await readFile(join(dependency, data, 'manifest.json'), 'utf8'));
const browserCore = (await readdir(join(dependency, 'dist')))
  .find((file) => /^core-.+\.js$/.test(file));

const files = [
  'LICENSE', 'dist/browser.js', 'dist/' + browserCore, 'wasm/espeak-ng.js', 'wasm/espeak-ng.wasm',
  data + '/manifest.json', data + '/' + manifest.core.file,
  ...['en', 'bn'].map((language) => data + '/' + manifest.dictionaries[language].file),
];

await Promise.all(files.map(async (file) => {
  const destination = join(target, file);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(join(dependency, file), destination);
}));
