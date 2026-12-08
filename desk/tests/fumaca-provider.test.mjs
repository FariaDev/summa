/* Teste do provedor falso da fumaça do OpenCode real (#529): o contrato que o
   `@ai-sdk/openai-compatible` espera é o que este servidor entrega — lista de
   modelos em JSON e `chat/completions` em SSE —, e o roteiro é determinístico
   para as asserções da tela. Sem Electron e sem OpenCode. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createProvedorDeFumaca, quizDaFumaca} from './fumaca-provider.mts';

/** Lê o corpo SSE inteiro e devolve o texto concatenado dos deltas. */
async function textoDoStream(response) {
  const raw = await response.text();
  const partes = [];
  for (const line of raw.split('\n')) {
    if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
    const chunk = JSON.parse(line.slice(6));
    const delta = chunk.choices?.[0]?.delta;
    if (typeof delta?.content === 'string') partes.push(delta.content);
  }
  return {texto: partes.join(''), raw};
}

/** Faz um pedido de chat no formato OpenAI. */
function pedirChat(provider, body) {
  return fetch(`${provider.baseURL}/chat/completions`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(body),
  });
}

test('lista os modelos do provedor no formato do /v1/models', async () => {
  const provider = await createProvedorDeFumaca();
  try {
    const response = await fetch(`${provider.baseURL}/models`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.deepEqual(payload.data.map((item) => item.id), ['fumaca-1', 'fumaca-2']);
  } finally { await provider.fechar(); }
});

test('responde texto no SSE e registra modelo, sistema e ferramentas', async () => {
  const provider = await createProvedorDeFumaca();
  try {
    const response = await pedirChat(provider, {
      model: 'fumaca-2',
      messages: [
        {role: 'system', content: 'Você é o tutor da Summa.'},
        {role: 'user', content: 'Explique arrays.'},
      ],
      tools: [{type: 'function', function: {name: 'mesa_ler_pdf', parameters: {}}}],
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    const {texto, raw} = await textoDoStream(response);
    assert.equal(texto, 'Resposta de fumaça: Explique arrays.');
    assert.match(raw, /^data: \[DONE\]$/m, 'o stream termina com [DONE]');
    assert.equal(provider.pedidos.length, 1);
    assert.deepEqual(provider.pedidos[0], {
      modelo: 'fumaca-2',
      sistema: 'Você é o tutor da Summa.',
      fala: 'Explique arrays.',
      ferramentas: ['mesa_ler_pdf'],
    });
  } finally { await provider.fechar(); }
});

test('o tutor do livro ecoa só a pergunta, sem o marcador nem o contexto', async () => {
  const provider = await createProvedorDeFumaca();
  try {
    const response = await pedirChat(provider, {
      model: 'fumaca-1',
      messages: [{role: 'user', content: '[[mesa-livro:1:24]]\nO que é um array?\n\nLivro desta conversa: Algorithms'}],
    });
    assert.equal((await textoDoStream(response)).texto, 'Resposta de fumaça: O que é um array?');
  } finally { await provider.fechar(); }
});

test('o rascunho de quiz recebe JSON válido para o cartão', async () => {
  const provider = await createProvedorDeFumaca();
  try {
    const response = await pedirChat(provider, {
      model: 'fumaca-1',
      messages: [{role: 'user', content: '{"section":"Arrays","text":"Um array guarda itens."}'}],
    });
    const {texto} = await textoDoStream(response);
    const quiz = JSON.parse(texto);
    assert.match(quiz.question, /^Pergunta de fumaça 1:/);
    assert.deepEqual(quiz.options.map((item) => item.label), ['A resposta certa', 'Uma equação']);
    assert.equal(quiz.correctAnswer, 'A resposta certa');
    assert.equal(typeof quiz.explanation, 'string');
  } finally { await provider.fechar(); }
});

test('roteirizar troca a resposta e null volta ao padrão', async () => {
  const provider = await createProvedorDeFumaca();
  try {
    provider.roteirizar((pedido) => pedido.fala.includes('especial') ? 'Resposta roteirizada.' : null);
    const roteirizada = await pedirChat(provider, {model: 'fumaca-1', messages: [{role: 'user', content: 'pedido especial'}]});
    assert.equal((await textoDoStream(roteirizada)).texto, 'Resposta roteirizada.');
    provider.roteirizar(null);
    const padrao = await pedirChat(provider, {model: 'fumaca-1', messages: [{role: 'user', content: 'volta ao padrão'}]});
    assert.equal((await textoDoStream(padrao)).texto, 'Resposta de fumaça: volta ao padrão');
  } finally { await provider.fechar(); }
});

test('rota desconhecida e corpo inválido falham com JSON legível', async () => {
  const provider = await createProvedorDeFumaca();
  try {
    const desconhecida = await fetch(`${provider.url}/v2/outra`);
    assert.equal(desconhecida.status, 404);
    assert.match((await desconhecida.json()).error.message, /rota desconhecida/);
    const invalido = await fetch(`${provider.baseURL}/chat/completions`, {method: 'POST', body: '{'});
    assert.equal(invalido.status, 400);
    assert.match((await invalido.json()).error.message, /JSON inválido/);
  } finally { await provider.fechar(); }
});

test('quizDaFumaca numera as perguntas para o teste distinguir as chamadas', () => {
  assert.match(JSON.parse(quizDaFumaca(3)).question, /^Pergunta de fumaça 3:/);
});
