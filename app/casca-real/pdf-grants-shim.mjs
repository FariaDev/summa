// @ts-check
/* Concessões de PDF do leitor (B.11 editor P0): espelho puro de
   `desk/pdf-grants.cjs` da 1.5.3 — `createPdfGrants({allowed})` com os
   dois subconjuntos (biblioteca, regra da pasta irmã no tutor; avulsos,
   só por inteiro) sobre a união `allowed` que as anotações consultam.
   Sem I/O: quem admite já validou o caminho (diálogo do Rust,
   `casca_pdf_soltado_validar`, estado restaurado), como o host fiel
   admite dentro do handler. A consulta é síncrona no conjunto, como
   no `validPdf`/`allowed()` do main — as listas do estudo não podem
   aguardar IPC por consulta.

   Registro separado do `chatpdf.rs` (R4) de propósito: lá, a fiel tem
   DOIS registros — o do leitor (`pdf-grants.cjs`, em memória, por
   matéria, refeito no `reset` de cada abertura de curso) e o do anexo
   do chat (`chat-pdf-grants.cjs`, persistido por sessão de conversa,
   chave do `authorize` do envio). Misturar os dois faria um PDF
   aberto no leitor passar como anexado no chat (a fiel recusa) e
   sobreviveria ao reset que a fiel faz. Aqui entra só o do leitor;
   no tutor, avulsos do leitor e concessões do chat somam nos `exact`,
   como o `resolveArgs` fiel (`boot-host.mts`). */

/**
 * @param {unknown} bruto
 * @returns {string}
 */
function caminhoLimpo(bruto) {
  return typeof bruto === 'string' && bruto ? bruto : '';
}

/**
 * Concessões vivas do leitor: biblioteca + avulsos, com a semântica do
 * `createPdfGrants` fiel (`addLibrary` tira o caminho dos avulsos;
 * `addSingle` não registra quem já é biblioteca; `reset` limpa tudo e
 * repovoa — restaurado fora da biblioteca volta como avulso).
 * @returns {{
 *   concederBiblioteca: (caminhos: Iterable<unknown>) => void,
 *   concederAvulso: (caminho: unknown) => void,
 *   reiniciar: (entradas: {biblioteca?: Iterable<unknown>, restaurados?: Iterable<unknown>}) => void,
 *   biblioteca: () => string[],
 *   avulsos: () => string[],
 *   autorizados: () => string[],
 * }}
 */
export function criarConcessoesLeitor() {
  /** @type {Set<string>} */
  const biblioteca = new Set();
  /** @type {Set<string>} */
  const avulsos = new Set();

  /** @param {Iterable<unknown>} caminhos */
  function concederBiblioteca(caminhos) {
    for (const bruto of caminhos || []) {
      const caminho = caminhoLimpo(bruto);
      if (!caminho) continue;
      avulsos.delete(caminho);
      biblioteca.add(caminho);
    }
  }

  return {
    concederBiblioteca,
    /** @param {unknown} bruto */
    concederAvulso(bruto) {
      const caminho = caminhoLimpo(bruto);
      if (!caminho || biblioteca.has(caminho)) return;
      avulsos.add(caminho);
    },
    /** @param {{biblioteca?: Iterable<unknown>, restaurados?: Iterable<unknown>}} entradas */
    reiniciar({biblioteca: bib = [], restaurados = []} = {}) {
      biblioteca.clear();
      avulsos.clear();
      concederBiblioteca(bib);
      for (const bruto of restaurados) {
        const caminho = caminhoLimpo(bruto);
        if (!caminho || biblioteca.has(caminho)) continue;
        avulsos.add(caminho);
      }
    },
    biblioteca: () => [...biblioteca],
    avulsos: () => [...avulsos],
    autorizados: () => [...biblioteca, ...avulsos],
  };
}
