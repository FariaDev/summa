// @ts-check
/* Mídia local do histórico/conversa (R8 da revisão geral B.11): os métodos
   reais do preload fiel sobre os comandos `casca_midia_*` —
   `readImage` (asset sob a raiz isolada → `{name, dataUrl}` ou `null`,
   nunca lança, como o canal `read-image` de `desk/pdf-host.cjs`),
   `historyMediaRead` (id opaco `hm-<32 hex>` → entrada do registro,
   recusando malformado antes do invoke, como o preload fiel faz em
   `desk/preload.cjs`) e `openImage` (o canal `open-image` fiel abre o
   caminho real no SO e devolve nada; sem hit ou SVG, os códigos do Rust
   viram os textos localizados `err.pdf.imageGone`/`err.pdf.svgOnly` que
   o chamador mostra no toast). A validação de disco mora no Rust
   (`midia.rs`); aqui ficam só a forma do id, a localização da abertura e
   o log REAL, no padrão dos irmãos. */

const HISTORY_MEDIA_ID = /^hm-[0-9a-f]{32}$/;
const MAX_ID_CHARS = 80;

/**
 * Valida o id opaco do marcador; lança com o recebido e o esperado.
 * @param {unknown} id
 * @returns {string}
 * @example validarIdMidiaHistorico('hm-0123456789abcdef0123456789abcdef')
 */
export function validarIdMidiaHistorico(id) {
  if (typeof id !== 'string' || id.length > MAX_ID_CHARS || !HISTORY_MEDIA_ID.test(id)) {
    throw new Error(`mídia do histórico inválida: recebido ${JSON.stringify(id)}; esperado "hm-<32 hex>".`);
  }
  return id;
}

/* Os textos localizados do canal `open-image` fiel (`err.pdf.imageGone`/
   `err.pdf.svgOnly` das locales copiadas, pt-BR e en verbatim — o de SVG
   nomeia o Preview como o host fiel). A chave é o código que o Rust
   devolve; a falha do SO não tem código e volta com o texto do Rust,
   como o `throw Error(error)` fiel sobre o `shell.openPath`. */
const TEXTOS_ABERTURA_IMAGEM = {
  IMAGEM_NAO_ENCONTRADA: {
    'pt-BR': 'Imagem não encontrada na área da mesa.',
    en: 'Image not found in the desk area.',
  },
  IMAGEM_SVG: {
    'pt-BR': 'SVG fica só dentro da Summa; use PNG, JPEG, WebP ou GIF para abrir no Preview.',
    en: 'SVG stays inside Summa; use PNG, JPEG, WebP or GIF to open in Preview.',
  },
};

/**
 * O erro da abertura já localizado: código do Rust vira o texto fiel no
 * idioma da UI; qualquer outro erro atravessa com a mensagem intacta.
 * @param {unknown} erro @param {string} idioma
 * @returns {Error}
 */
function erroDeAberturaImagem(erro, idioma) {
  const texto = erro instanceof Error ? erro.message : String(erro);
  for (const [codigo, porIdioma] of Object.entries(TEXTOS_ABERTURA_IMAGEM)) {
    if (texto.startsWith(codigo)) {
      return new Error(porIdioma[/** @type {'pt-BR' | 'en'} */ (idioma)] || porIdioma['pt-BR']);
    }
  }
  return erro instanceof Error ? erro : new Error(texto);
}

/**
 * Métodos `desk.readImage`/`desk.historyMediaRead`/`desk.openImage` do porte.
 * @param {{invoke: (comando: string, args: any) => Promise<any>,
 *   registrarReal: (nome: string, detalhe: any) => void,
 *   dirCasca: () => string,
 *   idioma?: () => string}} deps
 * @returns {{readImage: (caminho: any) => Promise<any>,
 *   historyMediaRead: (id: any) => Promise<any>,
 *   openImage: (caminho: any) => Promise<void>}}
 * @example const midia = criarMetodosMidia({invoke, registrarReal, dirCasca, idioma})
 */
/* ---- Markerize da abertura (R8-followup): espelho de
   `createHistoryMediaHost.markerize` (`desk/history-media-host.cjs:195`)
   só para imagens — o porte não tem mensagens `toolResult` no payload de
   abertura (o resultado vai inline no `toolCall.result` do conversor), e
   o corte é o `trimMessageImages` fiel (`desk/prompt-images.cjs:98`, as
   últimas 6 mensagens com imagem). O id é o mesmo da fiel:
   `hm-` + sha256(sessão \0 kind \0 conteúdo)[:32]. */

const MANTER_IMAGENS = 6;
const IMAGE_DATA_URL = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i;
const PREFIXO_MARCADOR = 'mesa-history-media:';

/** @param {unknown} valor @returns {boolean} objeto simples (não array/null) */
function ehObjetoSimples(valor) {
  return !!valor && typeof valor === 'object' && !Array.isArray(valor);
}

/** Tamanho cru aproximado de um base64, sem decodificar (o fiel). @param {string} dados @returns {number} */
function bytesCrusBase64(dados) {
  const padding = dados.endsWith('==') ? 2 : dados.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((dados.length * 3) / 4) - padding);
}

/** O número positivo arredondado do fiel, ou 0. @param {unknown} valor @returns {number} */
function numeroPositivo(valor) {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero > 0 ? Math.round(numero) : 0;
}

/**
 * O `mediaId` fiel sobre o WebCrypto (o padrão da biblioteca R2 neste
 * shim embutido): o mesmo sha256 de sessão\0kind\0conteúdo, 32 hex.
 * @param {string} sessao @param {string} conteudo @returns {Promise<string>}
 */
async function idMidiaHistorico(sessao, conteudo) {
  const bytes = new TextEncoder().encode(`${sessao}\0image\0${conteudo}`);
  const resumo = await crypto.subtle.digest('SHA-256', bytes);
  const hex = [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `hm-${hex.slice(0, 32)}`;
}

/**
 * Data URL e bytes de uma parte de imagem; null sem byte inline
 * (o `inlineImageOf` fiel: forma `data` ou `url` data:image).
 * @param {Record<string, unknown>} part
 * @returns {{mime: string, dataUrl: string, bytes: number} | null}
 */
function imagemInlineDaParte(part) {
  if (typeof part.data === 'string' && part.data) {
    const mime = typeof part.mimeType === 'string' && part.mimeType ? part.mimeType : 'image/png';
    return {mime, dataUrl: `data:${mime};base64,${part.data}`, bytes: bytesCrusBase64(part.data)};
  }
  const match = typeof part.url === 'string' ? IMAGE_DATA_URL.exec(part.url) : null;
  if (!match) return null;
  const mime = typeof part.mimeType === 'string' && part.mimeType ? part.mimeType : match[1];
  return {mime, dataUrl: part.url, bytes: bytesCrusBase64(match[2])};
}

/**
 * A cópia da parte com o marcador: a URL-marcador no lugar dos bytes,
 * o rótulo `source` preservado e a URL não-inline como `sourceUrl`
 * (o `markedImagePart` fiel).
 * @param {Record<string, unknown>} part
 * @param {{id: string, mime: string, bytes: number, width?: number, height?: number}} marcador
 * @returns {Record<string, unknown>}
 */
function parteImagemMarcada(part, marcador) {
  const params = new URLSearchParams({b: String(marcador.bytes), m: marcador.mime});
  if (marcador.width) params.set('w', String(marcador.width));
  if (marcador.height) params.set('h', String(marcador.height));
  /** @type {Record<string, unknown>} */
  const marcada = {type: 'image', mimeType: marcador.mime, url: `${PREFIXO_MARCADOR}${marcador.id}?${params}`, historyMedia: marcador};
  if (typeof part.source === 'string' && part.source) marcada.source = part.source;
  if (typeof part.url === 'string' && !part.url.startsWith('data:')) marcada.sourceUrl = part.url;
  return marcada;
}

/**
 * O corte fiel das imagens antigas: só as últimas `keep` mensagens com
 * imagem as mantêm; as demais perdem as partes de imagem na cópia
 * (a fonte nunca é mutada). @param {unknown[]} mensagens @returns {unknown[]}
 */
function cortarImagensAntigas(mensagens) {
  const lista = mensagens.slice();
  let restantes = MANTER_IMAGENS;
  for (let i = lista.length - 1; i >= 0; i -= 1) {
    const mensagem = /** @type {Record<string, unknown>} */ (lista[i]);
    const conteudo = mensagem?.content;
    if (!Array.isArray(conteudo) || !conteudo.some((p) => ehObjetoSimples(p) && p.type === 'image')) continue;
    if (restantes > 0) { restantes -= 1; continue; }
    lista[i] = {...mensagem, content: conteudo.filter((p) => !ehObjetoSimples(p) || p.type !== 'image')};
  }
  return lista;
}

/**
 * Cria o `markerizarHistorico` da abertura da conversa: corta as imagens
 * antigas, troca as restantes pelo marcador e entrega as entradas ao
 * `gravarRegistro` (o comando Rust que persiste o `history-media.json`
 * com os tetos do host fiel). Sessão vazia devolve o corte sem marcadores,
 * como o fiel. Se a gravação falha, devolve a lista original intacta e
 * loga nomeado — marcador sem registro quebraria a tela, que é o modo de
 * falha que o host em memória fiel não tem. As entradas embutem a sessão
 * no id, e cada abertura substitui o registro (o `resetIfSessionChanged`).
 * @param {{gravarRegistro: (entradas: Array<Record<string, unknown>>) => Promise<unknown>,
 *   registrarReal?: (nome: string, detalhe: unknown) => void,
 *   registrarChamada?: (nome: string, detalhe: unknown) => void}} deps
 * @returns {(mensagens: unknown, sessao: unknown) => Promise<any[]>}
 */
export function criarMarkerizadorHistorico({gravarRegistro, registrarReal = () => {}, registrarChamada = () => {}}) {
  /**
   * @param {Record<string, unknown>} mensagem @param {string} sessao
   * @param {Map<string, Record<string, unknown>>} entradas
   * @returns {Promise<unknown>}
   */
  async function marcarMensagem(mensagem, sessao, entradas) {
    if (!ehObjetoSimples(mensagem) || !Array.isArray(mensagem.content)) return mensagem;
    if (mensagem.role !== 'user' && mensagem.role !== 'assistant') return mensagem;
    let mudou = false;
    /** @type {unknown[]} */
    const conteudo = [];
    for (const parte of mensagem.content) {
      if (!ehObjetoSimples(parte) || parte.type !== 'image') { conteudo.push(parte); continue; }
      const inline = imagemInlineDaParte(parte);
      if (!inline || !inline.bytes) { conteudo.push(parte); continue; }
      const id = await idMidiaHistorico(sessao, inline.dataUrl);
      /** @type {{id: string, kind: string, mime: string, bytes: number, width?: number, height?: number}} */
      const marcador = {id, kind: 'image', mime: inline.mime, bytes: inline.bytes};
      const largura = numeroPositivo(parte.width || parte.naturalWidth);
      const altura = numeroPositivo(parte.height || parte.naturalHeight);
      if (largura && altura) { marcador.width = largura; marcador.height = altura; }
      entradas.set(id, {...marcador, dataUrl: inline.dataUrl});
      conteudo.push(parteImagemMarcada(parte, marcador));
      mudou = true;
    }
    return mudou ? {...mensagem, content: conteudo} : mensagem;
  }

  return async (mensagens, sessao) => {
    const lista = Array.isArray(mensagens) ? mensagens : [];
    const cortadas = cortarImagensAntigas(lista);
    if (typeof sessao !== 'string' || !sessao) {
      await gravarRegistro([]).catch((erro) => registrarChamada('midiaHistorico.gravar', `falha ao limpar o registro (sessão vazia): ${erro}`));
      return cortadas;
    }
    /** @type {Map<string, Record<string, unknown>>} */
    const entradas = new Map();
    /** @type {unknown[]} */
    const marcadas = [];
    for (const mensagem of cortadas) marcadas.push(await marcarMensagem(/** @type {Record<string, unknown>} */ (mensagem), sessao, entradas));
    try {
      await gravarRegistro([...entradas.values()]);
    } catch (erro) {
      registrarChamada('midiaHistorico.gravar', `falha ao gravar history-media.json; payload segue inline: ${erro}`);
      return lista;
    }
    registrarReal('midiaHistorico', `${entradas.size} mídia(s) da conversa markerizada(s) no registro`);
    return marcadas;
  };
}

export function criarMetodosMidia({invoke, registrarReal, dirCasca, idioma = () => 'pt-BR'}) {
  return {
    readImage: async (caminho) => {
      if (typeof caminho !== 'string') return null;
      registrarReal('readImage', caminho);
      return await invoke('casca_midia_imagem_ler', {caminho});
    },
    historyMediaRead: async (id) => {
      const validado = validarIdMidiaHistorico(id);
      registrarReal('historyMediaRead', validado);
      return await invoke('casca_midia_historico_ler', {id: validado});
    },
    /* O preload fiel passa o valor cru ao canal; não-string não encontra
       candidato (`readableImage` devolve null) e o host lança o texto de
       imagem não encontrada — aqui sem invoke, com o mesmo desfecho. */
    openImage: async (caminho) => {
      if (typeof caminho !== 'string') {
        throw erroDeAberturaImagem('IMAGEM_NAO_ENCONTRADA', idioma());
      }
      registrarReal('openImage', caminho);
      try {
        await invoke('casca_midia_imagem_abrir', {caminho});
      } catch (erro) {
        throw erroDeAberturaImagem(erro, idioma());
      }
    },
  };
}
