// @ts-check
'use strict';

/* Quais motores a interface mostra e aceita numa sessão nova (#release OpenCode).
   A decisão do release: só o OpenCode, para todo mundo. Sessões de outros
   motores continuam legíveis em somente leitura, mas nunca nascem novas. */

const ALL_ENGINES = Object.freeze(['opencode']);
const ENGINE_NAMES = Object.freeze({opencode: 'OpenCode'});

/**
 * Os motores visíveis: sempre só o OpenCode. As opções ficam no contrato
 * porque os chamadores as passam; nenhuma chave de ambiente muda a vista.
 * @param {{testMode?: boolean, env?: NodeJS.ProcessEnv}} [_options]
 * @returns {string[]}
 * @example visibleEngines() // ['opencode']
 */
function visibleEngines(_options = {}) {
  return ['opencode'];
}

/**
 * O motor aparece na interface?
 * @param {unknown} engine
 * @param {{testMode?: boolean, env?: NodeJS.ProcessEnv}} [options]
 * @returns {boolean}
 * @example engineVisible('opencode') // true
 */
function engineVisible(engine, options) {
  return typeof engine === 'string' && visibleEngines(options).includes(engine);
}

/**
 * O motor visível e instalado; sem detecção, OpenCode (o caminho do release).
 * @param {{opencode?: string}} [_detected]
 * @param {{testMode?: boolean, env?: NodeJS.ProcessEnv}} [_options]
 * @returns {'opencode'}
 * @example defaultVisibleEngine({opencode: '/o'}) // 'opencode'
 */
function defaultVisibleEngine(_detected = {}, _options = {}) {
  return 'opencode';
}

/**
 * Zera a detecção de qualquer motor que não o OpenCode, para telas que só
 * mostram o que está visível (primeira abertura, doctor, triagem). O campo
 * `claude` fica vazio por contrato dos consumidores antigos do relatório.
 * @param {{claude?: string, opencode?: string, opencodeOld?: string}} detected
 * @param {{testMode?: boolean, env?: NodeJS.ProcessEnv}} [_options]
 * @returns {{claude: string, opencode: string, opencodeOld?: string}}
 */
function filterDetected(detected = {}, _options = {}) {
  return {
    ...detected,
    claude: '',
    opencode: String(detected.opencode || ''),
  };
}

module.exports = {ALL_ENGINES, ENGINE_NAMES, visibleEngines, engineVisible, defaultVisibleEngine, filterDetected};
