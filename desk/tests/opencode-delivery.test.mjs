/* O redator do detalhe de erro que vai ao desk.log (#577, re-revisão):
   segredo e caminho pessoal não podem aparecer verbatim no log. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {redactErrorDetail} = require('../src/agents/opencode-delivery.cjs');

test('chave nua sk- no detalhe é mascarada', () => {
  const out = redactErrorDetail('Incorrect API key provided: sk-proj-LEAKME123456');
  assert.equal(out.includes('LEAKME123456'), false, out);
  assert.equal(out.includes('sk-proj'), false, out);
  assert.match(out, /Incorrect API key provided:/);
});

test('chave nua de outros provedores (xAI, Groq, Google) também é mascarada', () => {
  for (const key of ['xai-LEAKME1234567890', 'gsk_LEAKME1234567890', 'AIzaLEAKME1234567890abcdef']) {
    const out = redactErrorDetail(`Incorrect API key provided: ${key}`);
    assert.equal(out.includes('LEAKME'), false, out);
  }
});

test('Bearer mascara o token inteiro, não só a palavra Bearer', () => {
  const out = redactErrorDetail('Authorization: Bearer abcdefghijSECRET');
  assert.equal(out.includes('abcdefghijSECRET'), false, out);
  assert.match(out, /Bearer \*\*\*/);
});

test('refresh_token/access_token/token/password/secret são mascarados', () => {
  for (const [input, forbidden] of [
    ['refresh_token=abc123secret', 'abc123secret'],
    ['access_token: tokvalue123', 'tokvalue123'],
    ['token=baretoken123', 'baretoken123'],
    ['password=hunter2secret', 'hunter2secret'],
    ['{"secret":"xyzsecretvalue"}', 'xyzsecretvalue'],
    ['api_key=plainkey123', 'plainkey123'],
  ]) {
    const out = redactErrorDetail(input);
    assert.equal(out.includes(forbidden), false, `${input} -> ${out}`);
    assert.match(out, /\*\*\*/, `${input} -> ${out}`);
  }
});

test('caminho absoluto de home vira ~ no detalhe', () => {
  const out = redactErrorDetail('falhou em /Users/would/Developer/summa/desk/x.log ao salvar');
  assert.equal(out.includes('/Users/would'), false, out);
  assert.equal(out.includes('~/Developer/summa/desk/x.log'), true, out);
});

test('o detalhe comum e o código do erro continuam legíveis no log', () => {
  const out = redactErrorDetail('{"error":"invalid_grant","error_description":"Invalid or unknown refresh token"}');
  assert.match(out, /invalid_grant/);
  assert.match(out, /Invalid or unknown refresh token/);
});
