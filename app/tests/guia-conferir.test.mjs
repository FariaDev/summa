// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CONFERIR_DESCRIPTION, CONFERIR_FIELDS, FRASES_CONFERIR, conferirConta, textoDaConferencia} from '../src-tauri/src/guia-conferir.mjs';

const fonte = (/** @type {string} */ nome) => readFileSync(new URL(nome, import.meta.url), 'utf8');

test('todo motivo e todo aviso do conferidor tem frase, em pt e en', () => {
  const codigo = fonte('../src-tauri/src/expressao.mjs') + fonte('../src-tauri/src/conferir-conta.mjs') + fonte('../src-tauri/src/guia-conferir.mjs');
  const motivos = new Set([...codigo.matchAll(/(?:recusar|naoDeu|ErroDeLeitura)\((?:[^()']|\([^()]*\))*'(\w+)'(?:\s*:\s*'(\w+)')?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean));
  const avisos = new Set([...codigo.matchAll(/codigo: '(\w+)'/g)].map((m) => m[1]));
  assert.ok(motivos.size > 25 && avisos.size > 12, `${motivos.size} motivos, ${avisos.size} avisos`);
  for (const frases of Object.values(FRASES_CONFERIR)) {
    for (const motivo of motivos) assert.ok(Object.hasOwn(frases.motivos, motivo), `motivo sem frase: ${motivo}`);
    for (const aviso of avisos) assert.ok(Object.hasOwn(frases.avisos, aviso), `aviso sem frase: ${aviso}`);
  }
  assert.deepEqual(Object.keys(FRASES_CONFERIR.en.motivos), Object.keys(FRASES_CONFERIR['pt-BR'].motivos));
  assert.deepEqual(Object.keys(FRASES_CONFERIR.en.avisos), Object.keys(FRASES_CONFERIR['pt-BR'].avisos));
});

test('o texto que volta ao tutor traz o fato e o valor em que difere', () => {
  const texto = (/** @type {any} */ pedido, idioma = 'pt-BR') => textoDaConferencia(conferirConta(pedido), idioma);
  assert.equal(texto({tipo: 'igualdade', conta: '(x+1)^2', resposta: 'x^2+1'}), 'Não bate. Em x = 2, a conta dá 9 e a resposta dá 5.');
  assert.match(texto({tipo: 'derivada', conta: '\\cos x', resposta: '\\sen x'}), /^Não bate\. Em x = 2, .* O sinal está trocado\.$/);
  assert.match(texto({tipo: 'derivada', conta: '\\sin(3x)', resposta: '\\cos(3x)'}, 'en'), /The answer is 0\.333333 times the work\.$/);
  assert.equal(texto({tipo: 'primitiva', conta: '2x', resposta: 'x^2'}), 'Bate: testado em vários valores, sem diferença. Falta a constante de integração.');
  assert.match(texto({tipo: 'igualdade', conta: '1/2x', resposta: 'x'}), /^Não deu para checar: a divisão está ambígua.*Diga isso ao aluno/);
  assert.equal(texto({tipo: 'integral', conta: 'x^2', de: '0', ate: '2', resposta: '4'}), 'Não bate. A conta dá 2,66667 e a resposta dá 4.');
  assert.match(texto({tipo: 'integral', conta: 'x^2', resposta: '4'}), /faltam os limites/);
  assert.match(texto({tipo: 'solucao', conta: 'x^2 = 4', resposta: '3'}), /x = 3 não satisfaz/);
  for (const pedido of [
    {tipo: 'solucao', conta: 'x+y=3; x-y=1', resposta: 'x=2, y=1'}, {tipo: 'solucao', conta: 'x^2=4', resposta: 'x=2; x=-2'},
    {tipo: 'solucao', conta: 'x^2=2,25', resposta: '1,5; -1,5'}, {tipo: 'igualdade', conta: '\\sqrt{x^2}', resposta: 'x', dominio: 'x >= 0'},
    {tipo: 'igualdade', conta: '\\arcsin(\\sin x)', resposta: 'x', dominio: '-1,5 < x < 1,5'},
  ]) assert.match(texto(pedido), /^Bate/, JSON.stringify(pedido));
  assert.match(texto({tipo: 'igualdade', conta: 'x', resposta: 'x', dominio: 'qualquer'}), /escreva o domínio/);
  /* Nenhuma frase sai com marcador por preencher. */
  for (const conta of ['i', '\\lim x', '(x', 'x)', '2 3', 'a+b=c=d', '@']) assert.doesNotMatch(texto({tipo: 'igualdade', conta, resposta: 'x'}), /[{}]|undefined/);
});

test('a ferramenta é curta: ela vai em toda conversa', () => {
  const campos = Object.values(CONFERIR_FIELDS).reduce((n, campo) => n + ('description' in campo ? String(campo.description).length : 0), 0);
  assert.ok(CONFERIR_DESCRIPTION.length < 560 && campos < 620, `${CONFERIR_DESCRIPTION.length} + ${campos}`);
});
