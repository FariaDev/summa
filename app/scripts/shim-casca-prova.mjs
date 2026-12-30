// @ts-check
/* Helper puro da variante release do shim (blueprint §5.2): remove blocos
   demarcados de harness do inline já embutido em `casca.html` e recalcula
   o hash CSP exatamente nos mesmos limites de `gerar-shim-casca.mjs`
   (depois do `>` inicial até antes de `</script>`). Não relê fontes nem
   regrava a worktree; quem chama decide o destino do HTML em memória. */
import crypto from 'node:crypto';

export const INICIO_HARNESS_PROVA = '/* INICIO-HARNESS-PROVA */';
export const FIM_HARNESS_PROVA = '/* FIM-HARNESS-PROVA */';

export class ErroShimCascaProva extends Error {
  /** @param {string} mensagem */
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroShimCascaProva';
  }
}

/** @param {string} mensagem @returns {never} */
function falharMarcador(mensagem) {
  throw new ErroShimCascaProva(`${mensagem}; esperado pares ${INICIO_HARNESS_PROVA} / ${FIM_HARNESS_PROVA} balanceados, sem aninhamento`);
}

/**
 * Remove os blocos de prova inclusive os marcadores. Zero bloco é texto
 * já limpo e passa inalterado; marcador sem par, par invertido ou
 * aninhamento falham antes de produzir uma variante release incompleta.
 * @param {string} texto @returns {string}
 */
export function retirarBlocosProva(texto) {
  const normalizado = texto.replace(/\r?\n/g, '\n');
  let saida = '';
  let copiadoAte = 0;
  let cursor = 0;
  while (cursor < normalizado.length) {
    const inicio = normalizado.indexOf(INICIO_HARNESS_PROVA, cursor);
    const fimSolto = normalizado.indexOf(FIM_HARNESS_PROVA, cursor);
    if (fimSolto !== -1 && (inicio === -1 || fimSolto < inicio)) {
      return falharMarcador(`marcador ${FIM_HARNESS_PROVA} recebido sem ${INICIO_HARNESS_PROVA} aberto`);
    }
    if (inicio === -1) break;
    const depoisDoInicio = inicio + INICIO_HARNESS_PROVA.length;
    const fim = normalizado.indexOf(FIM_HARNESS_PROVA, depoisDoInicio);
    const aninhado = normalizado.indexOf(INICIO_HARNESS_PROVA, depoisDoInicio);
    if (aninhado !== -1 && (fim === -1 || aninhado < fim)) {
      return falharMarcador(`marcador ${INICIO_HARNESS_PROVA} recebido aninhado dentro de bloco de prova`);
    }
    if (fim === -1) {
      return falharMarcador(`marcador ${FIM_HARNESS_PROVA} ausente para ${INICIO_HARNESS_PROVA} aberto`);
    }
    saida += normalizado.slice(copiadoAte, inicio);
    copiadoAte = fim + FIM_HARNESS_PROVA.length;
    if (saida.endsWith('\n') && normalizado.startsWith('\n', copiadoAte)) copiadoAte += 1;
    cursor = copiadoAte;
  }
  return saida + normalizado.slice(copiadoAte);
}

/** @param {string} texto @returns {string} */
function sha256Base64(texto) {
  return crypto.createHash('sha256').update(texto).digest('base64');
}

/** @param {string} texto @param {string} procurado @returns {number} */
function contarTexto(texto, procurado) {
  return texto.split(procurado).length - 1;
}

/**
 * Substitui o conteúdo do `<script>` do shim em `casca.html` pela saída de
 * `transformar(inlineAntigo)` e atualiza todas as ocorrências do hash CSP.
 * @param {string} html
 * @param {(inline: string) => string} transformar
 * @returns {string}
 */
function substituirInlineShimNoHtml(html, transformar) {
  const normalizado = html.replace(/\r?\n/g, '\n');
  const inicio = normalizado.indexOf('<script>\n/* Shim');
  const fim = inicio < 0 ? -1 : normalizado.indexOf('\n</script>', inicio);
  if (inicio < 0 || fim < 0) {
    throw new ErroShimCascaProva('bloco do shim ausente; recebido HTML sem `<script>\\n/* Shim` até `\\n</script>`; esperado o inline gerado por scripts/gerar-shim-casca.mjs');
  }
  const fimTag = fim + 1;
  const blocoAntigo = normalizado.slice(inicio, fimTag + '</script>'.length);
  const depoisDaTag = blocoAntigo.indexOf('>') + 1;
  const antesDoFechamento = blocoAntigo.indexOf('</script>');
  if (depoisDaTag <= 0 || antesDoFechamento < depoisDaTag) {
    throw new ErroShimCascaProva('bloco do shim malformado; esperado `<script>` seguido do inline e fechado por `</script>`');
  }
  const inlineAntigo = blocoAntigo.slice(depoisDaTag, antesDoFechamento);
  const inlineNovo = transformar(inlineAntigo);
  if (!inlineNovo || /<\/script/i.test(inlineNovo)) {
    throw new ErroShimCascaProva('inline transformado inválido; esperado código JS não vazio sem `</script`');
  }
  const blocoNovo = blocoAntigo.slice(0, depoisDaTag) + inlineNovo + '</script>';
  const hashAntigo = sha256Base64(inlineAntigo);
  const hashNovo = sha256Base64(inlineNovo);

  let saida = normalizado.slice(0, inicio) + blocoNovo + normalizado.slice(fimTag + '</script>'.length);
  const cspAntigo = `'sha256-${hashAntigo}'`;
  const ocorrencias = contarTexto(saida, cspAntigo);
  if (ocorrencias === 0) {
    throw new ErroShimCascaProva(`hash CSP antigo ausente; recebido 0 ocorrências de sha256 do inline original; esperado ao menos 1 ocorrência de ${cspAntigo}`);
  }
  saida = saida.split(cspAntigo).join(`'sha256-${hashNovo}'`);
  return saida;
}

/**
 * Troca o inline do shim no HTML já gerado pela variante sem harness e
 * atualiza todas as ocorrências CSP do hash antigo. O invólucro real é
 * preservado porque o conteúdo retirado fica inteiramente dentro dele.
 * @param {string} html @returns {string}
 */
export function trocarShimNoHtml(html) {
  return substituirInlineShimNoHtml(html, retirarBlocosProva);
}

/**
 * Minifica o inline do shim no HTML de build e atualiza todas as ocorrências
 * do hash SHA-256 no CSP. Mantém `casca.html` na worktree intacta.
 * @param {string} html
 * @param {(codigo: string) => string} minificar
 * @returns {string}
 */
export function minificarShimNoHtml(html, minificar) {
  /* O minificador junta `<\!--` em `<!--`; com um `<script` depois, o HTML passa
     a ignorar o `</script>` que fecha o shim e o app abre vazio. Só há `<!--`
     em texto e regex, onde `\x3c` vale o mesmo. */
  return substituirInlineShimNoHtml(html, (inline) => minificar(inline).replaceAll('<!--', '\\x3c!--'));
}

const CONNECT_SRC_CASCA_POSIX = "connect-src 'self' ipc:;";
const CONNECT_SRC_CASCA_WINDOWS = "connect-src 'self' ipc: http://ipc.localhost;";

/**
 * No Windows, o transporte nativo de fetch do Tauri 2 usa `http://ipc.localhost`;
 * em macOS/Linux esse host seria loopback real e nunca entra no CSP.
 * @param {string} html
 * @param {NodeJS.Platform} [plataforma]
 * @returns {string}
 */
export function adicionarIpcWindowsNoCsp(html, plataforma = process.platform) {
  if (plataforma !== 'win32') return html;
  if (!html.includes(CONNECT_SRC_CASCA_POSIX)) {
    throw new ErroShimCascaProva(
      `diretiva connect-src da casca ausente; esperado ${CONNECT_SRC_CASCA_POSIX}`,
    );
  }
  return html.replace(CONNECT_SRC_CASCA_POSIX, CONNECT_SRC_CASCA_WINDOWS);
}
