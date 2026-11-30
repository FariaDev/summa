import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/* O renderer carrega o CodeMirror do Composer (#56) direto de node_modules: o
   import map do index.html resolve os nomes dos pacotes e a CSP só aceita esse
   script inline pelo hash. Trocar uma linha do mapa sem atualizar o hash deixa
   o campo do tutor sem editor. */

const DESK = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = fs.readFileSync(path.join(DESK, 'index.html'), 'utf8');
const IMPORT_MAP = /<script type="importmap">([^<]*)<\/script>/;
const BARE_IMPORT = /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"]([^./'"][^'"]*)['"]/g;

function importMap() {
  const match = IMPORT_MAP.exec(html);
  assert.ok(match, 'index.html tem um <script type="importmap">');
  return match[1];
}

test('a CSP do index.html aceita o import map pelo hash', () => {
  const hash = crypto.createHash('sha256').update(importMap()).digest('base64');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] || '';
  assert.match(csp, new RegExp(`script-src [^;]*'sha256-${hash.replace(/[+/]/g, '\\$&')}'`));
});

test('o import map vem antes de qualquer script de módulo', () => {
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('type="module"'));
});

test('cada pacote importado pelo CodeMirror está no mapa e existe em node_modules', () => {
  const {imports} = JSON.parse(importMap());
  for (const [name, file] of Object.entries(imports)) {
    assert.ok(fs.existsSync(path.join(DESK, file)), `${name} → ${file}`);
    const source = fs.readFileSync(path.join(DESK, file), 'utf8');
    for (const [, dependency] of source.matchAll(BARE_IMPORT))
      assert.ok(imports[dependency], `${file} importa ${dependency}, que falta no import map do index.html`);
  }
});
