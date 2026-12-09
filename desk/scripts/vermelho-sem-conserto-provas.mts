/* Provas do núcleo no check "vermelho sem o conserto" (#544, #682): PR que
   só toca `core/*.bend` com `core/laws/**` e `core/proofs/**` não tem teste
   Node nem de janela para rodar — o "teste" dela é a prova nova contra o
   núcleo. Com a produção da base restaurada (incluindo o `core/<módulo>.bend`),
   a prova da lei nova precisa falhar; com o núcleo da PR, precisa fechar.

   O portão é o `test:proof` inteiro (`bend core/PROOF.bend`), não um arquivo
   por vez: o bend fecha o PROOF.bend todo ou não fecha. Os arquivos pedidos
   ao runner são só registro para o resumo. `core/PROOF.bend` e `core/LAWS.bend`
   são a fiação das provas (quem importa quem), não produção: ficam da PR para
   a prova nova ser exercitada contra o núcleo velho (#682).

   Leitura da saída, dos textos reais do `core/proof.mjs` e do bend:
   - bend ausente: o `proof.mjs` imprime "provas ignoradas" e sai 0 — é SÓ
     CARGA, nunca verde;
   - módulo importado ausente na base (módulo novo da PR): o bend imprime
     "no such file" dentro do `SOME PROOFS FAIL` — é SÓ CARGA, conferir à mão;
   - `SOME PROOFS FAIL` sem falta de arquivo: lei caiu sem o conserto, vermelho;
   - código 0 com `ALL PROOFS CHECK`: fechou. Código 0 sem esse marcador não
     diz que fechou — é SÓ CARGA, nunca verde (F2 da revisão #697). */

import type {Runner} from './vermelho-sem-conserto-janela.mts';

/** Resultado de uma rodada de provas do núcleo. */
export type ProofRun = {code: number; output: string; ms: number; red: boolean; green: boolean; loadOnly: boolean};

const CORE_PROOF_PATH = /^(?:core\/(?:laws|proofs)\/.+\.bend|core\/(?:PROOF|LAWS)\.bend)$/;
const IGNORED_PROOFS = /provas ignoradas|bend não encontrado/i;
const MISSING_IMPORT = /no such file/i;
const PROOF_FAILED = /SOME PROOFS FAIL/;
const PROOFS_CHECKED = /ALL PROOFS CHECK|All terms check/;

/**
 * Diz se o caminho é lei, prova ou fiação delas (`core/PROOF.bend`,
 * `core/LAWS.bend`) para a separação do check (#682).
 * @param {string} rel caminho relativo à raiz, com `/`
 * @returns {boolean}
 * @example isCoreProofPath('core/proofs/livros.bend') // true
 */
export function isCoreProofPath(rel: string): boolean {
  return CORE_PROOF_PATH.test(rel);
}

/**
 * Filtra, dos testes tocados presentes, as leis e provas do núcleo.
 * @param {string[]} testFiles caminhos classificados como teste
 * @returns {string[]}
 * @example coreProofsOf(['core/proofs/livros.bend', 'desk/tests/calc.test.mjs']) // ['core/proofs/livros.bend']
 */
export function coreProofsOf(testFiles: string[]): string[] {
  return testFiles.filter((file) => isCoreProofPath(file));
}

/**
 * Classifica a saída do `test:proof`: vermelho quando uma lei caiu, verde
 * quando as provas fecharam, só carga quando o bend não rodou (ausente ou
 * módulo importado que só existe na PR).
 * @param {number} code código de saída do corredor de provas
 * @param {string} output saída completa
 * @param {number} ms duração da rodada
 * @returns {ProofRun}
 * @example classifyProofRun(1, 'SOME PROOFS FAIL', 5).red // true
 */
export function classifyProofRun(code: number, output: string, ms: number): ProofRun {
  if (IGNORED_PROOFS.test(output)) return {code, output, ms, red: false, green: false, loadOnly: true};
  if (MISSING_IMPORT.test(output)) return {code, output, ms, red: false, green: false, loadOnly: true};
  if (PROOF_FAILED.test(output)) return {code, output, ms, red: true, green: false, loadOnly: false};
  if (code === 0 && PROOFS_CHECKED.test(output)) return {code, output, ms, red: false, green: true, loadOnly: false};
  return {code, output, ms, red: false, green: false, loadOnly: true};
}

/**
 * Roda o portão de provas uma vez, se houver corredor e arquivos; devolve
 * `null` quando não há o que rodar.
 * @param {Runner | undefined} runner corredor injetado (`test:proof` no main)
 * @param {string[]} proofFiles leis e provas tocadas, para o registro
 * @returns {ProofRun | null}
 * @example runProofSuite(runner, ['core/proofs/livros.bend'])?.green // true quando as provas fecham
 */
export function runProofSuite(runner: Runner | undefined, proofFiles: string[]): ProofRun | null {
  if (!runner || !proofFiles.length) return null;
  const started = Date.now();
  const result = runner(proofFiles);
  return classifyProofRun(result.code, result.output, Date.now() - started);
}
