// @ts-check
/* Regressão da identidade das ferramentas do SSE: ids não-string nunca viram
   "[object Object]"; o nome vem de `input.started` ou da parte `tool` da
   1.5.3 (`opencode-events.cjs:271`) para o `tool.called` sem nome casar o
   hash da chamada MCP (`opencode-activity-calls.cjs:39-68`). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {observarFerramentaTutorSse} from '../casca-real/tutor-sse-ferramentas.mjs';

function observadorDeProva() {
  /** @type {Map<string, string>} */
  const nomes = new Map();
  /** @type {Array<{nome: string, entrada: Record<string, unknown>, id: string}>} */
  const chamadas = [];
  return {
    nomes,
    chamadas,
    observar: (/** @type {unknown} */ quadro) => observarFerramentaTutorSse(
      quadro,
      nomes,
      (nome, entrada, id) => chamadas.push({nome, entrada, id}),
    ),
  };
}

test('id não-string de input.started/tool.called é ignorado, nunca stringificado', () => {
  const prova = observadorDeProva();
  const idObjeto = {id: 'call_objeto'};
  prova.observar({type: 'session.tool.input.started', data: {id: idObjeto, name: 'mesa_criar_peca'}});
  prova.observar({type: 'session.tool.called', data: {id: idObjeto, input: {titulo: 'x'}}});
  prova.observar({type: 'session.tool.input.started', data: {id: 0, callID: 'call_nao_vale', name: 'mesa_criar_peca'}});
  assert.equal(prova.nomes.size, 0, 'nenhuma chave "[object Object]" entra no mapa');
  assert.deepEqual(prova.chamadas, [], 'a chamada sem id textual não é observada');
});

test('input.started + tool.called recompõem o nome e consomem a entrada', () => {
  const prova = observadorDeProva();
  prova.observar({type: 'session.tool.input.started', data: {id: 'call_1', name: 'mesa_criar_peca'}});
  assert.equal(prova.nomes.get('call_1'), 'mesa_criar_peca');
  prova.observar({type: 'session.tool.called', data: {id: 'call_1', input: {titulo: 'Busca'}}});
  assert.deepEqual(prova.chamadas, [{nome: 'mesa_criar_peca', entrada: {titulo: 'Busca'}, id: 'call_1'}]);
  assert.equal(prova.nomes.has('call_1'), false, 'o par consumido sai da memória');
});

test('message.part.updated/delta de type tool alimentam a mesma memória da 1.5.3', () => {
  const prova = observadorDeProva();
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_2', tool: 'mesa_criar_atividade'}}});
  prova.observar({type: 'session.tool.called', data: {id: 'call_2', input: {title: 'Contador'}}});
  prova.observar({type: 'message.part.delta', data: {type: 'tool', callID: 'call_3', tool: 'mesa_criar_peca'}});
  prova.observar({type: 'session.tool.called', data: {id: 'call_3', input: {titulo: 'Busca'}}});
  prova.observar({type: 'message.part.updated', data: {part: {type: 'text', id: 'call_fora', tool: 'mesa_criar_peca'}}});
  assert.deepEqual(prova.chamadas, [
    {nome: 'mesa_criar_atividade', entrada: {title: 'Contador'}, id: 'call_2'},
    {nome: 'mesa_criar_peca', entrada: {titulo: 'Busca'}, id: 'call_3'},
  ]);
  assert.equal(prova.nomes.has('call_fora'), false, 'parte de texto não entra no mapa de ferramentas');
});

test('delta sem tool/name preserva o nome real e o terminal consome o id', () => {
  const prova = observadorDeProva();
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_preserva', tool: 'mesa_criar_peca'}}});
  assert.equal(prova.nomes.get('call_preserva'), 'mesa_criar_peca');
  prova.observar({type: 'message.part.delta', data: {type: 'tool', id: 'call_preserva', state: {status: 'running', input: {titulo: 'Busca'}}}});
  assert.equal(prova.nomes.get('call_preserva'), 'mesa_criar_peca', 'delta sem nome não sobrescreve com tool');
  assert.deepEqual(prova.chamadas, [{nome: 'mesa_criar_peca', entrada: {titulo: 'Busca'}, id: 'call_preserva'}]);
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_preserva', state: {status: 'completed'}}}});
  assert.equal(prova.nomes.has('call_preserva'), false, 'completed limpa a memória');
  assert.equal(prova.chamadas.length, 1, 'terminal não dispara uma segunda chamada');
});

test('parte running/pending dispara aoChamada com state.input antes de parte.input', () => {
  const prova = observadorDeProva();
  prova.observar({type: 'message.part.updated', data: {part: {
    type: 'tool', id: 'call_running', tool: 'mesa_criar_peca',
    input: {titulo: 'da parte'}, state: {status: 'running', input: {titulo: 'do estado'}},
  }}});
  prova.observar({type: 'message.part.delta', data: {
    type: 'tool', callID: 'call_pending', tool: 'mesa_criar_atividade',
    input: {title: 'da parte'}, state: {status: 'pending'},
  }});
  assert.deepEqual(prova.chamadas, [
    {nome: 'mesa_criar_peca', entrada: {titulo: 'do estado'}, id: 'call_running'},
    {nome: 'mesa_criar_atividade', entrada: {title: 'da parte'}, id: 'call_pending'},
  ]);
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_running', state: {status: 'error'}}}});
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_pending', state: {status: 'completed'}}}});
  assert.equal(prova.nomes.has('call_running'), false, 'error limpa a memória');
  assert.equal(prova.nomes.has('call_pending'), false, 'completed limpa a memória');
});

test('message.part running e session.tool.called do mesmo id avisam uma vez só', () => {
  const prova = observadorDeProva();
  const entrada = {titulo: 'Busca'};
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_duplo', tool: 'mesa_criar_peca', state: {status: 'running', input: entrada}}}});
  prova.observar({type: 'session.tool.called', data: {id: 'call_duplo', input: entrada}});
  assert.deepEqual(prova.chamadas, [{nome: 'mesa_criar_peca', entrada, id: 'call_duplo'}]);
});

test('id acima de 160 é ignorado; o limite exato continua valendo', () => {
  const prova = observadorDeProva();
  const longo = 'x'.repeat(161);
  prova.observar({type: 'session.tool.input.started', data: {id: longo, name: 'mesa_criar_peca'}});
  prova.observar({type: 'session.tool.called', data: {id: longo, input: {titulo: 'x'}}});
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: longo, tool: 'mesa_criar_peca'}}});
  assert.equal(prova.nomes.size, 0);
  assert.deepEqual(prova.chamadas, []);
  const noTeto = 'y'.repeat(160);
  prova.observar({type: 'session.tool.input.started', data: {id: noTeto, name: 'mesa_criar_peca'}});
  assert.equal(prova.nomes.get(noTeto), 'mesa_criar_peca');
});

test('nome acima de 128 é ignorado sem descartar id válido nem nome anterior', () => {
  const prova = observadorDeProva();
  const nomeLongo = 'n'.repeat(129);
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_nome', tool: 'mesa_criar_peca'}}});
  prova.observar({type: 'message.part.delta', data: {type: 'tool', id: 'call_nome', tool: nomeLongo}});
  assert.equal(prova.nomes.get('call_nome'), 'mesa_criar_peca', 'nome fora do teto não substitui o real');

  prova.observar({type: 'session.tool.input.started', data: {id: 'call_sem_nome', name: nomeLongo}});
  assert.equal(prova.nomes.get('call_sem_nome'), 'tool', 'id válido segue o fallback já existente, sem reter o nome longo');
  prova.observar({type: 'session.tool.input.started', data: {id: 'call_teto', name: `m${'n'.repeat(127)}`}});
  assert.equal(prova.nomes.get('call_teto'), `m${'n'.repeat(127)}`, 'o limite exato de 128 continua aceito');
});

test('quadro pending incompleto não engole nome real nem input do quadro seguinte', () => {
  const prova = observadorDeProva();
  const entrada = {titulo: 'Reta'};
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_up', state: {status: 'pending'}}}});
  prova.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_up', tool: 'mesa_criar_peca', state: {status: 'running', input: entrada}}}});
  prova.observar({type: 'session.tool.called', data: {id: 'call_up', input: entrada}});
  assert.deepEqual(prova.chamadas, [
    {nome: 'tool', entrada: {}, id: 'call_up'},
    {nome: 'mesa_criar_peca', entrada, id: 'call_up'},
  ]);

  const soEntrada = observadorDeProva();
  soEntrada.observar({type: 'message.part.updated', data: {part: {type: 'tool', id: 'call_in', tool: 'mesa_criar_peca', state: {status: 'pending'}}}});
  soEntrada.observar({type: 'session.tool.called', data: {id: 'call_in', input: entrada}});
  soEntrada.observar({type: 'session.tool.called', data: {id: 'call_in', input: entrada}});
  assert.deepEqual(soEntrada.chamadas, [
    {nome: 'mesa_criar_peca', entrada: {}, id: 'call_in'},
    {nome: 'mesa_criar_peca', entrada, id: 'call_in'},
  ]);
});
