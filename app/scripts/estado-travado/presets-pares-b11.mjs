// @ts-check
/* Presets legados dos pares B.11 (lote B): attach, exportwhere, openimage,
   r3par, b11d2d3 e b11d23phone; instante por parâmetro. */
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {CURSO_ID, INSTANTE_CONGELADO_MS, MARCADOR_PADRAO, escreverSementeMesaLimpa, rotuloDe} from './nucleo.mjs';
const NOME_MATERIAL_R3PAR = 'Aula-sintetica.pdf';

function exigirOpcoesLegadas(nomeFuncao, opcoes, campos) {
  if (!opcoes || typeof opcoes !== 'object') {
    throw new Error(`${nomeFuncao}: opções=${JSON.stringify(opcoes)}; esperado objeto com ${campos.join(', ')}`);
  }
  for (const campo of campos) {
    const valor = opcoes[campo];
    const valido = typeof valor === 'string' ? valor !== '' : typeof valor === 'number' && Number.isFinite(valor);
    if (!valido) {
      throw new Error(`${nomeFuncao}: ${campo}=${JSON.stringify(valor)}; esperado texto não vazio ou número finito`);
    }
  }
}

function caminhoSessaoFielLegada(runtime, inicioSessao) {
  return path.join(runtime, `pi-${inicioSessao}.jsonl`);
}

function gravarConfigFielLegado({userDataDir, runtime, vault, pastaCurso, opencodePath}) {
  mkdirSync(userDataDir, {recursive: true});
  writeFileSync(path.join(userDataDir, 'config.json'), JSON.stringify({
    vaultPath: vault, runtimePath: runtime, opencodePath,
    courses: [{id: CURSO_ID, name: MARCADOR_PADRAO, path: pastaCurso}],
  }, null, 1));
}

function deskFielLegado(runtime, inicioSessao, tema, bounds, extras = {}) {
  const sessao = caminhoSessaoFielLegada(runtime, inicioSessao);
  return {
    courseStates: {[CURSO_ID]: {session: sessao, sessions: [{path: sessao, started: inicioSessao, preview: 'sessão'}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    bounds, uiLanguage: 'pt-BR', releaseNotesSeen: '1.5.3', ...extras,
  };
}

function gravarDeskFielLegado(runtime, inicioSessao, tema, bounds, extras = {}) {
  writeFileSync(path.join(runtime, 'desk.json'), JSON.stringify(deskFielLegado(runtime, inicioSessao, tema, bounds, extras)));
}

function bytesPdfR3parLegado() {
  const objeto = (n, corpo) => `${n} 0 obj\n${corpo}\nendobj\n`;
  const paginas = objeto(3, '<< /Type /Pages /Kids [4 0 R] /Count 1 >>');
  const pagina = objeto(4, '<< /Type /Page /Parent 3 0 R /MediaBox [0 0 200 200] /Contents 5 0 R /Resources << /Font << /F1 6 0 R >> >> >>');
  const conteudo = 'BT /F1 12 Tf 20 180 Td (Sintetico B11 R3) Tj ET';
  const fluxo = objeto(5, `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`);
  const fonte = objeto(6, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const catalogo = objeto(1, '<< /Type /Catalog /Pages 3 0 R >>');
  const corpos = `${objeto(2, '<< /Producer (sintetico-b11-r3par) >>')}${catalogo}${paginas}${pagina}${fluxo}${fonte}`;
  return Buffer.from(`%PDF-1.4\n${corpos}trailer\n<< /Size 7 /Root 1 0 R >>\n%%EOF\n`, 'utf8');
}

function escreverMesaBackupLegado(runtime, destino) {
  writeFileSync(path.join(runtime, 'mesa-backup.json'), `${JSON.stringify({destination: destino}, null, 1)}\n`);
}

function presetMesaPorteLegado({base, runtimeDir, inicioSessao, opencodePath, bounds, instanteMs = INSTANTE_CONGELADO_MS}) {
  const runtime = runtimeDir;
  const vault = path.join(base, 'vault-sintetico');
  const pastaCurso = path.join(base, 'curso-sintetico');
  mkdirSync(path.join(vault, 'Summa'), {recursive: true});
  mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  mkdirSync(path.join(runtime, 'estudo'), {recursive: true});
  writeFileSync(path.join(runtime, 'config.json'), JSON.stringify({
    vaultPath: vault, runtimePath: runtime, opencodePath, uiLanguage: 'pt-BR',
    courses: [{id: CURSO_ID, name: MARCADOR_PADRAO, path: pastaCurso}],
  }, null, 1));
  const mesaLimpa = escreverSementeMesaLimpa(path.join(runtime, 'estudo'), instanteMs);
  writeFileSync(path.join(runtime, 'estado.json'), JSON.stringify({
    theme: 'light', uiLanguage: 'pt-BR', chatWidth: 390,
    bounds, studyPlan: mesaLimpa.plano, releaseNotesSeen: '1.5.3',
  }));
  writeFileSync(path.join(runtime, 'estudo', 'tutor-sessoes.json'), JSON.stringify({
    counter: 2, current: 'ses_local_1',
    sessions: [{
      id: 'ses_local_1', path: 'tutor/ses_local_1',
      started: inicioSessao, label: rotuloDe(inicioSessao), preview: '', engine: 'opencode', origin: 'mesa', model: '',
    }],
  }));
  return {runtime, vault, pastaCurso, mesaLimpa};
}

/** @param {{base: string, userDataDir: string, runtimeDir: string, opencodePath: string, inicioSessao: number, nomeAnexo: string}} opcoes */
export function presetB11attachFiel(opcoes) {
  exigirOpcoesLegadas('presetB11attachFiel', opcoes, ['base', 'userDataDir', 'runtimeDir', 'opencodePath', 'inicioSessao', 'nomeAnexo']);
  const {base, userDataDir, runtimeDir, opencodePath, inicioSessao, nomeAnexo} = opcoes;
  const vault = path.join(base, 'vault-sintetico');
  const pastaCurso = path.join(base, 'curso-sintetico');
  mkdirSync(path.join(vault, 'Summa'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(caminhoSessaoFielLegada(runtimeDir, inicioSessao), '');
  gravarConfigFielLegado({userDataDir, runtime: runtimeDir, vault, pastaCurso, opencodePath});
  mkdirSync(path.join(runtimeDir, 'anexo-sintetico'), {recursive: true});
  return {runtime: runtimeDir, caminhoAnexo: path.join(runtimeDir, 'anexo-sintetico', nomeAnexo)};
}

/** @param {{runtimeDir: string, inicioSessao: number, tema: string}} opcoes */
export function definirTemaB11attachFiel(opcoes) {
  exigirOpcoesLegadas('definirTemaB11attachFiel', opcoes, ['runtimeDir', 'inicioSessao', 'tema']);
  gravarDeskFielLegado(opcoes.runtimeDir, opcoes.inicioSessao, opcoes.tema,
    {x: 69, y: 49, width: 1191, height: 763}, {chatWidth: 390, pdfSplit: 0.5});
}

/** @param {{base: string, runtimeDir: string, inicioSessao: number, opencodePath: string, nomeAnexo: string, instanteMs?: number}} opcoes */
export function presetB11attachPorte(opcoes) {
  exigirOpcoesLegadas('presetB11attachPorte', opcoes, ['base', 'runtimeDir', 'inicioSessao', 'opencodePath', 'nomeAnexo']);
  const basePaths = presetMesaPorteLegado({...opcoes, bounds: {x: 69, y: 49, width: 1191, height: 763}});
  mkdirSync(path.join(opcoes.runtimeDir, 'anexo-sintetico'), {recursive: true});
  return {runtime: basePaths.runtime, caminhoAnexo: path.join(opcoes.runtimeDir, 'anexo-sintetico', opcoes.nomeAnexo)};
}

/** @param {{runtimeDir: string, tema: string}} opcoes */
export function definirTemaB11attachPorte(opcoes) {
  exigirOpcoesLegadas('definirTemaB11attachPorte', opcoes, ['runtimeDir', 'tema']);
  const caminho = path.join(opcoes.runtimeDir, 'estado.json');
  const estado = JSON.parse(readFileSync(caminho, 'utf8'));
  estado.theme = opcoes.tema === 'escuro' ? 'dark' : 'light';
  writeFileSync(caminho, JSON.stringify(estado, null, 1));
}

/** @param {{base: string, userDataDir: string, runtimeDir: string, opencodePath: string, inicioSessao: number}} opcoes */
export function presetExportwhereFiel(opcoes) {
  exigirOpcoesLegadas('presetExportwhereFiel', opcoes, ['base', 'userDataDir', 'runtimeDir', 'opencodePath', 'inicioSessao']);
  const {base, userDataDir, runtimeDir, opencodePath, inicioSessao} = opcoes;
  const vault = path.join(base, 'vault-sintetico');
  const pastaCurso = path.join(base, 'curso-sintetico');
  mkdirSync(vault, {recursive: true});
  mkdirSync(path.join(vault, 'Summa'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  const sessao = caminhoSessaoFielLegada(runtimeDir, inicioSessao);
  writeFileSync(sessao, '');
  gravarDeskFielLegado(runtimeDir, inicioSessao, 'claro', {x: 0, y: 0, width: 1191, height: 763});
  writeFileSync(path.join(runtimeDir, 'desk-ui.json'), JSON.stringify({sidebarWidth: 392}));
  gravarConfigFielLegado({userDataDir, runtime: runtimeDir, vault, pastaCurso, opencodePath});
  return {runtime: runtimeDir, vault, pastaCurso, fake: opencodePath, sessao};
}

/** @param {{runtimeDir: string, inicioSessao: number, tema: string}} opcoes */
export function definirTemaExportwhereFiel(opcoes) {
  exigirOpcoesLegadas('definirTemaExportwhereFiel', opcoes, ['runtimeDir', 'inicioSessao', 'tema']);
  gravarDeskFielLegado(opcoes.runtimeDir, opcoes.inicioSessao, opcoes.tema, {x: 0, y: 0, width: 1191, height: 763});
}

/** @param {{base: string, runtimeDir: string, inicioSessao: number, opencodePath: string, instanteMs?: number}} opcoes */
export function presetExportwherePorte(opcoes) {
  exigirOpcoesLegadas('presetExportwherePorte', opcoes, ['base', 'runtimeDir', 'inicioSessao', 'opencodePath']);
  return presetMesaPorteLegado({...opcoes, bounds: {x: 20, y: 40, width: 1191, height: 763}});
}

/** @param {{base: string, userDataDir: string, runtimeDir: string, opencodePath: string, inicioSessao: number}} opcoes */
export function presetOpenimageFiel(opcoes) {
  exigirOpcoesLegadas('presetOpenimageFiel', opcoes, ['base', 'userDataDir', 'runtimeDir', 'opencodePath', 'inicioSessao']);
  const {base, userDataDir, runtimeDir, opencodePath, inicioSessao} = opcoes;
  const vault = path.join(base, 'vault-sintetico');
  const pastaCurso = path.join(base, 'curso-sintetico');
  mkdirSync(path.join(vault, 'Summa'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  mkdirSync(runtimeDir, {recursive: true});
  writeFileSync(caminhoSessaoFielLegada(runtimeDir, inicioSessao), '');
  writeFileSync(path.join(runtimeDir, 'desk-ui.json'), JSON.stringify({sidebarWidth: 392}));
  gravarConfigFielLegado({userDataDir, runtime: runtimeDir, vault, pastaCurso, opencodePath});
  const pastaPng = path.join(runtimeDir, 'learning', 'saida');
  mkdirSync(pastaPng, {recursive: true});
  return {runtime: runtimeDir, vault, caminhoPng: path.join(pastaPng, 'figura-openimage.png')};
}

/** @param {{runtimeDir: string, inicioSessao: number, tema: string}} opcoes */
export function definirTemaOpenimageFiel(opcoes) {
  exigirOpcoesLegadas('definirTemaOpenimageFiel', opcoes, ['runtimeDir', 'inicioSessao', 'tema']);
  gravarDeskFielLegado(opcoes.runtimeDir, opcoes.inicioSessao, opcoes.tema, {x: 0, y: 0, width: 1191, height: 763});
}

/** @param {{base: string, runtimeDir: string, inicioSessao: number, opencodePath: string, instanteMs?: number}} opcoes */
export function presetOpenimagePorte(opcoes) {
  exigirOpcoesLegadas('presetOpenimagePorte', opcoes, ['base', 'runtimeDir', 'inicioSessao', 'opencodePath']);
  const basePaths = presetMesaPorteLegado({...opcoes, bounds: {x: 20, y: 40, width: 1190, height: 763}});
  const pastaPng = path.join(opcoes.runtimeDir, 'saida');
  mkdirSync(pastaPng, {recursive: true});
  return {runtime: basePaths.runtime, caminhoPng: path.join(pastaPng, 'figura-openimage.png')};
}

/** @param {{base: string, userDataDir: string, runtimeDir: string, opencodePath: string, inicioSessao: number, areaDestino: string}} opcoes */
export function presetR3parFiel(opcoes) {
  exigirOpcoesLegadas('presetR3parFiel', opcoes, ['base', 'userDataDir', 'runtimeDir', 'opencodePath', 'inicioSessao', 'areaDestino']);
  const {base, userDataDir, runtimeDir, opencodePath, inicioSessao, areaDestino} = opcoes;
  const vault = path.join(base, 'vault-sintetico');
  const pastaCurso = path.join(base, 'curso-sintetico');
  const destino = path.join(areaDestino, 'backup-destino');
  mkdirSync(path.join(vault, 'Summa'), {recursive: true});
  mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  mkdirSync(destino, {recursive: true});
  mkdirSync(path.join(runtimeDir, 'learning', 'Courses', CURSO_ID), {recursive: true});
  writeFileSync(path.join(pastaCurso, NOME_MATERIAL_R3PAR), bytesPdfR3parLegado());
  writeFileSync(caminhoSessaoFielLegada(runtimeDir, inicioSessao), '');
  writeFileSync(path.join(runtimeDir, 'desk-ui.json'), JSON.stringify({sidebarWidth: 392}));
  gravarConfigFielLegado({userDataDir, runtime: runtimeDir, vault, pastaCurso, opencodePath});
  escreverMesaBackupLegado(runtimeDir, destino);
  return {runtime: runtimeDir, vault, pastaCurso, destino};
}

/** @param {{runtimeDir: string, destino: string, importada: string, inicioSessao: number, tema: string}} opcoes */
export function prepararTemaR3parFiel(opcoes) {
  exigirOpcoesLegadas('prepararTemaR3parFiel', opcoes, ['runtimeDir', 'destino', 'importada', 'inicioSessao', 'tema']);
  const {runtimeDir, destino, importada, inicioSessao, tema} = opcoes;
  rmSync(destino, {recursive: true, force: true});
  mkdirSync(destino, {recursive: true});
  escreverMesaBackupLegado(runtimeDir, destino);
  rmSync(importada, {recursive: true, force: true});
  mkdirSync(importada, {recursive: true});
  gravarDeskFielLegado(runtimeDir, inicioSessao, tema, {x: 69, y: 49, width: 1191, height: 763});
}

/** @param {{base: string, runtimeDir: string, inicioSessao: number, opencodePath: string, areaDestino: string, instanteMs?: number}} opcoes */
export function presetR3parPorte(opcoes) {
  exigirOpcoesLegadas('presetR3parPorte', opcoes, ['base', 'runtimeDir', 'inicioSessao', 'opencodePath', 'areaDestino']);
  const destino = path.join(opcoes.areaDestino, 'backup-destino');
  const basePaths = presetMesaPorteLegado({...opcoes, bounds: {x: 69, y: 49, width: 1191, height: 763}});
  mkdirSync(destino, {recursive: true});
  writeFileSync(path.join(basePaths.pastaCurso, NOME_MATERIAL_R3PAR), bytesPdfR3parLegado());
  escreverMesaBackupLegado(opcoes.runtimeDir, destino);
  return {runtime: opcoes.runtimeDir, vault: basePaths.vault, pastaCurso: basePaths.pastaCurso, destino};
}

/** @param {{runtimeDir: string, destino: string, importada: string}} opcoes */
export function prepararTemaR3parPorte(opcoes) {
  exigirOpcoesLegadas('prepararTemaR3parPorte', opcoes, ['runtimeDir', 'destino', 'importada']);
  const {runtimeDir, destino, importada} = opcoes;
  rmSync(destino, {recursive: true, force: true});
  mkdirSync(destino, {recursive: true});
  escreverMesaBackupLegado(runtimeDir, destino);
  rmSync(importada, {recursive: true, force: true});
  mkdirSync(importada, {recursive: true});
}

/** @param {{runtime: string, homeIso: string, opencodePath: string, tema: string, agoraIso: string, criarSessao: (opcoes: {runtime: string, courseId: string, engine: string}) => string}} opcoes */
export function presetB11d2d3Fiel(opcoes) {
  exigirOpcoesLegadas('presetB11d2d3Fiel', opcoes, ['runtime', 'homeIso', 'opencodePath', 'tema', 'agoraIso']);
  if (typeof opcoes.criarSessao !== 'function') {
    throw new Error(`presetB11d2d3Fiel: criarSessao=${JSON.stringify(typeof opcoes.criarSessao)}; esperado função que crie a conversa nativa`);
  }
  const {runtime, homeIso, opencodePath, tema, agoraIso, criarSessao} = opcoes;
  rmSync(runtime, {recursive: true, force: true});
  rmSync(homeIso, {recursive: true, force: true});
  const pastaCurso = path.join(runtime, 'curso-sintetico');
  mkdirSync(path.join(runtime, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
    vaultPath: runtime, runtimePath: runtime, opencodePath,
    courses: [{id: 'curso-sintetico', name: 'Cálculo ILucas', path: pastaCurso}],
  }, null, 2)}\n`);
  const sessao = criarSessao({runtime, courseId: 'curso-sintetico', engine: 'opencode'});
  if (typeof sessao !== 'string' || sessao === '') {
    throw new Error(`presetB11d2d3Fiel: criarSessao devolveu ${JSON.stringify(sessao)}; esperado caminho da conversa nativa`);
  }
  writeFileSync(path.join(runtime, 'desk.json'), `${JSON.stringify({
    courseId: 'curso-sintetico', session: sessao,
    courseStates: {'curso-sintetico': {session: sessao, sessions: [{path: sessao}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    chatWidth: 390, pdfSplit: 0.5,
    bounds: {x: 69, y: 49, width: 1191, height: 763},
    releaseNotesSeen: '1.5.3',
    pdfs: [],
  }, null, 2)}\n`);
  const dirLivre = path.join(runtime, 'free', 'sessao-prova-d2d3', 'materials');
  mkdirSync(dirLivre, {recursive: true});
  const bytesAula = Buffer.from('%PDF-1.7 aula-base sintética da prova D2D3\n');
  writeFileSync(path.join(dirLivre, 'Aula-base.pdf'), bytesAula);
  writeFileSync(path.join(runtime, 'free', 'sessao-prova-d2d3', 'workspace.json'), `${JSON.stringify({
    version: 2, id: 'sessao-prova-d2d3', title: 'Sessão livre', draft: '',
    nativePath: '',
    materials: [{
      id: 'materials/Aula-base.pdf', name: 'Aula-base.pdf',
      path: path.join(dirLivre, 'Aula-base.pdf'), kind: 'generated',
      bytes: bytesAula.length,
      sha256: createHash('sha256').update(bytesAula).digest('hex'),
      addedAt: agoraIso,
    }],
    promotion: null, rev: 1, createdAt: agoraIso, updatedAt: agoraIso,
  }, null, 2)}\n`);
  return {runtime, sessao};
}

/** @param {{base: string, runtimeDir: string, inicioSessao: number, opencodePath: string, instanteMs?: number}} opcoes */
export function presetB11d23phonePorte(opcoes) {
  exigirOpcoesLegadas('presetB11d23phonePorte', opcoes, ['base', 'runtimeDir', 'inicioSessao', 'opencodePath']);
  return presetMesaPorteLegado({...opcoes, bounds: {x: 20, y: 40, width: 1191, height: 763}});
}

