// @ts-check
/* O `casca.html` é o que o app carrega; os testes de comportamento avaliam as
   fontes de `casca-real/`. Gerar de novo numa cópia e não mudar um byte é o que
   leva a prova das fontes até ele (no lugar de repetir, arquivo a arquivo, a
   leitura dos `invoke` nos contratos F2–F6a). */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ler = (/** @type {string} */ arquivo) => fs.readFileSync(arquivo, 'utf8').replace(/\r\n/g, '\n');

test('casca.html é o que o gerador produz das fontes atuais', () => {
  const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'casca-em-dia-'));
  try {
    for (const item of ['casca-real', 'scripts', 'casca.html', 'package.json']) {
      fs.cpSync(path.join(RAIZ, item), path.join(copia, item), {recursive: true});
    }
    // As ferramentas do tutor embutidas no shim leem os módulos que moram com o Rust.
    const rust = path.join('src-tauri', 'src');
    fs.mkdirSync(path.join(copia, rust), {recursive: true});
    for (const nome of fs.readdirSync(path.join(RAIZ, rust)).filter((n) => n.endsWith('.mjs'))) {
      fs.copyFileSync(path.join(RAIZ, rust, nome), path.join(copia, rust, nome));
    }
    execFileSync(process.execPath, [path.join(copia, 'scripts/gerar-shim-casca.mjs')], {stdio: 'pipe'});
    assert.ok(ler(path.join(copia, 'casca.html')) === ler(path.join(RAIZ, 'casca.html')),
      'casca.html desatualizado; rode `node scripts/gerar-shim-casca.mjs`');
  } finally {
    fs.rmSync(copia, {recursive: true, force: true});
  }
});
