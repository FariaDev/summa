// @ts-check
/* xournal-e2e: o `opencode serve` real recusa prompt cujo `id` não
   começa com `msg` (HTTP 400 medido na cópia isolada; a fiel cunha o
   id do fio em `opencode-ids.mts` — `wireMessageId`). O porte enviava
   o UUID do renderer (`attemptId`) cru e todo envio real era recusado
   (4 prompts, nenhum aceite, na prova do porte). Aqui a cunhagem
   espelhada e a fiação dos pontos de envio. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {idDoFioDeMensagem} from '../casca-real/tutor-fake.mjs';

test('idDoFioDeMensagem mantém id msg_ válido e cunha msg_ crescente para o resto', () => {
  assert.equal(idDoFioDeMensagem('msg_abc123'), 'msg_abc123');
  const uuid = '123e4567-e89b-12d3-a456-426614174000';
  const cunhado = idDoFioDeMensagem(uuid);
  assert.match(cunhado, /^msg_[0-9a-f]{12}[0-9A-Za-z]{14}$/);
  assert.notEqual(cunhado, uuid);
  const seguinte = idDoFioDeMensagem('');
  assert.match(seguinte, /^msg_[0-9a-f]{12}[0-9A-Za-z]{14}$/);
  assert.ok(seguinte > cunhado, `ids crescem no tempo: ${cunhado} < ${seguinte}`);
  assert.match(idDoFioDeMensagem(undefined), /^msg_/);
  assert.match(idDoFioDeMensagem(42), /^msg_/);
});

test('pontos de envio do porte cunham o id do fio antes do POST /prompt', () => {
  const apoio = fs.readFileSync(new URL('../casca-real/apoio-shim.mjs', import.meta.url), 'utf8');
  assert.match(apoio, /id:\s*idDoFioDeMensagem\(/, 'prompt principal usa id do fio');
  assert.equal((apoio.match(/idDoFioDeMensagem\(/g) || []).length >= 2, true, 'reenvio também usa id do fio');
  assert.match(apoio, /const idInterno = typeof payload\?\.attemptId/, 'runId segue no attemptId interno, não no id do fio; estatísticas usam id novo por aceite (tutor-prompt-host.cjs:125)');
  const lateral = fs.readFileSync(new URL('../casca-real/sidechat-shim.mjs', import.meta.url), 'utf8');
  assert.match(lateral, /idDoFioDeMensagem\(promptId\)/, 'lateral usa id do fio');
  assert.match(lateral, /abrirTurno\(promptId\)/, 'runId lateral segue no promptId interno');
  const shim = fs.readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
  assert.match(shim, /id:\s*idDoFioDeMensagem\(idNovaSessao\(\)\)/, 'tinta do caderno usa id do fio');
});

test('anexos de imagem usam a chave uri que o serve real exige (url vira HTTP 400)', () => {
  for (const [nome, re] of [
    ['apoio-shim.mjs', /\{\s*type: 'file', mime: casamento\[1\], uri: url\s*\}/],
    ['sidechat-shim.mjs', /\{\s*type: 'file', mime: casamento\[1\], uri: url\s*\}/],
    ['shim-boot.mjs', /files: \[\{type: 'file', mime: 'image\/png', uri:/],
  ]) {
    const texto = fs.readFileSync(new URL(`../casca-real/${nome}`, import.meta.url), 'utf8');
    assert.match(texto, re, `${nome} envia files com uri`);
    assert.doesNotMatch(texto, /\{type: 'file', mime: [^}\n]*,\s*url\s*[},]/, `${nome} não envia mais a chave url`);
  }
});
