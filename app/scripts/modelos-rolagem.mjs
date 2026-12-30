// @ts-check
/* Posições e recortes da medição da rolagem do popover de modelos (fatia
   opencode-popover-rolagem). As mesmas posições rodam na fiel (CDP) e no
   porte (sonda `modelosrolagem` no shim): topo, 1200, 2400, 3600 px e o
   fim (scrollTop = scrollHeight, o navegador limita ao máximo). */
import {readFileSync} from 'node:fs';

/**
 * Modelo grátis único para os dois lados, lido da prova de custo zero da
 * própria cópia (`/api/model`, `provar-custo-zero-opencode-rolagem.mjs`):
 * sem fixo no script; recusa prova sem custo zero provado.
 * @param {string} arquivo caminho do custo-zero.json
 * @returns {{modelo: string, chave: string, nome: string, provider: string, id: string}}
 */
export function lerModeloGratisDaProva(arquivo) {
  let prova;
  try {
    prova = JSON.parse(readFileSync(arquivo, 'utf8'));
  } catch (erro) {
    throw new Error(`prova de custo zero ilegível em ${arquivo}: ${erro instanceof Error ? erro.message : String(erro)}`);
  }
  if (prova?.custoZero !== true) {
    throw new Error(`custo-zero.json sem custoZero=true em ${arquivo}: recebido ${JSON.stringify(prova?.custoZero)}; esperado true`);
  }
  const provider = String(prova.provider || '').trim();
  const id = String(prova.id || '').trim();
  const nome = String(prova.name || '').trim();
  if (!provider || !id || !nome || `${provider}/${id}` !== String(prova.modelo || '')) {
    throw new Error(`custo-zero.json inválido em ${arquivo}: recebido provider=${JSON.stringify(provider)}, id=${JSON.stringify(id)}, name=${JSON.stringify(nome)}, modelo=${JSON.stringify(prova.modelo)}; esperado provider/id, name e modelo coerentes`);
  }
  return {modelo: `${provider}/${id}`, chave: JSON.stringify([provider, id]), nome, provider, id};
}

export const POSICOES_ROLAGEM = Object.freeze([
  Object.freeze({nome: 'topo', alvo: 0}),
  Object.freeze({nome: 'y1200', alvo: 1200}),
  Object.freeze({nome: 'y2400', alvo: 2400}),
  Object.freeze({nome: 'y3600', alvo: 3600}),
  Object.freeze({nome: 'fim', alvo: null}),
]);

export const TEMAS_ROLAGEM = Object.freeze(['claro', 'escuro']);

/**
 * Retângulo do listbox nos dois lados (deriva do despejo, sem caminho fixo).
 * @param {Array<Record<string, any>>} linhas
 * @returns {number[] | null}
 */
export function caixaDoListbox(linhas) {
  const listbox = linhas.find((linha) => linha?.attrs?.role === 'listbox');
  return Array.isArray(listbox?.rect) ? /** @type {number[]} */ (listbox.rect) : null;
}

/**
 * Caminho do diálogo do popover de modelos no despejo.
 * @param {Array<Record<string, any>>} linhas
 * @returns {string}
 */
export function caminhoDoPopover(linhas) {
  const dialogo = linhas.find((linha) => linha?.attrs?.role === 'dialog'
    && linha?.attrs?.['aria-label'] === 'Modelo e esforço');
  return typeof dialogo?.caminho === 'string' ? dialogo.caminho : '';
}

/**
 * Um retângulo cruza a caixa (interseção com área positiva).
 * @param {number[]} a @param {number[]} b
 * @returns {boolean}
 */
export function rectCruza(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 4 || b.length < 4) return false;
  return a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
}

/**
 * Linhas cujo retângulo cruza a caixa da vista (o que está desenhado na
 * área visível do listbox).
 * @param {Array<Record<string, any>>} linhas @param {number[]} caixa
 * @returns {Array<Record<string, any>>}
 */
export function linhasNaCaixa(linhas, caixa) {
  return linhas.filter((linha) => rectCruza(/** @type {number[]} */ (linha.rect || []), caixa));
}

/**
 * Linhas de opção (`role="option"`) com o nome do modelo (o texto do título
 * fica num filho; o despejo guarda só o texto próprio). Devolve as caixas
 * das linhas na ordem do DOM para conferir altura/fim independente do CSS.
 * @param {Array<Record<string, any>>} linhas
 * @returns {Array<{caminho: string, rect: number[], selecionado: boolean}>}
 */
export function caixasDasLinhas(linhas) {
  return linhas
    .filter((linha) => linha?.attrs?.role === 'option')
    .map((linha) => ({
      caminho: String(linha.caminho || ''),
      rect: /** @type {number[]} */ (linha.rect || []),
      selecionado: linha?.attrs?.['aria-selected'] === 'true',
    }));
}
