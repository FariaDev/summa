// @ts-check
/* Prepara a cópia isolada da 1.5.3 para a captura por CDP, uma vez por
   máquina: copia a árvore desk (fs.cpSync, substitui o `ditto`), leva o
   helper fiel `visual-check/windows` para o irmão da cópia (onde o
   `captureHelper` da fiel procura: `deskDir/../visual-check/windows`,
   `boot-host.mts:236`) com sha256 registrado e conferido, e roda npm ci +
   o install.js do Electron na plataforma corrente (cada plataforma baixa
   o binário do Electron dela). Uso:
     node scripts/preparar-fiel-cdp.mjs --origem <desk> --destino <dir>
     [--helper <visual-check/windows>]
   --origem é a árvore desk da tag v1.5.3 (consulta local em
   /tmp/summa-nativo-ref/desk nesta máquina; no CI, o checkout da tag).
   --helper é o binário compilado da fiel (default: o irmão
   visual-check/windows da origem ou ~/Developer/summa/visual-check/windows).
   Depois: node scripts/capturar-153-cdp.mjs claro --desk <dir> --saida PNG */

import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {
  chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync,
} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ErroNomeadoCaptura, caminhoBinarioElectron} from './captura-cdp.mjs';

const USO_PREPARO = 'uso: preparar-fiel-cdp.mjs --origem <desk> --destino <dir> [--helper <visual-check/windows>]';
const MARCA_COPIA_COMPLETA = '.copia-completa';

/** @param {string[]} argv */
function analisarArgumentosPreparo(argv) {
  /** @type {{origem: string|null, destino: string|null, helper: string|null}} */
  const argumentos = {origem: null, destino: null, helper: null};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const valor = argv[++i];
    if (valor === undefined || valor.startsWith('--')) {
      throw new ErroNomeadoCaptura('ERRO_USO', `${flag} sem valor; ${USO_PREPARO}`);
    }
    if (flag === '--origem') argumentos.origem = valor;
    else if (flag === '--destino') argumentos.destino = valor;
    else if (flag === '--helper') argumentos.helper = valor;
    else throw new ErroNomeadoCaptura('ERRO_USO', `flag desconhecida ${flag}; ${USO_PREPARO}`);
  }
  if (!argumentos.origem || !argumentos.destino) {
    throw new ErroNomeadoCaptura('ERRO_USO',
      `origem=${argumentos.origem} destino=${argumentos.destino}; ${USO_PREPARO}`);
  }
  return {origem: argumentos.origem, destino: argumentos.destino, helper: argumentos.helper};
}

/**
 * Roda um comando da toolchain exibindo a saída; no Windows npm é
 * npm.cmd e precisa de shell para ser encontrado via PATH.
 * @param {string} comando @param {string[]} args @param {string} cwd
 */
function rodarFerramenta(comando, args, cwd) {
  const oficial = process.platform === 'win32' && comando === 'npm' ? 'npm.cmd' : comando;
  const resultado = spawnSync(oficial, args, {
    cwd, stdio: 'inherit', shell: process.platform === 'win32',
  });
  if (resultado.error) {
    throw new ErroNomeadoCaptura('ERRO_FERRAMENTA', `${oficial} ${args.join(' ')}: ${resultado.error.message}`);
  }
  if (resultado.status !== 0) {
    throw new ErroNomeadoCaptura('ERRO_FERRAMENTA',
      `${oficial} ${args.join(' ')} saiu com código ${resultado.status}; esperado 0`);
  }
}

/** @param {string} caminho @returns {string} sha256 em hex do arquivo */
export function sha256DeArquivo(caminho) {
  return createHash('sha256').update(readFileSync(caminho)).digest('hex');
}

/**
 * Acha o helper fiel: o caminho informado ou, sem ele, o irmão
 * `visual-check/windows` da origem ou o binário compilado em
 * `~/Developer/summa/visual-check/windows`.
 * @param {string} origem @param {string|null} informado @returns {string|null}
 */
export function resolverHelperFiel(origem, informado) {
  if (informado) {
    if (!existsSync(informado)) {
      throw new ErroNomeadoCaptura('ERRO_HELPER_AUSENTE',
        `helper informado ${informado}; esperado o arquivo visual-check/windows da fiel`);
    }
    return path.resolve(informado);
  }
  const candidatos = [
    path.resolve(origem, '..', 'visual-check', 'windows'),
    path.join(homedir(), 'Developer', 'summa', 'visual-check', 'windows'),
  ];
  return candidatos.find((caminho) => existsSync(caminho)) || null;
}

/**
 * Copia o helper fiel para `<destino>/../visual-check/windows` (o lugar
 * que o `captureHelper` da fiel procura em `boot-host.mts:236`), preserva
 * os bytes e a permissão de execução, registra o sha256 em
 * `windows.sha256` ao lado e confere o hash depois da cópia. Idempotente:
 * com helper e registro iguais não reescreve nada.
 * @param {{origem: string, destino: string, helper?: string|null}} opcoes
 * @returns {{helper: string|null, sha256: string|null, copiou: boolean}}
 */
export function sincronizarHelperVisualCheck({origem, destino, helper}) {
  const origemHelper = resolverHelperFiel(origem, helper || null);
  if (!origemHelper) {
    console.log(`helper visual-check/windows ausente na origem (${origem}) e em ~/Developer/summa; cópia segue sem helper`);
    return {helper: null, sha256: null, copiou: false};
  }
  const pai = path.resolve(destino, '..');
  const pasta = path.join(pai, 'visual-check');
  const arquivo = path.join(pasta, 'windows');
  const registro = path.join(pasta, 'windows.sha256');
  mkdirSync(pasta, {recursive: true});
  const shaOrigem = sha256DeArquivo(origemHelper);
  const registroAtual = existsSync(registro) ? readFileSync(registro, 'utf8').trim().split(/\s+/)[0] : '';
  /* No Windows o NTFS não guarda bit de execução e o `mode` nunca traz 0o111:
     exigir o bit reescrevia o helper a cada montagem (CI 50111014121). */
  const executavel = existsSync(arquivo) && (process.platform === 'win32' || (statSync(arquivo).mode & 0o111) !== 0);
  const destinoIgual = executavel && sha256DeArquivo(arquivo) === shaOrigem;
  if (destinoIgual) {
    if (registroAtual !== shaOrigem) writeFileSync(registro, `${shaOrigem}  windows\n`);
    return {helper: arquivo, sha256: shaOrigem, copiou: false};
  }
  copyFileSync(origemHelper, arquivo);
  chmodSync(arquivo, 0o755);
  const shaDestino = sha256DeArquivo(arquivo);
  if (shaDestino !== shaOrigem) {
    throw new ErroNomeadoCaptura('ERRO_HELPER_SHA',
      `helper copiado ${arquivo}: sha256 ${shaDestino}; esperado ${shaOrigem} igual a ${origemHelper}`);
  }
  writeFileSync(registro, `${shaOrigem}  windows\n`);
  return {helper: arquivo, sha256: shaOrigem, copiou: true};
}

/** @param {string} destino */
export function marcarCopiaCompleta(destino) {
  writeFileSync(path.join(destino, MARCA_COPIA_COMPLETA), '');
}

/** @param {string[]} argv @returns {number} */
function principal(argv) {
  const {origem, destino, helper} = analisarArgumentosPreparo(argv);
  if (!existsSync(path.join(origem, 'main.cjs'))) {
    throw new ErroNomeadoCaptura('ERRO_ORIGEM_INVALIDA',
      `${origem}; esperado árvore desk da 1.5.3 (main.cjs na raiz)`);
  }
  if (!existsSync(path.join(destino, 'node_modules', 'electron'))) {
    console.log(`copiando ${origem} -> ${destino} (fs.cpSync)`);
    cpSync(origem, destino, {recursive: true});
  } else {
    console.log(`destino já tem node_modules/electron: ${destino}`);
  }
  const sincronizado = sincronizarHelperVisualCheck({origem, destino, helper});
  if (sincronizado.helper) {
    console.log(`helper visual-check/windows ${sincronizado.copiou ? 'copiado' : 'conferido'}: sha256 ${sincronizado.sha256}`);
  }
  if (existsSync(caminhoBinarioElectron(destino))) {
    console.log(`Electron já instalado em ${destino}`);
  } else {
    rodarFerramenta('npm', ['ci'], destino);
    rodarFerramenta(process.execPath, [path.join(destino, 'node_modules', 'electron', 'install.js')], destino);
  }
  marcarCopiaCompleta(destino);
  console.log(JSON.stringify({ok: true, destino, helper: sincronizado.helper, sha256: sincronizado.sha256,
    proximo: 'node scripts/capturar-153-cdp.mjs claro --desk <dir> --saida PNG'}));
  return 0;
}

const caminhoDesteArquivo = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === caminhoDesteArquivo) {
  try {
    process.exitCode = principal(process.argv.slice(2));
  } catch (erro) {
    if (erro instanceof ErroNomeadoCaptura) console.error(erro.message);
    else console.error(`ERRO_INESPERADO: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
