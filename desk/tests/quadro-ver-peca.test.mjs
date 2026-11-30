import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {estruturas} from '../src/quadro/kit-roteiro/estruturas.mjs';
import {gravador} from '../src/quadro/kit-roteiro/gravar.mjs';
import {inspecionar} from '../src/quadro/kit-roteiro/inspecionar.mjs';
import {palco} from '../src/quadro/kit-roteiro/palco.mjs';
import {VIEW_PIECE_DESCRIPTION, VIEW_PIECE_FIELDS, formatarPassosAviso, hasPieceViewWarning, pieceViewText} from '../src/extensions/mesa-peca/guide.mjs';
import {viewPiece} from '../src/extensions/mesa-activity/client.mjs';
import {activityTools} from '../src/extensions/summa-mcp/tools.mjs';
import {specRoteiro} from './fixtures/quadro-roteiros.mjs';

const require = createRequire(import.meta.url);
const {textosRoteiro} = require('../src/quadro/kit-roteiro/documento.cjs');
const {pickPieceViewPayload} = require('../activity-piece.cjs');
const {createActivityBridge} = require('../activity-bridge.cjs');
const {createPieceViewTool, VIEW_PIECE_TOOL_NAME} = require('../src/agents/activity-tools.cjs');

function makeKit() {
  const textos = textosRoteiro('pt-BR');
  const elem = estruturas(textos);
  const stage = palco();
  const gravar = gravador(elem, stage.medidas, textos);
  const insp = inspecionar(gravar, stage.medirArvore, textos, elem.mensagem);
  return {textos, elem, stage, gravar, insp};
}

const baseDef = {
  kit: 'roteiro',
  titulo: 'Teste',
  arquivo: 'teste.js',
  linguagem: 'JavaScript',
  codigo: ['linha1();', 'linha2();', 'linha3();'],
  entradas: {alvo: {valor: '5', rotulo: 'alvo'}},
};

test('inspecionar: grava duas vezes e sinaliza não-determinismo como bloqueante', () => {
  const {insp} = makeKit();
  let n = 0;
  const def = {...baseDef, roteiro: k => { n += 1; k.linha(1, `exec ${n}`); }};
  const res = insp.analisar(def, {});
  assert.equal(res.passos, 1);
  assert.equal(res.avisos.some(a => a.codigo === 'naoDeterminista' && a.bloqueante), true);
});

test('inspecionar: confere todos os limites da tabela §6.2 com valor encontrado, limite e passos', () => {
  const {insp} = makeKit();
  const longa = 'a'.repeat(115);
  const def = {
    ...baseDef,
    roteiro: k => {
      const v = k.vetor('v', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      const a = k.arvore('arvore');
      let cur = a.raiz(1);
      for (let i = 2; i <= 7; i++) cur = a.filho(cur, 'esq', i);
      const p = k.pilha('chamadas');
      for (let i = 1; i <= 8; i++) p.empilhar(`funcaoMuitoLongaComMaisDe24_${i}`);
      k.linha(1, '   ');
      k.linha(2, longa);
      k.linha(2, longa);
      void v;
    },
  };
  const res = insp.analisar(def, {});
  const byCode = Object.fromEntries(res.avisos.map(a => [a.codigo, a]));
  assert.deepEqual(byCode.semNota.passos, [0]);
  assert.equal(byCode.semNota.bloqueante, false);
  assert.equal(byCode.notaLonga.encontrado, 115);
  assert.equal(byCode.notaLonga.limite, 110);
  assert.deepEqual(byCode.notaLonga.passos, [1, 2]);
  assert.deepEqual(byCode.passoIgual.passos, [2]);
  assert.equal(byCode.vetorGrande.encontrado, 12);
  assert.equal(byCode.vetorGrande.limite, 11);
  assert.equal(byCode.arvoreNiveis.encontrado, 7);
  assert.equal(byCode.arvoreNiveis.limite, 6);
  assert.equal(byCode.pilhaGrande.encontrado, 8);
  assert.equal(byCode.pilhaGrande.limite, 7);
  assert.equal(byCode.itemPilhaLongo.limite, 24);
  assert.ok(byCode.itemPilhaLongo.encontrado > 24);
  assert.equal(res.avisos.every(a => !a.bloqueante), true);
});

test('inspecionar: largura da árvore (>10) e muitos passos (>120)', () => {
  const {insp} = makeKit();
  const defArvore = {
    ...baseDef,
    roteiro: k => {
      const a = k.arvore('larga');
      const r = a.raiz(0);
      const nivel1 = [a.filho(r, 'esq', 1), a.filho(r, 'dir', 2)];
      const nivel2 = nivel1.flatMap((id, idx) => [a.filho(id, 'esq', idx * 2 + 3), a.filho(id, 'dir', idx * 2 + 4)]);
      const nivel3 = nivel2.flatMap((id, idx) => [a.filho(id, 'esq', idx * 2 + 10), a.filho(id, 'dir', idx * 2 + 11)]);
      nivel3.slice(0, 6).forEach((id, idx) => { a.filho(id, 'esq', idx * 2 + 30); a.filho(id, 'dir', idx * 2 + 31); });
      k.linha(1, 'Árvore com 12 folhas.');
    },
  };
  const resArvore = insp.analisar(defArvore, {});
  const largura = resArvore.avisos.find(a => a.codigo === 'arvoreLargura');
  assert.equal(largura.encontrado, 27);
  assert.equal(largura.limite, 10);

  const defLonga = {
    ...baseDef,
    roteiro: k => { for (let i = 0; i < 125; i++) k.linha(1, `passo ${i + 1}`); },
  };
  const resLonga = insp.analisar(defLonga, {});
  const muitos = resLonga.avisos.find(a => a.codigo === 'muitosPassos');
  assert.equal(muitos.encontrado, 125);
  assert.equal(muitos.limite, 120);
  assert.equal(muitos.bloqueante, false);
});

test('inspecionar: linha fora do código é sinalizada como bloqueante', () => {
  const {insp} = makeKit();
  const def = {...baseDef, roteiro: k => {
    k.linha(1, 'ok');
    k.linha(9, 'fora');
  }};
  const res = insp.analisar(def, {});
  const fora = res.avisos.find(a => a.codigo === 'linhaFora');
  assert.equal(fora.bloqueante, true);
  assert.equal(fora.encontrado, 9);
  assert.equal(fora.limite, 3);
  assert.deepEqual(fora.passos, [1]);
});

test('quadrosChave: menos de 3 marcos espalha 4 instantes; 3 a 6 usa fim de cada marco; mais de 6 espalha 6', () => {
  const {insp} = makeKit();
  const recSemMarcos = {frames: Array.from({length: 10}, (_, i) => ({linha: 1, nota: String(i)})), marcos: [{t: 0, label: 'início'}]};
  assert.deepEqual(insp.quadrosChave(recSemMarcos), [0, 3, 6, 9]);
  const recDoisPassos = {frames: [{linha: 1, nota: 'a'}, {linha: 1, nota: 'b'}], marcos: [{t: 0, label: 'início'}]};
  assert.deepEqual(insp.quadrosChave(recDoisPassos), [0, 1]);
  const recQuatroMarcos = {
    frames: Array.from({length: 12}, () => ({linha: 1, nota: 'x'})),
    marcos: [{t: 0, label: 'm1'}, {t: 3, label: 'm2'}, {t: 7, label: 'm3'}, {t: 10, label: 'm4'}],
  };
  assert.deepEqual(insp.quadrosChave(recQuatroMarcos), [2, 6, 9, 11]);
  const recOitoMarcos = {
    frames: Array.from({length: 16}, () => ({linha: 1, nota: 'x'})),
    marcos: Array.from({length: 8}, (_, i) => ({t: i * 2, label: `m${i + 1}`})),
  };
  const seis = insp.quadrosChave(recOitoMarcos);
  assert.equal(seis.length, 6);
  assert.equal(seis[0], 1);
  assert.equal(seis[5], 15);
});

test('formatarPassosAviso e pieceViewText resumem passos, quadros-chave e avisos', () => {
  assert.equal(formatarPassosAviso([0]), 'passo 1');
  assert.equal(formatarPassosAviso([42, 43, 44, 45, 46, 47, 48]), 'passo 43 a 49 (7)');
  assert.equal(formatarPassosAviso([0, 2, 3]), 'passo 1, 3 a 4 (3)');
  assert.match(pieceViewText({passos: 5, avisos: [], quadros: [{passo: 1}, {passo: 5}]}), /5 passos · 2 quadros-chave \(#1, #5\)\.\nSem avisos\./);
  const comAvisos = pieceViewText({
    passos: 50,
    bloqueante: true,
    quadros: [{passo: 10, marco: 'busca'}],
    avisos: [{texto: 'árvore com 7 níveis; o quadro lê bem até 6', passos: [42, 43, 44], bloqueante: false}],
  });
  assert.match(comAvisos, /Avisos \(1, bloqueante\):/);
  assert.match(comAvisos, /passo 43 a 45 \(3\)/);
});

test('pickPieceViewPayload aceita pecaId ou peça inline com entradas diferentes e rejeita inválido', () => {
  const byId = pickPieceViewPayload({pecaId: 'act-busca1', entradas: {alvo: '40'}});
  assert.equal(byId.pecaId, 'act-busca1');
  assert.equal(byId.spec, null);
  assert.deepEqual(byId.entradas, {alvo: '40'});

  const inlineSpec = specRoteiro({
    titulo: 'Busca', arquivo: 'busca.js', linguagem: 'JavaScript',
    codigo: ['return 1;'], entradas: {alvo: {valor: '1', rotulo: 'alvo'}}, roteiro: 'k => k.linha(1, "ok")',
  });
  const byInline = pickPieceViewPayload({peca: inlineSpec.peca, entradas: {alvo: '9'}});
  assert.equal(byInline.pecaId, '');
  assert.equal(byInline.spec.peca.titulo, 'Busca');
  assert.deepEqual(byInline.entradas, {alvo: '9'});

  assert.throws(() => pickPieceViewPayload({pecaId: '../bad'}), /pecaId/);
  assert.throws(() => pickPieceViewPayload({pecaId: 'act-busca1', entradas: {alvo: 123}}), /entradas\.alvo/);
});

test('ver_peca nos dois motores (Claude e OpenCode) e rota /ver-peca da ponte', async () => {
  assert.equal(VIEW_PIECE_TOOL_NAME, 'mcp__mesa__ver_peca');
  assert.match(VIEW_PIECE_DESCRIPTION, /6 quadros-chave/);
  assert.ok(VIEW_PIECE_FIELDS.entradas);

  const seen = [];
  const bridge = createActivityBridge({
    publish: async () => ({id: 'act-1', version: 1, hash: 'h', title: 't'}),
    viewPiece: async (scope, raw) => {
      seen.push({scope, raw});
      return {
        passos: 4,
        avisos: [{codigo: 'semNota', texto: 'passo sem nota', encontrado: null, limite: null, passos: [1], bloqueante: false}],
        bloqueante: false,
        quadros: [{passo: 1}, {passo: 4}],
        screenshot: {mimeType: 'image/png', data: 'iVBORw0KGgo=', width: 800, height: 320},
      };
    },
  });
  await bridge.start();
  try {
    const grant = bridge.grant({conversationId: 'conv-1', generation: 1});
    const tools = activityTools({grant});
    const openCodeTool = tools.find(tool => tool.name === 'ver_peca');
    const ocRes = await openCodeTool.call({pecaId: 'act-abc', entradas: {alvo: '40'}});
    assert.equal(ocRes.content[0].type, 'image');
    assert.equal(ocRes.content[0].mimeType, 'image/png');
    assert.match(ocRes.content[1].text, /Avisos \(1\):/);
    assert.equal(seen[0].raw.entradas.alvo, '40');

    const claudeTool = await createPieceViewTool(args => viewPiece(grant, args));
    const claudeRes = await claudeTool.handler({pecaId: 'act-abc', entradas: {alvo: '99'}}, {});
    assert.equal(claudeRes.content[0].type, 'image');
    assert.match(claudeRes.content[1].text, /passo sem nota · passo 2/);
    assert.equal(seen[1].raw.entradas.alvo, '99');

    const bad = await claudeTool.handler({pecaId: 'invalido'}, {});
    assert.equal(bad.isError, true);
  } finally {
    await bridge.close();
  }
});

test('hasPieceViewWarning identifica avisos da ver_peca no diário do chat', () => {
  assert.equal(hasPieceViewWarning({toolName: 'ver_peca', status: 'done', resultText: '4 passos.\nAvisos (1):\n- passo sem nota'}), true);
  assert.equal(hasPieceViewWarning({toolName: 'mcp__mesa__ver_peca', status: 'done', resultText: '4 passos.\nSem avisos.'}), false);
  assert.equal(hasPieceViewWarning({toolName: 'ver_peca', status: 'running', resultText: 'Avisos (1):'}), false);
  assert.equal(hasPieceViewWarning({toolName: 'ver_peca', status: 'error', resultText: 'erro'}), true);
  assert.equal(hasPieceViewWarning({toolName: 'criar_peca', status: 'done', resultText: 'Avisos (1):'}), false);
});

test('pintarFolha desenha a pilha de chamadas nos quadros-chave', () => {
  const {insp, stage} = makeKit();
  const def = {...baseDef, roteiro: k => {
    const p = k.pilha('chamadas');
    p.empilhar('fib(2)');
    k.linha(1, 'chamada raiz');
    p.empilhar('fib(1)');
    k.linha(2, 'chamada filha');
  }};
  const res = insp.analisar(def, {});
  const makeEl = tag => {
    const node = {tag, className: '', textContent: '', children: [], dataset: {}, setAttribute() {}, append(...kids) { this.children.push(...kids); }, replaceChildren(...kids) { this.children = [...kids]; }};
    return node;
  };
  const root = {...makeEl('div'), ownerDocument: {createElement: makeEl, createElementNS: (_ns, tag) => makeEl(tag)}};
  insp.pintarFolha(root, def, res, stage);
  const texto = (node) => [node.textContent, ...(node.children || []).flatMap(texto)].filter(Boolean);
  const textos = texto(root);
  assert.ok(textos.includes('chamadas') && textos.includes('fib(2)') && textos.includes('fib(1)'), 'pilha deve aparecer nos quadros-chave');
  assert.ok(textos.includes('chamada raiz') && textos.some(t => t.includes('linha1();')), 'código e nota devem acompanhar a pilha quando não há palco');
});

test('viewPiece rejeita entrada não declarada na peça em vez de ignorar', async () => {
  const {createActivityHost} = require('../activity-host.cjs');
  let called = false;
  const host = createActivityHost({
    store: {list: () => [], read: () => null, publish: () => ({}), stateGet: () => null, stateSave: () => ({})},
    inspectPiece: async () => { called = true; return {passos: 1, avisos: [], bloqueante: false, quadros: []}; },
  });
  await assert.rejects(
    () => host.viewPiece({conversationId: 'c1'}, {peca: {...baseDef, roteiro: 'k => { k.linha(1, "ok"); }'}, entradas: {desconhecida: '99'}}),
    /desconhecida.*alvo/
  );
  assert.equal(called, false);
});
