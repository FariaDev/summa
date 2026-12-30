// @ts-check
/* Presets legados dos roteiros B.3/B.4/B.5/B.6/B.9/G4 e dos portes
   B.6/B.8/G4: preservam byte a byte o runtime de antes da migração. */
import {copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {INSTANTE_CONGELADO_MS, UUID_SESSAO_SINTETICA, gravarJson} from './nucleo.mjs';
const CURSO_ESTUDO_B1 = 'curso-estudo-b1';
const MARCADOR_ESTUDO_B1 = 'Estudo (B.1)';
function criarSessaoLegada(raiz, cursoId, instanteMs, criarSessao) {
  if (typeof criarSessao === 'function') return criarSessao({runtime: raiz, courseId: cursoId, engine: 'opencode'});
  const dir = path.join(raiz, 'conversations');
  mkdirSync(dir, {recursive: true});
  const arquivo = path.join(dir, `opencode-${UUID_SESSAO_SINTETICA}.json`);
  const started = Number.isFinite(instanteMs) ? instanteMs : INSTANTE_CONGELADO_MS;
  writeFileSync(arquivo, JSON.stringify({schemaVersion: 1, engine: 'opencode', id: UUID_SESSAO_SINTETICA,
    nativeSessionId: null, nativeEstablished: false, courseId: cursoId, started, preview: ''}));
  return arquivo;
}
function configCursoB1(raiz, pastaCurso, estrutura, paineis) {
  const curso = {id: CURSO_ESTUDO_B1, name: MARCADOR_ESTUDO_B1, path: pastaCurso, folder: pastaCurso,
    workspaceId: CURSO_ESTUDO_B1, live: {structure: estrutura}};
  return {vaultPath: raiz, courses: [curso], desk: {panels: {[CURSO_ESTUDO_B1]: paineis}}};
}
function deskEstudoB1(sessao, tema, uiLanguage, pdfs, extras = {}) {
  const curso = {session: sessao, sessions: [{path: sessao}]};
  return {courseId: CURSO_ESTUDO_B1, session: sessao, courseStates: {[CURSO_ESTUDO_B1]: curso}, theme: tema === 'escuro' ? 'dark' : 'light', uiLanguage, ...extras, pdfs};
}
/** Runtime fiel da matéria Estudo (B.1) com PDF sintético (B.3/B.4/B.6/G4). */
export function montarRuntimeEstudoB1(opcoes = {}) {
  const {raiz, tema = 'claro', idioma = 'pt', pdfOrigem, pdfObrigatorio = false,
    releaseNotesSeen, limparRaiz = false, instanteMs = INSTANTE_CONGELADO_MS, criarSessao} = opcoes;
  if (typeof raiz !== 'string' || raiz === '') throw new Error(`montarRuntimeEstudoB1: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  if (limparRaiz === true) rmSync(raiz, {recursive: true, force: true});
  const pastaCurso = path.join(raiz, MARCADOR_ESTUDO_B1);
  for (const dir of ['config', MARCADOR_ESTUDO_B1, 'home', 'tmp']) mkdirSync(path.join(raiz, dir), {recursive: true});
  const pdfCopiado = path.join(pastaCurso, 'sintetico-1000.pdf');
  if (!existsSync(pdfCopiado) && (pdfObrigatorio || existsSync(pdfOrigem))) copyFileSync(pdfOrigem, pdfCopiado);
  const estrutura = [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}];
  const paineis = [{label: 'Enunciado', document: 'sintetico-1000.pdf', page: 1}, {label: 'Formulário & apoio', toggle: 'Formulário'}];
  gravarJson(path.join(raiz, 'config.json'), configCursoB1(raiz, pastaCurso, estrutura, paineis), 2);
  const sessao = criarSessaoLegada(raiz, CURSO_ESTUDO_B1, instanteMs, criarSessao);
  const extras = releaseNotesSeen === undefined ? {} : {releaseNotesSeen};
  const desk = deskEstudoB1(sessao, tema, idioma === 'en' ? 'en' : 'pt-BR', [{path: pdfCopiado, page: 1}], extras);
  gravarJson(path.join(raiz, 'desk.json'), desk, 2);
  return desk;
}
/** Runtime fiel da B.5: painel vazio, matéria com aba de chat, sem PDF. */
export function montarRuntimeEstudoB1Chat(opcoes = {}) {
  const {raiz, tema = 'claro', instanteMs = INSTANTE_CONGELADO_MS, criarSessao} = opcoes;
  if (typeof raiz !== 'string' || raiz === '') throw new Error(`montarRuntimeEstudoB1Chat: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  if (existsSync(path.join(raiz, 'desk.json'))) return {montado: false, desk: null};
  const pastaCurso = path.join(raiz, MARCADOR_ESTUDO_B1);
  for (const dir of ['config', MARCADOR_ESTUDO_B1, 'home', 'tmp']) mkdirSync(path.join(raiz, dir), {recursive: true});
  const estrutura = [{id: 'chat', label: 'Sessão', type: 'chat'}];
  const paineis = [{label: 'Enunciado', empty: true}, {label: 'Formulário & apoio', toggle: 'Formulário'}];
  gravarJson(path.join(raiz, 'config.json'), configCursoB1(raiz, pastaCurso, estrutura, paineis), 2);
  const sessao = criarSessaoLegada(raiz, CURSO_ESTUDO_B1, instanteMs, criarSessao);
  const desk = deskEstudoB1(sessao, tema, 'pt-BR', []);
  gravarJson(path.join(raiz, 'desk.json'), desk, 2);
  return {montado: true, desk};
}
function textoPdfMinimoB9() {
  const objetos = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length 44 >>\nstream\nBT /F1 24 Tf 72 720 Td (B9) Tj ET\nendstream', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf = '%PDF-1.4\n';
  const desloc = [];
  objetos.forEach((corpo, i) => { desloc.push(pdf.length); pdf += `${i + 1} 0 obj\n${corpo}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const d of desloc) pdf += `${String(d).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}
/** Runtime fiel da B.9: curso-b9, PDF mínimo sintético e releaseNotesSeen/cena. */
export function montarRuntimeEstudoB9(opcoes = {}) {
  const {raiz, base, tema = 'claro', cenario = 'novidades', instanteMs = INSTANTE_CONGELADO_MS, criarSessao} = opcoes;
  if (typeof raiz !== 'string' || raiz === '' || typeof base !== 'string' || base === '') {
    throw new Error(`montarRuntimeEstudoB9: raiz=${JSON.stringify(raiz)} base=${JSON.stringify(base)}; esperado caminhos não vazios`);
  }
  const cursoId = 'curso-b9';
  const cursoPasta = path.join(raiz, cursoId);
  mkdirSync(cursoPasta, {recursive: true});
  const pdf = path.join(cursoPasta, 'sintetico-b9.pdf');
  const textoPdf = textoPdfMinimoB9();
  writeFileSync(pdf, textoPdf);
  writeFileSync(path.join(base, 'soltado-b9.pdf'), textoPdf);
  const curso = {id: cursoId, name: 'Estudo (B.9)', path: cursoPasta, folder: cursoPasta, workspaceId: cursoId,
    live: {structure: [{id: 'leitura-1', label: 'Enunciado', type: 'pdf'}]}};
  gravarJson(path.join(raiz, 'config.json'), {vaultPath: raiz, courses: [curso],
    desk: {panels: {[cursoId]: [{label: 'Enunciado', document: 'sintetico-b9.pdf', page: 1}]}}}, 2);
  const sessao = criarSessaoLegada(raiz, cursoId, instanteMs, criarSessao);
  const desk = {
    courseId: cursoId, session: sessao, courseStates: {[cursoId]: {session: sessao, sessions: [{path: sessao}]}},
    theme: tema === 'escuro' ? 'dark' : 'light', uiLanguage: 'pt-BR', pdfs: [{path: pdf, page: 1}],
    releaseNotesSeen: cenario === 'novidades' ? '1.4.0' : '1.5.3',
    ...(cenario === 'janela' ? {bounds: {x: 240, y: 120, width: 1300, height: 860}} : {}),
  };
  gravarJson(path.join(raiz, 'desk.json'), desk, 2);
  return desk;
}
/** Porte B.6: copia o PDF sintético para `<raiz>/dados` quando a origem existe. */
export function prepararPdfPorteB6({raiz, pdfOrigem}) {
  mkdirSync(path.join(raiz, 'dados'), {recursive: true});
  const pdfNaPasta = path.join(raiz, 'dados', 'sintetico-1000.pdf');
  if (!existsSync(pdfNaPasta) && existsSync(pdfOrigem)) copyFileSync(pdfOrigem, pdfNaPasta);
}
/** Porte B.6 cenário virgem: limites da janela e idioma pt-BR (JSON compacto). */
export function montarRuntimeVirgemPorteB6({raiz, largura = 1200}) {
  gravarJson(path.join(raiz, 'janela-limites.json'), {x: 40, y: 50, width: largura, height: 700}, 0);
  gravarJson(path.join(raiz, 'estado.json'), {uiLanguage: 'pt-BR'}, 0);
}
/** Porte B.6 cenário config: espelha desk.json da origem em estado.json ou grava config mínimo. */
export function montarRuntimeConfigPorteB6({raiz, tema = 'claro', origem = '', marcador = MARCADOR_ESTUDO_B1}) {
  if (origem) {
    cpSync(origem, raiz, {recursive: true});
    const caminhoDesk = path.join(raiz, 'desk.json');
    if (!existsSync(caminhoDesk)) return null;
    const desk = JSON.parse(readFileSync(caminhoDesk, 'utf8'));
    gravarJson(path.join(raiz, 'estado.json'), {...desk,
      theme: typeof desk.theme === 'string' ? desk.theme : (tema === 'escuro' ? 'dark' : 'light'),
      uiLanguage: typeof desk.uiLanguage === 'string' ? desk.uiLanguage : 'pt-BR'}, 0);
    return null;
  }
  const pastaCurso = path.join(raiz, 'curso-b6');
  mkdirSync(pastaCurso, {recursive: true});
  gravarJson(path.join(raiz, 'config.json'), {vaultPath: '', runtimePath: raiz, piPath: '', claudePath: '',
    xournalPath: '', opencodePath: '', courses: [{id: 'curso-b6', name: marcador, path: pastaCurso, color: '#graphite'}], hiddenCourses: []}, 0);
  gravarJson(path.join(raiz, 'estado.json'), {theme: tema === 'escuro' ? 'dark' : 'light', chatWidth: 390, pdfSplit: 0.5,
    releaseNotesSeen: '1.5.3', uiLanguage: 'pt-BR'}, 0);
  return null;
}
/** Porte B.8: copia o runtime B.7 (ou repõe do zero) para a pasta da semente. */
export function prepararRuntimeB7Porte({origem, destino, forcar = false}) {
  if (forcar === true) {
    rmSync(destino, {recursive: true, force: true});
    cpSync(origem, destino, {recursive: true});
    return {resetou: true, copiou: false};
  }
  if (existsSync(path.join(destino, 'config.json'))) return {resetou: false, copiou: false};
  if (!existsSync(origem)) throw new Error(`semente B.7 não achada em ${JSON.stringify(origem)}; esperado runtime semeado em casca-b7-prova/virgem`);
  cpSync(origem, destino, {recursive: true});
  return {resetou: false, copiou: true};
}
/** Porte G4: copia o runtime fiel e espelha desk.json em estado.json (tema/idioma/novidades). */
export function montarEspelhoPorteG4({origem, destino, tema = 'claro', cenario = 'paleta'}) {
  cpSync(origem, destino, {recursive: true});
  const caminhoDesk = path.join(destino, 'desk.json');
  const desk = existsSync(caminhoDesk) ? JSON.parse(readFileSync(caminhoDesk, 'utf8')) : {};
  const estado = {...desk, theme: tema === 'escuro' ? 'dark' : 'light', uiLanguage: 'pt-BR', releaseNotesSeen: cenario === 'novidades' ? '1.4.0' : '1.5.3'};
  gravarJson(path.join(destino, 'estado.json'), estado, 2);
  return estado;
}

