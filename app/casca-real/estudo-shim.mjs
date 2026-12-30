// @ts-check
/* Estudo da casca (Etapa B.7): anotações do leitor (a tinta), Caderno de
   revisão + agenda, busca, estatísticas, rodada sem dicas e notas do curso —
   hosts reais sobre dados isolados, fiéis aos arquivos da 1.5.3
   (`desk/src/study-data/annotations.cjs`, `review.cjs`, `review-draft.cjs`,
   `review-schedule.cjs` (+ identidade), `search.cjs`, `statistics.cjs`,
   `course-notes.cjs`, `no-hints-host.cjs`, `deletion-undo.cjs`).
 *
 * A decisão mora nos núcleos Bend gerados (via `nucleos`, os mesmos que o
   renderer usa); aqui ficam arquivo isolado, leitura tolerante e autorização
   de caminho. A geração do tutor (rascunho, gabarito)
   passa por `coletarTutor` — o pedido isolado de `pedido-isolado.mjs`:
   formato e erros são os do host; o texto é o do fake. */
import {LIMITE_SIMULADO_MS, TEXTOS_PEDIDO, instrucoesRascunho, instrucoesSimulado} from './pedido-isolado.mjs';
import {sanitizeStudyPlan} from './src/study/study-plan.mjs';
import {criarAberturaResultadoBusca, textoAberturaEstudo} from './abrir-promovida-estudo.mjs';
import {criarBuscaFontes} from './busca-fontes-shim.mjs';
import {criarFilaDeLojas} from './fila-lojas.mjs';

/** @type {any} */
const sha1Hex = (texto) => {
  const bytes = new TextEncoder().encode(texto);
  let h0 = 0x67452301; let h1 = 0xefcdab89; let h2 = 0x98badcfe; let h3 = 0x10325476; let h4 = 0xc3d2e1f0;
  const bitlen = bytes.length * 8;
  const comBitlen = bytes.length + 1 + ((56 - ((bytes.length + 1) % 64) + 64) % 64) + 8;
  const msg = new Uint8Array(comBitlen);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const vista = new DataView(msg.buffer);
  vista.setUint32(comBitlen - 4, bitlen >>> 0);
  vista.setUint32(comBitlen - 8, Math.floor(bitlen / 0x100000000));
  const rotl = (x, n) => (x << n) | (x >>> (32 - n));
  const w = new Int32Array(80);
  for (let bloco = 0; bloco < comBitlen; bloco += 64) {
    for (let i = 0; i < 16; i++) w[i] = vista.getInt32(bloco + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let a = h0; let b = h1; let c = h2; let d = h3; let e = h4;
    for (let i = 0; i < 80; i++) {
      let f; let k;
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const temp = (rotl(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = temp;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4);
};

const NIL = {$: 'Nil'};
const ehObjetoB7 = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/* `wholeNat` fiel (`desk/src/bend-nat.mjs:50`): trunca e satura em 0..2^48-1.
   Zerar a fração fazia o batimento em instante real (com ms) não contar. */
const NAT_MAX = 2 ** 48 - 1;
const wholeNat = (v) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(NAT_MAX, Math.max(0, n)) : 0;
};
const coreList = (items) => items.reduceRight((tail, head) => ({$: 'Con', head, tail}), NIL);
const coreArray = (node) => {
  const out = [];
  for (let cur = node; cur && cur.$ === 'Con'; cur = cur.tail) out.push(cur.head);
  return out;
};
const resolverCaminho = (p) => {
  const texto = String(p || '');
  const absoluto = texto.startsWith('/');
  const partes = [];
  for (const seg of texto.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') partes.pop();
    else partes.push(seg);
  }
  return (absoluto ? '/' : '') + partes.join('/');
};

/* Desfazer de remoção (porta de `deletion-undo.cjs`, em memória do processo).
   O TTL/limite vêm do núcleo quando presente; a fábrica roda também antes
   dos núcleos ESM publicarem __summaB7 (semente do plano no boot), então os
   valores-padrão espelham o núcleo (60000 ms, 64 entradas). */
function criarUndoStore(undoview) {
  const entradas = new Map();
  const ttl = () => Number(undoview?.ttlMs?.() ?? 60000);
  const limite = () => Number(undoview?.maxEntries?.() ?? 64);
  function poda() {
    const agora = Date.now();
    const ttlMs = ttl();
    for (const [token, entrada] of entradas) {
      if (agora - entrada.at > ttlMs) entradas.delete(token);
    }
    while (entradas.size > limite()) {
      entradas.delete(entradas.keys().next().value);
    }
  }
  return {
    issue(scopeKey, payload) {
      poda();
      const bytes = new Uint8Array(9);
      crypto.getRandomValues(bytes);
      const token = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
      entradas.set(token, {scopeKey, payload, at: Date.now()});
      poda();
      return token;
    },
    take(scopeKey, token) {
      poda();
      const tx = typeof token === 'string' ? token.trim() : '';
      if (!tx) return {ok: false, reason: 'unknown'};
      const entrada = entradas.get(tx);
      if (!entrada) return {ok: false, reason: 'unknown'};
      entradas.delete(tx);
      if (entrada.scopeKey !== scopeKey) return {ok: false, reason: 'scope'};
      /* `devolver`: a gravação falhou, então o Desfazer continua valendo. */
      return {ok: true, payload: entrada.payload, devolver: () => { entradas.set(tx, entrada); }};
    },
    apagarChave(scopeKey) {
      for (const [token, entrada] of entradas) {
        if (entrada.scopeKey === scopeKey) entradas.delete(token);
      }
    },
  };
}

const MSG = {
  annotEmpty: 'Escreva um trecho ou uma observação para salvar.',
  annotUnauthorized: 'O material desta anotação não está na biblioteca autorizada desta matéria.',
  /* `err.studyhost.sessionChangedSave/Undo` dos locales fiéis (o texto
     em inglês entra por `deps.textosSessaoMudou` quando a UI está em en). */
  sessionChangedSave: 'A sessão mudou; reabra as anotações antes de salvar.',
  sessionChangedUndo: 'A sessão mudou; reabra as anotações antes de desfazer.',
  questionRequired: 'Escreva a questão do item para guardar.',
  solutionRequired: 'Escreva a resposta certa do item para guardar.',
  /* `review.error.bookMissing` dos locales fiéis; o texto em inglês entra
     por `deps.textoLivroSumiu` quando a UI está em en. */
  bookMissing: 'O livro deste cartão não está mais no Livros. Nada foi gravado.',
  storeTooBig: 'O Caderno ficou grande demais para salvar esta alteração. Os itens existentes foram mantidos.',
  pickAnswer: 'Escolha uma resposta do tutor para preparar a revisão.',
  searchUnknown: 'Resultado não reconhecido.',
  searchUnauthorized: 'O resultado saiu da biblioteca autorizada.',
  searchNoteMissing: 'Anotação não encontrada.',
  searchReviewMissing: 'Item do Caderno não encontrado.',
  examUnavailable: 'Esta rodada não está disponível.',
  examCaptureUnavailable: 'A rodada precisa de uma captura. Conecte o Ambitus.',
  examCaptureMissing: 'Capture o simulado preenchido com Conferir antes de entregar.',
  examCapturesFull: 'Este simulado já tem as 4 páginas capturadas.',
  /* `exam.round.noHints` dos locales; o texto em inglês entra por
     `deps.textoSemDicas` quando a UI está em en. */
  examNoHints: 'Sem dicas até você entregar',
};

/** @param {any} deps */
function criarMetodosEstudo(deps) {
  const {invoke, nucleos} = deps;
  /* Guardas de navegação/mutação fiéis (`desk-guards-host.cjs`/hosts da
     1.5.3): injetadas pelo shim-boot; fakes antigos sem elas seguem passando. */
  const comNavegacao = typeof deps.comNavegacao === 'function' ? deps.comNavegacao : (/** @type {any} */ fn) => fn();
  const afirmarSemMutacao = typeof deps.afirmarSemMutacao === 'function' ? deps.afirmarSemMutacao : () => {};
  const afirmarSemNavegacao = typeof deps.afirmarSemNavegacao === 'function' ? deps.afirmarSemNavegacao : () => {};
  const annotCore = nucleos.studyannotations;
  const scheduleCore = nucleos.reviewschedule;
  const treinoCore = nucleos.treino;
  const kindCore = nucleos.errorkind;
  const statsCore = nucleos.studystats;
  const reviewCore = nucleos.review;
  const searchCore = nucleos.studysearch;
  const noHintsCore = nucleos.rodadasemdicas;
  const tempoCore = nucleos.temposimulado;
  const undoStore = criarUndoStore(nucleos.undoview);
  /* Idioma da UI para os textos de catálogo da abertura. */
  const idiomaUi = () => (typeof deps.idiomaUi === 'function' ? deps.idiomaUi() : 'pt-BR');
  /* O handler `study-search-open` fiel (`study-host.cjs:30-88`) sobre a
     fiação do host (`deps.abrirDestino`, montada no shim-boot); sem a fiação
     (harness de unidade do estudo) vale o caminho mínimo de só devolver os
     dados da matéria corrente. */
  const abrirResultadoBusca = deps.abrirDestino && typeof deps.abrirDestino === 'object'
    ? criarAberturaResultadoBusca({
      ...deps.abrirDestino,
      dadosIniciais: async () => (typeof deps.dadosIniciais === 'function' ? await deps.dadosIniciais() : null),
    })
    : null;
  /* Escopo capturado na leitura (achado 10/P2): espelha o `noteScope`
     do study-host fiel — salvar/desfazer fora do (curso, sessão) lidos
     recusa em vez de gravar na matéria nova em silêncio. Antes da
     primeira leitura nada está capturado e a guarda não barra (o
     renderer real lê ao abrir o painel, antes do Salvar; a fiel recusa
     também até esse ponto — desvio registrado no RESULTADO P2). */
  /** @type {string | null} */
  let escopoCapturado = null;
  /** @param {'salvar' | 'desfazer'} acao @returns {string} */
  const textoSessaoMudou = (acao) => {
    const textos = typeof deps.textosSessaoMudou === 'function' ? deps.textosSessaoMudou() : null;
    return textos?.[acao] || (acao === 'salvar' ? MSG.sessionChangedSave : MSG.sessionChangedUndo);
  };
  /**
   * @param {string} key @param {'salvar' | 'desfazer'} acao
   * @returns {void}
   */
  function conferirEscopoCapturado(key, acao) {
    if (escopoCapturado === null || escopoCapturado === key) return;
    throw new Error(textoSessaoMudou(acao));
  }
  const textoBend = (v) => (typeof deps.ajudantes?.textoBend === 'function' ? deps.ajudantes.textoBend(v) : String(v));
  const agora = () => (typeof deps.agora === 'function' ? deps.agora() : Date.now());
  const uuid = () => (typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `id-${Date.now().toString(16)}-${Math.floor(Math.random() * 1e9).toString(16)}`);
  /* Id de anotação nova no desenho fiel: `n-<uuid>` (`newId`,
     annotations.cjs:221) — um pdf-notes.json trocado entre os apps
     mantém um desenho só de id (achado 17/P2). */
  const novoIdAnotacao = () => `n-${uuid()}`;

  async function lerStore(nome, padrao = null) {
    const texto = await invoke('casca_estudo_ler', {nome});
    if (texto == null) return padrao;
    try {
      const valor = JSON.parse(texto);
      return ehObjetoB7(valor) ? valor : padrao;
    } catch {
      return padrao;
    }
  }

  async function gravarStore(nome, valor) {
    await invoke('casca_estudo_gravar', {nome, texto: `${JSON.stringify(valor, null, 1)}\n`});
  }

  const naVezDaLoja = criarFilaDeLojas();

  /* ---- anotações do leitor (a tinta): porta de annotations.cjs ---- */

  /* Getters preguiçosos: a fábrica também roda antes de os núcleos ESM
     publicarem __summaB7 (semente do plano no boot); os padrões espelham o
     núcleo studyannotations (maxId 80, maxItems 500). */
  const anot = {
    maxScopes: 500,
  };
  Object.defineProperties(anot, {
    idCap: {enumerable: true, get: () => Number(annotCore?.maxId?.() ?? 80)},
    maxItems: {enumerable: true, get: () => Number(annotCore?.maxItems?.() ?? 500)},
  });

  const FREE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

  function scopeOf(scope) {
    const courseId = typeof scope?.courseId === 'string' ? scope.courseId.slice(0, 400) : '';
    const freeId = !courseId && typeof scope?.conversationId === 'string' && FREE_ID_RE.test(scope.conversationId)
      ? scope.conversationId : '';
    return annotCore.scopeOf(!!freeId, courseId, freeId);
  }

  function itemCore(host) {
    return {
      $: 'NoteItem',
      id: typeof host.id === 'string' ? host.id : '',
      kind: host.kind === 'duvida' ? {$: 'NoteDoubt'} : {$: 'NoteNote'},
      quote: typeof host.quote === 'string' ? host.quote : '',
      note: typeof host.note === 'string' ? host.note : '',
      ref: {
        $: 'NoteRef',
        name: typeof host.ref?.name === 'string' ? host.ref.name : '',
        rel: typeof host.ref?.rel === 'string' ? host.ref.rel : '',
        path: typeof host.ref?.path === 'string' ? host.ref.path : '',
        page: wholeNat(host.ref?.page),
      },
    };
  }

  function hostItem(node, tempos = {}) {
    return {
      id: node.id,
      kind: node.kind?.$ === 'NoteDoubt' ? 'duvida' : 'nota',
      quote: node.quote, note: node.note,
      ref: {name: node.ref.name, rel: node.ref.rel, path: node.ref.path, page: Number(node.ref.page)},
      createdAt: tempos.createdAt || tempos.updatedAt || 0,
      updatedAt: tempos.updatedAt || tempos.createdAt || 0,
    };
  }

  function normalizarNota(raw, {keep = true} = {}) {
    if (!ehObjetoB7(raw)) return null;
    const id = typeof raw.id === 'string' ? raw.id : '';
    if (id.length > anot.idCap) return null;
    const ref = ehObjetoB7(raw.ref) ? raw.ref : {};
    const item = annotCore.newItem(
      id,
      raw.kind === 'duvida',
      typeof raw.quote === 'string' ? raw.quote : '',
      typeof raw.note === 'string' ? raw.note : '',
      typeof ref.name === 'string' ? ref.name : '',
      typeof ref.rel === 'string' ? ref.rel : '',
      typeof ref.path === 'string' ? ref.path : '',
      wholeNat(ref.page),
    );
    if (keep && !annotCore.keep(item)) return null;
    const createdAt = (Number.isSafeInteger(raw.createdAt) && raw.createdAt > 0 ? raw.createdAt : 0)
      || (Number.isSafeInteger(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : 0) || agora();
    const updatedAt = (Number.isSafeInteger(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : 0) || createdAt;
    return hostItem(item, {createdAt, updatedAt});
  }

  function normalizarChaveNota(raw) {
    if (!ehObjetoB7(raw)) return null;
    const id = typeof raw.id === 'string' ? raw.id : '';
    if (!id || id.length > anot.idCap) return null;
    return normalizarNota({...raw, id}, {keep: false});
  }

  function normalizarListaNotas(raw) {
    const out = [];
    for (const one of Array.isArray(raw) ? raw : []) {
      if (out.length >= anot.maxItems) break;
      const item = normalizarNota(one);
      if (item) out.push(item);
    }
    return out;
  }

  function assertAutorizado(item, autorizados) {
    const alvo = resolverCaminho(item.ref.path || '');
    /* Fiel (isAuthorizedRef, annotations.cjs): anotação sem ref é válida —
       o caminho vazio nunca é o motivo da recusa. */
    if (!alvo) return;
    if (!autorizados.some((p) => resolverCaminho(p) === alvo)) {
      const erro = new Error(MSG.annotUnauthorized);
      erro.code = 'UNAUTHORIZED';
      throw erro;
    }
  }

  /* Teto de leitura da loja (achado 16/P2): o `MAX_STORE_BYTES` fiel
     (annotations.cjs:42) — acima de 4 MiB a loja conta como corrompida
     e é quarentenada no persistir, nunca erro cru de comando. O teto
     de 8 MiB do Rust fica como guarda externa dos demais arquivos. */
  const MAX_STORE_BYTES = 4 * 1024 * 1024;

  /* Leitura da loja de anotações espelhando o `readStore` fiel
     (annotations.cjs): JSON ilegível, loja acima do teto (ou leitura
     recusada pelo teto do Rust) marca `corrupt` — a cópia de segurança
     sai no persistir, como o `backupCorrupt` do `persistScope` fiel;
     JSON válido que não é objeto vira loja vazia sem marca, e arquivo
     ausente idem. */
  async function lerNotasStore() {
    let texto;
    try {
      texto = await invoke('casca_estudo_ler', {nome: 'pdf-notes.json'});
    } catch {
      return {store: {}, corrupt: true};
    }
    if (texto == null) return {store: {}, corrupt: false};
    if (new TextEncoder().encode(texto).length > MAX_STORE_BYTES) return {store: {}, corrupt: true};
    try {
      const valor = JSON.parse(texto);
      return {store: ehObjetoB7(valor) ? valor : {}, corrupt: false};
    } catch {
      return {store: {}, corrupt: true};
    }
  }

  /* Quarentena de loja ilegível (o `backupCorrupt` fiel): o comando Rust
     renomeia para `pdf-notes.corrupt-<carimbo>.json` antes de qualquer
     gravação por cima (persistir). Falha é
     engolida como lá — a gravação seguinte decide. */
  async function quarentenarLojaCorrompida() {
    const carimbo = new Date(agora()).toISOString().replace(/[:.]/g, '-').replace(/Z$/, '');
    await invoke('casca_estudo_quarentenar', {nome: 'pdf-notes.json', carimbo}).catch(() => null);
  }

  async function persistirNotas(key, shaped, raw, corrupt = false, legado = null) {
    if (corrupt) await quarentenarLojaCorrompida();
    const store = {...raw};
    if (legado) delete store[legado];
    if (shaped.length) store[key] = shaped;
    else delete store[key];
    const keys = Object.keys(store);
    if (keys.length > anot.maxScopes) {
      let excess = keys.length - anot.maxScopes;
      for (const stale of keys) {
        if (excess <= 0) break;
        if (stale === key) continue;
        delete store[stale];
        excess--;
      }
    }
    await gravarStore('pdf-notes.json', store);
    return shaped;
  }

  function shapedNotas(resultado, atual, fresh) {
    const tempos = new Map(atual.map((one) => [one.id, one]));
    return resultado.map((node) => {
      const item = hostItem(node, {
        createdAt: tempos.get(node.id)?.createdAt || fresh?.createdAt,
        updatedAt: tempos.get(node.id)?.updatedAt || fresh?.updatedAt,
      });
      if (item.id === fresh?.id) {
        item.createdAt = fresh.createdAt;
        item.updatedAt = fresh.updatedAt;
      }
      return item;
    });
  }

  const mesmoConteudoNota = (a, b) => (
    a.ref.path === b.ref.path && a.ref.page === b.ref.page
    && a.quote === b.quote && a.note === b.note && a.kind === b.kind
  );

  async function escopoAtual() {
    const curso = deps.cursoAtual?.() || {};
    const sessao = deps.sessaoAtual?.() || {};
    return scopeOf({courseId: curso.id, conversationId: sessao.conversationId});
  }

  function notasDoEscopo(store, key) {
    const idLegado = deps.chaveLegadaCurso?.(deps.cursoAtual?.()?.id);
    const candidato = idLegado ? scopeOf({courseId: idLegado}) : null;
    const legado = !Object.hasOwn(store, key) && candidato && Object.hasOwn(store, candidato) ? candidato : null;
    return {items: normalizarListaNotas(store[legado ?? key]), legado};
  }

  async function studyNotesRead(_payload) {
    const key = await escopoAtual();
    escopoCapturado = key;
    const {store} = await lerNotasStore();
    return {items: notasDoEscopo(store, key).items, scope: key};
  }

  function studyNotesSave(payload = {}) { return naVezDaLoja('pdf-notes.json', () => studyNotesSaveNaVez(payload)); }
  async function studyNotesSaveNaVez(payload) {
    afirmarSemMutacao();afirmarSemNavegacao();
    const key = await escopoAtual();
    conferirEscopoCapturado(key, 'salvar');
    const {store, corrupt} = await lerNotasStore();
    const {items: atual, legado} = notasDoEscopo(store, key);
    const mode = payload.mode === 'edit' ? 'edit' : payload.mode === 'remove' ? 'remove' : 'add';
    const source = normalizarNota(payload.item);
    const keyRaw = payload.key ?? (payload.id ? {id: String(payload.id)} : null);
    const target = keyRaw ? normalizarChaveNota(keyRaw) : source;
    if (mode !== 'remove' && !source) throw new Error(MSG.annotEmpty);
    if (mode !== 'remove' && source) {
      /* A ref salva como veio: anotação sem caminho é válida e nasce
         vazia (`isAuthorizedRef` fiel devolve true para alvo vazio) —
         sem painel aberto, nada de apontar para o primeiro material
         da lista, que a pessoa não escolheu. */
      const autorizados = deps.caminhosAutorizados?.() || [];
      const anterior = mode === 'edit' && target ? atual.find((one) => one.id === target.id) : null;
      const mudou = !anterior || resolverCaminho(anterior.ref.path || '') !== resolverCaminho(source.ref.path || '');
      if (mudou) assertAutorizado(source, autorizados);
    }
    const lista = coreList(atual.map(itemCore));
    let shaped;
    let removida = null;
    if (mode === 'remove') {
      if (!target) return {items: atual, scope: key};
      removida = atual.find((one) => one.id === target.id) || null;
      shaped = shapedNotas(coreArray(annotCore.removeSame(lista, itemCore(target))), atual, null);
    } else if (mode === 'edit') {
      if (!target || !source) return {items: atual, scope: key};
      const fresh = {...source, id: target.id, createdAt: target.createdAt, updatedAt: agora()};
      shaped = shapedNotas(coreArray(annotCore.replaceSame(lista, itemCore(target), itemCore(fresh))), atual, fresh);
    } else {
      if (atual.some((one) => mesmoConteudoNota(one, source))) return {items: atual, scope: key};
      const fresh = {...source, id: novoIdAnotacao(), createdAt: agora(), updatedAt: agora()};
      shaped = shapedNotas(coreArray(annotCore.addItem(lista, itemCore(fresh))), atual, fresh);
    }
    if (JSON.stringify(shaped) === JSON.stringify(atual)) return {items: atual, scope: key};
    await persistirNotas(key, shaped, store, corrupt, legado);
    const retorno = {items: shaped, scope: key};
    if (mode === 'remove' && removida) {
      const token = undoStore.issue(key, {item: removida, index: atual.findIndex((one) => one.id === removida.id)});
      retorno.undoToken = token;
    } else {
      undoStore.apagarChave(key);
    }
    return retorno;
  }

  /** O aviso da tela manda `{token}`, como no `reviewUndo`; o texto puro também vale. */
  function studyNotesUndo(pedido) {
    const token = typeof pedido === 'string' ? pedido : String(pedido?.token || '');
    return naVezDaLoja('pdf-notes.json', () => studyNotesUndoNaVez(token));
  }
  async function studyNotesUndoNaVez(token) {
    afirmarSemMutacao();afirmarSemNavegacao();
    const key = await escopoAtual();
    conferirEscopoCapturado(key, 'desfazer');
    const decisao = undoStore.take(key, token);
    if (!decisao.ok) return {ok: false, reason: decisao.reason, items: [], scope: key};
    const {item, index} = decisao.payload;
    const {store, corrupt} = await lerNotasStore();
    const atual = normalizarListaNotas(store[key]);
    if (atual.some((one) => one.id === item.id)) return {ok: false, reason: 'duplicate', items: atual, scope: key};
    const pos = Math.max(0, Math.min(Number(index) || 0, atual.length));
    const proxima = [...atual.slice(0, pos), item, ...atual.slice(pos)].slice(0, anot.maxItems);
    try { await persistirNotas(key, proxima, store, corrupt); } catch (erro) { decisao.devolver(); throw erro; }
    return {ok: true, items: proxima, scope: key};
  }

  /* ---- Caderno de revisão: porta de review.cjs ---- */

  const idiomaTutor = () => (deps.idiomaTutor?.() === 'en' ? 'en' : 'pt-BR');
  const ehLivroKey = (k) => typeof k === 'string' && /^livro:[a-f0-9]{64}$/.test(k);
  const chaveCurso = (id) => (typeof id === 'string' ? id : '').slice(0, 120);
  /* A aba Livre não tem Caderno de curso (o `reviewPayload` fiel devolve []
     nela, `course-state-host.cjs:192`): a agenda do escopo livre fica fora. */
  const ID_LIVRE_ESTUDO = 'mesa-free';
  const ehCursoLivreEstudo = (id) => chaveCurso(id) === ID_LIVRE_ESTUDO;

  function itemCoreReview(one) {
    return {
      question: one.question, attempt: one.attempt, solution: one.solution, difficulty: one.difficulty,
      ref: {name: one.ref.name, page: wholeNat(one.ref.page), path: one.ref.path, exercise: one.ref.exercise || ''},
      errorKind: kindCore.kindFromTag(one.errorKind),
    };
  }

  function normalizarItemReview(raw) {
    if (!ehObjetoB7(raw)) return null;
    const ref = ehObjetoB7(raw.ref) ? raw.ref : {};
    const texto = (v) => (typeof v === 'string' ? v.normalize('NFC').trim() : '');
    const item = reviewCore.newItem(
      texto(raw.question), texto(raw.attempt), texto(raw.difficulty), texto(ref.name),
      wholeNat(ref.page), texto(ref.path),
      kindCore.kindFromTag(typeof raw.errorKind === 'string' ? raw.errorKind : ''),
    );
    if (!reviewCore.keepItem(item)) return null;
    const solution = item.ref.path.startsWith('livro:') && typeof raw.solution === 'string'
      ? reviewCore.fitAttempt(String(raw.solution).normalize('NFC').trim()) : '';
    const exercise = ehLivroKey(item.ref.path) && typeof ref.exercise === 'string' && /^\d{1,10}:\d{1,10}$/.test(ref.exercise)
      ? ref.exercise : '';
    return {
      question: item.question, attempt: item.attempt,
      ...(solution ? {solution} : {}),
      difficulty: item.difficulty,
      ref: {name: item.ref.name, page: Number(item.ref.page), path: item.ref.path, ...(exercise ? {exercise} : {})},
      errorKind: kindCore.kindTag(item.errorKind),
    };
  }

  function normalizarListaReview(raw) {
    const limite = Number(reviewCore.maxItems());
    const out = [];
    for (const item of Array.isArray(raw) ? raw : []) {
      if (out.length >= limite) break;
      const one = normalizarItemReview(item);
      if (one) out.push(one);
    }
    return out;
  }

  async function lerReviewStore() {
    const bruto = await lerStore('review.json', {});
    return ehObjetoB7(bruto) ? bruto : {};
  }

  async function gravarReviewStore(store) {
    const texto = `${JSON.stringify(store, null, 1)}\n`;
    if (new TextEncoder().encode(texto).length > 1024 * 1024) throw Object.assign(new Error(MSG.storeTooBig), {code: 'REVIEW_FULL'});
    await gravarStore('review.json', store);
  }

  async function lerItensReview(courseId) {
    return normalizarListaReview((await lerReviewStore())[chaveCurso(courseId)]);
  }

  /** O Caderno que a tela mostra: a matéria e os livros (`reviewPayload` fiel,
   *  `course-state-host.cjs:191-196`). @param {string} [courseId] */
  async function payloadReview(courseId = (deps.cursoAtual?.() || {}).id) {
    const store = await lerReviewStore();
    const entradasLivro = Object.entries(store).filter(([chave]) => ehLivroKey(chave));
    const estadosLivro = typeof deps.livroReferenciaExiste === 'function'
      ? await Promise.all(entradasLivro.map(([chave]) => deps.livroReferenciaExiste(chave)))
      : entradasLivro.map(() => true);
    const livros = [];
    for (let i = 0; i < entradasLivro.length; i += 1) {
      const [chave, lista] = entradasLivro[i];
      const refState = estadosLivro[i] ? 'ok' : 'missing';
      for (const item of normalizarListaReview(lista)) if (item.ref.path === chave) livros.push({...item, refState});
    }
    const daMateria = ehCursoLivreEstudo(courseId) ? [] : normalizarListaReview(store[chaveCurso(courseId)]);
    return [...daMateria, ...livros];
  }

  async function escreverItensReview(courseId, items) {
    const store = await lerReviewStore();
    const key = chaveCurso(courseId);
    const list = normalizarListaReview(items);
    if (list.length) store[key] = list;
    else delete store[key];
    await gravarReviewStore(store);
    return list;
  }

  const mesmoItemReview = (a, b) => reviewCore.sameItem(itemCoreReview(a), itemCoreReview(b));

  function reviewSaveOp(pedido = {}) { return naVezDaLoja('review.json', () => reviewSaveOpNaVez(pedido)); }
  async function reviewSaveOpNaVez({courseId, mode, item, key}) {
    const atual = await lerItensReview(courseId);
    const source = normalizarItemReview(item);
    const target = normalizarItemReview(key) || source;
    if (mode !== 'remove' && !source) throw new Error(MSG.questionRequired);
    let next = atual;
    const lista = coreList(atual.map(itemCoreReview));
    if (mode === 'remove') {
      if (target) next = coreArray(reviewCore.removeSame(lista, itemCoreReview(target)));
    } else if (mode === 'edit') {
      if (ehLivroKey(courseId) && ehObjetoB7(item) && Object.hasOwn(item, 'solution') && !source?.solution) {
        throw new Error(MSG.solutionRequired);
      }
      const solution = source?.solution || atual.find((one) => mesmoItemReview(one, target))?.solution;
      next = coreArray(reviewCore.replaceSame(lista, itemCoreReview(target), itemCoreReview({...source, solution})));
    } else if (source) {
      next = coreArray(reviewCore.addItem(lista, itemCoreReview(source)));
    }
    const shaped = normalizarListaReview(next.map((one) => ({
      ...one,
      errorKind: typeof one.errorKind === 'string' ? one.errorKind : kindCore.kindTag(one.errorKind),
    })));
    if (JSON.stringify(shaped) === JSON.stringify(atual)) return atual;
    const escritos = await escreverItensReview(courseId, shaped);
    if (mode === 'edit') await levarAgenda(courseId, target, source).catch((erro) => deps.registrarChamada?.('agendaEditada', String(erro)));
    return escritos;
  }

  /** A identidade sai do enunciado: sem isto, corrigir uma palavra zerava os dias e o histórico do cartão. */
  function levarAgenda(courseId, antes, depois) {
    return naVezDaLoja('review-schedule.json', async () => {
      const at = agora();
      const de = itemDaListaAgenda(antes, at, diaLocalDe(at))?.id, para = itemDaListaAgenda(depois, at, diaLocalDe(at))?.id;
      if (!de || !para || de === para) return;
      const store = await lerAgendaStore();
      const itens = store.courses[chaveCurso(courseId)]?.items || [];
      const velho = itens.find((one) => one.id === de);
      if (!velho || itens.some((one) => one.id === para && one.active)) return;
      /* Uma versão antiga e inativa com o mesmo enunciado cede o lugar. */
      const sobra = itens.findIndex((one) => one.id === para);
      if (sobra >= 0) itens.splice(sobra, 1);
      velho.id = para;
      await gravarAgendaStore(store);
    });
  }

  /* Remoção com Desfazer do Caderno (o token guarda o instantâneo da agenda). */
  async function reviewRemoveCourseNote(courseId, payload) {
    const atual = await lerItensReview(courseId);
    const removida = normalizarItemReview(payload?.key) || normalizarItemReview(payload?.item);
    const antes = JSON.stringify(atual);
    const items = await reviewSaveOp({courseId, mode: 'remove', item: payload?.item, key: payload?.key});
    if (JSON.stringify(items) === antes || !removida) return {items};
    const alvo = items.length < atual.length ? atual.find((one) => mesmoItemReview(one, removida)) : null;
    const token = undoStore.issue(`review:${scopeOf({courseId})}`, {item: alvo || removida})
      ;
    return {items, undoToken: token};
  }

  async function reviewUndoRemoved(token, courseId) {
    const curso = deps.cursoAtual?.() || {};
    const cursoId = String(courseId || curso.id || '');
    const key = `review:${scopeOf({courseId: cursoId})}`;
    const decisao = undoStore.take(key, token);
    if (!decisao.ok) return {ok: false, reason: decisao.reason};
    const item = decisao.payload.item;
    if (!item) return {ok: false, reason: 'unknown'};
    const scopeKey = String(token);
    void scopeKey;
    try { await reviewSaveOp({courseId: cursoId, mode: 'add', item}); } catch (erro) { decisao.devolver(); throw erro; }
    return {ok: true, items: await payloadReview()};
  }

  /* ---- agenda de revisão: porta de review-schedule.cjs ---- */

  const diaDe = (segundos, fuso) => Number(statsCore.dayNumber(wholeNat(segundos), wholeNat(fuso.offsetMinutes), Boolean(fuso.west)));
  const diaLocalDe = (at) => {
    const desloc = deps.fusoHorario ? deps.fusoHorario() : new Date().getTimezoneOffset();
    return diaDe(Math.floor(Math.max(0, at) / 1000), {offsetMinutes: Math.abs(desloc), west: desloc > 0});
  };
  /* B.10 (adendo B7a): a identidade fiel é `sha1(keySource(pergunta, nome,
     página, caminho, exercício))` do núcleo gerado. A junção anterior
     (com tentativa/dificuldade na chave) gerava ids que a 1.5.3 não
     reconhecia — o sync dela recriava os itens como vencendo hoje, e os
     dois lados mostravam contagens diferentes do mesmo runtime. */
  const estavelId = (/** @type {any} */ item) => {
    const fonte = typeof scheduleCore.keySource === 'function'
      ? String(scheduleCore.keySource(
        item.question, item.ref.name, Number(item.ref.page) || 0,
        item.ref.path, item.ref.exercise || '',
      ))
      : [item.question, item.ref.name, item.ref.page, item.ref.path, item.ref.exercise || ''].join('\u0000');
    return sha1Hex(fonte).slice(0, 16);
  };

  /* Normalização e comparação do `sync` fiel (`review-schedule.cjs:120-189,
     275-323`): `refState` é só de exibição (`viewOf`), nunca campo gravado;
     `lastResult` vazio é `''`; a ordem das chaves é a de `normalizeItem`. */
  const textoAgenda = (v, cap) => (typeof v === 'string' ? v.slice(0, cap) : '');
  const inteiroAgenda = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
  };

  function normalizarRefAgenda(raw) {
    const ref = ehObjetoB7(raw) ? raw : {};
    return {
      name: textoAgenda(ref.name, Number(reviewCore.maxName())),
      page: inteiroAgenda(ref.page),
      path: textoAgenda(ref.path, Number(reviewCore.maxPath())),
      ...(ref.exercise ? {exercise: textoAgenda(ref.exercise, 40)} : {}),
    };
  }

  const TAGS_RESULTADO = ['errei', 'dificil', 'bom', 'facil'];
  const TAGS_KIND = ['concept', 'method', 'execution', 'reading', 'recall', 'none'];
  const tagKindValida = (v) => (TAGS_KIND.includes(v) ? v : 'none');
  const registroResultado = (tag) => coreArray(scheduleCore.resultsOrder()).find((r) => scheduleCore.tagMatches(r, tag)) || null;
  const registroKind = (tag) => coreArray(kindCore.kindsOrder()).find((k) => kindCore.kindTag(k) === tag)
    || coreArray(kindCore.kindsOrder()).pop();
  const paraCoreState = (item) => ({
    $: 'ScheduleState',
    interval: wholeNat(item.interval), reps: wholeNat(item.reps),
    lapses: wholeNat(item.lapses), due: wholeNat(item.due),
  });

  function normalizarLogAgenda(raw) {
    const source = ehObjetoB7(raw) ? raw : {};
    const resultado = registroResultado(textoAgenda(source.result, 20));
    const primeiro = coreArray(scheduleCore.resultsOrder())[0];
    const result = resultado || primeiro;
    return {
      day: inteiroAgenda(source.day),
      result: String(scheduleCore.resultTag(result)),
      kind: resultado ? String(kindCore.kindTag(scheduleCore.resultKind(resultado, registroKind(source.kind)))) : 'none',
      at: inteiroAgenda(source.at),
    };
  }

  function normalizarItemAgenda(raw) {
    if (!ehObjetoB7(raw)) return null;
    const solution = typeof raw.solution === 'string' && raw.solution
      ? {solution: textoAgenda(raw.solution, Number(reviewCore.maxAttempt()))} : {};
    return {
      id: textoAgenda(raw.id, 40),
      question: textoAgenda(raw.question, Number(reviewCore.maxQuestion())),
      attempt: textoAgenda(raw.attempt, Number(reviewCore.maxAttempt())),
      ...solution,
      difficulty: textoAgenda(raw.difficulty, Number(reviewCore.maxDifficulty())),
      errorKind: tagKindValida(typeof raw.errorKind === 'string' ? raw.errorKind : ''),
      ref: normalizarRefAgenda(raw.ref),
      interval: inteiroAgenda(raw.interval),
      reps: inteiroAgenda(raw.reps),
      lapses: inteiroAgenda(raw.lapses),
      due: inteiroAgenda(raw.due),
      lastResult: textoAgenda(raw.lastResult, 20),
      history: (Array.isArray(raw.history) ? raw.history : [])
        .slice(0, Number(scheduleCore.historyCap())).map(normalizarLogAgenda),
      createdAt: inteiroAgenda(raw.createdAt),
      updatedAt: inteiroAgenda(raw.updatedAt),
      active: raw.active === false ? false : true,
    };
  }

  /* `itemFromChecklist` fiel: item novo nasce vencendo hoje e só entra se
     tiver questão (trim não vazio). */
  function itemDaListaAgenda(one, at, today) {
    const source = ehObjetoB7(one) ? one : {};
    const ref = normalizarRefAgenda(source.ref);
    const item = normalizarItemAgenda({
      id: estavelId({...source, ref}),
      question: source.question, attempt: source.attempt, solution: source.solution,
      difficulty: source.difficulty, errorKind: source.errorKind, ref,
      interval: 0, reps: 0, lapses: 0, due: today, lastResult: '', history: [],
      createdAt: at, updatedAt: at, active: true,
    });
    return item && item.question.trim() ? item : null;
  }

  /* Migração de identidade legada (porta de `migrateItems`/`mergeHistory` de
     review-schedule-identity.cjs): id antigo = sha1(legacyKeySource) quando
     algum campo da chave contém '|'; migrado para o estável, o histórico do
     legado se funde no item atual em vez de nascer um item novo vencendo hoje. */
  function replayGradeAgenda(item, log) {
    const result = registroResultado(log.result);
    if (!result) return;
    const proximo = scheduleCore.stateAfter(wholeNat(log.day), paraCoreState(item), result);
    item.interval = Number(proximo.interval);
    item.reps = Number(proximo.reps);
    item.lapses = Number(proximo.lapses);
    item.due = Number(proximo.due);
    item.lastResult = String(scheduleCore.resultTag(result));
  }

  function mesclarHistoricoAgenda(current, legacy) {
    const cap = Number(scheduleCore.historyCap());
    const latestAt = current.history[0]?.at ?? 0;
    const logs = [...current.history, ...legacy.history];
    const history = [...new Map(logs.map((log) => [JSON.stringify(log), log])).values()];
    history.sort((a, b) => b.at - a.at);
    for (const log of history.filter((entry) => entry.at > latestAt).reverse()) replayGradeAgenda(current, log);
    if (legacy.history.length === cap && legacy.history.at(-1).at > latestAt) {
      current.interval = Math.max(current.interval, legacy.interval);
      current.due = Math.max(current.due, legacy.due);
      current.reps = Math.max(current.reps, legacy.reps);
    }
    current.lapses = Math.max(current.lapses, legacy.lapses);
    current.history = history.slice(0, cap);
  }

  function migrarItensAgenda(items) {
    const porId = new Map(items.map((item) => [item.id, item]));
    const vistos = new Set();
    const out = [];
    for (const item of items) {
      if (!item) continue;
      const campos = [item.question, item.ref.name, item.ref.path, item.ref.exercise || ''];
      if (campos.some((v) => typeof v === 'string' && v.includes('|'))
        && typeof scheduleCore.legacyKeySource === 'function') {
        const estavel = estavelId(item);
        const legado = sha1Hex(String(scheduleCore.legacyKeySource(
          item.question, item.ref.name, Number(item.ref.page) || 0,
          item.ref.path, item.ref.exercise || '',
        ))).slice(0, 16);
        if (estavel !== item.id && item.id === legado) {
          const current = porId.get(estavel);
          if (current && current !== item) {
            mesclarHistoricoAgenda(current, item);
            continue;
          }
          item.id = estavel;
        }
      }
      if (vistos.has(item.id)) continue;
      vistos.add(item.id);
      out.push(item);
    }
    return out;
  }

  async function lerAgendaStore() {
    const bruto = await lerStore('review-schedule.json', {});
    const store = {version: 1, courses: {}, meta: {createdAt: 0, lastSync: 0}};
    if (ehObjetoB7(bruto?.courses)) {
      for (const [curso, balde] of Object.entries(bruto.courses)) {
        if (!ehObjetoB7(balde)) continue;
        const itens = Array.isArray(balde.items) ? balde.items : [];
        store.courses[chaveCurso(curso)] = {
          items: migrarItensAgenda(itens.map((one) => normalizarItemAgenda(one)).filter(Boolean)),
        };
      }
    }
    if (ehObjetoB7(bruto?.meta)) {
      store.meta.createdAt = inteiroAgenda(bruto.meta.createdAt);
      store.meta.lastSync = inteiroAgenda(bruto.meta.lastSync);
    }
    return store;
  }

  async function gravarAgendaStore(store) {
    await gravarStore('review-schedule.json', store);
  }

  function existeArquivo(p) {
    if (!p) return true;
    if (typeof deps.existeArquivo === 'function') return deps.existeArquivo(p);
    return (deps.caminhosAutorizados?.() || []).includes(p);
  }

  function estadoRef(item, autorizados) {
    const ref = item.ref;
    if (!ref.path) return 'ok';
    /* Livro e nota não são PDF da biblioteca: quem abre a nota diz se ela sumiu. */
    if (ehLivroKey(ref.path) || ref.path.startsWith('note:')) return 'ok';
    if (!existeArquivo(ref.path)) return 'missing';
    if (autorizados && !autorizados.has(ref.path)) return 'outside';
    return 'ok';
  }

  function visaoItem(item, at, autorizados) {
    const hoje = diaLocalDe(at);
    const refState = estadoRef(item, autorizados);
    return {
      ...item,
      ref: {...item.ref, refState},
      dueNow: Boolean(scheduleCore.isDue(wholeNat(item.due), wholeNat(hoje))),
      refState,
      refNote: textoBend(refState === 'missing' ? reviewCore.refMissingWarn() : refState === 'outside' ? reviewCore.refOutsideWarn() : ''),
      nextLabel: textoBend(scheduleCore.nextLabel(wholeNat(item.due), wholeNat(hoje))),
    };
  }

  /* Porta de `schedule.sync` (`review-schedule.cjs:275-323`): a leitura
     normaliza em memória, mas a loja só é regravada quando algum campo do
     checklist mudou, entrou item novo ou um ativo saiu — o boot com a
     agenda já sincronizada não toca no arquivo. */
  function sincronizarAgenda(courseId) { return naVezDaLoja('review-schedule.json', () => sincronizarAgendaNaVez(courseId)); }
  async function sincronizarAgendaNaVez(courseId) {
    const store = await lerAgendaStore();
    const key = chaveCurso(courseId);
    const at = agora();
    const hoje = diaLocalDe(at);
    const balde = store.courses[key] || {items: []};
    const porId = new Map(balde.items.map((one) => [one.id, one]));
    const guardados = await lerItensReview(courseId);
    const daLista = [];
    let mudou = false;
    for (const guardado of guardados) {
      const item = itemDaListaAgenda(guardado, at, hoje);
      if (!item) continue;
      daLista.push(item);
      if (!porId.has(item.id)) {
        porId.set(item.id, item);
        mudou = true;
        continue;
      }
      const atual = porId.get(item.id);
      const {question, attempt, solution, difficulty, ref, errorKind, active} = item;
      const checklist = {question, attempt, solution, difficulty, ref, errorKind, active};
      if (Object.entries(checklist).some(([campo, valor]) => JSON.stringify(atual[campo]) !== JSON.stringify(valor))) {
        Object.assign(atual, checklist, {updatedAt: at});
        mudou = true;
      }
    }
    const presentes = new Set(daLista.map((one) => one.id));
    for (const item of porId.values()) {
      if (!presentes.has(item.id) && item.active) {
        item.active = false;
        mudou = true;
      }
    }
    const itens = [...porId.values()];
    if (mudou) {
      store.courses[key] = {items: itens};
      store.meta.createdAt = store.meta.createdAt || at;
      store.meta.lastSync = at;
      await gravarAgendaStore(store);
    }
    return itens;
  }

  function resumoDosItens(items, at) {
    const hoje = diaLocalDe(at);
    let due = 0; let history = 0; let active = 0; let inactive = 0;
    for (const item of items) {
      history += item.history.length;
      if (!item.active) { inactive++; continue; }
      active++;
      if (scheduleCore.isDue(wholeNat(item.due), wholeNat(hoje))) due++;
    }
    return {due, total: items.length, active, inactive, history};
  }

  /* O tipo de Errei que mais se repete nos últimos dias da matéria, contando os
     itens removidos (o `errorPattern` de `review-schedule.cjs`): o núcleo diz se
     há padrão; sem ele, `null`. */
  function padraoDeErro(items, hoje, nome) {
    const contagem = new Map();
    let total = 0;
    for (const linha of items.flatMap((item) => item.history)) {
      if (linha.result !== 'errei') continue;
      const tipo = String(kindCore.kindTag(kindCore.patternKindAt(registroKind(linha.kind), wholeNat(hoje), wholeNat(linha.day))));
      if (tipo === 'none') continue;
      contagem.set(tipo, (contagem.get(tipo) || 0) + 1);
      total++;
    }
    const caixas = [...contagem].map(([tipo, count]) => ({$: 'KindCount', kind: registroKind(tipo), count: wholeNat(count)}));
    const padrao = kindCore.patternOf(coreList(caixas), wholeNat(total));
    if (padrao.$ !== 'Some') return null;
    return {kind: String(kindCore.kindTag(padrao.value.kind)), count: Number(padrao.value.count), total: Number(padrao.value.total),
      text: String(kindCore.patternText(padrao.value, nome))};
  }

  const studyReviewToday = () => cadernoDaMateria(deps.cursoAtual?.() || {});

  /** O Caderno de uma matéria e dos livros (`reviewToday` de `services.cjs:117-134`).
   *  @param {{id?: string, name?: string}} curso */
  async function cadernoDaMateria(curso) {
    const at = agora();
    const autorizados = new Set(deps.caminhosAutorizados?.() || []);
    const items = curso.id && !ehCursoLivreEstudo(curso.id) ? await sincronizarAgenda(curso.id) : [];
    const livroIds = deps.livrosIds ? await deps.livrosIds() : [];
    const livros = [];
    for (const livroId of livroIds) {
      const key = `livro:${livroId}`;
      const itens = await sincronizarAgenda(key);
      livros.push({key, items: itens});
    }
    const todos = [
      ...items.map((item) => ({item, key: chaveCurso(curso.id)})),
      ...livros.flatMap(({key, items: lista}) => lista.map((item) => ({item, key}))),
    ].filter(({item}) => item.active)
      .sort((a, b) => (a.item.due - b.item.due) || a.item.question.localeCompare(b.item.question));
    const resumo = {due: 0, total: 0, active: 0, inactive: 0, history: 0};
    for (const lista of [items, ...livros.map((livro) => livro.items)]) {
      const bucketResumo = resumoDosItens(lista, at);
      for (const k of Object.keys(resumo)) resumo[k] += bucketResumo[k];
    }
    return {
      items: todos.filter(({item}) => scheduleCore.isDue(wholeNat(item.due), wholeNat(diaLocalDe(at))))
        .map(({item}) => visaoItem(item, at, autorizados)),
      all: todos.map(({item}) => visaoItem(item, at, autorizados)),
      summary: {...resumo, dueLabel: textoBend(scheduleCore.dueCount(wholeNat(resumo.due)))},
      errorPattern: padraoDeErro(items, diaLocalDe(at), curso.name || curso.id || ''),
      courseName: curso.name || '',
    };
  }

  async function escopoDoId(id) {
    const curso = deps.cursoAtual?.() || {};
    const candidatos = [chaveCurso(curso.id)];
    if (deps.livrosIds) {
      for (const livroId of await deps.livrosIds()) candidatos.push(`livro:${livroId}`);
    }
    for (const key of candidatos) {
      const store = await lerAgendaStore();
      if ((store.courses[key]?.items || []).some((one) => one.id === id)) return key;
    }
    return candidatos[0] || '';
  }

  function studyReviewGrade(payload = {}) { return naVezDaLoja('review-schedule.json', () => studyReviewGradeNaVez(payload)); }
  async function studyReviewGradeNaVez(payload) {
    const id = typeof payload.id === 'string' ? payload.id : '';
    const tag = typeof payload.result === 'string' ? payload.result : '';
    const result = registroResultado(tag);
    if (!result) {
      throw new Error(`review.error.unknownResult: recebido result ${JSON.stringify(tag)}; esperado errei|dificil|bom|facil.`);
    }
    const key = await escopoDoId(id);
    const store = await lerAgendaStore();
    const balde = store.courses[key];
    const item = balde?.items.find((one) => one.id === id);
    if (!item || !balde) throw new Error(MSG.searchUnknown);
    const at = Math.max(agora(), (item.history[0]?.at || 0) + 1);
    const hoje = diaLocalDe(at);
    const anterior = paraCoreState(item);
    const historicoCore = coreList(item.history.map((h) => ({
      $: 'ReviewLog', day: wholeNat(h.day), result: registroResultado(h.result), kind: registroKind(h.kind),
    })));
    const empurrado = coreArray(scheduleCore.pushHistory(historicoCore, wholeNat(hoje), result, registroKind(item.errorKind)));
    const antigas = item.history;
    item.history = empurrado.map((linha, indice) => ({
      day: Number(linha.day),
      result: String(scheduleCore.resultTag(linha.result)),
      kind: String(kindCore.kindTag(linha.kind)),
      at: indice === 0 ? at : (antigas[indice - 1]?.at || at),
    })).slice(0, Number(scheduleCore.historyCap()));
    const proximo = scheduleCore.stateAfter(wholeNat(hoje), anterior, result);
    item.interval = Number(proximo.interval);
    item.reps = Number(proximo.reps);
    item.lapses = Number(proximo.lapses);
    item.due = Number(proximo.due);
    item.lastResult = String(scheduleCore.resultTag(result));
    await gravarAgendaStore(store);
    const autorizados = new Set(deps.caminhosAutorizados?.() || []);
    return {
      item: visaoItem(item, at, autorizados),
      explain: textoBend(scheduleCore.explain(wholeNat(anterior.interval), result)),
      nextDue: item.due,
      nextLabel: textoBend(scheduleCore.nextLabel(wholeNat(item.due), wholeNat(hoje))),
    };
  }

  function studyReviewKind(payload = {}) { return naVezDaLoja('review-schedule.json', () => studyReviewKindNaVez(payload)); }
  async function studyReviewKindNaVez(payload) {
    const id = typeof payload.id === 'string' ? payload.id : '';
    const tag = typeof payload.kind === 'string' ? payload.kind : '';
    if (!TAGS_KIND.includes(tag)) {
      throw new Error(`studyReviewKind: recebido kind ${JSON.stringify(tag)}; esperado conceito|método|execução|leitura|memória|nenhum (tags do errorkind).`);
    }
    const key = await escopoDoId(id);
    const store = await lerAgendaStore();
    const balde = store.courses[key];
    const item = balde?.items.find((one) => one.id === id);
    if (!item || !balde) throw new Error(MSG.searchUnknown);
    /* O `amendKind` fiel (`review-schedule.cjs:470-483`): só o último registro,
       e só se ele ainda é o que a pessoa está classificando. O renderer marca o
       botão pelo `kind` da resposta. */
    const ultimo = item.history[0];
    if (!item.active || !ultimo || ultimo.at !== payload.at) return null;
    if (ultimo.kind !== tag) {
      item.history = [{...ultimo, kind: tag}, ...item.history.slice(1)];
      await gravarAgendaStore(store);
    }
    return {kind: tag};
  }

  /** "Rever amanhã" no fim do treino: a única gravação do treino, e só a data
   *  deste item (`provas-bend/treino.bend`). As notas do treino não chegam aqui.
   *  @param {{id?: string}} payload */
  function studyReviewTomorrow(payload = {}) { return naVezDaLoja('review-schedule.json', () => studyReviewTomorrowNaVez(payload)); }
  async function studyReviewTomorrowNaVez(payload) {
    const id = typeof payload.id === 'string' ? payload.id : '';
    const key = await escopoDoId(id);
    const store = await lerAgendaStore();
    const item = store.courses[key]?.items.find((one) => one.id === id);
    if (!item) throw new Error(MSG.searchUnknown);
    const at = agora();
    const registro = {$: 'Registro', agenda: paraCoreState(item), historico: coreList([])};
    item.due = Number(treinoCore.depois(wholeNat(diaLocalDe(at)), registro, {$: 'Gesto.ReverAmanha'}).agenda.due);
    await gravarAgendaStore(store);
    return visaoItem(item, at, new Set(deps.caminhosAutorizados?.() || []));
  }

  /* ---- rascunho e proposta (review-draft.cjs, sobre o fake) ---- */

  /** @type {{id: string, controle: AbortController}|null} */
  let rascunhoAtivo = null;

  async function reviewDraft(payload = {}) {
    const take = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const context = {
      question: take(payload.question, 240),
      attempt: take(payload.attempt, 8000),
      answer: take(payload.answer, 16000),
      selection: take(payload.selection, 2000),
    };
    if (!context.answer.trim()) throw new Error(MSG.pickAnswer);
    rascunhoAtivo?.controle.abort();
    const tarefa = {id: String(payload.id || ''), controle: new AbortController()};
    rascunhoAtivo = tarefa;
    try {
      const bruto = String(await deps.coletarTutor(context, {
        instrucoes: instrucoesRascunho(idiomaTutor()), sinal: tarefa.controle.signal,
      }) || '');
      return lerRascunho(bruto, payload.ref);
    } finally {
      if (rascunhoAtivo === tarefa) rascunhoAtivo = null;
    }
  }

  async function reviewDraftCancel(id) {
    if (rascunhoAtivo && rascunhoAtivo.id === id) rascunhoAtivo.controle.abort();
    return null;
  }

  function lerRascunho(bruto, ref) {
    const textos = TEXTOS_PEDIDO[idiomaUi() === 'en' ? 'en' : 'pt-BR'];
    const body = bruto.trim().replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```$/, '');
    if (body.length > 12000) throw new Error(textos.tooBig);
    let value;
    try { value = JSON.parse(body); } catch { throw new Error(textos.invalid); }
    if (!ehObjetoB7(value) || !['question', 'attempt', 'difficulty'].every((k) => typeof value[k] === 'string')) {
      throw new Error(textos.fields);
    }
    const item = normalizarItemReview({...value, ref});
    if (!item) throw new Error(textos.noQuestion);
    return item;
  }

  async function reviewProposalRespond(payload = {}) {
    const id = typeof payload.id === 'string' ? payload.id : '';
    const status = payload.status;
    if (status !== 'accepted' && status !== 'rejected') return {ok: false};
    void id;
    if (status === 'accepted' && payload.item) {
      const curso = deps.cursoAtual?.() || {};
      const items = await reviewSaveOp({courseId: curso.id, mode: 'add', item: payload.item});
      await sincronizarAgenda(curso.id);
      return {ok: true, items};
    }
    return {ok: true, items: await lerItensReview((deps.cursoAtual?.() || {}).id)};
  }

  /* ---- busca: fonte fiel 1.5.3 sobre o I/O do porte (busca-fontes-shim.mjs) ---- */

  const buscaFontes = criarBuscaFontes({
    invoke, nucleos, agora, sha1Hex, deps, erros: MSG,
    cursoAtual: () => deps.cursoAtual?.() || {},
    normalizarNotas: normalizarListaNotas,
    cursos: deps.cursosBusca,
    estadoDesk: typeof deps.estadoDesk === 'function'
      ? deps.estadoDesk
      : (typeof deps.lerEstado === 'function' ? deps.lerEstado : null),
  });
  const studySearch = (payload = {}) => buscaFontes.search(payload);
  const studySearchCatalog = () => buscaFontes.catalog();
  const studySearchResolve = (payload = {}) => buscaFontes.resolve(typeof payload?.id === 'string' ? payload.id : '');

  async function studySearchOpen(id) {
    /* Fiel `study-search-open` (`study-host.cjs:30-88`): `withHostNav` envolve
       o handler inteiro; resolve, confere o repouso do tutor e valida o
       destino inteiro antes de trocar matéria/sessão. O preload aceita
       `{id, destino?}` (o `destino` é o formato antigo do renderer). */
    return comNavegacao(async () => {
      const destino = id?.destino || id;
      const resolvido = await studySearchResolve({id: destino?.id || String(id?.id || '')});
      if (resolvido.ok === false) throw new Error(resolvido.error);
      if (abrirResultadoBusca) {
        if (typeof deps.afirmarRepouso === 'function') await deps.afirmarRepouso(textoAberturaEstudo(idiomaUi(), 'err.idle.openStudy'));
        return await abrirResultadoBusca(resolvido);
      }
      /* Harness de unidade sem a fiação do host: devolve os dados da matéria
         corrente, como o porte fazia. */
      const dados = await deps.dadosIniciais?.(resolvido);
      return {destination: resolvido, data: dados};
    });
  }

  /* ---- estatísticas: porta de statistics.cjs (núcleo studystats) ---- */

  const BOOT_ESTUDO = {id: uuid(), at: agora()};
  const textoStats = (v, cap = 200) => (typeof v === 'string' ? v.trim().slice(0, cap) : '');
  const inteiroStats = (v) => {
    const n = Number(v);
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  };
  const chaveStats = (v) => textoStats(v, 200);
  /* Teto de prompts da fiel (`statistics.cjs:51`): a leitura guarda os
     primeiros 20000 do array e a gravação mantém os últimos 20000. */
  const MAX_PROMPTS_STATS = 20000;
  /* Tetos de dedupe da fiel (`statistics.cjs:49-50,55`): `seen` 4000,
     `seenStable` 8000 e rótulos de uso `engines`/`models` 8 por balde. */
  const MAX_SEEN_STATS = 4000;
  const MAX_SEEN_STABLE_STATS = 8000;
  const MAX_LABELS_STATS = 8;
  let filaStats = Promise.resolve();

  /** @template T @param {() => Promise<T>} operacao @returns {Promise<T>} */
  function enfileirarStats(operacao) {
    const resultado = filaStats.then(operacao);
    filaStats = resultado.then(() => {}, () => {});
    return resultado;
  }

  function bucketVazio() { return {seconds: 0, sessions: 0}; }
  function bucketUsoVazio() {
    return {input: contagemUso(0), output: contagemUso(0), cache: contagemUso(0), engine: '', model: '', engines: [], models: []};
  }
  function normalizarBucket(raw) {
    if (!ehObjetoB7(raw)) return bucketVazio();
    return {seconds: inteiroStats(raw.seconds), sessions: inteiroStats(raw.sessions)};
  }
  /* Contagem de uso: número puro (forma do porte) ou o objeto
     `{available, count}` da fiel (`normalizeCount`/`tokenInput` em
     `statistics.cjs`) — arquivo migrado da 1.5.3 não pode zerar. */
  function contagemUso(valor) {
    if (ehObjetoB7(valor)) return {available: valor.available === true, count: inteiroStats(valor.count)};
    const count = Array.isArray(valor) ? 0 : inteiroStats(valor);
    return {available: count > 0, count};
  }
  function normalizarBucketUso(raw) {
    if (!ehObjetoB7(raw)) return bucketUsoVazio();
    return {
      input: contagemUso(raw.input), output: contagemUso(raw.output), cache: contagemUso(raw.cache),
      engine: textoStats(raw.engine), model: textoStats(raw.model),
      engines: Array.isArray(raw.engines) ? raw.engines.map((v) => textoStats(v)).filter(Boolean).slice(0, MAX_LABELS_STATS) : [],
      models: Array.isArray(raw.models) ? raw.models.map((v) => textoStats(v)).filter(Boolean).slice(0, MAX_LABELS_STATS) : [],
    };
  }
  /* Tentativa do Conferir (`stats-attempts.cjs` fiel, `cleanAttempt`): só
     `attempt: 1` (ou `true`) com o exercício aparado até 120; nada de
     campos padrão de revisão (`question`/`correct`/`errorKind`). */
  function tentativaLimpa(raw) {
    if (!raw || (raw.attempt !== 1 && raw.attempt !== true)) return {};
    const exercise = typeof raw.exercise === 'string' ? raw.exercise.trim().slice(0, 120) : '';
    return exercise ? {attempt: 1, exercise} : {attempt: 1};
  }

  /* Mesma forma e ordem de `freshStore()` fiel (`statistics.cjs:97-115`):
     `version: 1` e `meta.timer` antes de `meta.boot`. */
  function storeStatsVazio() {
    return {
      version: 1,
      activity: {}, prompts: [], usage: {},
      meta: {
        createdAt: 0, activeAt: 0, resetAt: 0, frozen: false, beats: {},
        timer: {running: false, idle: false, held: false, courseId: '', startedAt: 0, seconds: 0, lastSession: null},
        boot: {id: '', at: 0},
        seen: [], seenStable: [],
      },
    };
  }

  function normalizarStoreStats(bruto) {
    const store = storeStatsVazio();
    if (!ehObjetoB7(bruto)) return store;
    if (ehObjetoB7(bruto.activity)) {
      for (const [dia, cursos] of Object.entries(bruto.activity)) {
        if (!/^\d+$/.test(dia) || !ehObjetoB7(cursos)) continue;
        const balde = {};
        for (const [curso, valor] of Object.entries(cursos)) balde[chaveStats(curso)] = normalizarBucket(valor);
        store.activity[dia] = balde;
      }
    }
    if (ehObjetoB7(bruto.usage)) {
      for (const [dia, cursos] of Object.entries(bruto.usage)) {
        if (!/^\d+$/.test(dia) || !ehObjetoB7(cursos)) continue;
        const balde = {};
        for (const [curso, valor] of Object.entries(cursos)) balde[chaveStats(curso)] = normalizarBucketUso(valor);
        store.usage[dia] = balde;
      }
    }
    if (Array.isArray(bruto.prompts)) {
      for (const raw of bruto.prompts) {
        if (!ehObjetoB7(raw)) continue;
        store.prompts.push({
          id: textoStats(raw.id, 200), day: inteiroStats(raw.day),
          courseId: chaveStats(raw.courseId), engine: textoStats(raw.engine), model: textoStats(raw.model),
          ...tentativaLimpa(raw),
        });
        if (store.prompts.length >= MAX_PROMPTS_STATS) break;
      }
    }
    if (ehObjetoB7(bruto.meta)) {
      store.meta.createdAt = inteiroStats(bruto.meta.createdAt);
      store.meta.activeAt = inteiroStats(bruto.meta.activeAt);
      store.meta.resetAt = inteiroStats(bruto.meta.resetAt);
      store.meta.frozen = bruto.meta.frozen === true;
      if (ehObjetoB7(bruto.meta.beats)) {
        for (const [curso, valor] of Object.entries(bruto.meta.beats)) {
          store.meta.beats[chaveStats(curso)] = inteiroStats(valor);
        }
      }
      if (ehObjetoB7(bruto.meta.boot)) {
        store.meta.boot = {id: textoStats(bruto.meta.boot.id, 80), at: inteiroStats(bruto.meta.boot.at)};
      }
      if (ehObjetoB7(bruto.meta.timer)) {
        const timer = bruto.meta.timer;
        store.meta.timer = {
          running: timer.running === true, idle: timer.idle === true, held: timer.held === true,
          courseId: chaveStats(timer.courseId), startedAt: inteiroStats(timer.startedAt),
          seconds: inteiroStats(timer.seconds),
          lastSession: ehObjetoB7(timer.lastSession) ? {
            seconds: inteiroStats(timer.lastSession.seconds), at: inteiroStats(timer.lastSession.at),
            courseId: chaveStats(timer.lastSession.courseId), day: inteiroStats(timer.lastSession.day),
          } : null,
        };
      }
      if (Array.isArray(bruto.meta.seen)) store.meta.seen = bruto.meta.seen.map((v) => (typeof v === 'string' ? v.slice(0, 120) : '')).filter(Boolean).slice(-MAX_SEEN_STATS);
      if (Array.isArray(bruto.meta.seenStable)) {
        store.meta.seenStable = bruto.meta.seenStable.filter((v) => typeof v === 'string' && /^[a-f0-9]{16}$/.test(v)).slice(-MAX_SEEN_STABLE_STATS);
      }
    }
    return store;
  }

  async function lerStoreStats() {
    const bruto = await lerStore('study-stats.json', null);
    return normalizarStoreStats(bruto);
  }

  async function gravarStoreStats(store) {
    /* Poda de escrita da fiel (`writeStore`, `statistics.cjs:241-255`),
       uma vez só: JSON acima de 4 MiB poda `prompts` para os últimos
       10000 (`MAX_PROMPTS/2`); se o JSON compacto ainda passar do teto,
       `seenStable`/`seen` caem para as metades (4000/2000). Agregados e
       `meta` ficam, como lá. */
    const texto = `${JSON.stringify(store, null, 1)}\n`;
    if (new TextEncoder().encode(texto).length > MAX_STORE_BYTES) {
      store.prompts = store.prompts.slice(-Math.floor(MAX_PROMPTS_STATS / 2));
      if (new TextEncoder().encode(JSON.stringify(store)).length > MAX_STORE_BYTES) {
        store.meta.seenStable = store.meta.seenStable.slice(-Math.floor(MAX_SEEN_STABLE_STATS / 2));
        store.meta.seen = store.meta.seen.slice(-Math.floor(MAX_SEEN_STATS / 2));
      }
    }
    await gravarStore('study-stats.json', store);
  }

  async function registrarPromptAceito(prompt) {
    const at = agora();
    await enfileirarStats(async () => {
      const store = await lerStoreStats();
      const id = textoStats(prompt.id);
      const marca = sha1Hex(id).slice(0, 16);
      if (store.meta.seen.includes(id) || store.meta.seenStable.includes(marca)
        || store.prompts.some((registro) => registro.id === id)) return;
      store.meta.activeAt = Math.max(store.meta.activeAt, at);
      store.prompts.push({
        id, day: diaLocalDe(at), courseId: chaveStats(prompt.courseId),
        engine: textoStats(prompt.engine), model: textoStats(prompt.model),
        ...(prompt.attempt === 1 ? {attempt: 1} : {}),
        ...(prompt.exercise ? {exercise: textoStats(prompt.exercise, 120)} : {}),
      });
      store.prompts = store.prompts.slice(-MAX_PROMPTS_STATS);
      store.meta.seenStable.push(marca);
      store.meta.seenStable = store.meta.seenStable.slice(-MAX_SEEN_STABLE_STATS);
      await gravarStoreStats(store);
    });
  }

  /** `AAAA-MM-DD` → dia desde 1970, ou `null` (`study-range.mts`). @param {unknown} valor */
  function diaDaData(valor) {
    const texto = typeof valor === 'string' ? valor.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
    const instante = Date.parse(`${texto}T00:00:00Z`);
    if (!Number.isFinite(instante) || new Date(instante).toISOString().slice(0, 10) !== texto) return null;
    return instante >= 0 ? instante / 86400000 : null;
  }

  async function studyStatsSummary(payload = {}) {
    const store = await enfileirarStats(lerStoreStats);
    const at = agora();
    const hoje = diaLocalDe(at);
    const brutoPeriodo = payload.period;
    const intervalo = brutoPeriodo === 'custom' || brutoPeriodo === 'personalizado';
    const nomePeriodo = intervalo ? 'custom' : brutoPeriodo === 'all' || brutoPeriodo === 'tudo' || brutoPeriodo === 'todo' || brutoPeriodo === 0
      ? 'all' : (brutoPeriodo === '30' || brutoPeriodo === 30 ? '30' : '7');
    const [primeiroDia, ultimoDia] = [diaDaData(payload.start), diaDaData(payload.end)];
    /* Data ilegível não vira meia janela: nada entra e a tela mostra o recado. */
    const datasBoas = primeiroDia !== null && ultimoDia !== null;
    const periodoCore = intervalo ? {$: 'PeriodCustom', start: datasBoas ? primeiroDia : 0, end: datasBoas ? ultimoDia : 0}
      : nomePeriodo === 'all' ? {$: 'PeriodAll'} : (nomePeriodo === '30' ? {$: 'PeriodMonth'} : {$: 'PeriodWeek'});
    const erroDoIntervalo = !intervalo ? '' : !datasBoas ? 'invalid' : !statsCore.customOrdered(periodoCore) ? 'order'
      : statsCore.customFuture(wholeNat(hoje), periodoCore) ? 'future' : '';
    const inicioJanela = Number(statsCore.windowStart(wholeNat(hoje), periodoCore));
    const fimJanela = Number(statsCore.windowEnd(wholeNat(hoje), periodoCore));
    /* Sem matéria no pedido, o resumo é de todas, como em `statistics.cjs`. */
    const filtro = typeof payload.courseId === 'string' ? payload.courseId : '';
    const naJanela = (dia) => Boolean(statsCore.inPeriod(wholeNat(dia), wholeNat(hoje), periodoCore));
    const baldes = new Map();
    const tocar = (dia) => { if (!baldes.has(dia)) baldes.set(dia, {seconds: 0, sessions: 0, courses: []}); };
    for (const [diaBruto, cursos] of Object.entries(store.activity)) {
      const dia = Number(diaBruto);
      if (!naJanela(dia)) continue;
      for (const [cid, balde] of Object.entries(cursos)) {
        if (filtro && filtro !== cid) continue;
        tocar(dia);
        const entrada = baldes.get(dia);
        entrada.seconds += balde.seconds;
        entrada.sessions += balde.sessions;
        if (balde.seconds > 0) entrada.courses.push({courseId: cid, seconds: balde.seconds});
      }
    }
    const promptsPorDia = new Map();
    const promptsPorCurso = new Map();
    let promptsTotal = 0;
    const tentativas = [];
    const porCursoTent = new Map();
    const porExercicioTent = new Map();
    for (const prompt of store.prompts) {
      if (!naJanela(prompt.day)) continue;
      if (filtro && prompt.courseId !== filtro) continue;
      promptsTotal++;
      tocar(prompt.day);
      promptsPorDia.set(prompt.day, (promptsPorDia.get(prompt.day) || 0) + 1);
      promptsPorCurso.set(prompt.courseId, (promptsPorCurso.get(prompt.courseId) || 0) + 1);
      /* Tentativas (`summarizeAttempts` fiel): só `attempt === 1`;
         exercício só quando a captura o nomeou. */
      if (prompt.attempt === 1) {
        tentativas.push(prompt);
        porCursoTent.set(prompt.courseId, (porCursoTent.get(prompt.courseId) || 0) + 1);
        const exercise = typeof prompt.exercise === 'string' ? prompt.exercise.trim() : '';
        if (exercise) {
          const chave = `${prompt.courseId}\u0000${exercise}`;
          const entrada = porExercicioTent.get(chave) || {courseId: prompt.courseId, exercise, attempts: 0};
          entrada.attempts += 1;
          porExercicioTent.set(chave, entrada);
        }
      }
    }
    let usoCore = statsCore.usageEmpty();
    const tokenDe = (uso) => ({$: 'TokenCount', available: uso.available, count: wholeNat(uso.count)});
    const leituraDeUso = (token) => ({available: token?.available === true, count: token?.available ? Number(token.count) : 0});
    const motores = new Set();
    const modelos = new Set();
    for (const [diaBruto, cursos] of Object.entries(store.usage)) {
      const dia = Number(diaBruto);
      if (!naJanela(dia)) continue;
      tocar(dia);
      for (const [cid, balde] of Object.entries(cursos)) {
        if (filtro && filtro !== cid) continue;
        for (const rotulo of balde.engines.length ? balde.engines : (balde.engine ? [balde.engine] : [])) motores.add(rotulo);
        for (const rotulo of balde.models.length ? balde.models : (balde.model ? [balde.model] : [])) modelos.add(rotulo);
        usoCore = statsCore.usageAdd(usoCore, {
          $: 'StatsUsage', input: tokenDe(balde.input), output: tokenDe(balde.output), cache: tokenDe(balde.cache),
        });
      }
    }
    const rotuloDiaSemana = (dia) => textoBend(statsCore.weekdayLabel(new Date(dia * 86400000).getUTCDay()));
    const series = [];
    if (nomePeriodo === 'all') {
      const dias = [...baldes.keys()].sort((a, b) => a - b).slice(-Number(statsCore.maxHistoryDays()));
      for (const dia of dias) {
        const entrada = baldes.get(dia);
        series.push({day: dia, weekday: rotuloDiaSemana(dia), seconds: entrada.seconds, sessions: entrada.sessions, prompts: promptsPorDia.get(dia) || 0, courses: entrada.courses});
      }
    } else {
      for (let dia = inicioJanela; dia <= fimJanela; dia++) {
        const entrada = baldes.get(dia);
        series.push({
          day: dia, weekday: rotuloDiaSemana(dia),
          seconds: entrada ? entrada.seconds : 0, sessions: entrada ? entrada.sessions : 0,
          prompts: promptsPorDia.get(dia) || 0, courses: entrada ? entrada.courses : [],
        });
      }
    }
    for (const dia of series) {
      dia.secondsLabel = textoBend(statsCore.durationLabel(wholeNat(dia.seconds)));
      dia.minutes = Math.round(dia.seconds / 60);
    }
    const totais = series.reduce((acc, dia) => ({
      seconds: acc.seconds + dia.seconds, sessions: acc.sessions + dia.sessions, prompts: acc.prompts + dia.prompts,
    }), {seconds: 0, sessions: 0, prompts: 0});
    totais.prompts = promptsTotal;
    /* O gráfico corta em `maxHistoryDays`; o total soma tudo, como a tabela de matérias. */
    if (nomePeriodo === 'all') {
      totais.seconds = 0; totais.sessions = 0;
      for (const balde of baldes.values()) { totais.seconds += balde.seconds; totais.sessions += balde.sessions; }
    }
    totais.attempts = tentativas.length;
    /* Exercícios com 2+ tentativas, do mais tentado ao menos (topo 3),
       como `summarizeAttempts` da fiel. */
    const exercicios = [...porExercicioTent.values()]
      .filter((entrada) => entrada.attempts >= 2)
      .sort((a, b) => (b.attempts - a.attempts) || a.exercise.localeCompare(b.exercise))
      .slice(0, 3);
    const segundosPorCurso = new Map();
    for (const [diaBruto, cursos] of Object.entries(store.activity)) {
      if (!naJanela(Number(diaBruto))) continue;
      for (const [cid, balde] of Object.entries(cursos)) {
        if (filtro && filtro !== cid) continue;
        const entrada = segundosPorCurso.get(cid) || {seconds: 0, sessions: 0};
        entrada.seconds += balde.seconds;
        entrada.sessions += balde.sessions;
        segundosPorCurso.set(cid, entrada);
      }
    }
    /* As respostas dadas no período (`review-grades.cjs`): cada revisão do
       histórico conta, mesmo a de um item que já saiu do Caderno. */
    const revisaoResumo = {errei: 0, dificil: 0, bom: 0, facil: 0, total: 0};
    const revisoesPorCurso = new Map();
    try {
      const agenda = await lerAgendaStore();
      for (const chave of filtro ? [filtro] : Object.keys(agenda.courses)) {
        for (const item of agenda.courses[chave]?.items || []) {
          for (const log of item.history || []) {
            if (nomePeriodo !== 'all' && !naJanela(log.day)) continue;
            if (!['errei', 'dificil', 'bom', 'facil'].includes(log.result)) continue;
            revisaoResumo[/** @type {'errei'} */ (log.result)] += 1;
            revisaoResumo.total += 1;
            /* Livro não é matéria: entra no total, sem linha na tabela. */
            if (!ehLivroKey(chave)) revisoesPorCurso.set(chave, (revisoesPorCurso.get(chave) || 0) + 1);
          }
        }
      }
    } catch { /* agenda ausente: bloco zerado, como no host sem Caderno */ }
    const cursos = [];
    for (const [cid, entrada] of segundosPorCurso) {
      cursos.push({
        courseId: cid, seconds: entrada.seconds,
        secondsLabel: textoBend(statsCore.durationLabel(wholeNat(entrada.seconds))),
        sessions: entrada.sessions, prompts: promptsPorCurso.get(cid) || 0,
        attempts: porCursoTent.get(cid) || 0, reviews: revisoesPorCurso.get(cid) || 0,
      });
    }
    for (const cid of new Set([...promptsPorCurso.keys(), ...revisoesPorCurso.keys()])) {
      if (segundosPorCurso.has(cid)) continue;
      cursos.push({
        courseId: cid, seconds: 0, secondsLabel: textoBend(statsCore.durationLabel(0)), sessions: 0,
        prompts: promptsPorCurso.get(cid) || 0, attempts: porCursoTent.get(cid) || 0, reviews: revisoesPorCurso.get(cid) || 0,
      });
    }
    cursos.sort((a, b) => (b.seconds - a.seconds) || a.courseId.localeCompare(b.courseId));
    /* `timerOf` fiel: o rótulo é a duração dos segundos já contados. */
    const timerBruto = store.meta.timer;
    const timerSegundos = inteiroStats(timerBruto.seconds);
    const timer = {
      running: timerBruto.running === true,
      idle: timerBruto.idle === true,
      held: timerBruto.held === true,
      courseId: timerBruto.courseId || '',
      startedAt: inteiroStats(timerBruto.startedAt),
      seconds: timerSegundos,
      label: textoBend(statsCore.durationLabel(wholeNat(timerSegundos))),
      lastSession: timerBruto.lastSession ? {...timerBruto.lastSession} : null,
    };
    return {
      period: nomePeriodo,
      periodLabel: textoBend(statsCore.periodTitle(periodoCore)),
      today: hoje,
      windowStart: inicioJanela,
      windowEnd: fimJanela,
      range: intervalo ? {
        startDate: textoStats(payload.start, 40), endDate: textoStats(payload.end, 40),
        firstDay: inicioJanela, lastDay: fimJanela, error: erroDoIntervalo,
      } : null,
      series,
      totals: totais,
      labels: {
        active: textoBend(statsCore.durationLabel(wholeNat(totais.seconds))),
        sessions: textoBend(statsCore.countLabel(wholeNat(totais.sessions))),
        prompts: textoBend(statsCore.countLabel(wholeNat(totais.prompts))),
        input: textoBend(statsCore.tokenLabel(usoCore.input)),
        output: textoBend(statsCore.tokenLabel(usoCore.output)),
        cache: textoBend(statsCore.tokenLabel(usoCore.cache)),
      },
      courses: cursos,
      attempts: exercicios,
      review: revisaoResumo,
      usage: {
        input: leituraDeUso(usoCore.input), output: leituraDeUso(usoCore.output), cache: leituraDeUso(usoCore.cache),
      },
      engines: [...motores].sort(),
      models: [...modelos].sort(),
      timer,
      recordedSince: store.meta.createdAt || 0,
      resetAt: store.meta.resetAt || 0,
      generatedAt: at,
    };
  }

  /* `control` fiel (`statistics.cjs`): começar/continuar zeram o
     `held`; pausar/parar pelo usuário (`by: 'user'`) o ligam. O tempo
     da sessão é o dos batimentos contados, nunca o relógio de parede. */
  function aplicarControlTimer(store, acao, courseIdBruto, porUsuario) {
    const at = agora();
    const timer = store.meta.timer;
    const courseId = chaveStats(courseIdBruto) || timer.courseId || '';
    if (acao === 'start' || acao === 'resume') timer.held = false;
    if ((acao === 'pause' || acao === 'stop') && porUsuario) timer.held = true;
    const bater = (cid) => { if (cid) store.meta.beats[cid] = at; };
    switch (acao) {
      case 'start':
        timer.running = true; timer.idle = false; timer.courseId = courseId;
        timer.startedAt = at; timer.seconds = 0; bater(courseId);
        break;
      case 'resume':
        timer.running = true; timer.idle = false;
        if (!timer.startedAt) timer.startedAt = at;
        bater(timer.courseId || courseId);
        break;
      case 'pause':
        timer.running = false; timer.idle = false; bater(timer.courseId || courseId);
        break;
      case 'idle':
        timer.running = false; timer.idle = true; bater(timer.courseId || courseId);
        break;
      case 'stop': {
        timer.running = false; timer.idle = false;
        const segundos = inteiroStats(timer.seconds);
        if (timer.courseId && statsCore.qualifiesSession(wholeNat(segundos))) {
          const dia = diaLocalDe(at);
          const chaveDia = String(dia);
          if (!ehObjetoB7(store.activity[chaveDia])) store.activity[chaveDia] = {};
          const balde = store.activity[chaveDia][timer.courseId] || bucketVazio();
          store.activity[chaveDia][timer.courseId] = {seconds: balde.seconds, sessions: balde.sessions + 1};
          timer.lastSession = {seconds: segundos, at, courseId: timer.courseId, day: dia};
        }
        timer.seconds = 0; timer.startedAt = 0; bater(timer.courseId);
        break;
      }
      default:
        break;
    }
    store.meta.activeAt = Math.max(inteiroStats(store.meta.activeAt), at);
    return timer;
  }

  /* `followCourse` fiel (`services.cjs`): com a janela à vista numa
     matéria, a sessão dela liga ou continua; trocar de matéria fecha
     a sessão da anterior. A pausa do aluno (`held`) segura tudo. */
  function seguirCurso(store, cid, visivel) {
    const timer = store.meta.timer;
    if (timer.running && timer.courseId !== cid) {
      aplicarControlTimer(store, 'stop', timer.courseId, false);
    }
    if (timer.running || timer.held || visivel === false) return;
    const curso = deps.cursoAtual?.() || {};
    if (!cid || cid !== chaveStats(curso.id)) return;
    const acao = timer.startedAt && timer.courseId === cid ? 'resume' : 'start';
    aplicarControlTimer(store, acao, cid, false);
  }

  async function studyStatsControl(payload = {}) {
    return enfileirarStats(() => controlarStats(payload));
  }

  async function controlarStats(payload) {
    const store = await lerStoreStats();
    const acao = payload.action || payload.kind;
    const curso = deps.cursoAtual?.() || {};
    const timer = aplicarControlTimer(store, acao, payload.courseId || curso.id, true);
    await gravarStoreStats(store);
    return {...timer};
  }

  async function studyStatsReset() {
    await enfileirarStats(async () => {
      /* Reset da fiel (`statistics.cjs:764-777`): apaga as estatísticas,
         mas preserva `createdAt`, `activeAt` e o dedupe cortado nos
         tetos — evento repetido da fila não ressuscita o apagado. */
      const anterior = await lerStoreStats();
      const store = storeStatsVazio();
      store.meta.createdAt = anterior.meta.createdAt || agora();
      store.meta.resetAt = agora();
      store.meta.activeAt = Math.max(anterior.meta.activeAt, store.meta.resetAt);
      store.meta.seen = anterior.meta.seen.slice(-MAX_SEEN_STATS);
      store.meta.seenStable = anterior.meta.seenStable.slice(-MAX_SEEN_STABLE_STATS);
      await gravarStoreStats(store);
    });
    return studyStatsSummary({});
  }

  async function studyStatsEvent(payload = {}) {
    const kind = payload.kind;
    if (kind === 'activity') return enfileirarStats(() => registrarAtividadeStats(payload));
    if (['freeze', 'suspend', 'resume', 'hide', 'show'].includes(kind)) {
      return enfileirarStats(() => registrarCicloVidaStats(payload));
    }
    return {ok: true};
  }

  /* Fiel `addSeen` (`statistics.cjs:265-268`) + `idOf` (`:263`, teto 120):
     o id do evento (UUID do host em `services.cjs:157-158`) entra em
     `meta.seen`, que guarda os últimos 4000 (`MAX_SEEN`, `:49`). */
  function adicionarSeenStats(store, id) {
    const valor = typeof id === 'string' ? id.slice(0, 120) : '';
    if (!valor) return;
    store.meta.seen.push(valor);
    if (store.meta.seen.length > MAX_SEEN_STATS) store.meta.seen = store.meta.seen.slice(-MAX_SEEN_STATS);
  }

  /* Porta de `recordLifecycle` (`statistics.cjs:483-499`): o boot fiel
     escuta `show`/`restore` da janela (`main.cjs:195`) e grava
     `meta.frozen: false` (ou `true` em freeze/suspend) antes do primeiro
     batimento; `hide` não mexe em `frozen`. */
  async function registrarCicloVidaStats(payload) {
    const store = await lerStoreStats();
    const at = agora();
    const kind = payload.kind;
    for (const curso of Object.keys(store.meta.beats)) store.meta.beats[curso] = at;
    if (kind === 'freeze' || kind === 'suspend') store.meta.frozen = true;
    if (kind === 'resume' || kind === 'show') store.meta.frozen = false;
    store.meta.lifecycle = {kind, at};
    if (store.meta.boot?.id !== BOOT_ESTUDO.id) store.meta.boot = {...BOOT_ESTUDO};
    adicionarSeenStats(store, uuid());
    await gravarStoreStats(store);
    return {ok: true};
  }

  async function registrarAtividadeStats(payload) {
    const store = await lerStoreStats();
    const curso = deps.cursoAtual?.() || {};
    const cid = chaveStats(payload.courseId || curso.id);
    if (!cid) return {ok: true};
    /* O batimento primeiro acompanha o curso (`followCourse` fiel);
       tempo só conta com a sessão rodando (`recordActivity` fiel). */
    const timerAntes = JSON.stringify(store.meta.timer);
    seguirCurso(store, cid, payload.visible !== false);
    const timer = store.meta.timer;
    /* `services.beat` fiel: sem sessão rodando depois do `followCourse`,
       não chama `recordActivity` e não grava a loja. */
    if (!timer.running && JSON.stringify(timer) === timerAntes) return {ok: true};
    const at = agora();
    const dia = diaLocalDe(at);
    const ultimo = store.meta.beats[cid] || 0;
    /* `recordActivity` fiel (`statistics.cjs:364-384`): quem decide os
       segundos é o núcleo (`activeSeconds`): zero com a janela fora da vista
       ou ociosa, com a loja congelada ou com mais de 90 s (`maxGap`) desde o
       último batimento. O primeiro batimento de outra abertura só firma a
       régua. */
    const visivel = typeof payload.visible === 'boolean' ? payload.visible : true;
    const bootado = !!store.meta.boot?.id && store.meta.boot.id !== BOOT_ESTUDO.id;
    const congelada = bootado ? false : store.meta.frozen === true;
    const delta = !bootado && timer.running && ultimo > 0
      ? Number(statsCore.activeSeconds(wholeNat(ultimo / 1000), wholeNat(at / 1000), true, congelada, visivel))
      : 0;
    if (timer.running) store.meta.beats[cid] = at;
    if (bootado) store.meta.frozen = false;
    if (store.meta.boot?.id !== BOOT_ESTUDO.id) store.meta.boot = {...BOOT_ESTUDO};
    if (delta > 0) {
      const chaveDia = String(dia);
      if (!ehObjetoB7(store.activity[chaveDia])) store.activity[chaveDia] = {};
      const balde = store.activity[chaveDia][cid] || bucketVazio();
      store.activity[chaveDia][cid] = {seconds: balde.seconds + delta, sessions: balde.sessions};
      store.meta.timer.seconds = inteiroStats(store.meta.timer.seconds) + delta;
    }
    /* `recordActivity` fiel (`statistics.cjs:393`) chama `addSeen` sempre
       que grava com sessão rodando (`services.cjs:157`). */
    if (timer.running) adicionarSeenStats(store, uuid());
    await gravarStoreStats(store);
    return {ok: true};
  }

  /* ---- rodada sem dicas (porta de no-hints-host.cjs) ---- */

  const QUESTOES_SINTESE = [
    'Questão 1 (simulado sintético B.7): seja f contínua em [a, b]. O que o teorema garante?',
    'Questão 2 (simulado sintético B.7): calcule a derivada de x^2.',
    'Questão 3 (simulado sintético B.7): quando uma matriz é diagonalizável?',
  ];

  /* Registro por [curso, sessão] como no host fiel (`exam-rounds.json`
     escopado); o formato B.7 (registro único) migra na leitura. */
  function chaveRodada(cursoId = deps.cursoAtual?.()?.id || '') {
    const sessao = deps.sessaoAtual?.() || {};
    return sha1Hex(JSON.stringify([cursoId, sessao.sessionId || sessao.conversationId || ''])).slice(0, 16);
  }

  async function lerMapaRodadas() {
    const bruto = await lerStore('exam-rounds.json', null);
    if (!ehObjetoB7(bruto)) return {};
    if (typeof bruto.phase === 'string') return {'': bruto};
    return bruto;
  }

  async function lerRodada() {
    /* As chaves saem antes da leitura: trocar de sessão durante ela traria a rodada da outra. */
    const chave = chaveRodada();
    const legado = deps.chaveLegadaCurso?.(deps.cursoAtual?.()?.id);
    const chaveLegada = legado ? chaveRodada(legado) : '';
    const mapa = await lerMapaRodadas();
    return mapa[chave] ?? (chaveLegada ? mapa[chaveLegada] : null) ?? mapa[''] ?? null;
  }

  /** A chave vem de quem começou a ação: a pessoa pode trocar de sessão enquanto o tutor responde. */
  function gravarRodada(registro, chave = chaveRodada()) { return naVezDaLoja('exam-rounds.json', () => gravarRodadaNaVez(registro, chave)); }
  async function gravarRodadaNaVez(registro, chave) {
    const mapa = await lerMapaRodadas();
    mapa[chave] = registro;
    /* O registro único antigo não tem dono: fica com a primeira sessão que
       gravar, em vez de travar o tutor em todas as que vierem depois. */
    delete mapa[''];
    try { await gravarStore('exam-rounds.json', mapa); }
    catch (erro) {
      deps.registrarFalhaTutor?.(`simulado (gravar): ${erro instanceof Error ? erro.message : erro}`);
      throw new Error('\u{E000}exam.round.saveFailed');
    }
  }

  /* Espelho do `locked()` fiel (`desk/no-hints-host.cjs`): a rodada da
     sessão corrente trava o tutor enquanto a fase é `Tentando` —
     `recusaMensagem` do mesmo núcleo Bend gerado (`rodadasemdicas`)
     decide. DECISÃO B.11 nº 28. */
  async function rodadaTravada() {
    const registro = await lerRodada();
    return !!registro && !!noHintsCore.recusaMensagem({$: `Rodada.${registro.phase}`});
  }

  /** O texto visível da recusa (`exam.round.noHints`), ou '' destravado. */
  async function recusaRodada() {
    if (!await rodadaTravada()) return '';
    return typeof deps.textoSemDicas === 'function' ? deps.textoSemDicas() : MSG.examNoHints;
  }

  /* Tutor isolado da rodada (porta de `no-hints-tutor.cjs`): estágios
     questions/key/grade, JSON estrito, sem ferramentas nem transcrição. */
  const RODADA_KIND_TAGS = ['concept', 'method', 'execution', 'reading', 'recall', 'none'];
  function parseRodadaResposta(/** @type {'questions'|'key'|'grade'} */ estagio, /** @type {any} */ bruto, /** @type {number} */ total) {
    const valor = JSON.parse(String(bruto || '').trim().replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```$/, ''));
    const linhas = valor?.[estagio];
    if (!Array.isArray(linhas) || Object.keys(valor).length !== 1 || linhas.length < 1 || linhas.length > 8
      || (estagio !== 'questions' && linhas.length !== total)) throw Error('Invalid exam reply');
    if (estagio === 'grade') return linhas.map((/** @type {any} */ linha) => {
      if (typeof linha?.correct !== 'boolean' || typeof linha.feedback !== 'string' || !linha.feedback.trim()
        || linha.feedback.length > 800 || !RODADA_KIND_TAGS.includes(linha.errorKind)) throw Error('Invalid exam grade');
      return {correct: linha.correct, feedback: linha.feedback.trim(), errorKind: linha.errorKind};
    });
    return linhas.map((/** @type {any} */ linha) => {
      if (typeof linha !== 'string' || !linha.trim() || linha.length > 2000
        || (estagio === 'questions' && /[\r\n]|!\[|^\s*#/.test(linha))) throw Error('Invalid exam text');
      return linha.trim();
    });
  }
  async function perguntarRodada(/** @type {'questions'|'key'|'grade'} */ estagio, /** @type {any} */ contexto, /** @type {number} */ total, /** @type {any[]} */ imagens = []) {
    if (!deps.coletarTutor) throw new Error(MSG.examUnavailable);
    try {
      const bruto = await deps.coletarTutor(contexto, {
        instrucoes: instrucoesSimulado(idiomaTutor(), estagio), limiteMs: LIMITE_SIMULADO_MS, imagens,
      });
      return parseRodadaResposta(estagio, bruto, total);
    } catch (erro) {
      /* Frase marcada do catálogo (sem conta, sem conexão) segue; o resto fala
         de "sugestão" ou é técnico, e aqui vira a de repetir. */
      if (String(erro?.message || '').startsWith('\u{E000}')) throw erro;
      deps.registrarFalhaTutor?.(`simulado (${estagio}): ${erro?.message || erro}`);
      throw new Error(idiomaUi() === 'en' ? 'The tutor couldn’t respond. Try again.' : 'O tutor não conseguiu responder. Tente de novo.');
    }
  }
  function diasAteProva(/** @type {any} */ prova) {
    const hoje = new Date(agora());
    const dia = (/** @type {Date} */ d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const fim = /^\d{4}-\d{2}-\d{2}$/.test(String(prova?.date || '')) ? Date.parse(`${prova.date}T00:00:00Z`) : NaN;
    if (!Number.isFinite(fim)) return null;
    const dias = Math.round((fim - dia(hoje)) / 86400000);
    return dias >= 0 && dias <= 14 ? dias : null;
  }

  /* O PDF do simulado (`savePdf` + `commit` do no-hints-host.cjs): só existe
     rodada pronta com arquivo no disco, e só fica arquivo com rodada gravada. */
  async function criarSimulado(/** @type {any} */ registro, /** @type {any} */ curso, /** @type {string[]} */ questions, /** @type {string} */ chave) {
    const titulo = `${idiomaUi() === 'en' ? 'Practice exam' : 'Simulado'}: ${registro.exam.name}`;
    const markdown = questions.map((questao, i) => `## Questão ${i + 1}\n\n${questao}`).join('\n\n');
    let pdf = null;
    try {
      pdf = await deps.salvarSimulado({curso, titulo, markdown});
      const pronto = {...registro, questions, startedAt: agora(), pdf: {path: pdf.path, name: pdf.name}};
      await gravarRodada(pronto, chave);
      return pronto;
    } catch (erro) {
      if (pdf) await Promise.resolve(deps.apagarSimulado?.({curso, path: pdf.path})).catch(() => null);
      deps.registrarFalhaTutor?.(`simulado (pdf): ${erro?.message || erro}`);
      throw new Error('\u{E000}exam.round.pdfFailed');
    }
  }

  /* Tempo por questão (`provas-bend/temposimulado.bend`). O registro guarda
     cada toque com a hora, `{question, at}`, e questão 0 é "nenhuma". Fechar o
     app não é um toque: a questão marcada segue contando, como o relógio do
     simulado, que também conta desde `startedAt`. Descontar só de um lado faria
     a soma desmentir o total. */
  /** @param {any} registro */
  function linhaDaRodada(registro) {
    const total = Array.isArray(registro.questions) ? registro.questions.length : 0;
    if (!total || !Number.isInteger(registro.startedAt) || registro.startedAt <= 0) return null;
    const nat = (/** @type {unknown} */ valor) => Number.isInteger(valor) && wholeNat(valor) === valor;
    const marcas = coreList((Array.isArray(registro.marks) ? registro.marks : [])
      .filter((/** @type {any} */ marca) => nat(marca?.question) && nat(marca?.at))
      .map((/** @type {any} */ marca) => ({$: 'Marca', questao: marca.question, em: marca.at})));
    return {total, marcas, fase: {$: `Rodada.${registro.phase}`}, inicio: wholeNat(registro.startedAt)};
  }

  /** O tempo de cada questão, em ms, e a que está contando (0: nenhuma). @param {any} registro */
  function temposDaRodada(registro) {
    const linha = linhaDaRodada(registro);
    if (!linha || registro.phase === 'Abandonada') return undefined;
    const at = Number(tempoCore.ate(linha.fase, wholeNat(registro.deliveredAt), wholeNat(agora())));
    const trechos = tempoCore.trechos(linha.marcas, linha.total, linha.inicio, at);
    return {
      at,
      current: registro.phase === 'Tentando' ? Number(tempoCore.atual(trechos)) : 0,
      times: Array.from({length: linha.total}, (_, i) => Number(tempoCore.tempo(i + 1, trechos))),
    };
  }

  /** @param {any} registro @param {unknown} questao de 1 ao total */
  function tocarQuestao(registro, questao) {
    const linha = linhaDaRodada(registro);
    if (!linha || !Number.isInteger(questao) || Number(questao) < 1 || Number(questao) > linha.total) return registro;
    /* Relógio do sistema atrasado para antes do começo: a marca vale do começo. */
    const at = Math.max(linha.inicio, wholeNat(agora()));
    const marcas = coreArray(tempoCore.tocar(linha.fase, linha.marcas, linha.total, linha.inicio, questao, at));
    return {...registro, marks: marcas.map(({questao: question, em}) => ({question: Number(question), at: Number(em)}))};
  }

  function visaoRodada(registro) {
    if (!registro) return null;
    if (registro.pdf?.path) deps.concederPdf?.(registro.pdf.path);
    const tentativa = {$: `Rodada.${registro.phase}`};
    return {
      phase: registro.phase, exam: registro.exam, pdf: registro.pdf,
      captures: registro.captures, questions: registro.questions,
      startedAt: registro.startedAt, deliveredAt: registro.deliveredAt,
      timing: temposDaRodada(registro),
      grade: noHintsCore.gabaritoPermitido(tentativa) ? registro.grade : undefined,
    };
  }

  /** @type {Set<string>} */
  const rodadasOcupadas = new Set();

  /** Uma ação por vez em cada rodada (`pending` do no-hints-host.cjs). `questao` é a questão em `mark` e a página em `remove`. */
  async function examRound(action, questao) {
    const chave = chaveRodada();
    if (action === 'view') return visaoRodada(await lerRodada());
    if (rodadasOcupadas.has(chave)) throw new Error('\u{E000}exam.round.busy');
    rodadasOcupadas.add(chave);
    try { return await agirNaRodada(action, chave, questao); }
    finally { rodadasOcupadas.delete(chave); }
  }

  async function agirNaRodada(/** @type {string} */ action, /** @type {string} */ chave, /** @type {unknown} */ questao) {
    const curso = deps.cursoAtual?.() || {};
    let registro = await lerRodada();
    if (!registro && action === 'generate') {
      const plano0 = deps.planoAtual?.() || {exams: []};
      const primeira = (plano0.exams || [])[0];
      if (primeira) {
        registro = {phase: 'Tentando', exam: primeira};
        await gravarRodada(registro, chave);
      }
    }
    if (!registro) return null;
    const plano = deps.planoAtual?.() || {exams: []};
    const disponivel = () => {
      const prova = (plano.exams || []).find((e) => e.id === registro?.exam?.id);
      if (!curso.id || !prova) throw new Error(MSG.examUnavailable);
      return prova;
    };
    if (action === 'generate' && registro.phase === 'Tentando' && !registro.pdf) {
      disponivel();
      const prova = registro.exam || disponivel();
      const questions = deps.coletarTutor
        ? await perguntarRodada('questions', {subject: curso.name || '', exam: prova.name}, 0)
        : [...QUESTOES_SINTESE];
      if (chave !== chaveRodada()) throw new Error(MSG.examUnavailable);
      registro = await criarSimulado(registro, curso, questions, chave);
    } else if (action === 'capture' && registro.phase === 'Tentando' && registro.pdf) {
      if (!deps.capturarTela) throw new Error(MSG.examCaptureUnavailable);
      if ((registro.captures || []).length >= 4) throw new Error(MSG.examCapturesFull);
      const shot = await deps.capturarTela();
      const dataUrl = typeof shot === 'string' ? shot : shot?.dataUrl;
      /* Sem o Xournal++ aberto a captura explica o que falta. */
      if (!dataUrl) throw new Error(shot?.message || MSG.examCaptureMissing);
      const captures = [...(registro.captures || []), dataUrl];
      registro = {...registro, captures};
      await gravarRodada(registro, chave);
    } else if (action === 'remove' && registro.phase === 'Tentando') {
      const captures = registro.captures || [];
      const pagina = Number(questao);
      if (Number.isInteger(pagina) && pagina >= 1 && pagina <= captures.length) {
        registro = {...registro, captures: captures.filter((/** @type {string} */ _, /** @type {number} */ i) => i !== pagina - 1)};
        await gravarRodada(registro, chave);
      }
    } else if (action === 'mark' && registro.phase === 'Tentando') {
      const marcada = tocarQuestao(registro, questao);
      if (marcada !== registro) { registro = marcada; await gravarRodada(registro, chave); }
    } else if (action === 'abandon' && registro.phase === 'Tentando') {
      registro = {phase: 'Abandonada', exam: registro.exam};
      await gravarRodada(registro, chave);
    } else if (action === 'submit' && registro.phase === 'Tentando') {
      const tentativa = {$: `Rodada.${registro.phase}`};
      void tentativa;
      const next = noHintsCore.entregar({$: 'Rodada.Tentando'}, !!(registro.pdf && (registro.captures || []).length));
      if (!noHintsCore.gabaritoPermitido(next)) throw new Error(MSG.examCaptureMissing);
      registro = {...registro, phase: 'Entregue', deliveredAt: agora()};
      await gravarRodada(registro, chave);
    } else if (action === 'grade' && noHintsCore.gabaritoPermitido({$: `Rodada.${registro.phase}`}) && !registro.grade) {
      const total = (registro.questions || []).length;
      const key = registro.key || await perguntarRodada('key', {questions: registro.questions}, total);
      if (!registro.key) { registro = {...registro, key}; await gravarRodada(registro, chave); }
      const grade = await perguntarRodada('grade', {
        questions: registro.questions, key,
      }, total, (registro.captures || []).map((/** @type {string} */ uri) => ({type: 'file', mime: uri.slice(5, uri.indexOf(';')), uri})));
      registro = {...registro, key, grade};
      await gravarRodada(registro, chave);
    }
    return visaoRodada(registro);
  }

  /* `eligible + start` fiel: prova na janela de oferta (até 7 dias) e
     captura de tela disponível abrem a rodada na sessão corrente. */
  async function abrirRodada(examId) {
    const plano = sanitizeStudyPlan(deps.planoAtual?.() || {exams: []});
    const prova = (plano.exams || []).find((e) => e.id === examId);
    const dias = prova ? diasAteProva(prova) : null;
    if (!prova || dias === null || dias > 7) throw new Error(MSG.examUnavailable);
    if (typeof deps.capturarTela !== 'function') throw new Error(MSG.examCaptureUnavailable);
    const registro = {phase: 'Tentando', exam: prova, captures: []};
    await gravarRodada(registro);
    return visaoRodada(registro);
  }

  /* ---- notas do curso: porta de course-notes.cjs ---- */

  const cursoNotasId = () => deps.cursoAtual?.()?.id;

  function validarCursoNotas(courseId) {
    if (typeof courseId !== 'string' || !courseId || courseId === ID_LIVRE_ESTUDO || courseId !== cursoNotasId()) {
      throw new Error('note.error.badPath');
    }
    return courseId;
  }

  /** @param {unknown} request @param {boolean} [outraMateria] aceita matéria que não é a aberta */
  function escopoDoPedido(request, outraMateria = false) {
    const {courseId, rel} = /** @type {{courseId?: unknown, rel?: unknown}|null} */ (request) || {};
    if (typeof rel !== 'string' || !rel) {
      throw new Error(`course-notes: recebido ${String(JSON.stringify(request)).slice(0, 80)}; esperado {courseId, rel: string}`);
    }
    return {courseId: outraMateria && typeof courseId === 'string' && courseId && courseId !== ID_LIVRE_ESTUDO ? courseId : validarCursoNotas(courseId), rel};
  }

  async function courseNotesList(courseId) {
    const lista = await invoke('casca_curso_notas_listar', {courseId: validarCursoNotas(courseId)});
    return (lista || []).map((n) => ({rel: n.rel, title: n.title, mtime: n.mtime}));
  }

  async function courseNotesRead(request) {
    const nota = await invoke('casca_curso_notas_ler', escopoDoPedido(request));
    return {
      title: nota.title, rel: nota.rel, path: nota.path, displayPath: nota.displayPath,
      content: nota.content, mtime: nota.mtime, revision: nota.revision,
    };
  }

  async function courseNotesWrite(request) {
    const {content, mtime, revision} = request || {};
    try {
      /* A edição em curso é gravada quando a pessoa já passou a outra matéria:
         vale a do pedido, e o Rust confere que ela existe. */
      const nota = await invoke('casca_curso_notas_gravar', {
        ...escopoDoPedido(request, true), conteudo: String(content ?? ''), mtime: mtime ?? null, revisao: revision ?? null,
      });
      return {title: nota.title, rel: nota.rel, mtime: nota.mtime, revision: nota.revision};
    } catch (e) {
      const msg = String(e?.message || e);
      if (msg.startsWith('NOTA_MUDOU')) throw new Error('note.error.changed');
      if (msg.startsWith('NOTA_CONTEUDO')) throw new Error('note.error.badContent');
      if (msg.startsWith('NOTA_CAMINHO') || msg.startsWith('NOTA_EXISTE')) throw new Error('note.error.badPath');
      throw e;
    }
  }

  /* A nota nova do Caderno: o mesmo funil da nota do cartão, que nunca sobrescreve. */
  async function courseNotesCreate(request) {
    const {courseId, title} = request || {};
    validarCursoNotas(courseId);
    const nota = await deps.gravarNotaCurso(title, `# ${String(title ?? '').trim()}\n\n`);
    return {rel: nota.rel, title: nota.title};
  }

  async function courseNotesReveal(request) {
    await invoke('casca_curso_revelar', escopoDoPedido(request));
    return undefined;
  }

  async function courseNotesObsidian() {
    return invoke('casca_curso_obsidian').catch(() => false);
  }

  async function courseNotesOpenObsidian(request) {
    await invoke('casca_curso_abrir_obsidian', escopoDoPedido(request));
    return undefined;
  }

  const metodos = {
    studyNotesRead,
    studyNotesSave,
    studyNotesUndo,
    studyReviewToday,
    studyReviewGrade,
    studyReviewKind,
    studyReviewTomorrow,
    /* R12: a remoção fiel responde {items, undoToken, undoExpiresAt} para o
       renderer mostrar o Desfazer (review.mjs/saveReview); os demais modos
       seguem devolvendo o array, como o host fiel. */
    reviewSave: async (payload) => {
      const p = payload || {};
      /* `review-save` fiel (`study-records-host.cjs:107-121`): o caderno do
         livro pula `assertNoFreeMutation`, mas passa por `assertNoNav`. */
      const bookRef = (p.key || p.item)?.ref?.path;
      const editingBook = ehLivroKey(bookRef) && (p.mode === 'remove' || (p.mode === 'edit' && p.key?.ref));
      const addingBook = ehLivroKey(bookRef) && p.mode === 'add' && p.courseId === bookRef;
      /* `review-save` fiel (`study-records-host.cjs:117`): o `add` num livro
         confere se o livro ainda está no Livros ANTES das guardas; sem ele o
         erro é o de livro sumido (não `err.busy.*`). */
      if (addingBook && typeof deps.livroReferenciaExiste === 'function'
        && !(await deps.livroReferenciaExiste(bookRef))) {
        const texto = typeof deps.textoLivroSumiu === 'function' ? deps.textoLivroSumiu() : MSG.bookMissing;
        throw new Error(texto || MSG.bookMissing);
      }
      const book = editingBook || addingBook;
      if (!book) afirmarSemMutacao();
      afirmarSemNavegacao();
      if (p.mode !== 'remove') {
        const itens = await reviewSaveOp(p);
        return book ? payloadReview() : [...itens, ...(await payloadReview()).filter((one) => ehLivroKey(one.ref.path))];
      }
      const antes = await lerItensReview(p.courseId);
      const items = await reviewSaveOp(p);
      const removida = normalizarItemReview(p.key) || normalizarItemReview(p.item);
      const alvo = removida && items.length < antes.length
        ? antes.find((one) => mesmoItemReview(one, removida))
        : null;
      /* A tela mostra matéria e livros juntos: a resposta leva os dois. */
      const lista = book ? await payloadReview() : [...items, ...(await payloadReview()).filter((one) => ehLivroKey(one.ref.path))];
      if (!alvo) return lista;
      const token = undoStore.issue(`review:${scopeOf({courseId: p.courseId})}`, {item: alvo});
      const ttl = Number(nucleos.undoview?.ttlMs?.() ?? 60000);
      return {items: lista, undoToken: token, undoExpiresAt: Date.now() + ttl};
    },
    reviewDraft,
    reviewDraftCancel,
    reviewProposalRespond,
    reviewRemove: async (payload) => reviewRemoveCourseNote((deps.cursoAtual?.() || {}).id, payload || {}),
    reviewUndoRemoved,
    reviewUndo: async (payload) => {
      /* `review-undo` fiel (`study-records-host.cjs:130-134`). */
      const courseId = typeof payload === 'string' ? undefined : payload?.courseId;
      if (!ehLivroKey(courseId)) afirmarSemMutacao();
      afirmarSemNavegacao();
      return reviewUndoRemoved(
        typeof payload === 'string' ? payload : String(payload?.token || ''),
        courseId,
      );
    },
    studySearch,
    studySearchCatalog,
    studySearchResolve,
    studySearchOpen,
    studyStatsSummary,
    studyStatsControl,
    studyStatsReset,
    studyStatsEvent,
    examRound,
    courseNotesList,
    courseNotesRead,
    courseNotesWrite,
    courseNotesCreate,
    courseNotesReveal,
    courseNotesObsidian,
    courseNotesOpenObsidian,
  };

  return {
    metodos,
    registrar(registrarReal, registrarChamada, stubNomeado) {
      void registrarChamada;
      for (const nome of [
        'studyNotesRead', 'studyNotesSave', 'studyNotesUndo',
        'studyReviewToday', 'studyReviewGrade', 'studyReviewKind', 'studyReviewTomorrow',
        'reviewSave', 'reviewDraft', 'reviewDraftCancel', 'reviewProposalRespond',
        'reviewRemove', 'reviewUndoRemoved', 'reviewUndo',
        'studySearch', 'studySearchCatalog', 'studySearchResolve', 'studySearchOpen',
        'studyStatsSummary', 'studyStatsControl', 'studyStatsReset', 'studyStatsEvent',
        'examRound',
        'courseNotesList', 'courseNotesRead', 'courseNotesWrite', 'courseNotesCreate',
        'courseNotesReveal', 'courseNotesObsidian', 'courseNotesOpenObsidian',
      ]) registrarReal(nome, 'B.7');
      void stubNomeado;
    },
    registrarPromptAceito,
    payloadReview,
    salvarReview: reviewSaveOp,
    salvarItemReview: (courseId, item) => reviewSaveOp({courseId, mode: 'add', item}),
    /* B.11 fatia 11: o host de revisão (`revisao-shim.mjs`) normaliza a
       resposta do diálogo com a mesma regra do `normalizeOne` fiel antes
       de gravar — a mesma função que `reviewSaveOp` usa por dentro. */
    normalizarItemReview,
    abrirRodada,
    rodadaTravada,
    recusaRodada,
    lerItensReview,
    cadernoDaMateria,
    sincronizarAgenda,
    studySearch,
  };
}

export {criarMetodosEstudo, sha1Hex};