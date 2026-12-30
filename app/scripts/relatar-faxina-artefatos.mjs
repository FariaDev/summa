// @ts-check
/* Relatório 100% read-only de faxina de artefatos antigos (*.log.app e bundles):
   lista tamanho em bytes/MiB, idade em dias e total recuperável.
   Nunca apaga, move ou altera nenhum arquivo ou diretório. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const MS_POR_DIA = 86_400_000;
const BYTES_POR_MIB = 1024 * 1024;
const DIAS_PADRAO = 3;

/** @typedef {{diretorios: string[], diasMinimos: number, json: boolean}} OpcoesFaxina */
/** @typedef {{caminho: string, tipo: 'log-app' | 'app-bundle' | 'instalador', bytes: number, mib: number, idadeDias: number, mtimeIso: string}} ItemArtefato */
/** @typedef {{diretorios: string[], diretoriosAusentes: string[], diasMinimos: number, candidatos: ItemArtefato[], resumo: {quantidade: number, totalBytes: number, totalMib: number}}} RelatorioFaxina */

/** @param {number} bytes @returns {number} */
function bytesParaMib(bytes) {
  return Number((bytes / BYTES_POR_MIB).toFixed(2));
}

/** @param {string} nome @param {fs.Stats} stat @returns {ItemArtefato['tipo'] | null} */
function classificarArtefato(nome, stat) {
  if (stat.isSymbolicLink()) return null;
  if (nome.endsWith('.log.app')) return 'log-app';
  if (stat.isDirectory() && nome.endsWith('.app')) return 'app-bundle';
  if (stat.isFile() && /\.(dmg|msi|AppImage|deb|rpm)$/i.test(nome)) return 'instalador';
  return null;
}

/** Soma o tamanho de um arquivo ou diretório sem seguir symlinks. @param {string} caminho @returns {number} */
function calcularTamanhoBytes(caminho) {
  const stat = fs.lstatSync(caminho);
  if (stat.isSymbolicLink()) return 0;
  if (!stat.isDirectory()) return stat.size;
  let total = 0;
  for (const entrada of fs.readdirSync(caminho)) {
    total += calcularTamanhoBytes(path.join(caminho, entrada));
  }
  return total;
}

/** @param {string[]} argv @returns {OpcoesFaxina} */
export function lerArgumentosFaxina(argv) {
  /** @type {OpcoesFaxina} */
  const opcoes = {diretorios: [], diasMinimos: DIAS_PADRAO, json: false};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') { opcoes.json = true; continue; }
    if (arg === '--dias') {
      const valor = argv[i + 1];
      if (!valor || /^-[A-Za-z-]/.test(valor)) {
        throw new Error(`argumento --dias recebido sem valor; esperado número >= 0`);
      }
      const dias = Number(valor);
      if (!Number.isFinite(dias) || dias < 0) {
        throw new Error(`--dias recebido "${valor}"; esperado número finito >= 0`);
      }
      opcoes.diasMinimos = dias;
      i += 1;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`flag desconhecida "${arg}"; esperadas --dias, --json`);
    }
    opcoes.diretorios.push(path.resolve(arg));
  }
  if (opcoes.diretorios.length === 0) {
    throw new Error('nenhum diretório informado; uso: node scripts/relatar-faxina-artefatos.mjs <dir...> [--dias N] [--json]');
  }
  return opcoes;
}

/** @param {string} caminho @returns {string} */
function caminhoCanonico(caminho) {
  try {
    return fs.realpathSync(caminho);
  } catch {
    return path.resolve(caminho);
  }
}

/** Deduplica artefatos quando diretórios de varredura se sobrepõem. @param {ItemArtefato[]} candidatos @returns {ItemArtefato[]} */
function deduplicarCandidatos(candidatos) {
  const vistos = new Set();
  const unicos = [];
  for (const item of candidatos) {
    const chave = caminhoCanonico(item.caminho);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    unicos.push(item);
  }
  return unicos;
}

/** Percorre `dir` em modo somente leitura coletando artefatos elegíveis. @param {string} dir @param {number} diasMinimos @param {number} agoraMs @param {ItemArtefato[]} destino */
function coletarEmDiretorio(dir, diasMinimos, agoraMs, destino) {
  for (const nome of fs.readdirSync(dir)) {
    const caminho = path.join(dir, nome);
    const stat = fs.lstatSync(caminho);
    if (stat.isSymbolicLink()) continue;
    const tipo = classificarArtefato(nome, stat);
    if (tipo) {
      const idadeDias = Number(((agoraMs - stat.mtimeMs) / MS_POR_DIA).toFixed(2));
      if (idadeDias < diasMinimos) continue;
      const bytes = calcularTamanhoBytes(caminho);
      destino.push({
        caminho,
        tipo,
        bytes,
        mib: bytesParaMib(bytes),
        idadeDias,
        mtimeIso: new Date(stat.mtimeMs).toISOString(),
      });
      continue;
    }
    if (stat.isDirectory()) coletarEmDiretorio(caminho, diasMinimos, agoraMs, destino);
  }
}

/**
 * Gera relatório read-only de artefatos antigos sem remover nenhum arquivo.
 * @param {OpcoesFaxina} opcoes
 * @param {{agoraMs?: number}} [deps]
 * @returns {RelatorioFaxina}
 */
export function relatarFaxinaArtefatos(opcoes, deps = {}) {
  const agoraMs = deps.agoraMs ?? Date.now();
  /** @type {ItemArtefato[]} */
  const candidatos = [];
  /** @type {string[]} */
  const diretoriosAusentes = [];
  for (const dir of opcoes.diretorios) {
    if (!fs.existsSync(dir) || !fs.lstatSync(dir).isDirectory()) {
      diretoriosAusentes.push(dir);
      continue;
    }
    coletarEmDiretorio(dir, opcoes.diasMinimos, agoraMs, candidatos);
  }
  const candidatosUnicos = deduplicarCandidatos(candidatos);
  candidatosUnicos.sort((a, b) => b.bytes - a.bytes || a.caminho.localeCompare(b.caminho));
  const totalBytes = candidatosUnicos.reduce((soma, item) => soma + item.bytes, 0);
  return {
    diretorios: opcoes.diretorios,
    diretoriosAusentes,
    diasMinimos: opcoes.diasMinimos,
    candidatos: candidatosUnicos,
    resumo: {
      quantidade: candidatosUnicos.length,
      totalBytes,
      totalMib: bytesParaMib(totalBytes),
    },
  };
}

/** @param {RelatorioFaxina} relatorio @returns {string} */
export function formatarRelatorioFaxina(relatorio) {
  const linhas = [
    `relatar-faxina-artefatos (somente leitura — nada foi apagado)`,
    `critério: idade >= ${relatorio.diasMinimos} dia(s)`,
    `candidatos: ${relatorio.resumo.quantidade} | total recuperável: ${relatorio.resumo.totalMib.toFixed(2)} MiB (${relatorio.resumo.totalBytes} bytes)`,
  ];
  for (const ausente of relatorio.diretoriosAusentes) {
    linhas.push(`aviso: diretório ausente ou não é pasta: ${ausente}`);
  }
  for (const item of relatorio.candidatos) {
    linhas.push(`- ${item.mib.toFixed(2)} MiB (${item.bytes} B) | ${item.idadeDias.toFixed(2)}d | ${item.tipo} | ${item.caminho}`);
  }
  return linhas.join('\n');
}

/** @param {string[]} argv */
function main(argv) {
  const opcoes = lerArgumentosFaxina(argv);
  const relatorio = relatarFaxinaArtefatos(opcoes);
  console.log(opcoes.json ? JSON.stringify(relatorio, null, 2) : formatarRelatorioFaxina(relatorio));
}

const ehPrincipal = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (ehPrincipal) {
  try {
    main(process.argv.slice(2));
  } catch (erro) {
    console.error(`relatar-faxina-artefatos: erro: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exitCode = 1;
  }
}
