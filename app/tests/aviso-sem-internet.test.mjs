// @ts-check
/* O aviso de sem internet: liga só com a falha de conexão do tutor, um por vez,
   dispensar cala até a rede voltar, e a chave das Configurações fica guardada. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createConnectionNotice} from '../casca-real/src/connection-notice.mjs';
import {pickContextNotice} from '../casca-real/src/context-notice.mjs';
import {MSG_PROVEDOR_FALHOU, MSG_SERVICO_INALCANCAVEL, cargaDeErroDoTurno} from '../casca-real/tutor-falhas.mjs';
import {normalizarEstadoAoGravar} from '../casca-real/estado-shim.mjs';

/* O erro como o servidor do OpenCode o manda quando o DNS falha. */
const REDE = cargaDeErroDoTurno({message: 'fetch failed', cause: {code: 'EAI_AGAIN', message: 'getaddrinfo EAI_AGAIN exemplo.invalid'}}).mensagem;

test('só a falha de conexão liga o aviso; serviço local parado e erro do provedor não', () => {
  const aviso = createConnectionNotice(() => {});
  for (const outra of [MSG_PROVEDOR_FALHOU, MSG_SERVICO_INALCANCAVEL, 'texto solto', undefined]) {
    assert.equal(aviso.failed(outra), false);
    assert.deepEqual(aviso.notices(), []);
  }
  assert.equal(aviso.failed(REDE), true);
  assert.equal(aviso.notices()[0].id, 'offline');
});

test('dispensar cala as falhas seguintes até o tutor responder', () => {
  let pinturas = 0;
  const aviso = createConnectionNotice(() => { pinturas += 1; });
  aviso.restored();
  assert.equal(pinturas, 0, 'com rede, responder não repinta nada');
  aviso.failed(REDE);
  aviso.notices()[0].actions[0].run();
  assert.equal(aviso.failed(REDE), false);
  assert.deepEqual(aviso.notices(), []);
  aviso.restored();
  assert.equal(aviso.failed(REDE), true, 'queda nova avisa de novo');
  aviso.restored();
  assert.deepEqual(aviso.notices(), []);
});

test('fora do lugar permitido (Livre ou chave desligada) não aparece, e volta com ele', () => {
  let pode = false;
  const aviso = createConnectionNotice(() => {});
  aviso.allowWhen(() => pode);
  assert.equal(aviso.failed(REDE), false);
  assert.deepEqual(aviso.notices(), []);
  pode = true;
  assert.equal(aviso.notices().length, 1);
});

test('um aviso por vez: falha ao salvar vem antes, prova e memória depois', () => {
  const de = (/** @type {string} */ id) => ({id, text: id, actions: []});
  assert.equal(pickContextNotice([de('exam'), de('context'), de('passivity'), de('offline')])?.id, 'offline');
  assert.equal(pickContextNotice([de('offline'), de('desk-save')])?.id, 'desk-save');
});

test('a chave das Configurações fica guardada e nasce ligada', () => {
  assert.equal(normalizarEstadoAoGravar({}, {}).offlineNotice, true);
  assert.equal(normalizarEstadoAoGravar({}, {offlineNotice: false}).offlineNotice, false);
  assert.equal(normalizarEstadoAoGravar({offlineNotice: false}, {}).offlineNotice, false, 'gravar outra coisa não religa');
});
