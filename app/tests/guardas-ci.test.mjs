// @ts-check
/* Guardas estruturais ligadas no `npm test` (fatia guardas-ci):
   todo lançamento do app versionado passa pela função única que
   valida o ambiente isolado em tempo de execução; nenhum ambiente
   aponta para os dados reais (Application Support, %APPDATA%,
   ~/.config e o runtimePath do config real), nem por symlink;
   retrato por lstat reprova lista vazia e qualquer mudança; serve
   sobrevivente da base reprova com PID e base (serve alheio não);
   janela secundária sem perfil isolado no Rust reprova; teste Rust
   chamando dir_casca() sem SUMMA_NATIVO_CASCA_DIR reprova. Fakes
   nomeados e pastas temporárias: nada aqui toca dado real. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  ErroIsolamentoCaptura, ambienteIsolado, argumentosElectronIsolados,
  caminhoRealResolvido, caminhosDeDadosReais, criarBaseIsolada,
  lancarAppIsolado, validarAmbienteDeLancamento,
} from '../scripts/isolamento-captura.mjs';
import {
  ErroEncerramentoCaptura, encerrarCapturaIsolada, exigirSemServeSobrevivente,
  pastaRuntimeDoConfigReal, servesSobreviventesDaBase,
} from '../scripts/encerrar-captura.mjs';
import {
  ErroRetratoDadosReais, conferirRetrato, diretoriosDoRetrato,
  semearSentinelasSinteticas, tirarRetrato,
} from '../scripts/retrato-dados-reais.mjs';

const DAQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_TAURI = path.resolve(DAQUI, '..');
const RAIZ_REPO = path.resolve(DAQUI, '..', '..');

/* ---------- extrator de chamadas (scanner de lançamentos) ---------- */

/**
 * Texto da chamada a partir do '(' em `abre`, respeitando strings,
 * comentários e templates simples. Sem fechamento, o resto do texto.
 * @param {string} texto @param {number} abre @returns {string}
 */
function extrairChamada(texto, abre) {
  let prof = 0;
  let i = abre;
  while (i < texto.length) {
    const c = texto[i];
    if (c === '/' && texto[i + 1] === '/') { while (i < texto.length && texto[i] !== '\n') i++; continue; }
    if (c === '/' && texto[i + 1] === '*') {
      i += 2;
      while (i < texto.length && !(texto[i] === '*' && texto[i + 1] === '/')) i++;
      i += 2; continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < texto.length) {
        if (texto[i] === '\\') { i += 2; continue; }
        if (q === '`' && texto[i] === '$' && texto[i + 1] === '{') {
          let p = 1; i += 2;
          while (i < texto.length && p > 0) { if (texto[i] === '{') p++; else if (texto[i] === '}') p--; i++; }
          continue;
        }
        if (texto[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    if (c === '(') prof++;
    else if (c === ')') { prof--; if (prof === 0) return texto.slice(abre, i + 1); }
    i++;
  }
  return texto.slice(abre);
}

/**
 * Divide os argumentos da chamada no nível de topo.
 * @param {string} texto @returns {string[]}
 */
function segmentosTopo(texto) {
  const partes = [];
  let prof = 0;
  let inicio = 0;
  let i = 0;
  while (i < texto.length) {
    const c = texto[i];
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < texto.length) {
        if (texto[i] === '\\') { i += 2; continue; }
        if (q === '`' && texto[i] === '$' && texto[i + 1] === '{') {
          let p = 1; i += 2;
          while (i < texto.length && p > 0) { if (texto[i] === '{') p++; else if (texto[i] === '}') p--; i++; }
          continue;
        }
        if (texto[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    if (c === '(' || c === '[' || c === '{') prof++;
    else if (c === ')' || c === ']' || c === '}') prof--;
    else if (c === ',' && prof === 0) { partes.push(texto.slice(inicio, i)); inicio = i + 1; }
    i++;
  }
  partes.push(texto.slice(inicio));
  return partes;
}

/**
 * Nome → lado direito da última atribuição simples antes do índice.
 * @param {string} texto @param {number} ateIndice @returns {Map<string, string>}
 */
function atribuicoesAntes(texto, ateIndice) {
  const mapa = new Map();
  const re = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g;
  let m;
  while ((m = re.exec(texto)) && m.index < ateIndice) {
    let i = re.lastIndex;
    let prof = 0;
    const ini = i;
    while (i < texto.length) {
      const c = texto[i];
      if (c === "'" || c === '"' || c === '`') {
        const q = c; i++;
        while (i < texto.length) { if (texto[i] === '\\') { i += 2; continue; } if (texto[i] === q) { i++; break; } i++; }
        continue;
      }
      if (c === '(' || c === '[' || c === '{') prof++;
      else if (c === ')' || c === ']' || c === '}') prof--;
      else if ((c === ';' || c === '\n') && prof === 0) break;
      i++;
    }
    mapa.set(m[1], texto.slice(ini, i).trim());
  }
  return mapa;
}

const MARCA_DE_APP = /(Electron\.app|electron\.exe|['"`]electron['"`]|\/electron\/|electron\/cli\.js|summa-nativo-tauri|SUMMA_TESTE_BIN|caminhoBinarioElectron|localizarTauriDriver|tauri-driver|--application)/i;
const NOMES_DE_BINARIO_DO_APP = new Set([
  'BIN', 'BINARIO', 'BIN_ELECTRON', 'ELECTRON_BIN', 'BIN_PORTE', 'AMBITUS_BIN',
  'binario', 'binarioElectron', 'electron', 'electronBin', 'exe', 'bin', 'APP', 'driver',
]);

/**
 * A expressão do comando mira o app: literal de Electron/porte/driver,
 * nome de variável de binário, ou variável cujo lado direito (até
 * dois saltos) mira um deles. Strings são ignoradas na caça a nomes.
 * @param {string} comando @param {Map<string, string>} mapa
 * @param {number} [profundidade] @returns {boolean}
 */
function ehComandoDeApp(comando, mapa, profundidade = 0) {
  if (!comando || profundidade > 2) return false;
  if (MARCA_DE_APP.test(comando)) return true;
  const semStrings = comando.replace(/'[^']*'|"[^"]*"|`[^`]*`/g, '');
  const ids = semStrings.match(/[A-Za-z_$][\w$]*/g) ?? [];
  if (ids.some((id) => NOMES_DE_BINARIO_DO_APP.has(id))) return true;
  for (const id of ids) {
    const rhs = mapa.get(id);
    if (rhs && ehComandoDeApp(rhs, mapa, profundidade + 1)) return true;
  }
  return false;
}

/**
 * Os locais de lançamento de um texto JS/TS: spawn-family cru e a
 * função única (lancar/executar). Comentário de linha não conta.
 * @param {string} texto
 * @returns {{fn: string, linha: number, comando: string, chamada: string, indice: number, viaLancar: boolean, ehApp: boolean}[]}
 */
function localizarLancamentos(texto) {
  const re = /\b(spawn|spawnSync|exec|execFile|execFileSync|fork|lancarAppIsolado|executarAppIsoladoSincrono)\s*\(/g;
  /** @type {{fn: string, linha: number, comando: string, viaLancar: boolean, ehApp: boolean}[]} */
  const locais = [];
  let m;
  while ((m = re.exec(texto))) {
    const inicioLinha = texto.lastIndexOf('\n', m.index) + 1;
    if (texto.slice(inicioLinha, m.index).includes('//')) continue;
    if (/function\s*$/.test(texto.slice(Math.max(0, m.index - 30), m.index))) continue;
    const fn = m[1];
    const viaLancar = fn.startsWith('lancarApp') || fn.startsWith('executarApp');
    const chamada = extrairChamada(texto, re.lastIndex - 1);
    const segs = segmentosTopo(chamada.slice(1, -1));
    const comando = viaLancar ? (segs[1] ?? '').trim() : (segs[0] ?? '').trim();
    const mapa = atribuicoesAntes(texto, m.index);
    const porArgs = !viaLancar && /process\.execPath/.test(comando)
      && /electron\/cli\.js|Electron|summa-nativo-tauri/.test(segs[1] ?? '');
    locais.push({
      fn,
      linha: texto.slice(0, m.index).split('\n').length,
      comando,
      chamada,
      indice: m.index,
      viaLancar,
      ehApp: viaLancar || porArgs || ehComandoDeApp(comando, mapa),
    });
  }
  return locais;
}

/**
 * Exceções explícitas à função única, cada uma com motivo. Exceção
 * cujo arquivo sumiu do rastreio ou cujo padrão não casa mais com o
 * texto reprova (exceção podre) — é para ser removida, não eterna.
 */
export const EXCECOES_DE_LANCAMENTO = [
  {
    /* Só apareceu depois do commit 66d733d: `git ls-files` não via o
       arquivo enquanto ele não era versionado. */
    arquivo: 'app/tests/guardas-ci.test.mjs',
    motivo: 'os lançamentos aqui são textos de exemplo que o próprio teste analisa; nenhum é executado',
    padrao: /const ROTEIRO_SEM_TRAVA = \[/,
  },
  {
    arquivo: 'app/scripts/captura-cdp.mjs',
    motivo: 'casca comum de captura CDP: lança via lancarAppIsolado com a base do chamador (opcoes.baseIsolada); quem chama criarBaseIsolada é o chamador',
    padrao: /lancarAppIsolado\(opcoes\.baseIsolada/,
  },
];

/**
 * Problemas de lançamento de app num roteiro shell/Python/PowerShell:
 * literal do app executado, `open` de .app, Start-Process, ou
 * variável de binário executada em .sh. Comentários não contam.
 * @param {string} arquivo @param {string} texto @returns {string[]}
 */
function problemasEmShell(arquivo, texto) {
  /** @type {string[]} */
  const problemas = [];
  texto.split('\n').forEach((linha, indice) => {
    const cmd = linha.trim();
    if (cmd.startsWith('#') || cmd.startsWith('//')) return;
    const literalDeApp = /(Electron\.app|electron\.exe|summa-nativo-tauri)/.test(linha);
    const executa = /\b(Popen|subprocess|os\.system|Start-Process)\b/.test(linha)
      || /^\s*open\s/.test(linha)
      || /"\$(BIN|BIN_COM|BIN_SEM|binario)"\s*(\\|$)/.test(linha);
    const abreApp = /^\s*open\s+.*\.app\b/.test(linha) && !/spctl/.test(linha);
    if ((literalDeApp && executa) || abreApp) {
      problemas.push(`${arquivo}:${indice + 1} lançamento de app fora da função única isolada`);
    }
  });
  return problemas;
}

/**
 * Os problemas de lançamento do app num arquivo versionado. Arquivo
 * com exceção explícita só reprova se o padrão dela não casar mais.
 * @param {string} arquivo @param {string} texto
 * @param {typeof EXCECOES_DE_LANCAMENTO} [excecoes]
 * @returns {string[]}
 */
/**
 * Um lançamento cru é aceito (compatibilidade com roteiros de outras
 * fatias já escritos) somente quando o ambiente DELE é demonstrável:
 * import de ambienteIsolado, base criada por criarBaseIsolada no
 * próprio arquivo, e o `env` do local vindo de `ambienteIsolado(iso)`
 * inline ou por variável rastreável — e, se Electron, com
 * --user-data-dir da base nos argumentos. Sem isso, só a função
 * única (que valida em tempo de execução) é aceita.
 * @param {string} texto
 * @param {{comando: string, chamada: string, indice: number}} local
 * @returns {boolean}
 */
function aceitaEnvIsoladoRastreado(texto, local) {
  const isoVar = /const\s+([A-Za-z_$][\w$]*)\s*=\s*criarBaseIsolada\s*\(/.exec(texto)?.[1];
  if (!isoVar) return false;
  if (!/import\s*\{[^}]*\bambienteIsolado\b[^}]*\}\s*from\s*['"][^'"]*isolamento-captura\.mjs['"]/s.test(texto)) return false;
  const padraoIso = new RegExp(`ambienteIsolado\\(\\s*${isoVar}\\b`);
  let envOk = padraoIso.test(local.chamada);
  if (!envOk) {
    const nomeEnv = /\benv\s*:\s*([A-Za-z_$][\w$]*)/.exec(local.chamada)?.[1]
      ?? (/\{\s*env[,\s}]/.test(local.chamada) ? 'env' : null);
    if (nomeEnv) {
      const mapa = atribuicoesAntes(texto, local.indice);
      envOk = padraoIso.test(mapa.get(nomeEnv) ?? '');
    }
  }
  if (!envOk) return false;
  const pareceElectron = /Electron\.app|electron\.exe|electron\/cli\.js/i.test(`${local.comando} ${local.chamada}`)
    || /\b(BIN_ELECTRON|ELECTRON_BIN|electron|electronBin|binarioElectron)\b/.test(local.comando);
  if (!pareceElectron) return true;
  return local.chamada.includes(`argumentosElectronIsolados(${isoVar})`)
    || local.chamada.includes('--user-data-dir=');
}

function problemasDeLancamentoDeApp(arquivo, texto, excecoes = EXCECOES_DE_LANCAMENTO) {
  const excecao = excecoes.find((e) => e.arquivo === arquivo);
  if (excecao) {
    return excecao.padrao.test(texto) ? []
      : [`${arquivo}: exceção podre — o padrão não casa mais com o texto; atualize ou remova a exceção (${excecao.motivo})`];
  }
  if (/\.(sh|ps1|py)$/.test(arquivo)) return problemasEmShell(arquivo, texto);
  const locais = localizarLancamentos(texto).filter((s) => s.ehApp);
  /** @type {string[]} */
  const problemas = [];
  for (const local of locais) {
    if (!local.viaLancar && !aceitaEnvIsoladoRastreado(texto, local)) {
      problemas.push(`${arquivo}:${local.linha} lançamento de app fora de lancarAppIsolado/executarAppIsoladoSincrono (${local.fn} ${local.comando.slice(0, 60)})`);
    }
  }
  if (locais.length > 0 && !/criarBaseIsolada\s*\(/.test(texto)) {
    problemas.push(`${arquivo}: sem criarBaseIsolada( (base isolada e limpeza comuns)`);
  }
  if (locais.some((s) => s.viaLancar)
    && !/import\s*\{[^}]*\b(?:lancarAppIsolado|executarAppIsoladoSincrono)\b[^}]*\}\s*from\s*['"][^'"]*isolamento-captura\.mjs['"]/s.test(texto)) {
    problemas.push(`${arquivo}: lançamento isolado sem import de lancarAppIsolado/executarAppIsoladoSincrono do isolamento-captura.mjs`);
  }
  return problemas;
}

/**
 * Os problemas dos blocos `run:` de um workflow: binário do app
 * executado direto (fora de um roteiro.node que isola por dentro).
 * @param {string} texto @returns {string[]}
 */
function problemasDeLinhasDeWorkflow(linhas) {
  /** @type {string[]} */
  const problemas = [];
  linhas.forEach((linha, indice) => {
    const cmd = linha.trim();
    if (cmd === '' || cmd.startsWith('#')) return;
    if (/^echo\b/.test(cmd)) return;
    if (cmd.includes('node scripts/') || cmd.includes('node app/')) return;
    if (/^\s*(BIN|BINARIO|APP_BIN)\w*=/.test(linha)) return;
    if (/\b(cargo test|tauri build|cargo install|npm |npx |sudo |apt-get|brew |git |python3? -I)/.test(cmd)) return;
    // Conferência de arquivo não é execução: `test -x "$BIN"` sozinho
    // passa; `test -x "$BIN" && "$BIN"` reprova pelo segundo termo.
    const semConferencia = linha
      .replace(/\becho\s+("[^"]*"|'[^']*'|\S+)/g, 'echo-removido')
      .replace(/\btest\s+-[xfed]\s+"?[^|;&]+/g, 'test-removido')
      .replace(/\[\s+-[xfed]\s+"?[^;\]]+\]/g, '[conferencia-removida]');
    const executaApp = /(^|[\s|;&/])("?\$\{?(?:PRE|BIN|BINARIO)\b|"?\$BIN"?|summa-nativo-tauri(?:\.exe)?|Electron\.app|electron\.exe)/.test(semConferencia)
      || (/^\s*open\s/.test(linha) && /\.app\b/.test(semConferencia));
    if (executaApp) {
      problemas.push(`workflow:${indice + 1} binário do app executado direto no run: (${cmd.slice(0, 80)})`);
    }
  });
  return problemas;
}

/**
 * Extrai as linhas dos blocos `run:` (inline e em bloco) de um YAML
 * de workflow, com o número da linha original.
 * @param {string} texto @returns {{linha: string, numero: number}[]}
 */
function linhasDeRunDoWorkflow(texto) {
  /** @type {{linha: string, numero: number}[]} */
  const coletadas = [];
  const linhas = texto.split('\n');
  let indentBloco = -1;
  linesLoop: for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    if (indentBloco >= 0) {
      const indent = linha.length - linha.trimStart().length;
      if (linha.trim() === '' || indent > indentBloco) {
        coletadas.push({linha, numero: i + 1});
        continue linesLoop;
      }
      indentBloco = -1;
    }
    const achado = /^(\s*)(?:-\s*)?run:\s*(.*)$/.exec(linha);
    if (achado) {
      const resto = achado[2].trim();
      if (resto === '|' || resto === '>' || resto === '|-') {
        indentBloco = achado[1].length;
      } else if (resto !== '') {
        coletadas.push({linha: resto, numero: i + 1});
      }
    }
  }
  return coletadas;
}

/**
 * Os problemas de lançamento nos `run:` de um texto de workflow.
 * @param {string} texto @returns {string[]}
 */
function problemasDeWorkflow(texto) {
  const coletadas = linhasDeRunDoWorkflow(texto);
  return problemasDeLinhasDeWorkflow(coletadas.map((c) => c.linha)).map((p) => {
    const achado = /^workflow:(\d+) (.*)$/.exec(p);
    if (!achado) return p;
    const original = coletadas[Number(achado[1]) - 1];
    return `workflow:${original?.numero ?? achado[1]} ${achado[2]}`;
  });
}

/**
 * Problemas de janela webview sem o perfil isolado por base: cada
 * `WebviewWindowBuilder::new` precisa estar embrulhado em
 * `isolamento_webview::aplicar(...)` (antes) ou ter o construtor
 * aplicado antes do `.build()` (depois) — vale para principal via
 * config, lateral, impressão e material.
 * @param {string} arquivo @param {string} texto @returns {string[]}
 */
function problemasWebviewSemIsolamento(arquivo, texto) {
  /** @type {string[]} */
  const problemas = [];
  const re = /WebviewWindowBuilder::new/g;
  let m;
  while ((m = re.exec(texto))) {
    const antes = texto.slice(Math.max(0, m.index - 200), m.index);
    const depois = texto.slice(m.index, m.index + 800);
    const embrulhadoAntes = /isolamento_webview::aplicar\(\s*$/.test(antes);
    const aplicadoDepois = depois.split('.build()')[0].includes('isolamento_webview::aplicar(');
    if (!embrulhadoAntes && !aplicadoDepois) {
      const linha = texto.slice(0, m.index).split('\n').length;
      problemas.push(`${arquivo}:${linha} WebviewWindowBuilder::new sem isolamento_webview::aplicar`);
    }
  }
  return problemas;
}

/**
 * Problemas de teste Rust chamando `dir_casca()` (a que lê o
 * ambiente do processo e, sem SUMMA_NATIVO_CASCA_DIR, copia para a
 * pasta padrão de produção) sem antes definir a variável para uma
 * pasta temporária no mesmo teste. Só a região `#[cfg(test)]`
 * conta; `dir_casca_de` (pura) não é o problema.
 * @param {string} arquivo @param {string} texto @returns {string[]}
 */
function problemasDeDirCascaEmTeste(arquivo, texto) {
  const inicioTestes = texto.indexOf('#[cfg(test)]');
  if (inicioTestes < 0) return [];
  const trecho = texto.slice(inicioTestes);
  /** @type {string[]} */
  const problemas = [];
  const re = /\bdir_casca\(\)/g;
  let m;
  while ((m = re.exec(trecho))) {
    const desdeUltimoTeste = trecho.slice(trecho.lastIndexOf('#[test]', m.index) + 1, m.index);
    if (!desdeUltimoTeste.includes('SUMMA_NATIVO_CASCA_DIR')) {
      const indiceGlobal = inicioTestes + m.index;
      const linha = texto.slice(0, indiceGlobal).split('\n').length;
      problemas.push(`${arquivo}:${linha} teste chama dir_casca() sem definir SUMMA_NATIVO_CASCA_DIR (copiaria para a pasta padrão)`);
    }
  }
  return problemas;
}

/**
 * Arquivos rastreados pelo git sob `prefixo`, com as extensões dadas.
 * @param {string} prefixo @param {RegExp} extensoes @returns {string[]}
 */
function arquivosRastreados(prefixo, extensoes) {
  return execFileSync('git', ['-C', RAIZ_REPO, 'ls-files', prefixo], {encoding: 'utf8'})
    .split('\n').filter((f) => f !== '' && extensoes.test(f)).sort();
}

/* ---------- scanner: casos nomeados ---------- */

const ROTEIRO_SEM_TRAVA = [
  "import {spawn} from 'node:child_process';",
  "const filho = spawn(BIN_ELECTRON, [FONTE], {env: process.env});",
  '',
].join('\n');

const ROTEIRO_COM_TRAVA = [
  "import {criarBaseIsolada, lancarAppIsolado} from './isolamento-captura.mjs';",
  "const iso = criarBaseIsolada('roteiro-novo');",
  'const filho = lancarAppIsolado(iso, BINARIO, [], {envExtra: {SUMMA_NATIVO_TEMA: \'claro\'}});',
  '',
].join('\n');

const ROTEIRO_SPAWN_CRU_COM_ENV_ISOLADO = [
  "import {ambienteIsolado, criarBaseIsolada} from './isolamento-captura.mjs';",
  "const iso = criarBaseIsolada('roteiro-cru');",
  "const filho = spawn(BIN, [], {env: ambienteIsolado(iso, {})});",
  '',
].join('\n');

test('roteiro sem trava reprova; com a função única isolada passa', () => {
  const reprovado = problemasDeLancamentoDeApp('app/scripts/roteiro-falso.mjs', ROTEIRO_SEM_TRAVA);
  assert.ok(reprovado.some((p) => p.includes('lançamento de app fora')), reprovado.join('\n'));
  assert.ok(reprovado.some((p) => p.includes('sem criarBaseIsolada')), reprovado.join('\n'));
  assert.deepEqual(
    problemasDeLancamentoDeApp('app/scripts/roteiro-falso.mjs', ROTEIRO_COM_TRAVA), []);
});

test('spawn cru só é aceito com env de ambienteIsolado rastreável (compat: roteiro da fatia fix-livros)', () => {
  // inline, como provar-fix-livros-progresso.mjs da outra fatia
  const inlineBom = [
    "import {ambienteIsolado, criarBaseIsolada} from './isolamento-captura.mjs';",
    "const iso = criarBaseIsolada('fix-livros-falso');",
    "const f = spawn(BINARIO, [], {env: ambienteIsolado(iso, {SUMMA_NATIVO_CASCA_DIR: RUNTIME}), stdio: ['ignore', 'pipe', 'pipe']});",
    '',
  ].join('\n');
  assert.deepEqual(problemasDeLancamentoDeApp('app/scripts/falso.mjs', inlineBom), []);
  // por variável rastreável até ambienteIsolado(iso)
  const porVariavel = [
    "import {ambienteIsolado, criarBaseIsolada} from './isolamento-captura.mjs';",
    "const iso = criarBaseIsolada('var-falso');",
    "const ambiente = ambienteIsolado(iso, {});",
    "const f = spawn(BIN, [], {env: ambiente, stdio: 'ignore'});",
    '',
  ].join('\n');
  assert.deepEqual(problemasDeLancamentoDeApp('app/scripts/falso.mjs', porVariavel), []);
  // env manual não rastreável reprova mesmo com import e base certos
  const manual = [
    "import {ambienteIsolado, criarBaseIsolada} from './isolamento-captura.mjs';",
    "const iso = criarBaseIsolada('manual-falso');",
    "const env = {...process.env, HOME: iso.homeIso};",
    "const f = spawn(BIN, [], {env, stdio: 'ignore'});",
    '',
  ].join('\n');
  assert.ok(problemasDeLancamentoDeApp('app/scripts/falso.mjs', manual)
    .some((p) => p.includes('lançamento de app fora')));
  // Electron rastreável mas sem --user-data-dir reprova
  const electronSemUserData = [
    "import {ambienteIsolado, criarBaseIsolada} from './isolamento-captura.mjs';",
    "const iso = criarBaseIsolada('electron-falso');",
    "const f = spawn(BIN_ELECTRON, [FONTE], {env: ambienteIsolado(iso, {})});",
    '',
  ].join('\n');
  assert.ok(problemasDeLancamentoDeApp('app/scripts/falso.mjs', electronSemUserData)
    .some((p) => p.includes('lançamento de app fora')));
  // o fake histórico segue como documentação do padrão cru aceito
  assert.deepEqual(problemasDeLancamentoDeApp(
    'app/scripts/roteiro-falso.mjs', ROTEIRO_SPAWN_CRU_COM_ENV_ISOLADO), []);
});

test('Electron via process.execPath+cli.js cru reprova; via função única passa', () => {
  const cru = [
    "import {criarBaseIsolada} from './isolamento-captura.mjs';",
    "const iso = criarBaseIsolada('f14-falso');",
    "const f = spawn(process.execPath, [path.join(FONTE, 'electron/cli.js'), FONTE], {env: ambienteIsolado(iso, {})});",
    '',
  ].join('\n');
  assert.ok(problemasDeLancamentoDeApp('app/scripts/falso.mjs', cru)
    .some((p) => p.includes('lançamento de app fora')));
  const bom = cru.replace('spawn(process.execPath,', 'lancarAppIsolado(iso, process.execPath,')
    .replace("import {criarBaseIsolada}", "import {criarBaseIsolada, lancarAppIsolado}");
  assert.deepEqual(problemasDeLancamentoDeApp('app/scripts/falso.mjs', bom), []);
});

test('WebDriver cru reprova; driver via função única passa', () => {
  const cru = [
    "import {spawn} from 'node:child_process';",
    "const driver = localizarTauriDriver(null);",
    "const f = spawn(driver, ['--port', '4444'], {env: ambienteIsolado(iso, {})});",
    "const iso2 = criarBaseIsolada('wd');",
    '',
  ].join('\n');
  assert.ok(problemasDeLancamentoDeApp('app/scripts/falso.mjs', cru)
    .some((p) => p.includes('lançamento de app fora')));
  const bom = cru.replace('spawn(driver,', 'lancarAppIsolado(iso2, driver,')
    .replace("import {spawn} from 'node:child_process';",
      "import {criarBaseIsolada, lancarAppIsolado} from './isolamento-captura.mjs';");
  assert.deepEqual(problemasDeLancamentoDeApp('app/scripts/falso.mjs', bom), []);
});

test('exceção podre reprova (padrão que não casa mais)', () => {
  const excecoesFalsas = [{
    arquivo: 'app/x.mjs',
    motivo: 'motivo falso de teste',
    padrao: /padrao-que-nao-existe/,
  }];
  const problemas = problemasDeLancamentoDeApp('app/x.mjs', ROTEIRO_COM_TRAVA, excecoesFalsas);
  assert.equal(problemas.length, 1);
  assert.ok(problemas[0].includes('exceção podre'));
});

test('helpers de sistema (swift, screencapture, lsof) não são lançamento de app', () => {
  const texto = [
    "const r = spawnSync('swift', [GESTOS, 'janela'], {});",
    "const s = spawnSync('lsof', ['-v'], {});",
    "const t = spawnSync('taskkill', ['/PID', '1'], {});",
    '',
  ].join('\n');
  assert.deepEqual(problemasDeLancamentoDeApp('app/scripts/falso.mjs', texto), []);
});

test('workflow: binário direto no run reprova; roteiro que isola por dentro passa', () => {
  const ruim = [
    'jobs:',
    '  x:',
    '    steps:',
    '      - run: "$GITHUB_WORKSPACE/app/summa-nativo-tauri --pdf x"',
    '',
  ].join('\n');
  assert.ok(problemasDeWorkflow(ruim).some((p) => p.includes('executado direto')));
  const bom = [
    'jobs:',
    '  x:',
    '    steps:',
    '      - name: captura',
    '        run: |',
    '          BIN="$GITHUB_WORKSPACE/alvo/summa-nativo-tauri"',
    '          node scripts/capturar-tauri-webdriver.mjs --binario "$BIN" --saida f.png',
    '      - run: cargo test --locked --release',
    '',
  ].join('\n');
  assert.deepEqual(problemasDeWorkflow(bom), []);
});

test('workflow: conferência de arquivo e echo não são execução; executar depois da conferência reprova', () => {
  const soConferencia = [
    'jobs:',
    '  x:',
    '    steps:',
    '      - run: |',
    '          test -x "$BIN" || { echo "binario ausente: $BIN"; exit 1; }',
    '          echo "usando $BIN e summa-nativo-tauri"',
    '          node scripts/provar-pdf-escala.mjs --binario "$BIN"',
    '',
  ].join('\n');
  assert.deepEqual(problemasDeWorkflow(soConferencia), []);
  const executaDepois = [
    'jobs:',
    '  x:',
    '    steps:',
    '      - run: |',
    '          test -x "$BIN" && "$BIN" --pdf x.pdf',
    '',
  ].join('\n');
  assert.ok(problemasDeWorkflow(executaDepois).some((p) => p.includes('executado direto')));
});

test('webview: new sem aplicar reprova; embrulhado antes ou aplicado depois passa', () => {
  const sem = 'let j = WebviewWindowBuilder::new(&app, "x", url).build();\n';
  assert.equal(problemasWebviewSemIsolamento('falso.rs', sem).length, 1);
  const antes = 'let j = crate::isolamento_webview::aplicar(WebviewWindowBuilder::new(\n  &app, "x", url))\n  .build();\n';
  assert.deepEqual(problemasWebviewSemIsolamento('falso.rs', antes), []);
  const depois = [
    'let mut c = tauri::webview::WebviewWindowBuilder::new(&app, "x", url).title("t");',
    'let c = crate::isolamento_webview::aplicar(c);',
    'let j = c.build();',
    '',
  ].join('\n');
  assert.deepEqual(problemasWebviewSemIsolamento('falso.rs', depois), []);
});

test('dir_casca() em teste sem a variável reprova; com set_var para tmp passa; dir_casca_de não conta', () => {
  const sem = [
    '#[cfg(test)]',
    'mod testes {',
    '    #[test]',
    '    fn chama_a_pasta() { let _ = dir_casca(); }',
    '}',
    '',
  ].join('\n');
  assert.equal(problemasDeDirCascaEmTeste('falso.rs', sem).length, 1);
  const com = sem.replace('fn chama_a_pasta() {',
    'fn chama_dir_casca() { std::env::set_var("SUMMA_NATIVO_CASCA_DIR", "/tmp/falso");');
  assert.deepEqual(problemasDeDirCascaEmTeste('falso.rs', com), []);
  const pura = sem.replace('dir_casca()', 'dir_casca_de(None, None, None, None, "linux")');
  assert.deepEqual(problemasDeDirCascaEmTeste('falso.rs', pura), []);
  const producao = 'fn producao() { let _ = dir_casca(); }\n';
  assert.deepEqual(problemasDeDirCascaEmTeste('falso.rs', producao), []);
});

/* ---------- validador de ambiente (fakes nomeados) ---------- */

/**
 * Monta o cenário falso completo: casa real falsa, base isolada
 * falsa sob ela, caminhos proibidos da plataforma linux falsa.
 * @returns {{casaRealFalsa: string, isoFalsa: object, proibidosFalsos: string[],
 *            opcoes: object, ambienteBom: Record<string, string>}}
 */
function cenarioValidadorFalso() {
  const casaRealFalsa = mkdtempSync(path.join(tmpdir(), 'guardas-casa-real-'));
  const baseFalsa = mkdtempSync(path.join(tmpdir(), 'guardas-base-'));
  const isoFalsa = criarBaseIsolada('guardas-ci-falso', baseFalsa);
  const proibidosFalsos = caminhosDeDadosReais({casaReal: casaRealFalsa, plataforma: 'linux'});
  const opcoes = {casaReal: casaRealFalsa, plataforma: 'linux', caminhosProibidos: proibidosFalsos};
  const ambienteBom = ambienteIsolado(isoFalsa, {}, {plataforma: 'linux', ambienteBase: {PATH: '/usr/bin'}});
  return {casaRealFalsa, isoFalsa, proibidosFalsos, opcoes, ambienteBom};
}

test('validador aceita ambiente de ambienteIsolado com userData da base', () => {
  const {isoFalsa, opcoes, ambienteBom} = cenarioValidadorFalso();
  try {
    assert.equal(validarAmbienteDeLancamento(isoFalsa, ambienteBom,
      [...argumentosElectronIsolados(isoFalsa)], {...opcoes, exigirUserDataDir: true}), true);
  } finally {
    rmSync(isoFalsa.base, {recursive: true, force: true});
  }
});

test('env com HOME real, casca real e userData real reprovam', () => {
  const {casaRealFalsa, isoFalsa, proibidosFalsos, opcoes, ambienteBom} = cenarioValidadorFalso();
  try {
    assert.throws(() => validarAmbienteDeLancamento(isoFalsa,
      {...ambienteBom, HOME: casaRealFalsa}, [], opcoes),
      (e) => e instanceof ErroIsolamentoCaptura && /HOME=/.test(e.message) && /esperado/.test(e.message));
    assert.throws(() => validarAmbienteDeLancamento(isoFalsa,
      {...ambienteBom, SUMMA_NATIVO_CASCA_DIR: proibidosFalsos[1]}, [], opcoes),
      /SUMMA_NATIVO_CASCA_DIR=/);
    assert.throws(() => validarAmbienteDeLancamento(isoFalsa, ambienteBom,
      [`--user-data-dir=${proibidosFalsos[0]}`], {...opcoes, exigirUserDataDir: true}),
      /--user-data-dir=/);
    assert.throws(() => validarAmbienteDeLancamento(isoFalsa, ambienteBom, [],
      {...opcoes, exigirUserDataDir: true}), /args=/);
    assert.throws(() => validarAmbienteDeLancamento(isoFalsa,
      {...ambienteBom, ELECTRON_RUN_AS_NODE: '1'}, [], opcoes), /ELECTRON_RUN_AS_NODE=/);
  } finally {
    rmSync(casaRealFalsa, {recursive: true, force: true});
    rmSync(isoFalsa.base, {recursive: true, force: true});
  }
});

test('symlink para a pasta real reprova', {skip: process.platform === 'win32'}, () => {
  const {casaRealFalsa, isoFalsa, proibidosFalsos, opcoes, ambienteBom} = cenarioValidadorFalso();
  try {
    mkdirSync(proibidosFalsos[1], {recursive: true});
    const atalhoFalso = path.join(isoFalsa.base, 'atalho-para-a-mesa');
    symlinkSync(proibidosFalsos[1], atalhoFalso, 'dir');
    assert.throws(() => validarAmbienteDeLancamento(isoFalsa,
      {...ambienteBom, SUMMA_NATIVO_CASCA_DIR: atalhoFalso}, [], opcoes),
      /SUMMA_NATIVO_CASCA_DIR=/);
    assert.equal(caminhoRealResolvido(atalhoFalso), caminhoRealResolvido(proibidosFalsos[1]));
  } finally {
    rmSync(casaRealFalsa, {recursive: true, force: true});
    rmSync(isoFalsa.base, {recursive: true, force: true});
  }
});

test('runtimePath do config real entra nos proibidos; sem a chave valem as fixas; inexistente falha claro sem vazar caminho', () => {
  const {casaRealFalsa, isoFalsa, ambienteBom} = cenarioValidadorFalso();
  const pastaMesaFalsa = proibidosPelaCasa(casaRealFalsa);
  const pastaRuntimeRealFalsa = mkdtempSync(path.join(tmpdir(), 'guardas-runtime-real-'));
  try {
    mkdirSync(pastaMesaFalsa, {recursive: true});
    const baseLinux = {casaReal: casaRealFalsa, plataforma: 'linux'};
    assert.equal(pastaRuntimeDoConfigReal(baseLinux), null);
    writeFileSync(path.join(pastaMesaFalsa, 'config.json'),
      JSON.stringify({runtimePath: pastaRuntimeRealFalsa, courses: [{name: 'nome-que-nao-vaza'}]}));
    const comRuntime = caminhosDeDadosReais({...baseLinux, incluirRuntimeDoConfig: true});
    assert.ok(comRuntime.includes(pastaRuntimeRealFalsa));
    assert.throws(() => validarAmbienteDeLancamento(isoFalsa,
      {...ambienteBom, SUMMA_NATIVO_CASCA_DIR: pastaRuntimeRealFalsa}, [],
      {...baseLinux, caminhosProibidos: comRuntime}), /SUMMA_NATIVO_CASCA_DIR=/);
    const inexistente = path.join(casaRealFalsa, 'runtime-que-nao-existe');
    writeFileSync(path.join(pastaMesaFalsa, 'config.json'),
      JSON.stringify({runtimePath: inexistente}));
    assert.throws(() => pastaRuntimeDoConfigReal(baseLinux),
      (e) => e instanceof ErroEncerramentoCaptura && e.codigo === 'ERRO_CONFIG_RUNTIME'
        && !e.message.includes(inexistente) && !e.message.includes('runtime-que-nao-existe'));
  } finally {
    rmSync(casaRealFalsa, {recursive: true, force: true});
    rmSync(isoFalsa.base, {recursive: true, force: true});
    rmSync(pastaRuntimeRealFalsa, {recursive: true, force: true});
  }
});

/**
 * A pasta "Mesa de Estudos" falsa (linux) dentro da casa falsa.
 * @param {string} casaRealFalsa @returns {string}
 */
function proibidosPelaCasa(casaRealFalsa) {
  return path.join(casaRealFalsa, '.config', 'Mesa de Estudos');
}

test('criarBaseIsolada com base dentro dos dados reais reprova sem criar nada', () => {
  const mesaReal = caminhosDeDadosReais({incluirRuntimeDoConfig: true})[1];
  const baseProibida = path.join(mesaReal, 'sub-guardas-ci');
  assert.throws(() => criarBaseIsolada('guardas-ci-proibida', baseProibida),
    (e) => e instanceof ErroIsolamentoCaptura && /base=/.test(e.message));
  assert.ok(!existsSync(baseProibida), 'nada foi criado na pasta real');
});

test('lancarAppIsolado lança com env isolado (filho vê o HOME da base) e reprova env real sem lançar', async () => {
  const {casaRealFalsa, isoFalsa} = cenarioValidadorFalso();
  try {
    const filho = lancarAppIsolado(isoFalsa, process.execPath,
      ['-e', 'process.stdout.write(process.env.HOME ?? "")'],
      {stdio: ['ignore', 'pipe', 'pipe']});
    let saida = '';
    filho.stdout.on('data', (pedaco) => { saida += String(pedaco); });
    const codigo = await new Promise((resolve) => filho.on('close', resolve));
    assert.equal(codigo, 0);
    assert.equal(saida, isoFalsa.homeIso);
    const ambienteRealFalso = {...ambienteIsolado(isoFalsa, {}, {ambienteBase: {PATH: '/usr/bin'}}),
      HOME: casaRealFalsa};
    assert.throws(() => lancarAppIsolado(isoFalsa, process.execPath, ['-e', '1'],
      {env: ambienteRealFalso, stdio: 'ignore'}), /HOME=/);
  } finally {
    rmSync(casaRealFalsa, {recursive: true, force: true});
    rmSync(isoFalsa.base, {recursive: true, force: true});
  }
});

/* ---------- retrato dos dados reais (fakes nomeados) ---------- */

test('retrato: íntegro confere; arquivo alterado, criado ou apagado reprova sem nomes na saída', () => {
  const pastaFalsaDaMesa = mkdtempSync(path.join(tmpdir(), 'guardas-retrato-mesa-'));
  const arquivoFalso = path.join(pastaFalsaDaMesa, 'desk.json');
  try {
    writeFileSync(arquivoFalso, '{"curso":"sintetico"}\n');
    mkdirSync(path.join(pastaFalsaDaMesa, 'livros'));
    writeFileSync(path.join(pastaFalsaDaMesa, 'livros', 'indice.txt'), 'sintetico\n');
    const retrato = tirarRetrato([pastaFalsaDaMesa]);
    assert.ok(retrato.total >= 4);
    assert.match(retrato.hash, /^[0-9a-f]{64}$/);
    assert.deepEqual(conferirRetrato(retrato, [pastaFalsaDaMesa]).iguais, true);

    writeFileSync(arquivoFalso, '{"curso":"sintetico alterado"}\n');
    const futuro = new Date(Date.now() + 5000);
    utimesSync(arquivoFalso, futuro, futuro);
    const mudado = conferirRetrato(retrato, [pastaFalsaDaMesa]);
    assert.equal(mudado.iguais, false);
    assert.ok(mudado.diferencas >= 1);
    assert.ok(!JSON.stringify(mudado).includes('desk.json'), 'a saída não lista nomes reais');

    const retrato2 = tirarRetrato([pastaFalsaDaMesa]);
    writeFileSync(path.join(pastaFalsaDaMesa, 'arquivo-novo.txt'), 'novo\n');
    assert.equal(conferirRetrato(retrato2, [pastaFalsaDaMesa]).iguais, false);
    rmSync(path.join(pastaFalsaDaMesa, 'arquivo-novo.txt'));
    rmSync(arquivoFalso);
    assert.equal(conferirRetrato(retrato2, [pastaFalsaDaMesa]).iguais, false);
  } finally {
    rmSync(pastaFalsaDaMesa, {recursive: true, force: true});
  }
});

test('retrato vazio reprova ao tirar e ao conferir', () => {
  const pastaVaziaFalsa = mkdtempSync(path.join(tmpdir(), 'guardas-retrato-vazia-'));
  try {
    assert.throws(() => tirarRetrato([pastaVaziaFalsa]),
      (e) => e instanceof ErroRetratoDadosReais && e.codigo === 'ERRO_RETRATO_VAZIO');
    assert.throws(() => tirarRetrato([path.join(pastaVaziaFalsa, 'nao-existe')]),
      /ERRO_RETRATO_VAZIO/);
    assert.throws(() => conferirRetrato(
      /** @type {any} */ ({versao: 1, entradas: [], total: 0, hash: 'x'}), [pastaVaziaFalsa]),
      /ERRO_RETRATO_VAZIO/);
  } finally {
    rmSync(pastaVaziaFalsa, {recursive: true, force: true});
  }
});

test('retrato não segue symlink (conta o link, não abre o alvo)', {skip: process.platform === 'win32'}, () => {
  const pastaFalsa = mkdtempSync(path.join(tmpdir(), 'guardas-retrato-link-'));
  const alvoFalso = mkdtempSync(path.join(tmpdir(), 'guardas-retrato-alvo-'));
  try {
    writeFileSync(path.join(pastaFalsa, 'solto.txt'), 'x\n');
    writeFileSync(path.join(alvoFalso, 'dentro.txt'), 'y\n');
    symlinkSync(alvoFalso, path.join(pastaFalsa, 'atalho'), 'dir');
    const retrato = tirarRetrato([pastaFalsa]);
    const entradaLink = retrato.entradas.find((e) => e.caminho.endsWith('atalho'));
    assert.equal(entradaLink?.tipo, 'link');
    assert.ok(!retrato.entradas.some((e) => e.caminho.endsWith('dentro.txt')));
    writeFileSync(path.join(alvoFalso, 'dentro.txt'), 'mudou no alvo\n');
    assert.equal(conferirRetrato(retrato, [pastaFalsa]).iguais, true,
      'mudança atrás do symlink não entra no retrato lstat-only (declarado)');
  } finally {
    rmSync(pastaFalsa, {recursive: true, force: true});
    rmSync(alvoFalso, {recursive: true, force: true});
  }
});

test('sentinelas: só CI, só em pasta inexistente; config sintético aponta runtimePath também semeado', () => {
  const casaRealFalsa = mkdtempSync(path.join(tmpdir(), 'guardas-sentinela-casa-'));
  const runtimeSinteticoFalso = path.join(tmpdir(), `guardas-runtime-sintetico-${process.pid}`);
  const opcoesBase = {casaReal: casaRealFalsa, plataforma: 'linux', diretorioRuntimeSintetico: runtimeSinteticoFalso};
  try {
    assert.throws(() => semearSentinelasSinteticas({...opcoesBase, ci: false}),
      (e) => e instanceof ErroRetratoDadosReais && e.codigo === 'ERRO_USO');
    assert.ok(!existsSync(path.join(casaRealFalsa, '.config', 'Mesa de Estudos')));
    const resumo = semearSentinelasSinteticas({...opcoesBase, ci: true});
    assert.equal(resumo.semeados, 3);
    assert.equal(resumo.runtimeSemeado, true);
    const dirs = diretoriosDoRetrato({casaReal: casaRealFalsa, plataforma: 'linux'});
    assert.ok(dirs.includes(runtimeSinteticoFalso), 'runtime sintético entra no retrato via config');
    const retrato = tirarRetrato(dirs);
    assert.ok(retrato.total >= 4);
    // segunda semeadura: pasta existente não é tocada
    const sentinela = path.join(casaRealFalsa, '.config', 'Mesa de Estudos', 'sentinela-guardas-ci.txt');
    writeFileSync(sentinela, 'conteudo do teste\n');
    const resumo2 = semearSentinelasSinteticas({...opcoesBase, ci: true});
    assert.equal(resumo2.semeados, 0);
    assert.equal(readFileSync(sentinela, 'utf8'), 'conteudo do teste\n');
  } finally {
    rmSync(casaRealFalsa, {recursive: true, force: true});
    rmSync(runtimeSinteticoFalso, {recursive: true, force: true});
  }
});

/* ---------- serve sobrevivente (fakes nomeados) ---------- */

test('serve sobrevivente da base reprova com pid e base; serve alheio não reprova', async () => {
  const {casaRealFalsa, isoFalsa} = cenarioValidadorFalso();
  const baseServe = isoFalsa.base;
  const sobreviventeFalso = {
    pid: 424242,
    comando: '/opt/opencode serve --hostname 127.0.0.1 --port 0',
    arquivos: [path.join(baseServe, 'xdg-data', 'opencode', 'opencode.db')],
  };
  const alheiosFalsos = [
    {...sobreviventeFalso, pid: 424243, comando: '/opt/opencode serve --service'},
    {...sobreviventeFalso, pid: 424244, arquivos: [path.join(casaRealFalsa, '.local', 'share', 'opencode', 'opencode.db')]},
    {...sobreviventeFalso, pid: 424245, arquivos: ['/tmp/outra-prova/opencode/opencode.db']},
  ];
  try {
    await assert.rejects(
      encerrarCapturaIsolada(isoFalsa, isoFalsa.runtimeDir, {
        casaReal: casaRealFalsa, casa: casaRealFalsa, tetoMs: 10,
        listarProcessos: () => [sobreviventeFalso], matar: () => {},
      }),
      (e) => e instanceof ErroEncerramentoCaptura && e.codigo === 'ERRO_SERVE_SOBREVIVENTE'
        && e.message.includes('pid=424242') && e.message.includes(`base=${baseServe}`));
    const verificacao = exigirSemServeSobrevivente([baseServe], {
      casaReal: casaRealFalsa, listarProcessos: () => alheiosFalsos,
    });
    assert.equal(verificacao.verificavel, true);
    assert.deepEqual(verificacao.sobreviventes, []);
    const resumoLimpo = await encerrarCapturaIsolada(isoFalsa, isoFalsa.runtimeDir, {
      casaReal: casaRealFalsa, casa: casaRealFalsa, tetoMs: 10,
      listarProcessos: () => alheiosFalsos,
    });
    assert.deepEqual(resumoLimpo.serveNaoVerificavel, []);
  } finally {
    rmSync(casaRealFalsa, {recursive: true, force: true});
    rmSync(isoFalsa.base, {recursive: true, force: true});
  }
});

test('no Windows a sobrevivência é lacuna declarada (verificavel=false), nunca passe silencioso', () => {
  const verificacao = servesSobreviventesDaBase(['/tmp/base-falsa'], {plataforma: 'win32'});
  assert.deepEqual(verificacao, {sobreviventes: [], verificavel: false});
});

/* ---------- varreduras reais do repositório ---------- */

test('varredura real: todo arquivo versionado que lança o app passa pela função única', () => {
  const arquivos = arquivosRastreados('app', /\.(mjs|cjs|js|ts|sh|ps1|py)$/)
    .filter((f) => !f.startsWith('app/casca-real/src/'));
  assert.ok(arquivos.length >= 200, `varredura cobriu ${arquivos.length} arquivos`);
  /** @type {string[]} */
  const problemas = [];
  for (const arquivo of arquivos) {
    const texto = readFileSync(path.join(RAIZ_REPO, arquivo), 'utf8');
    problemas.push(...problemasDeLancamentoDeApp(arquivo, texto));
  }
  for (const excecao of EXCECOES_DE_LANCAMENTO) {
    assert.ok(arquivos.includes(excecao.arquivo),
      `exceção aponta para arquivo fora do rastreio: ${excecao.arquivo}`);
  }
  assert.deepEqual(problemas, []);
});

test('varredura real: run: dos workflows não executa o app direto', () => {
  const workflows = arquivosRastreados('.github/workflows', /\.ya?ml$/);
  assert.ok(workflows.length >= 1);
  /** @type {string[]} */
  const problemas = [];
  for (const arquivo of workflows) {
    const texto = readFileSync(path.join(RAIZ_REPO, arquivo), 'utf8');
    for (const problema of problemasDeWorkflow(texto)) {
      problemas.push(`${arquivo}:${problema.replace(/^workflow:/, '')}`);
    }
  }
  assert.deepEqual(problemas, []);
});

test('varredura real: webview secundária sempre com perfil isolado; teste Rust nunca chama dir_casca() sem a variável', () => {
  const arquivosRs = arquivosRastreados('app/src-tauri/src', /\.rs$/);
  assert.ok(arquivosRs.length >= 20);
  /** @type {string[]} */
  const problemasWebview = [];
  /** @type {string[]} */
  const problemasDirCasca = [];
  for (const arquivo of arquivosRs) {
    const texto = readFileSync(path.join(RAIZ_REPO, arquivo), 'utf8');
    problemasWebview.push(...problemasWebviewSemIsolamento(arquivo, texto));
    problemasDirCasca.push(...problemasDeDirCascaEmTeste(arquivo, texto));
  }
  assert.deepEqual(problemasWebview, []);
  assert.deepEqual(problemasDirCasca, []);
});

test('varredura real: caminho canônico só por caminho.rs (no Windows o std devolve \\\\?\\C:)', () => {
  const crus = arquivosRastreados('app/src-tauri/src', /\.rs$/)
    .filter((arquivo) => !arquivo.endsWith('/caminho.rs'))
    .filter((arquivo) => /\bcanonicalize\s*\(/.test(readFileSync(path.join(RAIZ_REPO, arquivo), 'utf8')));
  assert.deepEqual(crus, [], 'use crate::caminho::canonico');
});

test('workflow roda cargo test completo e o retrato dos dados reais nos três sistemas', () => {
  const texto = readFileSync(
    path.join(RAIZ_REPO, '.github/workflows/app-testes.yml'), 'utf8');
  assert.ok(texto.includes('cargo test --locked --release --features tauri/custom-protocol'),
    'cargo test completo com --locked no mesmo perfil do build');
  assert.ok(!/\bprocesso::testes::/.test(texto) && !/cargo test [^\n]*abrir_so::/.test(texto),
    'os dois filtros antigos saíram');
  assert.ok(texto.includes('retrato-dados-reais.mjs semear'), 'semeadura de sentinelas no CI');
  assert.ok(texto.includes('retrato-dados-reais.mjs tirar'), 'retrato antes dos testes');
  assert.ok(texto.includes('retrato-dados-reais.mjs conferir'), 'conferência depois dos testes');
  assert.ok(texto.includes('CARGO_HOME') && texto.includes('RUSTUP_HOME'),
    'cargo test com HOME temporário preservando CARGO_HOME/RUSTUP_HOME');
});
