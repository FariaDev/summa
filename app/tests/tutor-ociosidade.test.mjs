// @ts-check
/* Testes do desligamento ocioso do motor do tutor (`tutor-ociosidade.mjs`):
   hiberna após prazo sem uso, jamais desliga com turno/permissão/lateral/tarefa
   ativa, cancela se chegar atividade no meio do desligamento, serializa a
   religação e evita sondagem HTTP repetida do medidor de contexto parado. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {TUTOR_PRAZO_OCIOSO_MS, criarOciosidadeTutor} from '../casca-real/tutor-ociosidade.mjs';

const esperar = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

test('prazo padrão nomeado é de 10 minutos (600 s)', () => {
  assert.equal(TUTOR_PRAZO_OCIOSO_MS, 10 * 60 * 1000);
});

test('desliga o motor após o prazo ocioso, grava estado antes e acorda limpo na próxima mensagem', async () => {
  let relogio = 1000;
  let subida = true;
  /** @type {string[]} */
  const passos = [];

  const ctrl = criarOciosidadeTutor({
    prazoOciosoMs: 30,
    agora: () => relogio,
    ponteSubida: () => subida,
    estaOcupadoLocal: () => false,
    gravarEstado: async () => { passos.push('gravar'); },
    pararPonteSeOciosa: async (minMs) => {
      passos.push(`parar:${minMs}`);
      return true;
    },
    aoDormir: () => {
      subida = false;
      passos.push('dormir');
    },
  });

  ctrl.aoSubir();
  assert.equal(ctrl.dormindo(), false);

  /* Antes do prazo vencer, não desliga. */
  relogio += 20;
  assert.equal(await ctrl.tentarDormir(), false);
  assert.deepEqual(passos, []);

  /* Vencido o prazo, grava estado, para no Rust e entra em modo dormindo. */
  relogio += 20;
  assert.equal(await ctrl.tentarDormir(), true);
  assert.equal(ctrl.dormindo(), true);
  assert.equal(subida, false);
  assert.deepEqual(passos, ['gravar', 'parar:30', 'dormir']);

  /* Religação na próxima mensagem sai de dormindo sem erro. */
  subida = true;
  ctrl.aoSubir();
  assert.equal(ctrl.dormindo(), false);
  ctrl.encerrar();
});

test('jamais desliga com resposta em curso, permissão pendente, lateral ativa, tarefa de fundo ou recusa do Rust', async () => {
  let relogio = 0;
  let ocupadoLocal = true;
  let ocupadoRemoto = false;
  let rustAceita = true;
  let paradas = 0;

  const ctrl = criarOciosidadeTutor({
    prazoOciosoMs: 25,
    agora: () => relogio,
    ponteSubida: () => true,
    estaOcupadoLocal: () => ocupadoLocal,
    estaOcupadoRemoto: async () => ocupadoRemoto,
    gravarEstado: async () => {},
    pararPonteSeOciosa: async () => {
      if (!rustAceita) return false;
      paradas += 1;
      return true;
    },
    aoDormir: () => {},
  });

  ctrl.aoSubir();
  relogio += 100;

  /* 1) Ocupado local (turno, permissão/pergunta pendente, livro, tarefa de fundo, OAuth). */
  assert.equal(await ctrl.tentarDormir(), false);
  assert.equal(paradas, 0);
  assert.equal(ctrl.dormindo(), false);

  /* 2) Conversa à parte solta ocupada. */
  ocupadoLocal = false;
  ocupadoRemoto = true;
  assert.equal(await ctrl.tentarDormir(), false);
  assert.equal(paradas, 0);
  assert.equal(ctrl.dormindo(), false);

  /* 3) Rust recusa atomicamente (outra janela falou há pouco ou abriu turno). */
  ocupadoRemoto = false;
  rustAceita = false;
  assert.equal(await ctrl.tentarDormir(), false);
  assert.equal(paradas, 0);
  assert.equal(ctrl.dormindo(), false);

  /* 4) Tudo realmente livre: agora hiberna. */
  rustAceita = true;
  assert.equal(await ctrl.tentarDormir(), true);
  assert.equal(paradas, 1);
  assert.equal(ctrl.dormindo(), true);
  ctrl.encerrar();
});

test('atividade que chega durante a checagem assíncrona cancela a hibernação', async () => {
  let relogio = 0;
  let paradas = 0;
  /** @type {(() => void) | null} */
  let liberarRemoto = null;

  const ctrl = criarOciosidadeTutor({
    prazoOciosoMs: 20,
    agora: () => relogio,
    ponteSubida: () => true,
    estaOcupadoLocal: () => false,
    estaOcupadoRemoto: () => new Promise((r) => { liberarRemoto = () => r(false); }),
    gravarEstado: async () => {},
    pararPonteSeOciosa: async () => { paradas += 1; return true; },
    aoDormir: () => {},
  });

  ctrl.aoSubir();
  relogio += 50;
  const tentativa = ctrl.tentarDormir();
  await esperar(5);
  assert.equal(ctrl.desligando(), true);

  /* Usuário envia mensagem enquanto a principal consultava a janela lateral. */
  ctrl.marcarAtividade();
  liberarRemoto?.();
  assert.equal(await tentativa, false);
  assert.equal(paradas, 0);
  assert.equal(ctrl.dormindo(), false);
  ctrl.encerrar();
});

test('aguardarDesligamento serializa a religação quando a parada já estava no Rust', async () => {
  let relogio = 0;
  let subida = true;
  /** @type {string[]} */
  const ordem = [];
  /** @type {(() => void) | null} */
  let concluirParada = null;

  const ctrl = criarOciosidadeTutor({
    prazoOciosoMs: 20,
    agora: () => relogio,
    ponteSubida: () => subida,
    estaOcupadoLocal: () => false,
    gravarEstado: async () => {},
    pararPonteSeOciosa: () => new Promise((r) => {
      ordem.push('parar-inicio');
      concluirParada = () => { ordem.push('parar-fim'); r(true); };
    }),
    aoDormir: () => { subida = false; ordem.push('ao-dormir'); },
  });

  ctrl.aoSubir();
  relogio += 50;
  const dormindo = ctrl.tentarDormir();
  await esperar(5);

  /* Acorda no meio da parada: garante que `subir` só rode depois de `parar` terminar. */
  const acordar = (async () => {
    await ctrl.aguardarDesligamento();
    ordem.push('subir');
    subida = true;
    ctrl.aoSubir();
  })();

  await esperar(5);
  assert.deepEqual(ordem, ['parar-inicio']);
  concluirParada?.();
  await Promise.all([dormindo, acordar]);
  assert.deepEqual(ordem, ['parar-inicio', 'parar-fim', 'ao-dormir', 'subir']);
  assert.equal(ctrl.dormindo(), false);
  ctrl.encerrar();
});

test('temporizador automático hiberna sozinho depois do prazo e para manual cancela o timer', async () => {
  let paradas = 0;
  let subida = true;
  const ctrl = criarOciosidadeTutor({
    prazoOciosoMs: 35,
    ponteSubida: () => subida,
    estaOcupadoLocal: () => false,
    gravarEstado: async () => {},
    pararPonteSeOciosa: async () => { paradas += 1; return true; },
    aoDormir: () => { subida = false; },
  });

  ctrl.aoSubir();
  ctrl.aoPararManual();
  subida = false;
  await esperar(60);
  assert.equal(paradas, 0, 'parada manual cancelou o temporizador');
  assert.equal(ctrl.dormindo(), false);

  subida = true;
  ctrl.aoSubir();
  await esperar(75);
  assert.equal(paradas, 1, 'temporizador automático hibernou o motor ocioso');
  assert.equal(ctrl.dormindo(), true);
  ctrl.encerrar();
});
