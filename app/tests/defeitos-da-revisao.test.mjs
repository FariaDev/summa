// @ts-check
/* Os defeitos achados na revisão de 29/12: cada caso falhava antes do conserto. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {instalarDomRenderer, registrarGanchoNodeModules} from './ajuda-renderer-prova-dom.mjs';

registrarGanchoNodeModules();
instalarDomRenderer();
const g = /** @type {any} */ (globalThis);
g.localStorage ??= {getItem: () => null, setItem() {}, removeItem() {}};

test('Esc com o menu ⋯ aberto fecha o menu e não para o tutor', async () => {
  const {collectEscapeFacts, decideEscape, stopsTutor} = await import('../casca-real/src/escape-policy.mjs');
  const doc = /** @type {any} */ ({querySelector: (/** @type {string} */ s) => (s.startsWith('.row-menu') ? {} : null)});
  const acao = decideEscape(collectEscapeFacts(doc, {busy: true}));
  assert.equal(acao, 'menu');
  assert.equal(stopsTutor(acao), false);
});

test('erro cru do disco vira frase; os outros textos passam como vieram', async () => {
  const {diskErrorText} = await import('../casca-real/src/disk-error.mjs');
  const {t} = await import('../casca-real/src/ui-text.mjs');
  assert.equal(diskErrorText('gravar_atomico: recebido temporário "/x"; esperado rename: No space left on device (os error 28)'), t('err.disk.full'));
  assert.equal(diskErrorText('casca_estudo_ler: leitura de review.json falhou: Permission denied (os error 13)'), t('err.disk.failed'));
  assert.equal(diskErrorText('Não foi possível abrir o Xournal++ (os error 2).'), 'Não foi possível abrir o Xournal++ (os error 2).');
});

test('o nome dado em Sessões vale para a sessão em todo lugar', async () => {
  const {criarBiblioteca} = await import('../casca-real/biblioteca-shim.mjs');
  const arquivo = 'opencode-00000000-0000-4000-8000-000000000001.json', caminho = `/dados/conversations/${arquivo}`;
  let rotulos = /** @type {string|null} */ (null);
  const biblioteca = criarBiblioteca({
    autorizadas: async () => [{session: caminho, courseId: 'calculo', courseName: 'Cálculo', engine: 'opencode', preview: 'oi', title: '', at: 1}],
    lerTextoRotulos: async () => rotulos, gravarTextoRotulos: async (texto) => { rotulos = texto; },
    abrirEntrada: async () => ({}), idioma: () => 'pt-BR',
  });
  assert.deepEqual(await biblioteca.sessionNames(), {});
  const [linha] = await biblioteca.libraryChats();
  await biblioteca.libraryChatUpdate({id: linha.id, patch: {title: 'Limites da P1'}});
  assert.deepEqual(await biblioteca.sessionNames(), {[`conversations/${arquivo}`]: 'Limites da P1'});

  g.window.desk = new Proxy({sessionNames: biblioteca.sessionNames}, {get: (alvo, nome) => /** @type {any} */ (alvo)[nome] ?? (() => Promise.resolve())});
  const {refreshGivenNames, sessionNameOf} = await import('../casca-real/src/session-labels.mjs');
  assert.equal(sessionNameOf({path: caminho, label: '10/10, 13:27 · oi'}), 'oi');
  await refreshGivenNames();
  assert.equal(sessionNameOf({path: caminho, label: '10/10, 13:27 · oi'}), 'Limites da P1');
  assert.equal(sessionNameOf({path: caminho.replace(/\//g, '\\').replace('\\dados', 'C:\\dados'), label: 'oi'}), 'Limites da P1');
});

test('falha ao gravar a conversa é contada, e a do fim do turno vale como definitiva', async () => {
  const {criarTurnoPrincipal} = await import('../casca-real/turno-principal.mjs');
  /** @type {any[]} */
  const vistas = [];
  const turno = criarTurnoPrincipal({
    invoke: async () => { throw Error('No space left on device'); },
    aoGravar: (erro, definitiva) => vistas.push([!!erro, !!definitiva]),
  });
  await turno.aceitar({nomeConversa: 'opencode-00000000-0000-4000-8000-000000000001.json', id: 'u1', fala: {role: 'user', content: []}, turnos: []}).catch(() => {});
  await turno.aoEvento({type: 'agent_settled'})?.catch(() => {});
  await turno.aguardar();
  assert.deepEqual(vistas, [[true, false], [true, true]]);
});
