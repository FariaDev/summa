// @ts-check
/* Prova do fix-isolamento no app real (bundle desta árvore):
   base A grava uma chave no localStorage; base B não a vê; A
   reaberta a vê; a janela lateral de A vê a mesma chave; A e B ao
   mesmo tempo seguem separadas; e o armazenamento compartilhado
   do WebKit (manifesto caminho/tamanho/mtime) não muda. A leitura
   e a escrita são a sonda SUMMA_NATIVO_STORAGE_PROVA do shim, com
   o resultado publicado no stderr de cada janela.
   Uso: SUMMA_TESTE_BIN=<binário do .app> node scripts/prova-isolamento-webview.mjs
   Sai 0 só se todos os passos passarem. */
import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {lancarAppIsolado, 
  ambienteIsolado, caminhoArmazenamentoWebview, conferirSementeSintetica,
  criarBaseIsolada, encerrarCapturaIsolada,
} from './isolamento-captura.mjs';

const RAIZ_PORT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = process.env.SUMMA_TESTE_BIN
  ?? path.join(homedir(), 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos/Summa.app/Contents/MacOS/summa-nativo-tauri');
const CHAVE = 'summa-isolamento-prova-8f3c';
const VALOR_A = 'valor-da-base-A-7f3c9a';
const iso = criarBaseIsolada('prova-isolamento-webview');
const PROVA = mkdtempSync(path.join(tmpdir(), 'summa-iso-webview-'));
const CASCA_A = path.join(PROVA, 'base-a', 'casca');
const CASCA_B = path.join(PROVA, 'base-b', 'casca');
const BUNDLE_ID = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8')).identifier;
/* O compartilhado é o `WebsiteData` (loja padrão); os perfis por
   base moram ao lado, em `WebsiteDataStore/`, e são o objeto da
   limpeza — fora do manifesto de propósito. */
const DIR_COMPARTILHADO = path.join(homedir(), 'Library/WebKit', BUNDLE_ID, 'WebsiteData');

/** @param {boolean} condicao @param {unknown} recebido @param {string} esperado */
function afirmar(condicao, recebido, esperado) {
  if (!condicao) {
    throw new Error(`recebido ${JSON.stringify(recebido)}; esperado ${JSON.stringify(esperado)}`);
  }
}

/** @param {number} ms @returns {Promise<void>} */
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Semeia a casca mínima (mesma forma de testes-janela) numa pasta. @param {string} dir */
function semearCasca(dir) {
  rmSync(dir, {recursive: true, force: true});
  mkdirSync(path.join(dir, 'curso-prova', 'material'), {recursive: true});
  mkdirSync(path.join(dir, 'estudo'), {recursive: true});
  writeFileSync(path.join(dir, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: dir, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: '', courses: [{id: 'curso-prova', name: 'Cálculo ILucas', path: path.join(dir, 'curso-prova'), color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(dir, 'estado.json'), `${JSON.stringify({
    theme: 'light', chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '2.0.0',
    bounds: {x: 69, y: 49, width: 1191, height: 763},
  })}\n`);
  conferirSementeSintetica(dir, 'Cálculo ILucas');
}

/**
 * Manifesto do armazenamento compartilhado: caminho relativo,
 * tamanho e mtime de cada arquivo sob o WebKit do bundle.
 * @param {string} raiz @param {string} [rel] @param {string[]} [acc]
 * @returns {string[]}
 */
function manifestoCompartilhado(raiz, rel = '', acc = []) {
  if (!existsSync(raiz)) return acc;
  for (const nome of readdirSync(raiz).sort()) {
    const caminho = path.join(raiz, nome);
    const relativo = rel ? `${rel}/${nome}` : nome;
    const meta = statSync(caminho);
    if (meta.isDirectory()) manifestoCompartilhado(caminho, relativo, acc);
    else acc.push(`${relativo} ${meta.size} ${Math.round(meta.mtimeMs)}`);
  }
  return acc;
}

/** Uma subida do app: grupo próprio, stderr coletado por linhas. */
class SubidaWebview {
  /**
   * @param {string} cascaDir @param {string} specStorage
   * @param {string} [ladoProva]
   */
  constructor(cascaDir, specStorage, ladoProva = '') {
    const env = ambienteIsolado(iso, {
      SUMMA_NATIVO_CASCA: '1',
      SUMMA_NATIVO_CASCA_DIR: cascaDir,
      SUMMA_NATIVO_STORAGE_PROVA: specStorage,
      SUMMA_NATIVO_LADO_PROVA: ladoProva,
      SUMMA_NATIVO_TEMA: 'claro',
      SUMMA_NATIVO_TUTOR_FAKE: '1',
      SUMMA_NATIVO_FAKE_OPENCODE: path.join(RAIZ_PORT, 'testes-fakes', 'fake-opencode.mjs'),
    });
    this.filho = lancarAppIsolado(iso, BIN, [], {env, detached: true, stdio: ['ignore', 'pipe', 'pipe']});
    this.pid = this.filho.pid ?? -1;
    this.buffer = '';
    /** @type {string[]} */
    this.linhas = [];
    this.filho.stderr.setEncoding('utf8');
    this.filho.stderr.on('data', (chunk) => {
      this.buffer += chunk;
      let i;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        this.linhas.push(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
      }
    });
    this.filho.stdout.on('data', () => { /* eventos do contrato: não são a sonda */ });
  }

  /**
   * As leituras da sonda publicadas até agora: janela -> valor.
   * @returns {Map<string, string|null>}
   */
  leiturasStorage() {
    /** @type {Map<string, string|null>} */
    const mapa = new Map();
    for (const linha of this.linhas) {
      /* O log sai como desk.storageProva "janela=... valor=\"...\"":
         o detalhe vem entre aspas, com o valor escapado dentro. */
      const alvo = linha.match(/storageProva "?janela=(\S+) verbo=(\S+) chave=(\S+) valor=(.*)$/);
      if (!alvo) continue;
      const bruto = alvo[4].trim().replace(/"$/, '');
      if (bruto === 'null') mapa.set(alvo[1], null);
      else if (bruto.startsWith('\\"')) mapa.set(alvo[1], JSON.parse(`"${bruto.slice(2, -2)}"`));
      else if (bruto.startsWith('"')) mapa.set(alvo[1], JSON.parse(bruto));
    }
    return mapa;
  }

  /**
   * Espera até `predicado` valer sobre as leituras (teto em ms).
   * @param {(leituras: Map<string, string|null>) => boolean} predicado
   * @param {number} tetoMs @param {string} esperado
   */
  async aguardarLeitura(predicado, tetoMs, esperado) {
    const fim = Date.now() + tetoMs;
    while (Date.now() < fim) {
      if (predicado(this.leiturasStorage())) return;
      await dormir(250);
    }
    throw new Error(
      `após ${tetoMs} ms sem ${esperado}; leituras=${JSON.stringify([...this.leiturasStorage()])}; `
      + `cauda do stderr=${JSON.stringify(this.linhas.slice(-40))}`);
  }

  /** Encerra o grupo (TERM, respiro para o WebKit gravar, KILL). */
  async encerrar() {
    try { process.kill(-this.pid, 'SIGTERM'); } catch { /* já morreu */ }
    await dormir(1500);
    try { process.kill(-this.pid, 'SIGKILL'); } catch { /* já morreu */ }
    const fim = Date.now() + 10000;
    for (;;) {
      try { process.kill(this.pid, 0); } catch { return; }
      try { process.kill(-this.pid, 0); } catch { return; }
      if (Date.now() >= fim) throw new Error(`grupo ${this.pid} vivo após 10 s de SIGKILL`);
      await dormir(200);
    }
  }
}

/**
 * Uma subida completa: sobe, espera a leitura esperada da
 * principal, encerra e devolve o mapa de leituras por janela.
 * @param {string} cascaDir @param {string} spec
 * @param {{lado?: string, tetoMs?: number}} [opcoes]
 * @returns {Promise<Map<string, string|null>>}
 */
async function subirELer(cascaDir, spec, opcoes = {}) {
  const subida = new SubidaWebview(cascaDir, spec, opcoes.lado ?? '');
  try {
    await subida.aguardarLeitura((l) => l.has('principal'), opcoes.tetoMs ?? 90000,
      'leitura da sonda na principal');
    return subida.leiturasStorage();
  } finally {
    await subida.encerrar();
  }
}

/** @returns {Promise<void>} */
async function main() {
  afirmar(existsSync(BIN), `ausente: ${BIN}`,
    'bundle desta árvore (SUMMA_TESTE_BIN ou o do target; ver RESULTADO)');
  semearCasca(CASCA_A);
  semearCasca(CASCA_B);
  const manifestoAntes = manifestoCompartilhado(DIR_COMPARTILHADO);
  console.log(`manifesto compartilhado antes: ${manifestoAntes.length} arquivos em ${DIR_COMPARTILHADO}`);

  /* 1. A grava; a própria escrita relê o valor. */
  const gravada = await subirELer(CASCA_A, `gravar ${CHAVE} ${VALOR_A}`);
  afirmar(gravada.get('principal') === VALOR_A, [...gravada], `A grava e relê ${VALOR_A}`);
  console.log('PASSO 1 A grava a chave (principal relê o valor gravado)');
  await dormir(1000);

  /* 2. B não vê a chave de A. */
  const lidaB = await subirELer(CASCA_B, `ler ${CHAVE}`);
  afirmar(lidaB.get('principal') === null, [...lidaB], 'B lê null');
  console.log('PASSO 2 B não vê a chave de A');

  /* 3. A reaberta conserva. */
  const lidaA = await subirELer(CASCA_A, `ler ${CHAVE}`);
  afirmar(lidaA.get('principal') === VALOR_A, [...lidaA], `A reaberta lê ${VALOR_A}`);
  console.log('PASSO 3 A reaberta conserva a chave');

  /* 4. A lateral de A vê a mesma chave: a sonda `soltarler` abre a
     janela lateral pelo caminho real do shim (o mesmo comando do
     clique de soltar) e a lateral lê a chave ao nascer. */
  const comLateral = new SubidaWebview(CASCA_A, `soltarler ${CHAVE}`);
  try {
    await comLateral.aguardarLeitura(
      (l) => l.get('principal') === VALOR_A && l.get('mesa-sidechat') === VALOR_A,
      120000, 'principal e mesa-sidechat lendo o valor de A');
  } finally {
    await comLateral.encerrar();
  }
  console.log('PASSO 4 a janela lateral de A lê a mesma chave da principal');

  /* 5. A e B ao mesmo tempo: cada uma com a sua leitura. */
  const emA = new SubidaWebview(CASCA_A, `ler ${CHAVE}`);
  const emB = new SubidaWebview(CASCA_B, `ler ${CHAVE}`);
  try {
    await emA.aguardarLeitura((l) => l.get('principal') === VALOR_A, 90000, 'A simultânea lendo A');
    await emB.aguardarLeitura((l) => l.get('principal') === null, 90000, 'B simultânea lendo null');
  } finally {
    await emA.encerrar();
    await emB.encerrar();
  }
  console.log('PASSO 5 A e B simultâneas seguem separadas');

  /* 6. O compartilhado não mudou; a limpeza apaga só A e B. */
  await dormir(1000);
  const manifestoDepois = manifestoCompartilhado(DIR_COMPARTILHADO);
  afirmar(JSON.stringify(manifestoDepois) === JSON.stringify(manifestoAntes),
    {antes: manifestoAntes.length, depois: manifestoDepois.length,
      soAntes: manifestoAntes.filter((l) => !manifestoDepois.includes(l)).slice(0, 5),
      soDepois: manifestoDepois.filter((l) => !manifestoAntes.includes(l)).slice(0, 5)},
    'manifesto do armazenamento compartilhado idêntico antes/depois');
  console.log('PASSO 6 armazenamento compartilhado intacto (manifesto igual)');

  const resumo = await encerrarCapturaIsolada(iso, [CASCA_A, CASCA_B]);
  for (const casca of [CASCA_A, CASCA_B]) {
    const caminho = caminhoArmazenamentoWebview(casca).caminho;
    afirmar(caminho !== null && !existsSync(caminho), caminho,
      'armazenamento da base apagado pela limpeza comum');
  }
  console.log(`PASSO 7 limpeza apagou os dois armazenamentos (serves encerrados: ${resumo.opencodeEncerrados.length})`);
  console.log('RESULTADO: 7/7 PASS');
}

main()
  .catch((erro) => {
    console.log(`FAIL: ${erro?.stack ?? erro}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    /* A base mkdtemp da prova é temporária de verdade. */
    await encerrarCapturaIsolada(iso, [CASCA_A, CASCA_B]).catch(() => {});
    rmSync(PROVA, {recursive: true, force: true});
  });
