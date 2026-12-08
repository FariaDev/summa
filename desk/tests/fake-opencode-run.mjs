/* Fake nomeado do `opencode run` para o eval do revisor (#547): devolve
   respostas roteirizadas no formato de eventos JSON do binário de verdade
   (`--format json`, eventos `text` com `part.text`) e registra cada chamada
   (prompt, cwd, modelo) para o teste provar que os dois braços receberam o
   mesmo enunciado, com a skill só no braço com-skill. Nenhum modelo real. */

/**
 * Cria um runner falso compatível com o `Runner` de `scripts/eval-revisor.mts`.
 * @param {{respostas?: string[], atrasoMs?: number}} [options] respostas em ordem; o atraso mede concorrência
 * @returns {{runner: (prompt: string, opts: {cwd: string, model: string}) => Promise<{code: number, output: string}>, chamadas: Array<{prompt: string, cwd: string, model: string, comSkill: boolean}>, picoDeConcorrencia: () => number}}
 * @example const fake = createFakeOpencodeRun({respostas: ['{"veredito":"MESCLAR","achados":[]}']});
 */
export function createFakeOpencodeRun({respostas = [], atrasoMs = 0} = {}) {
  const chamadas = [];
  let ativas = 0;
  let pico = 0;
  const runner = async (prompt, {cwd, model}) => {
    chamadas.push({prompt, cwd, model, comSkill: String(prompt).includes('Skill revisor-summa em vigor')});
    ativas += 1;
    pico = Math.max(pico, ativas);
    try {
      if (atrasoMs > 0) await new Promise((resolve) => setTimeout(resolve, atrasoMs));
      const texto = respostas[chamadas.length - 1] ?? '{"veredito":"MESCLAR","achados":[]}';
      const evento = {type: 'text', part: {type: 'text', text: texto}};
      return {code: 0, output: `${JSON.stringify(evento)}\n`};
    } finally {
      ativas -= 1;
    }
  };
  return {runner, chamadas, picoDeConcorrencia: () => pico};
}
