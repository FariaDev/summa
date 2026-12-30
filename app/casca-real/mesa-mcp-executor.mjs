// @ts-check
/* Executor em processo das ferramentas do MCP `mesa` (servido pelo Rust em
   `mesa_mcp_http.rs` sem processos Node/Bun por conversa). Reutiliza as fontes
   únicas de guias, schemas, calculadora e conferidor (`src-tauri/src/*.mjs`)
   com o mesmo contrato, textos, permissões e isolamento por conversa do
   `mesa-mcp.mjs`. */
import {
  jsonSchemaOf, calcularExpressao, calcText, CALC_DESCRIPTION, CALC_FIELDS,
  guiaGeogebra, QUIZ_DESCRIPTION, QUIZ_FIELDS, ASK_DESCRIPTION, ASK_FIELDS, CARTAO_MOSTRADO, cartaoSemEscapeEmDobro,
  NOTES_DESCRIPTION, NOTES_FIELDS, noteText, SEARCH_DESCRIPTION, SEARCH_FIELDS, searchText,
  MATERIALS_DESCRIPTION, MATERIALS_FIELDS, materialsText, PROGRESS_DESCRIPTION, PROGRESS_FIELDS, progressText,
  REVIEW_DESCRIPTION, REVIEW_FIELDS, proposalText, FIGURE_DESCRIPTION, FIGURE_FIELDS, figureText, figureLimitError,
  CREATE_DESCRIPTION, CREATE_FIELDS, PREVIEW_DESCRIPTION, PREVIEW_FIELDS, previewText, publishedText,
  PIECE_DESCRIPTION, PIECE_FIELDS, VIEW_PIECE_DESCRIPTION, VIEW_PIECE_FIELDS, piecePublishedText, pieceViewText,
  PDF_DESCRIPTION, PDF_FIELDS, pdfPagesText, PDF_CREATE_DESCRIPTION, PDF_CREATE_FIELDS, pdfCreateText,
  NOTEBOOK_DESCRIPTION, NOTEBOOK_FIELDS, notebookPageText, LIVRO_DESCRIPTION, LIVRO_FIELDS, livroText,
} from '../src-tauri/src/mesa-guias.mjs';
import {
  CONFERIR_DESCRIPTION, CONFERIR_FIELDS, GABARITO_FIELD,
  conferirConta, motivoDoGabarito, textoDaConferencia, textoDaRecusa,
} from '../src-tauri/src/guia-conferir.mjs';

const MAX_SESSOES_ESTADO = 64;
const MAX_PDFS_POR_SESSAO = 64;

const ERROS_PT = {
  pdfReadUnavailable: 'Ler PDF está disponível na sessão principal da Summa; abra o chat da matéria e tente de novo.',
  notebookReadUnavailable: 'Ler caderno está disponível na sessão principal da Summa; abra o chat da matéria e tente de novo.',
  pdfBridgeFailed: 'Não foi possível gerar o PDF.',
  notebookReadFailed: 'Não foi possível ler o caderno. Confira o caminho e tente de novo.',
};

/** @param {string} value @param {{isError?: boolean, details?: any}} [opcoes] */
const mcpTexto = (value, opcoes = {}) => ({
  content: [{type: 'text', text: value}],
  ...(opcoes.isError ? {isError: true} : {}),
  ...(opcoes.details ? {details: opcoes.details} : {}),
});

/** @param {any} error */
const mcpErroTexto = (error) => {
  try { return mcpTexto(String(error?.message || error), {isError: true}); }
  catch { return mcpTexto('erro', {isError: true}); }
};

/** @param {any} error @param {string} fallbackPt */
const mcpToolErrorText = (error, fallbackPt) => {
  const mensagem = String(error?.message || error || '');
  return mensagem && !mensagem.startsWith('err.') ? mensagem : fallbackPt;
};

let seqUuidFallback = 0;
function novoUuidChamada() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  seqUuidFallback += 1;
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${seqUuidFallback}`;
}

/* Estado isolado por conversa (espelha o processo separado do `mesa-mcp.mjs`,
   agora com teto LRU para não crescer sem limite em sessões longas). */
/** @type {Map<string, Map<string, Set<number>>>} */
const pdfEntreguesPorSessao = new Map();
/** @type {Map<string, number>} */
const recusasSeguidasPorSessao = new Map();

/** @param {Map<string, any>} mapa @param {string} chave @param {any} valor @param {number} teto */
function guardarComTetoLru(mapa, chave, valor, teto) {
  if (mapa.has(chave)) mapa.delete(chave);
  mapa.set(chave, valor);
  while (mapa.size > teto) {
    const maisAntiga = mapa.keys().next().value;
    if (maisAntiga === undefined) break;
    mapa.delete(maisAntiga);
  }
}

/** @param {string} sessaoChave @param {any} result */
function lerPdfConteudoIsolado(sessaoChave, result) {
  let porArquivo = pdfEntreguesPorSessao.get(sessaoChave);
  if (!porArquivo) porArquivo = new Map();
  guardarComTetoLru(pdfEntreguesPorSessao, sessaoChave, porArquivo, MAX_SESSOES_ESTADO);

  const arquivo = String(result?.file || '');
  let vistas = porArquivo.get(arquivo);
  if (!vistas) vistas = new Set();
  guardarComTetoLru(porArquivo, arquivo, vistas, MAX_PDFS_POR_SESSAO);

  const antes = [...vistas];
  for (const pagina of Array.isArray(result?.pages) ? result.pages : []) {
    const numero = Number(pagina?.page);
    if (Number.isInteger(numero) && numero > 0) vistas.add(numero);
  }
  const conteudo = [{type: 'text', text: pdfPagesText({...result, deliveredBefore: antes})}];
  for (const pagina of result?.pages || []) {
    if (pagina?.image) conteudo.push({type: 'image', data: pagina.image, mimeType: 'image/png'});
  }
  return {content: conteudo};
}

/** @param {string} sessaoChave @param {boolean} recusou @returns {number} */
function registrarRecusaQuiz(sessaoChave, recusou) {
  const atual = recusou ? (recusasSeguidasPorSessao.get(sessaoChave) || 0) + 1 : 0;
  if (atual > 0) guardarComTetoLru(recusasSeguidasPorSessao, sessaoChave, atual, MAX_SESSOES_ESTADO);
  else recusasSeguidasPorSessao.delete(sessaoChave);
  return atual;
}

/** Cache dos 6 catálogos estáticos `(papel, idioma)` — os schemas não mudam. @type {Map<string, any[]>} */
const cacheCatalogoMcp = new Map();

/**
 * Monta a lista de descritores `{name, description, inputSchema}` na mesma
 * ordem e com os mesmos textos do `mesaTools` em `mesa-mcp.mjs`.
 * @param {{papel?: string, ingles?: boolean}} [opcoes]
 * @returns {{tools: Array<{name: string, description: string, inputSchema: any}>}}
 */
export function listarFerramentasMcp({papel = 'principal', ingles = false} = {}) {
  const idioma = ingles ? 'en' : 'pt-BR';
  const chave = `${papel}:${idioma}`;
  const emCache = cacheCatalogoMcp.get(chave);
  if (emCache) return {tools: emCache};

  const guiaGG = guiaGeogebra(idioma);
  /** @type {Array<{name: string, description: string, inputSchema: any}>} */
  const tools = [
    {name: 'calcular', description: CALC_DESCRIPTION, inputSchema: jsonSchemaOf(CALC_FIELDS)},
  ];
  if (papel !== 'lateral') {
    tools.push({name: 'conferir_conta', description: CONFERIR_DESCRIPTION, inputSchema: jsonSchemaOf(CONFERIR_FIELDS)});
  }
  if (papel === 'livro') {
    tools.push(
      {name: 'ler_livro', description: LIVRO_DESCRIPTION, inputSchema: jsonSchemaOf(LIVRO_FIELDS)},
      {name: 'ver_figura', description: FIGURE_DESCRIPTION, inputSchema: jsonSchemaOf(FIGURE_FIELDS)},
    );
    cacheCatalogoMcp.set(chave, tools);
    return {tools};
  }
  const pdf = [
    {name: 'ler_pdf', description: PDF_DESCRIPTION, inputSchema: jsonSchemaOf(PDF_FIELDS)},
    {name: 'buscar_material', description: SEARCH_DESCRIPTION, inputSchema: jsonSchemaOf(SEARCH_FIELDS)},
    {name: 'listar_materiais', description: MATERIALS_DESCRIPTION, inputSchema: jsonSchemaOf(MATERIALS_FIELDS)},
    {name: 'ler_caderno', description: NOTEBOOK_DESCRIPTION, inputSchema: jsonSchemaOf(NOTEBOOK_FIELDS)},
  ];
  const cartao = [
    {name: 'quiz', description: QUIZ_DESCRIPTION, inputSchema: jsonSchemaOf({...QUIZ_FIELDS, conferir: GABARITO_FIELD})},
    {name: 'perguntar', description: ASK_DESCRIPTION, inputSchema: jsonSchemaOf(ASK_FIELDS)},
  ];
  if (papel === 'lateral') {
    tools.push(...pdf, ...cartao);
    cacheCatalogoMcp.set(chave, tools);
    return {tools};
  }
  tools.push(
    ...cartao,
    {name: 'geogebra', description: guiaGG.description, inputSchema: jsonSchemaOf(guiaGG.fields)},
    {name: 'previsualizar_atividade', description: PREVIEW_DESCRIPTION, inputSchema: jsonSchemaOf(PREVIEW_FIELDS)},
    {name: 'criar_atividade', description: CREATE_DESCRIPTION, inputSchema: jsonSchemaOf(CREATE_FIELDS)},
    {name: 'criar_peca', description: PIECE_DESCRIPTION, inputSchema: jsonSchemaOf(PIECE_FIELDS)},
    {name: 'ver_peca', description: VIEW_PIECE_DESCRIPTION, inputSchema: jsonSchemaOf(VIEW_PIECE_FIELDS)},
    {name: 'ver_figura', description: FIGURE_DESCRIPTION, inputSchema: jsonSchemaOf(FIGURE_FIELDS)},
    {name: 'propor_revisao', description: REVIEW_DESCRIPTION, inputSchema: jsonSchemaOf(REVIEW_FIELDS)},
    ...pdf.slice(0, 3),
    {name: 'ver_progresso', description: PROGRESS_DESCRIPTION, inputSchema: jsonSchemaOf(PROGRESS_FIELDS)},
    pdf[3],
    {name: 'criar_pdf', description: PDF_CREATE_DESCRIPTION, inputSchema: jsonSchemaOf(PDF_CREATE_FIELDS)},
    {name: 'salvar_nota', description: NOTES_DESCRIPTION, inputSchema: jsonSchemaOf(NOTES_FIELDS)},
  );
  cacheCatalogoMcp.set(chave, tools);
  return {tools};
}

/**
 * Executa uma ferramenta MCP em processo com a mesma semântica, textos de erro
 * e isolamento por conversa do `mesa-mcp.mjs`.
 * @param {{id?: string, conversa?: string, papel?: string, livro?: string | null, ingles?: boolean, sessaoMcp?: string, tool: string, arguments?: any}} pedido
 * @param {{executarPonte: (kind: string, corpo: Record<string, any>) => Promise<any>, delegarCartao?: () => boolean}} deps
 * @returns {Promise<any>}
 */
export async function executarFerramentaMcp(pedido, {executarPonte, delegarCartao = () => false}) {
  const papel = String(pedido.papel || 'principal');
  const idioma = pedido.ingles === true ? 'en' : 'pt-BR';
  const sessaoChave = String(pedido.sessaoMcp || pedido.conversa || 'padrao');
  const nome = String(pedido.tool || '');
  const args = pedido.arguments && typeof pedido.arguments === 'object' ? pedido.arguments : {};

  /* Segunda barreira de permissão (a primeira está no Rust em `ferramenta_permitida`). */
  const permitidas = listarFerramentasMcp({papel, ingles: pedido.ingles === true}).tools;
  if (!permitidas.some((t) => t.name === nome)) {
    return mcpTexto(`unknown tool: ${nome}`, {isError: true});
  }

  switch (nome) {
    case 'calcular': {
      try { return mcpTexto(calcText(calcularExpressao(args.expressao || '', args.graus === true))); }
      catch (error) { return mcpErroTexto(error); }
    }
    case 'conferir_conta': {
      try { return mcpTexto(textoDaConferencia(conferirConta(args), idioma)); }
      catch (error) { return mcpErroTexto(error); }
    }
    case 'ler_livro': {
      try {
        const dados = await executarPonte('book-page', {pagina: args.pagina, livro: pedido.livro || ''});
        return dados && !dados.error ? mcpTexto(livroText(dados)) : mcpTexto(String(dados?.error || 'erro'), {isError: true});
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'ver_figura': {
      try {
        const limite = figureLimitError(args.kind, args.source);
        if (limite) throw Error(limite);
        const dados = await executarPonte('figure-inspect', {
          kind: args.kind, source: args.source, theme: args.theme, width: args.width,
        });
        if (!dados || dados.viewed !== true) throw Error(dados?.error || 'A Mesa não conseguiu desenhar a figura.');
        if (papel === 'livro') {
          return {content: [{type: 'image', data: dados.screenshot?.data || '', mimeType: dados.screenshot?.mimeType || 'image/png'}, {type: 'text', text: figureText(dados)}]};
        }
        if (!dados.screenshot?.data) return mcpTexto(figureText(dados));
        return {content: [{type: 'image', data: dados.screenshot.data, mimeType: dados.screenshot.mimeType}, {type: 'text', text: figureText(dados)}]};
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'ler_pdf': {
      try {
        const dados = await executarPonte('pdf-page', {
          path: args.caminho, first: args.pagina, last: args.ate,
          imagem: args.imagem, girar: args.girar, recorte: args.recorte, ampliar: args.ampliar, marcas: args.marcas,
        });
        if (!dados || dados.read !== true) {
          const motivo = typeof dados?.error === 'string' && dados.error ? `: ${dados.error}` : '';
          throw Error(`A Summa não devolveu a leitura do PDF (HTTP 200${motivo}). Tente de novo; se persistir, leia outra faixa ou peça ao aluno para reabrir a matéria.`);
        }
        return lerPdfConteudoIsolado(sessaoChave, dados);
      } catch (error) { return mcpTexto(mcpToolErrorText(error, ERROS_PT.pdfReadUnavailable), {isError: true}); }
    }
    case 'buscar_material': {
      try {
        const dados = await executarPonte('material-search', {consulta: args.consulta, limite: args.limite});
        if (!dados || dados.searched !== true) throw Error(dados?.error || 'A Mesa não conseguiu buscar no material.');
        return mcpTexto(searchText(dados));
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'listar_materiais': {
      try {
        const dados = await executarPonte('materials-list', {});
        if (!dados || dados.listed !== true) throw Error(dados?.error || 'A Mesa não conseguiu listar os materiais.');
        return mcpTexto(materialsText(dados));
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'ler_caderno': {
      try {
        const dados = await executarPonte('notebook-page', {caminho: args.caminho, pagina: args.pagina});
        if (!dados || dados.read !== true) {
          const motivo = typeof dados?.error === 'string' && dados.error ? `: ${dados.error}` : '';
          throw Error(`A Summa não devolveu a leitura do caderno (HTTP 200${motivo}). Tente de novo; se persistir, leia outra página ou peça ao aluno para reabrir a matéria.`);
        }
        return {content: [{type: 'text', text: notebookPageText(dados)}, {type: 'image', data: dados.image, mimeType: 'image/png'}]};
      } catch (error) { return mcpTexto(mcpToolErrorText(error, ERROS_PT.notebookReadFailed), {isError: true}); }
    }
    case 'quiz': {
      const limpo = cartaoSemEscapeEmDobro(args);
      const {conferir: _conferir, ...cartao} = limpo;
      const motivo = motivoDoGabarito(limpo, idioma);
      const recusas = registrarRecusaQuiz(sessaoChave, Boolean(motivo));
      if (motivo) return mcpTexto(textoDaRecusa(motivo, recusas, idioma));
      if (delegarCartao()) return {__delegarCartao: {cardKind: 'quiz', corpo: cartao}};
      try {
        const dados = await executarPonte('card', {kind: 'quiz', ...cartao});
        if (!dados || dados.shown !== true) throw Error(dados?.error || 'A Mesa não confirmou o cartão.');
        return mcpTexto(CARTAO_MOSTRADO, {details: {cardId: dados.id}});
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'perguntar': {
      const cartao = cartaoSemEscapeEmDobro(args);
      if (delegarCartao()) return {__delegarCartao: {cardKind: 'ask', corpo: cartao}};
      try {
        const dados = await executarPonte('card', {kind: 'ask', ...cartao});
        if (!dados || dados.shown !== true) throw Error(dados?.error || 'A Mesa não confirmou o cartão.');
        return mcpTexto(CARTAO_MOSTRADO, {details: {cardId: dados.id}});
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'geogebra': {
      const guiaGG = guiaGeogebra(idioma);
      const action = String(args.action || '');
      const command = typeof args.command === 'string' ? args.command : '';
      if (action === 'run' && !command.trim()) return mcpTexto(guiaGG.missingCommandText);
      const kind = action === 'run' ? 'geogebra-run' : action === 'state' ? 'geogebra-state' : 'geogebra-shot';
      try {
        const dados = await executarPonte(kind, {command, continuar: args.continuar === true});
        if (!dados || (dados.error && dados.ok !== false)) throw Error(dados?.error || 'sem resposta do GeoGebra');
        if (action === 'screenshot') return {content: [{type: 'image', data: String(dados.png || ''), mimeType: 'image/png'}, {type: 'text', text: guiaGG.shotText}]};
        return mcpTexto(action === 'run' ? guiaGG.runText(dados, command) : guiaGG.stateText(dados));
      } catch (error) {
        return mcpTexto(guiaGG.unavailableText(String(/** @type {any} */ (error)?.message || error)), {isError: true});
      }
    }
    case 'previsualizar_atividade': {
      try {
        const dados = await executarPonte('activity-preview', {
          title: args.title, objective: args.objective, alternativeMarkdown: args.alternativeMarkdown,
          html: args.html || '', css: args.css || '', js: args.js || '',
          katex: args.katex === true, charts: args.charts === true,
          kind: args.kind === 'visualizacao' ? 'visualizacao' : undefined,
          theme: args.theme === 'escuro' ? 'escuro' : 'claro',
          width: Number.isFinite(Number(args.width)) ? Number(args.width) : undefined,
        });
        if (!dados || dados.previewed !== true) throw Error(dados?.error || 'A Mesa não conseguiu montar a prévia.');
        if (!dados.screenshot?.data) return mcpTexto(previewText(dados));
        return {content: [{type: 'image', data: dados.screenshot.data, mimeType: dados.screenshot.mimeType}, {type: 'text', text: previewText(dados)}]};
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'criar_atividade': {
      try {
        const dados = await executarPonte('activity-publish', {
          title: args.title, objective: args.objective, alternativeMarkdown: args.alternativeMarkdown,
          html: args.html || '', css: args.css || '', js: args.js || '',
          katex: args.katex === true, charts: args.charts === true,
          kind: args.kind === 'visualizacao' ? 'visualizacao' : undefined,
          activityId: typeof args.activityId === 'string' ? args.activityId : undefined,
          previaId: typeof args.previaId === 'string' ? args.previaId : undefined,
          toolCallId: '', callRef: `opencode-${novoUuidChamada()}`,
        });
        if (!dados || dados.published !== true) throw Error(dados?.error || 'A Mesa não confirmou a publicação da atividade.');
        return mcpTexto(publishedText(dados, args.kind));
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'criar_peca': {
      try {
        const dados = await executarPonte('piece-publish', {
          ...args, toolCallId: '', callRef: `opencode-${novoUuidChamada()}`,
        });
        if (!dados || dados.published !== true) throw Error(dados?.error || 'A Mesa não confirmou a publicação da atividade.');
        return mcpTexto(piecePublishedText(dados));
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'ver_peca': {
      try {
        const dados = await executarPonte('piece-inspect', args);
        if (!dados || dados.viewed !== true) throw Error(dados?.error || 'A Mesa não conseguiu inspecionar a peça.');
        const conteudo = [];
        if (dados.screenshot) conteudo.push({type: 'image', data: dados.screenshot.data, mimeType: dados.screenshot.mimeType});
        conteudo.push({type: 'text', text: pieceViewText(dados)});
        return {content: conteudo};
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'propor_revisao': {
      try {
        const dados = await executarPonte('review-proposal', {
          question: args.question, attempt: args.attempt, difficulty: args.difficulty, errorKind: args.errorKind,
        });
        if (!dados || dados.proposed !== true) throw Error(dados?.error || 'A Mesa não abriu a proposta de revisão.');
        const {items: _items, ...resto} = dados;
        return mcpTexto(proposalText(resto));
      } catch (error) {
        if (/** @type {any} */ (error)?.name === 'TimeoutError' || /** @type {any} */ (error)?.name === 'AbortError') {
          return mcpTexto(proposalText({proposed: true, status: 'pending', saved: false, item: null, reason: 'timeout'}));
        }
        return mcpErroTexto(error);
      }
    }
    case 'ver_progresso': {
      try {
        const dados = await executarPonte('progress-view', {});
        if (!dados || dados.progress !== true) throw Error(dados?.error || 'A Mesa não conseguiu ler o progresso.');
        return mcpTexto(progressText(dados));
      } catch (error) { return mcpErroTexto(error); }
    }
    case 'criar_pdf': {
      try {
        const dados = await executarPonte('pdf-create', {
          title: args.title, markdown: args.markdown,
          ...(args.modelo !== undefined ? {modelo: args.modelo} : {}),
          ...(args.opcoes !== undefined ? {opcoes: args.opcoes} : {}),
        });
        if (!dados || dados.prepared !== true) throw Error(dados?.error || 'A Mesa não confirmou a preparação do PDF.');
        return mcpTexto(pdfCreateText(dados));
      } catch (error) { return mcpTexto(mcpToolErrorText(error, ERROS_PT.pdfBridgeFailed), {isError: true}); }
    }
    case 'salvar_nota': {
      try {
        const dados = await executarPonte('note-suggest', {titulo: args.titulo, conteudo: args.conteudo});
        if (!dados || dados.suggested !== true) throw Error(dados?.error || 'A Mesa não confirmou a sugestão de nota.');
        return mcpTexto(noteText(dados));
      } catch (error) { return mcpErroTexto(error); }
    }
    default:
      return mcpTexto(`unknown tool: ${nome}`, {isError: true});
  }
}

/** Limpa o estado isolado de testes (sem uso em produção). */
export function _limparEstadoMcpExecutorParaTeste() {
  pdfEntreguesPorSessao.clear();
  recusasSeguidasPorSessao.clear();
}
