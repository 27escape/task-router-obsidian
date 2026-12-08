// Load TaskRouter's real source files in a sandbox and return the named top-level values.
// The core files (src/core) are pure, so they need nothing from Obsidian.
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const o = JSON.parse(fs.readFileSync(new URL('../tools/files.json', import.meta.url), 'utf8'));

/** Run the core source files in one fresh context (each under its own file name) and return the named values. */
export function loadCore(names) {
  const ctx = vm.createContext({ console });
  for (const f of o.core) {
    const url = new URL(`../${f}`, import.meta.url);
    vm.runInContext(fs.readFileSync(url, 'utf8'), ctx, { filename: fileURLToPath(url) });
  }
  return vm.runInContext(`({ ${names.join(', ')} })`, ctx);
}
