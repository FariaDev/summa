// @ts-check
/* Loja do chat lateral em disco como a fiel 1.5.3 (`sidechat-store.cjs`):
   um descritor por arquivo em `sidechats/sc-<uuid>.json` e o índice
   `sidechats/index.json` = `{version:1, mapping}`. A validação e a conversão
   `claude` ↔ `nativePath` vêm do espelho fiel `analisarDescritorLateral`;
   aqui ficam só a listagem/leitura/escrita atômicas via Rust
   (`casca_lateral_*`) e a leitura/remoção da loja antiga do porte
   (`estudo/sidechats.json`) para a migração única. */

import {analisarDescritorLateral} from './leitor-legado.mjs';
import {lateralParaDisco} from './conversa-lateral.mjs';
import {caminhoDoDescritorConversa, nomeDoCaminhoConversa, uuidDoCaminhoConversa} from './loja-sessoes.mjs';

const LOJA_LATERAL_ID_RE = /^sc-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LOJA_LATERAL_NOME_INDICE = 'index.json';
const LOJA_LATERAL_NOME_DESCRITOR_RE = /^sc-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/;
const LOJA_LATERAL_MAX_BYTES = 20 * 1024 * 1024;

/** @param {unknown} valor @returns {boolean} */
export function ehIdLateral(valor) {
  return typeof valor === 'string' && LOJA_LATERAL_ID_RE.test(valor);
}

/** @param {string} id @returns {string} */
export function nomeDescritorLateral(id) {
  if (!ehIdLateral(id)) {
    throw Error(`lateral: recebido id ${JSON.stringify(id)}; esperado sc-<uuid em minúsculas>.`);
  }
  return `${id}.json`;
}

/** @param {unknown} valor @returns {boolean} caminho absoluto da 1.5.3 (não é sessão viva do porte) */
function caminhoAbsolutoLegado(valor) {
  return typeof valor === 'string' && /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(valor);
}

/**
 * `readIndex` fiel (`sidechat-store.cjs:104-111`): índice ausente/ilegível
 * vira `{}`; só entradas com id `sc-<uuid>` ficam.
 * @param {unknown} texto @returns {Record<string, string>}
 */
export function validarIndiceLateral(texto) {
  if (typeof texto !== 'string' || !texto) return {};
  /** @type {any} */
  let bruto;
  try { bruto = JSON.parse(texto); } catch { return {}; }
  const mapping = bruto && typeof bruto === 'object' && !Array.isArray(bruto)
    && bruto.mapping && typeof bruto.mapping === 'object' && !Array.isArray(bruto.mapping) ? bruto.mapping : {};
  /** @type {Record<string, string>} */
  const limpo = {};
  for (const [sessao, id] of Object.entries(mapping)) {
    if (typeof sessao === 'string' && ehIdLateral(id)) limpo[sessao] = /** @type {string} */ (id);
  }
  return limpo;
}

/**
 * O caminho, na pasta deste app, da conversa que a 1.5.3 guardava em outra
 * pasta; '' quando ela não veio junto.
 * @param {string} antigo @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {string} dirCasca @returns {Promise<string>}
 */
async function conversaTrazidaDaPastaAntiga(antigo, invoke, dirCasca) {
  const uuid = uuidDoCaminhoConversa(antigo);
  if (!uuid) return '';
  const nome = nomeDoCaminhoConversa(antigo);
  try {
    if (typeof await invoke('casca_conversa_ler', {nome}) !== 'string') return '';
  } catch { return ''; }
  return caminhoDoDescritorConversa(dirCasca, uuid, nome.split('-')[0]);
}

/**
 * Lateral da 1.5.3 cuja conversa principal veio na migração: a principal já
 * abre pelo caminho novo, então a lateral passa a apontar para ele. Sem isso
 * o painel não a achava e abria uma vazia. Só em memória, como a adoção: o
 * arquivo muda na primeira mudança de verdade.
 * @param {Record<string, any>} descritor @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {string} dirCasca @returns {Promise<Record<string, any> | null>} `null` fica para o leitor legado
 */
async function lateralNaPastaNova(descritor, invoke, dirCasca) {
  if (!dirCasca || descritor.engine !== 'opencode') return null;
  const mainSession = await conversaTrazidaDaPastaAntiga(descritor.mainSession, invoke, dirCasca);
  const nativePath = mainSession ? await conversaTrazidaDaPastaAntiga(descritor.nativePath, invoke, dirCasca) : '';
  if (!nativePath) return null;
  return {...descritor, mainSession, nativePath, context: {...descritor.context, mainSession}};
}

/**
 * Lê a loja fiel em `sidechats/`: índice + todos os `sc-<uuid>.json` válidos.
 * Descritor corrompido é pulado como o `readDescriptorRaw` fiel; descritor
 * legado da 1.5.3 (caminho absoluto antigo em `mainSession`) entra pelo
 * caminho novo quando as conversas dele vieram na migração; senão fica para o
 * leitor legado somente-leitura.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @returns {Promise<{mapping: Record<string, string>, descriptors: Record<string, any>, temIndice: boolean}>}
 */
async function mainSessionLegadoAbsoluto(mainSession, invoke, dirCasca) {
  if (!caminhoAbsolutoLegado(mainSession)) return false;
  if (dirCasca) {
    const raiz = String(dirCasca).replace(/\\/g, '/').replace(/\/+$/, '');
    const alvo = String(mainSession).replace(/\\/g, '/');
    return !alvo.startsWith(`${raiz}/conversations/`);
  }
  const nome = String(mainSession).replace(/\\/g, '/').split('/').pop() || '';
  if (!nome) return true;
  try {
    const texto = await invoke('casca_conversa_ler', {nome});
    return texto === null;
  } catch { return true; }
}

export async function lerLojaLateral(invoke, {dirCasca = ''} = {}) {
  /** @type {string[]} */
  let nomes = [];
  try {
    const lista = await invoke('casca_lateral_listar');
    if (Array.isArray(lista)) nomes = lista.filter((nome) => typeof nome === 'string');
  } catch { nomes = []; }
  const temIndice = nomes.includes(LOJA_LATERAL_NOME_INDICE);
  /** @type {Record<string, string>} */
  let mapping = {};
  if (temIndice) {
    try { mapping = validarIndiceLateral(await invoke('casca_lateral_ler', {nome: LOJA_LATERAL_NOME_INDICE})); }
    catch { mapping = {}; }
  }
  /** @type {Record<string, any>} */
  const descriptors = {};
  for (const nome of nomes) {
    if (!LOJA_LATERAL_NOME_DESCRITOR_RE.test(nome)) continue;
    const id = nome.slice(0, -'.json'.length);
    /** @type {string | null} */
    let texto = null;
    try { texto = await invoke('casca_lateral_ler', {nome}); } catch { texto = null; }
    if (typeof texto !== 'string' || new TextEncoder().encode(texto).length > LOJA_LATERAL_MAX_BYTES) continue;
    const descritor = analisarDescritorLateral(texto, id);
    if (!descritor) continue;
    if (await mainSessionLegadoAbsoluto(descritor.mainSession, invoke, dirCasca)) {
      const trazido = await lateralNaPastaNova(descritor, invoke, dirCasca);
      if (!trazido) continue;
      descriptors[id] = trazido;
      if (mapping[descritor.mainSession] === id) {
        delete mapping[descritor.mainSession];
        mapping[trazido.mainSession] ??= id;
      }
      continue;
    }
    descriptors[id] = descritor;
  }
  return {mapping, descriptors, temIndice};
}

/**
 * Descritores laterais da busca como `sidechatRecords` fiel
 * (`search-sources.cjs:176-192`): lê `sidechats/sc-*.json` e aceita o registro
 * só por `schemaVersion: 1` e `engine` conhecido. Não exige `mainSession` nem
 * o restante do descritor; quem valida o alvo ao abrir é o `readSidechatTarget`
 * (`study-host.cjs:8-18`).
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function lerDescritoresLateraisBusca(invoke) {
  /** @type {string[]} */
  let nomes = [];
  try {
    const lista = await invoke('casca_lateral_listar');
    if (Array.isArray(lista)) nomes = lista.filter((nome) => typeof nome === 'string');
  } catch { nomes = []; }
  /** @type {Array<Record<string, any>>} */
  const out = [];
  for (const nome of nomes) {
    if (!LOJA_LATERAL_NOME_DESCRITOR_RE.test(nome)) continue;
    let texto = null;
    try { texto = await invoke('casca_lateral_ler', {nome}); } catch { texto = null; }
    if (typeof texto !== 'string' || new TextEncoder().encode(texto).length > LOJA_LATERAL_MAX_BYTES) continue;
    let record;
    try { record = JSON.parse(texto); } catch { continue; }
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    if (record.schemaVersion !== 1 || !['claude', 'opencode'].includes(record.engine)) continue;
    const id = typeof record.id === 'string' && record.id ? record.id : nome.slice(0, -'.json'.length);
    out.push({...record, id, fileName: nome});
  }
  return out;
}

/**
 * Existe `sidechats/sc-<uuid>.json` na loja viva? No disco real migrado o
 * lateral legado da 1.5.3 mora nesse mesmo caminho: a adoção lê sem regravar
 * (como a fiel, que não reescreve ao abrir) até haver mudança real.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {unknown} id
 * @returns {Promise<boolean>}
 */
export async function existeDescritorLateral(invoke, id) {
  let nome;
  try { nome = nomeDescritorLateral(id); } catch { return false; }
  try {
    const texto = await invoke('casca_lateral_ler', {nome});
    return typeof texto === 'string';
  } catch { return false; }
}

/**
 * `saveDescriptor` fiel: um arquivo `sidechats/sc-<uuid>.json` com
 * `JSON.stringify` sem newline (`claude` no disco).
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {Record<string, any>} descritor
 * @returns {Promise<string>} o nome gravado
 */
export async function gravarDescritorLateral(invoke, descritor) {
  const nome = nomeDescritorLateral(String(descritor?.id || ''));
  await invoke('casca_lateral_gravar', {nome, texto: JSON.stringify(lateralParaDisco(descritor))});
  return nome;
}

/**
 * `writeIndex` fiel: `sidechats/index.json` = `{version:1, mapping}`.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {Record<string, string>} mapping
 * @returns {Promise<void>}
 */
export async function gravarIndiceLateral(invoke, mapping) {
  /** @type {Record<string, string>} */
  const limpo = {};
  for (const [sessao, id] of Object.entries(mapping && typeof mapping === 'object' ? mapping : {})) {
    if (typeof sessao === 'string' && ehIdLateral(id)) limpo[sessao] = id;
  }
  await invoke('casca_lateral_gravar', {nome: LOJA_LATERAL_NOME_INDICE, texto: JSON.stringify({version: 1, mapping: limpo})});
}

/** @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke @returns {Promise<string | null>} */
export async function lerLojaAntiga(invoke) {
  try {
    const texto = await invoke('casca_lateral_antiga_ler');
    return typeof texto === 'string' && texto ? texto : null;
  } catch { return null; }
}

/** @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke @returns {Promise<boolean>} */
export async function removerLojaAntiga(invoke) {
  try { return (await invoke('casca_lateral_antiga_remover')) === true; }
  catch { return false; }
}

/**
 * Próximo `ses_side_N` livre a partir dos descritores nativos carregados
 * (o contador do porte antigo não é mais persistido; a numeração sai dos
 * `nativeSessionId` que já existem no disco).
 * @param {Map<string, Record<string, any>>} nativos
 * @returns {number}
 */
export function maiorNumeroSessaoLateral(nativos) {
  let maior = 0;
  for (const nativo of nativos.values()) {
    const casa = /^ses_side_(\d+)$/.exec(String(nativo?.nativeSessionId || ''));
    if (casa) maior = Math.max(maior, Number(casa[1]) || 0);
  }
  return maior;
}
