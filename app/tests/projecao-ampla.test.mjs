// @ts-check
/* Projeção ampla do estado travado: study/.xopp, pdfs/PDF, exam-rounds,
   pending (caderno pós-gesto) e binários sob a raiz entram no hash nos dois
   layouts; alterar só um dado num lado muda o hash e reprova o par, e ordem
   de chaves não muda o hash. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  INSTANTE_CONGELADO_MS, conferirEstadoTravado, metadadoDoPar, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const COMPARADOR = path.join(RAIZ_TAURI, 'scripts', 'estrutural-comparar.mjs');
const INSTANTE = INSTANTE_CONGELADO_MS;

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'projecao-ampla-'));
  try { return usar(base); } finally { rmSync(base, {recursive: true, force: true}); }
}

function escrever(caminho, conteudo) {
  mkdirSync(path.dirname(caminho), {recursive: true});
  writeFileSync(caminho, conteudo);
}

function lerJson(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function salvarJson(caminho, valor) {
  writeFileSync(caminho, `${JSON.stringify(valor, null, 2)}\n`);
}

function conferir(nome, fiel, porte, hashDeclarado = fiel.hash) {
  const ladoFiel = {hashDeclarado, conferencia: conferirEstadoTravado({nome, lado: 'fiel', raiz: fiel.raiz, hashDeclarado})};
  const ladoPorte = {conferencia: conferirEstadoTravado({nome, lado: 'porte', raiz: porte.raiz, hashDeclarado: porte.hash})};
  return {ladoFiel, ladoPorte, meta: metadadoDoPar(nome, ladoFiel, ladoPorte)};
}

function parComEstudo(base) {
  const fiel = path.join(base, 'fiel');
  const porte = path.join(base, 'porte');
  const xoppFiel = path.join(fiel, 'curso-b1', 'caderno.xopp');
  const xoppPorte = path.join(porte, 'caderno.xopp');
  escrever(xoppFiel, 'xopp sintetico fiel\n');
  escrever(xoppPorte, 'xopp sintetico fiel\n');
  const opcoes = {instanteMs: INSTANTE, tema: 'claro'};
  const mf = montarEstadoTravado('mesa-limpa', {
    ...opcoes, lado: 'fiel', raiz: fiel,
    extrasCurso: {study: {title: 'Lista de teste — limites', xopp: xoppFiel}},
  });
  const mp = montarEstadoTravado('mesa-limpa', {
    ...opcoes, lado: 'porte', raiz: porte,
    extrasEstado: {study: {title: 'Lista de teste — limites', xopp: xoppPorte}},
  });
  return {mf, mp, xoppFiel, xoppPorte};
}

function parComPdf(base) {
  const fiel = path.join(base, 'fiel');
  const porte = path.join(base, 'porte');
  const pdfFiel = path.join(fiel, 'curso-b1', 'livro-outline.pdf');
  const pdfPorte = path.join(porte, 'curso-b1', 'material', 'livro-outline.pdf');
  escrever(pdfFiel, '%PDF-1.4 sintetico b11sel\n');
  escrever(pdfPorte, '%PDF-1.4 sintetico b11sel\n');
  const opcoes = {instanteMs: INSTANTE, tema: 'claro'};
  const pdf = {page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, cursoId: 'curso-b1'};
  const mf = montarEstadoTravado('mesa-limpa', {
    ...opcoes, lado: 'fiel', raiz: fiel, extrasCurso: {pdfs: [{...pdf, path: pdfFiel}]},
  });
  const mp = montarEstadoTravado('mesa-limpa', {
    ...opcoes, lado: 'porte', raiz: porte, extrasEstado: {pdfs: [{...pdf, path: pdfPorte}]},
  });
  return {mf, mp, pdfFiel, pdfPorte};
}

function parComPending(base) {
  const fiel = path.join(base, 'fiel');
  const porte = path.join(base, 'porte');
  const xoppFiel = path.join(fiel, 'caderno-sintetico.xopp');
  const xoppPorte = path.join(porte, 'caderno-sintetico.xopp');
  escrever(xoppFiel, 'xopp gzip sintetico do caderno\n');
  escrever(xoppPorte, 'xopp gzip sintetico do caderno\n');
  const opcoes = {instanteMs: INSTANTE, tema: 'claro'};
  const mf = montarEstadoTravado('plano-congelado', {...opcoes, lado: 'fiel', raiz: fiel});
  const mp = montarEstadoTravado('plano-congelado', {...opcoes, lado: 'porte', raiz: porte});
  const notebook = (caminho) => ({caminho, pagina: 2, nome: 'Caderno sintético', thumb: 'data:image/png;base64,AAAA'});
  const entrada = (caminho) => ({items: [], attachments: [], pdfs: [], notebooks: [notebook(caminho)], held: false});
  salvarJson(path.join(fiel, 'pending.json'), {'/fiel/conversations/opencode-x.json': entrada(xoppFiel)});
  salvarJson(path.join(porte, 'pending.json'), {'tutor/ses_local_1': entrada(xoppPorte)});
  return {mf, mp, xoppFiel, xoppPorte};
}

function conferirParReprovado(base, meta, hashFiel, hashPorte) {
  assert.equal(meta.valido, false);
  assert.notEqual(hashFiel, hashPorte);
  const despejo = path.join(base, 'despejo.json');
  writeFileSync(despejo, JSON.stringify({locale: 'pt-BR', linhas: []}));
  const caminhoEstado = path.join(base, 'estado-par.json');
  salvarJson(caminhoEstado, meta);
  const relatorio = path.join(base, 'resultado.txt');
  const r = spawnSync(process.execPath, [COMPARADOR, despejo, despejo, relatorio, '', '', caminhoEstado], {encoding: 'utf8'});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERRO_ESTADO_TRAVADO/);
  assert.ok(r.stderr.includes(hashFiel) && r.stderr.includes(hashPorte), r.stderr);
  assert.equal(existsSync(relatorio), false);
}

test('study/.xopp: mesmo dado nos dois layouts dá o mesmo hash; título ou bytes do .xopp mudam o hash e reprovam o par', () => {
  comBase((base) => {
    const {mf, mp, xoppFiel, xoppPorte} = parComEstudo(base);
    assert.equal(mf.hash, mp.hash);
    assert.deepEqual(mf.estado.study, {title: 'Lista de teste — limites', xopp: {nome: 'caderno.xopp', sha256: mf.estado.arquivosXopp[0].sha256}});
    assert.equal(conferir('mesa-limpa', mf, mp).meta.valido, true);
    // ordem de chaves no objeto study não muda o hash
    const desk = lerJson(path.join(mf.raiz, 'desk.json'));
    desk.courseStates['curso-b1'].study = {xopp: desk.courseStates['curso-b1'].study.xopp, title: desk.courseStates['curso-b1'].study.title};
    salvarJson(path.join(mf.raiz, 'desk.json'), desk);
    assert.equal(conferirEstadoTravado({nome: 'mesa-limpa', lado: 'fiel', raiz: mf.raiz, hashDeclarado: mf.hash}).hash, mf.hash);
    // título alterado só no porte
    const estado = lerJson(path.join(mp.raiz, 'estado.json'));
    estado.study.title = 'Outro título';
    salvarJson(path.join(mp.raiz, 'estado.json'), estado);
    const {meta, ladoPorte} = conferir('mesa-limpa', mf, mp);
    assert.notEqual(ladoPorte.conferencia.hash, mf.hash);
    conferirParReprovado(base, meta, mf.hash, ladoPorte.conferencia.hash);
  });
  comBase((base) => {
    const {mf, mp, xoppPorte} = parComEstudo(base);
    writeFileSync(xoppPorte, 'xopp alterado só no porte\n');
    const {meta, ladoPorte} = conferir('mesa-limpa', mf, mp);
    assert.notEqual(ladoPorte.conferencia.hash, mf.hash);
    conferirParReprovado(base, meta, mf.hash, ladoPorte.conferencia.hash);
  });
});

test('pdfs/PDF: mesmo PDF nos dois layouts dá o mesmo hash; página ou bytes do PDF mudam o hash e reprovam o par', () => {
  comBase((base) => {
    const {mf, mp, pdfPorte} = parComPdf(base);
    assert.equal(mf.hash, mp.hash);
    assert.equal(mf.estado.pdfs.length, 1);
    assert.equal(mf.estado.pdfs[0].arquivo.nome, 'livro-outline.pdf');
    assert.equal(mf.estado.pdfs[0].arquivo.sha256, mf.estado.arquivosPdf[0].sha256);
    // reescrita de boot da fiel: minimized e painel sem path não divergem do declarado
    const desk = lerJson(path.join(mf.raiz, 'desk.json'));
    const pdf = desk.courseStates['curso-b1'].pdfs[0];
    desk.courseStates['curso-b1'].pdfs = [
      {path: pdf.path, page: pdf.page, zoom: pdf.zoom, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false},
      {path: null, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false},
    ];
    salvarJson(path.join(mf.raiz, 'desk.json'), desk);
    assert.equal(conferirEstadoTravado({nome: 'mesa-limpa', lado: 'fiel', raiz: mf.raiz, hashDeclarado: mf.hash}).hash, mf.hash);
    // página alterada só no porte
    const estado = lerJson(path.join(mp.raiz, 'estado.json'));
    estado.pdfs[0].page = 7;
    salvarJson(path.join(mp.raiz, 'estado.json'), estado);
    const {meta, ladoPorte} = conferir('mesa-limpa', mf, mp);
    assert.notEqual(ladoPorte.conferencia.hash, mf.hash);
    conferirParReprovado(base, meta, mf.hash, ladoPorte.conferencia.hash);
    // bytes do PDF alterados só no porte (volta a página antes)
    estado.pdfs[0].page = 1;
    salvarJson(path.join(mp.raiz, 'estado.json'), estado);
    writeFileSync(pdfPorte, '%PDF-1.4 sintetico alterado\n');
    const outro = conferir('mesa-limpa', mf, mp);
    assert.notEqual(outro.ladoPorte.conferencia.hash, mf.hash);
    conferirParReprovado(base, outro.meta, mf.hash, outro.ladoPorte.conferencia.hash);
  });
});

test('exam-rounds: fiel (diretório) e porte (estudo/exam-rounds.json) convergem; mudar rodada muda hash e reprova par; ordem de chaves não muda', () => {
  comBase((base) => {
    const fiel = path.join(base, 'fiel');
    const porte = path.join(base, 'porte');
    const opcoes = {instanteMs: INSTANTE, tema: 'claro'};
    const mf = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'fiel', raiz: fiel});
    const mp = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'porte', raiz: porte});
    assert.equal(mf.hash, mp.hash);
    const registro = {phase: 'Tentando', exam: {id: 'simulado-1', name: 'Simulado B.11', date: '2026-12-20'}};
    escrever(path.join(fiel, 'exam-rounds', 'a.json'), JSON.stringify(registro));
    salvarJson(path.join(porte, 'estudo', 'exam-rounds.json'), {'chave-sessao': registro});
    const cf = conferirEstadoTravado({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel, hashDeclarado: mf.hash});
    const cp = conferirEstadoTravado({nome: 'mesa-limpa', lado: 'porte', raiz: porte, hashDeclarado: mp.hash});
    assert.equal(cf.hash, cp.hash, 'mesmo registro em layouts diferentes tem o mesmo hash');
    // ordem de chaves não muda o hash
    escrever(path.join(fiel, 'exam-rounds', 'a.json'), JSON.stringify({exam: {date: '2026-12-20', name: 'Simulado B.11', id: 'simulado-1'}, phase: 'Tentando'}));
    salvarJson(path.join(porte, 'estudo', 'exam-rounds.json'), {outraChave: {exam: {name: 'Simulado B.11', id: 'simulado-1', date: '2026-12-20'}, phase: 'Tentando'}});
    assert.equal(conferirEstadoTravado({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel, hashDeclarado: mf.hash}).hash, cf.hash);
    assert.equal(conferirEstadoTravado({nome: 'mesa-limpa', lado: 'porte', raiz: porte, hashDeclarado: mp.hash}).hash, cp.hash);
    // fase alterada só no porte
    salvarJson(path.join(porte, 'estudo', 'exam-rounds.json'), {chave: {...registro, phase: 'Abandonada'}});
    const meta = conferir('mesa-limpa', mf, mp, cf.hash);
    assert.notEqual(meta.ladoPorte.conferencia.hash, cf.hash);
    conferirParReprovado(base, meta.meta, cf.hash, meta.ladoPorte.conferencia.hash);
  });
});

test('pending/caderno: caminho absoluto e chave de sessão saem da forma canônica; mudar caderno ou bytes do .xopp muda hash e reprova par', () => {
  comBase((base) => {
    const {mf, mp, xoppPorte} = parComPending(base);
    const cf = conferirEstadoTravado({nome: 'plano-congelado', lado: 'fiel', raiz: mf.raiz, hashDeclarado: mf.hash});
    const cp = conferirEstadoTravado({nome: 'plano-congelado', lado: 'porte', raiz: mp.raiz, hashDeclarado: mp.hash});
    assert.equal(cf.hash, cp.hash, 'pending equivalente nos dois layouts tem o mesmo hash');
    assert.equal(cf.projecao.pending[0].notebooks[0].arquivo.nome, 'caderno-sintetico.xopp');
    // ordem de chaves no pending e no notebook não muda o hash
    const pendingFiel = lerJson(path.join(mf.raiz, 'pending.json'));
    const chave = Object.keys(pendingFiel)[0];
    const entrada = pendingFiel[chave];
    const notebook = entrada.notebooks[0];
    salvarJson(path.join(mf.raiz, 'pending.json'), {[chave]: {
      held: entrada.held, notebooks: [{thumb: notebook.thumb, nome: notebook.nome, pagina: notebook.pagina, caminho: notebook.caminho}],
      pdfs: entrada.pdfs, attachments: entrada.attachments, items: entrada.items,
    }});
    assert.equal(conferirEstadoTravado({nome: 'plano-congelado', lado: 'fiel', raiz: mf.raiz, hashDeclarado: cf.hash}).hash, cf.hash);
    // caderno alterado só no porte
    const pendingPorte = lerJson(path.join(mp.raiz, 'pending.json'));
    const chavePorte = Object.keys(pendingPorte)[0];
    pendingPorte[chavePorte].notebooks[0].pagina = 3;
    salvarJson(path.join(mp.raiz, 'pending.json'), pendingPorte);
    const meta = conferir('plano-congelado', mf, mp, cf.hash);
    assert.notEqual(meta.ladoPorte.conferencia.hash, cf.hash);
    conferirParReprovado(base, meta.meta, cf.hash, meta.ladoPorte.conferencia.hash);
    // bytes do .xopp alterados só no porte também mudam o hash
    pendingPorte[chavePorte].notebooks[0].pagina = 2;
    salvarJson(path.join(mp.raiz, 'pending.json'), pendingPorte);
    writeFileSync(xoppPorte, 'xopp gzip sintetico alterado\n');
    const outro = conferir('plano-congelado', mf, mp, cf.hash);
    assert.notEqual(outro.ladoPorte.conferencia.hash, cf.hash);
    conferirParReprovado(base, outro.meta, cf.hash, outro.ladoPorte.conferencia.hash);
  });
});

test('cards/chat-library: fiel (cards/<hash>.json, raiz) e porte (estudo/) convergem na forma canônica', () => {
  comBase((base) => {
    const fiel = path.join(base, 'fiel');
    const porte = path.join(base, 'porte');
    const opcoes = {instanteMs: INSTANTE, tema: 'claro'};
    const mf = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'fiel', raiz: fiel});
    const mp = montarEstadoTravado('mesa-limpa', {...opcoes, lado: 'porte', raiz: porte});
    const cartao = {schemaVersion: 1, id: 'card-11111111-2222-4333-8444-555555555555', kind: 'note',
      createdAt: INSTANTE, state: {$: 'NoteStatus.Pending'}, title: 'Nota sintética', content: 'Resumo'};
    escrever(path.join(fiel, 'cards', 'chave.json'), JSON.stringify({schemaVersion: 1, session: '/fiel/s.json', cards: [{...cartao, session: '/fiel/s.json'}]}));
    salvarJson(path.join(porte, 'estudo', 'cards.json'), {sessions: {chave: {session: 'tutor/ses_local_1', cards: [{...cartao, session: 'tutor/ses_local_1'}]}}});
    salvarJson(path.join(fiel, 'chat-library.json'), {version: 1, items: {['["curso-b1","conversations/s.json"]']: {title: 'Equações', topic: 'Álgebra', favorite: true}}});
    salvarJson(path.join(porte, 'estudo', 'chat-library.json'), {version: 1, items: {['["curso-b1","tutor/ses_local_1"]']: {title: 'Equações', topic: 'Álgebra', favorite: true}}});
    const cf = conferirEstadoTravado({nome: 'mesa-limpa', lado: 'fiel', raiz: fiel, hashDeclarado: mf.hash});
    const cp = conferirEstadoTravado({nome: 'mesa-limpa', lado: 'porte', raiz: porte, hashDeclarado: mp.hash});
    assert.equal(cf.hash, cp.hash);
    salvarJson(path.join(porte, 'estudo', 'chat-library.json'), {version: 1, items: {chave: {title: 'Outro rótulo', topic: 'Álgebra', favorite: true}}});
    assert.notEqual(conferirEstadoTravado({nome: 'mesa-limpa', lado: 'porte', raiz: porte, hashDeclarado: mp.hash}).hash, cf.hash);
  });
});

test('binário .xopp/.pdf não referenciado no estado (caderno da semente) entra pelo nome + sha256 e muda o hash', () => {
  comBase((base) => {
    const fiel = path.join(base, 'fiel');
    const porte = path.join(base, 'porte');
    const opcoes = {instanteMs: INSTANTE, tema: 'claro'};
    escrever(path.join(fiel, 'caderno-sintetico.xopp'), 'xopp caderno\n');
    escrever(path.join(porte, 'caderno-sintetico.xopp'), 'xopp caderno\n');
    const mf = montarEstadoTravado('plano-congelado', {...opcoes, lado: 'fiel', raiz: fiel});
    const mp = montarEstadoTravado('plano-congelado', {...opcoes, lado: 'porte', raiz: porte});
    assert.equal(mf.hash, mp.hash);
    writeFileSync(path.join(porte, 'caderno-sintetico.xopp'), 'xopp caderno alterado\n');
    const {meta, ladoPorte} = conferir('plano-congelado', mf, mp);
    assert.notEqual(ladoPorte.conferencia.hash, mf.hash);
    conferirParReprovado(base, meta, mf.hash, ladoPorte.conferencia.hash);
  });
});
