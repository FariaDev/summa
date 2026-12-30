// @ts-check
/* R9 (revisão geral B.11, P1): "Abrir no quadro" a partir da peça da
   matéria — no porte o `quadroOpenFromCourse` não existia e o `load` do
   renderer fiel resolvia `undefined`. Aqui o caminho real importável:
   cartao de atividades real + sessões livres reais + o abridor novo
   (espelho de `desk/quadro-open-host.cjs`), com invoke em memória.
   Contrato fiel: a peça da matéria ganha cópia ligada na Livre, na aba
   do quadro, com o estado do disco; o pendente do cartão vale sobre o
   disco só nesta abertura; peça ausente devolve o erro fiel. A segunda
   metade sobe o shim-boot inteiro e chama pelo `window.desk` real. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {
  criarMetodosCartaoAtividades, normalizarSpecAtividade, sha256HexTexto,
} from '../casca-real/cartao-atividades-shim.mjs';
import {criarSessoesLivres} from '../casca-real/livre-metodos.mjs';
import {
  criarAbridorQuadro, idChamadaAberturaQuadro, ligarConversaQuadro,
  pendenteDePayloadQuadro, sanitizarLigadasQuadro, ultimoItemQuadro,
} from '../casca-real/quadro-abrir-shim.mjs';
import {criarLojaAtividadesFake} from './apoio-loja-atividades-fake.mjs';

/** Fake nomeado do corpo da peça (o kit roteiro real é do renderer). */
const montarCorpoPecaFalso = (/** @type {any} */ peca) =>
  `<div id="mesa-activity-root">${peca.titulo}</div>`;
/** Fake nomeado do CSS do roteiro. */
const cssRoteiroPecaFalso = () => '';

/** Spec sintética válida com peça, a mesma nos dois lados do R9. */
function specPecaQuadroR9() {
  return {
    title: 'Busca binária',
    objective: 'Achar o passo da busca',
    alternativeMarkdown: 'Busca binária em lista ordenada.',
    html: '', css: '', js: '', katex: false,
    peca: {
      kit: 'roteiro', titulo: 'Busca binária', arquivo: 'busca.mjs',
      linguagem: 'JavaScript', codigo: ['const meio = 0;'], entradas: {},
      roteiro: 'passo 1: comparar o meio.',
    },
  };
}

/** O mundo do R9: invoke em memória + relógio/lugar mutáveis nomeados. */
function criarMundoQuadroR9() {
  const estudo = new Map();
  const loja = criarLojaAtividadesFake();
  const documentos = new Map();
  const relogio = {agoraMs: 1000};
  const lugar = {cursoId: 'curso-b1', sessao: 'conversa-materia-r9'};
  let quadroRegistro = {};
  let sequenciaIdLivre = 0;

  const invokeFalsoQuadro = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    switch (comando) {
      case 'casca_estudo_ler': return estudo.get(args.nome) ?? null;
      case 'casca_estudo_gravar': estudo.set(args.nome, args.texto); return null;
      case 'casca_atividade_doc_gravar':
        documentos.set(`${args.id}-v${args.versao}`, args.html); return null;
      default:
        if (comando && comando.startsWith('casca_atividade_loja_')) return loja.invoke(comando, args);
        throw new Error(`invoke fake sem dono: ${comando}`);
    }
  };

  const cartao = criarMetodosCartaoAtividades({
    invoke: invokeFalsoQuadro, nucleos, ajudantes,
    agora: () => relogio.agoraMs,
    sessaoAtual: () => ({sessionId: lugar.sessao, conversationId: lugar.sessao}),
    cursoAtual: () => ({id: lugar.cursoId, name: 'Curso R9', pastaCurso: ''}),
    temaAtual: () => 'light',
    montarCorpoPeca: montarCorpoPecaFalso, cssRoteiroPeca: cssRoteiroPecaFalso,
    idiomaAtividade: () => 'pt-BR',
    /* `checkPiece` do host fiel (`desk/activity-host.cjs:107-110`): o roteiro
       fake deste mundo não é JS executável; valida como a peça do kit. */
    checkPiece: async () => 1,
    enviarTextoTutor: async () => ({sent: true, streaming: false}),
    gravarNotaCurso: async () => null,
  });

  const livre = criarSessoesLivres({
    gravarEstado: async () => {},
    agoraIso: () => new Date(relogio.agoraMs).toISOString(),
    novoId: () => `sessao-livre-r9-${++sequenciaIdLivre}`,
    novoCaminhoNativo: async (_engine, /** @type {string} */ sessionId) => `free-session:${sessionId}`,
    enginePadrao: () => 'opencode', enginesVisiveis: () => ['opencode'],
    registrarReal: () => {}, registrarChamada: () => {},
  });

  const aoEntrarNaLivreFalso = async (/** @type {any} */ registro) => {
    lugar.cursoId = 'mesa-free';
    lugar.sessao = registro.nativePath;
    livre.hidratar(registro);
  };

  const abridor = criarAbridorQuadro({
    loja: cartao.lojaAtividades,
    livre: {
      listar: () => livre.listar(),
      ligadasDe: (/** @type {string} */ id) => livre.ligadasDe(id),
      vincularSessao: (/** @type {string} */ id, /** @type {any} */ fonte) => livre.vincularSessao(id, fonte),
      criarSessao: async () => {
        const registro = await livre.criarRegistro();
        await aoEntrarNaLivreFalso(registro);
        return registro;
      },
      hidratarSessao: aoEntrarNaLivreFalso,
      esperarMutacao: () => livre.esperarMutacao(),
      comMutacao: (/** @type {string} */ rotulo, /** @type {any} */ fn) => livre.comMutacao(rotulo, fn),
    },
    cursoCorrente: () => ({courseId: lugar.cursoId, session: lugar.sessao}),
    persistir: async () => {},
    dadosIniciais: async () => ({courseId: lugar.cursoId, session: lugar.sessao}),
    quadro: {
      ler: () => quadroRegistro,
      gravar: async (/** @type {any} */ quadro) => { quadroRegistro = quadro; },
    },
    agora: () => relogio.agoraMs,
  });

  /** Publica a peça na matéria com o passo dado, como o tutor fiel faria:
      spec direto da rota `/peca` (`desk/activity-bridge.cjs:216,320`;
      `desk/activity-piece.cjs:16-26`; `desk/activity-host.cjs:105-137`). */
  async function publicarPecaDaMateria(passo) {
    const escopo = await cartao.metodos.activityScope();
    const item = await cartao.publicarAtividadeDaPonte({
      scopeRef: escopo.scopeRef, spec: specPecaQuadroR9(), toolCallId: 'chamada-tutor-r9',
    });
    await cartao.metodos.activityStateSave({
      id: item.id, version: item.version, hash: item.hash, scopeRef: escopo.scopeRef,
      state: {values: {passo, entradas: {}}, attempt: null},
    });
    return item;
  }

  function voltarParaMateria() {
    lugar.cursoId = 'curso-b1';
    lugar.sessao = 'conversa-materia-r9';
  }

  return {cartao, livre, abridor, relogio, lugar, publicarPecaDaMateria, voltarParaMateria,
    quadroRegistro: () => quadroRegistro};
}

/** A mensagem do erro, ou falha se resolveu (para conferir código+texto). */
async function erroDe(/** @type {Promise<any>} */ promessa) {
  try {
    await promessa;
  } catch (erro) {
    return erro;
  }
  assert.fail('esperava rejeição e resolveu');
}

test('R9: helpers fiéis — pendente do payload, chamada, última revisão, ligadas', () => {
  assert.deepEqual(pendenteDePayloadQuadro({state: {values: {passo: 2}}}), {values: {passo: 2}});
  assert.equal(pendenteDePayloadQuadro({}), null);
  assert.equal(pendenteDePayloadQuadro({state: null}), null);
  assert.equal(pendenteDePayloadQuadro({state: [1]}), null);
  assert.equal(pendenteDePayloadQuadro({state: 'x'}), null);
  assert.equal(idChamadaAberturaQuadro('act-a'), 'quadro-open:act-a');
  const itens = [{id: 'a', version: 1}, {id: 'a', version: 3}, {id: 'b', version: 9}];
  assert.equal(ultimoItemQuadro(itens, (item) => item.id === 'a').version, 3);
  assert.equal(ultimoItemQuadro(itens, (item) => item.id === 'z'), null);
  assert.deepEqual(sanitizarLigadasQuadro([{courseId: 'c', session: 's'}, {courseId: '', session: 's'}]),
    [{courseId: 'c', session: 's'}]);
  assert.deepEqual(ligarConversaQuadro([{courseId: 'c', session: 's'}], {courseId: 'c', session: 's'}),
    [{courseId: 'c', session: 's'}]);
});

test('R9: abre a peça da matéria na Livre nova, ligada e na aba, com o passo do disco', async () => {
  const mundo = criarMundoQuadroR9();
  const peca = await mundo.publicarPecaDaMateria(7);
  mundo.relogio.agoraMs = 2000;

  const dados = await mundo.abridor.quadroOpenFromCourse(peca.id);
  assert.equal(dados.courseId, 'mesa-free');

  const copia = (await mundo.cartao.lojaAtividades.listar('free-session:sessao-livre-r9-1'))[0];
  assert.ok(copia, 'a cópia nasceu na conversa da Livre nova');
  assert.equal(copia.toolCallId, `quadro-open:${peca.id}`);
  assert.equal(copia.pieceCallId, `quadro-open:${peca.id}`);
  assert.deepEqual((await mundo.cartao.lojaAtividades.estadoDe(copia)).state,
    {values: {passo: 7, entradas: {}}, attempt: null});

  const registro = mundo.livre.ativo();
  assert.deepEqual(mundo.livre.ligadasDe(registro.id),
    [{courseId: 'curso-b1', session: 'conversa-materia-r9'}]);
  assert.deepEqual(mundo.quadroRegistro()[`free:${registro.id}`], {tabs: [copia.id], open: copia.id});

  /* O renderer fiel reconhece a peça pela lista da sessão livre. */
  const lista = await mundo.cartao.metodos.activityList();
  assert.equal(lista.items.length, 1);
  assert.equal(lista.items[0].pieceCallId, `quadro-open:${peca.id}`);

  /* A matéria fica intacta: mesma peça, mesmo estado. */
  const itensMateria = await mundo.cartao.lojaAtividades.listar('conversa-materia-r9');
  assert.equal(itensMateria.length, 1);
  assert.equal(itensMateria[0].id, peca.id);
  assert.deepEqual((await mundo.cartao.lojaAtividades.estadoDe(itensMateria[0])).state,
    {values: {passo: 7, entradas: {}}, attempt: null});
});

test('R9: o pendente do cartão vale sobre o disco e não vaza para a abertura seguinte', async () => {
  const mundo = criarMundoQuadroR9();
  const peca = await mundo.publicarPecaDaMateria(8);

  mundo.relogio.agoraMs = 2000;
  await mundo.abridor.quadroOpenFromCourse(peca.id, {values: {passo: 9, entradas: {}}, attempt: null});
  const caminhoLivre = mundo.lugar.sessao;
  const copia1 = (await mundo.cartao.lojaAtividades.listar(caminhoLivre))[0];
  assert.equal((await mundo.cartao.lojaAtividades.estadoDe(copia1)).state.values.passo, 9);
  const itemMateria = (await mundo.cartao.lojaAtividades.listar('conversa-materia-r9'))[0];
  assert.equal((await mundo.cartao.lojaAtividades.estadoDe(itemMateria)).state.values.passo, 8);

  /* Sem pendente, o disco mais velho não sobrescreve a cópia mais nova. */
  mundo.voltarParaMateria();
  mundo.relogio.agoraMs = 2500;
  await mundo.abridor.quadroOpenFromCourse(peca.id);
  assert.equal((await mundo.cartao.lojaAtividades.estadoDe(copia1)).state.values.passo, 9);

  /* O pendente não fica guardado: disco mais novo vence na próxima. */
  mundo.voltarParaMateria();
  mundo.relogio.agoraMs = 3000;
  const escopo = await mundo.cartao.metodos.activityScope();
  await mundo.cartao.metodos.activityStateSave({
    id: peca.id, version: peca.version, hash: peca.hash, scopeRef: escopo.scopeRef,
    state: {values: {passo: 20, entradas: {}}, attempt: null},
  });
  mundo.relogio.agoraMs = 4000;
  await mundo.abridor.quadroOpenFromCourse(peca.id);
  assert.equal((await mundo.cartao.lojaAtividades.estadoDe(copia1)).state.values.passo, 20);
});

test('R9: reabrir reusa a Livre ligada e a aba, sem repetir a ligada', async () => {
  const mundo = criarMundoQuadroR9();
  const peca = await mundo.publicarPecaDaMateria(3);
  await mundo.abridor.quadroOpenFromCourse(peca.id);
  const primeira = mundo.livre.ativo().id;

  mundo.voltarParaMateria();
  mundo.relogio.agoraMs = 5000;
  await mundo.abridor.quadroOpenFromCourse(peca.id);
  assert.equal(mundo.livre.ativo().id, primeira);
  assert.equal((await mundo.cartao.lojaAtividades.listar(mundo.lugar.sessao)).length, 1);
  assert.equal(mundo.livre.ligadasDe(primeira).length, 1);
  assert.equal(mundo.quadroRegistro()[`free:${primeira}`].tabs.length, 1);
});

test('R9: erros fiéis — peça ausente, id inválido, já na Livre, pendente inválido e teto', async () => {
  const mundo = criarMundoQuadroR9();
  const peca = await mundo.publicarPecaDaMateria(1);

  const ausente = await erroDe(mundo.abridor.quadroOpenFromCourse('act-ausente'));
  assert.equal(ausente.code, 'MISSING');
  assert.equal(ausente.message, 'A peça act-ausente não está nesta sessão.');

  const invalido = await erroDe(mundo.abridor.quadroOpenFromCourse('../x'));
  assert.equal(invalido.code, 'INVALID');
  assert.equal(invalido.message, 'Peça inválida: recebi "../x"; esperado act-… .');

  const naoTexto = await erroDe(mundo.abridor.quadroOpenFromCourse(42));
  assert.equal(naoTexto.code, 'PRELOAD_PIECE');
  assert.equal(naoTexto.message, 'Peça inválida.');

  const pendenteRuim = await erroDe(mundo.abridor.quadroOpenFromCourse(peca.id, 'x'));
  assert.equal(pendenteRuim.code, 'PRELOAD_STATE');
  assert.equal(pendenteRuim.message, 'Estado da atividade inválido.');

  const pendenteNulo = await erroDe(mundo.abridor.quadroOpenFromCourse(peca.id, null));
  assert.equal(pendenteNulo.code, 'PRELOAD_STATE');

  const pendenteGrande = await erroDe(mundo.abridor.quadroOpenFromCourse(peca.id,
    {values: {texto: 'a'.repeat(17000)}}));
  assert.equal(pendenteGrande.code, 'PRELOAD_STATE_TOO_BIG');
  assert.equal(pendenteGrande.message, 'Estado da atividade acima do limite.');

  await mundo.abridor.quadroOpenFromCourse(peca.id);
  const jaLivre = await erroDe(mundo.abridor.quadroOpenFromCourse(peca.id));
  assert.equal(jaLivre.code, 'NOT_COURSE');
  assert.equal(jaLivre.message, 'Abrir no quadro só vale para uma peça de uma matéria.');
});

/* ---- Segunda metade: o shim-boot sobe e o desk real abre a peça ---- */

const estudoBootR9 = new Map();
const documentosBootR9 = new Map();
const lojaBootR9 = criarLojaAtividadesFake();
const specBootR9 = normalizarSpecAtividade(specPecaQuadroR9());
const hashBootR9 = 'sha256:' + sha256HexTexto(JSON.stringify(specBootR9));
const ID_PECA_BOOT_R9 = 'act-pecar9semente1';
lojaBootR9.semear('sessao-b7', {
  items: [{
    id: ID_PECA_BOOT_R9, version: 1, hash: hashBootR9, conversationId: 'sessao-b7',
    generation: 1, toolCallId: 'chamada-tutor-r9-boot',
    pieceCallId: 'chamada-tutor-r9-boot', createdAt: 1000, spec: specBootR9,
  }],
  states: {
    [`${ID_PECA_BOOT_R9}@1@${hashBootR9}`]: {values: {passo: 8, entradas: {}}, attempt: null, updatedAt: 1000},
  },
});

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__summaB7 = {nucleos, ajudantes};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    switch (comando) {
      case 'casca_config':
        return {dir: '/tmp/casca-teste-r9', estadoJson: null, pdf: null, medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
      case 'casca_pending_ler': return {items: [], attachments: [], pdfs: [], held: false, live: false};
      case 'casca_estudo_ler': return estudoBootR9.get(args.nome) ?? null;
      case 'casca_estudo_gravar': estudoBootR9.set(args.nome, args.texto); return null;
      case 'casca_atividade_doc_gravar':
        documentosBootR9.set(`${args.id}-v${args.versao}`, args.html); return null;
      case 'casca_gravar_estado': return null;
      default:
        if (comando && comando.startsWith('casca_atividade_loja_')) return lojaBootR9.invoke(comando, args);
        return undefined;
    }
  },
};

await import('../casca-real/shim-boot.mjs');
const deskBootR9 = globalThis.window.desk;

test('R9 (boot): desk.quadroOpenFromCourse abre na Livre com o pendente e o quadroOpen da cópia', async () => {
  const dados = await deskBootR9.quadroOpenFromCourse(ID_PECA_BOOT_R9,
    {values: {passo: 9, entradas: {}}, attempt: null});
  assert.equal(dados.courseId, 'mesa-free');
  assert.match(dados.workspace.quadroOpen, /^act-[0-9a-f]+$/);

  const copia = lojaBootR9.todosItens().find((/** @type {any} */ item) => item.id === dados.workspace.quadroOpen);
  assert.ok(copia, 'o workspace.quadroOpen aponta a cópia publicada');
  assert.equal(copia.toolCallId, `quadro-open:${ID_PECA_BOOT_R9}`);
  assert.equal(copia.pieceCallId, `quadro-open:${ID_PECA_BOOT_R9}`);
  const estadosCopia = lojaBootR9.estadoItens(copia.conversationId);
  assert.equal(estadosCopia[`${copia.id}@${copia.version}@${copia.hash}`].state.values.passo, 9,
    'state.json guarda {state,updatedAt} por id@versao@hash (activity-store.cjs:541-542,556)');
  assert.equal(documentosBootR9.has(`${copia.id}-v${copia.version}`), true);

  const fonte = lojaBootR9.todosItens().find((/** @type {any} */ item) => item.id === ID_PECA_BOOT_R9);
  const estadosFonte = lojaBootR9.estadoItens(fonte.conversationId);
  assert.equal(estadosFonte[`${fonte.id}@${fonte.version}@${fonte.hash}`].state.values.passo, 8);
});

test('R9 (boot): já na Livre, o erro fiel sobe em vez de resolver undefined', async () => {
  const erro = await erroDe(deskBootR9.quadroOpenFromCourse(ID_PECA_BOOT_R9));
  assert.equal(erro.message, 'Abrir no quadro só vale para uma peça de uma matéria.');
});
