// @ts-check
/* R9 (revisão geral B.11): "Abrir no quadro" a partir da peça da matéria —
   espelho de `desk/quadro-open-host.cjs` (Summa 1.5.3) com o corte do
   `preload.cjs` (validação do id e dos tetos do estado) dobrado neste
   método, porque no porte não há preload: o renderer fiel chama
   `desk.quadroOpenFromCourse(pieceId, pendingState?)` e espera o payload
   da Livre com a peça aberta. A semântica do pendente é a do host fiel:
   o estado do cartão (quando vem) vale como leitura da fonte para ESTA
   abertura, é copiado à cópia ligada só se o hash bate e ela está mais
   velha, e não fica guardado para a próxima abertura.
   Erros em texto plano pt-BR (convenção das fatias R): as chaves i18n
   fiéis são `err.quadro.openInvalid/openMissing/openNotCourse` e
   `err.preload.piece/activityState/activityStateTooBig`. */

/** Prefixo do `toolCallId` da cópia ligada (callId fiel). */
export const PREFIXO_CHAMADA_ABERTURA_QUADRO = 'quadro-open:';
/** Id seguro de peça (`PIECE_ID` fiel). */
export const RE_ID_PECA_QUADRO_ABRIR = /^act-[\w-]{1,64}$/;
/** Tetos do corte do preload fiel (`activityStateArg`/`asString`). */
const MAX_ID_PECA_QUADRO = 80;
const MAX_ESTADO_QUADRO = 21504;
const MAX_VALORES_ESTADO_QUADRO = 16384;
const MAX_TENTATIVA_ESTADO_QUADRO = 4096;
/** O curso Livre (`freeCourseId` do núcleo, espelhado em livre-shim.mjs). */
const ID_LIVRE_QUADRO_ABRIR = 'mesa-free';

export class ErroQuadroAbrir extends Error {
  /** @param {string} codigo @param {string} mensagem */
  constructor(codigo, mensagem) {
    super(mensagem);
    this.name = 'ErroQuadroAbrir';
    this.code = codigo;
  }
}

/** @param {unknown} valor @returns {boolean} */
function ehObjetoSimplesQuadro(valor) {
  return !!valor && typeof valor === 'object' && !Array.isArray(valor);
}

/** @param {unknown} bruto @returns {string} */
export function idPecaQuadroAbrir(bruto) {
  if (typeof bruto !== 'string' || bruto.length > MAX_ID_PECA_QUADRO) {
    throw new ErroQuadroAbrir('PRELOAD_PIECE', 'Peça inválida.');
  }
  if (!RE_ID_PECA_QUADRO_ABRIR.test(bruto)) {
    throw new ErroQuadroAbrir(
      'INVALID',
      `Peça inválida: recebi ${JSON.stringify(bruto) ?? 'undefined'}; esperado act-… .`,
    );
  }
  return bruto;
}

/** @param {unknown} valor @returns {number} */
function bytesUtf8Quadro(valor) {
  return new TextEncoder().encode(String(valor)).length;
}

/**
 * O `activityStateArg` do preload fiel: objeto simples, envelope de
 * 21.504 bytes e tetos por parte (values 16.384, attempt 4.096).
 * @param {unknown} bruto @returns {Record<string, unknown>}
 */
export function validarEstadoPendenteQuadro(bruto) {
  const invalido = () => new ErroQuadroAbrir('PRELOAD_STATE', 'Estado da atividade inválido.');
  const grande = () => new ErroQuadroAbrir('PRELOAD_STATE_TOO_BIG', 'Estado da atividade acima do limite.');
  if (!ehObjetoSimplesQuadro(bruto)) throw invalido();
  const envelope = JSON.stringify(bruto);
  if (!envelope || bytesUtf8Quadro(envelope) > MAX_ESTADO_QUADRO) throw grande();
  const tetos = [['values', MAX_VALORES_ESTADO_QUADRO], ['attempt', MAX_TENTATIVA_ESTADO_QUADRO]];
  for (const [campo, teto] of tetos) {
    const parte = bruto[campo];
    if (parte === undefined || parte === null) continue;
    const texto = JSON.stringify(parte);
    if (!texto || bytesUtf8Quadro(texto) > teto) throw grande();
  }
  return bruto;
}

/**
 * O `pendingStateOf` do host fiel: o `state` do payload quando é objeto
 * simples; qualquer outra forma (inclusive array) é "sem pendente".
 * @param {unknown} payload @returns {Record<string, unknown> | null}
 */
export function pendenteDePayloadQuadro(payload) {
  const estado = ehObjetoSimplesQuadro(payload) ? payload.state : undefined;
  return ehObjetoSimplesQuadro(estado) ? estado : null;
}

/** O estado que o renderer passa: `undefined` é "sem pendente" (como lá). */
export function estadoPendenteQuadro(bruto) {
  return bruto === undefined ? null : validarEstadoPendenteQuadro(bruto);
}

/** @param {string} pieceId @returns {string} */
export function idChamadaAberturaQuadro(pieceId) {
  return `${PREFIXO_CHAMADA_ABERTURA_QUADRO}${pieceId}`;
}

/**
 * A revisão mais nova que casa (`latestItem` fiel, sem mutar a lista).
 * @template T
 * @param {T[]} itens @param {(item: T) => boolean} match @returns {T | null}
 */
export function ultimoItemQuadro(itens, match) {
  const lista = Array.isArray(itens) ? itens.filter(match) : [];
  lista.sort((a, b) => Number(b.version ?? 0) - Number(a.version ?? 0));
  return lista[0] ?? null;
}

/**
 * As conversas ligadas de uma sessão livre, saneadas como no fiel:
 * strings não vazias dentro dos tetos, no máximo 20.
 * @param {unknown} valor @returns {Array<{courseId: string, session: string}>}
 */
export function sanitizarLigadasQuadro(valor) {
  if (!Array.isArray(valor)) return [];
  const valida = (/** @type {any} */ entrada) => entrada
    && typeof entrada.courseId === 'string' && entrada.courseId.length > 0 && entrada.courseId.length <= 400
    && typeof entrada.session === 'string' && entrada.session.length > 0 && entrada.session.length <= 4096;
  return valor.filter(valida).slice(0, 20)
    .map((/** @type {any} */ entrada) => ({courseId: entrada.courseId, session: entrada.session}));
}

/**
 * `linkConversation` fiel: a fonte entra uma vez, no fim da lista.
 * @param {unknown} ligadas @param {{courseId: string, session: string}} fonte
 * @returns {Array<{courseId: string, session: string}>}
 */
export function ligarConversaQuadro(ligadas, fonte) {
  const lista = sanitizarLigadasQuadro(ligadas);
  if (lista.some((entrada) => entrada.courseId === fonte.courseId && entrada.session === fonte.session)) {
    return lista;
  }
  return [...lista, {courseId: fonte.courseId, session: fonte.session}];
}

/**
 * @typedef {{
 *   listar: (conversationId: string) => Promise<any[]>,
 *   estadoDe: (item: any) => Promise<{state: any, updatedAt: number}>,
 *   ler: (conversationId: string, id: string, version: number) => Promise<{item: any, spec: any}>,
 *   publicarCopia: (entrada: {conversationId: string, courseId: string, toolCallId: string, activityId: string, spec: any, heights?: number[][]}) => Promise<any>,
 *   gravarEstado: (item: any, estado: any, updatedAt: number) => Promise<any>,
 * }} LojaQuadroAbrir
 * @typedef {{
 *   listar: () => any[],
 *   ligadasDe: (sessionId: string) => Array<{courseId: string, session: string}>,
 *   vincularSessao: (sessionId: string, fonte: {courseId: string, session: string}) => Promise<any>,
 *   criarSessao: () => Promise<any>,
 *   hidratarSessao: (registro: any) => Promise<any>,
 *   esperarMutacao: () => Promise<void>,
 *   comMutacao: <T>(rotulo: string, fn: () => Promise<T>) => Promise<T>,
 *   comNavegacao?: <T>(fn: () => Promise<T>) => Promise<T>,
 * }} SessoesQuadroAbrir
 * @typedef {{
 *   loja: LojaQuadroAbrir, livre: SessoesQuadroAbrir,
 *   cursoCorrente: () => {courseId: string, session: string},
 *   persistir: () => Promise<any>, dadosIniciais: () => Promise<any>,
 *   invalidarConnect?: (motivo?: string) => void,
 *   quadro: {ler: () => Record<string, any>, gravar: (quadro: Record<string, any>) => Promise<any>},
 *   agora: () => number,
 * }} DepsQuadroAbrir
 */

/**
 * O `createQuadroOpenHost` fiel sobre as costuras do porte: a loja de
 * atividades por conversa (`lojaAtividades` do cartao), as sessões livres
 * (`criarSessoesLivres`) e a troca para a Livre que o boot já faz
 * (`aplicarHidratacaoLivre`). Sem `stopBridge`/`assertIdle`: no porte quem
 * recusa a troca com turno aberto é o `switchCourse` byte-fiel do renderer
 * (state.mjs), antes do `load` rodar — mesma camada da guarda fiel.
 * @param {DepsQuadroAbrir} deps
 * @returns {{quadroOpenFromCourse: (id: unknown, estado?: unknown) => Promise<any>}}
 */
export function criarAbridorQuadro(deps) {
  /** A peça mais nova da matéria com `pieceCallId` (`readCoursePiece` fiel). */
  async function lerPecaDaMateria(pieceId) {
    const curso = deps.cursoCorrente();
    if (curso.courseId === ID_LIVRE_QUADRO_ABRIR || !curso.session) {
      throw new ErroQuadroAbrir('NOT_COURSE', 'Abrir no quadro só vale para uma peça de uma matéria.');
    }
    const itens = await deps.loja.listar(curso.session);
    const item = ultimoItemQuadro(itens, (entrada) => entrada.id === pieceId && !!entrada.pieceCallId);
    if (!item) {
      throw new ErroQuadroAbrir('MISSING', `A peça ${pieceId} não está nesta sessão.`);
    }
    const lido = await deps.loja.ler(curso.session, item.id, item.version);
    const {state, updatedAt} = await deps.loja.estadoDe(lido.item);
    return {courseId: curso.courseId, session: curso.session, item: lido.item, spec: lido.spec, state, updatedAt};
  }

  /** A sessão livre ligada que já sincronizou a peça (`findCopySession` fiel). */
  async function acharCopia(fonte) {
    const callId = idChamadaAberturaQuadro(fonte.item.id);
    for (const registro of deps.livre.listar()) {
      if (!deps.livre.ligadasDe(registro.id)
        .some((ligada) => ligada.courseId === fonte.courseId && ligada.session === fonte.session)) continue;
      if (!registro.nativePath || registro.promotion?.status === 'promoted') continue;
      const itens = await deps.loja.listar(registro.nativePath);
      const synced = ultimoItemQuadro(itens, (entrada) => entrada.toolCallId === callId
        || String(entrada.toolCallId ?? '').startsWith(`${callId}@`));
      if (synced) {
        return {registro, synced, copia: ultimoItemQuadro(itens, (entrada) => entrada.id === synced.id)};
      }
    }
    return null;
  }

  /** Publica (ou revisa) a cópia na conversa destino (`publishCopy` fiel). */
  async function publicarCopia(fonte, encontrada, conversationId) {
    if (encontrada && encontrada.synced.hash === fonte.item.hash) return encontrada.copia;
    const callId = idChamadaAberturaQuadro(fonte.item.id);
    return deps.loja.publicarCopia({
      conversationId, courseId: ID_LIVRE_QUADRO_ABRIR,
      toolCallId: encontrada ? `${callId}@v${encontrada.copia.version + 1}` : callId,
      activityId: encontrada ? encontrada.copia.id : '',
      spec: fonte.spec,
      heights: fonte.item.heights,
    });
  }

  /** Copia o estado da fonte à cópia, se ela está mais velha (`carryState` fiel). */
  async function carregarEstado(fonte, copia) {
    if (!fonte.state || copia.hash !== fonte.item.hash) return;
    const atual = await deps.loja.estadoDe(copia);
    if (atual.state && atual.updatedAt >= (fonte.updatedAt || 0)) return;
    await deps.loja.gravarEstado(copia, fonte.state, fonte.updatedAt || deps.agora());
  }

  /** Liga a matéria e abre a cópia na aba do quadro (`selectCopy` fiel). */
  async function selecionarCopia(fonte, copia, sessionId) {
    await deps.livre.vincularSessao(sessionId, {courseId: fonte.courseId, session: fonte.session});
    const quadro = deps.quadro.ler();
    const chave = `free:${sessionId}`;
    const tabs = [...new Set([...(quadro[chave]?.tabs ?? []), copia.id])];
    await deps.quadro.gravar({...quadro, [chave]: {tabs, open: copia.id}});
  }

  /**
   * `openPieceInQuadro` fiel: lê a fonte (com o pendente valendo sobre o
   * disco), reusa a sessão ligada ou cria uma nova, publica a cópia,
   * carrega o estado e devolve o `initialData` da Livre já nela.
   */
  async function quadroOpenFromCourse(idBruto, estadoBruto) {
    const pieceId = idPecaQuadroAbrir(idBruto);
    const pendente = estadoPendenteQuadro(estadoBruto);
    const abrir = async () => {
      const lida = await lerPecaDaMateria(pieceId);
      const fonte = pendente ? {...lida, state: pendente, updatedAt: deps.agora()} : lida;
      const encontrada = await acharCopia(fonte);
      /* Fiel `quadro-open-host.cjs:159-169`: peça e cópia válidas; `stopBridge`
         só depois, antes de trocar para a Livre/hidratar. */
      if (typeof deps.invalidarConnect === 'function') deps.invalidarConnect('abrir quadro da matéria na aba Livre');
      await deps.persistir();
      let destino = encontrada?.registro;
      if (!destino) destino = await deps.livre.criarSessao();
      else await deps.livre.hidratarSessao(destino);
      const copia = await publicarCopia(fonte, encontrada, destino.nativePath);
      await carregarEstado(fonte, copia);
      await selecionarCopia(fonte, copia, destino.id);
      await deps.persistir();
      return deps.dadosIniciais();
    };
    if (typeof deps.livre.comNavegacao === 'function') return deps.livre.comNavegacao(abrir);
    return deps.livre.comMutacao('quadro-open', abrir);
  }

  return {quadroOpenFromCourse};
}
