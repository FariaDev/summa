// @ts-check
/* Regressão do #24: sem OpenCode, a recusa precisa carregar o fio i18n
   `err.opencode.notFound`. O núcleo Bend procura essa chave crua para pintar
   instalar/log/configurações; o texto final continua dependendo do idioma. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {TEXTO_OPENCODE_AUSENTE} from '../casca-real/apoio-shim.mjs';
import tutorStateCore from '../casca-real/src/generated/tutorstate.core.js';
import {createI18n, parseMessage} from '../casca-real/src/i18n.mjs';

const catalogo = (/** @type {string} */ idioma) => JSON.parse(
  fs.readFileSync(new URL(`../casca-real/src/locales/${idioma}.json`, import.meta.url), 'utf8'),
);
const i18n = createI18n({catalogs: {'pt-BR': catalogo('pt-BR'), en: catalogo('en')}});

/** @param {any} lista @returns {any[]} */
function itens(lista) {
  const vistos = [];
  for (let no = lista; no?.$ === 'Con'; no = no.tail) vistos.push(no.head);
  return vistos;
}

/** @param {any} no @returns {any[]} */
function botoes(no) {
  if (!no || typeof no !== 'object') return [];
  const proprio = no.$ === 'ViewEl' && no.tag === 'button' ? [no] : [];
  return [...proprio, ...itens(no.kids).flatMap(botoes)];
}

/** @param {any} botao @param {string} nome @returns {string} */
function atributo(botao, nome) {
  return itens(botao.attrs).find((attr) => attr.name === nome)?.value || '';
}

/** @param {any} no @returns {string} */
function textoVisivel(no) {
  if (no?.$ === 'ViewText') return no.text;
  return itens(no?.kids).map(textoVisivel).join('');
}

/** @param {'pt-BR' | 'en'} idioma @param {string} mensagem @returns {string} */
function traduzir(idioma, mensagem) {
  i18n.setLanguage(idioma);
  return i18n.text(mensagem);
}

test('TEXTO_OPENCODE_AUSENTE é o fio i18n err.opencode.notFound e traduz nos dois idiomas', () => {
  assert.deepEqual(parseMessage(TEXTO_OPENCODE_AUSENTE), {key: 'err.opencode.notFound', args: {}});
  assert.equal(TEXTO_OPENCODE_AUSENTE.includes('err.opencode.notFound'), true);
  assert.equal(traduzir('pt-BR', TEXTO_OPENCODE_AUSENTE), 'O OpenCode não está instalado.');
  assert.equal(traduzir('en', TEXTO_OPENCODE_AUSENTE), 'OpenCode is not installed.');
});

test('tutorstate.core escolhe os 3 botões de OpenCode ausente para o fio i18n', () => {
  assert.equal(tutorStateCore.opencodeMissing(TEXTO_OPENCODE_AUSENTE), true);
  const acoes = botoes(tutorStateCore.errorView(TEXTO_OPENCODE_AUSENTE));
  assert.deepEqual(acoes.map((botao) => atributo(botao, 'id')), [
    'state-opencode-install',
    'state-log',
    'state-tutor-settings',
  ]);
  i18n.setLanguage('pt-BR');
  assert.deepEqual(acoes.map((botao) => i18n.text(textoVisivel(botao))), [
    'Instalar o OpenCode',
    'Ver o log',
    'Configurações do tutor',
  ]);
  i18n.setLanguage('en');
  assert.deepEqual(acoes.map((botao) => i18n.text(textoVisivel(botao))), [
    'Install OpenCode',
    'View the log',
    'Tutor settings',
  ]);
});
