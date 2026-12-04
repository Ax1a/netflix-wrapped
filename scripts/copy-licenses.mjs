// Copies the font licenses into public/licenses so they ship with the build (plan §3, §6 asset manifest).
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'licenses');
mkdirSync(out, { recursive: true });
const fonts = [
  ['@fontsource/bebas-neue/LICENSE', 'Bebas-Neue-OFL.txt'],
  ['@fontsource-variable/fraunces/LICENSE', 'Fraunces-OFL.txt'],
  ['@fontsource-variable/figtree/LICENSE', 'Figtree-OFL.txt'],
  ['@fontsource/space-mono/LICENSE', 'Space-Mono-OFL.txt'],
];
for (const [src, name] of fonts) {
  try {
    copyFileSync(join(root, 'node_modules', src), join(out, name));
  } catch (e) {
    console.warn(`Could not copy ${src}: ${e.message}`);
  }
}
