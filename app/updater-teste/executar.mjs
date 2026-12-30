// @ts-check
/* Harness do updater de teste (Etapa A.4): serve latest.json + .app.tar.gz
   em 127.0.0.1, sobe cópias do .app 2.0.0 de teste dirigidas por env
   (SUMMA_NATIVO_ATUALIZADOR / ATUALIZAR_INSTALAR / DEBUG), lê o espelho de
   estado do stderr e prova: update disponível → download → instalação →
   relaunch em 2.0.1, sem atualização quando a versão não é nova, recusa
   com assinatura corrompida e falha limpa sem rede (servidor desligado).
   Pressupõe os artefatos preservados dos builds de teste em
   SUMMA_ATUALIZADOR_WORK (ver RESULTADO-ATUALIZADOR.md).
   Sai 0 só se os quatro casos passarem; mata app e servidor ao fim. */

import {spawn, execFile} from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync,
} from 'node:fs';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import {lancarAppIsolado, ambienteIsolado, criarBaseIsolada} from '../scripts/isolamento-captura.mjs';
import {encerrarProcessosDaCopia, listarProcessosDaCopia} from '../scripts/encerrar-arvore.mjs';

const DIR_TESTE = dirname(fileURLToPath(import.meta.url));
const PORTA = Number(process.env.SUMMA_ATUALIZADOR_PORTA ?? 18765);
const WORK = process.env.SUMMA_ATUALIZADOR_WORK ??
  join(homedir(), 'Library/Caches/summa-nativo/atualizador-teste-work');
const SAIDA = join(DIR_TESTE, 'saida');
const iso = criarBaseIsolada('updater-teste');
const APP_010 = join(WORK, 'pacote-2.0.0.app');
const TAR_011 = join(WORK, 'pacote-2.0.1.app.tar.gz');
const SIG_011 = join(WORK, 'pacote-2.0.1.app.tar.gz.sig');
const NOME_TAR_SERVIDO = 'summa-nativo-tauri_2.0.1_aarch64.app.tar.gz';
const URL_TAR = `http://127.0.0.1:${PORTA}/summa-nativo-teste/${NOME_TAR_SERVIDO}`;
const URL_LATEST = `http://127.0.0.1:${PORTA}/summa-nativo-teste/latest.json`;

class FalhaCaso extends Error {}

/**
 * Afirma com mensagem legível: o que veio e o que se esperava.
 * @param {boolean} condicao
 * @param {unknown} recebido
 * @param {unknown} esperado
 */
function afirmar(condicao, recebido, esperado) {
  if (!condicao) {
    throw new FalhaCaso(`recebido ${JSON.stringify(recebido)}; esperado ${JSON.stringify(esperado)}`);
  }
}

/** @param {string} caminho @param {string[]} args @returns {Promise<string>} */
function rodarSaida(caminho, args) {
  return new Promise((resolvePromise, reject) => {
    execFile(caminho, args, {timeout: 30000}, (erro, stdout) => {
      if (erro) reject(new Error(`${caminho} ${args.join(' ')}: ${erro.message}`));
      else resolvePromise(String(stdout));
    });
  });
}

/**
 * Monta o latest.json (formato Static do plugin 2.14.1: histórico lido da
 * fonte do crate — version/notes/pub_date + platforms[target].url/signature).
 * @param {string} versao
 * @param {string} assinatura
 */
function montarLatest(versao, assinatura) {
  const plataforma = {signature: assinatura, url: URL_TAR};
  return {
    version: versao,
    notes: `Teste local A.4 (harness updater-teste): build ${versao}.`,
    pub_date: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    platforms: {
      'darwin-aarch64': plataforma,
      'darwin-aarch64-app': plataforma,
    },
  };
}

/**
 * Corrompe a linha interna da assinatura (o .sig é base64 de um texto
 * minisign de 4 linhas: comentário, assinatura, comentário confiado,
 * assinatura global). Mexer no blob externo pode cair em comentário e
 * continuar válida — foi o que a primeira versão deste harness fez.
 * @param {string} assinatura @returns {string}
 */
function corromperAssinatura(assinatura) {
  const linhas = Buffer.from(assinatura, 'base64').toString('utf8').split('\n');
  afirmar(linhas.length >= 2 && linhas[1].length > 10, linhas.map((l) => l.length),
    'sig minisign com linha de assinatura');
  const pos = Math.floor(linhas[1].length / 2);
  const troca = linhas[1][pos] === 'A' ? 'B' : 'A';
  linhas[1] = linhas[1].slice(0, pos) + troca + linhas[1].slice(pos + 1);
  return Buffer.from(linhas.join('\n'), 'utf8').toString('base64');
}

/* Servidor HTTP local mínimo: serve WORK/servido/ pelo nome base e registra
   cada pedido (a prova de que check e download bateram no endpoint). */
/** @type {string[]} */
const pedidosServidor = [];
const servidor = createServer((req, res) => {
  const nome = decodeURIComponent((req.url ?? '').split('?')[0].split('/').pop() ?? '');
  pedidosServidor.push(`${req.method} ${req.url}`);
  const caminho = join(WORK, 'servido', nome);
  if (!nome || !existsSync(caminho)) {
    res.writeHead(404).end('nao encontrado');
    return;
  }
  res.writeHead(200, {'Content-Type': 'application/octet-stream'});
  res.end(readFileSync(caminho));
});

/**
 * Uma subida do .app copiado: processo em grupo próprio, eventos do stdout,
 * espelho/linhas SUMMA_ATUALIZADOR/[atualizador] do stderr.
 */
class SessaoAtualizador {
  /** @param {string} binario @param {boolean} instalar */
  constructor(binario, instalar) {
    this.binario = binario;
    this.eventos = [];
    /** @type {{versaoApp?: string, atualizador?: string, estado?: string}|null} */
    this.retrato = null;
    /** @type {string[]} */
    this.linhasAtualizador = [];
    /** @type {string[]} */
    this.linhasStderr = [];
    this.stdoutBruto = '';
    this.stderrBruto = '';
    this.morto = false;

    const env = ambienteIsolado(iso, {
      SUMMA_NATIVO_MEDIR: '1',
      SUMMA_NATIVO_DEBUG: '1',
      /* R16: o default do binário é a casca real; o harness da fatia
         pede o calço (`=0`) e uma pasta tmp, nunca a de produção. */
      SUMMA_NATIVO_CASCA: '0',
      SUMMA_NATIVO_CASCA_DIR: join(WORK, 'casca-run'),
      SUMMA_NATIVO_ATUALIZADOR: '1',
      SUMMA_NATIVO_ATUALIZAR_INSTALAR: instalar ? '1' : '0',
    });
    /* Instante do lançamento para o filtro exato de lstart (mesmo
       segundo só aceita o pid original do spawn). */
    this.desdeMs = Date.now();
    this.filho = lancarAppIsolado(iso, binario, [], {env, detached: true, stdio: ['ignore', 'pipe', 'pipe']});
    this.pidInicial = this.filho.pid;
    this.filho.stdout.setEncoding('utf8');
    this.filho.stderr.setEncoding('utf8');
    this.filho.stdout.on('data', (chunk) => {
      this.stdoutBruto += chunk;
      let i;
      while ((i = this.stdoutBruto.indexOf('\n')) >= 0) {
        const linha = this.stdoutBruto.slice(0, i).trim();
        this.stdoutBruto = this.stdoutBruto.slice(i + 1);
        if (!linha) continue;
        try {
          const ev = JSON.parse(linha);
          if (ev && typeof ev.evento === 'string') this.eventos.push(ev);
        } catch { /* linha fora do contrato: ignora */ }
      }
    });
    this.filho.stderr.on('data', (chunk) => {
      this.stderrBruto += chunk;
      let i;
      while ((i = this.stderrBruto.indexOf('\n')) >= 0) {
        const linha = this.stderrBruto.slice(0, i);
        this.stderrBruto = this.stderrBruto.slice(i + 1);
        this.linhasStderr.push(linha);
        if (linha.includes('SUMMA_ATUALIZADOR ') || linha.includes('[atualizador]')) {
          this.linhasAtualizador.push(linha.trim());
        }
        const marca = 'SUMMA_TESTE_ESTADO ';
        const pos = linha.indexOf(marca);
        if (pos >= 0) {
          try { this.retrato = JSON.parse(linha.slice(pos + marca.length)); } catch { /* próximo retrato vem */ }
        }
      }
    });
    this.filho.on('exit', () => { this.morto = true; });
  }

  /** @param {string} nome @returns {number} */
  contarEventos(nome) { return this.eventos.filter((e) => e.evento === nome).length; }

  /**
   * Encerra só os processos da cópia (caminho exato do executável e
   * nascimento após o lançamento): o relaunch pelo `open` nasce fora
   * do grupo do filho detached. Sobra que não cumpra as regras não é
   * morta: falha com pid, caminho e início.
   */
  async matarTudo() {
    await encerrarProcessosDaCopia(this.binario, {
      desdeMs: this.desdeMs,
      pidLancado: this.pidInicial,
    });
  }

  /**
   * Leitura exata (caminho do binário da cópia + nascimento após o
   * lançamento), sem alterar nada: usada para afirmar o pid novo pós-relaunch.
   * @returns {Promise<number[]>}
   */
  async pidsDoBinario() {
    return listarProcessosDaCopia(this.binario, {
      desdeMs: this.desdeMs,
      pidLancado: this.pidInicial,
    }).map((processo) => processo.pid);
  }
}

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Sonda a cada 250 ms até `predicado` valer ou estourar o teto; em estouro,
 * a FalhaCaso carrega o retrato, as linhas do updater e os eventos recebidos.
 * @param {SessaoAtualizador} sessao
 * @param {number} tetoMs
 * @param {(s: SessaoAtualizador) => (boolean|Promise<boolean>)} predicado
 * @param {string} esperado
 */
async function esperarCondicao(sessao, tetoMs, predicado, esperado) {
  const fim = Date.now() + tetoMs;
  while (Date.now() < fim) {
    if (await predicado(sessao)) return;
    await dormir(250);
  }
  throw new FalhaCaso([
    `após ${tetoMs} ms sem ${esperado}`,
    `retrato=${JSON.stringify(sessao.retrato)}`,
    `eventos=${JSON.stringify(sessao.eventos)}`,
    `atualizador=${JSON.stringify(sessao.linhasAtualizador)}`,
  ].join('; '));
}

/**
 * Roda um caso: escreve o latest.json da vez, copia o .app 2.0.0, sobe,
 * afirma com o predicado do caso e limpa processo e cópia ao fim.
 * `semServidor` desliga o HTTP local antes da subida (o caso sem rede:
 * o endpoint configurado no binário não responde nada).
 * @param {{nome: string, versaoLatest: string, assinatura: string, instalar: boolean, tetoMs: number, semServidor?: boolean, verificar: (s: SessaoAtualizador, binario: string, copiaApp: string, pedidosAntes: number, tetoMs: number) => Promise<string>}} caso
 */
async function executarCaso(caso) {
  const servido = join(WORK, 'servido');
  mkdirSync(servido, {recursive: true});
  writeFileSync(join(servido, 'latest.json'), JSON.stringify(montarLatest(caso.versaoLatest, caso.assinatura), null, 2) + '\n');
  cpSync(TAR_011, join(servido, NOME_TAR_SERVIDO));

  const dirCaso = join(WORK, 'casos', caso.nome);
  rmSync(dirCaso, {recursive: true, force: true});
  mkdirSync(dirCaso, {recursive: true});
  const copiaApp = join(dirCaso, 'Summa.app');
  cpSync(APP_010, copiaApp, {recursive: true});
  const binario = join(copiaApp, 'Contents', 'MacOS', 'summa-nativo-tauri');

  const pedidosAntes = pedidosServidor.length;
  const sessao = new SessaoAtualizador(binario, caso.instalar);
  try {
    const detalhe = await caso.verificar(sessao, binario, copiaApp, pedidosAntes, caso.tetoMs);
    writeFileSync(join(SAIDA, `${caso.nome}.log`),
      `--- stdout\n${sessao.stdoutBruto}\n--- stderr\n${sessao.linhasStderr.join('\n')}\n`);
    return detalhe;
  } finally {
    await sessao.matarTudo();
  }
}

/**
 * @param {string} copiaApp
 * @returns {Promise<string>} CFBundleShortVersionString da cópia instalada
 */
async function versaoDaCopia(copiaApp) {
  const plist = join(copiaApp, 'Contents', 'Info.plist');
  const saida = await rodarSaida('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', plist]);
  return saida.trim();
}

/** @returns {Promise<void>} */
async function main() {
  mkdirSync(SAIDA, {recursive: true});
  for (const [rotulo, caminho] of [['.app 2.0.0', APP_010], ['.app.tar.gz 2.0.1', TAR_011], ['.sig 2.0.1', SIG_011]]) {
    afirmar(existsSync(caminho), `ausente: ${caminho}`,
      `artefato preservado (${rotulo}); ver RESULTADO-ATUALIZADOR.md para os builds`);
  }
  const assinaturaReal = readFileSync(SIG_011, 'utf8').trim();
  afirmar(assinaturaReal.length > 40, assinaturaReal.slice(0, 40), 'assinatura .sig não vazia');

  await new Promise((resolvePromise, reject) => {
    servidor.once('error', reject);
    servidor.listen(PORTA, '127.0.0.1', resolvePromise);
  });
  console.log(`servidor local: ${URL_LATEST}`);

  const assinaturaCorrompida = corromperAssinatura(assinaturaReal);
  const casos = [
    {
      nome: 'atualiza-2.0.1',
      versaoLatest: '2.0.1',
      assinatura: assinaturaReal,
      instalar: true,
      tetoMs: 90000,
      verificar: async (/** @type {SessaoAtualizador} */ s, /** @type {string} */ binario, /** @type {string} */ copiaApp, /** @type {number} */ pedidosAntes) => {
        /* O relaunch no macOS reabre o app via LaunchServices (`open -n -g`,
           stdio em /dev/null — ver tauri::process::restart): o 2º boot não
           escreve nestes pipes. A prova do relaunch é externa e tripla:
           plist da cópia vira 2.0.1, nasce pid novo do mesmo binário e o
           processo relançado faz o seu check (3º GET de latest.json). */
        await esperarCondicao(s, 90000, async (x) => {
          if (!x.linhasAtualizador.some((l) => l.includes('[atualizador] instalado 2.0.1'))) return false;
          const plistOk = (await versaoDaCopia(copiaApp).catch(() => '')) === '2.0.1';
          const pids = await x.pidsDoBinario();
          const getsLatest = pedidosServidor.slice(pedidosAntes).filter((p) => p.includes('latest.json')).length;
          return plistOk && pids.some((p) => p !== x.pidInicial) && getsLatest >= 3;
        }, 'instalação 2.0.1 com relaunch (plist 2.0.1, pid novo, GET pós-relaunch)');
        afirmar(s.linhasAtualizador.some((l) => l.includes('disponivel 2.0.1')), s.linhasAtualizador, 'linha disponivel 2.0.1');
        afirmar(s.retrato?.versaoApp === '2.0.0', s.retrato, '1º boot na 2.0.0 (espelho pré-update)');
        afirmar(s.contarEventos('primeira_pintura') >= 1, s.eventos, 'primeira_pintura do 1º boot');
        const versaoPlist = await versaoDaCopia(copiaApp);
        afirmar(versaoPlist === '2.0.1', versaoPlist, 'CFBundleShortVersionString 2.0.1 na cópia');
        const pids = await s.pidsDoBinario();
        afirmar(pids.some((p) => p !== s.pidInicial), {pidInicial: s.pidInicial, pids}, 'pid novo pós-relaunch');
        const getsTar = pedidosServidor.slice(pedidosAntes).filter((p) => p.includes(NOME_TAR_SERVIDO)).length;
        afirmar(getsTar === 1, getsTar, 'exatamente um download do .app.tar.gz');
        return `2.0.0 → download → instalado 2.0.1 → relaunch (pid ${s.pidInicial} → ${pids.join(',')}), plist ${versaoPlist}, GETs tar=${getsTar}`;
      },
    },
    {
      nome: 'sem-versao-nova',
      versaoLatest: '2.0.0',
      assinatura: assinaturaReal,
      instalar: true,
      tetoMs: 45000,
      verificar: async (/** @type {SessaoAtualizador} */ s, /** @type {string} */ _b, /** @type {string} */ copiaApp, /** @type {number} */ _pedidos, /** @type {number} */ tetoMs) => {
        await esperarCondicao(s, 45000, (x) =>
          (x.retrato?.atualizador ?? '') === 'sem-update versao_atual=2.0.0' &&
          x.retrato?.versaoApp === '2.0.0',
          'sem-update na 2.0.0');
        afirmar(!s.linhasAtualizador.some((l) => l.includes('[atualizador] baixando')), s.linhasAtualizador, 'nenhum download');
        /* O estado do atualizador pode chegar antes do evento de
           pintura (2 falhas em 5 corridas): espera-se o evento
           dentro do mesmo teto do caso antes de afirmar. */
        await esperarCondicao(s, tetoMs, (x) => x.contarEventos('primeira_pintura') >= 1,
          'primeira_pintura');
        afirmar(s.contarEventos('primeira_pintura') >= 1, s.eventos, 'primeira_pintura');
        afirmar((await versaoDaCopia(copiaApp)) === '2.0.0', s.retrato, 'plist segue 2.0.0');
        return 'latest 2.0.0 = atual: sem download, app utilizável';
      },
    },
    {
      nome: 'assinatura-invalida',
      versaoLatest: '2.0.1',
      assinatura: assinaturaCorrompida,
      instalar: true,
      tetoMs: 60000,
      verificar: async (/** @type {SessaoAtualizador} */ s, /** @type {string} */ _b, /** @type {string} */ copiaApp, /** @type {number} */ _pedidos, /** @type {number} */ tetoMs) => {
        await esperarCondicao(s, 60000, (x) =>
          (x.retrato?.atualizador ?? '').startsWith('erro instalar_atualizacao'),
          'erro de instalação recusada no espelho');
        afirmar(s.linhasAtualizador.some((l) => l.includes('[atualizador] baixando')), s.linhasAtualizador, 'download tentado');
        afirmar(s.retrato?.versaoApp === '2.0.0', s.retrato, 'segue na 2.0.0');
        /* O estado do atualizador pode chegar antes do evento de
           pintura (2 falhas em 5 corridas): espera-se o evento
           dentro do mesmo teto do caso antes de afirmar. */
        await esperarCondicao(s, tetoMs, (x) => x.contarEventos('primeira_pintura') >= 1,
          'primeira_pintura');
        afirmar(s.contarEventos('primeira_pintura') >= 1, s.eventos, 'primeira_pintura (app utilizável)');
        afirmar((await versaoDaCopia(copiaApp)) === '2.0.0', s.retrato, 'plist segue 2.0.0');
        return `recusado: ${s.retrato?.atualizador}`;
      },
    },
    {
      /* Sem rede (atualizador-ponta-a-ponta-local): o servidor local está
         desligado, o endpoint do binário recusa a conexão. O check falha
         limpo — erro tratado no espelho, app utilizável na 2.0.0, nenhum
         download, nenhum relaunch. Vai por último: desliga o servidor. */
      nome: 'sem-rede',
      versaoLatest: '2.0.1',
      assinatura: assinaturaReal,
      instalar: true,
      tetoMs: 45000,
      semServidor: true,
      verificar: async (/** @type {SessaoAtualizador} */ s, /** @type {string} */ _b, /** @type {string} */ copiaApp, /** @type {number} */ _pedidos, /** @type {number} */ tetoMs) => {
        await esperarCondicao(s, 45000, (x) =>
          (x.retrato?.atualizador ?? '').startsWith('erro verificar_atualizacao'),
          'erro de check sem rede no espelho');
        afirmar(s.retrato?.versaoApp === '2.0.0', s.retrato, 'segue na 2.0.0');
        afirmar(!s.linhasAtualizador.some((l) => l.includes('[atualizador] baixando')), s.linhasAtualizador, 'nenhum download');
        await esperarCondicao(s, tetoMs, (x) => x.contarEventos('primeira_pintura') >= 1,
          'primeira_pintura');
        afirmar(s.contarEventos('primeira_pintura') >= 1, s.eventos, 'primeira_pintura (app utilizável)');
        afirmar((await versaoDaCopia(copiaApp)) === '2.0.0', s.retrato, 'plist segue 2.0.0');
        return `sem rede falhou limpo: ${s.retrato?.atualizador}`;
      },
    },
  ];

  let falhas = 0;
  for (const caso of casos) {
    const inicio = Date.now();
    try {
      if (caso.semServidor && servidor.listening) {
        await new Promise((resolver) => servidor.close(() => resolver(undefined)));
      }
      const detalhe = await executarCaso(caso);
      console.log(`PASS ${caso.nome} (${((Date.now() - inicio) / 1000).toFixed(1)}s) — ${detalhe}`);
    } catch (erro) {
      falhas += 1;
      console.log(`FAIL ${caso.nome} — ${erro?.message ?? erro}`);
    }
  }
  console.log(`pedidos ao servidor local:\n${pedidosServidor.map((p) => `  ${p}`).join('\n')}`);
  if (servidor.listening) servidor.close();
  console.log(falhas === 0 ? `RESULTADO: ${casos.length}/${casos.length} PASS` : `RESULTADO: ${falhas} caso(s) falharam`);
  process.exitCode = falhas === 0 ? 0 : 1;
}

export {corromperAssinatura};

const caminhoDesteArquivo = fileURLToPath(import.meta.url);
const ehPrincipal = process.argv[1] && resolve(process.argv[1]) === caminhoDesteArquivo;
if (ehPrincipal) main().catch((erro) => {
  console.error(`harness falhou: ${erro?.stack ?? erro}`);
  if (servidor.listening) servidor.close();
  process.exitCode = 1;
});
