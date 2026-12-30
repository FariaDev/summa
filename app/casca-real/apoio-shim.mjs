// @ts-check
/* Apoio do shim da casca, embutido por `scripts/gerar-shim-casca.mjs`:
   a ponte do contrato de medição (B.2), a reescrita dos caminhos do pdf.js
   (B.2) e os métodos `desk.*` do tutor fake (B.3), fora do `shim-boot.mjs`
   para ele caber no teto de linhas. Funções de fiação: quem chama entra
   por parâmetro. */
import {providerView} from './src/opencode-providers-state.mjs';
import {message} from './src/i18n.mjs';
import {describeReceived as descreverRecebidoFiel} from './src/error-detail.mjs';
import {converterHistoricoTutor, historicoVisivelDoPayload, idDoFioDeMensagem, lerHistoricoVisivelTutor, mensagemTutor, rotuloDataHoraTutor, tituloSessaoServidorTutor} from './tutor-fake.mjs';
import {MSG_COMPACTACAO_INCONFIRMADA, MSG_COMPACTACAO_OCUPADA, MSG_COMPACTACAO_RECUSADA, classificarRespostaHttp, textoLogTutorPtBr} from './tutor-falhas.mjs';
import {montarInstrucoesTutor} from './instrucoes-tutor.mjs';
import {blocoDeCadernos, contextoDaMensagem} from './contexto-estudo.mjs';
import {markTutorPrompt, visibleHistory} from './src/agents/tutor-prompt-text.mjs';
import {admitirSessaoDaResposta, comporPromptTutor, garantirMcpMesaNaPasta, eventoDasFerramentas, registrarMcpMesaNaPasta} from './tutor-mcp-shim.mjs';
import {LOJA_CONVERSA_MAX_TURNOS, acrescentarMarcaTurno, atualizarConversaNaVez, atualizarConversaNativa, criarConversaNativa, existeConversaNativa, gravarConversaNativa, lerConversaNativa, nomeDeConversaNativa, recuperarConversaNativa} from './loja-conversa.mjs';
import {caminhoDoDescritorConversa, criarLojaDeSessoes, ehCaminhoDeConversaNativa, nomeDoCaminhoConversa, sessaoPublica, uuidDoCaminhoConversa} from './loja-sessoes.mjs';
import {esquecerSessaoPendenteDaConversa, guardarSessaoPendenteDaConversa, marcarFalhaDaSessaoPendenteDaConversa, naFilaDaConversa, sessaoPendenteDaConversa} from './fila-conversa.mjs';
import {transcricaoImportada} from './backup-regras.mjs';
import {identidadeHistorico} from './identidade-historico.mjs';
import {injetarMarcasTurno} from './marcas-turno.mjs';
import {previaDaConversaNativa, resolverMensagensDaConversa} from './anexos-conversa.mjs';
import {criarTurnoPrincipal, entregaPorStatusHttp, reinserirPaginasMarcadas} from './turno-principal.mjs';

/* S1 do followup R12 (DECISÃO D21): com o tutor desligado, o porte espelha as
   mensagens catalogadas fiéis que o host da 1.5.3 lança quando o programa não
   sobe (`err.opencode.notFound` / `err.opencode.recordMissing`) no voo do
   `connect` e nos métodos que dependem da ponte — nunca o TypeError cru de
   `result.models`. `newSession`/`openSession` são navegação local e trocam a
   sessão antes desse voo. O fio i18n é obrigatório: `tutorstate.core.js`
   procura a chave crua para escolher os botões de instalação. */
export const TETO_CACHE_SESSOES_TUTOR = 64;

/**
 * Caches por sessão e por geração do servidor do tutor, com teto LRU e poda
 * automática quando `obterGeracao()` avança (ex.: após hibernação/religamento
 * do `opencode serve`). Evita crescimento ilimitado de prompts inteiros e
 * estados de MCP em sessões longas.
 * @param {() => number} [obterGeracao]
 * @param {number} [teto]
 */
export function criarCachesDeSessaoTutor(obterGeracao = () => 0, teto = TETO_CACHE_SESSOES_TUTOR) {
  const limite = Math.max(1, Math.trunc(teto) || TETO_CACHE_SESSOES_TUTOR);
  /** @type {Map<string, string>} */
  const contextosEnviados = new Map();
  /** @type {Set<string>} */
  const mcpRegistradoPorPasta = new Set();
  /** @type {Set<string>} */
  const mcpIndisponivelPorPasta = new Set();
  /** @type {Map<string, boolean>} */
  const mcpNotaPublicadaPorSessao = new Map();
  /** @type {Map<string, boolean>} */
  const mcpEstadoSincronizadoPorSessao = new Map();
  /** @type {Map<string, string>} */
  const modoInstrucoesPorSessao = new Map();
  /** @type {Set<string>} */
  const prefixoArmadoPorSessao = new Set();
  /** @type {Map<string, string>} */
  const promptPorSessao = new Map();

  const guardarComTeto = (/** @type {Map<string, any>} */ mapa, /** @type {string} */ chave, /** @type {any} */ valor) => {
    if (mapa.has(chave)) mapa.delete(chave);
    mapa.set(chave, valor);
    while (mapa.size > limite) {
      const maisAntiga = mapa.keys().next().value;
      if (maisAntiga === undefined) break;
      mapa.delete(maisAntiga);
    }
  };
  const adicionarComTeto = (/** @type {Set<string>} */ conjunto, /** @type {string} */ chave) => {
    if (conjunto.has(chave)) conjunto.delete(chave);
    conjunto.add(chave);
    while (conjunto.size > limite) {
      const maisAntiga = conjunto.values().next().value;
      if (maisAntiga === undefined) break;
      conjunto.delete(maisAntiga);
    }
  };
  let ultimaGeracao = obterGeracao();
  function podarGeracaoAntiga() {
    const atual = obterGeracao();
    if (atual === ultimaGeracao) return atual;
    ultimaGeracao = atual;
    const prefixo = `${atual}\0`;
    for (const conjunto of [mcpRegistradoPorPasta, mcpIndisponivelPorPasta, prefixoArmadoPorSessao]) {
      for (const chave of conjunto) if (!chave.startsWith(prefixo)) conjunto.delete(chave);
    }
    for (const mapa of [mcpNotaPublicadaPorSessao, mcpEstadoSincronizadoPorSessao, modoInstrucoesPorSessao, promptPorSessao]) {
      for (const chave of mapa.keys()) if (!chave.startsWith(prefixo)) mapa.delete(chave);
    }
    return atual;
  }
  const chaveDaGeracao = (/** @type {string} */ id) => `${podarGeracaoAntiga()}\0${id}`;
  return {
    contextosEnviados, mcpRegistradoPorPasta, mcpIndisponivelPorPasta,
    mcpNotaPublicadaPorSessao, mcpEstadoSincronizadoPorSessao,
    modoInstrucoesPorSessao, prefixoArmadoPorSessao, promptPorSessao,
    guardarComTeto, adicionarComTeto, podarGeracaoAntiga, chaveDaGeracao,
  };
}

export const TEXTO_OPENCODE_AUSENTE = message('err.opencode.notFound');
export const TEXTO_SEM_REGISTRO_SESSAO = 'O registro desta sessão está indisponível. O arquivo foi preservado; comece outra sessão.';

/**
 * Absolutiza cada `url(...)` relativa de um `src` de @font-face contra a URL
 * da folha de estilo: o shim declara a face 600 do IBM Plex Mono com a mesma
 * fonte Medium da fiel (`document.styleSheets` traz URLs relativas; sem a
 * folha como base o FontFace resolveria contra o documento).
 * @param {string} src valor de `src` da CSSFontFaceRule
 * @param {string} href URL da folha de estilo (`sheet.href`)
 * @returns {string} o `src` com `url(...)` relativas viradas absolutas
 */
export function absolutizarUrlsFonte(src, href) {
  if (typeof src !== 'string' || src.trim() === '') {
    throw new Error(`src=${JSON.stringify(src)}; esperado o descritor src de @font-face não vazio`);
  }
  if (typeof href !== 'string' || href === '') return src;
  return src.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (todo, _aspas, url) => {
    if (/^(?:data:|https?:|blob:|file:|tauri:)/i.test(url)) return todo;
    return `url("${new URL(url, href).href}")`;
  });
}

/**
 * Ponte do contrato de medição: as marcas `summa:*` do renderer real
 * (`startup-marks.mjs`) viram `primeira_pintura` / `primeira_pagina_pdf`
 * via `emitir_evento` quando `SUMMA_NATIVO_MEDIR=1`. O observador acumula
 * sempre; só emite depois de `ligar()`.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke o IPC do Tauri
 * @returns {{ligar: () => void, despachar: () => void}} a ponte já observando
 */
export function criarPonteDeMedicao(invoke) {
  /** @type {{nome: string, epochMs: number}[]} */
  const marcasObservadas = [];
  /** @type {Set<string>} */
  const eventosEmitidos = new Set();
  /** @type {Record<string, string>} marca do renderer -> evento do contrato */
  const MARCA_PARA_EVENTO = {
    'summa:first-paint': 'primeira_pintura',
    'summa:pdf-page-rendered': 'primeira_pagina_pdf',
  };
  let ligado = false;

  function despachar() {
    if (!ligado) return;
    for (const marca of marcasObservadas) {
      const evento = MARCA_PARA_EVENTO[marca.nome];
      if (!evento || eventosEmitidos.has(evento)) continue;
      eventosEmitidos.add(evento);
      void invoke('emitir_evento', {evento, epochMs: marca.epochMs}).catch(() => {});
    }
  }

  try {
    if (typeof PerformanceObserver !== 'undefined' && typeof performance !== 'undefined') {
      const observador = new PerformanceObserver((lista) => {
        for (const entrada of lista.getEntries()) {
          marcasObservadas.push({nome: entrada.name, epochMs: Math.round(performance.timeOrigin + entrada.startTime)});
        }
        despachar();
      });
      observador.observe({type: 'mark', buffered: true});
    }
  } catch {
    /* sem timeline (Node antigo): a medição fica sem eventos, o leitor segue */
  }

  return {
    ligar() { ligado = true; despachar(); },
    despachar,
  };
}

/**
 * Caminhos do pdf.js na casca (B.2): o loader real aponta worker e pastas de
 * dados para `node_modules/pdfjs-dist/...` (`pdfjs-loader.mjs`), mas o Tauri
 * recusa a pasta `node_modules/` no `frontendDist` (erro de build medido).
 * O build entrega o worker em `pdfjs-worker/` e os dados em `pdfjs-dist/`
 * (`scripts/copiar-pdfjs.mjs`); aqui só se reescrevem essas URLs, com log,
 * sem tocar o renderer copiado.
 * @param {(nome: string, detalhe: unknown) => void} registrarReal o log REAL do shim
 */
export function instalarReescritaPdfjs(registrarReal) {
  const SEGMENTO_NODE_MODULES = '/node_modules/pdfjs-dist/';
  /** @param {string} url @returns {string} */
  function reescreverCaminhoPdfjs(url) {
    return url.includes(SEGMENTO_NODE_MODULES) ? url.replace(SEGMENTO_NODE_MODULES, '/pdfjs-dist/') : url;
  }
  if (typeof Worker !== 'undefined') {
    const WorkerOriginal = Worker;
    window.Worker = class WorkerDaCasca extends WorkerOriginal {
      /** @param {string | URL} url @param {WorkerOptions} [opcoes] */
      constructor(url, opcoes) {
        const alvo = String(url);
        const ehWorkerPdfjs = alvo.includes('node_modules/pdfjs-dist/build/pdf.worker.mjs');
        if (ehWorkerPdfjs) registrarReal('pdfjsWorker', 'worker para pdfjs-worker/pdf.worker.mjs (Tauri recusa node_modules no frontendDist)');
        super(ehWorkerPdfjs ? 'pdfjs-worker/pdf.worker.mjs' : url, opcoes);
      }
    };
  }
  if (typeof fetch === 'function') {
    const fetchOriginal = fetch;
    window.fetch = (/** @type {RequestInfo | URL} */ entrada, /** @type {RequestInit} [opcoes] */ opcoes) => {
      if (typeof entrada === 'string') {
        const reescrita = reescreverCaminhoPdfjs(entrada);
        if (reescrita !== entrada) registrarReal('pdfjsDados', entrada);
        return fetchOriginal(reescrita, opcoes);
      }
      if (typeof Request !== 'undefined' && entrada instanceof Request) {
        const reescrita = reescreverCaminhoPdfjs(entrada.url);
        if (reescrita !== entrada.url) registrarReal('pdfjsDados', entrada.url);
        return fetchOriginal(new Request(reescrita, entrada), opcoes);
      }
      return fetchOriginal(entrada, opcoes);
    };
  }
}

/* B.11 (B8#4): o texto das instruções é o integral da 1.5.3
   (`openCodePrompt`), montado em `instrucoes-tutor.mjs` e publicado no canal
   real de instruções da sessão; o perfil vem de `casca_tutor_perfil` (Rust). */

/** @param {unknown} valor @returns {string} */
function umaLinha(valor) {
  return typeof valor === 'string' ? valor.replace(/[\r\n\u2028\u2029]+/g, ' ').trim() : '';
}

/** @param {unknown} valor @returns {number} bytes UTF-8 sem Buffer (navegador) */
function tamanhoUtf8(valor) {
  const texto = String(valor || '');
  let total = 0;
  for (const caractere of texto) {
    const codigo = caractere.codePointAt(0) || 0;
    total += codigo < 0x80 ? 1 : codigo < 0x800 ? 2 : codigo < 0x10000 ? 3 : 4;
  }
  return total;
}

/* Exportação da conversa (B11-exportchat, P0 da revisão da biblioteca):
   o espelho local do `exportConversationMarkdown` fiel
   (`desk/src/agents/history.cjs:405-428`) + do nome de arquivo do host
   (`desk/chat-export-host.cjs:66-68`), sobre o histórico já convertido
   (`converterHistoricoTutor` devolve a forma normalizada que o fiel
   normaliza de novo). Espelho local — e não import do renderer — porque
   o bloco embutido do `casca.html` remove os imports que não estejam na
   lista de módulos embutidos do gerador. */

/** Rótulos do arquivo exportado, nos dois idiomas da 1.5.3 (`export.*`,
 * `talk.imageMarkedPage*`, `err.opencode.recordMissing` dos locales). */
const ROTULOS_EXPORTACAO = {
  'pt-BR': {
    you: 'Você', imageAttached: '[imagem anexada]',
    fallbackCourse: 'matéria', fallbackName: 'materia',
    exportedOn: (/** @type {string} */ iso) => `Exportado em ${iso}`,
    imageMarkedPage: (/** @type {number} */ page, /** @type {string} */ file) => file ? `Página ${page} de ${file} com marcas do tutor` : `Página ${page} do PDF com marcas do tutor`,
    registroIndisponivel: 'O registro desta sessão está indisponível. O arquivo foi preservado; comece outra sessão.',
  },
  en: {
    you: 'You', imageAttached: '[image attached]',
    fallbackCourse: 'course', fallbackName: 'course',
    exportedOn: (/** @type {string} */ iso) => `Exported on ${iso}`,
    imageMarkedPage: (/** @type {number} */ page, /** @type {string} */ file) => file ? `Page ${page} of ${file} with tutor marks` : `PDF page ${page} with tutor marks`,
    registroIndisponivel: 'The record of this session is unavailable. The file was kept; start another session.',
  },
};

/** @param {unknown} idioma @returns {typeof ROTULOS_EXPORTACAO['pt-BR']} */
function rotulosDeExportacao(idioma) {
  return idioma === 'en' ? ROTULOS_EXPORTACAO.en : ROTULOS_EXPORTACAO['pt-BR'];
}

/** Envio só com imagem (#109 fiel): a marca `[Só imagem]` abre o texto
 * guardado; na exportação, marca e frase padrão não entram no arquivo. */
function ehEnvioSoImagemExportacao(/** @type {unknown} */ texto) {
  return typeof texto === 'string' && texto.startsWith('[Só imagem]\n');
}

/** Lê o marcador `mesa-pdf-mark:<página>:<arquivo>` do `source` da imagem
 * (espelho do `markOf` fiel, `marked-pages.mjs:37`). */
function marcaPdfDe(/** @type {unknown} */ source) {
  const match = /^mesa-pdf-mark:(\d+):(.*)$/.exec(String(source || ''));
  if (!match) return null;
  return {page: Number(match[1]), file: match[2].replace(/#call=[^#]*$/, '')};
}

/** O nome do PDF vem do marcador e é texto do usuário: no `alt` ele não
 * fecha o colchete nem injeta HTML (espelho do fiel). */
function escaparAltMarkdownExportacao(/** @type {unknown} */ texto) {
  return String(texto).replace(/[\\[\]<>]/g, (char) => `\\${char}`).replace(/[\r\n]+/g, ' ');
}

/** O título da seção do assistente por motor (`EXPORT_ENGINE_NAMES`
 * fiel: claude→Claude, opencode→OpenCode, resto→Pi). */
function nomeMotorNaExportacao(/** @type {unknown} */ motor) {
  return motor === 'claude' ? 'Claude' : motor === 'opencode' ? 'OpenCode' : 'Pi';
}

/**
 * O corpo Markdown da exportação, no formato fiel: cabeçalho datado,
 * `## Você`/motor por mensagem, texto trimado, imagem marcada como
 * `![alt](data:…)` e imagem comum como `[imagem anexada]`; partes de
 * ferramenta/pensamento não entram e mensagem sem texto/imagem não gera
 * seção.
 * @param {{cursoNome: string, motor: string, mensagens: any[],
 *   marcasTurno?: unknown[], rotulos: ReturnType<typeof rotulosDeExportacao>, agora: Date}} entrada
 * @returns {string}
 */
function corpoMarkdownExportacao({cursoNome, motor, mensagens, marcasTurno = [], rotulos, agora}) {
  const partes = [];
  for (const mensagem of injetarMarcasTurno(mensagens, marcasTurno)) {
    if (!mensagem || (mensagem.role !== 'user' && mensagem.role !== 'assistant')) continue;
    if (mensagem.turnMark && typeof mensagem.turnMark.text === 'string' && mensagem.turnMark.text.trim()) {
      partes.push(`## ${nomeMotorNaExportacao(motor)}\n\n> ${mensagem.turnMark.text.trim()}`);
      continue;
    }
    let texto = '';
    for (const parte of Array.isArray(mensagem.content) ? mensagem.content : []) {
      if (parte?.type === 'text' && !(mensagem.role === 'user' && ehEnvioSoImagemExportacao(parte.text))) {
        texto += (texto ? '\n' : '') + String(parte.text || '');
      } else if (parte?.type === 'image') {
        const marca = marcaPdfDe(parte.source);
        if (marca && typeof parte.data === 'string' && parte.data) {
          const alt = escaparAltMarkdownExportacao(rotulos.imageMarkedPage(marca.page, marca.file));
          texto += `${texto ? '\n' : ''}![${alt}](data:${parte.mimeType};base64,${parte.data})`;
        } else texto += (texto ? '\n' : '') + rotulos.imageAttached;
      }
    }
    if (!texto.trim()) continue;
    partes.push(`## ${mensagem.role === 'user' ? rotulos.you : nomeMotorNaExportacao(motor)}\n\n${texto.trim()}`);
  }
  return `# Summa — ${cursoNome}\n\n${rotulos.exportedOn(agora.toISOString())}\n\n`
    + (partes.length ? partes.join('\n\n') + '\n' : '');
}

/** O nome do arquivo exportado, como o fiel: `Mesa — <curso seguro> —
 * AAAA-MM-DD HH.mm.md` no horário local. */
function nomeArquivoExportacao(/** @type {string} */ cursoNome, /** @type {Date} */ agora, /** @type {ReturnType<typeof rotulosDeExportacao>} */ rotulos) {
  const seguro = cursoNome.replace(/[\\/:*?"<>|]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, '').trim() || rotulos.fallbackName;
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `Mesa — ${seguro} — ${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())} ${pad(agora.getHours())}.${pad(agora.getMinutes())}.md`;
}

/**
 * O bloco dos PDFs anexados (`buildPdfAttachments` da 1.5.3): caminho e
 * total de páginas; o conteúdo não viaja na mensagem.
 * @param {any} payload @returns {string}
 */
function blocoDePdfs(payload) {
  const pdfs = (Array.isArray(payload?.pdfs) ? payload.pdfs : [])
    .filter((/** @type {any} */ pdf) => pdf && typeof pdf.path === 'string' && pdf.path)
    .slice(0, 4);
  if (!pdfs.length) return '';
  const linhas = ['[PDFs anexados a esta mensagem]'];
  for (const pdf of pdfs) {
    const total = Math.max(1, Math.trunc(Number(pdf.pages)) || 1);
    linhas.push(`  · ${umaLinha(pdf.name) || umaLinha(pdf.path)} (${total} ${total === 1 ? 'página' : 'páginas'}) — ${umaLinha(pdf.path)}`);
  }
  linhas.push('Leia com mesa_ler_pdf, página a página. O arquivo não está nesta mensagem.');
  return linhas.join('\n');
}

/**
 * O bloco do "Perguntar aqui" (`validPieceAsk` e `pieceAskBlock` da 1.5.3): a
 * peça, o passo e as linhas que o aluno viu em "Vai com a mensagem". O texto
 * do cabeçalho é o que o guia da peça ensina ao tutor e o que a conversa esconde.
 * @param {any} pedido o chip do composer, ou nada
 * @returns {string} vazio sem chip; formato fora do esperado é erro
 * @example blocoDePeca({pecaId: 'act-1', passo: 3, linhas: [['Linha', '2: x']]})
 *   // '\n\n[Peça na Mesa: act-1 · passo 3]\nLinha: 2: x'
 */
function blocoDePeca(pedido) {
  if (pedido === undefined || pedido === null) return '';
  const curta = (/** @type {unknown} */ valor, /** @type {number} */ max) => typeof valor === 'string'
    && valor.trim() !== '' && valor.length <= max && !/[\r\n]/.test(valor);
  const {pecaId, passo, linhas} = pedido;
  const certo = curta(pecaId, 68) && Number.isSafeInteger(passo) && passo > 0
    && Array.isArray(linhas) && linhas.length > 0 && linhas.length <= 12
    && linhas.every((linha) => Array.isArray(linha) && linha.length === 2 && curta(linha[0], 40) && curta(linha[1], 600));
  if (!certo) throw new Error(`Pergunta da peça inválida: ${JSON.stringify(pedido).slice(0, 200)}; esperado {pecaId, passo, linhas: [[nome, valor]]}.`);
  return `\n\n[Peça na Mesa: ${pecaId} · passo ${passo}]\n${linhas.map(([nome, valor]) => `${nome}: ${valor}`).join('\n')}`;
}

/**
 * As partes de arquivo do envio (`encodePromptImages` da 1.5.3): cada imagem
 * do renderer vira `{type:'file', mime, uri}` com o data URL de verdade.
 * A chave do serve real é `uri` (HTTP 400 "Missing key at files[0][uri]"
 * com `url`, medido na cópia isolada — xournal-e2e).
 * @param {any} payload @returns {Array<{type: string, mime: string, uri: string}>}
 */
function partesDeImagem(payload) {
  const imagens = Array.isArray(payload?.images) ? payload.images : [];
  /** @type {Array<{type: string, mime: string, uri: string}>} */
  const partes = [];
  for (const imagem of imagens) {
    const url = typeof imagem?.dataUrl === 'string' ? imagem.dataUrl : '';
    const casamento = /^data:([^;,]+);base64,/.exec(url);
    if (!casamento) continue;
    partes.push({type: 'file', mime: casamento[1], uri: url});
  }
  return partes;
}

/**
 * A pasta própria da conversa (`<runtime>/opencode-workspaces/<id do
 * descritor>`), criada pelo comando Rust no mesmo momento da fiel
 * (`prepareNative`/`prepareSide`, `tutor-engine-host.cjs:230,251`): o id é o
 * UUID do descritor (`record.id` da fiel). Devolve o caminho mandado em
 * `location.directory` do `POST /api/session`.
 * @param {(comando: string, args?: Record<string, unknown>) => Promise<any>} invoke
 * @param {string | {id?: string} | null | undefined} descricao id do descritor
 * @returns {Promise<string>}
 */
export async function pastaDaConversa(invoke, descricao) {
  const idRegistro = String(typeof descricao === 'string' ? descricao : descricao?.id || '');
  const pasta = await invoke('casca_tutor_pasta_conversa', {id: idRegistro});
  if (typeof pasta !== 'string' || !pasta) {
    throw Error(`pasta da conversa: recebido ${JSON.stringify(pasta)} do comando casca_tutor_pasta_conversa para o descritor ${JSON.stringify(idRegistro)}; esperado o caminho da pasta da conversa.`);
  }
  return pasta;
}

const LIMITE_PAGINAS_HISTORICO = 200;

/** Lista de mensagens de uma página (`messageList` fiel, `opencode-history.cjs:17-22`). */
function listaDaPaginaDoHistorico(/** @type {any} */ payload) {
  if (Array.isArray(payload)) return payload;
  const dados = payload && typeof payload === 'object' ? payload.data : null;
  return Array.isArray(dados) ? dados : [];
}

/** Próximo cursor da página (`nextCursor` fiel, `opencode-history.cjs:30-34`). */
function proximoCursorDaPagina(/** @type {any} */ payload) {
  const cursor = payload && typeof payload === 'object' ? payload.cursor : null;
  const proximo = cursor && typeof cursor === 'object' ? cursor.next : null;
  return typeof proximo === 'string' ? proximo : '';
}

/**
 * Todas as páginas de `GET /api/session/<id>/message` como `allMessages` fiel
 * (`opencode-history.cjs:154-167`): primeira página com `order=asc`, as
 * seguintes com `cursor.next`, até 200 páginas. Resposta não-ok para e devolve
 * o parcial já lido; exceção de transporte propaga; o teto devolve os itens
 * lidos sem marca de incompleto (a fiel não marca `historyComplete = false`).
 * @param {(metodo: string, rota: string, corpo?: unknown) => Promise<{status: number, payload: unknown}>} tutorHttp
 * @param {string} serverId
 * @returns {Promise<unknown[]>}
 */
export async function lerHistoricoPaginadoTutor(tutorHttp, serverId) {
  const itens = [];
  let consulta = new URLSearchParams({order: 'asc'}).toString();
  for (let pagina = 0; pagina < LIMITE_PAGINAS_HISTORICO; pagina += 1) {
    const resposta = await tutorHttp('GET', `/api/session/${encodeURIComponent(serverId)}/message?${consulta}`);
    if (resposta?.status !== 200) break;
    itens.push(...listaDaPaginaDoHistorico(resposta.payload));
    const proximo = proximoCursorDaPagina(resposta.payload);
    if (!proximo) break;
    consulta = new URLSearchParams({cursor: proximo}).toString();
  }
  return itens;
}

/**
 * Abre ou garante a conversa no `opencode serve`, como o `openSession` fiel
 * (`opencode-adapter.cjs:171-186`): cria a pasta própria (`pastaDaConversa`),
 * registra o MCP `mesa` na pasta antes do admit (quando `registrarMcp` é
 * função) e manda o `POST /api/session` — sem `id` na conversa nova, com o
 * `id` da sessão já aberta na retomada — validado por
 * `admitirSessaoDaResposta`, a dona única do contrato de admissão para
 * principal, lateral, legado e tinta. `antesDoPost` cobre a retomada adotada
 * que consulta o servidor antes (GET): quando a sessão já existe, não há POST.
 * @param {{invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   tutorHttp: (m: string, r: string, c?: unknown) => Promise<any>,
 *   idConversa: string | {id?: string} | null | undefined,
 *   sessaoAtual?: string, titulo?: string, pasta?: string,
 *   registrarMcp?: ((pasta: string) => Promise<any>) | null,
 *   antesDoPost?: ((sessaoAtual: string) => Promise<boolean>) | null,
 *   registrarReal?: (n: string, d: unknown) => void,
 *   registrarChamada?: (n: string, d: unknown) => void}} opcoes
 * @returns {Promise<{pasta: string, mcp: any, idSessao: string}>}
 */
export async function abrirConversaNoServe(opcoes) {
  const {invoke, tutorHttp, idConversa, sessaoAtual = '', titulo = tituloSessaoServidorTutor(),
    antesDoPost = null, registrarReal = () => {}, registrarChamada = () => {}} = opcoes;
  const registrarMcp = Object.hasOwn(opcoes, 'registrarMcp')
    ? opcoes.registrarMcp
    : (pasta) => registrarMcpMesaNaPasta({invoke, tutorHttp, pasta, registrarReal, registrarChamada});
  const pasta = typeof opcoes.pasta === 'string' && opcoes.pasta
    ? opcoes.pasta : await pastaDaConversa(invoke, idConversa);
  const mcp = typeof registrarMcp === 'function' ? await registrarMcp(pasta) : null;
  const idAtual = String(sessaoAtual || '');
  if (typeof antesDoPost === 'function' && await antesDoPost(idAtual)) {
    return {pasta, mcp, idSessao: idAtual};
  }
  const criada = await tutorHttp('POST', '/api/session', {
    ...(idAtual ? {id: idAtual} : {}), title: titulo, location: {directory: pasta},
    ...(opcoes.model ? {model: opcoes.model} : {}),
  });
  const idSessao = admitirSessaoDaResposta(criada, {sessaoAtual: idAtual, registrarChamada});
  return {pasta, mcp, idSessao};
}

/**
 * Tenta gravar no descritor o `ses_` pendente da conversa, já dentro da fila
 * dela (`atualizarConversaNaVez`): como `recordSessionId`
 * (`opencode-session-record.mts:42-60`), nunca sobrescreve um `ses_` já
 * gravado, esquece a pendência quando grava (ou quando o descritor já tem
 * `ses_`) e loga a falha uma vez por período pendente com a linha fiel, na
 * área `opencode`. Retorno `null` de `atualizarConversaNaVez` (descritor
 * ausente) mantém a pendência sem log, como o callback `null` fiel.
 * @param {{invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   sessoes: ReturnType<typeof criarLojaDeSessoes>,
 *   registrarLogFiel?: (area: string, level: string, mensagem: string) => void}} deps
 * @param {string} caminho @param {string} nome @param {string} idConversa
 * @param {string} idSessao @param {Record<string, any> | null} fallback
 * @returns {Promise<Record<string, any> | null>}
 */
async function gravarSessaoPendenteNaVez(deps, caminho, nome, idConversa, idSessao, fallback) {
  const {invoke, sessoes} = deps;
  const registrarLogFiel = deps.registrarLogFiel || (() => {});
  const pendente = sessaoPendenteDaConversa(nome);
  if (!pendente || pendente.id !== idSessao) return fallback || null;
  const atual = await sessoes.lerRegistro(caminho).catch(() => null);
  const retorno = (/** @type {Record<string, any> | null} */ base) => ({...(base || {}), id: idConversa, nativeSessionId: idSessao});
  if (!atual) return fallback ? retorno(fallback) : null;
  const gravado = typeof atual.nativeSessionId === 'string' && atual.nativeSessionId ? atual.nativeSessionId : '';
  if (gravado) {
    /* O descritor já tem `ses_`: jamais gravar o pendente por cima. */
    esquecerSessaoPendenteDaConversa(nome);
    return atual;
  }
  try {
    const atualizado = await atualizarConversaNaVez(invoke, nome, {nativeSessionId: idSessao});
    if (atualizado) {
      esquecerSessaoPendenteDaConversa(nome);
      return atualizado;
    }
    return retorno(atual);
  } catch (erro) {
    if (marcarFalhaDaSessaoPendenteDaConversa(nome, idSessao)) {
      registrarLogFiel('opencode', 'info', `id da sessão não gravado no descritor: ${erro?.message || erro}`);
    }
    return retorno(atual);
  }
}

/**
 * Ponto natural seguinte do aceite da entrega (`opencode-adapter.cjs:318`):
 * se a conversa tem `ses_` pendente, enfileira na conversa e tenta gravar de
 * novo, sem timer. Sem pendência não toca no descritor.
 * @param {{invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   sessoes: ReturnType<typeof criarLojaDeSessoes>,
 *   registrarLogFiel?: (area: string, level: string, mensagem: string) => void}} deps
 * @param {string} caminho
 * @returns {Promise<Record<string, any> | null>}
 */
async function tentarGravarSessaoPendenteDaConversa(deps, caminho) {
  let nome;
  try {
    nome = nomeDeConversaNativa(caminho);
  } catch {
    /* Caminho fora da loja nativa (ex.: token legado ou descritor ainda sem
       nome gerenciado): não há pendência sob essa chave e este ponto nunca
       pode derrubar um envio já aceito. Os erros de gravação abaixo seguem
       tratados onde acontecem. */
    return null;
  }
  if (!sessaoPendenteDaConversa(nome)) return null;
  return await naFilaDaConversa(nome, async () => {
    const pendente = sessaoPendenteDaConversa(nome);
    if (!pendente) return null;
    return await gravarSessaoPendenteNaVez(deps, caminho, nome, uuidDoCaminhoConversa(caminho), pendente.id, null);
  });
}

/**
 * Garante o `ses_` da conversa no servidor e grava no descritor uma vez, como
 * o `admitSession`/`onSessionId` fiéis (`opencode-adapter.cjs:191-211`,
 * `opencode-session-record.mts:16-60`): com `ses_` já gravado manda o `POST`
 * com o mesmo `id`; sem ele usa o `ses_` pendente em memória, se houver
 * (`opencode-adapter.cjs:151,204-210`: repetir o id devolve a mesma sessão,
 * sem cunhar outra vazia), ou manda sem `id`; valida a resposta com
 * `admitirSessaoDaResposta` (recusa marcada `err.opencode.sessionRefused` /
 * `otherSession`) e grava o id no descritor da conversa certa, dentro da
 * fila dela (`atualizarConversaNaVez`). Falha de gravação mantém o id
 * pendente e loga uma vez por período pendente.
 * @param {{invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   tutorHttp: (m: string, r: string, c?: unknown) => Promise<any>,
 *   sessoes: ReturnType<typeof criarLojaDeSessoes>,
 *   registrarChamada?: (n: string, d: unknown) => void,
 *   registrarReal?: (n: string, d: unknown) => void,
 *   registrarLogFiel?: (area: string, level: string, mensagem: string) => void}} deps
 * @param {string} caminho caminho absoluto do descritor da conversa
 * @param {Record<string, any>} registro descritor lido
 * @param {string} pasta pasta da conversa ('' recalcula pelo id do registro)
 * @param {{registrarMcp?: ((pasta: string) => Promise<any>) | null,
 *   antesDoPost?: ((sessaoAtual: string) => Promise<boolean>) | null,
 *   descritorSintetico?: boolean}} [opcoes]
 * @returns {Promise<Record<string, any>>}
 */
export async function admitirSessaoNoServidor(deps, caminho, registro, pasta, {registrarMcp = null, antesDoPost = null, descritorSintetico = false} = {}) {
  const {invoke, tutorHttp, sessoes} = deps;
  const registrarChamada = deps.registrarChamada || (() => {});
  const registrarReal = deps.registrarReal || (() => {});
  if (registro?.engine && registro.engine !== 'opencode') return registro;
  const nome = nomeDeConversaNativa(caminho);
  const idDaPasta = String(registro?.id || uuidDoCaminhoConversa(caminho));
  const pastaDaVez = typeof pasta === 'string' && pasta ? pasta : await pastaDaConversa(invoke, idDaPasta);
  /* O MCP é da pasta e tem prazo próprio (PUT + espera do handshake); fica
     fora da fila da conversa para não segurar as outras gravações dela. A
     ordem fiel é mantida: o MCP termina ANTES do GET/POST da sessão
     (`opencode-adapter.cjs:175-183`). */
  if (typeof registrarMcp === 'function') await registrarMcp(pastaDaVez);
  return await naFilaDaConversa(nome, async () => {
    const fresco = await sessoes.lerRegistro(caminho).catch(() => null);
    if (!fresco) {
      /* Descritor fora do disco: se era uma conversa existente que sumiu
         enquanto o MCP esperava, não admite nem grava em caminho removido.
         Esboço sintético de estado órfão segue o retrato recebido, como
         antes; descritor existente mas ilegível também cai no retrato. */
      const existe = typeof sessoes.existeNoDisco === 'function'
        ? await sessoes.existeNoDisco(caminho).catch(() => false)
        : false;
      if (!existe && !descritorSintetico) {
        esquecerSessaoPendenteDaConversa(nome);
        /* Sem conversa para admitir: falha como connect cancelado, antes do
           GET/POST e sem deixar o chamador gravar estado/descritor. */
        throw Object.assign(Error(mensagemTutor('tutor.error.cancelled')), {cancelled: true, notSent: true});
      }
    }
    const descritor = fresco || registro;
    const id = String(descritor?.id || uuidDoCaminhoConversa(caminho));
    if (idDaPasta && id !== idDaPasta) {
      /* O caminho agora guarda outra conversa: o id de uma sessão admitida
         na pasta original não pode ser gravado neste descritor. */
      return descritor;
    }
    const gravado = typeof descritor?.nativeSessionId === 'string' && descritor.nativeSessionId
      ? descritor.nativeSessionId : '';
    /* Já gravado: a pendência antiga não vale mais e nunca é sobrescrita. */
    if (gravado) esquecerSessaoPendenteDaConversa(nome);
    const pendente = gravado ? null : sessaoPendenteDaConversa(nome);
    const sessaoAtual = gravado || pendente?.id || '';
    const {idSessao} = await abrirConversaNoServe({
      invoke, tutorHttp, idConversa: id, sessaoAtual, pasta: pastaDaVez,
      registrarMcp: null,
      ...(typeof antesDoPost === 'function' ? {antesDoPost} : {}),
      registrarReal, registrarChamada,
    });
    if (gravado) return descritor;
    guardarSessaoPendenteDaConversa(nome, idSessao);
    return (await gravarSessaoPendenteNaVez(
      {invoke, sessoes, registrarLogFiel: deps.registrarLogFiel}, caminho, nome, id, idSessao, descritor)) || {...descritor, id, nativeSessionId: idSessao};
  });
}

const LIMITE_PADRAO_INSTRUCOES_BYTES = 7000;
const CHAVE_MESA_INSTRUCAO = /^mesa(?:\.\d+)?$/;

/** @param {unknown} resposta @returns {boolean} */
function instrucaoAceita(resposta) {
  const status = Number(/** @type {any} */ (resposta)?.status);
  return Number.isFinite(status) && status >= 200 && status < 300;
}

/**
 * Pedaços do prompt em até `maxBytes` UTF-8 (`chunksOf` fiel,
 * `opencode-instructions.cjs:21-34`); null se um caractere sozinho não cabe.
 * @param {unknown} texto @param {number} maxBytes
 * @returns {string[]|null}
 */
function fatiarInstrucaoEmBytes(texto, maxBytes) {
  const origem = String(texto || '');
  /** @type {string[]} */
  const partes = [];
  let resto = origem;
  while (resto) {
    let fim = resto.length;
    while (fim > 0 && tamanhoUtf8(resto.slice(0, fim)) > maxBytes) fim -= 1;
    if (!fim) return null;
    partes.push(resto.slice(0, fim));
    resto = resto.slice(fim);
  }
  return partes;
}

/**
 * Apaga entradas `mesa`/`mesa.N` que sobraram de uma publicação anterior
 * (`deleteStale` fiel, `opencode-instructions.cjs:60-73`).
 * @param {(m: string, r: string, c?: unknown) => Promise<any>} tutorHttp
 * @param {string} base rota `/instructions/entries` da sessão
 * @param {Set<string>} manter chaves da publicação atual
 */
async function apagarInstrucoesObsoletas(tutorHttp, base, manter) {
  const listada = await tutorHttp('GET', base).catch(() => null);
  const payload = listada?.payload;
  const data = instrucaoAceita(listada) && payload && typeof payload === 'object' && !Array.isArray(payload)
    && Array.isArray(payload.data) ? payload.data : [];
  for (const entrada of data) {
    const chave = String(entrada?.key || '');
    if (!CHAVE_MESA_INSTRUCAO.test(chave) || manter.has(chave)) continue;
    await tutorHttp('DELETE', `${base}/${encodeURIComponent(chave)}`).catch(() => {});
  }
}

/**
 * Publica o prompt no canal em fatias de até `limiteBytes`; em 413 refaz com
 * o `maxBytes` informado pelo servidor ou metade do teto atual
 * (`publishSessionInstructions` fiel, `opencode-instructions.cjs:85-103`).
 * @param {{tutorHttp: (m: string, r: string, c?: unknown) => Promise<any>, base: string, texto: string, limiteBytes: number}} opcoes
 * @returns {Promise<{publicou: boolean, entradas: number}>}
 */
async function publicarInstrucoesEmFatias({tutorHttp, base, texto, limiteBytes}) {
  const partes = fatiarInstrucaoEmBytes(texto, limiteBytes);
  if (!partes || !partes.length) return {publicou: false, entradas: 0};
  /** @type {string[]} */
  const chaves = [];
  for (let indice = 0; indice < partes.length; indice += 1) {
    const chave = indice === 0 ? 'mesa' : `mesa.${indice}`;
    const rota = `${base}/${encodeURIComponent(chave)}`;
    let resposta = await tutorHttp('PUT', rota, {value: partes[indice]}).catch(() => null);
    if (resposta?.status === 400) {
      resposta = await tutorHttp('PUT', rota, {value: {text: partes[indice]}}).catch(() => null);
    }
    if (resposta?.status === 413 && limiteBytes > 512) {
      const payload = resposta.payload;
      const informado = Number(payload && typeof payload === 'object' && !Array.isArray(payload) ? payload.maxBytes : 0);
      const proximo = informado >= 512 && informado < limiteBytes ? informado : Math.floor(limiteBytes / 2);
      return publicarInstrucoesEmFatias({tutorHttp, base, texto, limiteBytes: proximo});
    }
    if (!instrucaoAceita(resposta)) return {publicou: false, entradas: 0};
    chaves.push(chave);
  }
  await apagarInstrucoesObsoletas(tutorHttp, base, new Set(chaves));
  return {publicou: true, entradas: chaves.length};
}

/**
 * Publica o prompt do tutor no canal de instruções da sessão (`mesa`, `mesa.1`…),
 * espelho fiel de `publishSessionInstructions` (`opencode-instructions.cjs:85-103`):
 * fatias de até 7000 bytes UTF-8 em `PUT …/instructions/entries/<chave>` com
 * `{value: parte}` (e `{value:{text: parte}}` quando o servidor responde 400);
 * em 413 reduz o teto para o `maxBytes` informado ou metade até caber (`:93-97`);
 * ao final apaga entradas `mesa*` obsoletas (`deleteStale`, `:60-73,101`).
 * Devolve false quando o canal não existe/recusa; quem chama usa o prefixo marcado.
 * @param {{tutorHttp: (m: string, r: string, c?: unknown) => Promise<any>, serverId: string, texto: string, registrarReal?: (n: string, d: unknown) => void}} opcoes
 * @returns {Promise<boolean>}
 */
export async function publicarInstrucoesTutor({tutorHttp, serverId, texto, registrarReal = () => {}}) {
  const base = `/api/experimental/session/${encodeURIComponent(serverId)}/instructions/entries`;
  const publicou = await publicarInstrucoesEmFatias({tutorHttp, base, texto, limiteBytes: LIMITE_PADRAO_INSTRUCOES_BYTES});
  if (!publicou.publicou) return false;
  registrarReal('instrucoes', `prompt base publicado no canal de instruções (${publicou.entradas} entrada(s))`);
  return true;
}

/** Quanto a abertura de outra conversa espera pelo tutor. */
const ESPERA_ABRIR_MS = 1500;
/** @param {Promise<unknown>} subida @returns {Promise<boolean>} o tutor ligou dentro do prazo */
function ligouATempo(subida) {
  return new Promise((ok) => {
    const prazo = setTimeout(() => ok(false), ESPERA_ABRIR_MS);
    subida.then(() => ok(true), () => ok(false)).finally(() => clearTimeout(prazo));
  });
}

/**
 * Métodos `desk.*` do tutor fake (B.3) para espalhar no objeto do shim:
 * cada um só é real com o fake ligado; desligado, devolve o stub nomeado
 * do caminho B.1/B.2. O estado e o transporte moram no shim (dependências
 * por parâmetro); aqui ficam só os contratos com o renderer.
 * @param {{tutorLigado: () => boolean, registrarReal: (n: string, d: unknown) => void,
 *   registrarChamada: (n: string, d: unknown) => void, stubNomeado: (n: string) => any,
 *   registrarLogFiel?: (area: string, level: string, mensagem: string) => void,
 *   garantirTutor: () => Promise<void>, tutorHttp: (m: string, r: string, c?: unknown, timeoutMs?: number) => Promise<any>,
 *   lerCatalogoTutor: () => Promise<Array<Record<string, any>>>,
 *   selecaoCorrenteTutor: (m: Array<Record<string, any>>) => Promise<any>,
 *   definirSelecaoTutor: (selecao: string) => Promise<void>,
 *   niveisTutor: (m: Array<Record<string, any>>) => string[],
 *   estadoTutor: (m: Array<Record<string, any>>) => Record<string, unknown>,
 *   usoTutor: () => Promise<any>, metaTutor: (m: Array<Record<string, any>>) => Record<string, unknown> | Promise<Record<string, unknown>>,
 *   tradutorTutor: any, emitirParaRenderer: (evento: Record<string, unknown>) => void,
 *   estadoEnviosTutor?: {emCurso: number}, configurandoTutor?: () => boolean,
 *   dialogosPendentes?: Set<string>,
 *   estaEntregaIncerta?: () => boolean | Promise<boolean>, marcarEntregaIncerta?: () => void | Promise<void>,
 *   geracaoServe?: () => number,
 *   tutorReal?: () => boolean,
 *   invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   tutorBinario: () => string,
 *   instrucoesFatos?: () => Record<string, unknown>,
 *   sessaoAtualTutor: () => Promise<any>, trocarSessaoAtual: (descritor: any) => void,
 *   capasDeSessao?: (descritor: any) => any,
 *   registrarFalhaGravacao?: (origem: string, erro: unknown) => void,
 *   registrarGravacaoOk?: () => void,
 *   turnoRevisavel?: () => boolean,
 *   lembrarTurnoAluno?: (conversaId: string, texto: string, revisavel: boolean) => void,
 *   cursoDoPrompt?: () => string,
 *   registrarPromptAceito?: (prompt: {id: string, courseId: string, engine: string, model: string, attempt?: number, exercise?: string}) => Promise<void>,
 *   recusaRodada?: () => string | Promise<string>,
 *   iniciarEntrega?: () => void, novoPedidoAoQuadro?: () => void,
 *   autorizarPdfsChat?: (pdfs: any[]) => Promise<{pdfs: any[], ignorados: string[]}>,
 *   lerResume?: () => Promise<any>,
 *   idiomaUi?: () => string, idiomaTutor?: () => string,
 *   blocoDeMencoes?: any, xoppPermitido?: (caminho: string) => boolean,
 *   estudoDaConversa?: () => {idioma: string, course: string, exercise: string, draft: string, desligado: boolean},
 *   fatosExportacao?: () => {cursoId: string, cursoNome: string},
 *   capturarDisponivel?: () => boolean,
 *   ponteTutorSubida?: () => boolean,
 *   historicoCompleto?: (() => boolean) | boolean,
 *   markerizarHistorico?: (mensagens: any[], sessao: string) => Promise<any[]>,
 *   sincronizarHistoricoLateral?: () => Promise<void>,
 *   sessoes?: ReturnType<typeof criarLojaDeSessoes>,
 *   registrarInvalidadorConnect?: (fn: (motivo?: string, opcoes?: {estacionar?: boolean, silencioso?: boolean}) => void) => void,
 *   registrarHistoricoGuardado?: (fn: (caminho: string) => Promise<any[]>) => void,
 *   limparEscopoLegado?: () => void,
 *   aoPararPonte?: () => void,
 *   lerEstado?: () => Record<string, any>, aplicarEstado?: (patch: Record<string, any>) => void,
 *   gravarEstado?: (origem?: string) => Promise<any>, agora?: () => number}} deps a fiação do shim
 * @returns {Record<string, any>} métodos para o `deskReal`
 */
export function criarMetodosTutor(deps) {
  const {tutorLigado, registrarReal, registrarChamada, stubNomeado, garantirTutor, tutorHttp,
    lerCatalogoTutor, selecaoCorrenteTutor, definirSelecaoTutor, niveisTutor, estadoTutor, usoTutor, metaTutor,
    tradutorTutor, emitirParaRenderer, invoke} = deps;
  const registrarLogFiel = typeof deps.registrarLogFiel === 'function' ? deps.registrarLogFiel : () => {};
  const agora = typeof deps.agora === 'function' ? deps.agora : () => Date.now();
  /* Envios em voo (prompt e refazer): `_sending`/`_retrying` do serviço fiel
     (`service.cjs:280,399-406,435`) contam em `health.isRunning` e bloqueiam
     envio/controles. O objeto pode vir do shim-boot para compartilhar o
     contador entre módulos; sem ele, o módulo usa o seu. */
  const estadoEnvios = deps.estadoEnviosTutor || {emCurso: 0};
  const turnoPrincipal = deps.turnoPrincipal || criarTurnoPrincipal({invoke});
  /* Uma vaga global de connect, como `connecting`/`bridgeSeq` da fiel
     (`tutor-bridge-host.cjs:27,43-56,106,137`): dois connects sem troca no
     meio dividem a montagem; a navegação zera a vaga e avança a geração, e o
     `finally` da carga velha só limpa a vaga se ainda for a dela. */
  /** @type {Promise<any> | null} */
  let connectEmVoo = null;
  let connectSeq = 0;
  /** Tentativa do voo corrente (`attempt.cancelled` fiel de
   *  `tutor-session-ipc.cjs:48`): a marca de cancelamento mora no voo, não
   *  num motivo global que a navegação seguinte sobrescreveria. */
  /** @type {{cancelada: boolean, ponteObtida: boolean} | null} */
  let tentativaEmVoo = null;
  const erroConnectCancelado = () => Error(mensagemTutor('tutor.error.cancelled'));
  /* Condição de `parkBridge` fiel (`tutor-bridge-host.cjs:131-137`) com o
     estado que o porte tem: ponte OpenCode subida, sem connect em voo, sem
     turno/envio/compactação em curso. Só decide a LINHA do log; a parada do
     porte (vaga/geração/escopo de atividade) continua igual. */
  const ponteEstacionavel = () => {
    const subida = typeof deps.ponteTutorSubida === 'function' ? deps.ponteTutorSubida() === true : false;
    if (!subida) return false;
    if (connectEmVoo !== null) return false;
    if (estadoEnvios.emCurso > 0) return false;
    if (tradutorTutor.ocupado()) return false;
    if (typeof tradutorTutor.compactando === 'function' && tradutorTutor.compactando() === true) return false;
    return true;
  };
  /* Zera a vaga global e avança a geração (fiel `stopBridge`/`parkBridge`,
     `tutor-bridge-host.cjs:105-106,137`); só é chamada depois das guardas e
     validações de cada navegação, antes da primeira mudança de estado. */
  const invalidarConnect = (/** @type {string} */ motivo = 'motivo não informado', /** @type {{estacionar?: boolean, silencioso?: boolean}} */ opcoes = {}) => {
    if (opcoes.silencioso !== true) {
      const estacionada = opcoes.estacionar === true && ponteEstacionavel();
      /* tutor-bridge-host.cjs:105,136: toda parada/estacionamento da ponte vai ao log fiel. */
      try { registrarLogFiel('tutor', 'info', `Ponte do tutor ${estacionada ? 'estacionada' : 'parada'}: ${motivo}`); } catch { /* o log não pode impedir a parada */ }
    }
    connectSeq += 1;
    connectEmVoo = null;
    tentativaEmVoo = null;
    if (typeof deps.aoPararPonte === 'function') deps.aoPararPonte();
  };
  const limparEscopoLegado = () => {
    if (typeof deps.limparEscopoLegado === 'function') deps.limparEscopoLegado();
  };
  if (typeof deps.registrarInvalidadorConnect === 'function') {
    deps.registrarInvalidadorConnect(invalidarConnect);
  }
  if (typeof deps.registrarConsultaConnect === 'function') {
    deps.registrarConsultaConnect(() => connectEmVoo !== null);
  }
  /** @returns {Promise<Record<string, unknown>>} metadados da conversa (async: cards/descritor) */
  async function metaDaConversa(modelos) {
    if (typeof metaTutor !== 'function') return {};
    const meta = await metaTutor(modelos);
    return meta && typeof meta === 'object' ? meta : {};
  }
  /** @returns {Promise<Array<Record<string, any>>>} cartões públicos da sessão */
  async function cartoesDaSessao(descritor) {
    if (typeof deps.capasDeSessao !== 'function') return [];
    try {
      const lista = await deps.capasDeSessao(descritor);
      return Array.isArray(lista) ? lista : [];
    } catch { return []; }
  }
  const estadoPadrao = {courseId: 'curso-b1', activeCourseId: 'curso-b1', session: '', courseStates: {}};
  const dirCasca = typeof deps.dirCasca === 'function' ? deps.dirCasca : () => String(deps.dirCasca || '');
  const sessoes = deps.sessoes || criarLojaDeSessoes({
    invoke,
    dirCasca,
    lerEstado: typeof deps.lerEstado === 'function' ? deps.lerEstado : () => estadoPadrao,
    aplicarEstado: typeof deps.aplicarEstado === 'function' ? deps.aplicarEstado : (patch) => { Object.assign(estadoPadrao, patch); },
    gravarEstado: typeof deps.gravarEstado === 'function' ? deps.gravarEstado : async () => {},
    cursoAtual: () => String(deps.cursoDoPrompt?.()
      || (typeof deps.lerEstado === 'function' ? (deps.lerEstado()?.activeCourseId || deps.lerEstado()?.courseId) : '')
      || estadoPadrao.activeCourseId || estadoPadrao.courseId || 'curso-b1'),
    registrarChamada, registrarReal,
  });
  /* R1 (revisão geral B.11): o `resume` dos payloads de sessão é o mesmo
     registro do boot (`setResumeRecord(data.resume)` no renderer); sem a
     dependência, null como antes. */
  async function resumeDaSessao() {
    return typeof deps.lerResume === 'function' ? await deps.lerResume().catch(() => null) : null;
  }
  /** @type {{serverId: string, text: string, files: any[], modelo: string, messageId?: string} | null} */
  let ultimoTurno = null;
  /* O Parar vale do clique em Enviar até o fim do turno (`opencode-cancel.cjs`
     e `service.cjs:304-323`). `noAr`: o POST já saiu, então só o aceite diz se
     a mensagem foi escrita; antes disso o envio desiste sem mandar nada.
     `fechado`: o Parar já devolveu a janela; `avisado`: o fim já foi emitido. */
  /** @typedef {{cancelado: boolean, noAr: boolean, fechado: boolean, avisado: boolean,
   *   soltarVaga: () => void, acordar: () => void, fim: Promise<any>}} Envio */
  /** @type {Set<Envio>} */
  const envios = new Set();
  /** Envios parados antes de chegarem aqui, pelo `attemptId`. @type {Set<string>} */
  const paradosAntes = new Set();
  const envioParado = () => ({sent: false, retryable: true, cancelled: true, error: mensagemTutor('tutor.error.cancelled')});
  /** @template T @param {(envio: Envio) => Promise<T>} trabalho
   *  @param {() => any} [aoDesistir] o que a janela recebe se parar antes do POST @returns {Promise<T>} */
  function contandoEnvio(trabalho, aoDesistir = envioParado) {
    estadoEnvios.emCurso += 1;
    let ocupando = true;
    /** @type {(valor: any) => void} */
    let acordar = () => {};
    const parado = new Promise((resolver) => { acordar = resolver; });
    /** @type {Envio} */
    const envio = {
      cancelado: false, noAr: false, fechado: false, avisado: false, fim: Promise.resolve(),
      soltarVaga: () => { if (ocupando) { ocupando = false; estadoEnvios.emCurso -= 1; } },
      acordar: () => { if (!envio.noAr) acordar(aoDesistir()); },
    };
    envios.add(envio);
    const feito = trabalho(envio).finally(() => { envios.delete(envio); envio.soltarVaga(); });
    envio.fim = Promise.race([feito, parado]);
    return /** @type {Promise<any>} */ (envio.fim);
  }
  /** @param {string} serverId @returns {Promise<boolean>} o servidor confirmou */
  async function interromper(serverId) {
    const resposta = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/interrupt`, {}, 500).catch(() => null);
    return Boolean(resposta && resposta.status >= 200 && resposta.status < 300);
  }
  /** O aceite chegou depois do Parar: a mensagem foi escrita e está guardada,
   *  mas o turno não abre (`cancelledAcceptance`). @param {Envio} envio @param {string} serverId */
  async function fecharAceiteParado(envio, serverId) {
    tradutorTutor.recusar();
    if (!tradutorTutor.ocupado() && await interromper(serverId)) tradutorTutor.esperarEcoDoParar();
    await turnoPrincipal.aoEvento({type: 'agent_settled', cancelled: true});
    if (!envio.fechado && !envio.avisado) { envio.avisado = true; tradutorTutor.avisarParado(); }
    return {streaming: false};
  }
  /** Resultados de cartão em envio → a conversa dona. A marca é o próprio objeto, que só este módulo cria. @type {WeakMap<object, string>} */
  const resultadosDeCartao = new WeakMap();
  const {
    contextosEnviados, mcpRegistradoPorPasta, mcpIndisponivelPorPasta,
    mcpNotaPublicadaPorSessao, mcpEstadoSincronizadoPorSessao,
    modoInstrucoesPorSessao, prefixoArmadoPorSessao, promptPorSessao,
    guardarComTeto, adicionarComTeto, chaveDaGeracao,
  } = criarCachesDeSessaoTutor(() => deps.geracaoServe?.() ?? 0);
  const chaveMcpDaPasta = chaveDaGeracao;
  const chaveNotaDaSessao = chaveDaGeracao;
  function anotarMcpDaPasta(/** @type {string} */ pasta, /** @type {any} */ desfecho) {
    const chave = chaveMcpDaPasta(pasta);
    if (desfecho?.connected === true) {
      adicionarComTeto(mcpRegistradoPorPasta, chave);
      mcpIndisponivelPorPasta.delete(chave);
    } else {
      adicionarComTeto(mcpIndisponivelPorPasta, chave);
    }
    return desfecho;
  }
  const mcpIndisponivelNaPasta = (/** @type {string} */ pasta) => mcpIndisponivelPorPasta.has(chaveMcpDaPasta(pasta));
  /** Falha das ferramentas ou volta delas: a janela mostra e tira o aviso
   *  acima da caixa de mensagem (`tools-notice.mjs`). */
  function avisarFerramentas(/** @type {any} */ desfecho, /** @type {string} */ conversationId) {
    const evento = eventoDasFerramentas(desfecho, conversationId);
    if (evento && typeof emitirParaRenderer === 'function') emitirParaRenderer(evento);
  }
  async function registrarMcpNaPasta(/** @type {string} */ pasta, /** @type {boolean} */ notificar = true, /** @type {string} */ conversationId = '') {
    const desfecho = anotarMcpDaPasta(pasta, await registrarMcpMesaNaPasta({invoke, tutorHttp, pasta, idioma: deps.idiomaTutor?.(), registrarReal, registrarChamada, folgaNoEnvio: true}));
    if (notificar || desfecho?.connected === true) avisarFerramentas(desfecho, conversationId);
    return desfecho;
  }
  async function garantirMcpNaPasta(/** @type {string} */ pasta, /** @type {string} */ conversationId = '') {
    const eraIndisponivel = mcpIndisponivelNaPasta(pasta);
    const desfecho = anotarMcpDaPasta(pasta, await garantirMcpMesaNaPasta({invoke, tutorHttp, pasta, idioma: deps.idiomaTutor?.(), registrarReal, registrarChamada}));
    if (!eraIndisponivel || desfecho?.connected === true) avisarFerramentas(desfecho, conversationId);
    return desfecho;
  }

  /** O descritor público da sessão (os dois formatos que o renderer lê):
   *  nos payloads `sessions` ele espelha `courseSessions()` fiel, que não
   *  tem `title` — o rótulo do cabeçalho é só `label`. */
  function descritorPublico(descricao) {
    return sessaoPublica(descricao);
  }

  /** A linha do seletor de histórico: o `conversationList` fiel
   *  (`sidechat-store.cjs:243`) tem `title` = rótulo da sessão. */
  function descritorConversa(descricao) {
    return {...descritorPublico(descricao), title: descricao.label};
  }

  function descricaoPecaPublica(p) {
    return String(p?.description ?? p?.title ?? '').trim();
  }

  /** Erro de descritor nomeado no log (mesmo watchdog de nome do shim). */
  function registrarErroDescritor(id, erro) {
    registrarChamada('conversaGravar', `descritor da conversa ${String(id || '?')}: ${erro}`);
  }

  /** Ponto natural do aceite/fase da entrega (`opencode-adapter.cjs:318`):
   *  tenta de novo gravar o `ses_` pendente no descritor da conversa. */
  async function tentarGravarSessaoPendenteDoAceite(descricao) {
    const caminho = String(descricao?.path || '');
    if (!caminho) return null;
    return await tentarGravarSessaoPendenteDaConversa({invoke, sessoes, registrarLogFiel: deps.registrarLogFiel}, caminho);
  }

  /** Grava a fase de entrega no sidecar sem derrubar o envio (falha só loga). */
  async function registrarEntregaDoTurno(descricao, nomeConversa, id, status, registro = null) {
    try {
      await turnoPrincipal.registrarEntrega({
        nomeConversa, id, status, base: registro?.messages, importedPrefixLength: registro?.importedPrefixLength, preview: registro?.preview,
      });
    }
    catch (erro) { registrarErroDescritor(descricao.id, erro); }
    /* `delivery` fiel (`opencode-adapter.cjs:315-319`): depois de gravar a
       fase, tenta de novo o `ses_` pendente no descritor. */
    await tentarGravarSessaoPendenteDoAceite(descricao);
  }

  /** Grava o `onMessages` fiel só nos metadados que o descritor ainda não
   *  tem (`prepareNative`, `tutor-engine-host.cjs:232-235`): conversa não
   *  estabelecida com mensagens carimba `importedTranscript` e o prefixo. */
  async function prepararDescritorSessao(caminho, registro) {
    if (!registro) return registro;
    if (registro.importedTranscript || registro.nativeEstablished !== false
      || !Array.isArray(registro.messages) || !registro.messages.length) return registro;
    const patch = {
      importedTranscript: transcricaoImportada(registro.messages),
      importedPrefixLength: registro.messages.length,
    };
    try {
      const atualizado = await sessoes.atualizarDescritor(caminho, patch);
      return atualizado || {...registro, ...patch};
    } catch (erro) {
      registrarErroDescritor(registro.id, erro);
      return {...registro, ...patch};
    }
  }

  /** @param {string} caminho @param {Record<string, any> | null} registro */
  async function publicoDe(caminho, registro) {
    const info = await sessoes.infoDaSessao(caminho);
    return sessaoPublica({...info, ...(registro || {}), path: caminho});
  }

  /** Cria o descritor nativo novo (`createNativeConversation` +
   *  `onSessionId`/`admitSession` fiéis) e devolve a sessão pública já com o
   *  `nativeSessionId` gravado no descritor. */
  async function novaDescricao(extra = {}) {
    const curso = String(deps.cursoDoPrompt?.() || sessoes.cursoAtualId() || '');
    const sessao = await sessoes.novaSessao({cursoId: curso, engine: 'opencode', extra});
    const id = String(sessao.id || uuidDoCaminhoConversa(sessao.path));
    const modelo = String(extra?.model || (typeof sessao.model === 'string' ? sessao.model : ''));
    let nativeSessionId = `ses_local_${await sessoes.proximoNumeroLocal()}`;
    if (deps.tutorReal?.()) {
      /* A criação leva o modelo escolhido como ref `{providerID, id}`
         (`opencode-adapter.cjs:204-205`), igual ao `controls.ref()` fiel. */
      const corteModelo = modelo.indexOf('/');
      const refModelo = corteModelo > 0 && corteModelo < modelo.length - 1
        ? {providerID: modelo.slice(0, corteModelo), id: modelo.slice(corteModelo + 1), ...(extra?.effort ? {variant: String(extra.effort)} : {})} : null;
      const {idSessao} = await abrirConversaNoServe({
        invoke, tutorHttp, idConversa: id, sessaoAtual: '',
        ...(refModelo ? {model: refModelo} : {}),
        registrarMcp: (pasta) => registrarMcpNaPasta(pasta, true, String(sessao.path || `tutor/${id}`)), registrarReal, registrarChamada,
      });
      nativeSessionId = idSessao;
    }
    /* A falha da gravação deixa o `ses_` pendente em memória e loga uma vez
       como `adoptSession`/`recordSessionId` (`opencode-session-record.mts:16-60`);
       a próxima admissão reusa o mesmo id em vez de cunhar outra sessão vazia. */
    const nomeConversa = nomeDeConversaNativa(sessao.path);
    const gravado = await naFilaDaConversa(nomeConversa, async () => {
      guardarSessaoPendenteDaConversa(nomeConversa, nativeSessionId);
      return await gravarSessaoPendenteNaVez(
        {invoke, sessoes, registrarLogFiel: deps.registrarLogFiel}, sessao.path, nomeConversa, id, nativeSessionId, null);
    });
    const nativeFinal = typeof gravado?.nativeSessionId === 'string' && gravado.nativeSessionId
      ? gravado.nativeSessionId : nativeSessionId;
    return sessaoPublica({...sessao, id, nativeSessionId: nativeFinal});
  }

  /** Garante o `ses_` da conversa no servidor com o mesmo contrato do
   *  `admitSession` fiel (ver `admitirSessaoNoServidor` no topo deste módulo):
   *  descritor sem `ses_` deixa o servidor cunhar e o `onSessionId` grava no
   *  descritor uma vez. */
  async function admitirSessaoNoServidorDaConversa(caminho, registro, pasta, {registrarMcp, conversationId = '', notificarMcp = true, descritorSintetico = false}) {
    return await admitirSessaoNoServidor(
      {invoke, tutorHttp, sessoes, registrarChamada, registrarReal, registrarLogFiel: deps.registrarLogFiel},
      caminho, registro, pasta,
      {
        registrarMcp: registrarMcp ? (pastaDaVez) => registrarMcpNaPasta(pastaDaVez, notificarMcp, conversationId || caminho) : null,
        ...(descritorSintetico ? {descritorSintetico: true} : {}),
      },
    );
  }

  /** Garante a sessão corrente (estado -> descritor) no servidor e a devolve. */
  async function sessaoCorrenteCompleta(opcoes = {}) {
    const aindaAtual = typeof opcoes.aindaAtual === 'function' ? opcoes.aindaAtual : () => true;
    if (!aindaAtual()) throw erroConnectCancelado();
    const curso = String(deps.cursoDoPrompt?.() || sessoes.cursoAtualId() || '');
    const anteriorCaminho = sessoes.caminhoAtualDoCurso(curso);
    let caminho = anteriorCaminho;
    let registro = caminho ? await sessoes.lerRegistro(caminho, {recuperar: true}) : null;
    if (!aindaAtual()) throw erroConnectCancelado();
    let criadaAgora = false;
    let descritorSintetico = false;
    if (!registro && caminho && ehCaminhoDeConversaNativa(caminho)) {
      /* Estado já apontou para o descritor (boot/rotação de matéria); leitura
         sem handler (harness mínimo) não inventa outra conversa. */
      registro = {
        schemaVersion: 1, engine: 'opencode', id: uuidDoCaminhoConversa(caminho),
        nativeSessionId: null, nativeEstablished: false, courseId: curso,
        started: agora(), preview: '',
      };
      descritorSintetico = true;
    }
    if (!registro || registro.engine !== 'opencode') {
      const nova = await novaDescricao();
      if (!aindaAtual()) throw erroConnectCancelado();
      caminho = nova.path;
      criadaAgora = true;
      const lido = await sessoes.lerRegistro(caminho);
      if (!lido) descritorSintetico = true;
      registro = lido
        || {id: nova.id, nativeSessionId: nova.nativeSessionId, engine: 'opencode', courseId: curso,
          started: nova.started, preview: nova.preview};
      if (!aindaAtual()) throw erroConnectCancelado();
    }
    const id = String(registro.id || uuidDoCaminhoConversa(caminho));
    const pasta = await pastaDaConversa(invoke, id);
    if (!aindaAtual()) throw erroConnectCancelado();
    const criadaNoServe = criadaAgora && deps.tutorReal?.();
    if (!criadaNoServe) {
      const precisaRegistrar = opcoes?.registrarMcp === true || criadaAgora || !mcpRegistradoPorPasta.has(chaveMcpDaPasta(pasta));
      const notificarMcp = opcoes?.registrarMcp === true || criadaAgora || !mcpIndisponivelNaPasta(pasta);
      registro = await admitirSessaoNoServidorDaConversa(caminho, registro, pasta, {registrarMcp: precisaRegistrar, conversationId: caminho, notificarMcp, descritorSintetico});
      if (!aindaAtual()) throw erroConnectCancelado();
    }
    if (opcoes?.prepararNative === true) {
      registro = await prepararDescritorSessao(caminho, registro);
      if (!aindaAtual()) throw erroConnectCancelado();
    }
    const info = registro ? null : await sessoes.infoDaSessao(caminho);
    if (!aindaAtual()) throw erroConnectCancelado();
    const descricao = sessaoPublica({...(info || {}), ...registro, path: caminho});
    const atualEstado = sessoes.estado();
    const estadoCurso = sessoes.estadoDoCurso(curso);
    const listaAtual = await sessoes.listaDoCurso(curso, {sessaoAtual: caminho});
    if (!aindaAtual()) throw erroConnectCancelado();
    const listaSalva = estadoCurso.sessions.map((s) => ({path: s.path, started: s.started, preview: s.preview}));
    const precisaGravar = atualEstado.session !== caminho
      || estadoCurso.session !== caminho
      || JSON.stringify(listaSalva) !== JSON.stringify(listaAtual.map((s) => ({path: s.path, started: s.started, preview: s.preview})));
    const segueCorrente = aindaAtual() && sessoes.caminhoAtualDoCurso(curso) === anteriorCaminho;
    let lista = listaAtual;
    if (precisaGravar && segueCorrente) {
      lista = await sessoes.definirCorrenteDoCurso(curso, caminho, {
        gravar: true, origem: 'connect',
        lembrarAnterior: Boolean(anteriorCaminho && anteriorCaminho !== caminho && await sessoes.existeNoDisco(anteriorCaminho)),
        listaBase: listaAtual,
        registroAtual: registro,
      });
    } else if (!segueCorrente) {
      lista = await sessoes.listaDoCurso(curso);
    }
    if (segueCorrente) deps.trocarSessaoAtual(descritorPublico(descricao));
    return {loja: {sessions: lista}, descricao, pasta, registro};
  }

  /** As mensagens da conversa vindas do servidor (o resumo da compactação
   *  não entra: o `normalizeHistory` fiel pula o registro — B.11/B8#6) na
   *  projeção visível fiel (`visibleHistory`, `opencode-adapter.cjs:429-431`,
   *  `service.cjs:294-295`).
   *  Resposta não-ok vira o parcial de `allMessages`; exceção vira `[]`, como
   *  o `adapter.history().catch(() => [])` de `get_messages` (`service.cjs:294-295`). */
  async function historicoConvertido(serverId) {
    if (!serverId) return [];
    try {
      const convertido = converterHistoricoTutor({data: await lerHistoricoPaginadoTutor(tutorHttp, serverId)});
      return visibleHistory(convertido, promptPorSessao.get(chaveNotaDaSessao(serverId)) || '');
    } catch {
      return [];
    }
  }

  /** `adapter.historyComplete !== false` fiel (`service.cjs:295`): o adaptador OpenCode nunca marca `false`. */
  function historicoDaSessaoCompleto() {
    const completo = typeof deps.historicoCompleto === 'function' ? deps.historicoCompleto() : deps.historicoCompleto;
    return completo !== false;
  }

  /** `get_messages` fiel (service.cjs:294-295): servidor + marcadas; grava quando local vazio ou servidor completo maior/igual. */
  async function abrirHistoricoDaSessao(descricao, registro, aindaAtual = null, {lerServidor = true} = {}) {
    const brutas = lerServidor ? await historicoConvertido(String(descricao.nativeSessionId || '')) : [];
    const locais = Array.isArray(registro?.messages) ? registro.messages : [];
    const doServidor = reinserirPaginasMarcadas(brutas, locais);
    const substitui = doServidor.length > 0
      && (!locais.length || (historicoDaSessaoCompleto() && doServidor.length >= locais.length));
    let marcas = Array.isArray(registro?.turnMarks) ? registro.turnMarks : [];
    if (substitui && !sessoes.soLeitura && (!aindaAtual || aindaAtual())) {
      try {
        const atualizado = await atualizarConversaNativa(invoke, descricao.id, {
          messages: doServidor,
          importedPrefixLength: Number.isInteger(registro?.importedPrefixLength) ? registro.importedPrefixLength : 0,
          preview: previaDaConversaNativa(doServidor, typeof registro?.preview === 'string' ? registro.preview : ''),
        });
        if (atualizado) marcas = Array.isArray(atualizado.turnMarks) ? atualizado.turnMarks : [];
      } catch (erro) { registrarErroDescritor(descricao.id, erro); }
    }
    const resolvidas = await resolverMensagensDaConversa(invoke, nomeDeConversaNativa(descricao.id), substitui ? doServidor : locais);
    return {historico: await historicoParaTela(resolvidas, descricao), marcas};
  }

  /** A conversa como está no disco, pronta para a tela, sem falar com o OpenCode. */
  async function historicoGuardado(/** @type {string} */ caminho) {
    const registro = await sessoes.lerRegistro(caminho);
    if (!registro) return [];
    const {historico, marcas} = await abrirHistoricoDaSessao(sessaoPublica({...registro, path: caminho}), registro, null, {lerServidor: false});
    return injetarMarcasTurno(historico, marcas);
  }
  deps.registrarHistoricoGuardado?.(historicoGuardado);

  /** Resolve imagens da pergunta antiga como `resolveImageParts` fiel (data inline ou anexo; ausente omite). */
  async function resolverImagensDaPergunta(conteudo, descricao) {
    const idConversa = nomeDeConversaNativa(descricao.id).slice(0, -'.json'.length);
    const resolvidas = [];
    for (const parte of Array.isArray(conteudo) ? conteudo : []) {
      if (parte?.type !== 'image') continue;
      let dados = typeof parte.data === 'string' ? parte.data : '';
      const mimeType = typeof parte.mimeType === 'string' && parte.mimeType ? parte.mimeType : 'image/png';
      if (!dados && typeof parte.attachment === 'string' && parte.attachment) {
        const lido = await invoke('casca_legado_ler_base64', {relativo: `conversations/attachments/${idConversa}/${parte.attachment}`}).catch(() => null);
        if (typeof lido === 'string') dados = lido;
      }
      if (dados) resolvidas.push({type: 'image', data: dados, mimeType, ...(typeof parte.source === 'string' && parte.source ? {source: parte.source} : {})});
    }
    return resolvidas;
  }

  function imagensDosArquivosDaFala(arquivos) {
    return (Array.isArray(arquivos) ? arquivos : []).map((/** @type {any} */ arquivo) => {
      const c = /^data:([^;,]+);base64,(.+)$/.exec(typeof arquivo?.uri === 'string' ? arquivo.uri : '');
      return c ? {type: 'image', data: c[2], mimeType: c[1]} : null;
    }).filter(Boolean);
  }

  /* R8-followup: o payload de tela do connect/openSession leva as imagens
     markerizadas (#121 fiel: `screenMessages` do `pi-connect`), nunca a
     fonte convertida — carryFrom/export/retry seguem lendo a fonte cheia
     por `historicoConvertido`, como a fiel lê o descritor. Sem a
     dependência (harnesses antigos), o payload segue como antes. */
  async function historicoParaTela(mensagens, descricao) {
    return typeof deps.markerizarHistorico === 'function'
      ? await deps.markerizarHistorico(mensagens, descricao.path)
      : mensagens;
  }

  /** Monta o prompt do tutor com a nota do MCP quando ele não conectou (`tutorPrompt` fiel). */
  async function montarPromptTutor(serverId, pasta) {
    const fatos = typeof deps.instrucoesFatos === 'function' ? await deps.instrucoesFatos(serverId) : {};
    const base = await montarInstrucoesTutor({invoke, ...fatos});
    const idioma = typeof deps.idiomaTutor === 'function'
      ? deps.idiomaTutor()
      : (typeof deps.idiomaUi === 'function' ? deps.idiomaUi() : 'pt-BR');
    return comporPromptTutor(base, {mcpIndisponivel: mcpIndisponivelNaPasta(pasta), idioma});
  }

  /** Publica o prompt do tutor no canal de instruções da sessão (`mesa`, `mesa.1`…). */
  async function publicarInstrucoes(serverId, texto) {
    return publicarInstrucoesTutor({tutorHttp, serverId, texto, registrarReal});
  }

  /**
   * Sincroniza o prompt do tutor antes do envio, como o `publishTutorPrompt`
   * do adaptador fiel (`opencode-adapter.cjs:233-239`): publica quando a
   * sessão ainda não foi instruída ou quando a disponibilidade do MCP mudou.
   * Falha do canal devolve o prompt para o prefixo marcado do primeiro envio
   * (`:393-400`, `markTutorPrompt` em `tutor-prompt-text.mjs:40-42`); o
   * `prefixArmed` fiel arma uma vez e desarma na recusa.
   */
  async function sincronizarPromptTutor(descricao, pasta, serverId) {
    const chave = chaveNotaDaSessao(serverId);
    const indisponivel = mcpIndisponivelNaPasta(pasta);
    const modo = modoInstrucoesPorSessao.get(chave) || '';
    const sincronizado = modo === 'prefix' || mcpNotaPublicadaPorSessao.get(chave) === indisponivel;
    if (sincronizado && mcpEstadoSincronizadoPorSessao.get(chave) === indisponivel) {
      if (modo === 'prefix' && !prefixoArmadoPorSessao.has(chave)) return promptPorSessao.get(chave) || '';
      return '';
    }
    const texto = await montarPromptTutor(serverId, pasta);
    guardarComTeto(promptPorSessao, chave, texto);
    prefixoArmadoPorSessao.delete(chave);
    const publicou = await publicarInstrucoes(serverId, texto).catch(() => false);
    guardarComTeto(mcpEstadoSincronizadoPorSessao, chave, indisponivel);
    if (!publicou) {
      guardarComTeto(modoInstrucoesPorSessao, chave, 'prefix');
      return texto;
    }
    guardarComTeto(modoInstrucoesPorSessao, chave, 'channel');
    guardarComTeto(mcpNotaPublicadaPorSessao, chave, indisponivel);
    return '';
  }

  /** O `captureAvailable` dos payloads de connect/openSession/newSession:
   *  o mesmo do host fiel (`captureAvailable()` = janela ou Ambitus), nunca
   *  um false fixo — o connect-flight do renderer o lê e desligaria o
   *  Conferir logo após o connect. */
  function capturaDisponivelNaCarga() {
    return typeof deps.capturarDisponivel === 'function' && deps.capturarDisponivel() === true;
  }

  /** A carga completa de connect/openSession da sessão corrente. */
  async function cargaDaSessao(seq = null) {
    const aindaAtual = typeof seq === 'number' ? () => seq === connectSeq : null;
    const exigirAtual = () => { if (aindaAtual && !aindaAtual()) throw erroConnectCancelado(); };
    exigirAtual();
    const {loja, descricao, registro} = await sessaoCorrenteCompleta({
      registrarMcp: true, prepararNative: true,
      ...(aindaAtual ? {aindaAtual} : {}),
    });
    exigirAtual();
    const modelos = await lerCatalogoTutor();
    exigirAtual();
    await selecaoCorrenteTutor(modelos);
    exigirAtual();
    const {historico, marcas} = await abrirHistoricoDaSessao(descricao, registro, aindaAtual);
    exigirAtual();
    const mensagens = injetarMarcasTurno(historico, marcas);
    const cards = await cartoesDaSessao(descritorPublico(descricao));
    return {
      state: estadoTutor(modelos), models: modelos, levels: niveisTutor(modelos),
      session: descricao.path,
      sessions: loja.sessions.map(descritorPublico),
      messages: mensagens, cards, historyIdentity: await identidadeHistorico({session: descricao.path, messages: mensagens, cards}),
      captureAvailable: capturaDisponivelNaCarga(),
      contextUsage: await usoTutor(), resume: await resumeDaSessao(), pending: null, ...(await metaDaConversa(modelos)),
    };
  }

  return {
    /* Connect simultâneo (renderer + sonda/outro painel) compartilha o
       MESMO voo: duas cargas concorrentes liam a loja vazia e criavam duas
       sessões no serve, deixando S.currentSession (renderer) e
       sessaoAtualVar (eventos) com ids diferentes — todos os eventos do
       turno eram descartados por conversationId. Uma vaga só, como
       `connecting` fiel (`tutor-bridge-host.cjs:43-56`); a navegação zera a
       vaga e avança a geração (`stopBridge` :106, `parkBridge` :137) para a
       carga velha não escrever na conversa nova. */
    connect: () => {
      if (!tutorLigado()) {
        registrarChamada('connect', 'tutor desligado');
        return Promise.reject(new Error(TEXTO_OPENCODE_AUSENTE));
      }
      if (!connectEmVoo) {
        const seq = connectSeq;
        const cursoInicial = String(deps.cursoDoPrompt?.() || sessoes.cursoAtualId() || '');
        const sessaoInicial = sessoes.caminhoAtualDoCurso(cursoInicial);
        const exigirAtual = () => { if (seq !== connectSeq) throw erroConnectCancelado(); };
        /** @type {{cancelada: boolean, ponteObtida: boolean}} */
        const tentativa = {cancelada: false, ponteObtida: false};
        tentativaEmVoo = tentativa;
        const voo = (async () => {
          try {
            registrarReal('connect', 'sessão, modelos e medidor pelo OpenCode local');
            await turnoPrincipal.aguardar();
            await garantirTutor();
            exigirAtual();
            /* `b = await connect()` fiel (`tutor-session-ipc.cjs:56`): só
               depois de a ponte subir e a tentativa continuar atual é que
               `b` existe para distinguir "ponte trocada" de falha sem ponte. */
            tentativa.ponteObtida = true;
            registrarReal('onEvent', 'ouvintes do turno sobre o SSE do OpenCode');
            const carga = await cargaDaSessao(seq);
            exigirAtual();
            /* `pi-connect` fiel (`tutor-session-ipc.cjs:62-65`): o `get_messages`
               do lateral é acionado no connect do tutor, com a condição/erro de
               `service.cjs:294-295`; a leitura do lateral não toca o motor
               (`sidechat-manager.cjs:499-503`). */
            if (typeof deps.sincronizarHistoricoLateral === 'function') {
              await deps.sincronizarHistoricoLateral();
            }
            exigirAtual();
            return carga;
          } catch (erro) {
            /* tutor-session-ipc.cjs:94-98: toda falha/cancelamento do connect
               vai ao log fiel em `desk`, com a precedência e o motivo da
               tentativa (pessoa cancelou > sessão mudou > ponte trocada >
               falhou), e o erro traduzido pelo logText. */
            const sessaoMudou = sessoes.caminhoAtualDoCurso(cursoInicial) !== sessaoInicial;
            const why = tentativa.cancelada ? 'pessoa cancelou'
              : sessaoMudou ? 'sessão mudou durante a subida'
              : (tentativa.ponteObtida && seq !== connectSeq ? 'ponte trocada durante a subida' : '');
            const detalhe = textoLogTutorPtBr(erro && /** @type {any} */ (erro).message || erro);
            try {
              registrarLogFiel('desk', 'info', why
                ? `Chamada ao tutor descartada: ${why} (${detalhe}).`
                : `Chamada ao tutor falhou: ${detalhe}`);
            } catch { /* o log não pode falhar o tratador de erro */ }
            throw erro;
          }
        })().finally(() => {
          if (connectEmVoo === voo) {
            connectEmVoo = null;
            if (tentativaEmVoo === tentativa) tentativaEmVoo = null;
          }
        });
        connectEmVoo = voo;
      }
      return connectEmVoo;
    },
    connectCancel: async () => {
      if (!tutorLigado()) {
        registrarChamada('connectCancel', 'tutor desligado; sem tentativa em voo');
        return false;
      }
      if (!connectEmVoo) {
        registrarReal('connectCancel', 'sem subida em voo para cancelar no fake B.3');
        return false;
      }
      /* tutor-session-ipc.cjs:105-107: marca a tentativa em voo antes do
         stopBridge fiel (que grava a linha `tutor`). */
      if (tentativaEmVoo) tentativaEmVoo.cancelada = true;
      try { registrarLogFiel('desk', 'info', 'Chamada ao tutor cancelada pela pessoa.'); } catch { /* o log não pode falhar o tratador de erro */ }
      invalidarConnect('pessoa cancelou a chamada ao tutor');
      registrarReal('connectCancel', 'Chamada ao tutor cancelada pela pessoa.');
      return true;
    },
    prompt: async (/** @type {any} */ payload) => {
      /* `pi-prompt` fiel (`tutor-prompt-host.cjs:64-65`): as guardas vêm
         antes de qualquer validação ou contato com o tutor. */
      if (typeof deps.afirmarSemMutacao === 'function') deps.afirmarSemMutacao();
      if (typeof deps.afirmarSemNavegacao === 'function') deps.afirmarSemNavegacao();
      if (!tutorLigado()) {
        registrarChamada('prompt', 'tutor desligado');
        return {sent: false, retryable: true, error: TEXTO_OPENCODE_AUSENTE};
      }
      const donaDoCartao = payload && typeof payload === 'object' ? resultadosDeCartao.get(payload) : undefined;
      const outrosEnvios = estadoEnvios.emCurso > 0;
      /* A vaga é tomada antes de qualquer espera: uma troca de conversa pedida
         agora já encontra o envio em curso. */
      return contandoEnvio(async (envio) => {
      const incerta = typeof deps.estaEntregaIncerta === 'function' ? await deps.estaEntregaIncerta() === true : false;
      if (incerta && donaDoCartao !== undefined) return {sent: false, retryable: false, uncertain: true, notSent: true, error: mensagemTutor('tutor.uncertainDelivery')};
      if (incerta) return {sent: false, retryable: false, uncertain: true, notSent: true, error: mensagemTutor('err.send.uncertainBefore')};
      if (typeof payload?.attemptId === 'string' && paradosAntes.delete(payload.attemptId)) return envioParado();
      const configurando = typeof deps.configurandoTutor === 'function' && deps.configurandoTutor() === true;
      const turnoAberto = tradutorTutor.ocupado();
      const steering = payload?.steer === true && turnoAberto && !outrosEnvios && !configurando;
      /* `service.cjs:280,433-434` + `agentdelivery.core.js:canBegin/canSteer`:
         ocupado (`_sending`/`_retrying`/`_configuring`/turno aberto) recusa;
         steer só passa com turno aberto e nada nosso pendente. */
      if (configurando || outrosEnvios || (turnoAberto && !steering)) {
        return {sent: false, retryable: true, error: mensagemTutor('opencode.svc.busy')};
      }
      /* DECISÃO B.11 nº 28: espelho do `pi-prompt` fiel
         (`tutor-prompt-host.cjs`) — rodada travada recusa com o texto
         `exam.round.noHints` antes de qualquer contato com o tutor. */
      const recusaRodada = typeof deps.recusaRodada === 'function' ? await deps.recusaRodada() : '';
      if (recusaRodada && donaDoCartao !== undefined) return {sent: false, retryable: true, error: recusaRodada};
      if (recusaRodada) throw new Error(recusaRodada);
      deps.novoPedidoAoQuadro?.();
      /* `deliverPrompt` fiel: `deliveryEpoch` cresce antes do POST, não no aceite. */
      if (!steering && typeof deps.iniciarEntrega === 'function') deps.iniciarEntrega();
      /* Os fatos de passividade vão em todo resultado (aceito ou recusado),
         como o `attach` do `promptWithPassivity` fiel; sem fatos, sem campo.
         Como no `pi-prompt` fiel (`tutor-prompt-host.cjs:120,125,129`), são
         lidos antes do connect: a falha antes do POST também os leva. */
      const fatosPassividade = typeof deps.fatosPassividade === 'function'
        ? await deps.fatosPassividade(payload?.passivityRedo === true) : null;
      try {
        await garantirTutor();
      } catch (erro) {
        /* `tutor-prompt-host.cjs:176-177` fiel: falha do connect antes do POST
           devolve retryable true com a mensagem do erro, sem incerteza. */
        return {
          sent: false, retryable: true,
          error: /** @type {any} */ (erro)?.message || String(erro),
          ...(fatosPassividade ? {passivity: fatosPassividade} : {}),
        };
      }
      await turnoPrincipal.aguardar();
      /** @type {{loja: any, descricao: any, pasta: string, registro: any}} */
      let sessaoDaVez;
      try {
        sessaoDaVez = await sessaoCorrenteCompleta();
      } catch (erro) {
        /* `tutor-prompt-host.cjs:176-177` fiel: falha ao conectar/admitir a
           sessão antes do POST devolve retryable true com a mensagem do erro,
           sem incerteza (ex.: `POST /api/session` recusado = sessionRefused). */
        return {
          sent: false, retryable: true,
          error: /** @type {any} */ (erro)?.message || String(erro),
          ...(fatosPassividade ? {passivity: fatosPassividade} : {}),
        };
      }
      const {loja, descricao, pasta, registro} = sessaoDaVez;
      const serverId = String(descricao.nativeSessionId || '');
      /* B16: a conversa e o revisável do turno são capturados na entrega,
         como `studentSession`/`studentCourse` do `tutor-prompt-host.cjs:124`
         fiel — o aceite guarda a fala crua nesta conversa, não na que
         estiver aberta quando a resposta voltar. */
      const conversaDoTurno = String(descricao.path || '');
      /* O connect demora: a conversa pode ter mudado no meio (`wrongConversation` fiel). */
      if (donaDoCartao !== undefined && donaDoCartao !== conversaDoTurno) {
        return {sent: false, retryable: true, error: mensagemTutor('quiz.wrongConversation')};
      }
      const turnoRevisavel = typeof deps.turnoRevisavel === 'function' ? deps.turnoRevisavel() !== false : true;
      const courseId = deps.cursoDoPrompt?.() || '';
      /* MCP `mesa` conferido antes do envio na pasta da conversa (o
         `ensureMesaMcp` fiel) e prompt base no canal de instruções da
         sessão — os dois canais que a 1.5.3 abre antes de entregar. Falha
         de instrução cai no prefixo: o texto base vai na própria mensagem
         (a reserva do adaptador). */
      await garantirMcpNaPasta(pasta, String(descricao.path || ''));
      const prefixoInstrucoes = await sincronizarPromptTutor(descricao, pasta, serverId);
      /* O resultado do cartão não é fala do aluno: vai sem contexto de estudo e
         não conta como turno dele (`sendText` fiel, `tutor-prompt-host.cjs:138`). */
      const contextoAnterior = contextosEnviados.get(serverId) || '';
      const contexto = donaDoCartao !== undefined ? {bloco: '', chave: contextoAnterior}
        : contextoDaMensagem({
          payload, chaveAnterior: contextoAnterior, estudo: deps.estudoDaConversa?.(),
          avisos: await deps.avisosDeCitacao?.(conversaDoTurno, registro?.messages, deps.idiomaTutor?.()) || [],
        });
      /* R4: os PDFs da bandeja passam pelo `authorizePdfs` fiel antes do
         bloco — caminho não concedido nesta sessão recusa o envio (o
         erro sobe), concedido sumido fica no log e sai do bloco. Sem a
         dependência (harnesses antigos), o bloco vai como antes. */
      let pdfs = '';
      if (Array.isArray(payload?.pdfs) && payload.pdfs.length && typeof deps.autorizarPdfsChat === 'function') {
        const autorizados = await deps.autorizarPdfsChat(payload.pdfs);
        for (const ignorado of autorizados?.ignorados || []) registrarChamada('chatPdfAutorizar', String(ignorado));
        pdfs = blocoDePdfs({pdfs: autorizados?.pdfs || []});
      } else {
        pdfs = blocoDePdfs(payload);
      }
      const mencoes = payload?.mentions == null ? '' : deps.blocoDeMencoes(payload.mentions);
      const peca = blocoDePeca(payload?.pieceAsk);
      const cadernos = blocoDeCadernos(payload?.notebooks, {
        idioma: deps.idiomaTutor?.() || 'pt-BR', permitido: (caminho) => deps.xoppPermitido?.(caminho) === true, recusa: mensagemTutor,
      });
      const imagens = partesDeImagem(payload);
      const textoBase = typeof payload?.text === 'string' ? payload.text : '';
      const textoImagem = !textoBase.trim() && imagens.length ? 'Responda de acordo com a imagem que mandei.' : textoBase;
      /* Menções, peça e só então o contexto, como no `tutor-prompt-host.cjs:104-116`. */
      const textoPendente = [textoImagem, mencoes, peca,
        contexto.bloco ? `\n\n${contexto.bloco}` : '',
        pdfs ? `\n\n${pdfs}` : '', cadernos ? `\n\n${cadernos}` : ''].join('');
      const chaveDaSessao = chaveNotaDaSessao(serverId);
      if (prefixoInstrucoes) adicionarComTeto(prefixoArmadoPorSessao, chaveDaSessao);
      const texto = prefixoInstrucoes ? markTutorPrompt(prefixoInstrucoes, textoPendente) : textoPendente;
      registrarReal('prompt', `${texto.slice(0, 60)} [imagens=${imagens.length} refs=${contexto.bloco ? 1 : 0} pdfs=${pdfs ? 1 : 0}]`);
      const modelos = await lerCatalogoTutor().catch(() => []);
      const selecao = await selecaoCorrenteTutor(modelos).catch(() => null);
      /* O corpo do /prompt não leva `model` na 1.5.3 (`opencode-adapter.cjs:396`):
         o modelo vai por POST /api/session/<ses>/model
         (`opencode-adapter-controls.mts:178-181`) ou na criação
         (`opencode-adapter.cjs:204-205`); aqui ele é o do descritor da conversa
         (`tutor-prompt-host.cjs:125`). */
      const modelo = String(descricao.model || '')
        || (selecao?.provider && selecao?.id ? `${selecao.provider}/${selecao.id}` : '');
      const imagensDescritor = imagensDosArquivosDaFala(imagens);
      if (envio.cancelado) {
        if (prefixoInstrucoes) prefixoArmadoPorSessao.delete(chaveDaSessao);
        return envioParado();
      }
      envio.noAr = true;
      tradutorTutor.aguardarAceite();
      /** @type {Record<string, unknown>} */
      const corpo = {
        id: idDoFioDeMensagem(typeof payload?.attemptId === 'string' ? payload.attemptId : ''),
        text: texto, resume: true,
        ...(imagens.length ? {files: imagens} : {}),
        ...(steering ? {delivery: 'steer'} : {}),
      };
      const usuarioUuid = globalThis.crypto.randomUUID();
      const nomeConversa = nomeDeConversaNativa(descricao.id);
      let resposta;
      try {
        resposta = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/prompt`, corpo, 120000);
      } catch (erro) {
        tradutorTutor.recusar();
        if (prefixoInstrucoes) prefixoArmadoPorSessao.delete(chaveDaSessao);
        /* Envio já parado: o Parar não vira incerteza nem trava o próximo
           Enviar (`opencode-delivery.cjs:101-104`). */
        if (!envio.cancelado) await registrarEntregaDoTurno(descricao, nomeConversa, usuarioUuid, 'uncertain', registro);
        /* `tutor-prompt-host.cjs:182` fiel: falha de transporte resolve com a
           marca do catálogo e incerteza, não rejeita. */
        const motivo = /** @type {any} */ (erro);
        if (!envio.cancelado && motivo?.uncertain === true && typeof deps.marcarEntregaIncerta === 'function') await deps.marcarEntregaIncerta();
        return {
          sent: false, retryable: motivo?.notSent === true,
          error: motivo?.message || String(erro), uncertain: motivo?.notSent !== true,
          ...(fatosPassividade ? {passivity: fatosPassividade} : {}),
        };
      }
      const item = resposta.payload?.data ?? resposta.payload;
      const aceito = resposta.status === 200 && item && (item.type === 'user' || item.role === 'user');
      const desfecho = classificarRespostaHttp(aceito, resposta.status);
      if (desfecho !== 'aceita') {
        tradutorTutor.recusar();
        if (prefixoInstrucoes) prefixoArmadoPorSessao.delete(chaveDaSessao);
        await registrarEntregaDoTurno(descricao, nomeConversa, usuarioUuid, entregaPorStatusHttp(resposta.status), registro);
        if (desfecho === 'recusa') {
          return {
            sent: false, retryable: true, uncertain: false,
            error: mensagemTutor('err.opencode.refused', {action: 'opencode.action.prompt'}),
            ...(fatosPassividade ? {passivity: fatosPassividade} : {}),
          };
        }
        if (typeof deps.marcarEntregaIncerta === 'function') await deps.marcarEntregaIncerta();
        return {
          sent: false, retryable: false, uncertain: true,
          error: mensagemTutor('err.opencode.unconfirmed', {action: 'opencode.action.prompt'}),
          ...(fatosPassividade ? {passivity: fatosPassividade} : {}),
        };
      }
      guardarComTeto(contextosEnviados, serverId, contexto.chave);
      /* B16: aceite guardado na loja de turnos do aluno (o `onAccepted` fiel
         guarda `payload.text` cru, antes do contexto da Mesa; steer incluso,
         resultado de cartão fora — ele não passa por este prompt). */
      if (donaDoCartao === undefined) deps.lembrarTurnoAluno?.(conversaDoTurno, typeof payload?.text === 'string' ? payload.text : '', turnoRevisavel);
      const messageIdServidor = typeof item.id === 'string' ? item.id : '';
      ultimoTurno = {
        serverId, text: texto, files: imagens, modelo: String(modelo || ''),
        ...(messageIdServidor ? {messageId: messageIdServidor} : {}),
      };
      /* O runId interno é o attemptId do renderer (a Mesa casa o turno pelo
         runId); o id do fio (`corpo.id`) é só o que o servidor ordena — medido:
         com ele no lugar do attemptId, runId divergia (xournal-e2e). O
         `attemptId` só serve ao Parar (`service.cjs:427-440`); as estatísticas
         ganham `id: crypto.randomUUID()` novo a cada aceite
         (`tutor-prompt-host.cjs:125`), e o dedupe delas é por esse `id`
         (`statistics.cjs:277-279,407-408`). */
      const idInterno = typeof payload?.attemptId === 'string' && payload.attemptId
        ? payload.attemptId : String(item.id || corpo.id);
      const messageId = typeof item.id === 'string' ? item.id : '';
      const turnos = [...(Array.isArray(registro?.nativeTurns) ? registro.nativeTurns : []),
        {user: usuarioUuid, messageId}].slice(-LOJA_CONVERSA_MAX_TURNOS);
      const falaPendente = {role: 'user', content: [{type: 'text', text: textoPendente}, ...imagensDescritor], uuid: usuarioUuid, serverId: messageId};
      const persistencia = turnoPrincipal.aceitar({
        nomeConversa, id: usuarioUuid, fala: falaPendente, turnos,
        base: Array.isArray(registro?.messages) ? registro.messages : [],
        importedPrefixLength: Number.isInteger(registro?.importedPrefixLength) ? registro.importedPrefixLength : 0,
        preview: typeof registro?.preview === 'string' ? registro.preview : '',
        steer: steering,
      });
      let seguiuOMesmoTurno = false;
      const paradoNoAr = envio.cancelado;
      if (!paradoNoAr) {
        seguiuOMesmoTurno = steering && tradutorTutor.continuarTurno();
        if (steering && !seguiuOMesmoTurno) void turnoPrincipal.reabrir().catch(() => {});
        if (!seguiuOMesmoTurno) tradutorTutor.abrirTurno(idInterno, modelo);
      }
      try { await persistencia; } catch (erro) { registrarErroDescritor(descricao.id, erro); }
      /* Aceite comprovado: `delivery('accepted')` fiel grava o `ses_` pendente
         no descritor (`opencode-adapter.cjs:318`). */
      await tentarGravarSessaoPendenteDoAceite(descricao);
      if (deps.registrarPromptAceito && donaDoCartao === undefined) {
        const capturas = (Array.isArray(payload?.images) ? payload.images : [])
          .filter((/** @type {any} */ imagem) => imagem && typeof imagem === 'object' && Number(imagem.capturedAt) > 0);
        const exercise = capturas.map((/** @type {any} */ imagem) => imagem.exercise)
          .find((/** @type {any} */ valor) => typeof valor === 'string' && valor.trim());
        await deps.registrarPromptAceito({
          id: globalThis.crypto.randomUUID(), courseId, engine: 'opencode', model: String(modelo || ''),
          ...(capturas.length ? {attempt: 1, exercise} : {}),
        }).catch((erro) => registrarChamada('studyStatsPrompt', String(erro)));
      }
      if (paradoNoAr) return {...await fecharAceiteParado(envio, serverId), ...(fatosPassividade ? {passivity: fatosPassividade} : {})};
      if (seguiuOMesmoTurno && tradutorTutor.ocupado() && !envio.cancelado) {
        /* `steerNow` do adaptador: o envio com `delivery:'steer'` já entrou
           como mensagem do turno; o interrupt com resume é o "enviar agora". */
        tradutorTutor.esperarRetomada();
        const cortada = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/interrupt?resume=true`, {}, 500).catch(() => null);
        const dados = cortada?.payload?.data ?? cortada?.payload;
        if (!cortada || cortada.status < 200 || cortada.status >= 300 || dados?.interrupted === false) tradutorTutor.semRetomada();
      }
      return {streaming: true, ...(fatosPassividade ? {passivity: fatosPassividade} : {})};
      });
    },
    /**
     * O resultado do cartão na conversa dona dele, pelo mesmo envio do chat;
     * com o tutor respondendo, entra no turno em vez de esperar a fila.
     * @param {string} texto @param {string} conversa @returns {Promise<Record<string, any>>}
     */
    async enviarResultadoCartao(texto, conversa) {
      const payload = {text: texto, steer: tradutorTutor.ocupado(), attemptId: globalThis.crypto.randomUUID()};
      resultadosDeCartao.set(payload, conversa);
      const entregue = await this.prompt(payload);
      return entregue?.sent === false ? entregue : {sent: true, ...entregue};
    },
    health: async () => {
      if (!tutorLigado()) return stubNomeado('health')();
      const ocupado = tradutorTutor.ocupado();
      const compactando = typeof tradutorTutor.compactando === 'function' ? tradutorTutor.compactando() : false;
      const configurando = typeof deps.configurandoTutor === 'function' && deps.configurandoTutor() === true;
      const isRunning = estadoEnvios.emCurso > 0 || ocupado || compactando || configurando;
      registrarReal('health', `isRunning=${isRunning} isStreaming=${ocupado} isCompacting=${compactando} configurando=${configurando}`);
      const dormindo = typeof deps.tutorDormindo === 'function' && deps.tutorDormindo() === true;
      const modelos = dormindo
        ? (typeof deps.catalogoEmCache === 'function' ? deps.catalogoEmCache() : [])
        : await lerCatalogoTutor().catch(() => []);
      return {
        ok: true, isRunning, isStreaming: ocupado, isCompacting: compactando,
        pendingMessageCount: 0, contextUsage: await usoTutor(),
        ...(await metaDaConversa(modelos)),
      };
    },
    /** Sessões da conversa: biblioteca, nova conversa e retomada (B.3 nº 7). */
    conversations: async () => {
      if (!tutorLigado()) registrarReal('conversations', 'tutor desligado: lista local fiel');
      else registrarReal('conversations', 'lista da matéria na loja fiel');
      const curso = String(deps.cursoDoPrompt?.() || sessoes.cursoAtualId() || '');
      const lista = await sessoes.listaDoCurso(curso);
      return lista.map((sessao) => {
        const publica = descritorPublico(sessao);
        return {
          id: sessao.path,
          title: sessao.label,
          preview: String(sessao.preview || '').slice(0, 200),
          at: Number(sessao.started) || 0,
          engine: sessao.engine === 'claude' ? 'claude' : 'opencode',
          ...(sessao.origin ? {origin: sessao.origin} : {}),
          ...(typeof sessao.model === 'string' && sessao.model ? {model: sessao.model.slice(0, 120)} : {}),
          path: publica.path, label: publica.label, started: publica.started,
          nativeSessionId: publica.nativeSessionId,
        };
      });
    },
    newSession: async (/** @type {any} */ opcoes) => {
      /* O portão fiel (session-library-host.cjs:103): motor fora de
         `visibleEngines()` recusa nomeando o valor, nunca vira opencode
         em silêncio. No porte só 'opencode' é visível (fatia 19). */
      if (opcoes?.engine != null && opcoes.engine !== 'opencode') {
        throw new Error(
          `new-session: recebido engine ${JSON.stringify(opcoes.engine)}; esperado "opencode" ou null.`,
        );
      }
      const ligado = tutorLigado();
      /* D21: na 1.5.3 `new-session` cria/troca a conversa local mesmo sem
         OpenCode (`session-library-host.cjs:116-119`); a recusa nomeada só
         aparece no voo do `connect` chamado pelo renderer. */
      registrarReal('newSession', ligado
        ? 'sessão nova em conversations/ + estado'
        : 'tutor desligado: sessão nova local; a recusa do OpenCode vem no connect');
      await turnoPrincipal.aguardar();
      turnoPrincipal.reiniciarServico?.();
      if (ligado) await garantirTutor();
      const curso = String((opcoes && typeof opcoes === 'object' && typeof opcoes.cursoId === 'string' && opcoes.cursoId)
        || deps.cursoDoPrompt?.() || sessoes.cursoAtualId() || '');
      /* Alocar o caminho nativo de uma conversa Livre só cria o descritor
         (`newFreeNativePath`/`createNativeConversation` fiel): não troca a
         corrente nem a lista de nenhuma matéria. */
      if (opcoes && typeof opcoes === 'object' && opcoes.alocarCaminho === true) {
        const livre = await sessoes.novaSessao({cursoId: curso, engine: 'opencode'});
        return {session: livre.path};
      }
      /* Fiel `new-session` (`session-library-host.cjs:102-119`): validações
         acima; `persist(); stopBridge(...)` só então, antes de mudar a sessão. */
      invalidarConnect('nova conversa');
      limparEscopoLegado();
      const caminhoAnterior = sessoes.caminhoAtualDoCurso(curso);
      /** @type {Record<string, any>} */
      let extra = {};
      const carregarDe = opcoes && typeof opcoes === 'object' ? opcoes.carryFrom : undefined;
      const ehOrigemPiLegado = typeof carregarDe === 'string' && /(?:^|[\\/:])pi-\d+\.jsonl$/.test(carregarDe);
      if (typeof carregarDe === 'string' && carregarDe && !ehOrigemPiLegado) {
        const anteriorReg = caminhoAnterior ? await sessoes.lerRegistro(caminhoAnterior) : null;
        const mensagens = (Array.isArray(anteriorReg?.messages) && anteriorReg.messages.length)
          ? anteriorReg.messages
          : await historicoConvertido(String(anteriorReg?.nativeSessionId || '')).catch(() => []);
        const transcricao = mensagens
          .map((/** @type {any} */ m) => `[${m.role === 'user' ? 'aluno' : 'tutor'}] ${(m.content || []).filter((/** @type {any} */ p) => p.type === 'text').map((/** @type {any} */ p) => p.text).join(' ')}`)
          .filter((/** @type {any} */ linha) => !linha.endsWith('] '))
          .join('\n')
          .slice(-8000);
        if (transcricao) {
          const importedTranscript = `[Transcrição da conversa anterior]\n${transcricao}`;
          extra = {
            importedTranscript,
            origin: {session: carregarDe, engine: 'opencode'},
            handoff: {kind: 'digest', bytes: new TextEncoder().encode(importedTranscript).length, createdAt: agora()},
          };
        }
      }
      const modeloAtual = typeof deps.modeloPrincipal === 'function' ? await deps.modeloPrincipal() : null;
      if (typeof modeloAtual === 'string' && modeloAtual) {
        const esforco = (await selecaoCorrenteTutor([]).catch(() => null))?.effort;
        extra = {...extra, model: modeloAtual, ...(esforco ? {effort: esforco} : {})};
      }
      const descricao = await novaDescricao(extra);
      const lista = await sessoes.definirCorrenteDoCurso(curso, descricao.path, {
        gravar: true, origem: 'newSession', registroAtual: descricao,
      });
      deps.trocarSessaoAtual(descritorPublico(descricao));
      const rodadaId = opcoes && typeof opcoes === 'object' && typeof opcoes.roundExamId === 'string' ? opcoes.roundExamId : '';
      if (rodadaId && typeof deps.abrirRodadaProva === 'function') await deps.abrirRodadaProva(rodadaId);
      if (ligado && !deps.tutorReal?.()) {
        const pasta = await pastaDaConversa(invoke, descricao.id);
        await registrarMcpNaPasta(pasta, true, String(descricao.path || ''));
        await tutorHttp('POST', '/api/session', {
          id: descricao.nativeSessionId, title: tituloSessaoServidorTutor(), location: {directory: pasta},
        });
      }
      const modelos = ligado ? await lerCatalogoTutor().catch(() => []) : [];
      await selecaoCorrenteTutor(modelos).catch(() => null);
      return {
        state: estadoTutor(modelos), models: modelos, levels: niveisTutor(modelos),
        session: descricao.path, sessions: lista.map(descritorPublico),
        messages: [], cards: await cartoesDaSessao(descritorPublico(descricao)),
        captureAvailable: capturaDisponivelNaCarga(),
        contextUsage: ligado ? await usoTutor() : null, resume: await resumeDaSessao(), pending: null, ...(await metaDaConversa(modelos)),
      };
    },
    openSession: async (/** @type {any} */ arquivo) => {
      let ligado = tutorLigado();
      /* D21: na 1.5.3 `open-session` troca a corrente e devolve os dados
         locais mesmo sem OpenCode (`session-library-host.cjs:82-90`); o
         renderer só então chama `connect`, onde a recusa nomeada aparece. */
      registrarReal('openSession', ligado
        ? 'retomada: troca a sessão corrente e relê o histórico do servidor'
        : 'tutor desligado: troca local da sessão; a recusa do OpenCode vem no connect');
      await turnoPrincipal.aguardar();
      turnoPrincipal.reiniciarServico?.();
      /* Tutor que falha ou demora não segura a conversa: ela abre do disco, e o
         `connect` que o renderer chama em seguida espera por ele e mostra o erro. */
      if (ligado) ligado = await ligouATempo(garantirTutor());
      const curso = String(deps.cursoDoPrompt?.() || sessoes.cursoAtualId() || '');
      const alvoInformado = typeof arquivo === 'string' ? arquivo : '';
      let alvo = alvoInformado;
      if (/^tutor\/[0-9a-f-]{36}$/.test(alvo)) {
        alvo = caminhoDoDescritorConversa(dirCasca(), alvo.slice('tutor/'.length), 'opencode');
      }
      const lista = await sessoes.listaDoCurso(curso);
      const encontrada = lista.find((/** @type {any} */ s) => s.path === alvo || s.id === alvo || s.nativeSessionId === alvo);
      if (!encontrada) throw Error(mensagemTutor('err.session.notFound'));
      const caminho = String(encontrada.path);
      let registro = null;
      try {
        registro = await sessoes.lerRegistro(caminho, {recuperar: true, propagarErro: true});
      } catch (erro) {
        if (erro && /** @type {any} */ (erro).code === 'CLAUDE_DESCRIPTOR_INVALID') throw Error(mensagemTutor('err.opencode.badSession'));
        registro = null;
      }
      if (!registro) {
        throw Error(mensagemTutor(await sessoes.existeNoDisco(caminho) ? 'err.opencode.badSession' : 'err.session.fileGone'));
      }
      /* Fiel `open-session` (`session-library-host.cjs:82-90`): valida alvo,
         existência e descritor; `stopBridge` só depois, antes de mudar a sessão. */
      invalidarConnect('abrir conversa da matéria');
      limparEscopoLegado();
      if (ligado) {
        const id = String(registro.id || uuidDoCaminhoConversa(caminho));
        const pasta = await pastaDaConversa(invoke, id);
        await registrarMcpNaPasta(pasta, true, caminho);
        registro = await admitirSessaoNoServidorDaConversa(caminho, registro, pasta, {registrarMcp: false});
      }
      const listaComCorrente = await sessoes.definirCorrenteDoCurso(curso, caminho, {
        gravar: true, origem: 'openSession', listaBase: lista, registroAtual: registro,
      });
      const descricao = sessaoPublica({...encontrada, ...registro, path: caminho});
      deps.trocarSessaoAtual(descritorPublico(descricao));
      const modelos = ligado ? await lerCatalogoTutor().catch(() => []) : [];
      await selecaoCorrenteTutor(modelos).catch(() => null);
      const {historico, marcas} = await abrirHistoricoDaSessao(descricao, registro, null, {lerServidor: ligado});
      const mensagens = injetarMarcasTurno(historico, marcas);
      const cards = await cartoesDaSessao(descritorPublico(descricao));
      const listaAtualizada = ligado
        ? await sessoes.atualizarItemNaLista(listaComCorrente, caminho)
        : listaComCorrente;
      return {
        state: estadoTutor(modelos), models: modelos, levels: niveisTutor(modelos),
        session: descricao.path, sessions: listaAtualizada.map(descritorPublico),
        messages: mensagens, cards, historyIdentity: await identidadeHistorico({session: descricao.path, messages: mensagens, cards}),
        captureAvailable: capturaDisponivelNaCarga(),
        contextUsage: ligado ? await usoTutor() : null, resume: await resumeDaSessao(), pending: null, ...(await metaDaConversa(modelos)),
      };
    },
    exportChat: async () => {
      if (!tutorLigado()) {
        registrarChamada('exportChat', 'tutor desligado; sem registro local de conversa no porte');
        throw new Error(TEXTO_SEM_REGISTRO_SESSAO);
      }
      registrarReal('exportChat', 'conversa exportada pelo diálogo de salvar (casca_exportar_chat)');
      const rotulos = rotulosDeExportacao(typeof deps.idiomaUi === 'function' ? deps.idiomaUi() : 'pt-BR');
      /* Sem sessão corrente não há registro para exportar — o erro fiel
         dos motores nativos (`err.opencode.recordMissing`); exportar
         nunca cria sessão (o `sessaoCorrenteCompleta` criaria uma vazia
         e fingiria sucesso com o cabeçalho). A corrente é a do estado
         (`estado.json` `session`), igual ao `live.session` fiel. */
      const cursoExport = String(deps.cursoDoPrompt?.() || sessoes.cursoAtualId() || '');
      const caminhoAtual = sessoes.caminhoAtualDoCurso(cursoExport);
      if (!caminhoAtual) {
        registrarReal('exportChat', 'estado sem sessão corrente');
        throw Error(rotulos.registroIndisponivel);
      }
      try { await turnoPrincipal.flush(); }
      catch (erro) { registrarChamada('turnoPrincipal', `flush antes do export: ${erro}`); }
      /* A fiel exporta do descritor nativo, nunca do servidor
         (`chat-export-host.cjs:56-65`): com a ponte viva lê o descritor pelo
         `readNativeConversation` (ausente/corrompido → null → recordMissing);
         sem ponte, usa `recoverNativeConversation` (ausente → null →
         recordMissing; corrompido → erro do descritor inválido). */
      const ponteViva = typeof deps.ponteTutorSubida === 'function' ? deps.ponteTutorSubida() !== false : true;
      const lido = ponteViva
        ? await lerConversaNativa(invoke, caminhoAtual)
        : await recuperarConversaNativa(invoke, caminhoAtual);
      if (!lido) {
        registrarReal('exportChat', `descritor ausente ou ilegível: ${String(caminhoAtual || '')}`);
        throw Error(rotulos.registroIndisponivel);
      }
      const idConversa = String(lido.id || uuidDoCaminhoConversa(caminhoAtual));
      const motorConversa = String(lido.engine || 'opencode');
      const nomeConversa = nomeDeConversaNativa(`${motorConversa}-${idConversa}.json`);
      const mensagens = await resolverMensagensDaConversa(
        invoke, nomeConversa, Array.isArray(lido.messages) ? lido.messages : []);
      const fatos = typeof deps.fatosExportacao === 'function' ? deps.fatosExportacao() : {cursoId: '', cursoNome: ''};
      const cursoNome = String(fatos.cursoNome || '') || String(fatos.cursoId || '') || rotulos.fallbackCourse;
      const agora = new Date();
      const corpo = corpoMarkdownExportacao({
        cursoNome, motor: motorConversa, mensagens,
        marcasTurno: Array.isArray(lido.turnMarks) ? lido.turnMarks : [], rotulos, agora,
      });
      const nome = nomeArquivoExportacao(cursoNome, agora, rotulos);
      const resultado = await invoke('casca_exportar_chat', {nome, texto: corpo});
      return resultado?.saved ? {saved: true, file: String(resultado.file || '')} : {saved: false};
    },
    /* O Caderno em texto para o Anki: a mesma janela de salvar, com nome `.txt`. */
    reviewExport: async (/** @type {{name: string, text: string}} */ {name, text}) => {
      registrarReal('reviewExport', 'Caderno exportado pelo diálogo de salvar (casca_exportar_chat)');
      const resultado = await invoke('casca_exportar_chat', {nome: name, texto: text});
      return resultado?.saved ? {saved: true, file: String(resultado.file || '')} : {saved: false};
    },
    opencodeStatus: async () => {
      if (!tutorLigado()) return stubNomeado('opencodeStatus')();
      registrarReal('opencodeStatus', 'sem chave guardada no isolamento B.3');
      const modelos = await lerCatalogoTutor().catch(() => []);
      const atual = await selecaoCorrenteTutor(modelos).catch(() => null);
      return {
        saved: false, masked: '',
        authFile: {exists: false, display: '~/.local/share/opencode/auth.json'},
        model: atual?.id || '', paidConfirmed: false, consoleUrl: 'https://opencode.ai/auth',
      };
    },
    opencodeProviders: async () => {
      if (!tutorLigado()) return stubNomeado('opencodeProviders')();
      registrarReal('opencodeProviders', 'GET /api/integration do fake');
      const binario = deps.tutorBinario();
      const platform = typeof deps.plataforma === 'function' ? deps.plataforma() : 'darwin';
      try {
        const resposta = await tutorHttp('GET', '/api/integration', undefined, 15000);
        if (resposta.status !== 200) throw Error(`HTTP ${resposta.status}`);
        return {state: 'ready', ...providerView(resposta.payload), binary: binario, platform};
      } catch {
        return {state: 'unreachable', providers: [], others: [], binary: binario, platform};
      }
    },
    tutorWarm: async () => {
      if (!tutorLigado()) return stubNomeado('tutorWarm')();
      registrarReal('tutorWarm', 'aquecimento de PDF fora do recorte B.3');
      return {warmed: true};
    },
    abort: async (/** @type {any} */ attemptId) => {
      if (!tutorLigado()) return stubNomeado('abort')();
      registrarReal('abort', 'POST interrupt (o cancelamento do renderer limpa pedidos pendentes)');
      const emVoo = [...envios];
      if (typeof attemptId === 'string' && attemptId) {
        paradosAntes.add(attemptId);
        while (paradosAntes.size > 32) paradosAntes.delete(/** @type {string} */ (paradosAntes.values().next().value));
      }
      for (const envio of emVoo) { envio.cancelado = true; envio.acordar(); }
      /* Só uma folga pelo aceite (`CANCEL_GRACE_MS`): o servidor mudo não prende
         o Parar; o aceite tardio é interrompido em `fecharAceiteParado`. */
      if (emVoo.length) await Promise.race([Promise.allSettled(emVoo.map((envio) => envio.fim)), new Promise((r) => setTimeout(r, 250))]);
      let encerrou = false;
      if (tradutorTutor.ocupado()) {
        const atual = await deps.sessaoAtualTutor().catch(() => null);
        const serverId = atual?.nativeSessionId || ultimoTurno?.serverId || '';
        const confirmou = serverId ? await interromper(serverId) : false;
        if (tradutorTutor.ocupado()) {
          if (confirmou) tradutorTutor.esperarEcoDoParar();
          tradutorTutor.parar();
        }
        encerrou = true;
      }
      if (!encerrou && emVoo.length && !emVoo.some((envio) => envio.avisado)) { tradutorTutor.avisarParado(); encerrou = true; }
      for (const envio of emVoo) { envio.fechado = true; envio.avisado ||= encerrou; envio.soltarVaga(); }
      return undefined;
    },
    commands: async () => {
      if (!tutorLigado()) return stubNomeado('commands')();
      registrarReal('commands', 'GET /api/command do fake');
      try {
        const resposta = await tutorHttp('GET', '/api/command');
        const lista = Array.isArray(resposta.payload?.data) ? resposta.payload.data : [];
        return lista.slice(0, 100).map((c) => ({
          name: String(c?.name || '').slice(0, 60),
          description: String(c?.description || '').slice(0, 200),
          argumentHint: String(c?.argumentHint || c?.argument_hint || '').slice(0, 60),
        })).filter((c) => c.name);
      } catch {
        return [];
      }
    },
    /** "Tentar de novo" do aviso: religa as ferramentas da conversa aberta. */
    tutorToolsRetry: async () => {
      if (!tutorLigado()) return {ok: false};
      const {descricao, pasta} = await sessaoCorrenteCompleta();
      const desfecho = await garantirMcpNaPasta(pasta, String(descricao.path || ''));
      return {ok: desfecho?.connected === true};
    },
    compact: async (/** @type {any} */ _instrucoes) => {
      if (!tutorLigado()) return stubNomeado('compact')();
      registrarReal('compact', 'POST compact do fake; o resumo resolve pela espera do SSE (compaction.ended)');
      await garantirTutor();
      if (tradutorTutor.compactacaoEmEspera()) {
        throw Object.assign(Error(MSG_COMPACTACAO_OCUPADA), {notSent: true});
      }
      const espera = tradutorTutor.aguardarCompactacao();
      void espera.catch(() => {});
      let resposta;
      try {
        const {descricao} = await sessaoCorrenteCompleta();
        resposta = await tutorHttp('POST', `/api/session/${encodeURIComponent(String(descricao.nativeSessionId || ''))}/compact`, {
          id: idDoFioDeMensagem(), delivery: 'steer',
        });
      } catch (erro) {
        tradutorTutor.abandonarCompactacao();
        throw erro;
      }
      const item = resposta?.payload?.data ?? resposta?.payload;
      if (resposta?.status !== 200 || item?.type !== 'compaction') {
        tradutorTutor.abandonarCompactacao();
        if (classificarRespostaHttp(false, resposta?.status) === 'recusa') {
          throw Object.assign(Error(MSG_COMPACTACAO_RECUSADA), {notSent: true, status: resposta?.status});
        }
        throw Object.assign(Error(MSG_COMPACTACAO_INCONFIRMADA), {uncertain: true, notSent: false, status: resposta?.status});
      }
      /* `settledResult` fiel (`opencode-compaction.cjs:113-119`): o waiter do
         tradutor já armou o timeout de 240000 ms no `begin()` antes do POST;
         fim, timeout e abandon devolvem o resumo parcial, e o `pi-compact`
         entrega `{summary: slice(0,300), tokensBefore: 0}`
         (`tutor-session-ipc.cjs:137-139`). B.11 (B8#6): na 1.5.3 o resumo
         não vira bolha — o renderer só recebe o fim pelo toast. */
      const resumo = await espera;
      return {summary: String(resumo || '').slice(0, 300), tokensBefore: 0};
    },
    respond: async (/** @type {any} */ pedido) => {
      if (!tutorLigado()) return stubNomeado('respond')(pedido);
      const id = typeof pedido?.id === 'string' ? pedido.id : '';
      const pendentes = deps.dialogosPendentes instanceof Set ? deps.dialogosPendentes : new Set();
      /* `tutor-session-ipc.cjs:177-179` fiel: sem id ou fora de
         `pendingDialogs`, recusa com `err.dialog.noPending` e o recebido em
         notação curta (`src/error-detail.mjs:30-50`). O OpenCode auto-recusa
         permissão (`opencode-adapter.cjs:292,301-310`) e nunca emite
         `extension_ui_request` (`tutor-bridge-host.cjs:80-81`): o conjunto
         fica vazio. */
      if (!id || !pendentes.has(id)) {
        throw Error(mensagemTutor('err.dialog.noPending', {received: descreverRecebidoFiel(pedido?.id)}));
      }
      /* O canal de resposta é real (`POST .../permission/:id/reply`): o
         `confirmed` aprova uma vez, o cancelamento recusa — o mesmo corpo
         que a recusa automática da permissão usa. Diálogo de permissão não
         abre na 1.5.3 (DECISÃO B.8 nº 2); este caminho serve aos diálogos
         `select/confirm/input/editor` que o renderer mostre. */
      registrarReal('respond', `resposta ${pedido?.id || '?'} ao servidor`);
      const atual = await deps.sessaoAtualTutor().catch(() => null);
      const serverId = atual?.nativeSessionId || ultimoTurno?.serverId || '';
      if (!serverId) return undefined;
      const decisao = pedido.cancelled === true ? 'reject' : 'once';
      const aceitaResposta = (/** @type {any} */ resposta) => Boolean(resposta && resposta.status < 400);
      let resposta = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/permission/${encodeURIComponent(id)}/reply`, {decision: decisao}).catch(() => null);
      /* Reenvio com `{reply}` só em HTTP 400, como `refusePermission` fiel
         (`opencode-adapter.cjs:306-308`: `{reply:'reject'}`). */
      if (resposta?.status === 400) {
        resposta = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/permission/${encodeURIComponent(id)}/reply`, {reply: decisao === 'reject' ? 'reject' : 'allow'}).catch(() => null);
      }
      /* `tutor-session-ipc.cjs:185-186` fiel: resposta recusada no motor nativo
         mantém o id pendente; o aceite apaga. */
      if (classificarRespostaHttp(aceitaResposta(resposta), resposta?.status) !== 'aceita') {
        throw Error(mensagemTutor('err.dialog.notAccepted'));
      }
      pendentes.delete(id);
      return {ok: true};
    },
    retryLastTurn: () => contandoEnvio(async (envio) => {
      if (!tutorLigado()) return stubNomeado('retryLastTurn')();
      registrarReal('retryLastTurn', 'revert do host: stage no servidor e reenvio da mesma mensagem');
      await turnoPrincipal.aguardar();
      /* `service.cjs:30-33,384` fiel: `capabilities(engine).retryLastTurn`
         só existe no OpenCode; motor legado recusa antes de qualquer escrita. */
      const sessaoAtualMotor = typeof deps.sessaoAtualTutor === 'function'
        ? await deps.sessaoAtualTutor().catch(() => null) : null;
      const cursoMotor = String(deps.cursoDoPrompt?.() || sessoes.cursoAtualId() || '');
      const caminhoMotor = sessoes.caminhoAtualDoCurso(cursoMotor);
      const registroMotor = caminhoMotor ? await sessoes.lerRegistro(caminhoMotor).catch(() => null) : null;
      const motorAtual = String(registroMotor?.engine || sessaoAtualMotor?.engine || 'opencode');
      if (motorAtual !== 'opencode') return {refused: true, code: 'RETRY_UNSUPPORTED'};
      await garantirTutor();
      /* `service.cjs:382-394` fiel: ocupado (`_busy()` inclui envio/refazer
         em curso, turno aberto e `_configuring`) recusa antes de qualquer
         escrita; depois a incerteza; depois a falta de turno/id/texto. */
      const ocupado = estadoEnvios.emCurso > 1
        || tradutorTutor.ocupado()
        || (typeof deps.configurandoTutor === 'function' && deps.configurandoTutor() === true);
      if (ocupado) return {refused: true, code: 'RETRY_BUSY'};
      if (typeof deps.estaEntregaIncerta === 'function' && await deps.estaEntregaIncerta() === true) return {refused: true, code: 'RETRY_UNCERTAIN'};
      const {loja, descricao, pasta, registro} = await sessaoCorrenteCompleta();
      const serverId = String(descricao.nativeSessionId || '');
      const mensagensDescritor = Array.isArray(registro?.messages) ? registro.messages : [];
      /** @type {Array<Record<string, any>> | null} */
      let historicoServidor = null;
      const lerHistoricoServidor = async () => {
        if (!historicoServidor) historicoServidor = await historicoConvertido(serverId).catch(() => []);
        return historicoServidor;
      };
      /* `service.cjs:351-357,387-389` + `native-persistence.cjs:44-47,70-75`:
         a memória do bridge vence; reaberta, o último turno é o último item
         de `nativeTurns` do descritor. Descritor antigo sem o campo (ou sem
         item) é RETRY_NO_TURN — nunca cai no último usuário do histórico. */
      const doMemory = ultimoTurno && ultimoTurno.serverId === serverId ? ultimoTurno : null;
      /** @type {{messageId: string, text?: string, files?: any[], modelo?: string} | null} */
      let anterior = null;
      let pacoteDeMemoria = false;
      if (doMemory) {
        anterior = {
          messageId: typeof doMemory.messageId === 'string' ? doMemory.messageId : '',
          text: String(doMemory.text || ''),
          files: Array.isArray(doMemory.files) ? doMemory.files : [],
          modelo: String(doMemory.modelo || ''),
        };
        pacoteDeMemoria = true;
      } else if (Array.isArray(registro?.nativeTurns) && registro.nativeTurns.length) {
        const ultimo = registro.nativeTurns[registro.nativeTurns.length - 1];
        if (ultimo && typeof ultimo === 'object') {
          anterior = {messageId: typeof ultimo.messageId === 'string' ? ultimo.messageId : ''};
        }
      }
      if (!anterior) return {refused: true, code: 'RETRY_NO_TURN'};
      if (!anterior.messageId) return {refused: true, code: 'RETRY_NO_ENGINE_ID'};
      let base = mensagensDescritor;
      if (!pacoteDeMemoria) {
        /* `service.cjs:359,363-373` fiel: o pacote vem da última fala do
           aluno no histórico (`_lastUserIndex`); sem ela (index<0) é
           RETRY_NO_TURN antes de olhar o texto. */
        const mensagens = await lerHistoricoServidor();
        let indice = -1;
        for (let i = mensagens.length - 1; i >= 0; i -= 1) {
          if (mensagens[i]?.role === 'user') { indice = i; break; }
        }
        if (indice < 0) return {refused: true, code: 'RETRY_NO_TURN'};
        const ultima = /** @type {any} */ (mensagens[indice]);
        anterior.text = (Array.isArray(ultima.content) ? ultima.content : [])
          .filter((/** @type {any} */ parte) => parte && parte.type === 'text')
          .map((/** @type {any} */ parte) => String(parte.text || '')).join('\n');
        anterior.files = [];
        if (!anterior.modelo) {
          const modelos = await lerCatalogoTutor().catch(() => []);
          const selecao = await selecaoCorrenteTutor(modelos).catch(() => null);
          if (selecao?.provider) anterior.modelo = `${selecao.provider}/${selecao.id}`;
        }
        if (!base.length) base = mensagens;
      }
      const textoReenvio = String(anterior.text || '');
      if (!textoReenvio.trim()) return {refused: true, code: 'RETRY_EMPTY'};
      const messageID = anterior.messageId;
      const ultimaPergunta = base.findLastIndex((/** @type {any} */ m) => m?.role === 'user');
      const conteudoPergunta = ultimaPergunta >= 0 && Array.isArray(base[ultimaPergunta]?.content) ? base[ultimaPergunta].content : [];
      /* `_retryPackage` fiel (service.cjs:363-373): pacote da última pergunta local; imagens/anexos resolvidos. */
      const imagensDescritor = await resolverImagensDaPergunta(conteudoPergunta, descricao);
      const daMemoria = pacoteDeMemoria;
      const arquivosReenvio = daMemoria ? (Array.isArray(anterior.files) ? anterior.files : [])
        : imagensDescritor.map((imagem) => ({type: 'file', mime: imagem.mimeType, uri: `data:${imagem.mimeType};base64,${imagem.data}`}));
      const turnos = Array.isArray(registro?.nativeTurns) ? registro.nativeTurns.slice() : [];
      /* A máquina de revert do host (`opencode-revert.cjs:24-43`): o stage
         marca a fala; o reenvio com o MESMO pacote comita o revert; falha
         antes do aceite desfaz o revert com DELETE /revert. */
      const staged = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/revert/stage`, {messageID}, 120000);
      if (!staged || staged.status < 200 || staged.status >= 300) {
        return {refused: true, code: 'OPENCODE_REVERT_REFUSED'};
      }
      if (typeof deps.iniciarEntrega === 'function') deps.iniciarEntrega();
      await garantirMcpNaPasta(pasta, String(descricao.path || ''));
      const prefixoInstrucoes = await sincronizarPromptTutor(descricao, pasta, serverId);
      const chaveDaSessao = chaveNotaDaSessao(serverId);
      if (envio.cancelado) {
        if (prefixoInstrucoes) prefixoArmadoPorSessao.delete(chaveDaSessao);
        await tutorHttp('DELETE', `/api/session/${encodeURIComponent(serverId)}/revert`).catch(() => null);
        throw Error(mensagemTutor('tutor.error.cancelled'));
      }
      envio.noAr = true;
      tradutorTutor.aguardarAceite();
      /* Reenvio também sem `model` no corpo do /prompt (opencode-adapter.cjs:396). */
      const corpo = {
        id: idDoFioDeMensagem(''),
        text: prefixoInstrucoes ? markTutorPrompt(prefixoInstrucoes, textoReenvio) : textoReenvio, resume: true,
        ...(arquivosReenvio.length ? {files: arquivosReenvio} : {}),
      };
      const usuarioUuid = globalThis.crypto.randomUUID();
      const nomeConversa = nomeDeConversaNativa(descricao.id);
      let resposta;
      try {
        resposta = await tutorHttp('POST', `/api/session/${encodeURIComponent(serverId)}/prompt`, corpo, 120000);
      } catch (erro) {
        tradutorTutor.recusar();
        if (prefixoInstrucoes) prefixoArmadoPorSessao.delete(chaveDaSessao);
        await registrarEntregaDoTurno(descricao, nomeConversa, usuarioUuid, 'uncertain', registro);
        if (typeof deps.marcarEntregaIncerta === 'function') await deps.marcarEntregaIncerta();
        throw erro;
      }
      const item = resposta.payload?.data ?? resposta.payload;
      const aceito = resposta.status === 200 && item && (item.type === 'user' || item.role === 'user');
      const desfecho = classificarRespostaHttp(aceito, resposta.status);
      if (desfecho !== 'aceita') {
        tradutorTutor.recusar();
        if (prefixoInstrucoes) prefixoArmadoPorSessao.delete(chaveDaSessao);
        await registrarEntregaDoTurno(descricao, nomeConversa, usuarioUuid, entregaPorStatusHttp(resposta.status), registro);
        if (desfecho === 'recusa') {
          /* `service.cjs:408-416` fiel: falha antes do aceite desfaz o revert
             e restaura o histórico; o erro `err.opencode.refused` não tem
             `code`, então o IPC o relança como erro (não como recusa). */
          try {
            const desfeito = await tutorHttp('DELETE', `/api/session/${encodeURIComponent(serverId)}/revert`);
            if (!desfeito || desfeito.status < 200 || desfeito.status >= 300) {
              throw Error(`O OpenCode não desfez o revert pendente (HTTP ${desfeito?.status}). A pergunta antiga pode ter saído do histórico do motor.`);
            }
          } catch (erroUndo) {
            emitirParaRenderer({
              type: 'desk_warn', conversationId: String(descricao.path || ''), runId: '',
              message: String(/** @type {any} */ (erroUndo)?.message || erroUndo),
            });
          }
          throw Object.assign(
            Error(mensagemTutor('err.opencode.refused', {action: 'opencode.action.prompt'})),
            {notSent: true, status: resposta.status},
          );
        }
        /* `opencode-delivery.cjs:115-116` fiel: resposta fora da recusa prova
           incerteza; o revert fica pendente e a conversa marca uncertain. */
        if (typeof deps.marcarEntregaIncerta === 'function') await deps.marcarEntregaIncerta();
        throw Object.assign(
          Error(mensagemTutor('err.opencode.unconfirmed', {action: 'opencode.action.prompt'})),
          {uncertain: true, notSent: false, status: resposta.status},
        );
      }
      const messageId = typeof item.id === 'string' ? item.id : '';
      const novoId = messageId || String(corpo.id || '');
      ultimoTurno = {...anterior, serverId, text: textoReenvio, files: arquivosReenvio, messageId};
      if (turnos.length) turnos.pop();
      turnos.push({user: usuarioUuid, messageId});
      const falaPendente = {role: 'user', content: [{type: 'text', text: textoReenvio}, ...(daMemoria ? imagensDosArquivosDaFala(arquivosReenvio) : imagensDescritor)], uuid: usuarioUuid, serverId: messageId};
      const persistencia = turnoPrincipal.aceitar({
        nomeConversa, id: usuarioUuid, fala: falaPendente,
        turnos: turnos.slice(-LOJA_CONVERSA_MAX_TURNOS),
        base: ultimaPergunta >= 0 ? base.slice(0, ultimaPergunta) : base,
        importedPrefixLength: Number.isInteger(registro?.importedPrefixLength) ? registro.importedPrefixLength : 0,
        preview: typeof registro?.preview === 'string' ? registro.preview : '',
      });
      const paradoNoAr = envio.cancelado;
      if (!paradoNoAr) tradutorTutor.abrirTurno(novoId, String(anterior.modelo || ''));
      try { await persistencia; } catch (erro) { registrarErroDescritor(descricao.id, erro); }
      /* Aceite do reenvio: mesmo ponto natural de `delivery` fiel
         (`opencode-adapter.cjs:318`). */
      await tentarGravarSessaoPendenteDoAceite(descricao);
      if (paradoNoAr) return {...await fecharAceiteParado(envio, serverId), retried: true, ...(messageId ? {messageId} : {})};
      return {streaming: tradutorTutor.ocupado(), retried: true, ...(messageId ? {messageId} : {})};
    }, () => Promise.reject(Error(mensagemTutor('tutor.error.cancelled')))),
  };
}

/**
 * Transporte SSE do tutor fake (B.3): sobe o servidor falso pelo Rust,
 * escuta os quadros via eventos do Tauri (API oficial injetada pelo boot,
 * B.9) e abre o fluxo. Sem escuta (teste Node), segue sem escutar — o
 * tradutor é exercitado direto nos testes.
 * @param {{invoke: (c: string, a?: Record<string, unknown>) => Promise<any>,
 *   tradutorTutor: any, registrarChamada: (n: string, d: unknown) => void,
 *   registrarReal?: (n: string, d: unknown) => void,
 *   aoPedidoMesa?: (pedido: any) => void,
 *   aoQuadroSse?: ((quadro: any) => void) | null,
 *   escutaEvento?: (canal: string, tratar: (carga: any) => void) => boolean}} deps a fiação
 * @returns {{garantirTutor: () => Promise<string>}} o transporte já montado
 */
export function criarTransporteTutor({invoke, tradutorTutor, registrarChamada, registrarReal = () => {}, aoPedidoMesa = () => {}, aoQuadroSse = null, escutaEvento, rotaSse, aoSseFim, aoEscutar = () => {}}) {
  /** @type {Promise<unknown> | null} */
  let escutando = null;

  /** Escuta os canais de evento uma única vez. @returns {Promise<unknown>} resolve com as escutas de pé */
  function escutarEventosSse() {
    escutando ??= abrirEscutas();
    return escutando;
  }

  async function abrirEscutas() {
    if (typeof escutaEvento !== 'function') {
      registrarChamada('eventosSse', 'stub: sem a API oficial de eventos nesta sessão');
      return;
    }
    /** @param {string} canal @param {(quadro: any) => void} tratar */
    /** @type {any[]} */
    const pedidas = [];
    const escutar = (canal, tratar) => { pedidas.push(escutaEvento(canal, (carga) => tratar(carga))); };
    escutar('casca-tutor-sse', (quadro) => {
      if (quadro && typeof quadro.type === 'string') {
        if (typeof aoQuadroSse === 'function') {
          try { aoQuadroSse(quadro); } catch { /* observação do quadro não derruba o turno */ }
        }
        /* B.11 fatia 5: quadro da sessão do chat lateral vai ao tradutor dele,
           nunca ao principal (a conversa principal não vê o turno lateral). */
        if (typeof rotaSse === 'function' && rotaSse(quadro)) return;
        tradutorTutor.receberSse(quadro.type, quadro.data && typeof quadro.data === 'object' ? quadro.data : {});
      }
    });
    /* `streamClosed` (`opencode-adapter.cjs:346-357`): o que saiu enquanto o
       canal estava fechado se perdeu, inclusive o fim do turno; a entrega fica
       incerta e nunca é reenviada. O Rust reconecta para os próximos. */
    const canalFechou = () => {
      tradutorTutor.fecharSse();
      if (typeof aoSseFim === 'function') aoSseFim();
    };
    escutar('casca-tutor-sse-queda', (quadro) => {
      registrarReal('sseReconexao', `conexão caiu (tentativa ${quadro?.tentativa ?? '?'}); o turno em curso fica incerto`);
      canalFechou();
    });
    escutar('casca-tutor-sse-fim', canalFechou);
    escutar('casca-mesa-pedido', (pedido) => aoPedidoMesa(pedido));
    await Promise.all(pedidas);
    aoEscutar();
  }

  return {
    /** Sobe o servidor (idempotente no Rust), escuta o SSE e abre o fluxo. */
    async garantirTutor() {
      const base = await invoke('casca_tutor_subir');
      await Promise.all([escutarEventosSse(), invoke('casca_tutor_sse_abrir')]);
      return base;
    },
    /** Só escuta, sem subir nada. */
    escutar: escutarEventosSse,
  };
}

/**
 * O religamento da ponte ociosa do tutor (a decisão fiel de
 * tutor-relink.cjs:7-15 e main.cjs:332-337): sem ponte, nada a religar;
 * com turno em curso, `busy` sem tocar em nada (o renderer avisa e a
 * troca vale na próxima conexão); ociosa, persiste o estado e derruba
 * a ponte — o renderer reconecta em seguida (`relinked: true`).
 * @param {{ponteSubida: () => boolean, tutorOcupado: () => boolean | Promise<boolean>,
 *   gravarEstado: () => Promise<void>, pararPonte: () => Promise<void>}} deps
 * @returns {() => Promise<{relinked: boolean, busy?: boolean}>}
 */
export function criarReligadorPonteTutor(deps) {
  return async (/** @type {string} */ motivo = 'religar o tutor', /** @type {{silencioso?: boolean}} */ opcoes = {}) => {
    if (!deps.ponteSubida()) return {relinked: false};
    if (await deps.tutorOcupado()) return {relinked: false, busy: true};
    if (typeof deps.invalidarConnect === 'function') deps.invalidarConnect(motivo, opcoes);
    await deps.gravarEstado();
    await deps.pararPonte();
    return {relinked: true};
  };
}

/** Marca de turno recusado dos eventos fiéis (`service.cjs:115-116`). */
export function marcaDeTurnoDoEvento(evento) {
  const estado = evento?.type === 'model_refusal' || evento?.type === 'turn_mark' ? 'pending'
    : evento?.type === 'provider_auth' ? 'pick'
      : evento?.type === 'desk_warn' && evento?.code === 'OPENCODE_MODEL_UNAVAILABLE' && (evento.turnId || evento.turnKey)
        ? (evento.applied === true ? 'fallback' : 'pick') : '';
  const turnKey = String(evento?.turnKey || evento?.turnId || '');
  const text = String(evento?.message || '').trim();
  if (!estado || !turnKey || !text) return null;
  return {turnKey, text, state: estado, at: Number(evento?.at) || Date.now()};
}

/** `persistTurnMark` fiel: grava no descritor da conversa dona. */
export function registrarMarcaDeTurno(invoke, idConversa, evento) {
  const marca = marcaDeTurnoDoEvento(evento);
  if (!marca || typeof idConversa !== 'string' || !idConversa) return null;
  return acrescentarMarcaTurno(invoke, idConversa, marca);
}

/**
 * O próximo passo do harness de rolagem (B.10, destino B.2 nº 7): anda
 * `fracao` da altura visível por vez até o fim do contêiner do leitor.
 * @param {{scrollTop: number, scrollHeight: number, clientHeight: number}} medicao
 * @param {number} [fracao]
 * @returns {number | null} o próximo `scrollTop`, ou null no fim
 */
export function proximoPassoRolagem(medicao, fracao = 0.9) {
  const maximo = Math.max(0, medicao.scrollHeight - medicao.clientHeight);
  if (medicao.scrollTop >= maximo) return null;
  return Math.min(maximo, medicao.scrollTop + medicao.clientHeight * fracao);
}

/**
 * Palpite síncrono do modo da barra de título (B.11, B9#3) a partir do
 * `navigator.platform`: o renderer copia decide a faixa própria lendo
 * `desk.titleBarMode` na inicialização (`initTitleBar`), antes de
 * qualquer `invoke` responder — o Mac é `system`, Windows e Linux
 * são `overlay`, como o `usesOverlayTitleBar` fiel. O Rust confirma
 * com `casca_barra_modo` (aí mora o escape `SUMMA_SYSTEM_TITLEBAR=1`,
 * que o JS não lê) e o shim corrige o DOM se o palpite errou.
 * @param {string} plataforma o `navigator.platform`
 * @returns {'overlay' | 'system'}
 */
export function palpiteModoBarra(plataforma) {
  const texto = typeof plataforma === 'string' ? plataforma : '';
  if (/^Mac/i.test(texto)) return 'system';
  if (/Win/i.test(texto) || /Linux/i.test(texto)) return 'overlay';
  return 'system';
}
