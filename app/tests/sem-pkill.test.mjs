// @ts-check
/* Guarda sem-pkill: nenhum arquivo de código nosso em app/
   pode chamar pkill, killall ou `taskkill /IM` — encerramento apenas
   pelo pid lançado e descendentes (scripts/encerrar-arvore.mjs). A
   varredura tira comentários antes de procurar, então comentário que
   proíbe continua permitido (e o próprio texto da guarda fica de fora).
   casca-real/src é cópia fiel intocável: fica fora do escopo. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const DAQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_REPO = path.resolve(DAQUI, '..', '..');
const ARQUIVO_DA_GUARDA = 'app/tests/sem-pkill.test.mjs';
/** @type {string[]} */
const PASTAS_FORA_DO_ESCOPO = ['app/casca-real/src/'];
/** @type {Set<string>} */
const EXTENSOES_DE_CODIGO = new Set([
  '.mjs', '.cjs', '.js', '.mts', '.cts', '.ts', '.tsx', '.jsx',
  '.sh', '.bash', '.zsh', '.swift', '.py', '.ps1', '.bat', '.cmd', '.rs',
]);
const LINGUAGENS_COMENTARIO_TRALHA = new Set(['.sh', '.bash', '.zsh', '.py', '.ps1']);

/** @param {string} texto @param {string} arquivo @returns {string} */
function semComentarios(texto, arquivo) {
  const ext = path.extname(arquivo).toLowerCase();
  if (ext === '.bat' || ext === '.cmd') {
    return texto.split('\n')
      .map((linha) => (/^\s*(?:rem(?:\s|$)|::)/i.test(linha) ? '' : linha))
      .join('\n');
  }
  const hash = LINGUAGENS_COMENTARIO_TRALHA.has(ext);
  const ps1 = ext === '.ps1';
  const rust = ext === '.rs';
  const blocoAninhado = ext === '.swift' || ext === '.rs';
  let saida = '';
  let i = 0;
  /** @type {string | null} */
  let aspas = null;
  while (i < texto.length) {
    const c = texto[i];
    const prox = texto[i + 1] ?? '';
    if (aspas !== null) {
      if (c === '\\' && (aspas !== "'" || !hash)) {
        saida += c + prox;
        i += 2;
        continue;
      }
      saida += c;
      if (c === aspas) aspas = null;
      i++;
      continue;
    }
    if (ps1 && c === '<' && prox === '#') {
      i += 2;
      while (i < texto.length && !(texto[i] === '#' && texto[i + 1] === '>')) {
        if (texto[i] === '\n') saida += '\n';
        i++;
      }
      i += 2;
      saida += ' ';
      continue;
    }
    if (hash && c === '#' && (i === 0 || /[\s;(){}]/.test(texto[i - 1]))) {
      while (i < texto.length && texto[i] !== '\n') i++;
      continue;
    }
    if (!hash) {
      if (c === '/' && prox === '/') {
        while (i < texto.length && texto[i] !== '\n') i++;
        continue;
      }
      if (c === '/' && prox === '*') {
        let profundidade = 1;
        i += 2;
        while (i < texto.length && profundidade > 0) {
          if (texto[i] === '\n') saida += '\n';
          if (blocoAninhado && texto[i] === '/' && texto[i + 1] === '*') {
            profundidade++;
            i += 2;
            continue;
          }
          if (texto[i] === '*' && texto[i + 1] === '/') {
            profundidade--;
            i += 2;
            continue;
          }
          i++;
        }
        saida += ' ';
        continue;
      }
      if (c === '/' && pareceInicioDeRegex(saida)) {
        let j = i + 1;
        let emClasse = false;
        while (j < texto.length) {
          const ch = texto[j];
          if (ch === '\\') { j += 2; continue; }
          if (ch === '\n') break;
          if (ch === '[') emClasse = true;
          else if (ch === ']') emClasse = false;
          else if (ch === '/' && !emClasse) { j++; break; }
          j++;
        }
        saida += texto.slice(i, j);
        i = j;
        continue;
      }
    }
    if (c === '"' || c === '\'' || (!hash && !rust && c === '`')) {
      if (rust && c === '\'') {
        if (!/^'(?:\\.|[^'\\])'/.test(texto.slice(i, i + 8))) {
          saida += c;
          i++;
          continue;
        }
      }
      aspas = c;
      saida += c;
      i++;
      continue;
    }
    saida += c;
    i++;
  }
  return saida;
}

/** @param {string} saida @returns {boolean} */
function pareceInicioDeRegex(saida) {
  const resto = saida.replace(/\s+$/, '');
  if (resto === '') return true;
  const ultimo = resto[resto.length - 1] ?? '';
  if ('([{:;,=!?&|+-*%^~<>'.includes(ultimo)) return true;
  return /\b(?:return|case|throw|typeof|instanceof|in|of|new|delete|void|await|yield|else|do)$/.test(resto);
}

/** @param {string} texto @param {number} indice @returns {number} */
function linhaDe(texto, indice) {
  let linha = 1;
  for (let k = 0; k < indice && k < texto.length; k++) if (texto[k] === '\n') linha++;
  return linha;
}

/** @type {Array<{nome: string, padrao: RegExp}>} */
const REGRAS_PROIBIDAS = [
  {nome: 'pkill', padrao: /\bpkill\b/g},
  {nome: 'killall', padrao: /\bkillall\b/g},
  {nome: 'taskkill /IM', padrao: /\btaskkill(?:\.exe)?\b[\s\S]{0,240}?\/IM\b/gi},
];

/**
 * Arquivos onde `pgrep -f`/`pgrep -x` é SÓ LEITURA (nunca alimenta kill),
 * um motivo por linha. Arquivo novo com `pgrep -f`/`pgrep -x` fora desta
 * lista reprova; `pgrep -P <pid lançado>` continua permitido.
 * @type {Map<string, string>}
 */
const PGREP_SOMENTE_LEITURA = new Map([
  ['app/scripts/capturar-153-b6.mjs', 'pgrep -x Finder só escolhe o pid focado na foto (G4_FOCO=inativo); não alimenta encerramento'],
  ['app/scripts/provar-tauri-g4.mjs', 'pgrep -x Finder só escolhe o pid focado na foto (G4_FOCO=inativo); não alimenta encerramento'],
  ['app/scripts/capturar-153-openimage.mjs', 'pgrep -x Preview só lê pid/janelas do Preview para fotografar; nunca encerra o Preview (só ⌘W quando o roteiro o abriu)'],
  ['app/scripts/provar-tauri-openimage.mjs', 'pgrep -x Preview só lê pid/janelas do Preview para fotografar; nunca encerra o Preview (só ⌘W quando o roteiro o abriu)'],
]);
const REGRA_PGREP_CHAMADA = /(['"`])(?:[^'"`\n]*\/)?pgrep(?:\.exe)?\1\s*,\s*(?:\{[^}\n]*\}\s*,\s*)?\[([^\]\n]*)\]/g;
const REGRA_PGREP_OPCOES = /(['"`])(-[A-Za-z-]+)\1/g;
const REGRA_PGREP_SHELL = /\bpgrep(?:\.exe)?(?=\s)((?:\s+--?[A-Za-z][A-Za-z-]*)*)/g;
const REGRA_KILL_NO_ARQUIVO = /\bprocess\.kill\s*\(|\.kill\s*\(/;

/** @param {string} opcao @returns {boolean} */
function opcaoPgrepPorNome(opcao) {
  if (opcao.startsWith('--')) return opcao === '--full' || opcao === '--exact';
  return /^-[A-Za-z]*[fx][A-Za-z]*$/.test(opcao);
}

/** @param {string} limpo @returns {Array<{linha: number, trecho: string}>} */
function usosDePgrepPorNome(limpo) {
  /** @type {Array<{indice: number, linha: number, trecho: string}>} */
  const usos = [];
  REGRA_PGREP_CHAMADA.lastIndex = 0;
  let achado;
  while ((achado = REGRA_PGREP_CHAMADA.exec(limpo))) {
    const conteudo = achado[2] ?? '';
    REGRA_PGREP_OPCOES.lastIndex = 0;
    let opcao;
    while ((opcao = REGRA_PGREP_OPCOES.exec(conteudo))) {
      if (opcaoPgrepPorNome(opcao[2] ?? '')) {
        usos.push({
          indice: achado.index,
          linha: linhaDe(limpo, achado.index),
          trecho: achado[0].replace(/\s+/g, ' ').slice(0, 100),
        });
        break;
      }
    }
  }
  REGRA_PGREP_SHELL.lastIndex = 0;
  while ((achado = REGRA_PGREP_SHELL.exec(limpo))) {
    const opcoes = (achado[1] ?? '').trim().split(/\s+/).filter(Boolean);
    if (opcoes.some(opcaoPgrepPorNome)) {
      usos.push({
        indice: achado.index,
        linha: linhaDe(limpo, achado.index),
        trecho: achado[0].replace(/\s+/g, ' ').slice(0, 100),
      });
    }
  }
  return usos.sort((a, b) => a.indice - b.indice)
    .map(({linha, trecho}) => ({linha, trecho}));
}

/**
 * @param {string} arquivo @param {string} limpo
 * @param {Map<string, string>} [permitidos] @returns {string[]}
 */
function problemasDePgrepPorNome(arquivo, limpo, permitidos = PGREP_SOMENTE_LEITURA) {
  const usos = usosDePgrepPorNome(limpo);
  if (usos.length === 0) return [];
  if (!permitidos.has(arquivo)) {
    return usos.map((uso) => `${arquivo}:${uso.linha}: pgrep -f/-x fora da lista de leitura (${uso.trecho})`);
  }
  if (REGRA_KILL_NO_ARQUIVO.test(limpo)) {
    return usos.map((uso) => `${arquivo}:${uso.linha}: pgrep -f/-x com kill no mesmo arquivo (${uso.trecho})`);
  }
  return [];
}

/**
 * @param {string} texto @param {string} arquivo @param {string} [limpo] @returns {string[]}
 */
function varreduraDeProibidos(texto, arquivo, limpo = semComentarios(texto, arquivo)) {
  /** @type {string[]} */
  const achados = [];
  for (const regra of REGRAS_PROIBIDAS) {
    regra.padrao.lastIndex = 0;
    let achado;
    while ((achado = regra.padrao.exec(limpo))) {
      achados.push(`${arquivo}:${linhaDe(limpo, achado.index)}: ${regra.nome}`);
      if (achado[0].length === 0) regra.padrao.lastIndex++;
    }
  }
  return achados;
}

/** @returns {string[]} */
function listarArquivosDeCodigo() {
  const saida = execFileSync('git', ['-C', RAIZ_REPO, 'ls-files', 'app'], {encoding: 'utf8'});
  return String(saida).split('\n').map((linha) => linha.trim()).filter(Boolean)
    .filter((rel) => EXTENSOES_DE_CODIGO.has(path.extname(rel).toLowerCase()))
    .filter((rel) => rel !== ARQUIVO_DA_GUARDA)
    .filter((rel) => !PASTAS_FORA_DO_ESCOPO.some((prefixo) => rel.startsWith(prefixo)));
}

test('nenhum código nosso em app/ chama pkill, killall, taskkill /IM ou pgrep -f/-x com kill', () => {
  const arquivos = listarArquivosDeCodigo();
  assert.ok(arquivos.length > 100, `esperado varrer o código de app/; vieram ${arquivos.length} arquivos`);
  /** @type {string[]} */
  const problemas = [];
  /** @type {Set<string>} */
  const comPgrepPorNome = new Set();
  for (const rel of arquivos) {
    const texto = readFileSync(path.join(RAIZ_REPO, rel), 'utf8');
    const limpo = semComentarios(texto, rel);
    problemas.push(...varreduraDeProibidos(texto, rel, limpo));
    if (usosDePgrepPorNome(limpo).length > 0) {
      comPgrepPorNome.add(rel);
      problemas.push(...problemasDePgrepPorNome(rel, limpo));
    }
  }
  for (const rel of PGREP_SOMENTE_LEITURA.keys()) {
    if (!comPgrepPorNome.has(rel)) {
      problemas.push(`${rel}: entrada da lista de pgrep somente leitura sem uso (podre)`);
    }
  }
  assert.deepEqual(problemas, [],
    `chamadas proibidas (use scripts/encerrar-arvore.mjs só com o pid lançado/descendentes, ou caminho exato da cópia):\n${problemas.join('\n')}`);
});

test('a varredura pega as chamadas em código e deixa passar comentário que proíbe', () => {
  const proibidos = [
    ["execFile('pkill', ['-f', 'Summa153.app']);\n", 'a.mjs', 1],
    ["await execFileP('pkill', ['-f', 'ref153']);\n", 'b.mjs', 1],
    ["spawnSync('killall', ['Summa']);\n", 'c.mjs', 1],
    ["spawnSync('taskkill', ['/IM', 'Summa.exe']);\n", 'd.mjs', 1],
    ["execFile('taskkill.exe', ['/F', '/IM', 'Summa.exe']);\n", 'e.ps1', 1],
    ['pkill -f Summa\n', 'f.sh', 1],
    ['killall -9 Summa\n', 'g.sh', 1],
    ['taskkill /IM Summa.exe\n', 'h.cmd', 1],
  ];
  for (const [texto, arquivo, quantidade] of proibidos) {
    assert.equal(varreduraDeProibidos(/** @type {string} */ (texto), /** @type {string} */ (arquivo)).length, quantidade,
      `deve pegar: ${texto}`);
  }
  /** @type {Array<[string, string]>} */
  const permitidos = [
    ["// nada de pkill por nome neste arquivo\n/* killall também não */\nconst x = 1;\n", 'permitido.mjs'],
    ["/* proíbe pkill e killall */\nconst comando = 'echo ok';\n", 'permitido.mjs'],
    ["execFile('taskkill', ['/PID', String(filho.pid), '/T', '/F']);\n", 'permitido.mjs'],
    ["const regexComAspas = /['\"]/;\n// pkill em comentário depois de regex\nconst y = 2;\n", 'permitido.mjs'],
    ['#!/bin/sh\n# pkill proibido por nome\necho ok\n', 'permitido.sh'],
    ['# proíbe pkill\n', 'scripts.sh'],
    ['# pkill proibido\necho ok\n', 'permitido.py'],
    ['<# pkill proibido #>\necho ok\n', 'permitido.ps1'],
    ['REM pkill proibido\n:: killall proibido\necho ok\n', 'permitido.cmd'],
  ];
  for (const [texto, arquivo] of permitidos) {
    assert.deepEqual(varreduraDeProibidos(texto, arquivo), [],
      `não deve acusar: ${texto}`);
  }
});

test('regra pgrep -f/-x: acusa fora da lista e com kill; pgrep -P e comentário passam', () => {
  const permitidos = new Map([['app/x/permitido.mjs', 'motivo de teste']]);
  /** @type {Array<[string, string]>} */
  const proibidos = [
    ["spawnSync('pgrep', ['-f', 'Summa']); process.kill(1, 'SIGKILL');\n", 'app/fora.mjs'],
    ["await execFileP('/usr/bin/pgrep', ['-x', 'Preview']);\n", 'app/fora.mjs'],
    ['pgrep -f Summa | xargs kill\n', 'fora.sh'],
    ['pgrep -x Preview\n', 'fora.sh'],
    ["execFileSync('pgrep', ['-x', 'Finder']);\nprocess.kill(pid, 'SIGTERM');\n", 'app/x/permitido.mjs'],
  ];
  for (const [texto, arquivo] of proibidos) {
    assert.ok(problemasDePgrepPorNome(arquivo, semComentarios(texto, arquivo), permitidos).length > 0,
      `deve acusar: ${texto}`);
  }
  /** @type {Array<[string, string]>} */
  const aceitos = [
    ["spawnSync('pgrep', ['-P', String(filho.pid)]);\nprocess.kill(pid, 'SIGKILL');\n", 'app/outro.mjs'],
    ["execFileSync('pgrep', ['-x', 'Finder']);\nativar(pid);\n", 'app/x/permitido.mjs'],
    ['// pgrep -f proibido por nome\nconst x = 1;\n', 'app/outro.mjs'],
  ];
  for (const [texto, arquivo] of aceitos) {
    assert.deepEqual(problemasDePgrepPorNome(arquivo, semComentarios(texto, arquivo), permitidos), [],
      `não deve acusar: ${texto}`);
  }
});
