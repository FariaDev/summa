// @ts-check
/* O `[Contexto da Mesa]` que acompanha a fala do aluno (`studycontext.cjs` e
   `core/studycontext.bend` da 1.5.3): matéria, exercício, caderno, referências
   abertas e a captura; e o bloco dos cadernos anexados (`notebook-note.cjs`).
   A conversa principal e o chat lateral tiram os textos daqui. Puro: sem DOM, relógio ou disco. */

const TEXTOS_CONTEXTO_ESTUDO = {
  'pt-BR': {
    header: '[Contexto da Mesa]', course: '- matéria: {valor}', exercise: '- exercício ativo: {valor}',
    draft: '- rascunho Xournal++ aberto: {valor}',
    refsHeader: '- referências abertas na mesa (abertas, não lidas por você):',
    capture: 'captura desta mensagem: janela {app} às {time}', appPadrao: 'do Xournal++', appOutro: 'de {app}',
    from: ', do exercício {valor}', stale: ' — atenção: a captura é de outro exercício, não do ativo',
  },
  en: {
    header: '[Desk context]', course: '- course: {valor}', exercise: '- active exercise: {valor}',
    draft: '- Xournal++ draft open: {valor}',
    refsHeader: '- references open on the desk (open, not read by you):',
    capture: 'capture for this message: {app} window at {time}', appPadrao: 'Xournal++', appOutro: '{app}',
    from: ', from exercise {valor}', stale: ' — warning: the capture is from another exercise, not the active one',
  },
};

/** @param {string} idioma */
const textosDoContexto = (idioma) => TEXTOS_CONTEXTO_ESTUDO[idioma === 'en' ? 'en' : 'pt-BR'];
/** O começo da linha da captura, que as instruções do tutor citam. @param {string} idioma @returns {string} */
export const rotuloDaCaptura = (idioma) => textosDoContexto(idioma).capture.split(':')[0];
/* Função no `replace`: `$&` no nome de um arquivo não é padrão. */
const comValor = (/** @type {string} */ texto, /** @type {string} */ valor, chave = 'valor') => texto.replace(`{${chave}}`, () => valor);
const numaLinha = (/** @type {unknown} */ valor) => (typeof valor === 'string' ? valor.replace(/[\r\n\u2028\u2029]+/g, ' ').trim() : '');

/**
 * As linhas do contexto, do cabeçalho às referências; vazio sem nenhum fato.
 * @param {string} idioma idioma do tutor
 * @param {{course?: string, exercise?: string, draft?: string, refs?: string[]}} fatos refs já formatadas
 * @returns {string[]}
 * @example linhasDoContexto('pt-BR', {course: 'Cálculo'}) // ['[Contexto da Mesa]', '- matéria: Cálculo']
 */
export function linhasDoContexto(idioma, {course = '', exercise = '', draft = '', refs = []}) {
  const textos = textosDoContexto(idioma);
  const linhas = [
    ...(course ? [comValor(textos.course, course)] : []),
    ...(exercise ? [comValor(textos.exercise, exercise)] : []),
    ...(draft ? [comValor(textos.draft, draft)] : []),
    ...(refs.length ? [textos.refsHeader, ...refs.map((ref) => `  · ${ref}`)] : []),
  ];
  return linhas.length ? [textos.header, ...linhas] : [];
}

/** A linha da captura. Sem exercício gravado nela, não fala de exercício. */
function linhaDaCaptura(/** @type {string} */ idioma, /** @type {any} */ imagem, /** @type {string} */ ativo, /** @type {boolean} */ desligado) {
  const quando = new Date(imagem.capturedAt);
  if (Number.isNaN(quando.getTime())) return '';
  const textos = textosDoContexto(idioma);
  const time = quando.toLocaleTimeString(idioma === 'en' ? 'en' : 'pt-BR', {hour: '2-digit', minute: '2-digit'});
  const app = numaLinha(imagem.app).slice(0, 120);
  const janela = app && app !== 'Xournal++' ? comValor(textos.appOutro, app, 'app') : textos.appPadrao;
  const exercicio = desligado ? '' : numaLinha(imagem.exercise);
  return comValor(comValor(textos.capture, janela, 'app'), time, 'time')
    + (exercicio ? comValor(textos.from, exercicio) + (exercicio === ativo ? '' : textos.stale) : '');
}

/**
 * O bloco do turno (`buildStudyContext`). Contexto igual ao do último envio não
 * volta: o histórico já o tem. A captura sempre leva o bloco, mas não entra na
 * chave; se entrasse, o turno seguinte o repetiria à toa.
 * @param {{payload: any, chaveAnterior: string, avisos?: string[], estudo?: {idioma?: string, course?: string, exercise?: string, draft?: string, desligado?: boolean}}} pedido
 * `avisos`: fatos só para o tutor (`citacoes-tutor.mjs`); como a captura, não entram na chave.
 * @returns {{bloco: string, chave: string}}
 * @example contextoDaMensagem({payload: {refs: []}, chaveAnterior: '', estudo: {course: 'Cálculo'}}).bloco
 *   // '[Contexto da Mesa]\n- matéria: Cálculo'
 */
export function contextoDaMensagem({payload, chaveAnterior, avisos = [], estudo = {}}) {
  const idioma = estudo.idioma === 'en' ? 'en' : 'pt-BR';
  const desligado = estudo.desligado === true;
  const [course, exercise, draft] = desligado ? ['', '', ''] : [estudo.course, estudo.exercise, estudo.draft].map(numaLinha);
  const refs = (Array.isArray(payload?.refs) ? payload.refs : []).slice(0, 2)
    .filter((/** @type {any} */ ref) => ref && typeof ref.path === 'string' && ref.path)
    .map((/** @type {any} */ ref) => `${numaLinha(ref.path)} (p. ${Math.max(1, Math.trunc(Number(ref.page)) || 1)})`);
  const imagem = (Array.isArray(payload?.images) ? payload.images : [])
    .find((/** @type {any} */ uma) => uma && typeof uma.capturedAt === 'number');
  const captura = imagem ? linhaDaCaptura(idioma, imagem, exercise, desligado) : '';
  const chave = JSON.stringify([course, exercise, draft, refs]);
  const doTurno = [...(captura ? [captura] : []), ...avisos];
  if (!captura && chave === chaveAnterior) {
    return {bloco: avisos.length ? [textosDoContexto(idioma).header, ...avisos].join('\n') : '', chave};
  }
  const linhas = linhasDoContexto(idioma, {course, exercise, draft, refs});
  if (doTurno.length) linhas.push(...(linhas.length ? [] : [textosDoContexto(idioma).header]), ...doTurno);
  return {bloco: linhas.join('\n'), chave};
}

/* As chaves `sidechatctx.*` do catálogo. @type {Record<string, Record<string, string>>} */
export const TEXTOS_CADERNO_ANEXADO = /** @type {Record<string, Record<string, string>>} */ ({
  'pt-BR': {
    notebookHead: '[Cadernos anexados à mensagem]',
    notebook: '- caderno “{name}”, pág. {page}, arquivo {path}; a imagem anexada é esta página (use ler_caderno para reler esta ou outras páginas)',
    notebookExcerpt: '- caderno “{name}”, pág. {page}, trecho x={x} y={y} largura={width} altura={height} pt, arquivo {path} (a imagem anexada é só esse trecho; releia com ler_caderno só se precisar do resto da página)',
  },
  en: {
    notebookHead: '[Notebooks attached to the message]',
    notebook: '- notebook “{name}”, p. {page}, file {path}; the attached image is this page (use ler_caderno to reread this or other pages)',
    notebookExcerpt: '- notebook “{name}”, p. {page}, excerpt x={x} y={y} width={width} height={height} pt, file {path} (the attached image is only this excerpt; reread it with ler_caderno only if you need the rest of the page)',
  },
});

/** As medidas do trecho em pontos inteiros; null quando não é trecho (`notebookRecorte`). */
function medidasDoTrecho(/** @type {any} */ recorte) {
  const {x, y, largura, altura} = recorte && typeof recorte === 'object' ? recorte : /** @type {any} */ ({});
  if (![x, y, largura, altura].every((v) => typeof v === 'number' && Number.isFinite(v)) || x < 0 || y < 0 || largura <= 0 || altura <= 0) return null;
  return {x: Math.round(x), y: Math.round(y), width: Math.round(largura), height: Math.round(altura)};
}

/**
 * O bloco escondido dos cadernos anexados (a página que o Ambitus manda), com o
 * caminho para o `ler_caderno`; vazio sem caderno. Caderno que a Summa não
 * autorizou, ou trecho torto, recusa o envio inteiro. O `[id …]` no fim da
 * linha é o da página no Ambitus: a conversa reaberta volta por ele.
 * @param {unknown} cadernos `[{caminho, pagina, nome, paginaId?, recorte?}]`
 * @param {{idioma: string, permitido: (caminho: string) => boolean, recusa: (chave: string, args: Record<string, string>) => string}} deps
 * @returns {string}
 * @example blocoDeCadernos([{caminho: '/c/L.xopp', pagina: 2, nome: 'L'}], {idioma: 'pt-BR', permitido: () => true, recusa: String})
 *   // '[Cadernos anexados à mensagem]\n- caderno “L”, pág. 2, arquivo /c/L.xopp; a imagem anexada é esta página (…)'
 */
export function blocoDeCadernos(cadernos, {idioma, permitido, recusa}) {
  const textos = TEXTOS_CADERNO_ANEXADO[idioma === 'en' ? 'en' : 'pt-BR'];
  const linhas = (Array.isArray(cadernos) ? cadernos : []).slice(0, 4).map((item) => {
    const path = typeof item?.caminho === 'string' ? item.caminho : '';
    if (!path || !permitido(path)) throw Error(recusa('err.sidechat.notebookUnknown', {received: path.slice(0, 200)}));
    const trecho = item.recorte === undefined ? {} : medidasDoTrecho(item.recorte);
    if (!trecho) throw Error(recusa('err.sidechat.notebookRecorte', {received: String(JSON.stringify(item.recorte)).slice(0, 200)}));
    const doArquivo = String(path.split(/[/\\]/).pop()).replace(/\.xopp$/i, '');
    /** @type {Record<string, unknown>} */
    const valores = {
      ...trecho, path, page: Number.isInteger(item.pagina) && item.pagina >= 1 ? item.pagina : 1,
      name: (typeof item.nome === 'string' && item.nome.trim() ? item.nome : doArquivo).replace(/\s+/g, ' ').slice(0, 200),
    };
    return (item.recorte === undefined ? textos.notebook : textos.notebookExcerpt).replace(/\{(\w+)\}/g, (_, chave) => String(valores[chave]))
      + (/^[0-9a-f]{16}$/.test(item.paginaId) ? ` [id ${item.paginaId}]` : '');
  });
  return linhas.length ? [textos.notebookHead, ...linhas].join('\n') : '';
}
