// @ts-check
/* Servidor MCP `mesa` da casca Tauri (B.11 fatia 2, fecha B8#9): porta de
   `summa-mcp/tools.mjs` + `protocol.mjs` da 1.5.3 sobre a ponte loopback do
   `mesa.rs` (rotas fiéis /activity, /preview, /peca, /ver-peca, /figure,
   /review-proposal, /pdf-page, /search, /materials, /progress,
   /notebook-page, /book-page, /pdf, /notes, /card e o arquivo do GeoGebra).
   Descrições, campos e textos moram em mesa-guias.mjs (cópia fiel). Aqui só
   o gating por concessão (mesaTools) e o transporte. Log vai ao stderr em
   JSON por linha; stdout é só do protocolo. */
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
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
} from './mesa-guias.mjs';
import {CONFERIR_DESCRIPTION, CONFERIR_FIELDS, GABARITO_FIELD, conferirConta, motivoDoGabarito, textoDaConferencia, textoDaRecusa} from './guia-conferir.mjs';

const text = (/** @type {string} */ value, /** @type {{isError?: boolean, details?: any}} */ opcoes = {}) => ({
  content: [{type: 'text', text: value}],
  ...(opcoes.isError ? {isError: true} : {}),
  ...(opcoes.details ? {details: opcoes.details} : {}),
});
const erroTexto = (/** @type {any} */ error) => { try { return text(String(error?.message || error), {isError: true}); } catch { return text('erro', {isError: true}); } };
/** `toolErrorText` resumido: erro cru passa; chave de catálogo vira o texto pt-BR do fallback. */
const toolErrorText = (/** @type {any} */ error, /** @type {string} */ fallbackPt) => {
  const mensagem = String(error?.message || error || '');
  return mensagem && !mensagem.startsWith('err.') ? mensagem : fallbackPt;
};
const ERROS_PT = {
  pdfReadUnavailable: 'Ler PDF está disponível na sessão principal da Summa; abra o chat da matéria e tente de novo.',
  notebookReadUnavailable: 'Ler caderno está disponível na sessão principal da Summa; abra o chat da matéria e tente de novo.',
  pdfBridgeFailed: 'Não foi possível gerar o PDF.',
  notebookReadFailed: 'Não foi possível ler o caderno. Confira o caminho e tente de novo.',
};
const urlAtividade = (/** @type {any} */ grant) => typeof grant?.token === 'string' && /^http:\/\/127\.0\.0\.1:\d+\/activity$/.test(grant?.url || '');
const urlMaterial = (/** @type {any} */ grant) => typeof grant?.token === 'string' && /^http:\/\/127\.0\.0\.1:\d+\/pdf$/.test(grant?.url || '');
/* O Rust diz de quem é este processo; vai depois do corpo para nada que o
   modelo escreva passar por outra conversa. */
const CONVERSA = String(process.env.SUMMA_CONVERSA || '');
/**
 * POST JSON à ponte do porte com o token da concessão.
 * @param {string} url @param {string} token @param {any} corpo @param {number} prazoMs
 */
async function chamarPonte(url, token, corpo, prazoMs = 30000) {
  const resposta = await fetch(url, {
    method: 'POST',
    headers: {'content-type': 'application/json', 'x-summa-token': token},
    body: JSON.stringify({...corpo, conversa: CONVERSA}),
    signal: AbortSignal.timeout(prazoMs),
  });
  return {resposta, dados: await resposta.json().catch(() => null)};
}
const substituirFim = (/** @type {string} */ url, /** @type {string} */ destino) => url.replace(/\/(activity|pdf)$/, destino);

/* ---- clientes (espelho dos client.mjs fiéis sobre as rotas do porte) ---- */

async function publicarAtividade(/** @type {any} */ grant, /** @type {any} */ spec, /** @type {{piece?: boolean}} */ opcoes = {}) {
  if (!urlAtividade(grant)) throw Error('Publicar atividade pelo tutor está disponível na sessão principal da Mesa.');
  const corpo = opcoes.piece
    ? {...spec, toolCallId: '', callRef: `opencode-${randomUUID()}`}
    : {
      title: spec?.title, objective: spec?.objective, alternativeMarkdown: spec?.alternativeMarkdown,
      html: spec?.html || '', css: spec?.css || '', js: spec?.js || '',
      katex: spec?.katex === true, charts: spec?.charts === true,
      kind: spec?.kind === 'visualizacao' ? 'visualizacao' : undefined,
      activityId: typeof spec?.activityId === 'string' ? spec.activityId : undefined,
      previaId: typeof spec?.previaId === 'string' ? spec.previaId : undefined,
      toolCallId: '', callRef: `opencode-${randomUUID()}`,
    };
  const {resposta, dados} = await chamarPonte(substituirFim(grant.url, opcoes.piece ? '/peca' : '/activity'), grant.token, corpo);
  if (!resposta.ok || !dados || dados.published !== true) throw Error(dados?.error || 'A Mesa não confirmou a publicação da atividade.');
  return dados;
}
async function previsualizarAtividade(/** @type {any} */ grant, /** @type {any} */ spec) {
  if (!urlAtividade(grant)) throw Error('A prévia do quadro está disponível na sessão principal da Mesa.');
  const corpo = {
    title: spec?.title, objective: spec?.objective, alternativeMarkdown: spec?.alternativeMarkdown,
    html: spec?.html || '', css: spec?.css || '', js: spec?.js || '',
    katex: spec?.katex === true, charts: spec?.charts === true,
    kind: spec?.kind === 'visualizacao' ? 'visualizacao' : undefined,
    theme: spec?.theme === 'escuro' ? 'escuro' : 'claro',
    width: Number.isFinite(Number(spec?.width)) ? Number(spec.width) : undefined,
  };
  const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/preview'), grant.token, corpo);
  if (!resposta.ok || !dados || dados.previewed !== true) throw Error(dados?.error || 'A Mesa não conseguiu montar a prévia.');
  return dados;
}
async function verPeca(/** @type {any} */ grant, /** @type {any} */ payload) {
  const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/ver-peca'), grant.token, payload || {});
  if (!resposta.ok || !dados || dados.viewed !== true) throw Error(dados?.error || 'A Mesa não conseguiu inspecionar a peça.');
  return dados;
}
async function verFigura(/** @type {any} */ grant, /** @type {any} */ args) {
  if (!urlAtividade(grant)) throw Error('Ver a figura está disponível na sessão principal da Mesa.');
  const limite = figureLimitError(args?.kind, args?.source);
  if (limite) throw Error(limite);
  const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/figure'), grant.token, {
    kind: args?.kind, source: args?.source, theme: args?.theme, width: args?.width,
  });
  if (!resposta.ok || !dados || dados.viewed !== true) throw Error(dados?.error || 'A Mesa não conseguiu desenhar a figura.');
  return dados;
}
async function proporRevisao(/** @type {any} */ grant, /** @type {any} */ args) {
  if (!urlAtividade(grant)) throw Error('Propor revisão está disponível na sessão principal da Mesa.');
  try {
    const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/review-proposal'), grant.token, {
      question: args?.question, attempt: args?.attempt, difficulty: args?.difficulty, errorKind: args?.errorKind,
    }, 135000);
    if (!resposta.ok || !dados || dados.proposed !== true) throw Error(dados?.error || 'A Mesa não abriu a proposta de revisão.');
    const {items: _items, ...resto} = dados;
    return resto;
  } catch (error) {
    if (/** @type {any} */ (error)?.name === 'TimeoutError' || /** @type {any} */ (error)?.name === 'AbortError') {
      return {proposed: true, status: 'pending', saved: false, item: null, reason: 'timeout'};
    }
    throw error;
  }
}
async function buscarMaterial(/** @type {any} */ grant, /** @type {any} */ args) {
  if (!urlAtividade(grant)) throw Error('A busca no material está disponível nesta sessão da Mesa.');
  const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/search'), grant.token, {consulta: args?.consulta, limite: args?.limite});
  if (!resposta.ok || !dados || dados.searched !== true) throw Error(dados?.error || 'A Mesa não conseguiu buscar no material.');
  return dados;
}
async function listarMateriais(/** @type {any} */ grant) {
  if (!urlAtividade(grant)) throw Error('Listar materiais está disponível nesta sessão da Mesa.');
  const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/materials'), grant.token, {});
  if (!resposta.ok || !dados || dados.listed !== true) throw Error(dados?.error || 'A Mesa não conseguiu listar os materiais.');
  return dados;
}
async function verProgresso(/** @type {any} */ grant) {
  if (!urlAtividade(grant)) throw Error('Ver o progresso está disponível nesta sessão da Mesa.');
  const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/progress'), grant.token, {});
  if (!resposta.ok || !dados || dados.progress !== true) throw Error(dados?.error || 'A Mesa não conseguiu ler o progresso.');
  return dados;
}
async function mostrarCartao(/** @type {any} */ grant, /** @type {string} */ tipo, /** @type {any} */ args) {
  if (!urlAtividade(grant)) throw Error('Mostrar cartão pelo tutor está disponível na sessão principal da Mesa.');
  const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/card'), grant.token, {kind: tipo === 'quiz' ? 'quiz' : 'ask', ...args});
  if (!resposta.ok || !dados || dados.shown !== true) throw Error(dados?.error || 'A Mesa não confirmou o cartão.');
  return dados;
}
async function salvarNota(/** @type {any} */ grant, /** @type {any} */ args) {
  if (!urlMaterial(grant)) throw Error('Salvar nota está disponível na sessão principal da Mesa.');
  const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/notes'), grant.token, {titulo: args?.titulo, conteudo: args?.conteudo});
  if (!resposta.ok || !dados || dados.suggested !== true) throw Error(dados?.error || 'A Mesa não confirmou a sugestão de nota.');
  return dados;
}
async function criarPdf(/** @type {any} */ grant, /** @type {any} */ args) {
  if (!urlMaterial(grant)) throw Error('Preparar PDF pelo tutor está disponível na sessão principal da Mesa.');
  const {resposta, dados} = await chamarPonte(grant.url, grant.token, {
    title: args?.title, markdown: args?.markdown,
    ...(args?.modelo !== undefined ? {modelo: args.modelo} : {}),
    ...(args?.opcoes !== undefined ? {opcoes: args.opcoes} : {}),
  }, 65000);
  if (!resposta.ok || !dados || dados.prepared !== true) throw Error(dados?.error || 'A Mesa não confirmou a preparação do PDF.');
  return dados;
}

/* Sessão de leitura do PDF: lembra as páginas já entregues (pdf-tool.mjs). */
const pdfEntregues = new Map();
function lerPdfConteudo(/** @type {any} */ result) {
  const chave = String(result?.file || '');
  if (!pdfEntregues.has(chave)) pdfEntregues.set(chave, new Set());
  const vistas = pdfEntregues.get(chave);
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
async function lerPdfPaginas(/** @type {any} */ grant, /** @type {any} */ args) {
  if (!urlAtividade(grant)) throw Error(ERROS_PT.pdfReadUnavailable);
  let resposta, dados;
  try {
    ({resposta, dados} = await chamarPonte(substituirFim(grant.url, '/pdf-page'), grant.token, {
      path: args?.caminho, first: args?.pagina, last: args?.ate,
      imagem: args?.imagem, girar: args?.girar, recorte: args?.recorte, ampliar: args?.ampliar, marcas: args?.marcas,
    }));
  } catch (error) {
    const causa = /** @type {any} */ (error)?.cause?.code || /** @type {any} */ (error)?.cause?.message || '';
    const motivo = causa ? `${/** @type {any} */ (error)?.message || error} (${causa})` : String(/** @type {any} */ (error)?.message || error);
    throw Error(`A Summa não respondeu à leitura do PDF (${motivo}). Tente de novo; se persistir, peça ao aluno para reabrir a matéria.`);
  }
  if (!dados) throw Error(`A resposta da Summa para a leitura do PDF não é JSON válido (HTTP ${resposta.status}). Tente de novo; se persistir, peça ao aluno para reabrir a matéria.`);
  if (!resposta.ok || dados.read !== true) {
    const motivo = typeof dados.error === 'string' && dados.error ? `: ${dados.error}` : '';
    throw Error(`A Summa não devolveu a leitura do PDF (HTTP ${resposta.status}${motivo}). Tente de novo; se persistir, leia outra faixa ou peça ao aluno para reabrir a matéria.`);
  }
  return dados;
}
async function lerCadernoPagina(/** @type {any} */ grant, /** @type {any} */ args) {
  if (!urlAtividade(grant)) throw Error(ERROS_PT.notebookReadUnavailable);
  let resposta, dados;
  try {
    ({resposta, dados} = await chamarPonte(substituirFim(grant.url, '/notebook-page'), grant.token, {caminho: args?.caminho, pagina: args?.pagina}));
  } catch (error) {
    const causa = /** @type {any} */ (error)?.cause?.code || /** @type {any} */ (error)?.cause?.message || '';
    const motivo = causa ? `${/** @type {any} */ (error)?.message || error} (${causa})` : String(/** @type {any} */ (error)?.message || error);
    throw Error(`A Summa não respondeu à leitura do caderno (${motivo}). Tente de novo; se persistir, peça ao aluno para reabrir a matéria.`);
  }
  if (!dados) throw Error(`A resposta da Summa para a leitura do caderno não é JSON válido (HTTP ${resposta.status}). Tente de novo; se persistir, peça ao aluno para reabrir a matéria.`);
  if (!resposta.ok || dados.read !== true) {
    const motivo = typeof dados.error === 'string' && dados.error ? `: ${dados.error}` : '';
    throw Error(`A Summa não devolveu a leitura do caderno (HTTP ${resposta.status}${motivo}). Tente de novo; se persistir, leia outra página ou peça ao aluno para reabrir a matéria.`);
  }
  return dados;
}
/** Ponte do GeoGebra: arquivo {port, token} escrito pelo mesa.rs (como na B.8). */
async function chamarGeogebra(/** @type {string} */ arquivo, /** @type {string} */ action, /** @type {any} */ opcoes) {
  let ponte;
  try { ponte = JSON.parse(readFileSync(arquivo, 'utf8')); }
  catch { const erro = /** @type {any} */ (Error('ponte do GeoGebra ilegível')); erro.code = 'BRIDGE_CLOSED'; throw erro; }
  const caminho = action === 'run' ? '/run' : action === 'state' ? '/state' : '/screenshot';
  const {dados} = await chamarPonte(`http://127.0.0.1:${ponte.port}${caminho}`, ponte.token, {
    command: opcoes.command || '', continuar: opcoes.continuar === true,
  }, 45000);
  /* Comando recusado (`ok: false`) é resposta: o tutor lê o motivo e o quadro. */
  if (!dados || (dados.error && dados.ok !== false)) throw Error(dados?.error || 'sem resposta do GeoGebra');
  return dados;
}

/* ---- ferramentas + gating (mesaTools fiel, tools.mjs:362-391) ---- */

/** @param {Record<string, string|undefined>} env */
export function mesaTools(env) {
  const idioma = env.LEARNING_DESK_TUTOR_LANGUAGE === 'en' ? 'en' : 'pt-BR';
  const guiaGG = guiaGeogebra(idioma);
  const tools = [{
    name: 'calcular', description: CALC_DESCRIPTION, inputSchema: jsonSchemaOf(CALC_FIELDS),
    async call(/** @type {any} */ args) {
      try { return text(calcText(calcularExpressao(args?.expressao || '', args?.graus === true))); }
      catch (error) { return erroTexto(error); }
    },
  }];
  const lerConcessao = (/** @type {string|undefined} */ valor) => {
    try { const g = JSON.parse(valor || ''); return g && typeof g.url === 'string' && typeof g.token === 'string' ? g : null; }
    catch { return null; }
  };
  const concessaoAtividade = lerConcessao(env.LEARNING_DESK_ACTIVITY_BRIDGE);
  const grant = urlAtividade(concessaoAtividade) ? concessaoAtividade : null;
  /* Só na conversa da matéria e na do livro: a lateral tem a lista curta dela. */
  if (grant && env.LEARNING_DESK_PDF_ONLY !== '1') tools.push({
    name: 'conferir_conta', description: CONFERIR_DESCRIPTION, inputSchema: jsonSchemaOf(CONFERIR_FIELDS),
    async call(/** @type {any} */ args) {
      try { return text(textoDaConferencia(conferirConta(args), idioma)); }
      catch (error) { return erroTexto(error); }
    },
  });
  if (env.SUMMA_BOOK_ONLY === '1') {
    if (grant) tools.push(
      {name: 'ler_livro', description: LIVRO_DESCRIPTION, inputSchema: jsonSchemaOf(LIVRO_FIELDS), async call(/** @type {any} */ args) {
        try {
          const {resposta, dados} = await chamarPonte(substituirFim(grant.url, '/book-page'), grant.token, {pagina: args?.pagina, livro: env.SUMMA_BOOK_ID});
          return dados && resposta.ok && !dados.error ? text(livroText(dados)) : text(String(dados?.error || resposta.status), {isError: true});
        } catch (error) { return erroTexto(error); }
      }},
      {name: 'ver_figura', description: FIGURE_DESCRIPTION, inputSchema: jsonSchemaOf(FIGURE_FIELDS), async call(/** @type {any} */ args) {
        try { const r = await verFigura(grant, args); return {content: [{type: 'image', data: r.screenshot?.data || '', mimeType: r.screenshot?.mimeType || 'image/png'}, {type: 'text', text: figureText(r)}]}; }
        catch (error) { return erroTexto(error); }
      }},
    );
    return tools;
  }
  const materialBruto = lerConcessao(env.LEARNING_DESK_MATERIAL_BRIDGE);
  const concessaoMaterial = urlMaterial(materialBruto) ? materialBruto : null;
  const cartaoBruto = lerConcessao(env.LEARNING_DESK_CARD_BRIDGE);
  const concessaoCartao = urlAtividade(cartaoBruto) ? cartaoBruto : null;
  const ferramentasPdf = () => [
    {name: 'ler_pdf', description: PDF_DESCRIPTION, inputSchema: jsonSchemaOf(PDF_FIELDS), async call(/** @type {any} */ args) {
      try { return lerPdfConteudo(await lerPdfPaginas(grant, args)); }
      catch (error) { return text(toolErrorText(error, ERROS_PT.pdfReadUnavailable), {isError: true}); }
    }},
    {name: 'buscar_material', description: SEARCH_DESCRIPTION, inputSchema: jsonSchemaOf(SEARCH_FIELDS), async call(/** @type {any} */ args) {
      try { return text(searchText(await buscarMaterial(grant, args))); } catch (error) { return erroTexto(error); }
    }},
    {name: 'listar_materiais', description: MATERIALS_DESCRIPTION, inputSchema: jsonSchemaOf(MATERIALS_FIELDS), async call() {
      try { return text(materialsText(await listarMateriais(grant))); } catch (error) { return erroTexto(error); }
    }},
    {name: 'ler_caderno', description: NOTEBOOK_DESCRIPTION, inputSchema: jsonSchemaOf(NOTEBOOK_FIELDS), async call(/** @type {any} */ args) {
      try {
        const r = await lerCadernoPagina(grant, args);
        return {content: [{type: 'text', text: notebookPageText(r)}, {type: 'image', data: r.image, mimeType: 'image/png'}]};
      } catch (error) { return text(toolErrorText(error, ERROS_PT.notebookReadFailed), {isError: true}); }
    }},
  ];
  let recusasSeguidas = 0;
  const ferramentasCartao = () => [
    {name: 'quiz', description: QUIZ_DESCRIPTION, inputSchema: jsonSchemaOf({...QUIZ_FIELDS, conferir: GABARITO_FIELD}), async call(/** @type {any} */ args) {
      const pedido = cartaoSemEscapeEmDobro(args || {});
      const {conferir: _conferir, ...cartao} = pedido;
      /* Recusa não é erro: `isError` poria uma falha à vista do aluno. */
      const motivo = motivoDoGabarito(pedido, idioma);
      recusasSeguidas = motivo ? recusasSeguidas + 1 : 0;
      if (motivo) return text(textoDaRecusa(motivo, recusasSeguidas, idioma));
      try { const r = await mostrarCartao(concessaoCartao, 'quiz', cartao); return text(CARTAO_MOSTRADO, {details: {cardId: r.id}}); }
      catch (error) { return erroTexto(error); }
    }},
    {name: 'perguntar', description: ASK_DESCRIPTION, inputSchema: jsonSchemaOf(ASK_FIELDS), async call(/** @type {any} */ args) {
      try { const r = await mostrarCartao(concessaoCartao, 'ask', cartaoSemEscapeEmDobro(args)); return text(CARTAO_MOSTRADO, {details: {cardId: r.id}}); }
      catch (error) { return erroTexto(error); }
    }},
  ];
  if (env.LEARNING_DESK_PDF_ONLY === '1') {
    if (grant) tools.push(...ferramentasPdf());
    if (concessaoCartao) tools.push(...ferramentasCartao());
    return tools;
  }
  if (concessaoCartao) tools.push(...ferramentasCartao());
  const arquivoGG = String(env.LEARNING_DESK_GGB_BRIDGE || '').trim();
  if (arquivoGG) tools.push({
    name: 'geogebra', description: guiaGG.description, inputSchema: jsonSchemaOf(guiaGG.fields),
    async call(/** @type {any} */ args) {
      const action = String(args?.action || '');
      const command = typeof args?.command === 'string' ? args.command : '';
      if (action === 'run' && !command.trim()) return text(guiaGG.missingCommandText);
      try {
        const data = await chamarGeogebra(arquivoGG, action, {command, continuar: args?.continuar === true});
        if (action === 'screenshot') return {content: [{type: 'image', data: String(data.png || ''), mimeType: 'image/png'}, {type: 'text', text: guiaGG.shotText}]};
        return text(action === 'run' ? guiaGG.runText(data, command) : guiaGG.stateText(data));
      } catch (error) {
        const fechada = /** @type {any} */ (error)?.code === 'BRIDGE_CLOSED';
        return text(guiaGG.unavailableText(fechada ? guiaGG.bridgeClosed : String(/** @type {any} */ (error)?.message || error)), {isError: true});
      }
    },
  });
  if (grant) tools.push(
    {name: 'previsualizar_atividade', description: PREVIEW_DESCRIPTION, inputSchema: jsonSchemaOf(PREVIEW_FIELDS), async call(/** @type {any} */ args) {
      try {
        const r = await previsualizarAtividade(grant, args);
        if (!r.screenshot?.data) return text(previewText(r));
        return {content: [{type: 'image', data: r.screenshot.data, mimeType: r.screenshot.mimeType}, {type: 'text', text: previewText(r)}]};
      } catch (error) { return erroTexto(error); }
    }},
    {name: 'criar_atividade', description: CREATE_DESCRIPTION, inputSchema: jsonSchemaOf(CREATE_FIELDS), async call(/** @type {any} */ args) {
      try { return text(publishedText(await publicarAtividade(grant, args), args?.kind)); }
      catch (error) { return erroTexto(error); }
    }},
    {name: 'criar_peca', description: PIECE_DESCRIPTION, inputSchema: jsonSchemaOf(PIECE_FIELDS), async call(/** @type {any} */ args) {
      try { return text(piecePublishedText(await publicarAtividade(grant, args, {piece: true}))); }
      catch (error) { return erroTexto(error); }
    }},
    {name: 'ver_peca', description: VIEW_PIECE_DESCRIPTION, inputSchema: jsonSchemaOf(VIEW_PIECE_FIELDS), async call(/** @type {any} */ args) {
      try {
        const r = await verPeca(grant, args);
        const conteudo = [];
        if (r.screenshot) conteudo.push({type: 'image', data: r.screenshot.data, mimeType: r.screenshot.mimeType});
        conteudo.push({type: 'text', text: pieceViewText(r)});
        return {content: conteudo};
      } catch (error) { return erroTexto(error); }
    }},
    {name: 'ver_figura', description: FIGURE_DESCRIPTION, inputSchema: jsonSchemaOf(FIGURE_FIELDS), async call(/** @type {any} */ args) {
      try {
        const r = await verFigura(grant, args);
        if (!r.screenshot?.data) return text(figureText(r));
        return {content: [{type: 'image', data: r.screenshot.data, mimeType: r.screenshot.mimeType}, {type: 'text', text: figureText(r)}]};
      } catch (error) { return erroTexto(error); }
    }},
    {name: 'propor_revisao', description: REVIEW_DESCRIPTION, inputSchema: jsonSchemaOf(REVIEW_FIELDS), async call(/** @type {any} */ args) {
      try { return text(proposalText(await proporRevisao(grant, args))); } catch (error) { return erroTexto(error); }
    }},
    ...ferramentasPdf().slice(0, 3),
    {name: 'ver_progresso', description: PROGRESS_DESCRIPTION, inputSchema: jsonSchemaOf(PROGRESS_FIELDS), async call() {
      try { return text(progressText(await verProgresso(grant))); } catch (error) { return erroTexto(error); }
    }},
    ferramentasPdf()[3],
  );
  if (concessaoMaterial) tools.push(
    {name: 'criar_pdf', description: PDF_CREATE_DESCRIPTION, inputSchema: jsonSchemaOf(PDF_CREATE_FIELDS), async call(/** @type {any} */ args) {
      try { return text(pdfCreateText(await criarPdf(concessaoMaterial, args))); }
      catch (error) { return text(toolErrorText(error, ERROS_PT.pdfBridgeFailed), {isError: true}); }
    }},
    {name: 'salvar_nota', description: NOTES_DESCRIPTION, inputSchema: jsonSchemaOf(NOTES_FIELDS), async call(/** @type {any} */ args) {
      try { return text(noteText(await salvarNota(concessaoMaterial, args))); } catch (error) { return erroTexto(error); }
    }},
  );
  return tools;
}

/* ---- protocolo JSON-RPC por linha (protocol.mjs fiel) ---- */

/** @param {any[]} tools @param {Record<string, string|undefined>} env */
export function criarServidorMcp(tools, env) {
  const logger = (/** @type {any} */ linha) => process.stderr.write(`${JSON.stringify({ts: new Date().toISOString(), level: 'info', msg: 'mesa-mcp', linha})}\n`);
  const porNome = new Map(tools.map((/** @type {any} */ t) => [t.name, t]));
  /** @param {any} pedido */
  async function tratarLinha(pedido) {
    if (!pedido || typeof pedido !== 'object') return null;
    const id = pedido.id ?? null;
    const reply = (/** @type {any} */ resultado) => ({jsonrpc: '2.0', id, result: resultado});
    const replyError = (/** @type {number} */ code, /** @type {string} */ message) => ({jsonrpc: '2.0', id, error: {code, message}});
    try {
      const method = String(pedido.method || '');
      if (method === 'initialize') {
        return reply({
          protocolVersion: pedido.params?.protocolVersion || '2024-11-05',
          capabilities: {tools: {}},
          serverInfo: {name: 'mesa', version: '1'},
        });
      }
      if (method === 'ping') return reply({});
      if (method === 'tools/list') {
        return reply({tools: tools.map((/** @type {any} */ t) => ({name: t.name, description: t.description, inputSchema: t.inputSchema}))});
      }
      if (method === 'tools/call') {
        const nome = String(pedido.params?.name || '');
        const ferramenta = porNome.get(nome);
        if (!ferramenta) return replyError(-32602, `unknown tool: ${nome}`);
        return reply(await ferramenta.call(pedido.params?.arguments || {}));
      }
      if (method.startsWith('notifications/')) return null;
      return replyError(-32601, `method not found: ${method}`);
    } catch (error) {
      logger({method: pedido.method, erro: String(/** @type {any} */ (error)?.message || error)});
      return replyError(-32603, `internal error: ${String(/** @type {any} */ (error)?.message || error)}`);
    }
  }
  void env;
  return tratarLinha;
}

const env = process.env;
const tratarLinha = criarServidorMcp(mesaTools(env), env);
if (String(process.argv[1] || '').endsWith('mesa-mcp.mjs')) {
  const rl = await import('node:readline');
  const linhas = rl.createInterface({input: process.stdin, crlfDelay: Infinity});
  for await (const linha of linhas) {
    if (!linha.trim()) continue;
    let pedido;
    try { pedido = JSON.parse(linha); } catch { continue; }
    const resposta = await tratarLinha(pedido);
    if (resposta) process.stdout.write(`${JSON.stringify(resposta)}\n`);
  }
}
