// @ts-check
/* Par travado Caderno × composer (lado PORTE Tauri): três boots no mesmo
   diretório isolado semeado com a matéria sintética "Estudo (B.1)".
   1) composer: a página sintética chega pela ponte Ambitus real (ouvinte
      Rust + HTTP /mandar-pagina do cliente fake nomeado) e o cartão do
      caderno aparece na bandeja do composer; o traySave persiste em
      pending.json (conferido no disco antes de matar).
   2) reaberto: relança o mesmo diretório; o cartão volta do pending.
   3) caderno: clique real na aba Caderno (fração da janela 1100×700).
   Cada boot fotografa a janela e decodifica o despejo estrutural da sonda
   `estrutura`, recusando estado que não é o do par.
   Uso: node scripts/provar-tauri-caderno-anotacoes.mjs <claro|escuro> [composer|reaberto|caderno|todos] */
import {execFile, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import zlib from 'node:zlib';
import {montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';
import {criarClienteAmbitusFake, esperarPonteAmbitusFake, pngSinteticoAmbitus} from '../testes-fakes/fake-ambitus-cliente.mjs';

const tema = process.argv[2] === 'escuro' ? 'escuro' : 'claro';
const filtro = process.argv[3] || 'todos';
const RAIZ_SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ_SCRIPTS);
const BASE = process.env.CADERNO_PROVA_BASE
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/caderno-anotacoes-prova');
const TEMPLATE = process.env.B7_SEED_DIR
  || path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b7-prova/virgem');
const SAIDA = path.join(RAIZ_PORT, 'capturas-caderno-anotacoes');
const BINARIO = process.env.SUMMA_CADERNO_BUNDLE_APP
  || path.join(BASE, 'SummaTauriCaderno.app/Contents/MacOS/summa-nativo-tauri');
const DIR = path.join(BASE, `porte-caderno-${tema}`);
const MARCADOR = 'Estudo (B.1)';
const CURSO_ID = 'curso-b1';
const XOPP_NOME = 'caderno-sintetico.xopp';
const NOTEBOOK_NOME = 'Caderno sintético';
const PAGINA = 2;
const qualquerEstado = filtro === 'todos';
const INSTANTE_CADERNO_MS = new Date(2026, 11, 15, 14, 32, 0).getTime();
let estadoMontado = null;
let conferenciaAntes = null;

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CADERNO_MS;
  return {
    instanteMs,
    cursoId: CURSO_ID, nomeCurso: MARCADOR, pastaCurso: CURSO_ID,
    rotuloSessao: 'Sessão de 15/12, 14:32',
    fixture: {livros: path.join(TEMPLATE, 'livros'), notas: TEMPLATE},
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'provar-tauri-caderno-anotacoes', estado: 'plano-congelado', lado: 'porte', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
if (!existsSync(BINARIO)) throw new Error(`bundle do porte não achado em ${BINARIO}; esperado build copiado para a base da fatia`);
if (!existsSync(path.join(TEMPLATE, 'livros'))) throw new Error(`template da semente não achado em ${TEMPLATE}/livros; esperado virgem da prova B.7`);

const iso = criarBaseIsolada(`provar-tauri-caderno-${tema}`);
mkdirSync(SAIDA, {recursive: true});
mkdirSync(BASE, {recursive: true});

/** XML sintético de 2 páginas do `.xopp` (mesmos bytes dos dois lados). @returns {Buffer} gzip */
function xoppSintetico() {
  const xml = '<xournal><metadata/><page width="600" height="800">'
    + '<background type="solid" color="#ffffffff" style="plain"/>'
    + '<layer><text x="10" y="20" size="12">Página um</text></layer></page>'
    + '<page width="600" height="800"><background type="solid" color="#ffffffff" style="plain"/>'
    + '<layer><text x="10" y="20" size="12">Página dois</text></layer></page></xournal>';
  return zlib.gzipSync(Buffer.from(xml, 'utf8'));
}

/** Semeia o diretório do porte (fresco, só antes do boot composer). */
function semearPorte() {
  rmSync(DIR, {recursive: true, force: true});
  mkdirSync(DIR, {recursive: true});
  writeFileSync(path.join(DIR, XOPP_NOME), xoppSintetico());
  estadoMontado = montarEstadoTravado('plano-congelado', {
    ...opcoesEstadoTravado(DIR, tema), lado: 'porte', raiz: DIR, tema,
  });
  conferenciaAntes = conferirAntesDoGesto({
    estado: 'plano-congelado', lado: 'porte', raiz: DIR, hashSemente: estadoMontado.hash,
  });
  conferirSementeSintetica(DIR, MARCADOR);
  console.log(`semente do porte: ${DIR} (estado travado hash=${estadoMontado.hash})`);
}

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** @param {number} pid @returns {Promise<string>} "id x,y,w,h" */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}

/**
 * @param {number} pid @param {string} destino @returns {Promise<void>}
 */
async function fotografar(pid, destino) {
  const geo = await geometriaJanela(pid);
  console.log(`janela: ${geo}`);
  const [wid] = geo.split(/\s+/);
  await new Promise((resolve, reject) => {
    execFile('screencapture', ['-x', '-o', '-l', wid, destino], (erro) => (erro ? reject(erro) : resolve()));
  });
  console.log(`foto: ${destino}`);
}

/** @param {number} pid @param {...string} operacoes @returns {Promise<void>} */
function gestos(pid, ...operacoes) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ_SCRIPTS, 'gestos.swift'), String(pid), ...operacoes], (erro, _saida, stderr) => {
      if (erro) reject(new Error(`gestos falhou: ${stderr}`));
      else resolve();
    });
  });
}

/**
 * Sobe a casca com a sonda estrutura e espera a janela (padrão b7).
 * @returns {Promise<{filho: import('node:child_process').ChildProcess}>}
 */
async function subirPorte() {
  const filho = lancarAppIsolado(iso, BINARIO, ['-AppleLanguages', '(pt-BR)'], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: DIR, SUMMA_NATIVO_TEMA: tema,
      SUMMA_NATIVO_LADO_PROVA: 'estrutura', LANG: 'pt_BR.UTF-8', LC_ALL: 'pt_BR.UTF-8',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stderr.on('data', (pedaco) => process.stderr.write(`[casca] ${pedaco}`));
  if (!filho.pid) throw new Error('binário da casca sem pid');
  const limite = Date.now() + 45000;
  for (;;) {
    try {
      const geo = await geometriaJanela(filho.pid).catch(() => '');
      if (geo) break;
    } catch { /* janela ainda não abriu */ }
    if (Date.now() > limite) throw new Error('janela da casca não apareceu em 45 s');
    await esperar(500);
  }
  await esperar(3500);
  return {filho};
}

/** @param {import('node:child_process').ChildProcess} filho @returns {Promise<void>} */
async function derrubar(filho) {
  try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
  await esperar(400);
}

/** @param {string} dir @returns {number} fins de sonda já escritos no desk.log */
function contarFinsEstrutura(dir) {
  let texto = '';
  try { texto += readFileSync(`${path.join(dir, 'desk.log')}.1`, 'utf8'); } catch { /* sem rotação */ }
  try { texto += readFileSync(path.join(dir, 'desk.log'), 'utf8'); } catch { /* log ainda não existe */ }
  return (texto.match(/desk\.estrutura \\?"fim\\?"/g) || []).length;
}

/**
 * Espera a ocorrência nova do fim da sonda (boots repetidos no mesmo dir).
 * @param {number} minimo @returns {Promise<boolean>}
 */
async function esperarEstruturaFim(minimo) {
  const fimLog = Date.now() + 120000;
  while (Date.now() < fimLog) {
    if (contarFinsEstrutura(DIR) >= minimo) return true;
    await esperar(500);
  }
  return false;
}

/**
 * Decodifica o despejo guardado da sonda para a saída do estado.
 * @param {string} estado @returns {{ok: boolean, detalhe: string}}
 */
function decodificarEstrutura(estado) {
  const kept = path.join(DIR, 'ggb-kept', 'sonda-estrutura.kept.json');
  const destino = path.join(SAIDA, `porte-${tema}-${estado}.json`);
  const r = spawnSync(process.execPath, [path.join(RAIZ_SCRIPTS, 'estrutural-do-log.mjs'), kept, destino], {encoding: 'utf8'});
  return {ok: r.status === 0, detalhe: `${String(r.stdout || '').trim()} ${String(r.stderr || '').trim()}`.trim()};
}

/**
 * Confere o despejo decodificado: locale pt-BR (já recusado no decode) e o
 * trecho do estado do par.
 * @param {string} estado @param {string} trecho @returns {boolean}
 */
function despejoTem(estado, trecho) {
  try {
    const bruto = readFileSync(path.join(SAIDA, `porte-${tema}-${estado}.json`), 'utf8');
    const despejo = JSON.parse(bruto);
    const textos = JSON.stringify(despejo);
    const ok = textos.includes(trecho) && String(despejo.locale || '').startsWith('pt');
    console.log(`despejo ${estado}: locale=${despejo.locale} linhas=${(despejo.linhas || []).length} trecho=${ok ? 'sim' : 'NÃO'}`);
    return ok;
  } catch (erro) {
    console.log(`despejo ${estado}: ilegível (${erro instanceof Error ? erro.message : String(erro)})`);
    return false;
  }
}

/** Manda a página sintética pela ponte Ambitus real do porte. @returns {Promise<void>} */
async function mandarPaginaAmbitus() {
  const ponte = path.join(DIR, 'runtime', 'ambitus-bridge.json');
  const identidade = await esperarPonteAmbitusFake(ponte, 60000);
  const cliente = criarClienteAmbitusFake({identidade});
  const caminhoReal = realpathSync(path.join(DIR, XOPP_NOME));
  const corpo = await cliente.mandarPagina({caminho: caminhoReal, pagina: PAGINA, nome: NOTEBOOK_NOME, png: pngSinteticoAmbitus()});
  console.log(`mandar-pagina: ${JSON.stringify(corpo)}`);
  if (corpo?.ok !== true) throw new Error(`mandarPagina recusado: recebido ${JSON.stringify(corpo)}; esperado {ok:true}`);
}

/** Espera o pending.json do disco conter o caderno (prova do salvar). @returns {Promise<boolean>} */
async function esperarPendenteNotebook() {
  const fim = Date.now() + 30000;
  while (Date.now() < fim) {
    try {
      if (readFileSync(path.join(DIR, 'pending.json'), 'utf8').includes(NOTEBOOK_NOME)) return true;
    } catch { /* ainda não gravou */ }
    await esperar(500);
  }
  return false;
}

/**
 * Um boot do estado: sobe, (re)gesta o estado, fotografa, espera a sonda,
 * mata e decodifica conferindo o trecho. Retenta uma vez quando o despejo
 * saiu antes do gesto (corrida sonda×gesto medida nas varreduras).
 * @param {string} estado @param {string} trecho @param {(pid: number) => Promise<void>} gesto
 * @returns {Promise<boolean>}
 */
async function bootEstado(estado, trecho, gesto) {
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    const finsAntes = contarFinsEstrutura(DIR);
    const {filho} = await subirPorte();
    try {
      await gesto(filho.pid);
      await fotografar(filho.pid, path.join(SAIDA, `porte-${tema}-${estado}.png`));
      gravarEstadoPosGestoLado({
        estado: 'plano-congelado', lado: 'porte', raiz: DIR,
        hashSemente: estadoMontado.hash, roteiro: `caderno-anotacoes/${estado}`,
        antes: conferenciaAntes, caminhoPar: path.join(SAIDA, `estado-${tema}-${estado}.json`),
      });
      const fim = await esperarEstruturaFim(finsAntes + 1);
      console.log(`sonda ${estado} tentativa ${tentativa}: fim=${fim}`);
    } finally { await derrubar(filho); }
    const dec = decodificarEstrutura(estado);
    console.log(`decode ${estado}: ${dec.detalhe}`);
    if (dec.ok && despejoTem(estado, trecho)) return true;
    console.log(`boot ${estado} tentativa ${tentativa} sem o estado no despejo; repetindo`);
  }
  return false;
}

const resultados = {};
if (qualquerEstado || filtro === 'composer') {
  semearPorte();
  resultados.composer = await bootEstado('composer', 'pág. 2', async () => {
    await mandarPaginaAmbitus();
    const salvo = await esperarPendenteNotebook();
    console.log(`pending com caderno: ${salvo ? 'sim' : 'NÃO (reabertura sem prova)'}`);
    if (!salvo) throw new Error('pending.json sem o caderno após mandar-pagina; esperado nome sintético no disco');
  });
}
if (qualquerEstado || filtro === 'reaberto') {
  if (!existsSync(path.join(DIR, 'livros'))) semearPorte();
  resultados.reaberto = await bootEstado('reaberto', 'pág. 2', async () => {});
}
if (qualquerEstado || filtro === 'caderno') {
  if (!existsSync(path.join(DIR, 'livros'))) semearPorte();
  resultados.caderno = await bootEstado('caderno', 'Caderno de revisão', async (pid) => {
    /* Alternar Caderno↔Livros mantém a sonda acordada (mutação a cada
       ciclo, padrão do cenário estatisticas do b7) até depois do batimento
       de estudo de 15 s, que repinta a contagem/título da aba; o despejo
       sai no silêncio final já com o título (medido: ausente aos 12 s). */
    const ops = [];
    for (let ciclo = 0; ciclo < 3; ciclo += 1) {
      ops.push('click', '0.243', '0.075', 'wait', '2500', 'click', '0.459', '0.075', 'wait', '2500');
    }
    ops.push('activate', 'click', '0.243', '0.075', 'wait', '3000');
    await gestos(pid, ...ops);
  });
}
console.log(`resultado porte ${tema}: ${JSON.stringify(resultados)}`);
if (Object.values(resultados).some((v) => !v)) process.exitCode = 2;
