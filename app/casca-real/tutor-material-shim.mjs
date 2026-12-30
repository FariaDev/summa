// @ts-check
/* Reabertura 20/12 (D30 / fix 473): produtor fiel de `onTutorMaterial`.
   Porte de `desk/boot-host.mts:389-417` (`materialEvent` +
   `prepareTutorMaterial`) com a validação do pedido da ponte do material
   (`desk/tutor-materials.cjs:9-48`). O MCP `criar_pdf` chega ao shim como
   `pdf-create` (`mesa.rs` → `casca-mesa-pedido`): aqui ele confere o pedido,
   roda o `checkMaterial` fiel, resolve modelo/opções, cria o rascunho no
   workspace Livre ou na matéria e emite o evento `tutor-material` aos
   ouvintes de `desk.onTutorMaterial`. Embutido em `casca.html` por
   `scripts/gerar-shim-casca.mjs`; testável em Node pelas deps injetadas. */
import {MODEL_IDS, isKnownModel, normalizeOptions, resolveModel} from './src/materials/model.mjs';
import {descreverRecebido} from './figura-shim.mjs';
import {ID_LIVRE} from './livre-shim.mjs';

const MAX_BYTES_MATERIAL_TUTOR = 1100000;
const MAX_OPCOES_BYTES_MATERIAL_TUTOR = 2000;

/* Textos dos catálogos fiéis (`src/locales/pt-BR.json` e `en.json`), no
   idioma do tutor (o `tutorText` da ponte fiel, `language-host.cjs:48`). */
const TEXTOS_MATERIAL_TUTOR = {
  'pt-BR': {
    sessionChanged: 'A sessão mudou; prepare o PDF na sessão atual.',
    prepCancelled: 'Preparação cancelada.',
    busy: 'Aguarde a operação em andamento terminar.',
    badContent: 'Conteúdo de PDF inválido.',
    freewsNotFound: 'workspace livre não encontrado',
    bridgeInvalid: 'Pedido de PDF inválido: {field} recebeu {received}; esperado {expected}.',
    bridgeTooBig: 'Conteúdo acima do limite: o pedido passa de {max} bytes.',
    bridgeFailed: 'Não foi possível gerar o PDF.',
  },
  en: {
    sessionChanged: 'The session changed; prepare the PDF in the current session.',
    prepCancelled: 'Preparation cancelled.',
    busy: 'Wait for the operation in progress to finish.',
    badContent: 'Invalid PDF content.',
    freewsNotFound: 'Explore workspace not found',
    bridgeInvalid: 'Invalid PDF request: {field} received {received}; expected {expected}.',
    bridgeTooBig: 'Content over the limit: the request is larger than {max} bytes.',
    bridgeFailed: 'Could not create the PDF.',
  },
};

/**
 * @param {string} idioma @param {string} chave @param {Record<string, unknown>} [variaveis]
 * @returns {string}
 */
function textoMaterialTutorEm(idioma, chave, variaveis = {}) {
  const tabela = TEXTOS_MATERIAL_TUTOR[idioma === 'en' ? 'en' : 'pt-BR'];
  return tabela[chave].replace(/\{(\w+)\}/g, (_marca, nome) => String(variaveis[nome] ?? `{${nome}}`));
}

const isText = (/** @type {unknown} */ value, /** @type {number} */ max) =>
  typeof value === 'string' && value.trim() !== '' && value.length <= max;
const isOptions = (/** @type {unknown} */ value) =>
  !!value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(value).length <= MAX_OPCOES_BYTES_MATERIAL_TUTOR;

/** Os campos do pedido de PDF (`tutor-materials.cjs` PDF_FIELDS). @type {() => Array<[string, (value: unknown) => boolean, string]>} */
const CAMPOS_PEDIDO_MATERIAL = () => [
  ['title', (value) => isText(value, 120), 'string(1..120)'],
  ['markdown', (value) => isText(value, 262144), 'string(1..262144)'],
  ['modelo', (value) => value === undefined || (typeof value === 'string' && isKnownModel(value)), MODEL_IDS.join('|')],
  ['opcoes', (value) => value === undefined || isOptions(value), 'object(JSON ..2000)'],
];

/**
 * O `pdfRequestProblem` fiel (`tutor-materials.cjs:44`): o primeiro campo
 * fora do formato, ou `null` quando está tudo certo.
 * @param {unknown} payload
 * @returns {{field: string, received: string, expected: string} | null}
 * @example problemaPedidoMaterialTutor({title: 'Resumo', markdown: '# a'}) // null
 */
function problemaPedidoMaterialTutor(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {field: 'payload', received: descreverRecebido(payload), expected: 'object'};
  }
  const cru = /** @type {Record<string, unknown>} */ (payload);
  const errado = CAMPOS_PEDIDO_MATERIAL().find(([field, valid]) => !valid(cru[field]));
  return errado
    ? {field: errado[0], received: descreverRecebido(cru[errado[0]]), expected: errado[2]}
    : null;
}

/**
 * O produtor de `onTutorMaterial` sobre as deps do host (loja Livre,
 * matéria, validação e ouvintes): `preparar(pedido, {signal})` é o
 * `prepareTutorMaterial` fiel, chamado pelo `pdf-create` da ponte mesa.
 * @param {{
 *   escopoAtual: () => {courseId: string, session: string, freeSessionId: string},
 *   escopoVigente: (escopo: {courseId: string, session: string, freeSessionId: string}) => boolean,
 *   comMutacao: <T>(operacao: () => Promise<T>) => Promise<T>,
 *   conferirMaterial: (pedido: {title: string, markdown: string}) => Promise<{diagnostics: any[], blocking: any[], message: string, templateHash: string, markdown?: string}>,
 *   ultimoModeloPdf: () => {model?: string, options?: Record<string, any>} | null,
 *   atualizarWorkspaceLivre: (freeSessionId: string, patch: {pdfDraft: Record<string, any>}) => Promise<Record<string, any>>,
 *   payloadWorkspaceLivre: (registro: Record<string, any>) => Promise<Record<string, any>> | Record<string, any>,
 *   prepararRascunhoCurso: (escopo: {courseId: string, session: string}, pedido: {title: string, markdown: string, model: string, options: Record<string, any>, modelSource: string}) => Promise<Record<string, any>> | Record<string, any>,
 *   emitirEvento: (escopo: {courseId: string, session: string}, carga: Record<string, any>) => void,
 *   novoId?: () => string,
 *   idioma?: () => string,
 *   resolverModelo?: typeof resolveModel,
 *   normalizarOpcoes?: typeof normalizeOptions,
 * }} deps
 * @returns {{preparar: (pedido: Record<string, any>, opcoes?: {signal?: AbortSignal}) => Promise<Record<string, any>>}}
 */
export function criarProdutorTutorMaterial(deps) {
  const {
    escopoAtual, escopoVigente, comMutacao, conferirMaterial, ultimoModeloPdf,
    atualizarWorkspaceLivre, payloadWorkspaceLivre, prepararRascunhoCurso, emitirEvento,
    novoId = () => crypto.randomUUID(),
    idioma = () => 'pt-BR',
    resolverModelo = resolveModel,
    normalizarOpcoes = normalizeOptions,
  } = deps;
  const texto = (chave, variaveis) => textoMaterialTutorEm(idioma(), chave, variaveis);

  /**
   * O `prepareTutorMaterial` fiel (`boot-host.mts:391-412`).
   * @param {Record<string, any>} pedido
   * @param {{signal?: AbortSignal}} [opcoes]
   */
  async function preparar(pedido, {signal} = {}) {
    const problema = problemaPedidoMaterialTutor(pedido);
    if (problema) throw new Error(texto('bridgeInvalid', problema));
    if (typeof TextEncoder === 'function') {
      const tamanho = new TextEncoder().encode(JSON.stringify(pedido)).length;
      if (tamanho > MAX_BYTES_MATERIAL_TUTOR) throw new Error(texto('bridgeTooBig', {max: MAX_BYTES_MATERIAL_TUTOR}));
    }
    const escopo = escopoAtual();
    const {title, markdown, modelo, opcoes} = pedido;
    try {
      return await comMutacao(async () => {
        if (!escopoVigente(escopo)) throw new Error(texto('sessionChanged'));
        if (signal?.aborted) throw new Error(texto('prepCancelled'));
        const checked = await conferirMaterial({title, markdown});
        if (signal?.aborted) throw new Error(texto('prepCancelled'));
        if (!escopoVigente(escopo)) throw new Error(texto('sessionChanged'));
        /* Pedido do tutor → último modelo da matéria/sessão → Livre; as
           opções do pedido valem sobre as do último modelo, que só voltam
           se for o mesmo (boot-host.mts:399-402). */
        const last = ultimoModeloPdf();
        const picked = resolverModelo({requested: modelo, last: last?.model});
        const options = normalizarOpcoes(picked.id, opcoes !== undefined ? opcoes : (last && last.model === picked.id ? last.options : undefined));
        const draft = {id: novoId(), title, markdown, model: picked.id, options, modelSource: picked.source};
        const validation = {diagnostics: checked.diagnostics, templateHash: checked.templateHash};
        if (escopo.courseId === ID_LIVRE) {
          let workspace;
          try {
            workspace = await atualizarWorkspaceLivre(escopo.freeSessionId, {pdfDraft: draft});
          } catch (erro) {
            const codigo = erro && typeof erro === 'object' ? /** @type {any} */ (erro).code : '';
            if (codigo === 'NOT_FOUND') throw new Error(texto('freewsNotFound'));
            if (codigo === 'BAD_DRAFT') throw new Error('conteúdo do PDF inválido');
            throw erro;
          }
          const workspacePayload = await payloadWorkspaceLivre(workspace);
          emitirEvento(escopo, {status: 'prepared', draft, workspace: workspacePayload, ...validation});
        } else {
          const tituloCurso = typeof title === 'string' ? title : '';
          if (!tituloCurso.trim() || tituloCurso.length > 120 || typeof markdown !== 'string' || !markdown.trim() || markdown.length > 262144) {
            throw new Error(texto('badContent'));
          }
          const prepared = await prepararRascunhoCurso(escopo, {
            title, markdown, model: draft.model, options: draft.options, modelSource: draft.modelSource,
          });
          emitirEvento(escopo, {status: 'prepared', draft: prepared, ...validation});
        }
        return {
          prepared: true, reviewRequired: true, title: draft.title, model: draft.model, options: draft.options,
          ...validation,
          message: Array.isArray(checked.blocking) && checked.blocking.length
            ? checked.message
            : 'Conteúdo pronto no diálogo de PDF. O usuário deve revisar e clicar em Salvar PDF e abrir. O arquivo PDF ainda não foi salvo.',
        };
      });
    } catch (erro) {
      if (erro && typeof erro === 'object' && /** @type {any} */ (erro).code === 'BUSY') {
        throw new Error(texto('busy'));
      }
      throw erro;
    }
  }

  return {preparar};
}

export {problemaPedidoMaterialTutor, textoMaterialTutorEm, TEXTOS_MATERIAL_TUTOR};
