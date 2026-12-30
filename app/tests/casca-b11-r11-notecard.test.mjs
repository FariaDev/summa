// @ts-check
/* R11 (revisão geral B.11): "Guardar" da nota sugerida girava e não salvava —
   o renderer chama `desk.noteCardSave` (como no preload fiel), mas o porte só
   expunha o nome interno `cardSaveNote`; o Proxy resolvia `undefined`, o
   `apply` do cartão ignorava e nada ia para `Notas/`. Aqui: (a) a fábrica de
   cartões salva pelo nome do renderer, persiste e relê igual em fábrica nova
   sobre o mesmo mundo, com os erros fiéis (id inválido, outra espécie,
   descartada, sem funil de escrita); (b) o `desk` do shim-boot sobe com fake
   de invoke no contrato do Rust e o `noteCardSave` real grava no Caderno
   isolado com o nome saneado da fiel (`Derivadas: regra` →
   `Notas/Derivadas- regra.md`), avança `-2` na colisão e recusa título ruim
   e falta de curso sem marcar o cartão como salvo. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {ajudantes, nucleos} from '../casca-real/nucleos-casca.mjs';
import {criarMetodosCartaoAtividades, sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';
import {gravarCartaoFake} from './apoio-cartoes.mjs';

const AGORA = Date.parse('2026-12-11T12:00:00-03:00');
const idZe = (/** @type {number} */ n) => `card-00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tituloDeRel = (/** @type {string} */ rel) => rel.split('/').pop().replace(/\.md$/i, '');

/* ---- mundo fake da fábrica (mesmo contrato do invocado em casca-estudo) ---- */

function criarMundo() {
  /** @type {Map<string, string>} */
  const estudo = new Map();
  /** @type {Map<string, string>} */
  const notas = new Map();
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args = {}) => {
    switch (comando) {
      case 'casca_estudo_ler': return estudo.get(args.nome) ?? null;
      case 'casca_cartao_gravar': return gravarCartaoFake(estudo, args);
      case 'casca_estudo_gravar': estudo.set(args.nome, args.texto); return null;
      case 'casca_curso_notas_criar': {
        if (notas.has(args.rel)) throw new Error(`NOTA_EXISTE ${args.rel}`);
        notas.set(args.rel, args.conteudo);
        return {title: tituloDeRel(args.rel), rel: args.rel, path: `/isolado/${args.rel}`, mtime: AGORA, revision: 1};
      }
      default: throw new Error(`invoke fake sem dono: ${comando}`);
    }
  };
  return {estudo, notas, invoke};
}

/**
 * @param {ReturnType<typeof criarMundo>} mundo
 * @param {any} [extras]
 */
function depsCartao(mundo, extras = {}) {
  /** @type {string[][]} */
  const chamadasGravacao = [];
  return {
    deps: {
      invoke: mundo.invoke, nucleos, ajudantes,
      agora: () => AGORA,
      sessaoAtual: () => ({sessionId: 'sessao-teste', conversationId: 'sessao-teste'}),
      cursoAtual: () => ({id: 'curso-b1', name: 'Estudo (B.1)'}),
      enviarTextoTutor: async () => ({sent: true, streaming: false}),
      gravarNotaCurso: async (/** @type {string} */ titulo, /** @type {string} */ conteudo) => {
        chamadasGravacao.push([titulo, conteudo]);
        return mundo.invoke('casca_curso_notas_criar', {rel: `Notas/${titulo}.md`, conteudo});
      },
      temaAtual: () => 'light',
      ...extras,
    },
    chamadasGravacao,
  };
}

/* ---- (a) fábrica: salvar, reler igual e erros fiéis ---- */

test('R11 fábrica: noteCardSave (nome do renderer) salva uma vez, persiste e relê igual', async () => {
  const mundo = criarMundo();
  const {deps, chamadasGravacao} = depsCartao(mundo);
  const cartao = criarMetodosCartaoAtividades(deps);
  assert.equal(typeof cartao.metodos.noteCardSave, 'function', 'o nome do renderer existe');
  const {id} = await cartao.mostrarCartaoNota({
    titulo: 'Limites revistos',
    conteudo: '# Limites\n\nRever o teorema do valor intermediário.',
  });
  const salvo = await cartao.metodos.noteCardSave({id});
  assert.equal(salvo.status, 'saved');
  assert.equal(salvo.saved.rel, 'Notas/Limites revistos.md');
  assert.equal(salvo.saved.path, '/isolado/Notas/Limites revistos.md');
  assert.equal(chamadasGravacao.length, 1);
  assert.equal(mundo.notas.get('Notas/Limites revistos.md'), '# Limites\n\nRever o teorema do valor intermediário.');
  /* Fábrica nova sobre o mesmo mundo relê o cartão salvo, igual. */
  const reaberto = criarMetodosCartaoAtividades(depsCartao(mundo).deps);
  const lista = await reaberto.metodos.cardList();
  assert.equal(lista.length, 1);
  assert.equal(lista[0].status, 'saved');
  assert.deepEqual(lista[0].saved, salvo.saved);
  assert.equal(lista[0].content, salvo.content);
  /* Segunda vez: volta o cartão como está, sem gravar de novo. */
  const deNovo = await cartao.metodos.noteCardSave({id});
  assert.equal(deNovo.status, 'saved');
  assert.equal(chamadasGravacao.length, 1);
  assert.equal(mundo.notas.size, 1);
});

test('R11 fábrica: cartão inválido recusa antes de gravar (id, inexistente, outra espécie)', async () => {
  const mundo = criarMundo();
  const {deps, chamadasGravacao} = depsCartao(mundo);
  const cartao = criarMetodosCartaoAtividades(deps);
  await assert.rejects(cartao.metodos.noteCardSave({id: 'abc'}), /esperado card-<uuid>/);
  await assert.rejects(cartao.metodos.noteCardSave({id: ''}), /esperado card-<uuid>/);
  await assert.rejects(cartao.metodos.noteCardSave({}), /esperado card-<uuid>/);
  await assert.rejects(cartao.metodos.noteCardSave({id: idZe(99)}), /não existe nesta conversa/);
  const {id: idQuiz} = await cartao.mostrarCartao({
    kind: 'quiz',
    args: {question: 'Quanto é 2+2?', options: [{label: '3'}, {label: '4'}], correctAnswer: '4'},
  });
  await assert.rejects(cartao.metodos.noteCardSave({id: idQuiz}), /card de nota/);
  assert.equal(chamadasGravacao.length, 0, 'nenhum inválido chegou ao funil de escrita');
  assert.equal(mundo.notas.size, 0);
});

test('R11 fábrica: descartada não guarda; erro de escrita mantém pendente', async () => {
  const mundo = criarMundo();
  const {deps} = depsCartao(mundo);
  const cartao = criarMetodosCartaoAtividades(deps);
  const {id} = await cartao.mostrarCartaoNota({titulo: 'Rascunho', conteudo: '# texto'});
  await cartao.metodos.cardDismiss({id});
  await assert.rejects(
    cartao.metodos.noteCardSave({id}),
    /err\.note\.dismissed/,
  );
  assert.equal(mundo.notas.size, 0);

  const mundo2 = criarMundo();
  const eventos = /** @type {string[]} */ [];
  const falho = criarMetodosCartaoAtividades(depsCartao(mundo2, {
    gravarNotaCurso: async () => { throw new Error('falha de disco simulada'); },
  }).deps);
  falho.assinarCartao((carga) => eventos.push(carga.type));
  const {id: id2} = await falho.mostrarCartaoNota({titulo: 'Outra', conteudo: '# texto'});
  eventos.length = 0;
  await assert.rejects(falho.metodos.noteCardSave({id: id2}), /falha de disco simulada/);
  const lista = await falho.metodos.cardList();
  assert.equal(lista[0].status, 'pending', 'a escrita falhou: o cartão segue pendente');
  assert.ok(!eventos.includes('update'), 'nenhum update de salvo foi emitido');
});

test('R11 fábrica: sem curso/funil de escrita recusa com o texto fiel e não marca salvo', async () => {
  const mundo = criarMundo();
  const semFunil = criarMetodosCartaoAtividades(depsCartao(mundo, {gravarNotaCurso: undefined}).deps);
  const {id} = await semFunil.mostrarCartaoNota({titulo: 'Sem funil', conteudo: '# texto'});
  await assert.rejects(
    semFunil.metodos.noteCardSave({id}),
    /err\.note\.write/,
  );
  const lista = await semFunil.metodos.cardList();
  assert.equal(lista[0].status, 'pending');
  assert.equal(mundo.notas.size, 0);
});

/* ---- (b) desk do shim-boot: o caminho real do clique "Guardar" ---- */

const SESSAO_BOOT = 'sessao-b7';
/** @type {Map<string, string>} */
const estudoBoot = new Map();
/** @type {Map<string, string>} */
const notasBoot = new Map();
let semCursoBoot = false;
/** @type {Array<[string, any]>} */
const comandosBoot = [];

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandosBoot.push([comando, args]);
    if (comando === 'casca_config') {
      return {dir: '/tmp/casca-teste-r11', estadoJson: null, pdf: '/tmp/curso/a.pdf', medir: false, tutorFake: false, tutorBinario: '', capturarDisponivel: true};
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_estudo_ler') return estudoBoot.get(args.nome) ?? null;
    if (comando === 'casca_cartao_gravar') return gravarCartaoFake(estudoBoot, args);
    if (comando === 'casca_estudo_gravar') { estudoBoot.set(args.nome, args.texto); return null; }
    if (comando === 'casca_curso_notas_criar') {
      /* Contrato do Rust (`criar_nota`/`caminho_nota`): rel direto em Notas/,
         conteúdo não vazio até o teto, nome livre — nunca sobrescreve. */
      if (semCursoBoot) throw new Error('NOTA_CAMINHO: pasta da matéria indisponível');
      const rel = String(args.rel || '');
      const nome = rel.startsWith('Notas/') ? rel.slice('Notas/'.length) : '';
      if (!nome || nome.includes('/') || nome.includes('\\') || nome.includes('..') || !nome.endsWith('.md')) {
        throw new Error(`NOTA_CAMINHO: recebido rel ${rel}; esperado "Notas/<nome>.md".`);
      }
      const conteudo = String(args.conteudo || '');
      if (!conteudo.trim() || conteudo.length > 100000) throw new Error('NOTA_CONTEUDO: texto fora do teto.');
      if (notasBoot.has(rel)) throw new Error(`NOTA_EXISTE: ${rel} já existe; esperado nome livre.`);
      notasBoot.set(rel, conteudo);
      return {title: tituloDeRel(rel), rel, path: `/isolado/${rel}`, mtime: AGORA, revision: 1};
    }
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

/**
 * Semeia a loja de cartões do boot com UM cartão de nota no formato persistido
 * do porte (`cards.json` → sessions → cards), como o `createNoteCard` fiel.
 * @param {{id: string, titulo: string, conteudo: string, estado?: string}} entrada
 */
function semearCartaoNotaBoot(entrada) {
  estudoBoot.clear();
  notasBoot.clear();
  semCursoBoot = false;
  const chave = sha256HexTexto(SESSAO_BOOT).slice(0, 40);
  const card = {
    schemaVersion: 1, id: entrada.id, kind: 'note', session: SESSAO_BOOT, createdAt: AGORA,
    state: {$: entrada.estado || 'NoteStatus.Pending'}, title: entrada.titulo, content: entrada.conteudo,
  };
  estudoBoot.set('cards.json', JSON.stringify({sessions: {[chave]: {session: SESSAO_BOOT, cards: [card]}}}));
}

/** @param {string} id */
async function relerCartaoBoot(id) {
  const lista = await desk.cardList();
  return lista.find((/** @type {any} */ c) => c.id === id) || null;
}

test('R11 desk: noteCardSave grava com o nome saneado da fiel e relê salvo', async () => {
  semearCartaoNotaBoot({
    id: idZe(1), titulo: 'Derivadas: regra do tombo',
    conteudo: '# Derivadas\n\nRegra da cadeia e derivada de x^2.\n',
  });
  assert.equal((await desk.cardList()).length, 1, 'a semente é a sessão do boot');
  const salvo = await desk.noteCardSave({id: idZe(1)});
  assert.equal(salvo.status, 'saved');
  assert.equal(salvo.saved.rel, 'Notas/Derivadas- regra do tombo.md');
  assert.equal(salvo.saved.path, '/isolado/Notas/Derivadas- regra do tombo.md');
  assert.equal(notasBoot.get('Notas/Derivadas- regra do tombo.md'), '# Derivadas\n\nRegra da cadeia e derivada de x^2.\n');
  const relido = await relerCartaoBoot(idZe(1));
  assert.equal(relido.status, 'saved');
  assert.deepEqual(relido.saved, salvo.saved);
});

test('R11 desk: colisão avança para -2 sem sobrescrever a nota existente', async () => {
  semearCartaoNotaBoot({id: idZe(2), titulo: 'Limites', conteudo: '# nova'});
  notasBoot.set('Notas/Limites.md', '# antiga');
  const salvo = await desk.noteCardSave({id: idZe(2)});
  assert.equal(salvo.saved.rel, 'Notas/Limites-2.md');
  assert.equal(notasBoot.get('Notas/Limites.md'), '# antiga', 'a existente ficou intacta');
  assert.equal(notasBoot.get('Notas/Limites-2.md'), '# nova');
});

test('R11 desk: erros fiéis pelo clique — título ruim, sem curso, descartada, id inválido', async () => {
  semearCartaoNotaBoot({id: idZe(3), titulo: 'a/b inválido', conteudo: '# texto'});
  await assert.rejects(
    desk.noteCardSave({id: idZe(3)}),
    /err\.note\.badTitle.*120/,
  );
  assert.equal((await relerCartaoBoot(idZe(3))).status, 'pending');
  assert.equal(notasBoot.size, 0);

  semearCartaoNotaBoot({id: idZe(4), titulo: 'Sem curso', conteudo: '# texto'});
  semCursoBoot = true;
  await assert.rejects(
    desk.noteCardSave({id: idZe(4)}),
    /err\.note\.badRoot/,
  );
  assert.equal((await relerCartaoBoot(idZe(4))).status, 'pending');
  assert.equal(notasBoot.size, 0);

  semearCartaoNotaBoot({id: idZe(5), titulo: 'Descartada', conteudo: '# texto', estado: 'NoteStatus.Dismissed'});
  await assert.rejects(
    desk.noteCardSave({id: idZe(5)}),
    /err\.note\.dismissed/,
  );

  await assert.rejects(desk.noteCardSave({id: 'abc'}), /card-<uuid>/);
  await assert.rejects(desk.noteCardSave({id: idZe(77)}), /não existe nesta conversa/);
  assert.equal(notasBoot.size, 0);
});
