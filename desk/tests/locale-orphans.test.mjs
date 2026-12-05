/* Texto sem uso: toda chave do pt-BR precisa aparecer no código (rodada 4).

   Chave que nenhuma tela usa vira texto revisado à toa e confunde quem procura
   onde um rótulo aparece. Vale como uso: o nome inteiro em qualquer arquivo
   do desk ou do núcleo Bend; a chave base de um plural (`x.count` cobre
   `x.count.one`); ou um prefixo montado na hora (`'stats.weekday.long.'+n`,
   `` `review.explain.grow.${nota}` ``). Testes e locales não contam. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};

const desk = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SKIP = new Set(['node_modules', 'tests', 'locales', 'artifacts', 'dist', 'out', '.git', '.captura']);
const CODE = /\.(?:mjs|cjs|js|html|bend|ts|json)$/;

function read(dir, out = []) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (entry.isDirectory()) { if (!SKIP.has(entry.name)) read(path.join(dir, entry.name), out); }
    else if (CODE.test(entry.name)) out.push(fs.readFileSync(path.join(dir, entry.name), 'utf8'));
  }
  return out;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('toda chave de texto tem uso no código', () => {
  const core = path.join(desk, '..', 'core');
  const code = [...read(desk), ...(fs.existsSync(core) ? read(core) : [])].join('\n');
  const orphans = Object.keys(ptBR).filter((key) => {
    if (code.includes(key)) return false;
    const base = key.replace(/\.(?:zero|one|two|few|many|other)$/, '');
    if (base !== key && code.includes(base)) return false;
    const parts = key.split('.');
    for (let i = parts.length - 1; i > 0; i--) {
      const prefix = escape(parts.slice(0, i).join('.') + '.');
      if (new RegExp(`${prefix}(?:\\$\\{|['"\`]\\s*[+,)])`).test(code)) return false;
    }
    return true;
  });
  assert.deepEqual(orphans, [], 'chaves sem uso: apague do pt-BR e do en, ou use');
});
