// @ts-check
/* Cartões e atividades do tutor (Etapa B.7): porta de `desk/card-store.cjs`,
   `card-session.cjs`, `activity-store.cjs` (índice/estado), `activity-document.cjs`
   (montagem do documento) sobre a loja isolada. Os scripts da página e o
   lockdown são o texto 1:1 da 1.5.3 (`activity-page-script.mjs` /
   `activity-lockdown-script.mjs`, gerados da fonte). A escrita do documento
   vai ao comando Rust `casca_atividade_doc_gravar` e é servida pelo protocolo
   `mesa-activity://` (um site por revisão, como na 1.5.3).
 *
 * Limite nomeado (DECISÃO B.7 nº 3): a medição de prévia (`publishPreview` com
 * quadro real, console, altura) é do motor do agente, fora do recorte; o
 * rascunho medido é guardado no mapa em memória (`activity-preview-drafts.cjs`,
 * via `registrarPreviaMedida`), publicado pela prévia e a prévia desconhecida
 * devolve o mesmo erro do host. Os cartões nascem da ponte do tutor no chat
 * (DECISÃO B.7 nº 6); responder/descartar/concluir/guardar são reais. */

import {criarFilaDeLojas} from './fila-lojas.mjs';
import {HOST_CSS, RUNTIME_SCRIPT} from './activity-page-script.mjs';
import {LOCKDOWN_SCRIPT} from './activity-lockdown-script.mjs';
import {normalizarPeca, idAtividadeSeguro, revisarEstadoPeca} from './peca-shim.mjs';
import {descreverRecebido} from './figura-shim.mjs';
import {mensagemTutor} from './tutor-fake.mjs';

/** SHA-256 hex (a chave da sessão do cartão e o hash do documento). */
const sha256HexTexto = (texto) => {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const bytes = new TextEncoder().encode(texto);
  const comBitlen = bytes.length + 1 + ((56 - ((bytes.length + 1) % 64) + 64) % 64) + 8;
  const msg = new Uint8Array(comBitlen);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const vista = new DataView(msg.buffer);
  vista.setUint32(comBitlen - 8, Math.floor(bytes.length / 0x20000000));
  vista.setUint32(comBitlen - 4, bitlenDe(bytes.length));
  const w = new Int32Array(64);
  let h0 = 0x6a09e667; let h1 = 0xbb67ae85; let h2 = 0x3c6ef372; let h3 = 0xa54ff53a;
  let h4 = 0x510e527f; let h5 = 0x9b05688c; let h6 = 0x1f83d9ab; let h7 = 0x5be0cd19;
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let bloco = 0; bloco < comBitlen; bloco += 64) {
    for (let i = 0; i < 16; i++) w[i] = vista.getInt32(bloco + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h0; let b = h1; let c = h2; let d = h3; let e = h4; let f = h5; let g = h6; let h = h7;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + (K[i] | 0) + w[i]) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return [h0, h1, h2, h3, h4, h5, h6, h7].map(hex).join('');
};
const bitlenDe = (n) => (n * 8) >>> 0;

const ehObjetoCartao = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const bytesUtf8 = (v) => new TextEncoder().encode(String(v)).length;
const invalido = (campo, recebido, esperado) => new Error(
  `Atividade: ${campo} recebeu ${JSON.stringify(recebido)}; esperado ${esperado}.`,
);

const MAX_TITULO_SPEC = 160;
const MAX_OBJETIVO_SPEC = 300;
const MAX_ALTERNATIVA_SPEC = 8000;
const MAX_HTML_SPEC = 51200;
const MAX_CSS_SPEC = 32768;
const MAX_JS_SPEC = 32768;
const MAX_SPEC_BYTES = 65536;
const MAX_ITENS_ATIVIDADE = 200;
const MAX_VALORES_ESTADO = 16384;
const MAX_TENTATIVA_ESTADO = 4096;
const MAX_ENVELOPE_ESTADO = 21504;
const MAX_CARTOES = 200;

/* Rascunhos de prévia em memória (porta de `desk/activity-preview-drafts.cjs`):
   TTL de 30 min (`:22`), teto de 32 (`:23`), id `prv-` + 12 hex (`:24,103-105`),
   escopo pela conversa (`:85-95`) e conteúdo separado dos textos (`:25,30,
   39-53`). O rascunho é somente leitura: `resolve`/`draftSpec` devolvem cópia. */
const PATTERN_PREVIA_ATIVIDADE = /^prv-[a-z0-9]{8,24}$/;
const RASCUNHO_PREVIA_TTL_MS = 30 * 60 * 1000;
const RASCUNHO_PREVIA_MAX = 32;
/* Lista literal do `contentOf` fiel (`desk/activity-preview-drafts.cjs:25`):
   `peca` fica fora do rascunho. Na 1.5.3 a peça chega ao kit pelo spec direto
   normalizado no `previewSpec` (`desk/activity-preview.cjs:67-81`) e consumido
   pelo documento (`desk/activity-document.cjs:66-97`); a publicação de peça vai
   pelo spec direto da rota `/peca` (`desk/activity-piece.cjs:16-26`;
   `desk/activity-bridge.cjs:320`), não pelo rascunho da prévia. */
const RASCUNHO_PREVIA_CAMPOS_CONTEUDO = ['html', 'css', 'js', 'katex', 'kind', 'charts'];
const RASCUNHO_PREVIA_CAMPOS_TEXTO = ['title', 'objective', 'alternativeMarkdown'];
const invalidoRascunho = (campo, valor, esperado) => new Error(
  `${campo} inválido: recebido ${descreverRecebido(valor)}; esperado ${esperado}`,
);

/* Textos dos catálogos fiéis (`desk/src/locales/{pt-BR,en}.json:638-667`):
   `err.activity.*` usados pelo cartão, pela loja e pelos canais do host. */
const TEXTOS_ATIVIDADE = {
  'pt-BR': {
    naoPublicada: 'A sessão mudou; a atividade não foi publicada.',
    pieceRecording: 'A peça retornou {received}; esperadas duas gravações idênticas de 1 a 400 passos.',
    pieceBlocked: 'A peça não foi publicada por aviso bloqueante: {reasons}',
    publishConsoleErrors: 'O quadro tem {count} erro(s) no console e não foi publicado: {first} Corrija o html/js e rode a prévia de novo.',
    callerMissing: 'A chamada do tutor veio sem identidade: recebido {received}; esperado toolCallId não vazio.',
    sessionChangedPublishing: 'A sessão mudou durante a publicação.',
    sessionChangedNotSaved: 'A sessão mudou; o estado não foi salvo.',
    sessionChangedReopen: 'A sessão mudou; reabra a atividade.',
    sessionChanged: 'A sessão mudou.',
    documentInvalid: 'O documento da atividade {id} (versão {version}) não pôde ser aberto.',
    reviewMissing: 'atividade de revisão não encontrada nesta sessão.',
    limitReview: 'a sessão já tem {max} itens; não é possível publicar a revisão.',
    limitActivities: 'a sessão já tem {max} atividades; não é possível publicar mais nesta sessão.',
    missing: 'atividade ou versão não encontrada.',
    stale: 'versão da atividade mudou; reabra antes de salvar.',
    corruptFile: 'Arquivo de atividade ilegível: {name}.',
    corruptIndex: 'O índice de atividades não confere com esta sessão.',
    corruptState: 'O estado das atividades está ilegível.',
    docMissing: 'O documento da atividade {id} (versão {version}) não foi encontrado.',
    docMismatch: 'O documento da atividade {id} (versão {version}) não confere com o índice.',
    previewConflict: 'Mande previaId sozinho ou html/css/js completos, não os dois: a prévia já carrega o conteúdo. Nada foi publicado.',
    previewIdInvalid: 'Prévia: previaId recebeu {received}; esperado um id de prévia desta conversa (prv-…).',
    previewMissing: 'A prévia {received} não existe mais ou é de outra conversa; envie html/css/js completos ou rode a prévia de novo.',
    field: 'Atividade: {field} recebeu {received}; esperado {expected}.',
    specEmpty: 'A atividade precisa de html ou js: os dois vieram vazios.',
    specTooBig: 'A atividade tem {bytes} bytes e passa do teto de {max}.',
    stateTooBig: 'O estado da atividade tem {bytes} bytes e passa do teto de {max}.',
    partTooBig: '{field} do estado tem {bytes} bytes e passa do teto de {max}.',
    badRevision: 'Atividade de revisão inválida: recebido {received}; esperado o id de uma atividade desta sessão.',
  },
  en: {
    naoPublicada: 'The session changed; the activity was not published.',
    pieceRecording: 'The piece returned {received}; expected two identical recordings with 1 to 400 steps.',
    pieceBlocked: 'The piece was not published due to a blocking warning: {reasons}',
    publishConsoleErrors: 'The board has {count} console error(s) and was not published: {first} Fix the html/js and run the preview again.',
    callerMissing: 'The tutor call has no identity: received {received}; expected a non-empty toolCallId.',
    sessionChangedPublishing: 'The session changed while publishing.',
    sessionChangedNotSaved: 'The session changed; the state was not saved.',
    sessionChangedReopen: 'The session changed; reopen the activity.',
    sessionChanged: 'The session changed.',
    documentInvalid: 'The document for activity {id} (version {version}) could not be opened.',
    reviewMissing: 'review activity not found in this session.',
    limitReview: 'the session already has {max} items; the review cannot be published.',
    limitActivities: 'the session already has {max} activities; no more can be published in this session.',
    missing: 'activity or version not found.',
    stale: 'the activity version changed; reopen it before saving.',
    corruptFile: 'Unreadable activity file: {name}.',
    corruptIndex: 'The activity index does not match this session.',
    corruptState: 'The activity state is unreadable.',
    docMissing: 'The document for activity {id} (version {version}) was not found.',
    docMismatch: 'The document for activity {id} (version {version}) does not match the index.',
    previewConflict: 'Send previaId alone or the full html/css/js, not both: the preview already carries the content. Nothing was published.',
    previewIdInvalid: 'Preview: previaId received {received}; expected a preview id from this conversation (prv-…).',
    previewMissing: 'Preview {received} no longer exists or belongs to another conversation; send the full html/css/js or run the preview again.',
    field: 'Activity: {field} received {received}; expected {expected}.',
    specEmpty: 'The activity needs html or js: both came empty.',
    specTooBig: 'The activity has {bytes} bytes, over the cap of {max}.',
    stateTooBig: 'The activity state has {bytes} bytes, over the cap of {max}.',
    partTooBig: 'State {field} has {bytes} bytes, over the cap of {max}.',
    badRevision: 'Invalid revision activity: received {received}; expected the id of an activity in this session.',
  },
};
const textoAtividadeEm = (idioma, chave, variaveis = {}) => {
  const tabela = TEXTOS_ATIVIDADE[idioma === 'en' ? 'en' : 'pt-BR'];
  return tabela[chave].replace(/\{(\w+)\}/g, (_marca, nome) => String(variaveis[nome] ?? `{${nome}}`));
};

/* `ActivityStoreError` fiel (`desk/activity-store.cjs:59-66`): name, code,
   details (null quando ausente). */
function erroLojaAtividade(codigo, mensagem, detalhes) {
  const erro = new Error(mensagem);
  erro.name = 'ActivityStoreError';
  // @ts-ignore campo de erro do store fiel
  erro.code = codigo;
  // @ts-ignore campo de erro do store fiel
  erro.details = detalhes || null;
  return erro;
}

/* A 1.5.3 lança mensagens marcadas (`message`/`uiMsg`) e quem exibe traduz
   pelo seu catálogo: o renderer pelo idioma da UI (`desk/src/i18n.mjs:258`) e
   a ponte do tutor por `tutorText` no idioma do tutor
   (`desk/activity-bridge.cjs:341`; `desk/language-host.cjs:48`). O porte
   pré-localiza pelo idioma recebido; guardamos a chave e os argumentos no
   próprio erro para o boundary do tutor re-renderizar no idioma dele
   (`traduzirErroAtividade`), sem mudar o texto dos canais já localizados. */
function marcarErroCatalogo(erro, chave, variaveis = {}) {
  // @ts-ignore campos de tradução do erro de catálogo fiel
  erro.chaveAtividade = chave;
  // @ts-ignore campos de tradução do erro de catálogo fiel
  erro.argumentosAtividade = variaveis;
  return erro;
}
function erroCatalogoEm(codigo, idioma, chave, variaveis = {}, detalhes) {
  return marcarErroCatalogo(
    erroLojaAtividade(codigo, textoAtividadeEm(idioma, chave, variaveis), detalhes),
    chave,
    variaveis,
  );
}
function erroMensagemCatalogoEm(idioma, chave, variaveis = {}) {
  return marcarErroCatalogo(new Error(textoAtividadeEm(idioma, chave, variaveis)), chave, variaveis);
}
/* Boundary do tutor (`aoPedidoMesa`): re-renderiza um erro de catálogo
   atividade/peça no idioma do tutor (pt-BR ou en); erros fora do catálogo
   (invalidValue/fs/Rust, já em texto plano na 1.5.3) passam intactos, como
   o `tutorText` fiel. */
function traduzirErroAtividade(erro, idioma) {
  const alvo = idioma === 'en' ? 'en' : 'pt-BR';
  const chave = erro && typeof erro === 'object' ? /** @type {any} */ (erro).chaveAtividade : '';
  if (typeof chave === 'string' && chave && TEXTOS_ATIVIDADE[alvo] && Object.hasOwn(TEXTOS_ATIVIDADE[alvo], chave)) {
    return textoAtividadeEm(alvo, chave, /** @type {any} */ (erro).argumentosAtividade || {});
  }
  return erro instanceof Error ? erro.message : String(erro ?? '');
}

/**
 * @param {{ttlMs?: number, max?: number, now?: () => number}} [opcoes]
 * @returns {{remember: (scope: {conversationId?: string} | undefined, spec: object) => string,
 *   registrar: (scope: {conversationId?: string} | undefined, previaId: string, spec: object) => string,
 *   resolve: (scope: {conversationId?: string} | undefined, previewId: string) => Record<string, any> | null,
 *   draftSpec: (scope: {conversationId?: string} | undefined, previewId: string) => Record<string, any> | null,
 *   clear: () => void, size: () => number}}
 */
function criarRascunhosPreviaAtividade({
  ttlMs = RASCUNHO_PREVIA_TTL_MS, max = RASCUNHO_PREVIA_MAX, now = Date.now,
} = {}) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw invalidoRascunho('ttlMs', ttlMs, 'número positivo');
  if (!Number.isInteger(max) || max < 1) throw invalidoRascunho('max', max, 'inteiro positivo');
  /** @type {Map<string, {conversationId: string, content: Record<string, any>, texts: Record<string, any>, at: number}>} */
  const rascunhos = new Map();
  const conversationOf = (scope) => (
    scope && typeof scope.conversationId === 'string' && scope.conversationId.trim() ? scope.conversationId : ''
  );
  const prune = () => {
    const at = now();
    for (const [id, rascunho] of rascunhos) {
      if (at - rascunho.at > ttlMs) rascunhos.delete(id);
    }
    while (rascunhos.size > max) rascunhos.delete(rascunhos.keys().next().value);
  };
  const entryOf = (scope, previewId) => {
    if (typeof previewId !== 'string' || !PATTERN_PREVIA_ATIVIDADE.test(previewId)) return null;
    const rascunho = rascunhos.get(previewId);
    if (!rascunho) return null;
    if (now() - rascunho.at > ttlMs) {
      rascunhos.delete(previewId);
      return null;
    }
    if (rascunho.conversationId !== conversationOf(scope)) return null;
    return rascunho;
  };
  const conteudoDe = (spec) => {
    const conteudo = {};
    for (const campo of RASCUNHO_PREVIA_CAMPOS_CONTEUDO) {
      if (spec && spec[campo] !== undefined) conteudo[campo] = spec[campo];
    }
    return conteudo;
  };
  const textosDe = (spec) => {
    const textos = {};
    for (const campo of RASCUNHO_PREVIA_CAMPOS_TEXTO) {
      if (spec && spec[campo] !== undefined) textos[campo] = spec[campo];
    }
    return textos;
  };
  const novoId = () => {
    const bytes = new Uint8Array(6);
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    return `prv-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  };
  const guardar = (conversationId, previewId, spec) => {
    rascunhos.set(previewId, {
      conversationId,
      content: conteudoDe(spec),
      texts: textosDe(spec),
      at: now(),
    });
  };
  return {
    remember(scope, spec) {
      const conversationId = conversationOf(scope);
      if (!conversationId) throw invalidoRascunho('scope.conversationId', scope?.conversationId, 'string não vazia');
      prune();
      let id;
      do {
        id = novoId();
      } while (rascunhos.has(id));
      guardar(conversationId, id, spec);
      prune();
      return id;
    },
    registrar(scope, previewId, spec) {
      const conversationId = conversationOf(scope);
      if (!conversationId) throw invalidoRascunho('scope.conversationId', scope?.conversationId, 'string não vazia');
      if (typeof previewId !== 'string' || !PATTERN_PREVIA_ATIVIDADE.test(previewId)) {
        throw invalidoRascunho('previaId', previewId, 'prv-[a-z0-9]{8,24}');
      }
      prune();
      guardar(conversationId, previewId, spec);
      prune();
      return previewId;
    },
    resolve(scope, previewId) {
      const rascunho = entryOf(scope, previewId);
      return rascunho ? {...rascunho.content} : null;
    },
    draftSpec(scope, previewId) {
      const rascunho = entryOf(scope, previewId);
      return rascunho ? {...rascunho.content, ...rascunho.texts} : null;
    },
    clear() { rascunhos.clear(); },
    size() { return rascunhos.size; },
  };
}

function textoSpec(valor, campo, max, {allowEmpty = false, trim = true, idioma = 'pt-BR'} = {}) {
  const esperado = `string(${allowEmpty ? 0 : 1}..${max})`;
  if (typeof valor !== 'string' || valor.length > max || (!allowEmpty && valor.trim() === '')) {
    throw erroCatalogoEm('BAD_SPEC', idioma, 'field', {
      field: campo, received: descreverRecebido(valor), expected: esperado,
    });
  }
  return allowEmpty || !trim ? valor : valor.trim();
}

/** Porta de `normalizeSpec` (`desk/activity-store.cjs:116-140`), com o campo
    `peca` do quadro (`normalizarPeca` de peca-shim.mjs, B.11 fatia 12 nº 7). */
function normalizarSpecAtividade(bruto, idioma = 'pt-BR') {
  if (!ehObjetoCartao(bruto)) {
    throw erroCatalogoEm('BAD_SPEC', idioma, 'field', {
      field: 'spec', received: descreverRecebido(bruto), expected: 'object',
    });
  }
  const spec = {
    title: textoSpec(bruto.title, 'title', MAX_TITULO_SPEC, {idioma}),
    objective: textoSpec(bruto.objective, 'objective', MAX_OBJETIVO_SPEC, {idioma}),
    /* `normalizeSpec` 1.5.3: só title e objective levam `.trim()`; o texto alternativo vai cru. */
    alternativeMarkdown: textoSpec(bruto.alternativeMarkdown, 'alternativeMarkdown', MAX_ALTERNATIVA_SPEC, {trim: false, idioma}),
    html: textoSpec(bruto.html === undefined ? '' : bruto.html, 'html', MAX_HTML_SPEC, {allowEmpty: true, idioma}),
    css: textoSpec(bruto.css === undefined ? '' : bruto.css, 'css', MAX_CSS_SPEC, {allowEmpty: true, idioma}),
    js: textoSpec(bruto.js === undefined ? '' : bruto.js, 'js', MAX_JS_SPEC, {allowEmpty: true, idioma}),
    katex: bruto.katex === true,
    ...(bruto.peca === undefined ? {} : {peca: normalizarPeca(bruto.peca, idioma)}),
    ...(bruto.kind === 'visualizacao' ? {kind: 'visualizacao'} : {}),
    ...(bruto.charts === true ? {charts: true} : {}),
  };
  if (!spec.peca && spec.html.trim() === '' && spec.js.trim() === '') {
    throw erroCatalogoEm('BAD_SPEC', idioma, 'specEmpty');
  }
  const bytes = bytesUtf8(spec.title) + bytesUtf8(spec.objective) + bytesUtf8(spec.alternativeMarkdown)
    + bytesUtf8(spec.html) + bytesUtf8(spec.css) + bytesUtf8(spec.js)
    + (spec.peca ? bytesUtf8(JSON.stringify(spec.peca)) : 0);
  if (bytes > MAX_SPEC_BYTES) {
    throw erroCatalogoEm('TOO_BIG', idioma, 'specTooBig', {bytes, max: MAX_SPEC_BYTES});
  }
  return spec;
}

const escaparHtml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escaparScriptInline = (v) => String(v).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\u0021--');
const escaparEstiloInline = (v) => String(v).replace(/<\/style/gi, '<\\/style');

/** CSP do documento sem KaTeX/gráficos (o documento semeado não os usa). */
const CSP_ATIVIDADE = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data:',
  'font-src data:',
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "worker-src 'none'",
  'trusted-types default mesa-activity-policy',
  "require-trusted-types-for 'script'",
].join('; ');

/* As tags de estilo e de script são montadas por concatenação: o literal
   no fonte casaria com o scanner de CSS inline do vite e fecharia o bloco
   do shim no casca.html gerado. */
/**
    Variante estática (medição/impressão da fatia 11): o HTML do modelo vai
    inline na raiz, sem o script de inserção — sob `srcdoc` o WebKit não
    executa script inline nenhum (herda o CSP da casca), então a inserção
    por script deixaria a raiz vazia; estático, o DOM medido/impresso é o
    mesmo documento. O documento vivo (protocolo) segue com a inserção.
    Porta dos dois ramos de `buildActivityDocument` (activity-document.cjs):
    com `spec.peca` o corpo é o roteiro do kit (`opcoes.corpoPeca`) e a folha é
    a do roteiro; sem peça, o html do modelo entra como string. */
function montarDocumentoAtividade(spec, {id, version, hash, theme = 'system', accent = 'graphite'}, cssTema, opcoes = {}) {
  const themeName = theme === 'dark' || theme === 'light' ? theme : 'system';
  const abreScript = '<scr' + 'ipt>'; const fechaScript = '</scr' + 'ipt>';
  const abreEstilo = '<sty' + 'le>'; const fechaEstilo = '</sty' + 'le>';
  const comPeca = !!spec.peca;
  if (comPeca && (typeof opcoes.corpoPeca !== 'function' || typeof opcoes.cssPeca !== 'function')) {
    throw new Error('A peça não foi montada: o runtime de peças (peca-shim) não está ligado ao documento.');
  }
  const estatico = opcoes?.estatico === true;
  const cabeca = `<!doctype html>
<html lang="${comPeca && opcoes.idioma === 'en' ? 'en' : 'pt-BR'}" data-theme="${themeName}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${escaparHtml(CSP_ATIVIDADE)}">
${abreScript}${LOCKDOWN_SCRIPT}${fechaScript}
${abreScript}window.__MESA_ACTIVITY__=${JSON.stringify({v: 1, id, version, hash})};${fechaScript}
${abreScript}${RUNTIME_SCRIPT}${fechaScript}
<title>${escaparHtml(spec.title)}</title>
${'<sty' + 'le id="mesa-theme">'}${escaparEstiloInline(cssTema)}${'</sty' + 'le>'}
${abreEstilo}${HOST_CSS}${fechaEstilo}
${abreEstilo}${escaparEstiloInline(comPeca ? opcoes.cssPeca() : spec.css)}${fechaEstilo}
</head>
<body>
`;
  if (comPeca) {
    return `${cabeca}${opcoes.corpoPeca(spec.peca)}\n</body>\n</html>`;
  }
  if (estatico) {
    return `${cabeca}<div id="mesa-activity-root">${spec.html}</div>
${abreScript}${escaparScriptInline(spec.js)}${fechaScript}
</body>
</html>`;
  }
  return `${cabeca}<div id="mesa-activity-root"></div>
${abreScript}window.__MESA_ACTIVITY_HTML__=${escaparScriptInline(JSON.stringify(spec.html))};${fechaScript}
${abreScript}(function(){var root=document.getElementById('mesa-activity-root');var html=window.__MESA_ACTIVITY_HTML__;try{delete window.__MESA_ACTIVITY_HTML__;}catch(error){window.__MESA_ACTIVITY_HTML__=undefined;}if(root&&typeof html==='string')root.innerHTML=html;})();${fechaScript}
${abreScript}${escaparScriptInline(spec.js)}${fechaScript}
</body>
</html>`;
}

/**
 * @param {{invoke: (comando: string, args?: Record<string, any>) => Promise<any>,
 *   nucleos?: any, ajudantes?: any, agora?: () => number,
 *   sessaoAtual?: () => ({sessionId?: string} | undefined),
 *   cursoAtual?: () => ({id?: string} | undefined),
 *   enviarTextoTutor?: (texto: string) => Promise<any>,
 *   gravarNotaCurso?: (titulo: string, conteudo: string) => Promise<{title: string, rel: string, path: string}>,
 *   temaAtual?: () => string}} deps
 */
function criarMetodosCartaoAtividades(deps) {
  /* Guarda de navegação/mutação fiéis injetadas pelo shim-boot (a loja
     `livre-metodos`): fakes antigos sem elas seguem como antes. */
  const registrarLogFiel = typeof deps.registrarLogFiel === 'function' ? deps.registrarLogFiel : () => {};
  /** `flattenMessageText` fiel (`src/i18n.mjs:143`): tira as marcas privadas
   *  e troca o separador por espaço, para a linha de log em texto comum. */
  const achatarTextoMensagem = (/** @type {unknown} */ valor) => String(valor ?? '')
    .replaceAll('\uE000', '').replaceAll('\uE002', '').replaceAll('\uE001', ' ');
  const emNavegacao = typeof deps.emNavegacao === 'function' ? deps.emNavegacao : () => false;
  const emEncerramento = typeof deps.emEncerramento === 'function' ? deps.emEncerramento : () => false;
  const sessaoMudou = () => emNavegacao() === true || emEncerramento() === true;
  const freeSessionIdAtual = typeof deps.freeSessionId === 'function' ? deps.freeSessionId : () => '';
  const mutacaoAtivaPorta = typeof deps.mutacaoAtiva === 'function' ? deps.mutacaoAtiva : () => false;
  const esperarMutacaoPorta = typeof deps.esperarMutacao === 'function' ? deps.esperarMutacao : null;
  const comMutacaoPorta = typeof deps.comMutacao === 'function' ? deps.comMutacao : null;
  const idiomaAtividade = () => (deps.idiomaAtividade?.() === 'en' ? 'en' : 'pt-BR');
  const textoAtividade = (chave, variaveis = {}) => textoAtividadeEm(idiomaAtividade(), chave, variaveis);
  const erroCatalogo = (codigo, chave, variaveis = {}, detalhes) => (
    erroCatalogoEm(codigo, idiomaAtividade(), chave, variaveis, detalhes)
  );
  const erroTexto = (chave, variaveis = {}) => erroMensagemCatalogoEm(idiomaAtividade(), chave, variaveis);
  /**
   * O `activityMutate` fiel (`desk-guards-host.cjs:42-44`): `while(freeMutation)`
   * espera TODA gravação Livre em curso terminar (mesmo com navegação em voo
   * ao mesmo tempo) e então `freeMutate` recusa a navegação com
   * `err.busy.operation`.
   * @template T @param {string} rotulo @param {() => Promise<T>} operacao
   * @returns {Promise<T>}
   */
  async function mutacaoDeAtividade(rotulo, operacao) {
    while (mutacaoAtivaPorta()) {
      if (!esperarMutacaoPorta) break;
      await esperarMutacaoPorta();
    }
    if (!comMutacaoPorta) return operacao();
    return comMutacaoPorta(rotulo, operacao);
  }
  /* Preguiçoso: a fábrica pode nascer na semente do boot, antes de o ESM
     do renderer publicar `__summaB7`; capturar então guardaria o
     fallback vazio do boot para sempre (medido na fatia 12 para os
     ajudantes e na captura do par R11 para os núcleos — `nucleos={}`
     envenenava tutornotes/quizcard/notesuggestion para a sessão toda). */
  const nucleosInjetado = deps.nucleos && Object.keys(deps.nucleos).length ? deps.nucleos : null;
  const nucleos = new Proxy({}, {
    get: (_alvo, prop) => (nucleosInjetado || globalThis.__summaB7?.nucleos)?.[prop],
  });
  const ajudantesInjetado = deps.ajudantes && Object.keys(deps.ajudantes).length ? deps.ajudantes : null;
  const ajudantes = new Proxy({}, {
    get: (_alvo, prop) => (ajudantesInjetado || globalThis.__summaB7?.ajudantes)?.[prop],
  });
  const quizCore = new Proxy({}, {
    get: (_alvo, prop) => nucleos.quizcard?.[prop],
  });
  const noteCore = new Proxy({}, {
    get: (_alvo, prop) => nucleos.notesuggestion?.[prop],
  });
  const timeoutsLimpeza = new Set();
  const agora = () => (typeof deps.agora === 'function' ? deps.agora() : Date.now());
  const uuid = () => (typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `id-${Date.now().toString(16)}-${Math.floor(Math.random() * 1e9).toString(16)}`);
  const ouvinteAtividade = new Set();
  const ouvinteCartao = new Set();
  let larguraColuna = 360;
  /* Escopo de atividade do host (`desk/activity-host.cjs:36-53`): `scopeRef`
     novo a cada escopo estabelecido e limpo por `invalidate()`; o overlay de
     estado (`desk/activity-store.cjs:314-317,538-539,557-564`) espelha o
     último `stateSave` em memória com teto de 512 chaves. */
  let escopoEstabelecido = null;
  let scopeRefEstabelecido = '';
  const estadoOverlay = new Map();
  const MAX_OVERLAY_ESTADO = 512;

  async function lerStoreCartao(nome, padrao) {
    const texto = await deps.invoke('casca_estudo_ler', {nome});
    if (texto == null) return padrao;
    try {
      const valor = JSON.parse(texto);
      return ehObjetoCartao(valor) ? valor : padrao;
    } catch {
      return padrao;
    }
  }

  async function gravarStoreCartao(nome, valor) {
    await deps.invoke('casca_estudo_gravar', {nome, texto: `${JSON.stringify(valor, null, 1)}\n`});
  }

  /* ---- atividades: escopo, índice e estado ---- */

  /* Pares largura→altura medidos pela prévia antes de publicar (#42), como
     `normalizeHeights` de `desk/activity-store.cjs:145-155`: no máximo 24,
     inteiros, em ordem crescente de largura; fora disso descarta tudo. */
  function normalizarAlturas(bruto) {
    if (!Array.isArray(bruto) || bruto.length === 0 || bruto.length > 24) return undefined;
    const pares = [];
    for (const entrada of bruto) {
      if (!Array.isArray(entrada) || entrada.length !== 2) return undefined;
      const [largura, altura] = entrada.map(Number);
      if (!Number.isInteger(largura) || largura < 1 || largura > 10000 || !Number.isInteger(altura) || altura < 0 || altura > 100000) return undefined;
      pares.push([largura, altura]);
    }
    return pares.sort((a, b) => a[0] - b[0]);
  }

  /* ---- loja fiel 1.5.3 (`desk/activity-store.cjs`): diretório por conversa ----
     Layout em `<casca>/activities/<sha256(portableId)[0:24]>/`:
       index.json                {schema, conversationId, portableId, items:[…]}
       docs/<id>-v<versao>.json  {schema, hash, spec}
       state.json                {schema, items:{"<id>@<v>@<hash>":{state,updatedAt}}}
     O Rust (`casca_atividade_loja_*`) faz só o I/O confinado e a escrita
     atômica; aqui mora a decisão (identidade portátil, revisão, estado). */
  const MAX_SCAN_DIRS_ATIVIDADE = 500;
  const MAX_CONVERSAO_ATIVIDADE = 512;
  const PREFIXO_TOKEN_LEGADO = 'legado:';
  /* Rascunhos fiéis (`desk/activity-preview-drafts.cjs:24-45,70-120`): TTL,
     teto 32 e escopo por conversa; nascem só da medição real
     (`activity-preview.cjs:268` → `registrarPreviaMedida`). `deps.rascunhosPrevia`
     permite compartilhar o mesmo mapa com o medidor de prévia do boot; sem
     ele, a fábrica cria o seu. */
  const rascunhosPrevia = deps.rascunhosPrevia || criarRascunhosPreviaAtividade({now: agora});
  function temConteudoAtividade(bruto) {
    if (!ehObjetoCartao(bruto)) return false;
    return ['html', 'css', 'js'].some((campo) => (typeof bruto[campo] === 'string' ? bruto[campo] : '').trim() !== '');
  }
  function registrarPreviaMedida(escopo, previaId, spec) {
    if (typeof previaId !== 'string' || !PATTERN_PREVIA_ATIVIDADE.test(previaId)) return false;
    try {
      rascunhosPrevia.registrar(escopo, previaId, normalizarSpecAtividade(spec, idiomaAtividade()));
      return true;
    } catch {
      return false;
    }
  }
  const hashCanonicoAtividade = (specLimpo) => `sha256:${sha256HexTexto(JSON.stringify(specLimpo))}`;
  const chaveEstadoAtividade = (item) => `${item.id}@${item.version}@${item.hash}`;
  const diretorioCascaAtividade = () => {
    const valor = typeof deps.diretorioCasca === 'function' ? deps.diretorioCasca() : deps.diretorioCasca;
    return typeof valor === 'string' ? valor : '';
  };

  function erroCampoAtividade(campo, valor, esperado) {
    return erroCatalogo('BAD_INPUT', 'field', {
      field: campo, received: descreverRecebido(valor), expected: esperado,
    });
  }
  function validarPreviaIdAtividade(valor) {
    if (valor === undefined || valor === null || valor === '') return '';
    if (typeof valor !== 'string' || !PATTERN_PREVIA_ATIVIDADE.test(valor)) {
      throw erroTexto('previewIdInvalid', {received: descreverRecebido(valor)});
    }
    return valor;
  }

  /* Identidade portátil da conversa (`activity-store.cjs:169-184,458`):
     caminho dentro do runtime vira `rel:…`; relativo/opaco vira `id:…`;
     absoluto fora do runtime vira `abs:…`. */
  function resolverCaminhoAtividade(texto) {
    const bruto = String(texto || '');
    const temRaiz = bruto.startsWith('/') || /^[A-Za-z]:[\\/]/.test(bruto) || bruto.startsWith('\\\\');
    const prefixo = bruto.startsWith('\\\\') ? '\\\\' : /^[A-Za-z]:/.test(bruto) ? bruto.slice(0, 2) : (bruto.startsWith('/') ? '/' : '');
    const corpo = bruto.slice(prefixo.length);
    const partes = [];
    for (const parte of corpo.split(/[\\/]+/)) {
      if (!parte || parte === '.') continue;
      if (parte === '..') { partes.pop(); continue; }
      partes.push(parte);
    }
    const separador = bruto.includes('\\') && !bruto.includes('/') ? '\\' : '/';
    const resolvido = `${prefixo}${partes.join(separador)}`.replace(/[\\/]+$/, '');
    return resolvido || (temRaiz ? prefixo || '/' : '');
  }
  function identidadePortatilAtividade(conversationId) {
    if (typeof conversationId !== 'string' || conversationId.trim() === '' || conversationId.length > MAX_CONVERSAO_ATIVIDADE) {
      throw erroCampoAtividade('conversationId', conversationId, `string(1..${MAX_CONVERSAO_ATIVIDADE})`);
    }
    const texto = String(conversationId);
    if (!(texto.startsWith('/') || /^[A-Za-z]:[\\/]/.test(texto) || texto.startsWith('\\\\'))) {
      return {kind: 'id', value: texto, key: `id:${texto}`};
    }
    const resolvido = resolverCaminhoAtividade(texto);
    const runtime = diretorioCascaAtividade();
    if (runtime) {
      const raiz = resolverCaminhoAtividade(runtime);
      const separador = raiz.includes('\\') && !raiz.includes('/') ? '\\' : '/';
      if (resolvido === raiz || resolvido.startsWith(`${raiz}${separador}`)) {
        const relativo = resolvido.slice(raiz.length).replace(/^[\\/]+/, '').replace(/\\/g, '/');
        return {kind: 'rel', value: relativo, key: `rel:${relativo}`};
      }
    }
    return {kind: 'abs', value: resolvido, key: `abs:${resolvido}`};
  }
  /**
   * Único ponto que traduz o token legado da conversa para o caminho da
   * sessão que a loja da 1.5.3 usa (`desk/activity-host.cjs`, escopo
   * capturado): `legado:<rel>` → `<casca>/<rel>`. Os demais identificadores
   * (ids opacos, caminhos absolutos) passam intactos. O escopo, o `scopeRef`,
   * a geração e a UI seguem com o token.
   * @param {unknown} conversationId
   * @returns {unknown} caminho absoluto para conversa legada, ou o valor recebido
   */
  function conversaDaLojaAtividade(conversationId) {
    if (typeof conversationId !== 'string' || !conversationId.startsWith(PREFIXO_TOKEN_LEGADO)) {
      return conversationId;
    }
    const rel = conversationId.slice(PREFIXO_TOKEN_LEGADO.length).replace(/\\/g, '/').replace(/^\/+/, '');
    const casca = diretorioCascaAtividade();
    if (!casca || !rel) return conversationId;
    const separador = casca.includes('\\') && !casca.includes('/') ? '\\' : '/';
    const base = casca.replace(/[\\/]+$/, '');
    return resolverCaminhoAtividade(`${base}${separador}${rel.split('/').join(separador)}`);
  }
  /**
   * Traduz a conversa e calcula a identidade portátil uma vez, antes de
   * localizar a pasta (`activity-store.cjs:169-184,363-394`).
   * @param {unknown} conversationId token do escopo ou caminho/id da conversa
   * @returns {{conversationId: any, identidade: {kind: string, value: string, key: string}}}
   */
  function contextoLojaAtividade(conversationId) {
    const conversa = conversaDaLojaAtividade(conversationId);
    return {conversationId: conversa, identidade: identidadePortatilAtividade(conversa)};
  }
  const chaveSessaoAtividade = (chaveIdentidade) => sha256HexTexto(chaveIdentidade).slice(0, 24);
  const chaveLegadaAtividade = (conversationId) => sha256HexTexto(String(conversationId)).slice(0, 24);
  const matchesIndiceAtividade = (data, conversationId, identidade) => {
    if (!ehObjetoCartao(data) || Array.isArray(data.items) === false) return false;
    if (typeof data.portableId === 'string') return data.portableId === identidade.key;
    if (data.conversationId === undefined || data.conversationId === null) return false;
    const armazenado = String(data.conversationId);
    if (armazenado === String(conversationId)) return true;
    if (identidade.kind === 'rel') {
      const normalizado = armazenado.replace(/\\/g, '/');
      return normalizado.endsWith(`/${identidade.value}`) || normalizado === identidade.value;
    }
    return armazenado === identidade.value;
  };

  const travasLojaAtividade = new Map();
  async function comTravaLojaAtividade(chave, operacao) {
    const anterior = travasLojaAtividade.get(chave) || Promise.resolve();
    let soltar = () => {};
    const portao = new Promise((resolver) => { soltar = resolver; });
    const corrente = anterior.then(() => portao);
    travasLojaAtividade.set(chave, corrente);
    await anterior.catch(() => {});
    try { return await operacao(); } finally {
      soltar();
      if (travasLojaAtividade.get(chave) === corrente) travasLojaAtividade.delete(chave);
    }
  }
  async function invocarLojaAtividade(comando, args) {
    const resposta = await deps.invoke(comando, args);
    return typeof resposta === 'string' ? resposta : null;
  }
  function lerJsonAtividade(texto, nome) {
    try { return JSON.parse(texto); } catch (erro) {
      throw erroCatalogo('CORRUPT', 'corruptFile', {name: nome}, {file: nome, cause: String(erro?.message || erro)});
    }
  }
  async function lerIndexAtividade(pasta) {
    return invocarLojaAtividade('casca_atividade_loja_ler_index', {pasta});
  }
  async function lerStateAtividade(pasta) {
    return invocarLojaAtividade('casca_atividade_loja_ler_state', {pasta});
  }
  async function lerDocAtividade(pasta, id, versao) {
    return invocarLojaAtividade('casca_atividade_loja_ler_doc', {pasta, id, versao});
  }
  async function gravarIndexAtividade(pasta, conversationId, identidade, items) {
    await deps.invoke('casca_atividade_loja_gravar_index', {
      pasta, texto: JSON.stringify({schema: 1, conversationId, portableId: identidade.key, items}),
    });
  }
  async function gravarStateAtividade(pasta, data) {
    await deps.invoke('casca_atividade_loja_gravar_state', {pasta, texto: JSON.stringify(data)});
  }
  async function gravarDocAtividade(pasta, item, doc) {
    await deps.invoke('casca_atividade_loja_gravar_doc', {
      pasta, id: item.id, versao: Number(item.version), texto: JSON.stringify(doc),
    });
  }
  async function indexConfereAtividade(pasta, conversationId, identidade) {
    const texto = await lerIndexAtividade(pasta);
    if (texto == null) return false;
    try { return matchesIndiceAtividade(JSON.parse(texto), conversationId, identidade); } catch { return false; }
  }
  async function localizarPastaAtividade(conversationId, contexto = null) {
    const conversa = contexto ? contexto.conversationId : conversaDaLojaAtividade(conversationId);
    const identidade = contexto ? contexto.identidade : identidadePortatilAtividade(conversa);
    const canonica = chaveSessaoAtividade(identidade.key);
    if (await indexConfereAtividade(canonica, conversa, identidade)) {
      return {pasta: canonica, identidade, conversationId: conversa};
    }
    const legada = chaveLegadaAtividade(conversa);
    if (legada !== canonica && await indexConfereAtividade(legada, conversa, identidade)) {
      return {pasta: legada, identidade, conversationId: conversa};
    }
    /* A lista é array: `invocarLojaAtividade` só devolve string e a converteria em null. */
    const pastas = await deps.invoke('casca_atividade_loja_listar_pastas', {});
    if (Array.isArray(pastas)) {
      let vistas = 0;
      for (const pasta of pastas) {
        if (vistas >= MAX_SCAN_DIRS_ATIVIDADE) break;
        if (typeof pasta !== 'string' || pasta === canonica || pasta === legada) continue;
        vistas += 1;
        if (await indexConfereAtividade(pasta, conversa, identidade)) {
          return {pasta, identidade, conversationId: conversa};
        }
      }
    }
    return {pasta: canonica, identidade, conversationId: conversa};
  }
  async function carregarIndiceAtividade(pasta, conversationId, identidade) {
    const texto = await lerIndexAtividade(pasta);
    if (texto == null) return {schema: 1, conversationId, portableId: identidade.key, items: []};
    const data = lerJsonAtividade(texto, 'index.json');
    if (!matchesIndiceAtividade(data, conversationId, identidade)) {
      throw erroCatalogo('CORRUPT', 'corruptIndex', {}, {file: 'index.json'});
    }
    if (typeof data.portableId !== 'string') data.portableId = identidade.key;
    return data;
  }
  async function carregarStateAtividade(pasta) {
    const texto = await lerStateAtividade(pasta);
    if (texto == null) return {schema: 1, items: {}};
    const data = lerJsonAtividade(texto, 'state.json');
    if (!ehObjetoCartao(data) || !ehObjetoCartao(data.items)) {
      throw erroCatalogo('CORRUPT', 'corruptState', {}, {file: 'state.json'});
    }
    return data;
  }
  function validarIdVersaoAtividade(id, version) {
    if (!idAtividadeSeguro(id)) throw erroCampoAtividade('id', id, 'act-[a-z0-9-]{3,64}');
    const normalizada = Number(version);
    if (!Number.isInteger(normalizada) || normalizada < 1 || normalizada > 1000000) {
      throw erroCampoAtividade('version', version, 'integer(1..1000000)');
    }
    return normalizada;
  }
  async function itemComIndiceAtividade(conversationId, id, version) {
    /* `store.read`/`stateGet`/`stateSave` fiéis (`desk/activity-store.cjs:437-440,
       533-537,550-553`): localizam e carregam o índice antes de `requireItem`
       validar id/versão; índice corrompido vence id/versão inválidos. */
    const contexto = contextoLojaAtividade(conversationId);
    const {pasta, identidade} = await localizarPastaAtividade(contexto.conversationId, contexto);
    const data = await carregarIndiceAtividade(pasta, contexto.conversationId, identidade);
    const normalizada = validarIdVersaoAtividade(id, version);
    const item = data.items.find((entry) => entry && entry.id === id && Number(entry.version) === normalizada) || null;
    if (!item) throw erroCatalogo('MISSING', 'missing');
    return {pasta, identidade, data, item: {...item}};
  }
  async function lerAtividadeDaLoja(conversationId, id, version) {
    const {pasta, item} = await itemComIndiceAtividade(conversationId, id, version);
    const nome = `${item.id}-v${item.version}.json`;
    const texto = await lerDocAtividade(pasta, item.id, Number(item.version));
    if (texto == null) {
      throw erroCatalogo('CORRUPT', 'docMissing', {id: item.id, version: item.version}, {
        file: `docs/${nome}`, id: item.id, version: item.version,
      });
    }
    const doc = lerJsonAtividade(texto, nome);
    if (!ehObjetoCartao(doc) || doc.hash !== item.hash) {
      throw erroCatalogo('CORRUPT', 'docMismatch', {id: item.id, version: item.version}, {file: `docs/${nome}`});
    }
    if (!ehObjetoCartao(doc.spec)) {
      throw erroCatalogo('BAD_SPEC', 'field', {
        field: 'spec', received: descreverRecebido(doc.spec), expected: 'object',
      });
    }
    return {item, spec: normalizarSpecAtividade(doc.spec, idiomaAtividade())};
  }
  function estadoDeItemArquivo(arquivo, item) {
    const entrada = arquivo.items[chaveEstadoAtividade(item)];
    if (!ehObjetoCartao(entrada)) return {state: null, updatedAt: 0};
    return {
      state: ehObjetoCartao(entrada.state) ? structuredClone(entrada.state) : null,
      updatedAt: Number.isFinite(entrada.updatedAt) ? entrada.updatedAt : 0,
    };
  }
  function idAleatorioAtividade() {
    const bytes = new Uint8Array(5);
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    return `act-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }

  /* `publish` fiel (`activity-store.cjs:452-530`): dedupe por
     (toolCallId|callRef)+hash, revisão imutável (versão nova + docs própria),
     estado revisado em state.json, tetos 200 e travas por identidade. */
  async function publicarNaLojaAtividade(opcoes = {}) {
    const {
      conversationId, generation = 0, toolCallId = '', callRef = '', spec: specBruta,
      activityId = '', heights, createdAt = agora(), recordPiece, commitPiece = (write) => write(),
    } = opcoes;
    const clean = normalizarSpecAtividade(specBruta, idiomaAtividade());
    const measured = normalizarAlturas(heights);
    const hash = hashCanonicoAtividade(clean);
    const bytes = bytesUtf8(JSON.stringify(clean));
    const cleanToolCall = typeof toolCallId === 'string' ? toolCallId.slice(0, 160) : '';
    const cleanCallRef = typeof callRef === 'string' ? callRef.slice(0, 64) : '';
    const contexto = contextoLojaAtividade(conversationId);
    const conversa = contexto.conversationId;
    const identity = contexto.identidade;
    let total = 400;
    let recorded;
    const write = () => comTravaLojaAtividade(identity.key, async () => {
      const {pasta, identidade} = await localizarPastaAtividade(conversa, contexto);
      const data = await carregarIndiceAtividade(pasta, conversa, identidade);
      const gen = Number.isFinite(Number(generation)) ? Number(generation) : 0;
      const sameCall = data.items.find((item) => (
        (cleanToolCall && item.toolCallId === cleanToolCall && item.hash === hash)
        || (cleanCallRef && item.callRef === cleanCallRef && item.hash === hash)
      ));
      if (sameCall) return {...sameCall, reused: true};
      if (activityId && !idAtividadeSeguro(activityId)) throw erroCampoAtividade('activityId', activityId, 'act-[a-z0-9-]{3,64}');
      const revision = activityId ? data.items.filter((entry) => entry.id === activityId) : [];
      if (activityId && !revision.length) throw erroCatalogo('MISSING', 'reviewMissing');
      if (revision.length) {
        if (data.items.length >= MAX_ITENS_ATIVIDADE) {
          throw erroCatalogo('LIMIT', 'limitReview', {max: MAX_ITENS_ATIVIDADE});
        }
        const version = Math.max(...revision.map((entry) => Number(entry.version) || 0)) + 1;
        const item = {
          id: activityId, version, hash, conversationId: conversa, generation: gen,
          toolCallId: cleanToolCall, callRef: cleanCallRef, kind: 'activity',
          title: clean.title, objective: clean.objective, createdAt: Number(createdAt) || Date.now(),
          bytes, katex: clean.katex === true,
          ...(clean.kind ? {view: clean.kind} : {}), ...(measured ? {heights: measured} : {}),
        };
        if (clean.peca) {
          const anterior = revision.find((entry) => Number(entry.version) === version - 1) || null;
          let antigo = null;
          if (anterior) {
            const lido = await lerAtividadeDaLoja(conversa, activityId, Number(anterior.version));
            antigo = lido.spec?.peca || null;
          }
          if (!antigo) throw erroCampoAtividade('pecaId', activityId, 'id de peça');
          if (recordPiece || anterior.pieceCallId) {
            Object.assign(item, {pieceCallId: anterior.pieceCallId || anterior.toolCallId});
          }
          const atual = await carregarStateAtividade(pasta);
          const previa = atual.items[chaveEstadoAtividade(anterior)];
          if (previa?.state?.values) {
            const carregado = revisarEstadoPeca(previa.state, antigo, clean.peca, total);
            const entradas = carregado.values.entradas;
            if (recordPiece && JSON.stringify(entradas) !== recorded) return {recordInputs: entradas};
            atual.items[chaveEstadoAtividade(item)] = {
              state: validarEstadoAtividade(carregado, idiomaAtividade()),
              updatedAt: previa.updatedAt,
            };
            await gravarStateAtividade(pasta, atual);
          }
        }
        await gravarDocAtividade(pasta, item, {schema: 1, hash, spec: clean});
        data.items.push(item);
        await gravarIndexAtividade(pasta, conversa, identity, data.items);
        return {...item, reused: false, revision: true};
      }
      if (data.items.length >= MAX_ITENS_ATIVIDADE) {
        throw erroCatalogo('LIMIT', 'limitActivities', {max: MAX_ITENS_ATIVIDADE});
      }
      let id;
      do {
        id = idAleatorioAtividade();
      } while (data.items.some((entry) => entry.id === id));
      const item = {
        id, version: 1, hash, conversationId: conversa, generation: gen,
        toolCallId: cleanToolCall, callRef: cleanCallRef, kind: 'activity',
        title: clean.title, objective: clean.objective, createdAt: Number(createdAt) || Date.now(),
        bytes, katex: clean.katex === true,
        ...(clean.kind ? {view: clean.kind} : {}), ...(measured ? {heights: measured} : {}),
        ...(clean.peca && recordPiece ? {pieceCallId: cleanToolCall} : {}),
      };
      await gravarDocAtividade(pasta, item, {schema: 1, hash, spec: clean});
      data.items.push(item);
      await gravarIndexAtividade(pasta, conversa, identity, data.items);
      return {...item, reused: false, revision: false};
    });
    if (!recordPiece) return write();
    while (true) {
      const result = await commitPiece(write);
      if (!result.recordInputs) return result;
      total = await recordPiece(result.recordInputs);
      recorded = JSON.stringify(result.recordInputs);
    }
  }

  async function listarItensDaLoja(conversationId) {
    const contexto = contextoLojaAtividade(conversationId);
    const {pasta, identidade} = await localizarPastaAtividade(contexto.conversationId, contexto);
    const data = await carregarIndiceAtividade(pasta, contexto.conversationId, identidade);
    return data.items.slice().sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)).map((item) => ({...item}));
  }
  async function lerAtividadeParaQuadro(conversationId, id, version) {
    const {item, spec} = await lerAtividadeDaLoja(conversationId, id, version);
    return {item, spec: structuredClone(spec)};
  }

  function conversaAtual() {
    /* B.11 fatia 5: o chat lateral força a sessão dele aqui (o escopo dos
       cartões dele), sem tocar a conversa principal. */
    const forcada = typeof deps.sessaoCartaoForcada === 'function' ? deps.sessaoCartaoForcada() : null;
    return typeof forcada === 'string' && forcada ? forcada : conversaNaTela();
  }

  /* A principal, sem a sessão forçada: enquanto o lateral lê um cartão dele, o
     quadro que chega continua sendo da conversa principal. */
  function conversaNaTela() {
    const sessao = deps.sessaoAtual?.() || {};
    return typeof sessao.sessionId === 'string' && sessao.sessionId ? sessao.sessionId : 'conversa-b7';
  }

  function geracaoAtividadeAtual() {
    if (typeof deps.geracaoAtividade === 'function') {
      const valor = Number(deps.geracaoAtividade());
      return Number.isFinite(valor) ? valor : 1;
    }
    return 1;
  }

  /** Captura crua do escopo, como `captureActivityScope` (`boot-host.mts:260`). */
  function escopoBrutoAtual() {
    const conversationId = conversaNaTela();
    const generation = geracaoAtividadeAtual();
    const curso = deps.cursoAtual?.() || {};
    const courseId = curso.id || '';
    const freeSessionId = String(freeSessionIdAtual() || '');
    return {conversationId, generation, courseId, freeSessionId};
  }

  /** `activityScopeIsCurrent` fiel (`boot-host.mts:261`): curso, conversa,
      `freeSessionId` só na Livre, geração e sem navegação/encerramento. */
  function escopoContinuaVigente(escopo) {
    if (!escopo || sessaoMudou()) return false;
    const atual = escopoBrutoAtual();
    if (escopo.courseId !== atual.courseId || escopo.conversationId !== atual.conversationId) return false;
    if (Number(escopo.generation) !== Number(atual.generation)) return false;
    if (atual.courseId === 'mesa-free' && escopo.freeSessionId !== atual.freeSessionId) return false;
    return true;
  }

  /** `current()` fiel (`desk/activity-host.cjs:40-47`): escopo novo gera um
      `scopeRef` novo; navegação/encerramento recusa com `err.session.changed`. */
  function escopoCorrenteAtividade() {
    const proximo = escopoBrutoAtual();
    if (!escopoEstabelecido || !escopoContinuaVigente(escopoEstabelecido)) {
      escopoEstabelecido = proximo;
      scopeRefEstabelecido = uuid();
    }
    if (!escopoContinuaVigente(escopoEstabelecido)) {
      throw erroTexto('sessionChanged');
    }
    return {...escopoEstabelecido, scopeRef: scopeRefEstabelecido};
  }

  /** Captura do escopo para a ponte/medição: devolve o `scopeRef` do escopo
      vigente (o mesmo `current()`/`invalidate()` do host fiel); não lança em
      navegação — o `guard()` do publish/requireScope é quem revalida. */
  async function escopoAtividade() {
    const proximo = escopoBrutoAtual();
    const mesmo = escopoEstabelecido
      && escopoEstabelecido.courseId === proximo.courseId
      && escopoEstabelecido.conversationId === proximo.conversationId
      && Number(escopoEstabelecido.generation) === Number(proximo.generation)
      && (proximo.courseId === 'mesa-free'
        ? escopoEstabelecido.freeSessionId === proximo.freeSessionId
        : true);
    if (!mesmo) {
      escopoEstabelecido = proximo;
      scopeRefEstabelecido = uuid();
    }
    return {...escopoEstabelecido, scopeRef: scopeRefEstabelecido};
  }

  /** `scopeIsCurrent` do host fiel (`activity-host.cjs:42,50,107,111`),
      indexado pelo `scopeRef` capturado: só vale o escopo estabelecido e ainda
      vigente; um `scopeRef` antigo nunca revalida depois de `invalidate()` ou
      de troca de matéria/conversa/geração. */
  function escopoVigentePara(scopeRef) {
    if (!escopoEstabelecido || !scopeRefEstabelecido || scopeRef !== scopeRefEstabelecido) return null;
    if (!escopoContinuaVigente(escopoEstabelecido)) return null;
    return {...escopoEstabelecido, scopeRef: scopeRefEstabelecido};
  }

  /** `requireScope` fiel (`desk/activity-host.cjs:49-52`): `scopeRef` tem de
      ser string e igual ao escopo estabelecido, e a sessão não pode estar
      mudando. Recusa com `err.activity.sessionChangedReopen` nos dois idiomas. */
  async function requireScopeAtividade(consulta) {
    if (!consulta || typeof consulta.scopeRef !== 'string') {
      throw erroTexto('sessionChangedReopen');
    }
    if (!escopoEstabelecido || consulta.scopeRef !== scopeRefEstabelecido || !escopoContinuaVigente(escopoEstabelecido)) {
      throw erroTexto('sessionChangedReopen');
    }
    return {...escopoEstabelecido, scopeRef: scopeRefEstabelecido};
  }

  async function activityScope() {
    /* `activeScope` fiel (`activity-host.cjs:47-48,168` via `current()`). */
    return escopoCorrenteAtividade();
  }

  function invalidarEscopoAtividade() {
    /* `invalidate()` fiel (`desk/activity-host.cjs:53,215`). */
    escopoEstabelecido = null;
    scopeRefEstabelecido = '';
  }

  function itemLeve(item) {
    const {spec, ...resto} = item;
    return {
      ...resto,
      title: item.title || spec?.title || 'Atividade interativa',
      objective: item.objective || spec?.objective || '',
    };
  }

  async function activityList() {
    /* `list` fiel (`activity-host.cjs:174` via `current()`): estabelece/renova
       o escopo e recusa com `err.session.changed` durante navegação/encerramento. */
    const escopo = escopoCorrenteAtividade();
    const itens = await listarItensDaLoja(escopo.conversationId);
    return {items: itens.map((item) => ({...itemLeve(item), scopeRef: escopo.scopeRef}))};
  }

  async function activityRead(consulta = {}) {
    /* `requireScope` fiel (`activity-host.cjs:49-52,170`): confere o
       `scopeRef` recebido antes de qualquer leitura. */
    const escopo = await requireScopeAtividade(consulta);
    const resultado = await lerAtividadeDaLoja(escopo.conversationId, consulta.id, consulta.version);
    const lembrar = typeof deps.lembrarDocumento === 'function' ? deps.lembrarDocumento : lembrarDocumentoAtividade;
    if (!resultado.spec || !lembrar(resultado.item, resultado.spec)) {
      throw erroTexto('documentInvalid', {id: resultado.item.id, version: resultado.item.version});
    }
    return {
      item: {...itemLeve(resultado.item), scopeRef: escopo.scopeRef},
      spec: structuredClone(resultado.spec),
    };
  }

  /* Validação do estado (tetos fiéis, `activity-store.cjs:208-236`):
     o envelope é o JSON inteiro do estado; devolve cópia JSON preservando as chaves. */
  function validarEstadoAtividade(estadoBruto, idioma = 'pt-BR') {
    const estado = ehObjetoCartao(estadoBruto) ? estadoBruto : null;
    if (!estado) {
      throw erroCatalogoEm('BAD_INPUT', idioma, 'field', {
        field: 'state', received: descreverRecebido(estadoBruto), expected: 'object',
      });
    }
    let texto;
    try { texto = JSON.stringify(estado); } catch {
      throw erroCatalogoEm('BAD_INPUT', idioma, 'field', {
        field: 'state', received: descreverRecebido(estadoBruto), expected: 'JSON object',
      });
    }
    if (typeof texto !== 'string') {
      throw erroCatalogoEm('BAD_INPUT', idioma, 'field', {
        field: 'state', received: descreverRecebido(estadoBruto), expected: 'JSON object',
      });
    }
    const bytesEnvelope = bytesUtf8(texto);
    if (bytesEnvelope > MAX_ENVELOPE_ESTADO) {
      throw erroCatalogoEm('TOO_BIG', idioma, 'stateTooBig', {
        bytes: bytesEnvelope, max: MAX_ENVELOPE_ESTADO,
      });
    }
    if (estado.values !== undefined && estado.values !== null) {
      let valores;
      try { valores = JSON.stringify(estado.values); } catch { valores = undefined; }
      if (typeof valores !== 'string' || bytesUtf8(valores) > MAX_VALORES_ESTADO) {
        throw erroCatalogoEm('TOO_BIG', idioma, 'partTooBig', {
          field: 'values', bytes: typeof valores === 'string' ? bytesUtf8(valores) : '?', max: MAX_VALORES_ESTADO,
        });
      }
    }
    if (estado.attempt !== undefined && estado.attempt !== null) {
      let tentativa;
      try { tentativa = JSON.stringify(estado.attempt); } catch { tentativa = undefined; }
      if (typeof tentativa !== 'string' || bytesUtf8(tentativa) > MAX_TENTATIVA_ESTADO) {
        throw erroCatalogoEm('TOO_BIG', idioma, 'partTooBig', {
          field: 'attempt', bytes: typeof tentativa === 'string' ? bytesUtf8(tentativa) : '?', max: MAX_TENTATIVA_ESTADO,
        });
      }
    }
    return JSON.parse(texto);
  }

  async function activityStateGet(consulta = {}) {
    const escopo = await requireScopeAtividade(consulta);
    const {pasta, item} = await itemComIndiceAtividade(escopo.conversationId, consulta.id, consulta.version);
    if (typeof consulta.hash !== 'string' || consulta.hash !== item.hash) {
      throw erroCatalogo('STALE', 'stale');
    }
    /* Overlay de leitura-depois-escrita (`desk/activity-store.cjs:314-317,
       538-539`): o último save em voo/recém-gravado vale sobre o disco. */
    const sobreposto = estadoOverlay.get(`${pasta}|${chaveEstadoAtividade(item)}`);
    if (sobreposto) return {item: {...item}, state: sobreposto.state, updatedAt: sobreposto.updatedAt};
    const estado = estadoDeItemArquivo(await carregarStateAtividade(pasta), item);
    /* `store.stateGet` fiel devolve `{item, state, updatedAt}`
       (`desk/activity-store.cjs:533-542`; `desk/activity-host.cjs:175`); o
       renderer lê `result.state` (`desk/src/activity.mjs:281-284`). */
    return {item: {...item}, state: estado.state, updatedAt: estado.updatedAt};
  }

  async function activityStateSave(consulta = {}) {
    await requireScopeAtividade(consulta);
    return mutacaoDeAtividade('activity-state', async () => {
      /* `stateSave` fiel (`activity-host.cjs:176-181`): `requireScope` roda
         antes da mutação; dentro da exclusão, depois da espera, o escopo
         capturado é revalidado e a sessão que mudou recusa com
         `err.activity.sessionChangedNotSaved`. */
      const escopo = await escopoVigentePara(consulta.scopeRef);
      if (!escopo) throw erroTexto('sessionChangedNotSaved');
      const limpo = validarEstadoAtividade(consulta.state, idiomaAtividade());
      const contexto = contextoLojaAtividade(escopo.conversationId);
      return comTravaLojaAtividade(contexto.identidade.key, async () => {
        const {pasta, item} = await itemComIndiceAtividade(escopo.conversationId, consulta.id, consulta.version);
        if (typeof consulta.hash !== 'string' || consulta.hash !== item.hash) {
          throw erroCatalogo('STALE', 'stale');
        }
        const arquivo = await carregarStateAtividade(pasta);
        const carimbo = agora();
        arquivo.items[chaveEstadoAtividade(item)] = {state: limpo, updatedAt: carimbo};
        const chaveOverlay = `${pasta}|${chaveEstadoAtividade(item)}`;
        estadoOverlay.set(chaveOverlay, {state: limpo, updatedAt: carimbo});
        while (estadoOverlay.size > MAX_OVERLAY_ESTADO) estadoOverlay.delete(estadoOverlay.keys().next().value);
        try {
          await gravarStateAtividade(pasta, arquivo);
        } catch (erro) {
          /* Falha de escrita tira a entrada do overlay (`activity-store.cjs:562-564`). */
          estadoOverlay.delete(chaveOverlay);
          throw erro;
        }
        /* `store.stateSave` fiel devolve `{saved: true, updatedAt: stamp}`
           (`desk/activity-store.cjs:546-568,566`); o host repassa
           (`desk/activity-host.cjs:176-181`) e o renderer só espera resolver ou
           rejeitar (`desk/src/activity-frame.mjs:107-113`). */
        return {saved: true, updatedAt: carimbo};
      });
    });
  }

  function emitirAtividade(carga) {
    for (const ouvinte of ouvinteAtividade) {
      try { ouvinte(carga); } catch { /* ouvinte do renderer não derruba o host */ }
    }
  }

  /* O `inspect` fiel (`desk/activity-host.cjs:92-104`): mede o quadro fora da
     trava; erro de console recusa a publicação (`err.activity.publishConsoleErrors`);
     falha da medição em si publica com aviso (`failed: true`). */
  async function inspecionarPublicacao(spec) {
    if (typeof deps.measure !== 'function') return {};
    try {
      const medido = await deps.measure(spec);
      const resultado = medido && typeof medido === 'object' ? medido : {};
      const erros = (Array.isArray(resultado.consoleMessages) ? resultado.consoleMessages : [])
        .filter((/** @type {any} */ entrada) => entrada && entrada.level === 'error');
      if (erros.length) {
        const erro = erroTexto('publishConsoleErrors', {
          count: erros.length,
          first: String(erros[0].text || '').slice(0, 300),
        });
        /** @type {any} */ (erro).chaveCatalogo = 'err.activity.publishConsoleErrors';
        throw erro;
      }
      return {heights: Array.isArray(resultado.heights) ? resultado.heights : undefined, failed: !Array.isArray(resultado.heights)};
    } catch (erro) {
      if (erro && (/** @type {any} */ (erro).chaveCatalogo === 'err.activity.publishConsoleErrors'
        || /** @type {any} */ (erro).chaveAtividade === 'publishConsoleErrors'
        || String(/** @type {any} */ (erro).message || '').includes('err.activity.publishConsoleErrors'))) throw erro;
      return {failed: true};
    }
  }

  /** `previewIdOfCall` fiel (`activity-host.cjs:69`): id curto do `toolCallId` sintético `previa:…`. */
  function previaIdDaChamada(toolCallId) {
    const id = String(toolCallId || '');
    return id.startsWith('previa:') ? id.slice('previa:'.length) : '';
  }

  /** `revisionTarget` fiel (`activity-host.cjs:75-85`): acha a versão alvo da revisão. */
  function alvoDaRevisao(itensConversa, {activityId, previaId}) {
    const ultimo = (/** @type {(item: any) => boolean} */ predicado) => itensConversa.reduce((achado, item) => {
      if (!predicado(item)) return achado;
      return !achado || Number(item.version) > Number(achado.version) ? item : achado;
    }, null);
    if (activityId) {
      const ultimoItem = ultimo((item) => item.id === activityId);
      const derivado = ultimoItem ? previaIdDaChamada(ultimoItem.toolCallId) : '';
      return derivado
        ? {activityId, previaId: derivado, toolCallId: `previa:${derivado}`}
        : {activityId};
    }
    if (!previaId) return {};
    const publicado = ultimo((item) => item.toolCallId === `previa:${previaId}`);
    return publicado ? {activityId: publicado.id, previaId, toolCallId: `previa:${previaId}`} : {};
  }

  /** `runtime.remember` fiel (`activity-runtime.cjs:49-66`) sobre o store do porte:
      valida id/versão/spec, confere o hash com o item e devolve a entrada registrada. */
  function lembrarDocumentoAtividade(item, spec) {
    if (!item || typeof item.id !== 'string') return null;
    const version = Number(item.version);
    if (!Number.isInteger(version) || version < 1) return null;
    let normalizada;
    try {
      normalizada = normalizarSpecAtividade(spec, idiomaAtividade());
    } catch {
      return null;
    }
    const hash = hashCanonicoAtividade(normalizada);
    if (item.hash && item.hash !== hash) return null;
    return {id: item.id, version, hash};
  }

  /** Documento HTML servido por `mesa-activity://` (fora da loja JSON): fiel
      `buildActivityDocument`, gravado pelo Rust `casca_atividade_doc_gravar`. */
  async function gravarDocumentoHtmlAtividade(item, spec) {
    const tema = deps.temaAtual?.() || 'system';
    const documento = montarDocumentoAtividade(spec, {id: item.id, version: item.version, hash: item.hash, theme: tema}, ajudantes.documentThemeCss(tema, 'graphite'), {
      corpoPeca: deps.montarCorpoPeca, cssPeca: deps.cssRoteiroPeca, idioma: deps.idiomaAtividade?.(),
    });
    await deps.invoke('casca_atividade_doc_gravar', {id: item.id, versao: item.version, html: documento});
  }

  /**
   * O `publish` fiel (`activity-host.cjs:105-137`): spec comum passa pelo
   * `activityMutate` (espera a gravação Livre e recusa a navegação com
   * `err.busy.operation`); peça (`spec.peca`) chama a guarda fora do mutate —
   * durante a navegação recusa `err.activity.sessionChangedNotPublished` — e
   * só a gravação passa pelo mutate. Antes da guarda e da mutação, sob o
   * escopo vigente: `checkPiece` para peça (`:107-110`) e `inspect` (`:111`).
   * `guard()` confere o escopo e o `toolCallId` (`callerMissing`, `:114`); o
   * `recordPiece` da revisão de peça (`:125-128`) relê o estado, regrava o
   * passo/entradas (`activity-store.cjs:489-497`) e revalida o escopo; depois
   * do store vêm `sessionChangedPublishing` (`:130`) e o remember/documento
   * (`:131`).
   * @param {Record<string, any>} entrada {scopeRef, conversationId?, previaId?, spec?, toolCallId?, callRef?};
   *   `conversationId` é a conversa que pediu, dona do rascunho da prévia
   */
  async function publicarAtividade(entrada = {}, opcoes = {}) {
    let brutoSpec = entrada.spec;
    const previaEmbutida = ehObjetoCartao(brutoSpec)
      && brutoSpec.previaId !== undefined && brutoSpec.previaId !== null && brutoSpec.previaId !== '';
    const previaBruta = previaEmbutida
      ? brutoSpec.previaId
      : (entrada.previaId !== undefined && entrada.previaId !== null && entrada.previaId !== '' ? entrada.previaId : '');
    const previaId = validarPreviaIdAtividade(previaBruta);
    /* `assertActivityArgsFit` fiel (`desk/activity-bridge.cjs:140-153`):
       previaId e html/css/js são alternativas, não complementos. Só a ponte
       recusa o conflito; o host do renderer/publicação de prévia resolve o
       rascunho e usa o conteúdo guardado (`activity-preview.cjs:315-322`). */
    if (opcoes.daPonte && previaId && temConteudoAtividade(brutoSpec)) {
      throw erroCatalogo('BAD_INPUT', 'previewConflict');
    }
    /* 1. Prévia (`desk/activity-host.cjs:57-64,106`): resolve o rascunho antes
       de medir, guardar ou normalizar; ausente/vencido vira previewMissing. */
    const escopoRascunho = {conversationId: entrada.conversationId || conversaNaTela()};
    if (brutoSpec === undefined && previaId) {
      const rascunho = rascunhosPrevia.draftSpec(escopoRascunho, previaId);
      if (!rascunho) {
        throw erroTexto('previewMissing', {received: descreverRecebido(entrada.previaId)});
      }
      brutoSpec = rascunho;
    } else if (brutoSpec === undefined) {
      throw invalido('previaId/spec', entrada.previaId ?? null, 'prévia desta conversa ou spec completo');
    } else if (previaId) {
      const conteudo = rascunhosPrevia.resolve(escopoRascunho, previaId);
      if (!conteudo) {
        throw erroTexto('previewMissing', {received: descreverRecebido(previaBruta)});
      }
      brutoSpec = {...brutoSpec, ...conteudo};
    }
    const specResolvido = brutoSpec;
    /* Fiel: `resolved?.peca` decide o ramo de peça antes da normalização
       (`desk/activity-host.cjs:107,136`). */
    const temPeca = !!(specResolvido && typeof specResolvido === 'object' && specResolvido.peca);
    const guarda = async () => {
      const escopo = await escopoVigentePara(entrada.scopeRef);
      if (!escopo) throw erroTexto('naoPublicada');
      if (typeof entrada.toolCallId !== 'string' || !entrada.toolCallId.trim()) {
        throw erroTexto('callerMissing', {received: descreverRecebido(entrada.toolCallId)});
      }
      return escopo;
    };
    /* 2. Medição (`activity-host.cjs:107-111`): `checkPiece` da peça e
       `inspect` do quadro rodam sob o escopo, antes da guarda e da mutação,
       com o spec ainda cru (a normalização é o último passo, no store). */
    if (temPeca && await escopoVigentePara(entrada.scopeRef)) {
      if (typeof deps.checkPiece !== 'function') {
        throw erroTexto('pieceRecording', {received: descreverRecebido(deps.checkPiece ?? null)});
      }
      await deps.checkPiece(specResolvido);
    }
    const medido = await escopoVigentePara(entrada.scopeRef) ? await inspecionarPublicacao(specResolvido) : {};
    const recordPiece = temPeca && typeof deps.checkPiece === 'function'
      ? async (/** @type {Record<string, string>} */ entradas) => {
        const total = await Promise.resolve().then(() => deps.checkPiece(specResolvido, entradas)).catch(() => 1);
        if (!await escopoVigentePara(entrada.scopeRef)) {
          throw erroTexto('sessionChangedPublishing');
        }
        return total;
      }
      : undefined;
    const lembrar = typeof deps.lembrarDocumento === 'function' ? deps.lembrarDocumento : lembrarDocumentoAtividade;

    const publicarResolvida = async () => {
      /* 3. Guarda (`activity-host.cjs:112-115`): escopo e identidade da chamada. */
      await guarda();
      /* 4. Escopo (`activity-host.cjs:119` `current()`): estabelece o escopo
         do host antes do evento, com o `scopeRef` vigente. */
      const escopoAtual = escopoCorrenteAtividade();
      /* 5. Alvo de revisão (`activity-host.cjs:121-123`): activityId/previaId
         do spec resolvido e a lista da conversa, antes de normalizar. */
      const activityIdBruto = specResolvido && typeof specResolvido === 'object'
        ? /** @type {any} */ (specResolvido).activityId : undefined;
      let activityId = '';
      if (activityIdBruto !== undefined && activityIdBruto !== null && activityIdBruto !== '') {
        if (typeof activityIdBruto !== 'string' || !idAtividadeSeguro(activityIdBruto)) {
          throw erroTexto('badRevision', {received: descreverRecebido(activityIdBruto)});
        }
        activityId = activityIdBruto;
      }
      const previaIdResolvida = previaId
        || (specResolvido && typeof specResolvido === 'object'
          && typeof /** @type {any} */ (specResolvido).previaId === 'string'
          ? /** @type {any} */ (specResolvido).previaId : '');
      const alvo = alvoDaRevisao(await listarItensDaLoja(escopoAtual.conversationId), {
        activityId, previaId: previaIdResolvida,
      });
      /* 6. Normalização (`desk/activity-host.cjs:124` → `activity-store.cjs:453`):
         só agora o spec passa por `normalizarSpecAtividade` (trim, tetos,
         ordem dos campos). */
      const spec = normalizarSpecAtividade(specResolvido, idiomaAtividade());
      const toolCallId = typeof entrada.toolCallId === 'string' ? entrada.toolCallId : '';
      const callRef = typeof entrada.callRef === 'string' ? entrada.callRef : '';
      const item = await publicarNaLojaAtividade({
        conversationId: escopoAtual.conversationId,
        generation: escopoAtual.generation,
        spec,
        activityId: alvo.activityId || '',
        heights: medido.heights,
        toolCallId: alvo.toolCallId || toolCallId,
        callRef,
        recordPiece,
        commitPiece: (write) => mutacaoDeAtividade('activity-publish', async () => {
          await guarda();
          return write();
        }),
      });
      if (!item.reused) await gravarDocumentoHtmlAtividade(item, spec);
      if (!await escopoVigentePara(escopoAtual.scopeRef)) {
        throw erroTexto('sessionChangedPublishing');
      }
      if (!lembrar(item, spec)) {
        throw erroTexto('documentInvalid', {id: item.id, version: item.version});
      }
      const atividade = {
        ...itemLeve(item),
        scopeRef: escopoAtual.scopeRef,
        ...(alvo.previaId ? {previaId: alvo.previaId} : {}),
        ...(medido.failed ? {measureFailed: true} : {}),
      };
      emitirAtividade({
        status: 'published', courseId: escopoAtual.courseId,
        conversationId: escopoAtual.conversationId, scope: {...escopoAtual},
        activity: atividade,
      });
      return atividade;
    };
    return temPeca ? publicarResolvida() : mutacaoDeAtividade('activity-publish', publicarResolvida);
  }

  /**
   * Canal do renderer: publica o rascunho da prévia na loja isolada (grava o
   * documento no protocolo e indexa). O `preload` fiel exige `previaId`
   * (`desk/preload.cjs:51-56`: só `{previaId, scopeRef}`, sem `spec`), e o
   * `publishPreview` do host (`desk/activity-host.cjs:141-148`) chama
   * `requireScope` antes de resolver o rascunho por `draftFor`, publica com o
   * id sintético `previa:${previaId}` (`:147`) e recusa rascunho ausente com
   * `err.activity.previewMissing`. Não há caminho de `spec` direto aqui:
   * atividade comum publica pela ponte (`publicarAtividadeDaPonte`) e peça
   * pelo spec direto da rota `/peca` (`desk/activity-piece.cjs:16-26`;
   * `desk/activity-bridge.cjs:216,320`).
   * @param {Record<string, any>} entrada {scopeRef, previaId}
   */
  async function activityPublishPreview(entrada = {}) {
    /* `requireScope` fiel (`desk/activity-host.cjs:49-52,141`): confere o
       `scopeRef` antes de validar/resolver o rascunho. */
    const escopo = await requireScopeAtividade(entrada);
    /* `publishPreview` fiel (`desk/activity-host.cjs:141-148`): só exige que
       `previaId` seja string (senão `''`); id ausente/malformado/vencido cai
       em `err.activity.previewMissing` com `describeReceived`, nunca em
       `previewIdInvalid` (esse é só da ponte, `activity-bridge.cjs:102-107`). */
    const previaId = entrada && typeof entrada.previaId === 'string' ? entrada.previaId : '';
    const rascunho = previaId ? rascunhosPrevia.draftSpec(escopo, previaId) : null;
    if (!rascunho) {
      throw erroTexto('previewMissing', {received: descreverRecebido(previaId)});
    }
    return publicarAtividade({...entrada, spec: rascunho, previaId, toolCallId: `previa:${previaId}`});
  }

  /** `publishPreviewResult` fiel (`desk/activity-host.cjs:152-166`): publica
      o rascunho da prévia limpa no id sintético `previa:…`; rascunho ausente
      (vencido/outra conversa) devolve `null` sem publicar. */
  async function publicarResultadoPreviaAtividade(entrada = {}) {
    const previaId = entrada && typeof entrada.previaId === 'string' ? entrada.previaId : '';
    if (!previaId) return null;
    const rascunho = rascunhosPrevia.draftSpec({conversationId: entrada.conversationId || conversaNaTela()}, previaId);
    if (!rascunho) return null;
    return publicarAtividade({...entrada, spec: rascunho, previaId, toolCallId: `previa:${previaId}`});
  }

  /* ---- Loja interna por conversa (R9) ----
     As operações que o `quadro-open-host` fiel faz direto no
     `activity-store.cjs` (`list`/`stateGet`/`stateSave`/`publish` com
     conversa, revisão e `pieceCallId` explícitos), que o escopo corrente
     do renderer não alcança: a fonte mora na matéria, a cópia na Livre. */

  async function listarAtividadesDaConversa(conversationId) {
    return (await listarItensDaLoja(conversationId)).map((item) => itemLeve({...item}));
  }

  async function estadoDeItem(item) {
    const conversationId = typeof item?.conversationId === 'string' ? item.conversationId : '';
    const {pasta} = await localizarPastaAtividade(conversationId);
    const sobreposto = estadoOverlay.get(`${pasta}|${chaveEstadoAtividade(item)}`);
    if (sobreposto) return {state: sobreposto.state, updatedAt: sobreposto.updatedAt};
    return estadoDeItemArquivo(await carregarStateAtividade(pasta), item);
  }

  async function gravarEstadoItem(item, estadoBruto, updatedAt) {
    const limpo = validarEstadoAtividade(estadoBruto, idiomaAtividade());
    const conversationId = typeof item?.conversationId === 'string' ? item.conversationId : '';
    const {pasta, item: atual} = await itemComIndiceAtividade(conversationId, item.id, item.version);
    if (atual.hash !== item.hash) throw erroCatalogo('STALE', 'stale');
    const arquivo = await carregarStateAtividade(pasta);
    const carimbo = Number.isFinite(updatedAt) ? updatedAt : agora();
    arquivo.items[chaveEstadoAtividade(atual)] = {
      state: limpo, updatedAt: carimbo,
    };
    const chaveOverlay = `${pasta}|${chaveEstadoAtividade(atual)}`;
    estadoOverlay.set(chaveOverlay, {state: limpo, updatedAt: carimbo});
    while (estadoOverlay.size > MAX_OVERLAY_ESTADO) estadoOverlay.delete(estadoOverlay.keys().next().value);
    try {
      await gravarStateAtividade(pasta, arquivo);
    } catch (erro) {
      estadoOverlay.delete(chaveOverlay);
      throw erro;
    }
    return {ok: true};
  }

  /**
   * Publica a cópia ligada na conversa destino (`publishCopy` fiel,
   * `desk/quadro-open-host.cjs:134-139`): mesma chamada+hash devolve o item;
   * com `activityId`, revisa a cópia na mesma conversa reusando o fluxo de
   * revisão do store (`activity-store.cjs:452-530`): `recordPiece` regrava o
   * passo/entradas com o total da peça, `pieceCallId` é carregado, o estado
   * revisado vai para a versão nova e `heights` entra no item. Sem emitir
   * `onActivity`, como o `store.publish` direto.
   */
  async function publicarCopiaAtividade({conversationId, toolCallId, activityId, spec: brutoSpec, heights}) {
    const spec = normalizarSpecAtividade(brutoSpec, idiomaAtividade());
    const recordPiece = spec.peca && typeof deps.checkPiece === 'function'
      ? (/** @type {Record<string, string>} */ entradas) => Promise.resolve().then(() => deps.checkPiece(spec, entradas)).catch(() => 1)
      : undefined;
    const item = await publicarNaLojaAtividade({
      conversationId,
      generation: 1,
      toolCallId: typeof toolCallId === 'string' ? toolCallId : '',
      callRef: '',
      spec,
      activityId: activityId === undefined ? '' : activityId,
      heights,
      recordPiece,
    });
    if (!item.reused) await gravarDocumentoHtmlAtividade(item, spec);
    return item;
  }

  async function activityColumn(entrada) {
    /* `setColumn` fiel (`desk/activity-host.cjs:183-187`): arredonda, mantém
       a largura anterior (default 360) fora de 200..2000 e devolve `{width}`.
       O renderer do porte chama com número; o host fiel recebe `{width}`. */
    const bruto = entrada && typeof entrada === 'object' ? entrada.width : entrada;
    const width = Math.round(Number(bruto));
    if (Number.isFinite(width) && width >= 200 && width <= 2000) larguraColuna = width;
    return {width: larguraColuna};
  }

  /* ---- cartões: loja por sessão (porta de card-store/card-session) ---- */

  const SESSAO_CARTAO_RE = /^card-[0-9a-f-]{36}$/;

  function chaveSessaoCartao(sessao) {
    return sha256HexTexto(String(sessao || '')).slice(0, 40);
  }

  function normalizarEstadoQuiz(bruto) {
    if (!ehObjetoCartao(bruto)) return quizCore.newCard();
    const envio = ehObjetoCartao(bruto.send) ? String(bruto.send.$ || '') : '';
    if (!['SendState.NotSent', 'SendState.Sending', 'SendState.Sent'].includes(envio)) return quizCore.newCard();
    if (typeof bruto.answered !== 'boolean' || typeof bruto.correct !== 'boolean' || typeof bruto.dismissed !== 'boolean') {
      return quizCore.newCard();
    }
    return {
      $: 'Card', answered: bruto.answered, correct: bruto.correct, dismissed: bruto.dismissed,
      send: {$: envio}, choice: typeof bruto.choice === 'string' ? bruto.choice : '',
    };
  }

  const ESTADOS_NOTA = ['NoteStatus.Pending', 'NoteStatus.Saved', 'NoteStatus.Dismissed'];

  function normalizarEstadoNota(bruto) {
    if (!ehObjetoCartao(bruto) || !ESTADOS_NOTA.includes(String(bruto.$ || ''))) return noteCore.newSuggestion();
    return {$: String(bruto.$)};
  }

  function cartaoValido(bruto, sessao) {
    if (!ehObjetoCartao(bruto) || bruto.schemaVersion !== 1) return false;
    if (typeof bruto.id !== 'string' || !SESSAO_CARTAO_RE.test(bruto.id)) return false;
    if (!['quiz', 'ask', 'note'].includes(bruto.kind)) return false;
    if (bruto.session !== sessao) return false;
    if (!Number.isFinite(bruto.createdAt) || bruto.createdAt <= 0) return false;
    /* Espelho de `validNoteCard` (card-store.cjs da 1.5.3): título e
       conteúdo não vazios dentro dos tetos do núcleo, estado cru conhecido
       e, havendo `saved`, título/rel/path todos não vazios. Cartão fora da
       forma é ignorado na leitura — o save então responde o mesmo erro de
       "não existe nesta conversa" do host fiel. */
    if (bruto.kind === 'note') {
      const textoValido = (v) => typeof v === 'string' && v.length > 0;
      if (!textoValido(bruto.title) || bruto.title.length > Number(nucleos.tutornotes.maxTitle())) return false;
      if (!textoValido(bruto.content) || bruto.content.length > Number(nucleos.tutornotes.maxContent())) return false;
      if (!ehObjetoCartao(bruto.state) || !ESTADOS_NOTA.includes(String(bruto.state.$ || ''))) return false;
      if (bruto.saved === undefined) return true;
      return ehObjetoCartao(bruto.saved) && textoValido(bruto.saved.title)
        && textoValido(bruto.saved.rel) && textoValido(bruto.saved.path);
    }
    if (bruto.kind === 'quiz') {
      return typeof bruto.question === 'string' && bruto.question.length > 0
        && Array.isArray(bruto.options) && bruto.options.length > 0
        && Array.isArray(bruto.correctValues);
    }
    return Array.isArray(bruto.questions) && bruto.questions.length > 0;
  }

  async function lerSessaoCartoes(sessao) {
    const bruto = await lerStoreCartao('cards.json', null);
    const todos = ehObjetoCartao(bruto) && ehObjetoCartao(bruto.sessions) ? bruto.sessions : {};
    const chave = chaveSessaoCartao(sessao);
    const balde = ehObjetoCartao(todos[chave]) ? todos[chave] : {session: sessao, cards: []};
    const cards = [];
    if (Array.isArray(balde.cards)) {
      for (const brutoCartao of balde.cards) {
        if (!cartaoValido(brutoCartao, sessao)) continue;
        cards.push({
          ...brutoCartao,
          state: brutoCartao.kind === 'note' ? normalizarEstadoNota(brutoCartao.state) : normalizarEstadoQuiz(brutoCartao.state),
          answer: ehObjetoCartao(brutoCartao.answer) ? brutoCartao.answer : {},
        });
      }
    }
    return cards;
  }

  /* As duas janelas têm cartões no mesmo arquivo: quem junta o cartão ao resto
     é o Rust, para uma não regravar por cima do que a outra acabou de salvar. */
  async function gravarCartao(sessao, card) {
    await deps.invoke('casca_cartao_gravar', {
      chave: chaveSessaoCartao(sessao), sessao, cartao: JSON.stringify(card), maximo: MAX_CARTOES,
    });
  }

  function sessaoCartaoOuErro() {
    const sessao = conversaAtual();
    if (!sessao || sessao === 'conversa-b7' && typeof deps.sessaoAtual !== 'function') {
      /* Sem sessão real do chat, a conversa sintética B.7 é o dono isolado —
         o erro do host vale para a sessão vazia de verdade. */
      if (typeof deps.sessaoAtual === 'function' && !deps.sessaoAtual()?.sessionId) {
        throw new Error('A conversa atual não tem sessão para guardar o cartão.');
      }
    }
    return sessao;
  }

  function emitirCartao(carga) {
    for (const ouvinte of ouvinteCartao) {
      try { ouvinte(carga); } catch { /* ouvinte do renderer não derruba o host */ }
    }
  }

  function cartaoPublico(card) {
    return ajudantes.publicCard(card);
  }

  function exigirCartaoProprio(sessao, cards, id) {
    if (typeof id !== 'string' || !SESSAO_CARTAO_RE.test(id)) {
      throw invalido('id', id, 'card-<uuid>');
    }
    const card = cards.find((item) => item.id === id) || null;
    if (!card) throw new Error(`cartão ${id} não existe nesta conversa; esperado um cartão aberto`);
    void sessao;
    return card;
  }

  const naVezDosCartoes = criarFilaDeLojas();
  /**
   * Relê o cartão, muda e grava, um por vez na conversa: o rascunho atrasado de
   * uma escolha regravava por cima da resposta que saiu junto. O envio ao tutor
   * e a gravação da nota ficam entre duas destas, nunca dentro.
   * @param {string} sessao @param {unknown} id
   * @param {(card: any) => unknown} mudar devolve `false` quando não há o que gravar
   * @returns {Promise<any>} o cartão como ficou
   */
  const mudarCartao = (sessao, id, mudar) => naVezDosCartoes(sessao, async () => {
    const card = exigirCartaoProprio(sessao, await lerSessaoCartoes(sessao), id);
    if (mudar(card) !== false) await gravarCartao(sessao, card);
    return card;
  });

  /** Cria o cartão pela mesma normalização das ferramentas (uso interno da
      ponte do tutor; DECISÃO B.7 nº 6 para a criação vinda do modelo). */
  async function mostrarCartao(bruto, sessaoAlvo) {
    if (!ehObjetoCartao(bruto)) throw invalido('cartão', bruto, 'object {kind, args}');
    const sessao = sessaoAlvo || sessaoCartaoOuErro();
    let normalizado;
    if (bruto.kind === 'quiz') normalizado = ajudantes.normalizeQuiz(bruto.args);
    else if (bruto.kind === 'ask') normalizado = ajudantes.normalizeAsk(bruto.args);
    else throw invalido('kind', bruto.kind, 'quiz|ask');
    const card = {
      schemaVersion: 1,
      id: `card-${uuid()}`,
      kind: normalizado.kind,
      session: sessao,
      createdAt: agora(),
      state: quizCore.newCard(),
      answer: {},
      ...(normalizado.kind === 'quiz' ? {
        question: normalizado.question,
        details: normalizado.details,
        note: normalizado.note,
        explanation: normalizado.explanation,
        options: normalizado.options,
        multiSelect: normalizado.multiSelect,
        correctValues: normalizado.correctValues,
      } : {questions: normalizado.questions}),
    };
    await gravarCartao(sessao, card);
    const publico = cartaoPublico(card);
    if (sessao === conversaNaTela()) emitirCartao({type: 'shown', conversationId: sessao, card: publico});
    return {id: card.id, card: publico};
  }

  async function mostrarCartaoNota(bruto, sessaoAlvo) {
    if (!ehObjetoCartao(bruto)) throw invalido('nota', bruto, 'object {titulo, conteudo}');
    const titulo = typeof bruto.titulo === 'string' ? bruto.titulo.trim() : '';
    const conteudo = typeof bruto.conteudo === 'string' ? bruto.conteudo : '';
    const maxTitulo = Number(nucleos.tutornotes.maxTitle());
    const maxConteudo = Number(nucleos.tutornotes.maxContent());
    if (!titulo || titulo.includes('/') || titulo.includes('..') || titulo.length > maxTitulo) {
      throw new Error(`Título de nota inválido: use um título sem \`..\`, sem barra e de até ${maxTitulo} caracteres.`);
    }
    if (!conteudo || conteudo.length > maxConteudo) {
      throw new Error(`Conteúdo de nota inválido: use texto de 1 a ${maxConteudo} caracteres.`);
    }
    const sessao = sessaoAlvo || sessaoCartaoOuErro();
    const card = {
      schemaVersion: 1, id: `card-${uuid()}`, kind: 'note', session: sessao, createdAt: agora(),
      state: noteCore.newSuggestion(), title: titulo, content: conteudo,
    };
    await gravarCartao(sessao, card);
    const publico = cartaoPublico(card);
    if (sessao === conversaNaTela()) emitirCartao({type: 'shown', conversationId: sessao, card: publico});
    return {id: card.id, card: publico};
  }

  function respostaDoCartao(card, bruto) {
    if (card.kind === 'quiz') {
      const answer = ajudantes.normalizeQuizAnswer(card, bruto);
      const certas = new Set((card.options || []).map((option, index) => (
        (card.correctValues || []).includes(option.value) ? index + 1 : null
      )).filter(Boolean));
      const escolhidas = new Set(answer.selected);
      const hit = !answer.dontKnow && escolhidas.size === certas.size
        && [...escolhidas].every((index) => certas.has(index));
      return {answer: {...answer, text: ''}, correct: hit, choice: JSON.stringify(answer)};
    }
    const answers = ajudantes.normalizeAskAnswer(card, bruto);
    return {answer: {answers}, correct: false, choice: JSON.stringify(answers)};
  }

  async function cardAnswer(payload = {}) {
    if (!ehObjetoCartao(payload)) throw invalido('resposta', payload, 'object {id, answer}');
    const sessao = sessaoCartaoOuErro();
    let mudou = true;
    const publico = cartaoPublico(await mudarCartao(sessao, payload.id, (card) => {
      if (card.kind === 'note' || card.state.answered || card.state.dismissed || card.state.send?.$ === 'SendState.Sending') return (mudou = false);
      const {answer, correct, choice} = respostaDoCartao(card, ehObjetoCartao(payload.answer) ? payload.answer : {});
      card.answer = answer;
      card.state = quizCore.answerCard(card.state, choice, correct);
      card.draft = {};
      return true;
    }));
    if (!mudou) return publico;
    emitirCartao({type: 'update', conversationId: sessao, card: publico});
    return publico;
  }

  async function cardDraft(payload = {}) {
    if (!ehObjetoCartao(payload)) throw invalido('rascunho', payload, 'object {id, draft}');
    const sessao = sessaoCartaoOuErro();
    if (!(await lerSessaoCartoes(sessao)).some((item) => item.id === payload.id)) return null;
    return cartaoPublico(await mudarCartao(sessao, payload.id, (card) => {
      if (card.kind === 'note' || card.state.answered || card.state.dismissed) return false;
      card.draft = ehObjetoCartao(payload.draft) ? payload.draft : {};
      return true;
    }));
  }

  async function cardDismiss(payload = {}) {
    if (!ehObjetoCartao(payload)) throw invalido('cartão', payload, 'object {id}');
    const sessao = sessaoCartaoOuErro();
    const publico = cartaoPublico(await mudarCartao(sessao, payload.id, (card) => {
      card.state = card.kind === 'note' ? noteCore.dismiss(card.state) : quizCore.dismissCard(card.state);
    }));
    emitirCartao({type: 'update', conversationId: sessao, card: publico});
    return publico;
  }

  const guardandoNotas = new Set();

  async function cardSaveNote(payload = {}) {
    if (!ehObjetoCartao(payload)) throw invalido('nota', payload, 'object {id}');
    const sessao = sessaoCartaoOuErro();
    const cards = await lerSessaoCartoes(sessao);
    const card = exigirCartaoProprio(sessao, cards, payload.id);
    if (card.kind !== 'note') throw invalido('id', payload.id, 'card de nota');
    const inicio = noteCore.startSave(card.state);
    if (inicio.$ !== 'SaveStart.Write') {
      if (inicio.$ === 'SaveStart.Already') return cartaoPublico(card);
      throw new Error(mensagemTutor('err.note.dismissed'));
    }
    if (guardandoNotas.has(card.id)) throw new Error(mensagemTutor('err.note.saving'));
    if (typeof deps.gravarNotaCurso !== 'function') throw new Error(mensagemTutor('err.note.write'));
    guardandoNotas.add(card.id);
    try {
      if (sessaoCartaoOuErro() !== sessao) throw new Error(mensagemTutor('err.note.sessionChanged'));
      const salvo = await deps.gravarNotaCurso(card.title, card.content);
      if (sessaoCartaoOuErro() !== sessao) throw new Error(mensagemTutor('err.note.sessionChanged'));
      const publico = cartaoPublico(await mudarCartao(sessao, card.id, (atual) => {
        atual.state = noteCore.confirmSave(atual.state);
        atual.saved = {title: String(salvo.title || atual.title), rel: String(salvo.rel || ''), path: String(salvo.path || '')};
        delete atual.saveError;
      }));
      emitirCartao({type: 'update', conversationId: sessao, card: publico, saved: true});
      return publico;
    } finally {
      guardandoNotas.delete(card.id);
    }
  }

  async function cardConclude(payload = {}) {
    const id = typeof payload === 'string' ? payload : payload?.id;
    const sessao = sessaoCartaoOuErro();
    if (!(await lerSessaoCartoes(sessao)).some((item) => item.id === id)) return {ok: false, code: 'missing', card: null};
    let recusa = '';
    const card = await mudarCartao(sessao, id, (atual) => {
      const inicio = quizCore.concludeCard(atual.state);
      if (inicio.$ !== 'Conclude.Start') { recusa = String(inicio.$ || '').replace('Conclude.', '').toLowerCase(); return false; }
      atual.state = inicio.card;
      delete atual.sendError;
      return true;
    });
    if (recusa) return {ok: false, code: recusa, card: cartaoPublico(card)};
    emitirCartao({type: 'sending', conversationId: sessao, card: cartaoPublico(card)});
    let resultado;
    try {
      if (typeof deps.enviarTextoTutor !== 'function') throw new Error(mensagemTutor('quiz.sendFailed'));
      resultado = await deps.enviarTextoTutor(ajudantes.resultText(card), sessao);
    } catch (error) {
      const incerto = error?.uncertain === true;
      resultado = {sent: false, retryable: !incerto, uncertain: incerto, error: String(error?.message || error)};
    }
    if (resultado?.sent === true) {
      const publico = cartaoPublico(await mudarCartao(sessao, id, (atual) => {
        atual.state = quizCore.confirmSend(atual.state);
        delete atual.sendError;
      }));
      emitirCartao({type: 'update', conversationId: sessao, card: publico, sent: true, streaming: resultado.streaming === true});
      return {ok: true, card: publico, streaming: resultado.streaming === true};
    }
    const comprovada = resultado?.retryable === true && resultado?.uncertain !== true;
    const erro = resultado?.error || 'Não foi possível enviar o resultado ao tutor.';
    const publico = cartaoPublico(await mudarCartao(sessao, id, (atual) => {
      atual.state = quizCore.abortSend(atual.state, comprovada);
      atual.sendError = String(erro);
    }));
    /* card-session.cjs:174: o envio recusado vai ao log fiel em `card`, com o
       erro achatado (nunca o fio cru marcado). */
    registrarLogFiel('card', 'info', `envio do cartão ${id} recusado: ${achatarTextoMensagem(erro)}`);
    emitirCartao({type: 'failed', conversationId: sessao, card: publico, retryable: comprovada, error: erro});
    return {ok: false, card: publico, retryable: comprovada, error: erro};
  }

  async function cardList() {
    const sessao = sessaoCartaoOuErro();
    const cards = await lerSessaoCartoes(sessao);
    return cards.map(cartaoPublico);
  }

  const metodos = {
    activityList,
    activityRead,
    activityStateGet,
    activityStateSave,
    activityScope,
    activityColumn,
    activityPublishPreview,
    cardAnswer,
    cardDraft,
    cardDismiss,
    cardConclude,
    cardSaveNote,
    /* O nome que o renderer chama (`chat.mjs` → `desk.noteCardSave`, como no
       preload fiel `note-card-save`): sem este alias o clique "Guardar" caía
       no stub do Proxy e resolvia `undefined` sem gravar (R11/R12). */
    noteCardSave: cardSaveNote,
    cardList,
  };

  return {
    metodos,
    /* Uso interno do boot (R9 + ponte MCP): a loja por conversa que o
       quadro-open consome; não é método do renderer. */
    lojaAtividades: {
      listar: listarAtividadesDaConversa,
      ler: lerAtividadeParaQuadro,
      estadoDe: estadoDeItem,
      gravarEstado: gravarEstadoItem,
      publicarCopia: publicarCopiaAtividade,
    },
    /* O `captureActivityScope` fiel (`boot-host.mts:259`) é cru — sem a
       checagem de vigência do canal `activity-scope` — porque a ponte do
       tutor captura antes de medir e o `guard()` do publish revalida. */
    capturarEscopoAtividade: escopoAtividade,
    /** A recusa do `guard()` fiel, para quem já sabe que a conversa não está na tela. */
    erroForaDaTela: () => erroTexto('naoPublicada'),
    invalidarEscopoAtividade,
    /* O `publish` da ponte (`activityBridge.publish` fiel): sem o
       `requireScope` do canal do renderer; a entrada passa pelo
       `assertActivityArgsFit` fiel (`previewConflict`). */
    publicarAtividadeDaPonte: (entrada = {}) => publicarAtividade(entrada, {daPonte: true}),
    publicarResultadoPreviaAtividade,
    registrarPreviaMedida,
    registrar(registrarReal, registrarEvento) {
      for (const nome of Object.keys(metodos)) registrarReal(nome, 'B.7');
      registrarEvento('onActivity', (ouvinte) => {
        ouvinteAtividade.add(ouvinte);
        return () => { ouvinteAtividade.delete(ouvinte); };
      });
      registrarEvento('onCard', (ouvinte) => {
        ouvinteCartao.add(ouvinte);
        return () => { ouvinteCartao.delete(ouvinte); };
      });
    },
    mostrarCartao,
    mostrarCartaoNota,
    assinarAtividade: (ouvinte) => {
      ouvinteAtividade.add(ouvinte);
      return () => { ouvinteAtividade.delete(ouvinte); };
    },
    assinarCartao: (ouvinte) => {
      ouvinteCartao.add(ouvinte);
      return () => { ouvinteCartao.delete(ouvinte); };
    },
    activityPublishPreview,
    listaEventos: () => ({atividades: ouvinteAtividade.size, cartoes: ouvinteCartao.size}),
  };
}

export {criarMetodosCartaoAtividades, criarRascunhosPreviaAtividade, normalizarSpecAtividade, montarDocumentoAtividade, sha256HexTexto, marcarErroCatalogo, traduzirErroAtividade};

