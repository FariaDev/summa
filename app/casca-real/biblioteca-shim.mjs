// @ts-check
/* Biblioteca de conversas do porte Tauri (revisão geral B.11, R2): espelho
   dos três métodos `desk.libraryChats/libraryChatOpen/libraryChatUpdate` da
   1.5.3 — preload (`desk/preload.cjs:587-593`), host
   (`desk/session-library-host.cjs:46-61,94-101`) e loja de rótulos
   (`desk/src/study-data/chat-library.cjs`, arquivo `chat-library.json`).
   Antes desta fatia os três não existiam nos shims e o Proxy resolvia
   `undefined`: o diálogo "Organizar sessões" abria sempre vazio e editar
   fingia salvar.
   Adaptações do porte (só onde o modelo muda): as autorizadas nascem da
   loja fiel da conversa principal (`session`/`courseStates` + descritores
   em `conversations/`, a mesma fonte de `autorizadasBiblioteca` em
   shim-boot.mjs) e do índice livre (`indice()` de livre-metodos.mjs); a
   identidade é `chat-<sha256([cursoId, sessão])[:32]>` sobre o caminho do
   descritor relativo à pasta de dados, como na 1.5.3 (o id continua opaco e
   estável, e o renderer nunca vê o caminho). Os rótulos moram no `chat-library.json`, via comandos Rust
   `casca_estudo_ler/gravar` (lista fechada em estudo.rs). Erro sobe ao
   chamador: gravar falhou, nada de toast de sucesso fingido. */

import {criarFilaDeLojas} from './fila-lojas.mjs';

const ARQUIVO_ROTULOS = 'chat-library.json';
const MAX_BYTES_ROTULOS = 2 * 1024 * 1024;
const MAX_ITENS_ROTULOS = 10000;
const MAX_TITULO = 160;
const MAX_ASSUNTO = 80;
const MAX_ID_BIBLIOTECA = 40;
const RE_ID_BIBLIOTECA = /^chat-[a-f0-9]{32}$/;
/* O descritor da conversa dentro da pasta de dados, seja ela qual for. */
const RE_CONVERSA_NA_PASTA = /^(?:\/|[A-Za-z]:[\\/]|\\\\).*[\\/]conversations[\\/]((?:claude|opencode)-[0-9a-f-]{36}\.json)$/;

/* Os textos `err.chatlib.*`/`err.preload.session|change` fiéis
   (desk/src/locales/pt-BR.json e en.json), nos dois idiomas da casca. */
const TEXTOS_BIBLIOTECA = {
  'pt-BR': {
    sessaoInvalida: 'Sessão inválida.',
    alteracaoInvalida: 'Alteração inválida.',
    patchInvalido: 'Alteração de sessão inválida.',
    assuntoInvalido: 'Título ou assunto inválido.',
    favoritoInvalido: 'Favorito inválido.',
    sessaoSumiu: 'A sessão não está mais disponível. Atualize a lista.',
    naoEncontrada: 'Sessão não encontrada nesta matéria.',
    rotuloInvalido: 'Biblioteca de sessões inválida. O arquivo foi preservado.',
    rotuloIlegivel: 'Biblioteca de sessões ilegível. O arquivo foi preservado.',
    limiteRotulos: 'A biblioteca atingiu o limite de rótulos.',
    limiteTamanho: 'A biblioteca de sessões atingiu o limite.',
    semTitulo: 'Sessão sem título',
  },
  en: {
    sessaoInvalida: 'Invalid session.',
    alteracaoInvalida: 'Invalid change.',
    patchInvalido: 'Invalid session change.',
    assuntoInvalido: 'Invalid title or topic.',
    favoritoInvalido: 'Invalid favorite.',
    sessaoSumiu: 'The session is no longer available. Refresh the list.',
    naoEncontrada: 'Session not found in this course.',
    rotuloInvalido: 'The sessions library is invalid. The file was preserved.',
    rotuloIlegivel: 'The sessions library is unreadable. The file was preserved.',
    limiteRotulos: 'The library reached its limit of labels.',
    limiteTamanho: 'The sessions library reached its limit.',
    semTitulo: 'Untitled session',
  },
};

/** @param {unknown} valor @returns {boolean} objeto simples (não array/null) */
function objetoSimples(valor) {
  return !!valor && typeof valor === 'object' && !Array.isArray(valor);
}

/** @param {unknown} valor @param {number} teto @returns {boolean} texto dentro do teto */
function textoLimitado(valor, teto) {
  return typeof valor === 'string' && valor.length <= teto;
}

/** @param {string} texto @returns {number} bytes UTF-8 */
function bytesUtf8Biblioteca(texto) {
  return new TextEncoder().encode(texto).length;
}

/**
 * O hex SHA-256 do texto (o `crypto.createHash` fiel; aqui o WebCrypto do
 * webview/Node, por ser módulo de navegador embutido na casca).
 * @param {string} texto @returns {Promise<string>}
 */
async function sha256HexBiblioteca(texto) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A identidade de uma autorizada, espelho do `identity` fiel: chave
 * `[cursoId, sessão]` em JSON e id `chat-` + 32 hex do SHA-256 dela. A
 * sessão entra relativa à pasta de dados (`chat-library.cjs:16-18`): com o
 * caminho completo, os rótulos trazidos da 1.5.3 sumiam. `keyCompleta` é a
 * chave que o porte gravava antes, ainda lida.
 * @param {string} cursoId @param {string} sessao
 * @returns {Promise<{id: string, key: string, keyCompleta: string}>}
 */
async function identidadeBiblioteca(cursoId, sessao) {
  const naPasta = RE_CONVERSA_NA_PASTA.exec(sessao);
  const key = JSON.stringify([cursoId, naPasta ? `conversations/${naPasta[1]}` : sessao]);
  return {id: `chat-${(await sha256HexBiblioteca(key)).slice(0, 32)}`, key, keyCompleta: JSON.stringify([cursoId, sessao])};
}

/**
 * O registro de rótulos de uma identidade. O da chave completa vence: só
 * existe se foi editado no porte, depois do que veio da 1.5.3.
 * @param {{items: Record<string, any>}} loja @param {{key: string, keyCompleta: string}} identidade
 */
function registroDeRotulos(loja, identidade) {
  return Object.hasOwn(loja.items, identidade.keyCompleta) ? loja.items[identidade.keyCompleta] : loja.items[identidade.key];
}

/**
 * Os rótulos guardados de uma chave, espelho do `labels` fiel: campo fora
 * do teto/tipo volta ao padrão, nunca lançado.
 * @param {unknown} bruto @returns {{title: string, topic: string, favorite: boolean}}
 */
function rotulosDe(bruto) {
  if (!objetoSimples(bruto)) return {title: '', topic: '', favorite: false};
  const cru = /** @type {Record<string, any>} */ (bruto);
  return {
    title: textoLimitado(cru.title, MAX_TITULO) ? cru.title : '',
    topic: textoLimitado(cru.topic, MAX_ASSUNTO) ? cru.topic : '',
    favorite: cru.favorite === true,
  };
}

/**
 * Valida o texto do `chat-library.json` como o `read` fiel: ausente é a
 * loja vazia; ilegível/inválido/decimado lança com o texto fiel (o arquivo
 * fica preservado — quem lê nunca reescreve por cima de uma loja suspeita
 * sem passar pela validação da escrita).
 * @param {string | null} texto @param {Record<string, string>} textos
 * @returns {{version: number, items: Record<string, any>}}
 */
function analisarLojaRotulos(texto, textos) {
  if (texto === null || texto === undefined) return {version: 1, items: {}};
  if (typeof texto !== 'string' || bytesUtf8Biblioteca(texto) > MAX_BYTES_ROTULOS) {
    throw new Error(textos.rotuloInvalido);
  }
  /** @type {any} */
  let valor;
  try { valor = JSON.parse(texto); } catch { throw new Error(textos.rotuloIlegivel); }
  if (!valor || valor.version !== 1 || !objetoSimples(valor.items)
    || Object.keys(valor.items).length > MAX_ITENS_ROTULOS) {
    throw new Error(textos.rotuloInvalido);
  }
  return valor;
}

/**
 * Uma entrada autorizada vira a fileira do renderer, espelho do `list`
 * fiel: rótulo vence, senão título/prévia colapsados, senão sem título.
 * @param {Record<string, any>} entrada @param {{id: string, key: string}} identidade
 * @param {{title: string, topic: string, favorite: boolean}} meta
 * @param {Record<string, string>} textos @returns {Record<string, any>}
 */
function fileiraBiblioteca(entrada, identidade, meta, textos) {
  return {
    id: identidade.id,
    courseId: entrada.courseId,
    courseName: String(entrada.courseName || 'Livre'),
    title: meta.title || String(entrada.title || entrada.preview || textos.semTitulo).replace(/\s+/g, ' ').slice(0, MAX_TITULO),
    preview: String(entrada.preview || '').slice(0, 600),
    topic: meta.topic,
    favorite: meta.favorite,
    engine: ['claude', 'opencode'].includes(entrada.engine) ? entrada.engine : 'opencode',
    at: Number(entrada.at || entrada.started) || 0,
    current: entrada.current === true,
  };
}

/**
 * A lista inteira como o `list` fiel: deduplicada por `[cursoId, sessão]`,
 * favoritos primeiro, depois mais recentes, depois título (pt-BR).
 * @param {Record<string, any>[]} autorizadas
 * @param {{version: number, items: Record<string, any>}} loja
 * @param {Record<string, string>} textos
 * @returns {Promise<Record<string, any>[]>}
 */
async function montarLinhasBiblioteca(autorizadas, loja, textos) {
  /** @type {Record<string, any>[]} */
  const linhas = [];
  const vistos = new Set();
  for (const entrada of autorizadas) {
    const sessao = entrada.session || entrada.path || '';
    if (typeof sessao !== 'string' || !sessao || sessao.length > 4096 || /[\u0000\r\n]/.test(sessao)
      || !textoLimitado(entrada.courseId, 400) || !entrada.courseId) {
      throw new Error(textos.sessaoInvalida);
    }
    const chavePar = JSON.stringify([entrada.courseId, sessao]);
    if (vistos.has(chavePar)) continue;
    vistos.add(chavePar);
    const identidade = await identidadeBiblioteca(String(entrada.courseId), sessao);
    linhas.push(fileiraBiblioteca(entrada, identidade, rotulosDe(registroDeRotulos(loja, identidade)), textos));
  }
  return linhas.sort((a, b) => Number(b.favorite) - Number(a.favorite)
    || b.at - a.at || a.title.localeCompare(b.title, 'pt-BR'));
}

/**
 * Valida a troca pedida como o `update` fiel (depois do resolve): só
 * title/topic/favorite, textos nos tetos e favorito booleano.
 * @param {unknown} patch @param {Record<string, string>} textos
 */
function validarPatchBiblioteca(patch, textos) {
  if (!objetoSimples(patch) || Object.keys(patch).some((k) => !['title', 'topic', 'favorite'].includes(k))) {
    throw new Error(textos.patchInvalido);
  }
  const campos = /** @type {Record<string, any>} */ (patch);
  for (const [campo, teto] of [['title', MAX_TITULO], ['topic', MAX_ASSUNTO]]) {
    if (Object.hasOwn(campos, campo) && !textoLimitado(campos[campo], teto)) {
      throw new Error(textos.assuntoInvalido);
    }
  }
  if (Object.hasOwn(campos, 'favorite') && typeof campos.favorite !== 'boolean') {
    throw new Error(textos.favoritoInvalido);
  }
}

/**
 * Os três métodos `desk.*` da biblioteca sobre dependências injetadas:
 * quem autoriza as entradas e quem abre a sessão mora no shim-boot (a
 * troca de mesa é dele); aqui ficam a loja de rótulos, as identidades e
 * as validações fiéis. Nenhum caminho vaza para o renderer.
 * @param {{autorizadas: () => Promise<Record<string, any>[]>,
 *   lerTextoRotulos: () => Promise<string | null>,
 *   gravarTextoRotulos: (texto: string) => Promise<void>,
 *   abrirEntrada: (entrada: Record<string, any>) => Promise<any>,
 *   idioma: () => string,
 *   registrarReal?: (nome: string, detalhe: unknown) => void}} deps
 * @returns {{libraryChats: () => Promise<Record<string, any>[]>,
 *   libraryChatOpen: (id: unknown) => Promise<any>,
 *   libraryChatUpdate: (valor: unknown) => Promise<any>}}
 */
function criarBiblioteca(deps) {
  /** @returns {Record<string, string>} os textos no idioma corrente */
  function textos() {
    return deps.idioma() === 'en' ? TEXTOS_BIBLIOTECA.en : TEXTOS_BIBLIOTECA['pt-BR'];
  }

  /** @returns {Promise<{version: number, items: Record<string, any>}>} a loja lida e validada */
  async function lerLoja() {
    return analisarLojaRotulos(await deps.lerTextoRotulos(), textos());
  }

  /** @returns {Promise<Record<string, any>[]>} autorizadas + rótulos, montadas */
  async function linhas() {
    return montarLinhasBiblioteca(await deps.autorizadas(), await lerLoja(), textos());
  }

  /**
   * O `resolve` fiel: formato do id, existência na lista autorizada.
   * @param {unknown} idBruto @returns {Promise<Record<string, any>>} a entrada com id/key
   */
  async function resolver(idBruto) {
    const tt = textos();
    if (typeof idBruto !== 'string' || !idBruto || idBruto.length > MAX_ID_BIBLIOTECA) {
      throw new Error(tt.sessaoInvalida);
    }
    if (!RE_ID_BIBLIOTECA.test(idBruto)) throw new Error(tt.sessaoInvalida);
    for (const entrada of await deps.autorizadas()) {
      const sessao = entrada.session || entrada.path || '';
      if (typeof sessao !== 'string' || !sessao) continue;
      const identidade = await identidadeBiblioteca(String(entrada.courseId || ''), sessao);
      const pelaCompleta = identidade.key !== identidade.keyCompleta
        && `chat-${(await sha256HexBiblioteca(identidade.keyCompleta)).slice(0, 32)}` === idBruto;
      if (identidade.id === idBruto || pelaCompleta) return {...entrada, session: sessao, ...identidade};
    }
    throw new Error(tt.sessaoSumiu);
  }

  const naVezDaLoja = criarFilaDeLojas();
  const comNavegacao = typeof deps.comNavegacao === 'function' ? deps.comNavegacao : (/** @type {any} */ fn) => fn();

  return {
    /* Os nomes que o aluno deu, pela sessão da chave (`conversations/<arquivo>`): o
       topo, a lateral e o menu mostram o mesmo nome da janela Sessões. */
    sessionNames: async () => {
      /** @type {Record<string, string>} */
      const nomes = {};
      const itens = Object.entries((await lerLoja()).items).map(([chave, bruto]) => {
        let sessao = '';
        try { sessao = String(JSON.parse(chave)[1] || ''); } catch { /* chave estranha não nomeia nada */ }
        const naPasta = RE_CONVERSA_NA_PASTA.exec(sessao);
        return {sessao: naPasta ? `conversations/${naPasta[1]}` : sessao, completa: !!naPasta, title: rotulosDe(bruto).title};
      });
      /* A chave completa vence a relativa, como em `registroDeRotulos`. */
      for (const {sessao, title} of itens.sort((a, b) => Number(a.completa) - Number(b.completa))) {
        if (sessao && title) nomes[sessao] = title; else delete nomes[sessao];
      }
      return nomes;
    },
    libraryChats: async () => {
      const lista = await linhas();
      deps.registrarReal?.('libraryChats', `${lista.length} conversa(s) autorizada(s) com rótulos`);
      return lista;
    },
    libraryChatOpen: async (/** @type {unknown} */ idBruto) => comNavegacao(async () => {
      const alvo = await resolver(idBruto);
      const carga = await deps.abrirEntrada(alvo);
      /* Sem carga da mesa aberta não há retomada: o `initialData` fiel
         sempre volta objeto; `undefined` aqui é a sessão que o caminho de
         abertura não alcançou (ex.: tutor desligado) — erro, não sucesso. */
      if (!carga || typeof carga !== 'object') throw new Error(textos().naoEncontrada);
      deps.registrarReal?.('libraryChatOpen', `${alvo.id} (${alvo.courseId})`);
      return carga;
    }),
    libraryChatUpdate: async (/** @type {unknown} */ valor) => {
      const tt = textos();
      /* O guarda do preload fiel (`asPlain`/`asString`): forma e tetos
         antes de qualquer leitura da loja. */
      if (!objetoSimples(valor)) throw new Error(tt.alteracaoInvalida);
      const bruto = /** @type {Record<string, any>} */ (valor);
      if (typeof bruto.id !== 'string' || !bruto.id || bruto.id.length > MAX_ID_BIBLIOTECA) {
        throw new Error(tt.sessaoInvalida);
      }
      if (!objetoSimples(bruto.patch)) throw new Error(tt.alteracaoInvalida);
      const alvo = await resolver(bruto.id);
      validarPatchBiblioteca(bruto.patch, tt);
      const patch = /** @type {Record<string, any>} */ (bruto.patch);
      await naVezDaLoja(ARQUIVO_ROTULOS, async () => {
        const loja = await lerLoja();
        const guardado = registroDeRotulos(loja, alvo);
        if (!guardado && Object.keys(loja.items).length >= MAX_ITENS_ROTULOS) {
          throw new Error(tt.limiteRotulos);
        }
        delete loja.items[alvo.keyCompleta];
        loja.items[alvo.key] = {...rotulosDe(guardado), ...patch};
        loja.items[alvo.key].title = loja.items[alvo.key].title.trim();
        loja.items[alvo.key].topic = loja.items[alvo.key].topic.trim();
        const texto = JSON.stringify(loja);
        if (bytesUtf8Biblioteca(texto) > MAX_BYTES_ROTULOS) throw new Error(tt.limiteTamanho);
        /* A escrita é o ponto de verdade: falhou, o erro sobe e o toast de
           "salvo" do renderer nunca aparece sobre um `undefined`. */
        await deps.gravarTextoRotulos(`${texto}\n`);
      });
      deps.registrarReal?.('libraryChatUpdate', `${alvo.id} campos=${Object.keys(patch).join(',')}`);
      return (await linhas()).find((linha) => linha.id === alvo.id);
    },
  };
}

export {ARQUIVO_ROTULOS, MAX_BYTES_ROTULOS, MAX_ITENS_ROTULOS, analisarLojaRotulos, criarBiblioteca, identidadeBiblioteca, montarLinhasBiblioteca, rotulosDe, validarPatchBiblioteca};
