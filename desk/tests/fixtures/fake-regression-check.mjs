/* Fakes nomeados do check "vermelho sem o conserto" (#544): o script recebe
   `Git` e `Runner` por parâmetro; estes fakes registram as chamadas sem tocar
   no repositório nem abrir processo. O teste que precisa do git de verdade usa
   um repositório temporário, como em `visual-evidence.test.mjs`. */

/**
 * Git falso: `base` e `head` são os caminhos que existem em cada lado; `diff`
 * é a saída literal de `git diff --name-status -M` e `added` o texto das linhas
 * adicionadas por caminho (sem o `+`), como `realGit.addedLines` devolve.
 * @param {{diff?: string, base?: string[], head?: string[], added?: Record<string, string>}} [input]
 */
export function fakeRegressionGit({diff = '', base = [], head = [], added = {}} = {}) {
  const baseSet = new Set(base);
  const headSet = new Set(head);
  const calls = [];
  return {
    calls,
    git: {
      changedFiles: () => diff,
      existsAtBase: (rel) => baseSet.has(rel),
      existsAtHead: (rel) => headSet.has(rel),
      addedLines: (rel, previous) => added[rel] ?? added[previous] ?? '',
      restoreFromBase: (rel) => {
        calls.push(`restaurou ${rel}`);
      },
      restoreFromHead: (rel) => {
        calls.push(`restaurou do head ${rel}`);
      },
      remove: (rel) => {
        calls.push(`removeu ${rel}`);
      },
    },
  };
}

/**
 * Runner falso: devolve sempre o mesmo código/saída — ou, com `results`, a
 * sequência dada (base primeiro, confirmação com a produção da PR depois;
 * #678) — e guarda quais arquivos recebeu em cada chamada. Com `error`, toda
 * chamada lança esse erro (rodada que explode no meio do caminho, F1).
 * @param {{code?: number, output?: string, results?: Array<{code?: number, output?: string}>, error?: Error}} [input]
 */
export function fakeRegressionRunner({code = 1, output = '', results = [], error = null} = {}) {
  const calls = [];
  const queue = [...results];
  return {
    calls,
    runner: (files) => {
      calls.push([...files]);
      if (error) throw error;
      const next = queue.length ? queue.shift() : {code, output};
      return {code: next.code ?? code, output: next.output ?? output};
    },
  };
}
