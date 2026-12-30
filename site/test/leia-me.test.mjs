// Os READMEs prometem o que existe: links, imagens, passos da primeira abertura e a versão do OpenCode.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const temApp = existsSync(`${raiz}app`);   // a Summa 2 entra em app/ antes do site; sem ela, só esses links ficam sem conferir
const PASSOS = {'README.md': ['Matéria', 'PDFs', 'Tutor', 'Escrita', 'Pronto'], 'README.en.md': ['Course', 'PDFs', 'Tutor', 'Writing', 'Ready']};

for (const [arquivo, passos] of Object.entries(PASSOS)) {
  const texto = readFileSync(raiz + arquivo, 'utf8');

  test(`${arquivo}: links e imagens levam a arquivos que existem`, () => {
    const alvos = [...texto.matchAll(/(?:\]\(|src="|srcset="|href=")([^)"#]+)/g)].map((m) => m[1]).filter((a) => !/^https?:/.test(a));
    assert.ok(alvos.length > 8);
    for (const alvo of alvos) if (temApp || !alvo.startsWith('app/')) assert.ok(existsSync(raiz + alvo), `${arquivo} aponta para ${alvo}, que não existe`);
    assert.doesNotMatch(texto, /\bdesk\//, 'a versão antiga saiu do repositório');
  });

  test(`${arquivo}: cinco passos da primeira abertura, e o Claude fica só no site`, () => {
    for (const passo of passos) assert.ok(texto.includes(`**${passo}**`), `falta o passo ${passo}`);
    assert.doesNotMatch(texto, /Claude/);
  });

  test(`${arquivo}: o OpenCode é o que o app instala`, {skip: !temApp}, () => {
    const {opencode} = JSON.parse(readFileSync(`${raiz}app/casca-real/src/tested-versions.json`, 'utf8'));
    assert.equal(/\*\*OpenCode (\d+\.\d+\.\d+)\*\*/.exec(texto)?.[1], opencode);
  });
}
