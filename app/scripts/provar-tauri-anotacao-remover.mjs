// @ts-check
/* Prova de janela da remoção de anotação do PDF no binário real do porte,
   por tauri-driver (Linux/WebKitGTK ou Windows/WebView2; o macOS não tem
   servidor WebDriver). Runtime, HOME e TMPDIR isolados
   (isolamento-captura.mjs) e só a semente sintética de prova
   (dependia de `semearNotas`, a anotação da página 2, removido em
   sem-semente-porte; precisa de semente própria do harness na parte 1).
   Fluxo, como na 1.5.3 (`removeItem` → `confirm`): Anotações → Remover →
   o painel "Remover a anotação da página 2?" aparece → Cancelar mantém a
   anotação na lista e no disco → Remover de novo → OK tira das duas.
   Uso: xvfb-run -a node scripts/provar-tauri-anotacao-remover.mjs --binario <app> --saida <pasta> */

import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {ErroNomeadoCaptura} from './captura-cdp.mjs';
import {localizarTauriDriver} from './capturar-tauri-webdriver.mjs';
import {lancarAppIsolado, ambienteIsolado, conferirSementeSintetica, criarBaseIsolada} from './isolamento-captura.mjs';

const MARCADOR_SINTETICO = 'Curso Sintético Anotações';
const ID_SEMEADA = 'nota-semeada-b7';
const PERGUNTA = 'Remover a anotação da página 2?';

/** @param {string[]} argv @returns {{binario: string, saida: string, porta: number}} */
export function analisarArgumentosAnotacao(argv) {
  const valor = (/** @type {string} */ nome) => {
    const i = argv.indexOf(nome);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const binario = valor('--binario');
  const saida = valor('--saida');
  if (!binario || !saida) {
    throw new ErroNomeadoCaptura('ERRO_USO', `recebido ${JSON.stringify(argv)}; esperado --binario <app> --saida <pasta> [--porta 4444]`);
  }
  return {binario: path.resolve(binario), saida: path.resolve(saida), porta: Number(valor('--porta') || 4444)};
}

/** @param {string} dir */
function semearRuntime(dir) {
  const pastaCurso = path.join(dir, 'curso-anotacoes');
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(path.join(dir, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: dir, piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
    courses: [{id: 'curso-anotacoes', name: MARCADOR_SINTETICO, path: pastaCurso, color: '#graphite'}], hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(dir, 'estado.json'), `${JSON.stringify({theme: 'light', chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3'})}\n`);
  conferirSementeSintetica(dir, MARCADOR_SINTETICO);
}

/** A anotação semeada ainda está gravada? @param {string} runtime */
function semeadaNoDisco(runtime) {
  const loja = path.join(runtime, 'estudo', 'pdf-notes.json');
  return existsSync(loja) && readFileSync(loja, 'utf8').includes(ID_SEMEADA);
}

/** @param {number} porta */
function clienteWebDriver(porta) {
  /** @param {string} metodo @param {string} caminho @param {unknown} [corpo] */
  const chamar = async (metodo, caminho, corpo) => {
    const resposta = await fetch(`http://127.0.0.1:${porta}${caminho}`, {
      method: metodo, headers: {'Content-Type': 'application/json'},
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const texto = await resposta.text();
    if (!resposta.ok) throw new ErroNomeadoCaptura('ERRO_WEBDRIVER_HTTP', `${metodo} ${caminho} -> HTTP ${resposta.status}: ${texto.slice(0, 400)}`);
    return JSON.parse(texto)?.value;
  };
  return {chamar};
}

/** @param {() => Promise<unknown>} condicao @param {string} oQue @param {number} [ms] */
async function esperar(condicao, oQue, ms = 20000) {
  const limite = Date.now() + ms;
  for (;;) {
    const valor = await condicao().catch(() => null);
    if (valor) return valor;
    if (Date.now() > limite) throw new ErroNomeadoCaptura('ERRO_ESPERA', `${oQue} não aconteceu em ${ms / 1000} s`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

/** @param {string[]} argv @returns {Promise<number>} */
async function principal(argv) {
  const args = analisarArgumentosAnotacao(argv);
  const iso = criarBaseIsolada('provar-tauri-anotacao-remover');
  semearRuntime(iso.runtimeDir);
  mkdirSync(args.saida, {recursive: true});
  const filho = lancarAppIsolado(iso, localizarTauriDriver(null), ['--port', String(args.porta)], {
    env: ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1', SUMMA_NATIVO_CASCA_DIR: iso.runtimeDir, SUMMA_NATIVO_TEMA: 'claro',
      SUMMA_NATIVO_TUTOR_FAKE: '1', LANG: 'pt_BR.UTF-8', LANGUAGE: 'pt_BR',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saidaDriver = '';
  filho.stdout.on('data', (p) => { saidaDriver += String(p); });
  filho.stderr.on('data', (p) => { saidaDriver += String(p); });
  const {chamar} = clienteWebDriver(args.porta);
  /** @type {string|null} */
  let sessao = null;
  /** @param {string} corpo @param {unknown[]} [argumentos] */
  const js = (corpo, argumentos = []) => chamar('POST', `/session/${sessao}/execute/sync`, {script: corpo, args: argumentos});
  /* A tela inteira do Xvfb: o painel nativo fica fora da webview. Só depois
     de a página mostrar o marcador sintético (política do isolamento). */
  let isolamentoConferido = false;
  const fotografarTela = (/** @type {string} */ nome) => {
    if (!isolamentoConferido) return;
    const destino = path.join(args.saida, `${nome}.png`);
    const r = spawnSync('import', ['-window', 'root', destino], {stdio: 'ignore'});
    if (r.status === 0) relatorio.capturas.push(destino);
  };
  const naLista = () => js(`return !!document.querySelector('.study-note-remove[data-note-id="${ID_SEMEADA}"]');`);
  /* Clique de WebDriver (não `el.click()` em script): volta assim que o painel abre. */
  const clicarRemover = async () => {
    const el = await chamar('POST', `/session/${sessao}/element`, {using: 'css selector', value: `.study-note-remove[data-note-id="${ID_SEMEADA}"]`});
    await chamar('POST', `/session/${sessao}/element/${Object.values(el)[0]}/click`, {});
  };
  const textoDoPainel = () => esperar(() => chamar('GET', `/session/${sessao}/alert/text`), `painel ${JSON.stringify(PERGUNTA)}`, 5000);
  const relatorio = {ok: false, etapas: /** @type {string[]} */ ([]), capturas: /** @type {string[]} */ ([]), erro: '', console: /** @type {string[]} */ ([])};
  try {
    await esperar(() => chamar('GET', '/status'), 'tauri-driver servindo', 20000);
    sessao = (await chamar('POST', '/session', {capabilities: {alwaysMatch: {'tauri:options': {application: args.binario}}}}))?.sessionId;
    await chamar('POST', `/session/${sessao}/window/rect`, {width: 1191, height: 763, x: 0, y: 0}).catch(() => null);
    await esperar(async () => String(await chamar('GET', `/session/${sessao}/source`)).includes(MARCADOR_SINTETICO),
      `marcador sintético ${JSON.stringify(MARCADOR_SINTETICO)} na página (isolamento)`, 30000);
    isolamentoConferido = true;
    await esperar(() => js(`document.getElementById('palette-field')?.click();return !!document.querySelector('.palette-input');`), 'paleta aberta');
    await esperar(() => js(`const item=[...document.querySelectorAll('.palette-item')].find((el)=>el.textContent.trim().startsWith('Anotações'));
      if(!item)return false;item.click();return true;`), 'ação "Anotações" na paleta');
    await esperar(naLista, 'anotação semeada na lista');
    if (!semeadaNoDisco(iso.runtimeDir)) throw new ErroNomeadoCaptura('ERRO_SEMENTE', 'pdf-notes.json sem a anotação semeada');
    relatorio.etapas.push('Anotações aberto com a anotação semeada (página 2)');

    await clicarRemover();
    const pergunta1 = await textoDoPainel();
    if (pergunta1 !== PERGUNTA) throw new ErroNomeadoCaptura('ERRO_PERGUNTA', `painel: ${JSON.stringify(pergunta1)}; esperado ${JSON.stringify(PERGUNTA)}`);
    fotografarTela('1-painel-de-confirmacao');
    await chamar('POST', `/session/${sessao}/alert/dismiss`, {});
    await new Promise((resolve) => setTimeout(resolve, 800));
    if (!(await naLista()) || !semeadaNoDisco(iso.runtimeDir)) throw new ErroNomeadoCaptura('ERRO_CANCELAR', 'Cancelar removeu a anotação');
    relatorio.etapas.push(`painel ${JSON.stringify(pergunta1)} → Cancelar: anotação fica na lista e no disco`);
    fotografarTela('2-depois-de-cancelar');

    await clicarRemover();
    await textoDoPainel();
    await chamar('POST', `/session/${sessao}/alert/accept`, {});
    await esperar(async () => !(await naLista()) && !semeadaNoDisco(iso.runtimeDir), 'anotação removida da lista e do disco');
    relatorio.etapas.push('Remover de novo → OK: anotação sai da lista e do disco');
    fotografarTela('3-depois-de-ok');
    relatorio.ok = true;
  } catch (erro) {
    relatorio.erro = erro instanceof Error ? erro.message : String(erro);
    if (sessao) {
      relatorio.erro += ` | na lista: ${await naLista().catch(() => '?')} | no disco: ${semeadaNoDisco(iso.runtimeDir)}`;
      fotografarTela('falha');
    }
  } finally {
    if (sessao) await chamar('DELETE', `/session/${sessao}`).catch(() => null);
    filho.kill('SIGTERM');
  }
  relatorio.console = saidaDriver.split('\n').filter((l) => /dialog|confirm|not allowed/i.test(l)).slice(-8);
  if (!relatorio.ok && !sessao) relatorio.erro += ` | driver: ${saidaDriver.trim().slice(-300)}`;
  console.log(JSON.stringify(relatorio, null, 1));
  return relatorio.ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await principal(process.argv.slice(2));
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : String(erro));
    process.exitCode = 1;
  }
}
