// @ts-check
/* Lacunas de comportamento das atividades/peças restantes (RESULTADO-ATIVIDADES-ERROS-FIEL §3):
   A. escopo novo por escopo/`invalidate()` (`desk/activity-host.cjs:40-53,215`;
      chamadores de `invalidate()`: `desk/main.cjs:450`, `desk/tutor-bridge-host.cjs:109-110,141`);
   B. ordem do publish (prévia → medição → guarda → escopo → alvo → normalização;
      `desk/activity-host.cjs:105-136`; `desk/activity-store.cjs:453`) e
      `publishPreview` com `previaId` malformado → `previewMissing` (`:141-148`);
   C. overlay de estado em memória com teto 512 e remoção em falha
      (`desk/activity-store.cjs:314-317,538-539,557-564`) e índice antes de
      id/versão (`:437-440,533-537,550-553`);
   D. `activityColumn` (`desk/activity-host.cjs:183-187`), `piece-inspect`
      (`desk/activity-host.cjs:198-214`) e picks por `normalizeSpec`
      (`desk/activity-piece.cjs:16-26,53-55`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, normalizarSpecAtividade, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {criarMetodosPeca, normalizarPeca} from '../casca-real/peca-shim.mjs';
import {criarLojaAtividadesFake, caminhoEstado, caminhoIndice} from './apoio-loja-atividades-fake.mjs';

const SPEC = {
  title: 'Contador', objective: 'Contar', alternativeMarkdown: 'some',
  html: '<p>1</p>', css: '', js: '',
};
const PECA_OK = {
  kit: 'roteiro', titulo: 'Busca linear', arquivo: 'busca.js', linguagem: 'JavaScript',
  codigo: ['function busca(v, alvo) {', '  for (var i = 0; i < v.length; i++) {', '  }', '}'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); }',
};

function criarMundo({idioma = 'pt-BR', deps = {}, conversa = 'sess-1'} = {}) {
  const estudo = new Map();
  const loja = criarLojaAtividadesFake();
  const documentos = new Map();
  const comandos = [];
  let lerEstadoFalha = false;
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    comandos.push(comando);
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_atividade_doc_gravar') {
      documentos.set(`${args.id}-v${args.versao}`, args.html);
      return null;
    }
    if (comando === 'casca_atividade_loja_ler_state' && lerEstadoFalha) throw new Error('leitura do estado falhou');
    if (comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
    return null;
  };
  const peca = criarMetodosPeca({idioma: () => idioma});
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: conversa, conversationId: conversa}),
    cursoAtual: () => ({id: 'curso-b1'}),
    temaAtual: () => 'light',
    idiomaAtividade: () => idioma,
    montarCorpoPeca: (/** @type {any} */ definicao) => `<div id="mesa-activity-root">${definicao.titulo}</div>`,
    cssRoteiroPeca: () => '',
    agora: () => 1000,
    checkPiece: async (/** @type {any} */ spec, /** @type {any} */ entradas) => peca.verificarRoteiro(spec.peca, entradas || {}),
    ...deps,
  });
  return {
    cartao, estudo, loja, documentos, comandos, peca,
    setLerEstadoFalha: (valor) => { lerEstadoFalha = valor; },
    escopo: () => cartao.capturarEscopoAtividade(),
  };
}

test('estado C: overlay em memória no stateGet/stateSave (em voo, falha de escrita e leitura do disco)', async () => {
  const estudo = new Map();
  const loja = criarLojaAtividadesFake();
  let portao = null;
  let falharEscrita = false;
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_atividade_doc_gravar') return null;
    if (comando === 'casca_atividade_loja_gravar_state') {
      if (portao) await portao.promessa;
      if (falharEscrita) throw new Error('disco cheio');
      return loja.invoke(comando, args);
    }
    if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
    return null;
  };
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: 'sess-1', conversationId: 'sess-1'}),
    cursoAtual: () => ({id: 'curso-b1'}), temaAtual: () => 'light', idiomaAtividade: () => 'pt-BR',
    montarCorpoPeca: () => '<div id="mesa-activity-root"></div>', cssRoteiroPeca: () => '', agora: () => 1000,
  });
  const escopo = await cartao.capturarEscopoAtividade();
  const item = await cartao.publicarAtividadeDaPonte({scopeRef: escopo.scopeRef, spec: SPEC, toolCallId: 'c-overlay'});
  const base = {id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef};

  /* Save em voo (escrita bloqueada) já é visível ao stateGet pelo overlay. */
  let soltar = () => {};
  const promessa = new Promise((resolver) => { soltar = resolver; });
  portao = {promessa};
  const salvando = cartao.metodos.activityStateSave({...base, state: {values: {passo: 7}, attempt: null}});
  await new Promise((resolver) => setTimeout(resolver, 5));
  const durante = await cartao.metodos.activityStateGet(base);
  assert.deepEqual(durante.state, {values: {passo: 7}, attempt: null},
    'stateGet lê o overlay em memória enquanto a escrita está em voo (activity-store.cjs:314-317,538-539)');
  portao = null;
  soltar();
  await salvando;
  assert.deepEqual((await cartao.metodos.activityStateGet(base)).state, {values: {passo: 7}, attempt: null});

  /* O overlay vale sobre o disco (state.json corrompido depois do save). */
  loja.arquivos.set(caminhoEstado('sess-1'), '{corrompido');
  assert.deepEqual((await cartao.metodos.activityStateGet(base)).state, {values: {passo: 7}, attempt: null},
    'stateGet prefere o overlay ao state.json do disco (activity-store.cjs:538-539)');

  /* Falha de escrita remove a entrada do overlay. */
  loja.arquivos.set(caminhoEstado('sess-1'), JSON.stringify({schema: 1, items: {}}));
  falharEscrita = true;
  await assert.rejects(
    cartao.metodos.activityStateSave({...base, state: {values: {passo: 9}, attempt: null}}),
    /disco cheio/,
    'falha de gravação propaga',
  );
  falharEscrita = false;
  const depoisFalha = await cartao.metodos.activityStateGet(base);
  assert.equal(depoisFalha.state, null,
    'falha no stateSave remove a entrada do overlay (activity-store.cjs:560-565)');
});

test('estado C: overlay em memória tem teto 512 (descarta o mais antigo)', async () => {
  const estudo = new Map();
  const loja = criarLojaAtividadesFake();
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    if (comando === 'casca_estudo_ler') return estudo.get(args.nome) ?? null;
    if (comando === 'casca_estudo_gravar') { estudo.set(args.nome, args.texto); return null; }
    if (comando === 'casca_atividade_doc_gravar') return null;
    if (comando === 'casca_atividade_loja_gravar_state') return null; // overlay é a única cópia visível
    if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
    return null;
  };
  let conversa = 'c0';
  const cartao = criarMetodosCartaoAtividades({
    invoke, nucleos, ajudantes,
    sessaoAtual: () => ({sessionId: conversa, conversationId: conversa}),
    cursoAtual: () => ({id: 'curso-b1'}), temaAtual: () => 'light', idiomaAtividade: () => 'pt-BR',
    montarCorpoPeca: () => '<div id="mesa-activity-root"></div>', cssRoteiroPeca: () => '', agora: () => 1000,
  });
  const porConversa = [['c0', 200], ['c1', 200], ['c2', 113]];
  for (const [conv, total] of porConversa) {
    conversa = conv;
    const itens = Array.from({length: total}, (_, i) => ({
      id: `act-${conv}-${String(i).padStart(3, '0')}`, version: 1, hash: `h${i}`,
      title: 'x', objective: 'y', conversationId: conv, generation: 1, kind: 'activity', createdAt: i + 1,
    }));
    loja.semearIndice(conv, itens);
    const escopo = await cartao.metodos.activityScope();
    for (let i = 0; i < total; i += 1) {
      await cartao.metodos.activityStateSave({
        id: itens[i].id, version: 1, hash: itens[i].hash, scopeRef: escopo.scopeRef,
        state: {values: {n: i}, attempt: null},
      });
    }
  }
  conversa = 'c0';
  const escopo0 = await cartao.metodos.activityScope();
  const evicted = await cartao.metodos.activityStateGet({id: 'act-c0-000', version: 1, hash: 'h0', scopeRef: escopo0.scopeRef});
  assert.equal(evicted.state, null, 'com 513 chaves o overlay descarta a mais antiga (activity-store.cjs:559)');
  const kept = await cartao.metodos.activityStateGet({id: 'act-c0-001', version: 1, hash: 'h1', scopeRef: escopo0.scopeRef});
  assert.deepEqual(kept.state, {values: {n: 1}, attempt: null}, 'as 512 mais recentes ficam no overlay');
});

test('estado C: índice é carregado antes de id/versão em read/stateGet/stateSave (activity-store.cjs:437-440,533-537,550-553)', async () => {
  const mundo = criarMundo();
  const escopo = await mundo.escopo();
  mundo.loja.arquivos.set(caminhoIndice('sess-1'), '{indice corrompido');
  await assert.rejects(
    mundo.cartao.metodos.activityRead({id: 'id-invalido', version: 0, scopeRef: escopo.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'CORRUPT'
      && erro.message === 'Arquivo de atividade ilegível: index.json.',
    'read com índice corrompido e id/versão inválidos devolve CORRUPT do índice (não BAD_INPUT)',
  );
  await assert.rejects(
    mundo.cartao.metodos.activityStateGet({id: 'id-invalido', version: 0, hash: 'x', scopeRef: escopo.scopeRef}),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'CORRUPT'
      && erro.message === 'Arquivo de atividade ilegível: index.json.',
    'stateGet com índice corrompido e id/versão inválidos devolve CORRUPT do índice',
  );
  await assert.rejects(
    mundo.cartao.metodos.activityStateSave({
      id: 'id-invalido', version: 0, hash: 'x', scopeRef: escopo.scopeRef, state: {values: {n: 1}},
    }),
    (/** @type {any} */ erro) => erro instanceof Error && erro.code === 'CORRUPT'
      && erro.message === 'Arquivo de atividade ilegível: index.json.',
    'stateSave com índice corrompido e id/versão inválidos devolve CORRUPT do índice',
  );
});

