// @ts-check
/* Fake em memória dos comandos Rust da loja de atividades da 1.5.3
   (`activities/<hash>/{index.json,state.json,docs/<id>-v<versao>.json}`),
   usado pelos testes comportamentais do porte. Também ajuda a semear a loja
   a partir de fixtures antigas no formato plano (`items`/`states`). */
import path from 'node:path';
import {sha256HexTexto} from '../casca-real/cartao-atividades-shim.mjs';

const PREFIXO = 'activities/';

/** Identidade portátil (`activity-store.cjs:169-184`): absoluto dentro do runtime vira `rel:…`. */
function chavePortatil(conversationId, runtime = '') {
  const texto = String(conversationId);
  if (!runtime || !(texto.startsWith('/') || /^[A-Za-z]:[\\/]/.test(texto))) return `id:${texto}`;
  const raiz = path.resolve(runtime);
  const resolvido = path.resolve(texto);
  if (resolvido === raiz || resolvido.startsWith(raiz + path.sep)) {
    return `rel:${path.relative(raiz, resolvido).split(path.sep).join('/')}`;
  }
  return `abs:${resolvido}`;
}

/** @param {string} conversationId @param {string} [runtime] @returns {string} a pasta 24-hex da identidade portátil */
export function pastaDaConversa(conversationId, runtime = '') {
  return sha256HexTexto(chavePortatil(conversationId, runtime)).slice(0, 24);
}

/** @param {string} conversationId @param {string} [runtime] @returns {string} */
export function caminhoIndice(conversationId, runtime = '') {
  return `${PREFIXO}${pastaDaConversa(conversationId, runtime)}/index.json`;
}

/** @param {string} conversationId @param {string} [runtime] @returns {string} */
export function caminhoEstado(conversationId, runtime = '') {
  return `${PREFIXO}${pastaDaConversa(conversationId, runtime)}/state.json`;
}

/** @param {string} conversationId @param {string} id @param {number} versao @param {string} [runtime] @returns {string} */
export function caminhoDoc(conversationId, id, versao, runtime = '') {
  return `${PREFIXO}${pastaDaConversa(conversationId, runtime)}/docs/${id}-v${versao}.json`;
}

/** @param {any} item @returns {boolean} */
function ehObjeto(item) {
  return !!item && typeof item === 'object' && !Array.isArray(item);
}

export function criarLojaAtividadesFake({runtime = ''} = {}) {
  /** @type {Map<string, string>} */
  const arquivos = new Map();

  /** @param {any} item @param {string} conversationId @returns {any} */
  function itemDeIndice(item, conversationId) {
    const {spec, scopeRef, courseId, previews, generations, ...resto} = ehObjeto(item) ? item : {};
    void scopeRef; void courseId; void previews; void generations;
    const specNormalizada = ehObjeto(spec) ? spec : null;
    return {
      ...resto,
      conversationId: typeof resto.conversationId === 'string' && resto.conversationId ? resto.conversationId : conversationId,
      ...(specNormalizada ? {
        title: resto.title || specNormalizada.title || '',
        objective: resto.objective || specNormalizada.objective || '',
        kind: resto.kind || 'activity',
        bytes: typeof resto.bytes === 'number' ? resto.bytes : Buffer.byteLength(JSON.stringify(specNormalizada), 'utf8'),
        katex: specNormalizada.katex === true,
        ...(specNormalizada.kind === 'visualizacao' ? {view: 'visualizacao'} : {}),
      } : {}),
    };
  }

  /**
   * Semeia a loja de uma conversa no formato fiel (index + docs + state).
   * @param {string} conversationId
   * @param {{items?: any[], states?: Record<string, any>, docs?: boolean}} [dados]
   */
  function semear(conversationId, {items = [], states = {}, docs = true} = {}) {
    const pasta = pastaDaConversa(conversationId, runtime);
    const itensIndice = [];
    for (const bruto of items) {
      if (!ehObjeto(bruto)) continue;
      const item = itemDeIndice(bruto, conversationId);
      itensIndice.push(item);
      if (docs && ehObjeto(bruto.spec) && typeof item.id === 'string' && Number.isInteger(item.version)) {
        arquivos.set(
          `${PREFIXO}${pasta}/docs/${item.id}-v${item.version}.json`,
          JSON.stringify({schema: 1, hash: item.hash, spec: bruto.spec}),
        );
      }
    }
    arquivos.set(`${PREFIXO}${pasta}/index.json`, JSON.stringify({
      schema: 1, conversationId, portableId: chavePortatil(conversationId, runtime), items: itensIndice,
    }));
    if (Object.keys(states).length) {
      /** @type {Record<string, any>} */
      const itensEstado = {};
      for (const [chave, entrada] of Object.entries(states)) {
        if (!ehObjeto(entrada)) continue;
        if (ehObjeto(entrada.state)) {
          itensEstado[chave] = {state: entrada.state, updatedAt: Number.isFinite(entrada.updatedAt) ? entrada.updatedAt : 0};
          continue;
        }
        /** @type {Record<string, any>} */
        const estado = {};
        if (entrada.values !== undefined) estado.values = entrada.values;
        if (entrada.attempt !== undefined) estado.attempt = entrada.attempt;
        itensEstado[chave] = {state: estado, updatedAt: Number.isFinite(entrada.updatedAt) ? entrada.updatedAt : 0};
      }
      arquivos.set(`${PREFIXO}${pasta}/state.json`, JSON.stringify({schema: 1, items: itensEstado}));
    }
  }

  /** Semeia um plano antigo (`{items, states}`) agrupando por conversationId. @param {{items?: any[], states?: Record<string, any>}} plano */
  function semearPlano({items = [], states = {}} = {}) {
    /** @type {Map<string, any[]>} */
    const porConversa = new Map();
    for (const item of items) {
      if (!ehObjeto(item)) continue;
      const convenio = typeof item.conversationId === 'string' && item.conversationId ? item.conversationId : '';
      const lista = porConversa.get(convenio) || [];
      lista.push(item);
      porConversa.set(convenio, lista);
    }
    for (const [conversationId, lista] of porConversa) {
      /** @type {Record<string, any>} */
      const estadosDaConversa = {};
      for (const [chave, entrada] of Object.entries(states)) {
        if (lista.some((item) => typeof item.id === 'string' && chave.startsWith(`${item.id}@`))) {
          estadosDaConversa[chave] = entrada;
        }
      }
      semear(conversationId, {items: lista, states: estadosDaConversa});
    }
  }

  /** Semeia só o índice (para conversas sem peça/doc). @param {string} conversationId @param {any[]} items */
  function semearIndice(conversationId, items) {
    const pasta = pastaDaConversa(conversationId, runtime);
    arquivos.set(`${PREFIXO}${pasta}/index.json`, JSON.stringify({
      schema: 1, conversationId, portableId: chavePortatil(conversationId, runtime),
      items: items.filter(ehObjeto).map((item) => itemDeIndice(item, conversationId)),
    }));
  }

  /** @param {string} conversationId @param {any} item */
  function adicionarItem(conversationId, item) {
    const atual = indice(conversationId);
    const pasta = pastaDaConversa(conversationId, runtime);
    const items = [...(atual?.items || []), itemDeIndice(item, conversationId)];
    arquivos.set(`${PREFIXO}${pasta}/index.json`, JSON.stringify({
      schema: 1, conversationId, portableId: chavePortatil(conversationId, runtime), items,
    }));
  }

  /** @param {string} conversationId @returns {any | null} */
  function indice(conversationId) {
    const texto = arquivos.get(caminhoIndice(conversationId, runtime));
    if (texto == null) return null;
    try { return JSON.parse(texto); } catch { return null; }
  }

  /** @param {string} conversationId @returns {any[]} */
  function itens(conversationId) {
    return indice(conversationId)?.items || [];
  }

  /** Todos os itens de todos os índices (busca sem saber a conversa). @returns {any[]} */
  function todosItens() {
    const out = [];
    for (const [chave, texto] of arquivos) {
      if (!chave.endsWith('/index.json')) continue;
      try {
        const data = JSON.parse(texto);
        if (Array.isArray(data?.items)) out.push(...data.items);
      } catch { /* índice corrompido fica fora */ }
    }
    return out;
  }

  /** @param {string} conversationId @returns {Record<string, any>} */
  function estadoItens(conversationId) {
    const texto = arquivos.get(caminhoEstado(conversationId, runtime));
    if (texto == null) return {};
    try { return JSON.parse(texto)?.items || {}; } catch { return {}; }
  }

  /** @param {string} conversationId @param {string} id @param {number} versao @returns {any | null} */
  function doc(conversationId, id, versao) {
    const texto = arquivos.get(caminhoDoc(conversationId, id, versao, runtime));
    if (texto == null) return null;
    try { return JSON.parse(texto); } catch { return null; }
  }

  /** @param {any} item @returns {any | null} */
  function specDeItem(item) {
    if (!ehObjeto(item)) return null;
    const conversationId = typeof item.conversationId === 'string' ? item.conversationId : '';
    return doc(conversationId, item.id, item.version)?.spec || null;
  }

  /** @param {string} conversationId @param {string} chave @param {any} entrada */
  function definirEstado(conversationId, chave, entrada) {
    const pasta = pastaDaConversa(conversationId, runtime);
    const caminho = `${PREFIXO}${pasta}/state.json`;
    let atual = {schema: 1, items: {}};
    const texto = arquivos.get(caminho);
    if (texto != null) { try { atual = JSON.parse(texto); } catch { /* recomeça */ } }
    atual.items = {...(atual.items || {}), [chave]: entrada};
    arquivos.set(caminho, JSON.stringify(atual));
  }

  /** @param {string} comando @param {Record<string, any>} [args] @returns {any} */
  function invoke(comando, args = {}) {
    switch (comando) {
      case 'casca_atividade_loja_ler_index':
        return arquivos.get(`${PREFIXO}${args.pasta}/index.json`) ?? null;
      case 'casca_atividade_loja_gravar_index':
        arquivos.set(`${PREFIXO}${args.pasta}/index.json`, args.texto);
        return null;
      case 'casca_atividade_loja_ler_state':
        return arquivos.get(`${PREFIXO}${args.pasta}/state.json`) ?? null;
      case 'casca_atividade_loja_gravar_state':
        arquivos.set(`${PREFIXO}${args.pasta}/state.json`, args.texto);
        return null;
      case 'casca_atividade_loja_ler_doc':
        return arquivos.get(`${PREFIXO}${args.pasta}/docs/${args.id}-v${args.versao}.json`) ?? null;
      case 'casca_atividade_loja_gravar_doc':
        arquivos.set(`${PREFIXO}${args.pasta}/docs/${args.id}-v${args.versao}.json`, args.texto);
        return null;
      case 'casca_atividade_loja_listar_pastas': {
        const pastas = new Set();
        for (const chave of arquivos.keys()) {
          if (!chave.startsWith(PREFIXO)) continue;
          const pasta = chave.slice(PREFIXO.length).split('/')[0];
          if (pasta) pastas.add(pasta);
        }
        return [...pastas].sort();
      }
      default:
        return undefined;
    }
  }

  return {
    arquivos, invoke, semear, semearPlano, semearIndice, adicionarItem, indice, itens, todosItens,
    estadoItens, doc, specDeItem, definirEstado,
  };
}
