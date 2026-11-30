import test from 'node:test';
import assert from 'node:assert/strict';
import {LIMITE_AVISOS_COMUNS, PEDIDOS_PECAS, julgarPeca, literaisNoRoteiro, tabelaBanco} from './pecas-bench.mjs';

const peca = roteiro => ({peca: {titulo: 'Busca', roteiro}});
const aviso = (codigo, bloqueante = false) => ({codigo, bloqueante});

test('pecas-bench: os seis pedidos da §9, com ids únicos e o vago por último', () => {
  assert.equal(PEDIDOS_PECAS.length, 6);
  assert.equal(new Set(PEDIDOS_PECAS.map(p => p.id)).size, 6);
  assert.equal(PEDIDOS_PECAS.at(-1).texto, 'me mostra recursão');
});

test('literaisNoRoteiro: acha cor hex, px e rgb/hsl sem repetir', () => {
  const roteiro = 'k => { k.nota("#ff0000"); k.nota("#ff0000"); k.nota("12px"); k.nota("rgba(0,0,0,.5)"); k.nota("hsl(1,2%,3%)"); }';
  assert.deepEqual(literaisNoRoteiro(roteiro), ['#ff0000', '12px', 'rgba(', 'hsl(']);
});

test('literaisNoRoteiro: roteiro limpo, passo "#3" e texto com "px" no meio não contam', () => {
  assert.deepEqual(literaisNoRoteiro('k => { k.linha(1, "passo #3: expx"); v.marcar(0, "achado"); }'), []);
  assert.deepEqual(literaisNoRoteiro(undefined), []);
});

test('julgarPeca: peça limpa com até dois avisos comuns passa', () => {
  const veredito = julgarPeca({spec: peca('k => k.linha(1, "a")'), review: {avisos: [aviso('notaLonga'), aviso('vetorLongo')]}});
  assert.deepEqual(veredito, {ok: true, falhas: [], bloqueantes: [], comuns: ['notaLonga', 'vetorLongo'], literais: []});
});

test('julgarPeca: aviso bloqueante, avisos demais e literal reprovam juntos', () => {
  const avisos = [aviso('naoDeterminista', true), ...Array.from({length: LIMITE_AVISOS_COMUNS + 1}, (_, n) => aviso(`comum${n}`))];
  const veredito = julgarPeca({spec: peca('k => k.nota("#abc")'), review: {avisos}});
  assert.equal(veredito.ok, false);
  assert.deepEqual(veredito.falhas, [
    'aviso bloqueante: naoDeterminista',
    '3 avisos comuns (limite 2): comum0, comum1, comum2',
    'literal no roteiro: #abc',
  ]);
});

test('julgarPeca: sem peça publicada ou com a ver_peca quebrada, reprova com o motivo', () => {
  assert.match(julgarPeca({spec: {html: '<p>oi</p>'}, review: null}).falhas[0], /sem peça publicada/);
  assert.deepEqual(julgarPeca({spec: peca('k => 1'), review: null, erro: 'gravação divergiu'}).falhas, ['ver_peca falhou: gravação divergiu']);
  assert.deepEqual(julgarPeca({spec: peca('k => 1'), review: null}).falhas, ['ver_peca falhou: sem resultado']);
});

test('tabelaBanco: uma linha por motor e pedido, com avisos e motivo da falha', () => {
  const ok = julgarPeca({spec: peca('k => 1'), review: {avisos: [aviso('notaLonga')]}});
  const falha = julgarPeca({spec: null, review: null});
  assert.equal(tabelaBanco([
    {motor: 'claude', pedido: 'busca-binaria', passos: 12, veredito: ok},
    {motor: 'opencode', pedido: 'recursao', passos: null, veredito: falha},
  ]), [
    '| motor | pedido | passos | avisos | resultado |',
    '|---|---|---|---|---|',
    '| claude | busca-binaria | 12 | notaLonga | passa |',
    '| opencode | recursao | — | — | falha: sem peça publicada (o tutor não chamou criar_peca ou o esquema recusou) |',
  ].join('\n'));
});
