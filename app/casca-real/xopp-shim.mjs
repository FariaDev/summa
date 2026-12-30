// @ts-check
/* Conjunto de cadernos autorizados do porte (B.11 fatia 13): espelho em JS
   puro do `authorizeXopp` de `desk/xopp-authorization.cjs` e do
   `cleanStudy`/`authorizeRestoredStudy` de `desk/study.cjs` sobre o núcleo
   `core/study.bend` (título aparado e cortado em 240; caminho aparado,
   arquivo `.xopp` existente). A única dependência de I/O é `canonico` — o
   `fs.realpathSync.native` fiel; aqui, o comando Rust
   `casca_xopp_canonico`, que só canonicaliza. A admissão é ansiosa nos
   pontos de entrada (restore, diálogo, bandeja, save) e a consulta, síncrona
   no conjunto: a mesma divisão do host fiel, porque os consumidores
   (resumo de contexto, anexo, sonda de mtime) não podem aguardar IPC por
   consulta (plano §B3). O conjunto nasce vazio e cada restore limpa antes
   de autorizar — o invariante do `initialData` fiel.
   Fora de escopo, sem ponte inventada: o registro de encerramento
   (`resume`) e as páginas do Ambitus, que o porte não tem. */

/**
 * @typedef {{
 *   canonico: (caminho: string) => Promise<string | null>,
 *   registrarReal?: (nome: string, detalhe?: unknown) => void,
 * }} DepsConjuntoXopp
 */

/** @typedef {{title: string, xopp: string}} EstudoLimpoXopp */

/**
 * O caminho (aparado) termina em `.xopp`, sem distinguir caixa — a
 * extensão que o `cleanStudy` fiel exige e o diálogo filtra.
 * @param {unknown} caminho
 * @returns {boolean}
 */
export function extensaoXoppOk(caminho) {
  return typeof caminho === 'string' && caminho.trim().toLowerCase().endsWith('.xopp');
}

/**
 * Transcrição pura do ramo de sucesso do `authorizeXopp` fiel: guarda o
 * caminho cru e o canônico (se vier). Quem chama já resolveu o canônico e
 * tratou a falha (nada guardado).
 * @param {Set<string>} conjunto
 * @param {unknown} bruto caminho como ele veio
 * @param {unknown} canonico caminho já canonizado pelo dono do `realpath`
 * @returns {void}
 */
export function adicionarAutorizado(conjunto, bruto, canonico) {
  if (!conjunto || typeof conjunto.add !== 'function') return;
  if (typeof bruto === 'string' && bruto) conjunto.add(bruto);
  if (typeof canonico === 'string' && canonico) conjunto.add(canonico);
}

/**
 * Os caminhos dos cadernos da bandeja/fila (`entry.notebooks` +
 * `items[].notebooks`, como no `authorizePendingNotebooks` fiel; a
 * entrada é o objeto normalizado do Rust, com `caminho`).
 * @param {unknown} pendentes
 * @returns {string[]}
 */
/** @param {unknown} item @returns {string} */
function caminhoDeEntradaPendente(item) {
  if (typeof item === 'string') return item;
  const registro = /** @type {any} */ (item && typeof item === 'object' ? item : {});
  if (typeof registro.caminho === 'string') return registro.caminho;
  return typeof registro.path === 'string' ? registro.path : '';
}

export function caminhosDeCadernosPendentes(pendentes) {
  const entrada = /** @type {any} */ (pendentes && typeof pendentes === 'object' ? pendentes : {});
  const itens = /** @type {any[]} */ (Array.isArray(entrada.items) ? entrada.items : []);
  const deItem = (/** @type {any} */ item) => (Array.isArray(item?.notebooks) ? item.notebooks : []);
  return [
    ...(Array.isArray(entrada.notebooks) ? entrada.notebooks : []),
    ...itens.flatMap(deItem),
  ].map(caminhoDeEntradaPendente).filter((caminho) => caminho.length > 0);
}

/**
 * Cria o conjunto vivo de cadernos autorizados sobre o `canonico`
 * injetado. Nunca lança: caminho que o canônico rejeita simplesmente
 * não entra (o `try/catch` do `authorizeXopp` fiel).
 * @param {DepsConjuntoXopp} deps
 */
export function criarConjuntoXopp(deps) {
  /** @type {Set<string>} */
  const conjunto = new Set();

  /** @param {string} caminho @returns {Promise<string | null>} */
  async function resolverCanonico(caminho) {
    try {
      const canonico = await deps.canonico(caminho);
      return typeof canonico === 'string' && canonico ? canonico : null;
    } catch {
      return null;
    }
  }

  /** @param {string} nome @param {string} detalhe */
  function registrarConjunto(nome, detalhe) {
    if (typeof deps.registrarReal === 'function') deps.registrarReal(nome, detalhe);
  }

  /**
   * Admite um caminho: aparado, extensão `.xopp` e canônico resolvido
   * (existência e arquivo regular moram no canônico). Devolve o
   * canônico admitido ou `null`.
   * @param {unknown} bruto caminho como ele veio
   * @returns {Promise<string | null>}
   */
  async function autorizar(bruto) {
    const caminho = typeof bruto === 'string' ? bruto.trim() : '';
    if (!caminho || !extensaoXoppOk(caminho)) return null;
    const canonico = await resolverCanonico(caminho);
    if (!canonico) return null;
    adicionarAutorizado(conjunto, caminho, canonico);
    registrarConjunto('xoppAutorizar', `${caminho} -> ${canonico}`);
    return canonico;
  }

  /**
   * O `cleanStudy` fiel: título aparado e cortado em 240; `xopp` só com
   * extensão certa e arquivo existente (o canônico respondeu).
   * @param {unknown} estudoBruto
   * @returns {Promise<EstudoLimpoXopp>}
   */
  async function limparEstudo(estudoBruto) {
    const bruto = /** @type {any} */ (estudoBruto && typeof estudoBruto === 'object' ? estudoBruto : {});
    const titulo = typeof bruto.title === 'string' ? bruto.title.trim().slice(0, 240) : '';
    const caminho = typeof bruto.xopp === 'string' ? bruto.xopp.trim() : '';
    let xopp = '';
    if (caminho && extensaoXoppOk(caminho) && (await resolverCanonico(caminho))) xopp = caminho;
    return {title: titulo, xopp};
  }

  /**
   * O `authorizeRestoredStudy` fiel: limpa e, havendo caminho, autoriza.
   * @param {unknown} estudoBruto
   * @returns {Promise<EstudoLimpoXopp>}
   */
  async function autorizarRestaurado(estudoBruto) {
    const limpo = await limparEstudo(estudoBruto);
    if (limpo.xopp) await autorizar(limpo.xopp);
    return limpo;
  }

  /** O nascimento no restore: limpa o conjunto e autoriza o restaurado. */
  async function limparEAutorizarRestaurado(/** @type {unknown} */ estudoBruto) {
    conjunto.clear();
    return autorizarRestaurado(estudoBruto);
  }

  /**
   * Os cadernos da bandeja guardada voltam à lista viva (o
   * `authorizePendingNotebooks` fiel, chamado no `initialData`).
   * @param {unknown} pendentes
   * @returns {Promise<void>}
   */
  async function autorizarPendentes(pendentes) {
    for (const caminho of caminhosDeCadernosPendentes(pendentes)) {
      await autorizar(caminho);
    }
  }

  /**
   * O cerco do save fiel (`desk-state-host.cjs`): limpa o estudo e zera
   * o `xopp` fora do conjunto, para caminho não autorizado não
   * persistir e o restore não o autorizar depois.
   * @param {unknown} estudoBruto
   * @returns {Promise<EstudoLimpoXopp>}
   */
  async function cercearNaoAutorizado(estudoBruto) {
    const limpo = await limparEstudo(estudoBruto);
    if (limpo.xopp && !conjunto.has(limpo.xopp)) limpo.xopp = '';
    return limpo;
  }

  return {
    /** @param {unknown} caminho @returns {boolean} */
    tem: (caminho) => typeof caminho === 'string' && conjunto.has(caminho),
    limpar: () => { conjunto.clear(); },
    autorizar,
    autorizados: () => [...conjunto],
    limparEstudo,
    autorizarRestaurado,
    limparEAutorizarRestaurado,
    autorizarPendentes,
    cercearNaoAutorizado,
  };
}
