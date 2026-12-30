// @ts-check
/* B.10: as pontes da casca final sobre fakes — o atualizador de produção
   (check/apply/resultado/progresso no formato fiel do painel do Sobre, com
   o evento de disponível do boot), `onCaptureAvailability` no init,
   `onSaveFlush` descarregando antes de fechar, o watchdog `onDeskSaveStuck`
   após 3 falhas de save e o passo puro da rolagem do leitor (B.2 nº 7). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {proximoPassoRolagem} from '../casca-real/apoio-shim.mjs';

/** @type {Array<[string, any]>} */
const comandos = [];
/** @type {Record<string, (evento: any) => void>} */
const escutas = {};
let verificarResposta = {disponivel: false, versao: null, notas: null, versaoAtual: '0.1.0'};
let instalarFalha = null;
let reiniciarFalha = 'reiniciar_atualizacao: recebido pedido; esperado instalação concluída aguardando reinício.';
let gravarFalha = false;
let resultadoGuardado = null;
let progressoGuardado = null;

globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
globalThis.__TAURI__ = {
  event: {
    listen: async (/** @type {string} */ canal, /** @type {(evento: any) => void} */ tratar) => {
      escutas[canal] = tratar;
      return () => {};
    },
  },
};
globalThis.__TAURI_INTERNALS__ = {
  invoke: async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-teste-b10', estadoJson: null, pdf: null, medir: false,
        tutorFake: false, tutorBinario: '', capturarDisponivel: true,
        atualizadorDisponivel: true, atualizadorCheck: true, rolarCasca: false,
      };
    }
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_menu_atualizar') return 6;
    if (comando === 'casca_gravar_estado') {
      if (gravarFalha) throw new Error('disco cheio de mentira');
      return undefined;
    }
    if (comando === 'verificar_atualizacao') return verificarResposta;
    if (comando === 'instalar_atualizacao') {
      if (instalarFalha) throw new Error(instalarFalha);
      return '0.1.1';
    }
    if (comando === 'reiniciar_atualizacao') {
      if (reiniciarFalha) throw new Error(reiniciarFalha);
      return undefined;
    }
    if (comando === 'atualizador_resultado') return resultadoGuardado;
    if (comando === 'atualizador_progresso') return progressoGuardado;
    if (comando === 'emitir_evento') return undefined;
    return undefined;
  },
};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('rolagem: o passo anda 0,9 tela e para no fim', () => {
  const meio = {scrollTop: 0, scrollHeight: 1000, clientHeight: 400};
  assert.equal(proximoPassoRolagem(meio), 360);
  assert.equal(proximoPassoRolagem({scrollTop: 500, scrollHeight: 1000, clientHeight: 400}), 600);
  assert.equal(proximoPassoRolagem({scrollTop: 600, scrollHeight: 1000, clientHeight: 400}), null);
  assert.equal(proximoPassoRolagem({scrollTop: 0, scrollHeight: 300, clientHeight: 400}), null);
});

test('init dispara onCaptureAvailability real e o check do boot avisa a atualização', async () => {
  verificarResposta = {disponivel: true, versao: '0.1.1', notas: 'notas', versaoAtual: '0.1.0'};
  /** @type {Array<any>} */
  const capturas = [];
  /** @type {Array<any>} */
  const updates = [];
  desk.onCaptureAvailability((/** @type {any} */ dado) => capturas.push(dado));
  desk.onUpdateAvailable((/** @type {any} */ dado) => updates.push(dado));
  await desk.init();
  await new Promise((resolver) => setTimeout(resolver, 30));
  /* Tutor desligado neste fake (sem fake nem binário): a fiel nasce com o
     Conferir disponível pela captura do SO — `captureAvailable() =
     windowCaptureAvailable() || ambitusLinked()` (`desk/src/boot-host.mts:239,244`),
     independente do tutor ligado. */
  assert.ok(capturas.some((d) => d.captureAvailable === true && d.windowCaptureAvailable === true && d.ambitusLinked === false));
  assert.ok(updates.some((d) => d.version === '0.1.1' && d.status === 'update'));
});

test('updateCheck mapeia o resultado do Rust para o formato do painel fiel', async () => {
  verificarResposta = {disponivel: true, versao: '0.2.0', notas: null, versaoAtual: '0.1.0'};
  const comUpdate = await desk.updateCheck();
  assert.equal(comUpdate.status, 'update');
  assert.equal(comUpdate.version, '0.2.0');
  assert.equal(comUpdate.current, '0.1.0');
  verificarResposta = {disponivel: false, versao: null, notas: null, versaoAtual: '0.1.0'};
  const semUpdate = await desk.updateCheck();
  assert.equal(semUpdate.status, 'current');
  assert.equal(semUpdate.current, '0.1.0');
});

test('updateApply devolve {ok} fiel nos dois caminhos', async () => {
  instalarFalha = null;
  /* Sucesso volta staged ({ready, version}) como o host fiel: sem isso
     o painel dispara o toast "Atualizando para v" com a versão vazia. */
  assert.deepEqual(await desk.updateApply(), {ok: true, ready: true, version: '0.1.1'});
  instalarFalha = 'instalação recusados: assinatura inválida';
  const falhou = await desk.updateApply();
  assert.equal(falhou.ok, false);
  assert.match(falhou.reason, /assinatura/);
  instalarFalha = null;
});

test('updateResult e updateProgressState repassam o guardado no Rust', async () => {
  resultadoGuardado = {status: 'failed', version: '0.2.0', reason: 'rede'};
  progressoGuardado = {status: 'downloading', version: '0.2.0', received: 10, declared: 100};
  assert.equal((await desk.updateResult()).status, 'failed');
  assert.equal((await desk.updateProgressState()).received, 10);
});

test('updateCancel recusa nomeado em vez de fingir cancelamento', async () => {
  await assert.rejects(desk.updateCancel(), /Não dá para cancelar/);
});

test('updateRestart sem instalação pronta recusa pelo nome fiel', async () => {
  reiniciarFalha = 'reiniciar_atualizacao: recebido pedido; esperado instalação concluída aguardando reinício.';
  await assert.rejects(desk.updateRestart(), /Não há uma instalação interrompida para retomar\./);
});

test('updateRestart com versão pronta chama o comando que reinicia', async () => {
  reiniciarFalha = null;
  const antes = comandos.length;
  await desk.updateRestart();
  assert.ok(comandos.slice(antes).some(([c]) => c === 'reiniciar_atualizacao'));
  reiniciarFalha = 'reiniciar_atualizacao: recebido pedido; esperado instalação concluída aguardando reinício.';
});

test('onUpdateProgress recebe o evento casca-update-progress do Rust', () => {
  /** @type {Array<any>} */
  const recebidos = [];
  desk.onUpdateProgress((/** @type {any} */ dado) => recebidos.push(dado));
  assert.equal(typeof escutas['casca-update-progress'], 'function');
  escutas['casca-update-progress']({payload: {status: 'downloading', version: '0.2.0', received: 5}});
  assert.deepEqual(recebidos, [{status: 'downloading', version: '0.2.0', received: 5}]);
});

test('onSaveFlush descarrega os ouvintes e só então manda fechar', async () => {
  let descarregou = 0;
  desk.onSaveFlush(async () => { descarregou += 1; });
  assert.equal(typeof escutas['casca-save-flush'], 'function');
  const antes = comandos.length;
  escutas['casca-save-flush']({payload: undefined});
  await new Promise((resolver) => setTimeout(resolver, 30));
  assert.equal(descarregou, 1);
  assert.ok(comandos.slice(antes).some(([c]) => c === 'casca_fechar_janela'));
});

test('watchdog de save avisa onDeskSaveStuck após 3 falhas e limpa ao salvar', async () => {
  /** @type {Array<any>} */
  const avisos = [];
  desk.onDeskSaveStuck((/** @type {any} */ dado) => avisos.push(dado));
  gravarFalha = true;
  await desk.save({});
  await desk.save({});
  assert.deepEqual(avisos, []);
  await desk.save({});
  assert.deepEqual(avisos, [true]);
  gravarFalha = false;
  await desk.save({});
  assert.deepEqual(avisos, [true, false]);
});
