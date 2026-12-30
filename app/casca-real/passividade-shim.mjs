// @ts-check
/* Passividade do porte (B.11 fatia 5): os fatos e as dispensações que a
   1.5.3 resolve no host (`desk/passivity-host.cjs`, `createPassivityFacts` e
   `dismissPassivity`) e a calibração do núcleo (`core/passivity.bend` →
   `desk/src/passivity-calibration.mjs`: `passivityLimit` e
   `addPassivityDismissal`). Os espelhos em JS puro abaixo seguem o Bend
   literalmente: sem dispensa o limite é 4; dispensa com `raised` dentro de
   30 dias eleva para 6; registrar de novo dentro de 14 dias (ou com `raised`
   dentro de 30) mantém `raised`. O relógio entra por dependência (`agora`):
   em prova, o dia anda pela costura do teste, nunca por espera real. */

const JANELA_RAISED_DIAS = 30;
const JANELA_REGISTRO_DIAS = 14;

/**
 * O dia civil local de um instante, no mesmo papel do `localDay` fiel
 * (`desk/src/study-data/review-schedule.cjs`): número de dias para comparar
 * janelas de 14/30 dias. O porte só compara valores que ele mesmo gravou.
 * @param {number} atMs instante em milissegundos
 * @returns {number} o dia civil local
 */
export function diaCivilLocal(atMs) {
  const data = new Date(atMs);
  return Math.floor(Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()) / 86400000);
}

/** @param {number} hoje @param {number} dia @param {number} dias @returns {boolean} */
function dentroDaJanela(hoje, dia, dias) {
  return dia <= hoje && hoje - dia < dias;
}

/**
 * As dispensações limpas, como o `cleanDismissals` fiel: só linhas com dia
 * inteiro seguro não negativo sobrevivem; `raised` só vale `true` literal.
 * @param {unknown} value o valor gravado (ou qualquer coisa)
 * @returns {{exercise?: {day: number, raised: boolean}, reviewRedo?: {day: number, raised: boolean}}}
 */
export function limparDispensacoes(value) {
  const par = (value && typeof value === 'object' ? value : /** @type {any} */ ({}));
  /** @type {Record<string, {day: number, raised: boolean}>} */
  const saida = {};
  for (const chave of ['exercise', 'reviewRedo']) {
    const linha = par[chave] && typeof par[chave] === 'object' ? par[chave] : {};
    if (typeof linha.day === 'number' && Number.isSafeInteger(linha.day) && linha.day >= 0) {
      saida[chave] = {day: linha.day, raised: linha.raised === true};
    }
  }
  return saida;
}

/**
 * O limite de sequências sem tentativa, espelho do `threshold` do núcleo:
 * 4, ou 6 quando a dispensa daquele contexto está `raised` dentro de 30 dias.
 * @param {unknown} value dispensações gravadas
 * @param {number} hoje o dia civil local
 * @param {boolean} redo o contexto é a refação da revisão
 * @returns {number} 4 ou 6
 */
export function limitePassividade(value, hoje, redo) {
  const limpas = limparDispensacoes(value);
  const dispensa = redo ? limpas.reviewRedo : limpas.exercise;
  if (!dispensa) return 4;
  return dispensa.raised && dentroDaJanela(hoje, dispensa.day, JANELA_RAISED_DIAS) ? 6 : 4;
}

/**
 * Registra uma dispensa, espelho do `recordDismissal` do núcleo: sem linha
 * anterior nasce `{day: hoje, raised: false}`; com linha, `raised` novo é
 * (anterior dentro de 14 dias) ou (anterior `raised` dentro de 30 dias).
 * @param {unknown} value dispensações gravadas
 * @param {number} hoje o dia civil local
 * @param {boolean} redo o contexto é a refação da revisão
 * @returns {Record<string, {day: number, raised: boolean}>} as dispensações novas
 */
export function registrarDispensacao(value, hoje, redo) {
  const limpas = limparDispensacoes(value);
  const chave = redo ? 'reviewRedo' : 'exercise';
  const anterior = limpas[chave];
  const raised = anterior
    ? dentroDaJanela(hoje, anterior.day, JANELA_REGISTRO_DIAS)
      || (anterior.raised && dentroDaJanela(hoje, anterior.day, JANELA_RAISED_DIAS))
    : false;
  return {...limpas, [chave]: {day: hoje, raised}};
}

/**
 * Os fatos+dispensações da passividade sobre o estado do shim.
 * @param {{tutorLigado: () => boolean,
 *   estado: () => {avisoDesligado: boolean, contextoDesligado: boolean, titulo: string,
 *     xopp: string, cursoId: string, sessao: string, dispensacoes: unknown},
 *   mtimeXopp?: (xopp: string) => number | null | Promise<number | null>, agora?: () => number,
 *   gravarDispensacoes: (dispensacoes: Record<string, {day: number, raised: boolean}>) => Promise<void>,
 *   registrarReal?: (nome: string, detalhe?: unknown) => void,
 *   registrarChamada?: (nome: string, detalhe?: unknown) => void}} deps a fiação do shim
 * @returns {{fatosPassividade: (redo: boolean) => Promise<({mtime: number | null, limit: number} | null)>,
 *   dispensarPassividade: (payload: any) => Promise<{ok: boolean, dispensacoes?: any}>}}
 */
export function criarPassividade(deps) {
  const agora = () => (typeof deps.agora === 'function' ? deps.agora() : Date.now());
  return {
    /* Espelho do `createPassivityFacts` fiel: sem matéria, sem título do
       estudo, com o aviso desligado ou com o contexto de estudo desligado,
       não há fatos (null) — o prompt segue sem o campo. O `mtime` vem do
       stat somente leitura do comando `casca_xopp_mtime` (DECISÃO B.11
       nº 27): o porte lê o caminho do estado como o host fiel; sem a
       dependência ou com o arquivo ausente, fica null. Assíncrono porque
       o stat atravessa o invoke do Tauri (o host fiel lê com fs síncrono). */
    async fatosPassividade(redo) {
      if (!deps.tutorLigado()) return null;
      const estado = deps.estado();
      if (!estado.cursoId || estado.avisoDesligado || estado.contextoDesligado || !estado.titulo) return null;
      const mtimeBruto = typeof deps.mtimeXopp === 'function' ? await deps.mtimeXopp(estado.xopp) : null;
      return {
        mtime: typeof mtimeBruto === 'number' && Number.isFinite(mtimeBruto) ? mtimeBruto : null,
        limit: limitePassividade(estado.dispensacoes, diaCivilLocal(agora()), redo === true),
      };
    },
    /* Espelho do `dismissPassivity` fiel: só vale para a matéria e a sessão
       que exibiram o aviso; o resto é recusado sem gravar nada. */
    async dispensarPassividade(payload) {
      const estado = deps.estado();
      const recusar = (/** @type {string} */ detalhe) => {
        deps.registrarChamada?.('passivityDismiss', detalhe);
        return {ok: false};
      };
      if (!payload || typeof payload !== 'object') {
        return recusar(`payload inválido: ${JSON.stringify(payload)?.slice(0, 80)}; esperado {courseId, session, redo}`);
      }
      if (!estado.cursoId || payload.courseId !== estado.cursoId || payload.session !== estado.sessao) {
        return recusar(`escopo divergente: curso=${payload.courseId} sessão=${payload.session}; esperado curso=${estado.cursoId} sessão=${estado.sessao}`);
      }
      const dispensacoes = registrarDispensacao(estado.dispensacoes, diaCivilLocal(agora()), payload.redo === true);
      await deps.gravarDispensacoes(dispensacoes);
      deps.registrarReal?.('passivityDismiss', `dispensa registrada (redo=${payload.redo === true})`);
      return {ok: true, dispensacoes};
    },
  };
}
