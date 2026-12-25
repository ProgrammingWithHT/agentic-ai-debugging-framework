/**
 * Puts the Python runtime into public/py, so that the app serves it itself and
 * needs no CDN.
 *
 * Python's standard library normally ships as a zip. Some hosts refuse to serve
 * archives, so it goes out as readable source in one JSON file and the worker
 * packs it again in memory. Modules that a debugging task never needs are left out.
 */
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const from = path.dirname(createRequire(import.meta.url).resolve('pyodide/package.json'));
const to = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'py');
mkdirSync(to, { recursive: true });

const RUNTIME = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'pyodide-lock.json'];
for (const name of RUNTIME) copyFileSync(path.join(from, name), path.join(to, name));

/** Reads every file of a zip archive. */
function unzip(archive) {
  const files = new Map();
  let end = archive.length - 22;
  while (archive.readUInt32LE(end) !== 0x06054b50) end--;
  let at = archive.readUInt32LE(end + 16);
  for (let left = archive.readUInt16LE(end + 10); left > 0; left--) {
    const [method, size] = [archive.readUInt16LE(at + 10), archive.readUInt32LE(at + 20)];
    const [name, extra, comment] = [28, 30, 32].map((offset) => archive.readUInt16LE(at + offset));
    const local = archive.readUInt32LE(at + 42);
    const file = archive.toString('utf8', at + 46, at + 46 + name);
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const packed = archive.subarray(start, start + size);
    if (!file.endsWith('/')) files.set(file, method ? inflateRawSync(packed) : packed);
    at += 46 + name + extra + comment;
  }
  return files;
}

const ENCODINGS = /^encodings\/(__init__|aliases|ascii|cp437|latin_1|raw_unicode_escape|unicode_escape|utf_8|utf_8_sig|utf_16|utf_16_le|utf_16_be|punycode|idna)\.py$/;
const UNUSED =
  /^(_pyrepl|curses|dbm|ensurepip|idlelib|lib2to3|multiprocessing|pydoc_data|sqlite3|test|tkinter|turtledemo|venv|wsgiref|xml|xmlrpc|ctypes)\/|^(_pyio|antigravity|cProfile|doctest|ftplib|imaplib|mailbox|netrc|optparse|pdb|bdb|pickletools|poplib|profile|pstats|pydoc|smtplib|socketserver|tabnanny|telnetlib|this|trace|turtle|webbrowser|zipapp)\.py$/;

const library = {};
for (const [name, bytes] of unzip(readFileSync(path.join(from, 'python_stdlib.zip')))) {
  if (!name.endsWith('.py') || UNUSED.test(name)) continue;
  if (name.startsWith('encodings/') && !ENCODINGS.test(name)) continue;
  library[name] = bytes.toString('utf8');
}
writeFileSync(path.join(to, 'stdlib.json'), JSON.stringify(library));

const size = (name) => statSync(path.join(to, name)).size;
const names = [...RUNTIME, 'stdlib.json'];
writeFileSync(path.join(to, 'sizes.json'), JSON.stringify(Object.fromEntries(names.map((name) => [name, size(name)]))));
const megabytes = names.reduce((sum, name) => sum + size(name), 0) / 1e6;
console.log(`Python runtime ready: ${Object.keys(library).length} library modules, ${megabytes.toFixed(1)} MB in all`);
