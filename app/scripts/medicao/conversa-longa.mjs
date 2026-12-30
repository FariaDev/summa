// @ts-check
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';

/** Trocas inventadas com fórmula, código e lista, no lugar da conversa da semente. */
export function conversaLonga(/** @type {string} */ runtime, trocas = 40) {
  const pasta = path.join(runtime, 'conversations');
  for (const nome of readdirSync(pasta).filter((item) => item.endsWith('.json'))) {
    const arquivo = path.join(pasta, nome);
    const texto = readFileSync(arquivo, 'utf8');
    if (!texto.includes('quadrado')) continue;
    const conversa = JSON.parse(texto);
    conversa.messages = Array.from({length: trocas}, (_vazio, i) => {
      const n = i + 1, hora = 1797174002000 + n * 4000;
      return [
        {role: 'user', content: [{type: 'text', text: `E o exercício ${n}?`}], timestamp: hora},
        {role: 'assistant', content: [{type: 'text', text: [
          `Use a **regra do produto** no item ${n}:`,
          `$$\\frac{d}{dx}\\left[x^{${n}}\\cos x\\right]=${n}x^{${n - 1}}\\cos x-x^{${n}}\\operatorname{sen}x$$`,
          `Confira o sinal de $u'v$ e de $uv'$ antes de somar. ${'O fator comum aparece nos dois termos. '.repeat(1 + (n % 5))}`,
          `1. $u=x^{${n}}$\n2. $v=\\cos x$`,
          ...(n % 4 ? [] : [`\`\`\`js\nconst f = (x) => x ** ${n} * Math.cos(x);\nconsole.log(f(1));\n\`\`\``]),
        ].join('\n\n')}], timestamp: hora + 2000},
      ];
    }).flat();
    writeFileSync(arquivo, JSON.stringify(conversa));
  }
}
