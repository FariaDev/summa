// @ts-check
/* Prova GUI da B.11 fatia 5 (bundle .app, HOME/casca isolados, tutor fake):
   - lado <tema>: a sonda SUMMA_NATIVO_LADO_PROVA=lado clica o alternador do
     chat lateral, envia "o que é limite?" e a foto é a janela com o turno
     liquidado na coluna lateral (a conversa principal intocada).
   - detach <tema>: o mesmo com =detach (clique de soltar ao fim); a prova é
     a foto da tela inteira, que pega a janela lateral onde ela nascer.
   - passividade <tema>: =passividade envia quatro "e agora?" curtos na
     conversa principal (sem tentar resolver); a foto mostra o aviso.
   Varredura G3: com SUMMA_NATIVO_LADO_PROVA=estrutura no ambiente do
   chamador e SUMMA_B11F5_RUNTIME_ORIGEM=<runtime liquidado>, o script
   relança sobre a conversa já liquidada só para a sonda despejar a
   estrutura (a foto sai antes do despejo, como no b6).
   Uso: node scripts/provar-tauri-b11f5.mjs <lado|detach|passividade> <claro|escuro> */
import {spawn, execFile} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync} from 'node:fs';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {gerarPdfSintetico} from './gerar-pdf-sintetico.mjs';
import {INSTANTE_CONGELADO_MS, montarEstadoTravado} from './semente-estado-travado.mjs';
import {conferirAntesDoGesto, executarModoSeco, gravarEstadoPosGestoLado} from './estado-par-captura.mjs';
import {OPCOES_SIDECHAT_LATERAL} from './par-telas/sidechat-apoio.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const execFileP = promisify(execFile);
const cenario = process.argv[2];
const tema = process.argv[3] === 'escuro' ? 'escuro' : 'claro';
if (cenario !== 'lado' && cenario !== 'detach' && cenario !== 'passividade') {
  throw new Error(`uso: provar-tauri-b11f5.mjs <lado|detach|passividade> <claro|escuro>; recebido ${cenario}`);
}
const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PORT = path.dirname(RAIZ);
const BASE = path.join(process.env.HOME || '', 'Library/Caches/summa-nativo/casca-b11f5-prova');
const SAIDA = path.join(BASE, `${cenario}-${tema}`);
const APP_NOVO = path.join(BASE, 'SummaTauriB11F5.app');
const BUNDLE = path.join(
  process.env.HOME || '', 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos',
  'Summa.app',
);
const BIN = path.join(process.env.SUMMA_B11F5_APP || APP_NOVO, 'Contents/MacOS/summa-nativo-tauri');
const PDF_SINTETICO = path.join(BASE, 'leitura-teste.pdf');

/** @param {number} ms @returns {Promise<void>} */
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {number} pid @returns {Promise<string>} */
function geometriaJanela(pid) {
  return new Promise((resolve, reject) => {
    execFile('swift', [path.join(RAIZ, 'janela.swift'), String(pid)], (erro, saida) => {
      if (erro) return reject(erro);
      const texto = String(saida).trim();
      if (!texto) return reject(new Error(`janela.swift: nenhuma janela do pid ${pid}`));
      resolve(texto);
    });
  });
}

/** @param {number} pid @param {string} destino @returns {Promise<void>} */
async function fotografarJanela(pid, destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  const [wid] = (await geometriaJanela(pid)).split(/\s+/);
  await execFileP('screencapture', ['-x', '-o', '-l', wid, destino]);
  console.log(`foto-janela: ${destino}`);
}

/** @param {string} destino @returns {Promise<void>} */
async function fotografarTela(destino) {
  mkdirSync(path.dirname(destino), {recursive: true});
  await execFileP('screencapture', ['-x', '-o', destino]);
  console.log(`foto-tela: ${destino}`);
}

function opcoesEstadoTravado(raiz, temaAtual) {
  const instanteMs = Number(process.env.SUMMA_INSTANTE_ESTADO_MS) || INSTANTE_CONGELADO_MS;
  /* Mesma semente de `OPCOES_SIDECHAT_LATERAL` (sidechat-apoio.mjs) do fiel. */
  return {
    ...OPCOES_SIDECHAT_LATERAL,
    instanteMs,
    cursoId: 'curso-b1', nomeCurso: 'Cálculo ILucas',
    opencodePath: process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs'),
  };
}
if (process.argv.includes('--seco')) {
  executarModoSeco({roteiro: 'provar-tauri-b11f5', estado: 'mesa-limpa', lado: 'porte', tema, montarOpcoes: opcoesEstadoTravado});
  process.exit(0);
}
if (!existsSync(BUNDLE)) throw new Error(`bundle ausente: ${BUNDLE} (tauri build --bundles app antes)`);
// SUMMA_B11F5_APP: cópia já preparada com identidade TCC nova (banner da
// fatia 4), em vez da cópia fresca — o macOS nega a foto sem ela.
const APP_PRONTA = process.env.SUMMA_B11F5_APP || '';
if (APP_PRONTA) {
  if (!existsSync(path.join(APP_PRONTA, 'Contents/MacOS/summa-nativo-tauri'))) {
    throw new Error(`SUMMA_B11F5_APP sem o binário esperado: ${APP_PRONTA}`);
  }
} else {
  rmSync(APP_NOVO, {recursive: true, force: true});
  cpSync(BUNDLE, APP_NOVO, {recursive: true});
}
mkdirSync(BASE, {recursive: true});
writeFileSync(PDF_SINTETICO, gerarPdfSintetico());

const runtime = path.join(BASE, `casca-${cenario}-${tema}`);
const CAMINHO_ESTADO = path.join(BASE, `estado-${cenario}-${tema}.json`);
const iso = criarBaseIsolada('provar-tauri-b11f5');
/* Varredura G3: repasse análogo ao b6 — quem chama pode pedir a sonda
   `estrutura` (despejo do porte) em vez do cenário; e a fase do despejo
   relança sobre o runtime liquidado da fase anterior
   (SUMMA_B11F5_RUNTIME_ORIGEM), nunca sobre semente nova. */
const ladoProva = process.env.SUMMA_NATIVO_LADO_PROVA || cenario;
const runtimeOrigem = process.env.SUMMA_B11F5_RUNTIME_ORIGEM || '';
let estadoMontado = null;
let conferenciaAntes = null;
if (runtimeOrigem && path.resolve(runtimeOrigem) === path.resolve(runtime)) {
  /* Reuso no lugar (a fase anterior liquidou neste mesmo runtime):
     só o log da sonda recomeça, sem apagar a conversa guardada. */
  writeFileSync(path.join(runtime, 'desk.log'), '');
} else if (runtimeOrigem && existsSync(runtimeOrigem)) {
  rmSync(runtime, {recursive: true, force: true});
  cpSync(runtimeOrigem, runtime, {recursive: true});
  const caminhoEstado = path.join(runtime, 'estado.json');
  const estado = JSON.parse(readFileSync(caminhoEstado, 'utf8'));
  estado.study = {title: 'Lista de teste — limites', xopp: ''};
  estado.passivityNotice = true;
  estado.bounds = {x: 40, y: 50, width: 1190, height: 763};
  writeFileSync(path.join(runtime, 'janela-limites.json'),
    `${JSON.stringify({x: 40, y: 50, width: 1190, height: 763})}\n`);
  const caminhoConfig = path.join(runtime, 'config.json');
  const config = JSON.parse(readFileSync(caminhoConfig, 'utf8'));
  config.runtimePath = runtime;
  for (const curso of config.courses || []) {
    curso.path = path.join(runtime, 'curso-b1');
    curso.folder = curso.path;
  }
  writeFileSync(caminhoConfig, `${JSON.stringify(config, null, 2)}\n`);
  writeFileSync(caminhoEstado, `${JSON.stringify(estado)}\n`);
} else {
  rmSync(runtime, {recursive: true, force: true});
  estadoMontado = montarEstadoTravado('mesa-limpa', {
    ...opcoesEstadoTravado(runtime, tema), lado: 'porte', raiz: runtime, tema,
  });
  conferenciaAntes = conferirAntesDoGesto({
    estado: 'mesa-limpa', lado: 'porte', raiz: runtime, hashSemente: estadoMontado.hash,
  });
  console.log(`estado travado B11f5: hash=${estadoMontado.hash}`);
}

const homeIso = path.join(BASE, `home-${cenario}-${tema}`);
const ambiente = ambienteIsolado(iso, {
  SUMMA_NATIVO_CASCA: '1',
  SUMMA_NATIVO_CASCA_DIR: runtime,
  SUMMA_NATIVO_TEMA: tema,
  SUMMA_NATIVO_CASCA_PDF: PDF_SINTETICO,
  SUMMA_NATIVO_TUTOR_FAKE: '1',
  SUMMA_NATIVO_LADO_PROVA: ladoProva,
  LANG: 'pt_BR.UTF-8',
  LC_ALL: 'pt_BR.UTF-8',
  /* O Rust lê esta env ou o fake do repo em testes-fakes/; com o HOME
     isolado da prova, fixamos o do repo para o tutor subir. */
  SUMMA_NATIVO_FAKE_OPENCODE: process.env.SUMMA_NATIVO_FAKE_OPENCODE || path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs'),
  FAKE_OPENCODE_LOG: path.join(runtime, 'fake-serve.jsonl'),
});
mkdirSync(homeIso, {recursive: true});
mkdirSync(ambiente.TMPDIR, {recursive: true});
conferirSementeSintetica(runtime, 'Cálculo ILucas');
function mensagensLaterais() {
  try {
    const pasta = path.join(runtime, 'sidechats');
    return readdirSync(pasta)
      .filter((nome) => /^sc-[0-9a-f-]{36}\.json$/.test(nome))
      .reduce((maior, nome) => {
        const descritor = JSON.parse(readFileSync(path.join(pasta, nome), 'utf8'));
        return Math.max(maior, Array.isArray(descritor.messages) ? descritor.messages.length : 0);
      }, 0);
  } catch {
    return 0;
  }
}
const antesQtd = mensagensLaterais();
console.log(`lateral semeado: mensagens=${antesQtd}`);
/* Fase do despejo: locale do WebKit travado em pt-BR por argv (como
   no b6) — sem isto o navigator sai en-GB do sistema e o despejo é
   recusado na decodificação, mesmo com a UI em pt-BR pela semente. */
const argvFilho = ladoProva === 'estrutura' ? ['-AppleLanguages', '(pt-BR)'] : [];
argvFilho.push('-AppleShowScrollBars', 'WhenScrolling');
const filho = lancarAppIsolado(iso, BIN, argvFilho, {env: ambiente, stdio: ['ignore', 'pipe', 'pipe']});
const log = [];
filho.stderr.on('data', (pedaco) => log.push(String(pedaco)));
filho.stdout.on('data', (pedaco) => log.push(String(pedaco)));

/** @returns {Promise<void>} */
async function derrubar() {
  try { filho.kill('SIGTERM'); } catch { /* já saiu */ }
  await esperar(900);
  if (filho.exitCode === null && filho.signalCode === null) {
    try { filho.kill('SIGKILL'); } catch { /* já saiu */ }
    await esperar(400);
  }
}

/** O desk.log do runtime isolado (linhas SUMMA_CASCA do shim). */
function lerDeskLog() {
  try {
    return readFileSync(path.join(runtime, 'desk.log'), 'utf8');
  } catch {
    return '';
  }
}

/**
 * Espera a sonda liquidar: no lateral, a loja com a fala do aluno e a
 * resposta; na passividade, o log da sonda com os quatro envios.
 * @returns {Promise<boolean>}
 */
async function esperarLiquidaçao() {
  /* A passividade faz cinco viradas completas com esperas: 60 s era curto. */
  const limite = Date.now() + (cenario === 'passividade' ? 180000 : 60000);
  while (Date.now() < limite) {
    if (cenario === 'passividade') {
      if (/aviso de passividade visível/.test(`${lerDeskLog()}\n${log.join('')}`)) return true;
    } else if (ladoProva === 'estrutura') {
      return true;
    } else {
      const pronto = mensagensLaterais() > antesQtd;
      const soltado = cenario !== 'detach' || /clique de soltar/.test(`${lerDeskLog()}\n${log.join('')}`);
      /* A loja grava a resposta antes de o renderer pintar o fim do
         streaming (foto com "respondendo…"/Parar, medida na G3):
         a foto só sai quando a sonda loga o turno liquidado. */
      const liquidado = /turno do lateral liquidado/.test(`${lerDeskLog()}\n${log.join('')}`);
      if (pronto && soltado && liquidado) return true;
    }
    await esperar(500);
  }
  throw new Error(`sonda b11f5: turno do lateral não liquidou em ${cenario === 'passividade' ? 180 : 60} s (mensagens=${mensagensLaterais()}, antes=${antesQtd})`);
}

try {
  const limiteJanela = Date.now() + 45000;
  let geo = '';
  for (;;) {
    geo = await geometriaJanela(filho.pid).catch(() => '');
    if (geo) break;
    if (Date.now() > limiteJanela) throw new Error(`janela não apareceu; log: ${log.join('').slice(-600)}`);
    await esperar(500);
  }
  console.log(`janela: ${geo}`);
  await esperar(3000);
  await esperarLiquidaçao();
  console.log('sonda liquidou: sim');
  await esperar(1200);
  if (cenario === 'detach') {
    /* A janela solta sobe a casca inteira de novo; dar tempo de montar. */
    await esperar(7000);
    /* A foto da tela inteira precisa do app na frente (sem isso o Finder
       da mesa de quem roda a prova cobre a janela solta). */
    await execFileP('osascript', ['-e',
      `tell application "System Events" to set frontmost of first process whose unix id is ${filho.pid} to true`,
    ]).catch(() => {});
    await esperar(800);
    await fotografarTela(path.join(SAIDA, `casca-b11f5-detach-tela-${tema}.png`));
  }
  await fotografarJanela(filho.pid, path.join(SAIDA, `casca-b11f5-${cenario}-${tema}.png`));
  if (estadoMontado) {
    gravarEstadoPosGestoLado({
      estado: 'mesa-limpa', lado: 'porte', raiz: runtime, hashSemente: estadoMontado.hash,
      roteiro: `b11f5/${cenario}`, antes: conferenciaAntes, caminhoPar: CAMINHO_ESTADO,
    });
  }
  /* A intendência do lateral fica no arquivo isolado para conferência. */
  try {
    const pasta = path.join(runtime, 'sidechats');
    for (const nome of readdirSync(pasta).filter((n) => /^sc-[0-9a-f-]{36}\.json$/.test(n))) {
      const d = /** @type {any} */ (JSON.parse(readFileSync(path.join(pasta, nome), 'utf8')));
      /** @type {any} */
      let nativo = {};
      try { nativo = JSON.parse(readFileSync(String(d.claude || ''), 'utf8')); } catch { /* descritor nativo ausente */ }
      console.log(`lateral ${d.id}: mensagens=${d.messages?.length} entrega=${d.delivery?.status} modelo=${nativo.model ?? null}`);
    }
  } catch { /* sem loja: a foto e o log contam */ }
  /* Sonda estrutura (b6): o despejo sai depois da foto; esperar o fim
     no desk.log antes de derrubar, senão o SIGTERM corta a sonda. */
  if (ladoProva === 'estrutura') {
    const fimLog = Date.now() + 90000;
    let wrote = false;
    while (Date.now() < fimLog && !wrote) {
      try { wrote = /desk\.estrutura \\?"fim\\?"/.test(readFileSync(path.join(runtime, 'desk.log'), 'utf8')); } catch { /* log ainda não existe */ }
      if (!wrote) await esperar(500);
    }
    console.log(`sonda estrutura no desk.log: ${wrote ? 'fim' : 'NAO concluída em 90 s'}`);
  }
} finally {
  await derrubar();
  const linhas = `${lerDeskLog()}\n${log.join('')}`.split('\n')
    .filter((l) => /sondaLado|sidechat|passivity/i.test(l));
  console.log(`--- log filtrado (${linhas.length} linhas) ---`);
  for (const linha of linhas.slice(-40)) console.log(linha);
}
