// Syntakssjekk av alle JS-filer + kontroll av at service workeren cachar alle filene appen treng.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
let failures = 0;
const jsFiles = ['js', 'scripts', 'tests'].flatMap((d) => walk(join(root, d))).filter((f) => /\.(m|c)?js$/.test(f)).concat(join(root, 'sw.js'));
for (const f of jsFiles) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { failures++; console.error(`✗ syntaks: ${relative(root, f)}\n${e.stderr}`); }
}
console.log(`Syntaks: ${jsFiles.length - failures}/${jsFiles.length} filer OK`);

const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const assets = [...sw.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean);
const needed = ['js', 'css', 'icons'].flatMap((d) => walk(join(root, d))).map((f) => relative(root, f).split('\\').join('/'))
  .concat(['index.html', 'manifest.webmanifest']);
for (const n of needed) if (!assets.includes(n)) { failures++; console.error(`✗ sw.js manglar ${n} i ASSETS`); }
for (const a of assets) if (!existsSync(join(root, a))) { failures++; console.error(`✗ sw.js viser til fil som ikkje finst: ${a}`); }
const swVersion = sw.match(/const VERSION = '([^']+)'/)?.[1];
const appVersion = readFileSync(join(root, 'js/main.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)?.[1];
if (swVersion !== appVersion) { failures++; console.error(`✗ Versjon i sw.js (${swVersion}) og main.js (${appVersion}) er ulike`); }
console.log(`Service worker: ${assets.length} filer i cache-lista, versjon ${swVersion}`);
console.log(failures ? `\n${failures} feil` : '\nAlt OK');
process.exitCode = failures ? 1 : 0;
