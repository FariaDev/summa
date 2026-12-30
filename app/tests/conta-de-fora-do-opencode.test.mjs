// @ts-check
/* O Claude Agent usa a conta do Claude Code: o OpenCode aceita a conexão sem
   conferir. A tela não pode dizer "Conectado" enquanto o Claude não responde.
   As respostas são as do OpenCode 2.6.7 (medidas em 29/12/2026). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {needsModelProof, providerView} from '../casca-real/src/opencode-providers-state.mjs';

const resposta = (/** @type {any} */ status, id = 'claude-agent') => ({data: [{id, name: 'Claude Agent', methods: [{id: 'claude-login', type: 'external', label: 'Claude Agent'}],
  connections: [{type: 'credential', id: 'cred_1', label: 'Claude Agent', method: 'external', ...(status ? {status} : {})}]}]});
const nota = (/** @type {any} */ payload, /** @type {string[]|null} */ modelos = null) => providerView(payload, {withModels: modelos && new Set(modelos)}).others[0].note;

test('o que falta no Claude aparece no lugar de "Conectado"', () => {
  assert.equal(nota(resposta({status: 'needs_auth', message: 'Claude Code is not installed. Install it, then run `claude auth login`.'})), 'claudeMissing');
  assert.equal(nota(resposta({status: 'needs_auth', message: 'Claude Code is not logged in. Run `claude auth login` in a terminal.'})), 'claudeLogin');
  assert.equal(nota(resposta({status: 'needs_auth', message: 'Claude Code process exited with code 1'})), 'claudeLogin');
  assert.equal(nota(resposta({status: 'needs_auth', message: 'x'}, 'outro')), 'outside');
});

test('sem aviso, só é "Conectado" quando há modelo na lista', () => {
  assert.equal(needsModelProof(resposta(null)), true);
  assert.equal(nota(resposta(null), ['opencode']), 'pending');
  assert.equal(nota(resposta(null), ['opencode', 'claude-agent']), '');
  assert.equal(nota(resposta(null), null), '', 'sem a lista de modelos, não inventa problema');
});

test('conta comum não muda nem pede a lista de modelos', () => {
  const chave = {data: [{id: 'groq', name: 'Groq', methods: [{id: 'k', type: 'key', label: 'Key'}], connections: [{type: 'credential', id: 'c', method: 'key'}]}]};
  assert.equal(needsModelProof(chave), false);
  assert.equal(nota(chave, []), '');
});

test('cada aviso tem texto nas duas línguas, e ligado o cartão não manda mais usar o comando do OpenCode', () => {
  for (const lingua of ['pt-BR', 'en']) {
    const textos = JSON.parse(readFileSync(new URL(`../casca-real/src/locales/${lingua}.json`, import.meta.url), 'utf8'));
    for (const n of ['pending', 'claudeMissing', 'claudeLogin', 'outside']) assert.ok(textos[`opencodeProviders.note.${n}`], n);
  }
  assert.match(readFileSync(new URL('../casca-real/src/opencode-providers.mjs', import.meta.url), 'utf8'), /!usable\.length&&chosen\.status==='off'/);
});
