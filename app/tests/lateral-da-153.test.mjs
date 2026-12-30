// @ts-check
/* Ensaio da troca da 1.5.3 pela versão nova: a migração copia `sidechats/`
   como estava, com o caminho absoluto da pasta antiga
   (`sidechat-store.cjs:143-199`). A conversa principal já abre pelo caminho
   novo, então a lateral dela não era achada e o painel abria uma vazia, sem as
   mensagens nem o rascunho. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {lerLojaLateral} from '../casca-real/loja-lateral.mjs';
import {tratarComandoLateral} from './ajuda-loja-lateral.mjs';

const ANTIGA = '/Users/ana/Library/Application Support/Mesa de Estudos/runtime';
const NOVA = '/Users/ana/Library/Application Support/Summa Nativo';
const U_PRINCIPAL = '22222222-2222-4222-8222-222222222222';
const U_NATIVO = '55555555-5555-4555-8555-555555555555';
const REL = `conversations/opencode-${U_PRINCIPAL}.json`;
const SC = `sc-${U_NATIVO}`;

/** `sidechats/` migrado: descritor e índice com os caminhos da pasta antiga. */
function discoLateral({engine = 'opencode', conversas = [U_PRINCIPAL, U_NATIVO], indice = {}} = {}) {
  const principal = `${ANTIGA}/${REL}`;
  const mapa = new Map([
    [`sidechats/${SC}.json`, JSON.stringify({
      schemaVersion: 1, id: SC, engine, mainSession: principal, courseId: 'Cálculo I', createdAt: 1, updatedAt: 2,
      draft: 'rascunho da lateral', delivery: null, contextDeliveredKey: '',
      messages: [{role: 'user', content: [{type: 'text', text: 'E por partes?'}]}],
      context: {mainSession: principal, refs: [], study: {title: '', xopp: ''}, at: 1, digest: '', key: 'k'},
      claude: `${ANTIGA}/conversations/${engine}-${U_NATIVO}.json`,
    })],
    ['sidechats/index.json', JSON.stringify({version: 1, mapping: {[principal]: SC, ...indice}})],
  ]);
  const antes = JSON.stringify([...mapa]);
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_conversa_ler') return conversas.some((u) => args.nome === `opencode-${u}.json`) ? '{}' : null;
    return tratarComandoLateral(comando, args, {mapa, base: NOVA});
  };
  return {invoke, intacto: () => assert.equal(JSON.stringify([...mapa]), antes, 'ler não regrava')};
}

test('a conversa lateral da 1.5.3 acompanha a conversa principal na pasta nova', async () => {
  const {invoke, intacto} = discoLateral();
  const loja = await lerLojaLateral(invoke, {dirCasca: NOVA});
  assert.equal(loja.mapping[`${NOVA}/${REL}`], SC, 'a principal aberta acha a lateral dela');
  assert.equal(Object.keys(loja.mapping).length, 1, 'sem a chave da pasta antiga');
  const lateral = loja.descriptors[SC];
  assert.equal(lateral.mainSession, `${NOVA}/${REL}`);
  assert.equal(lateral.context.mainSession, `${NOVA}/${REL}`);
  assert.equal(lateral.nativePath, `${NOVA}/conversations/opencode-${U_NATIVO}.json`);
  assert.equal(lateral.draft, 'rascunho da lateral');
  assert.equal(lateral.messages[0].content[0].text, 'E por partes?');
  intacto();
});

test('lateral aberta na versão nova continua a vigente; a antiga fica guardada', async () => {
  const outra = 'sc-66666666-6666-4666-8666-666666666666';
  const loja = await lerLojaLateral(discoLateral({indice: {[`${NOVA}/${REL}`]: outra}}).invoke, {dirCasca: NOVA});
  assert.equal(loja.mapping[`${NOVA}/${REL}`], outra);
  assert.ok(loja.descriptors[SC]);
});

test('sem a conversa na pasta nova, ou de motor antigo, a lateral fica para o leitor legado', async () => {
  for (const opcoes of [{conversas: [U_NATIVO]}, {conversas: [U_PRINCIPAL]}, {engine: 'claude'}]) {
    const loja = await lerLojaLateral(discoLateral(opcoes).invoke, {dirCasca: NOVA});
    assert.deepEqual(loja.descriptors, {}, JSON.stringify(opcoes));
  }
});
