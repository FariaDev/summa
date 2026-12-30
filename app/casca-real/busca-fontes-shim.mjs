// @ts-check
/* Busca de estudos da casca: composição fiel de `search.cjs`/`search-sources.cjs`/
   `search-extract.cjs` da 1.5.3 sobre o I/O do porte (invoke injetado). Cobre
   conversas nativas de todas as matérias, chats laterais, Caderno, anotações,
   sessões Livre, materiais e PDFs, com índice em memória (o estudo-search/index.json
   da 1.5.3 não tem comando confinado no Rust). */
import {criarBuscaTextoCaminhos} from './busca-texto-caminhos.mjs';
import {criarBuscaRotulosFontes} from './busca-rotulos-fontes.mjs';
import {criarBuscaExtracao} from './busca-extracao.mjs';
import {criarBuscaConsulta} from './busca-consulta.mjs';
import {criarBuscaResolucao} from './busca-resolucao.mjs';

/**
 * Cria o motor de busca de estudos da casca.
 * @param {{invoke: (comando: string, args?: Record<string, unknown>) => Promise<any>,
 *   nucleos: Record<string, any>,
 *   agora: () => number,
 *   sha1Hex: (texto: string) => string,
 *   deps?: Record<string, any>,
 *   erros?: Record<string, string>,
 *   cursoAtual?: () => Record<string, any>,
 *   normalizarNotas?: (itens: unknown[]) => any[],
 *   cursos?: () => Promise<any[]>}} opts
 * @returns {{search: Function, catalog: Function, resolve: Function,
 *   gather: Function, cursosParaBusca: Function}}
 */
export function criarBuscaFontes(opts) {
  const {invoke, nucleos, agora, sha1Hex} = opts;
  const deps = opts.deps || {};
  const erros = opts.erros || {};
  const caminhos = criarBuscaTextoCaminhos({invoke, nucleos, sha1Hex, deps});
  const rotulosFontes = criarBuscaRotulosFontes({caminhos, deps, invoke, opcoes: opts});
  const extracao = criarBuscaExtracao({
    caminhos,
    deps,
    normalizarNotas: opts.normalizarNotas,
    chatFields: rotulosFontes.chatFields,
  });
  const consulta = criarBuscaConsulta({caminhos, rotulosFontes, extracao, nucleos, agora, deps});
  const resolucao = criarBuscaResolucao({
    caminhos,
    rotulosFontes,
    erros,
    normalizarNotas: opts.normalizarNotas,
  });
  return {
    search: consulta.search,
    catalog: consulta.catalog,
    resolve: resolucao.resolve,
    gather: rotulosFontes.gather,
    cursosParaBusca: rotulosFontes.cursosParaBusca,
    foldedCacheStats: consulta.foldedCacheStats,
  };
}
