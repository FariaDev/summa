// @ts-check
/* B.11 R3: regras PURAS do backup/share fiéis à Summa 1.5.3 — textos do
   locale nos dois idiomas (err.backup/err.git/err.pkg/err.zip e afins),
   config do destino, negativa dura de captura, política de binários,
   decisão do automático, predicados de remapeamento e transcrições da
   prévia. Sem I/O: o host (backup-shim.mjs) e o Rust confinado fazem o
   resto, espelhando backup-files/config/schedule/relocate fiéis. */


/** @param {unknown} valor @returns {valor is Record<string, unknown>} */
export function ehObjetoSimples(valor) {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/** @param {unknown} valor @returns {string} */
export function describeReceived(valor) {
  if (Array.isArray(valor)) return `array com ${valor.length} item(ns)`;
  if (ehObjetoSimples(valor)) {
    const chaves = Object.keys(valor).sort();
    return chaves.length ? `objeto com chaves [${chaves.join(', ')}]` : 'objeto vazio';
  }
  if (valor === null) return 'null';
  if (valor === undefined) return 'ausente';
  if (typeof valor === 'string') return valor === '' ? 'string vazia' : `string ${JSON.stringify(valor.slice(0, 60))}`;
  return `${typeof valor} ${String(valor)}`;
}

/** @param {string} rotulo @param {unknown} valor @param {string} esperado @returns {string} */
export function valorInvalido(rotulo, valor, esperado) {
  return `${rotulo} inválido: recebido ${describeReceived(valor)}; esperado ${esperado}.`;
}

/** @param {unknown} erro @returns {string} */
export function textoDaCausa(erro) {
  if (typeof erro === 'string') return erro;
  if (erro instanceof Error) return erro.message;
  if (ehObjetoSimples(erro) && typeof erro.message === 'string') return erro.message;
  return describeReceived(erro);
}

/** @param {unknown} erro @returns {string} */
export function argumentoDaCausa(erro) {
  return textoDaCausa(erro);
}

// --- constantes e config do destino (backup-files/config fiéis) ---

export const MANIFEST_NAME = 'manifest.json';
export const EXCLUDED_NAME = 'excluded.json';
export const SNAPSHOTS_DIR = 'snapshots';
export const SNAPSHOT_FORMAT = 1;
export const SNAPSHOT_ID_RE = /^snap-[0-9]{8}T[0-9]{6}[0-9]{3}Z-[0-9a-f]{6}$/;
export const PLAN_ID_RE = /^plan-[0-9]+-[0-9a-f]{6}$/;
export const DEFAULT_KEEP = 10;
export const DEFAULT_IDLE_MINUTES = 30;
export const DEFAULT_INTERVAL_HOURS = 24;
export const AUTO_RETRY_MS = 15 * 60 * 1000;
export const MANUAL_REASON = 'manual';
export const PRE_RESTORE_REASON = 'pre-restore';

/** @param {unknown} valor @returns {'include' | 'exclude'} */
export function normalizarPoliticaBinarios(valor) {
  return valor === 'exclude' ? 'exclude' : 'include';
}

/**
 * Espelho puro de `resolveSettings` fiel: destino = forçado || arquivo ||
 * env; números com default; binários include/exclude.
 * @param {unknown} bruto
 * @param {{destinoForcado?: string, env?: Record<string, string | undefined>}} opcoes
 * @returns {{destination: string, auto: boolean, idleMinutes: number, intervalHours: number, keep: number, binaries: string, external: unknown[]}}
 */
export function resolverConfigBackup(bruto, opcoes = {}) {
  const env = opcoes.env || {};
  const arquivo = ehObjetoSimples(bruto) ? bruto : {};
  const dest = opcoes.destinoForcado || arquivo.destination || env.MESA_BACKUP_DIR || '';
  const minutos = Number(env.MESA_BACKUP_IDLE_MINUTES ?? arquivo.idleMinutes);
  const horas = Number(env.MESA_BACKUP_INTERVAL_HOURS ?? arquivo.intervalHours);
  const manter = Number(env.MESA_BACKUP_KEEP ?? arquivo.keep);
  return {
    destination: typeof dest === 'string' ? dest : '',
    auto: arquivo.auto === true,
    idleMinutes: Number.isFinite(minutos) && minutos > 0 ? Math.trunc(minutos) : DEFAULT_IDLE_MINUTES,
    intervalHours: Number.isFinite(horas) && horas > 0 ? horas : DEFAULT_INTERVAL_HOURS,
    keep: Number.isFinite(manter) && manter > 0 ? Math.trunc(manter) : DEFAULT_KEEP,
    binaries: normalizarPoliticaBinarios(arquivo.binaries),
    external: Array.isArray(arquivo.external) ? arquivo.external : [],
  };
}

// --- negativa dura de captura (backup-files.cjs fiel; Rust repete a regra) ---

export const DENY_NAMES = new Set([
  'auth.json', 'auth.json.bak', 'opencode-key.bin', 'ggb-bridge.json', 'credentials', 'credentials.json', 'credential.json',
  'token', 'token.json', 'tokens.json', 'secret', 'secrets.json', 'keychain',
  'session-env', 'shell-snapshots', 'file-history', 'mcp-cache.json',
  'mcp-npx-cache.json', 'models-store.json', 'search-keys.json', 'update.json',
  'update.lock', 'settings.local.json', 'cache',
  'installed-app.json',
  '.ds_store', 'thumbs.db', 'desktop.ini', 'node_modules', '.git', '.cache',
]);
export const DENY_SUFFIX = ['.log', '.pem', '.key', '.crt', '.p12', '.pfx', '.tmp', '.part', '.swp', '.lock'];
export const ROTATED_LOG = /\.log\.\d+$/;
export const DENY_PREFIX = ['.review-draft-', '.mesa-free-staging-', '.tmp-'];
export const DENY_DIRS_TOP = new Set(['electron', 'claude-workspaces', 'opencode']);
export const DENY_STATE_DIR = '.backup';
export const BINARY_EXT_RE = /\.(pdf|png|jpe?g|gif|webp|bmp|tiff?|svgz?|zip|xopp|mp3|mp4|wav|m4a|ogg|epub|docx?|pptx?|xlsx?)$/i;

/** @param {string} lower @returns {boolean} */
export function denyIsDirName(lower) {
  return lower === 'node_modules' || lower === '.git' || lower === 'cache' || lower === 'caches' ||
    lower === 'session-env' || lower === 'shell-snapshots' || lower === 'file-history' || lower === '.cache' ||
    lower === 'tmp' || lower === 'temp' || lower === '.trash' || lower === 'crashpad' || lower === 'logs';
}

/** @param {string} rel @returns {boolean} */
export function ehBinarioRel(rel) {
  return BINARY_EXT_RE.test(rel);
}

/** @param {string} rel @returns {string} */
export function caminhoRelSeguro(nome) {
  if (typeof nome !== 'string' || !nome || nome.includes('\0')) return '';
  const deslizado = nome.replace(/\\/g, '/');
  if (deslizado.startsWith('/') || /^[A-Za-z]:/.test(deslizado)) return '';
  /** @type {string[]} */
  const partes = [];
  for (const parte of deslizado.split('/')) {
    if (parte === '' || parte === '.') continue;
    if (parte === '..') return '';
    partes.push(parte);
  }
  return partes.join('/');
}

/** @param {string} name @param {string} rel @param {string} kind @returns {string | null} */
export function denyReason(name, rel, kind) {
  const lower = String(name).toLowerCase();
  if (denyIsDirName(lower)) return 'caminho de trabalho/cache';
  if (DENY_NAMES.has(lower)) return 'nome de credencial/cache';
  for (const suffix of DENY_SUFFIX) if (lower.endsWith(suffix)) return `extensão proibida (${suffix})`;
  if (ROTATED_LOG.test(lower)) return 'log rotacionado';
  for (const prefix of DENY_PREFIX) if (lower.startsWith(prefix)) return 'arquivo temporário';
  if (kind === 'live' && rel.split('/')[0] === 'electron') return 'cache do Electron';
  if (kind === 'live' && rel.split('/')[0] === 'claude-workspaces') return 'workspace efêmero do Claude (recriado a cada conversa)';
  if (kind === 'live' && rel.split('/')[0] === 'opencode') return 'cópia do OpenCode da Mesa (o instalador refaz)';
  return null;
}

/** @param {string} rel @param {string} kind @returns {string | null} */
export function runtimeExclusion(rel, kind = 'live') {
  const norm = caminhoRelSeguro(String(rel).replace(/\\/g, '/'));
  if (!norm) return 'caminho inválido';
  const parts = norm.split('/');
  if (kind === 'live' && parts.length > 1 && DENY_DIRS_TOP.has(parts[0])) {
    return parts[0] === 'electron' ? 'cache do Electron' : parts[0] === 'opencode' ? 'cópia do OpenCode da Mesa' : 'workspace efêmero do Claude';
  }
  for (const part of parts) {
    if (kind === 'live' && part === DENY_STATE_DIR) return 'estado interno do backup (staging/diário)';
    if (denyIsDirName(part.toLowerCase())) return `diretório excluído (${part})`;
  }
  for (let index = 0; index < parts.length; index++) {
    const reason = denyReason(parts[index], parts.join('/'), kind);
    if (reason) return reason;
  }
  return null;
}

/** @param {unknown} now @param {string} saltHex @returns {string} */
export function stampId(now, saltHex) {
  const iso = new Date(/** @type {any} */ (now)).toISOString();
  const base = iso.slice(0, 19).replace(/[-:]/g, '');
  const millis = iso.slice(20, 23);
  return `snap-${base}${millis}Z-${saltHex}`;
}

/** @param {unknown} name @returns {string} */
export function safeCourseDir(name) {
  return String(name || 'materia').replace(/[\\/:*?"<>|]/g, '-').replace(/\.+$/, '').trim() || 'materia';
}

// --- decisão do automático (backup-schedule.cjs fiel, parte pura) ---

/**
 * @param {{settings: any, root: string, status: any, autoState: any, failedAt: number, now: number, activityAt: number}} entrada
 * @returns {{due: boolean, why: string, nextAt?: string, activityAt?: string}}
 */
export function decidirAutoBackup({settings, root, status, autoState, failedAt, now, activityAt}) {
  if (!settings || settings.auto !== true) return {due: false, why: 'automático desligado'};
  if (!root) return {due: false, why: 'sem destino de backup'};
  const idleMs = settings.idleMinutes * 60 * 1000;
  const intervalMs = settings.intervalHours * 60 * 60 * 1000;
  if (activityAt >= now - idleMs) {
    return {due: false, why: 'mesa em uso', activityAt: new Date(activityAt).toISOString()};
  }
  const lastBackup = status && status.lastBackupAt ? Date.parse(status.lastBackupAt) : 0;
  if (lastBackup && now - lastBackup < intervalMs) {
    return {due: false, why: 'dentro do período', nextAt: new Date(lastBackup + intervalMs).toISOString()};
  }
  const lastAuto = autoState && autoState.lastAutoAt ? Date.parse(autoState.lastAutoAt) : 0;
  if (lastAuto && lastAuto >= lastBackup && lastAuto >= (activityAt || 0)) {
    return {due: false, why: 'já rodou depois da última atividade'};
  }
  const failed = Math.max(status && status.auto && status.auto.error ? Date.parse(status.auto.attemptedAt) || 0 : 0, failedAt || 0);
  if (failed && now - failed < AUTO_RETRY_MS) {
    return {due: false, why: 'falhou há pouco', nextAt: new Date(failed + AUTO_RETRY_MS).toISOString()};
  }
  return {
    due: true,
    why: lastBackup ? 'passou o período e a mesa está parada' : 'primeiro backup automático',
    activityAt: activityAt ? new Date(activityAt).toISOString() : '',
  };
}

// --- remapeamento de caminhos (source-path.mts fiel) ---

/** @param {unknown} value @returns {'win32' | 'posix' | null} */
export function saborCaminho(value) {
  if (typeof value !== 'string') return null;
  if (/^(?:[a-z]:[\\/]|(?:\\\\|\/\/)[^\\/]+[\\/][^\\/]+)/i.test(value)) return 'win32';
  return value.startsWith('/') ? 'posix' : null;
}

/** @param {string} value @param {string} from @param {string} to @returns {string | null} */
export function remarpearCaminhoFonte(value, from, to) {
  const sabor = saborCaminho(from);
  if (!sabor || saborCaminho(value) !== sabor || !to) return null;
  const sep = sabor === 'win32' ? '\\' : '/';
  const normalizar = (/** @type {string} */ p) => (sep === '\\' ? p.replace(/\//g, '\\') : p);
  const origem = normalizar(from);
  const alvo = normalizar(value);
  const destino = to.replace(/\\/g, sep);
  if (alvo === origem) return destino;
  if (!alvo.startsWith(origem.endsWith(sep) ? origem : origem + sep)) return null;
  const resto = alvo.slice(origem.endsWith(sep) ? origem.length : origem.length + 1);
  const partes = resto.split(sep).filter((p) => p && p !== '.');
  if (partes.some((p) => p === '..' || p.includes('/'))) return null;
  return [destino.replace(/[\\/]+$/, ''), ...partes].join(sep);
}

/** @param {unknown} valor @param {string} de @param {string} para @returns {unknown} */
export function remarpearCaminhosRuntime(valor, de, para) {
  if (typeof valor === 'string') return remarpearCaminhoFonte(valor, de, para) ?? valor;
  if (Array.isArray(valor)) return valor.map((item) => remarpearCaminhosRuntime(item, de, para));
  if (ehObjetoSimples(valor)) {
    return Object.fromEntries(Object.entries(valor).map(([chave, item]) => [
      remarpearCaminhoFonte(chave, de, para) ?? chave,
      remarpearCaminhosRuntime(item, de, para),
    ]));
  }
  return valor;
}

/** @param {unknown} valor @param {string} de @param {string} para @returns {boolean} */
export function caminhoTemPrefixo(valor, de, para) {
  if (typeof valor === 'string') {
    const next = remarpearCaminhoFonte(valor, de, para);
    return next !== null && next !== valor;
  }
  if (Array.isArray(valor)) return valor.some((item) => caminhoTemPrefixo(item, de, para));
  if (ehObjetoSimples(valor)) return Object.entries(valor).some(([chave, item]) => caminhoTemPrefixo(chave, de, para) || caminhoTemPrefixo(item, de, para));
  return false;
}

// --- transcrições da prévia (package-transcript + conversation-transcript) ---

export const MAX_IMPORTED_TRANSCRIPT = 50000;
export const TRANSCRIPT_PREVIEW_CHARS = 280;
const PAPEIS_CONVERSA = {user: 'user', assistant: 'assistant'};

/** @param {unknown} raw @returns {unknown[]} */
export function entradasConversa(raw) {
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return [];
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : (ehObjetoSimples(parsed) ? entradasConversa(parsed) : []);
    } catch {}
    const out = [];
    for (const line of text.split('\n')) {
      const item = line.trim();
      if (!item) continue;
      try { out.push(JSON.parse(item)); } catch { /* linha não entra */ }
    }
    return out;
  }
  if (Array.isArray(raw)) return raw;
  if (ehObjetoSimples(raw) && Array.isArray(raw.messages)) return raw.messages;
  return raw ? [raw] : [];
}

/** Texto visível (user/assistant) de mensagens normalizadas de forma simplificada fiel ao texto. @param {unknown} raw @returns {Array<{role: string, text: string}>} */
export function falasConversa(raw) {
  const lines = [];
  for (const entry of entradasConversa(raw)) {
    if (!ehObjetoSimples(entry)) continue;
    const source = ehObjetoSimples(entry.message) ? entry.message : entry;
    const role = PAPEIS_CONVERSA[/** @type {any} */ (source).role] || PAPEIS_CONVERSA[/** @type {any} */ (entry).role];
    if (!role) continue;
    const content = /** @type {any} */ (source).content;
    const textos = [];
    if (typeof content === 'string') textos.push(content);
    else if (Array.isArray(content)) {
      for (const block of content) {
        if (typeof block === 'string') textos.push(block);
        else if (ehObjetoSimples(block) && block.type === 'text' && typeof block.text === 'string') textos.push(block.text);
      }
    }
    lines.push({role, text: textos.join('\n')});
  }
  return lines;
}

/** @param {Array<{role: string, text: string}>} falas @returns {{messages: number, characters: number, preview: string, text: string, truncated: boolean}} */
export function resumoTranscricao(falas) {
  const full = falas.map((f) => `${f.role}: ${f.text}`).join('\n\n');
  const text = full.slice(-MAX_IMPORTED_TRANSCRIPT);
  return {messages: falas.length, characters: full.length, preview: text.slice(0, TRANSCRIPT_PREVIEW_CHARS), text, truncated: full.length > text.length};
}

/** @param {{engine?: string, texto?: string}} entrada @returns {{messages: number, characters: number, preview: string, text: string, truncated: boolean}} */
export function transcricaoDeConversaPacote({engine, texto}) {
  const text = String(texto ?? '');
  let record;
  try { record = JSON.parse(text); } catch { return resumoTranscricao([]); }
  if (!ehObjetoSimples(record)) return resumoTranscricao([]);
  if (typeof record.importedTranscript === 'string' && record.importedTranscript) {
    const falas = falasConversa(record.messages || record);
    const cortado = record.importedTranscript.slice(-MAX_IMPORTED_TRANSCRIPT);
    return {
      messages: falas.length,
      characters: record.importedTranscript.length,
      preview: cortado.slice(0, TRANSCRIPT_PREVIEW_CHARS),
      text: cortado,
      truncated: record.importedTranscript.length > cortado.length,
    };
  }
  return resumoTranscricao(falasConversa(record.messages || record));
}

/** @param {unknown} messages @returns {string} */
export function transcricaoImportada(messages) {
  return falasConversa(messages).map((f) => `${f.role}: ${f.text}`).join('\n\n').slice(-MAX_IMPORTED_TRANSCRIPT);
}



