// @ts-check
/* Logs fiéis da 1.5.3 que faltavam no porte — materiais da aba Livre:
   - free-host.cjs:74 e :89: `PDF salvo; modelo não lembrado: ${error.message}`
     (tutor-pdf/info) depois que o PDF já foi salvo;
   - free-host.cjs:90: `PDF salvo; prévia preservada: ${error.message}`
     (tutor-pdf/info) ao falhar a limpeza do rascunho depois do PDF salvo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

import {criarSessoesLivres} from '../casca-real/livre-metodos.mjs';
import {criarMateriaisLivres} from '../casca-real/livre-materiais.mjs';

const PDF_AULA = '%PDF-1.7 aula sintética';
const MD_AULA = '# Aula sintética\n\nConteúdo de teste.';
const shaDe = (/** @type {Uint8Array} */ bytes) => createHash('sha256').update(bytes).digest('hex');
const b64De = (/** @type {string} */ texto) => Buffer.from(texto, 'utf8').toString('base64');

function relogioFalso() {
  let segundo = 0;
  return () => new Date(Date.UTC(2026, 0, 1, 12, 0, segundo++)).toISOString();
}

function registroBruto(/** @type {string} */ id) {
  return {
    version: 2, id, title: 'Sessão livre', draft: '', nativePath: `free-session:${id}`,
    materials: [], promotion: null, rev: 1,
    createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z',
  };
}

/**
 * @param {{ativo?: boolean, lembrarModeloPdf?: (escolha: any) => Promise<void>, limparRascunhoCurso?: (draftId: any) => Promise<void>}} [opcoes]
 */
function montarLivre(opcoes = {}) {
  const ativo = opcoes.ativo !== false;
  /** @type {Array<{area: string, level: string, msg: string}>} */
  const logs = [];
  /** @type {string[]} */
  const ordem = [];
  let ultimoBruto = null;
  const sessoes = criarSessoesLivres({
    gravarEstado: async (/** @type {any} */ bruto) => { ultimoBruto = bruto; },
    agoraIso: relogioFalso(),
    novoId: () => 'sessao-logs-1',
    novoCaminhoNativo: async () => 'free-session:s1',
    enginePadrao: () => 'opencode',
    enginesVisiveis: () => ['opencode'],
    registrarReal: () => {},
    registrarChamada: () => {},
  });
  const deps = {
    codificarB64: (/** @type {Uint8Array} */ bytes) => Buffer.from(bytes).toString('base64'),
    sha256Hex: async (/** @type {Uint8Array} */ bytes) => shaDe(bytes),
    novoId: () => 'id-logs-1',
    agoraIso: relogioFalso(),
    registrarReal: () => {},
    registrarChamada: () => {},
    registrarLogFiel: (/** @type {string} */ area, /** @type {string} */ level, /** @type {string} */ msg) => {
      logs.push({area, level, msg});
    },
    gerarPdf: async () => ({ok: true, pdfBase64: b64De(PDF_AULA), modelo: 'livre', opcoes: null}),
    gravarMaterial: async (/** @type {any} */ pedido) => {
      const caminho = `/casca-logs/free/${pedido.sessaoId}/materials/${pedido.nome}`;
      return {path: caminho, bytes: Buffer.from(pedido.base64, 'base64').length};
    },
    apagarMaterial: async () => true,
    aoMaterialLivreGerado: async () => { ordem.push('foco'); },
    dadosCorrentes: async () => ({courses: [], courseId: 'mesa-free'}),
    lembrarModeloPdf: opcoes.lembrarModeloPdf || (async (escolha) => { ordem.push(`modelo:${escolha.model}`); }),
    resolverCursoSalvar: async () => ({id: 'curso-1', nome: 'Curso', name: 'Curso', path: '/cursos/curso-1'}),
    gravarMaterialCurso: async (/** @type {any} */ pedido) => {
      assert.deepEqual(Object.keys(pedido).sort(), ['base64', 'cursoId', 'nome']);
      assert.equal(pedido.cursoId, 'curso-1');
      const bytes = Buffer.from(pedido.base64, 'base64');
      return {nome: pedido.nome, caminho: `/cursos/curso-1/Materiais da Mesa/${pedido.nome}`, bytes: bytes.length, sha256: shaDe(bytes)};
    },
    apagarMaterialCurso: async (/** @type {any} */ pedido) => {
      assert.deepEqual(Object.keys(pedido).sort(), ['caminho', 'cursoId']);
      assert.equal(pedido.cursoId, 'curso-1');
      return true;
    },
    lerDesk: () => ({courseId: 'curso-1', activeCourseId: 'curso-1', courseStates: {}}),
    gravarDesk: async () => {},
    limparRascunhoCurso: opcoes.limparRascunhoCurso || (async (draftId) => { ordem.push(`rascunho:${draftId}`); }),
  };
  const materiais = criarMateriaisLivres(sessoes, deps);
  sessoes.restaurar(ativo
    ? {activeId: 's1', sessions: {}, workspaces: {s1: registroBruto('s1')}}
    : {activeId: null, sessions: {}, workspaces: {}});
  return {materiais, logs, ordem, ultimoBruto: () => ultimoBruto};
}

test('logs 1.5.3 livre: PDF salvo na sessão Livre e modelo não lembrado grava tutor-pdf/info', async () => {
  const cena = montarLivre({
    lembrarModeloPdf: async () => { throw new Error('modelo travado'); },
  });
  const salvo = await cena.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  assert.equal(salvo.saved, true);
  assert.deepEqual(cena.logs, [
    {area: 'tutor-pdf', level: 'info', msg: 'PDF salvo; modelo não lembrado: modelo travado'},
  ]);
});

test('logs 1.5.3 livre: PDF salvo na matéria e modelo não lembrado grava tutor-pdf/info', async () => {
  const cena = montarLivre({
    ativo: false,
    lembrarModeloPdf: async () => { throw new Error('modelo travado'); },
  });
  const salvo = await cena.materiais.salvarMaterialCurso({title: 'Aula', markdown: MD_AULA, draftId: 'd1'});
  assert.equal(salvo.saved, true);
  assert.deepEqual(cena.logs, [
    {area: 'tutor-pdf', level: 'info', msg: 'PDF salvo; modelo não lembrado: modelo travado'},
  ]);
});

test('logs 1.5.3 livre: prévia preservada quando limpar o rascunho falha após salvar na matéria', async () => {
  const cena = montarLivre({
    ativo: false,
    limparRascunhoCurso: async () => { throw new Error('rascunho travado'); },
  });
  const salvo = await cena.materiais.salvarMaterialCurso({title: 'Aula', markdown: MD_AULA, draftId: 'd1'});
  assert.equal(salvo.saved, true);
  assert.deepEqual(cena.logs, [
    {area: 'tutor-pdf', level: 'info', msg: 'PDF salvo; prévia preservada: rascunho travado'},
  ]);
});

test('logs 1.5.3 livre: modelo lembrado e rascunho limpo não geram linhas de erro', async () => {
  const cenaLivre = montarLivre();
  await cenaLivre.materiais.salvarMaterial({title: 'Aula', markdown: MD_AULA});
  assert.deepEqual(cenaLivre.logs, []);

  const cenaCurso = montarLivre({ativo: false});
  await cenaCurso.materiais.salvarMaterialCurso({title: 'Aula', markdown: MD_AULA, draftId: 'd1'});
  assert.deepEqual(cenaCurso.logs, []);
  assert.deepEqual(cenaCurso.ordem, ['modelo:livre', 'rascunho:d1'], 'modelo lembrado antes de limpar o rascunho, como free-host.cjs:89-90');
});
