// @ts-check
/* O botão "Instalar o OpenCode" pela janela inteira: aparece onde dá para
   instalar, mostra o avanço, liga o tutor sem reabrir o app e diz o que houve. */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {abrirApp, comandosExtras, emitir, encerrar} from './apoio-tutor-ferramentas.mjs';
import {parseMessage} from '../casca-real/src/i18n.mjs';
import {createAccountFlow} from '../casca-real/src/setup/setup-account.mjs';

after(() => encerrar());
const {desk} = await abrirApp('instalar-opencode');

test('oferece o botão só onde o instalador tem pacote', async () => {
  for (const sabe of [true, false]) {
    comandosExtras.casca_opencode_instalavel = () => sabe;
    assert.equal(await desk.openCodeInstallSupported(), sabe);
  }
});

test('dois cliques fazem uma instalação só, e o avanço chega à tela', async () => {
  let vezes = 0;
  /** @type {any[]} */ const avanco = [];
  desk.onOpenCodeInstallProgress((/** @type {any} */ p) => avanco.push(p));
  comandosExtras.casca_opencode_instalar = async () => {
    vezes += 1;
    emitir('casca-opencode-instalar', {phase: 'download', percent: 40});
    await new Promise((resolve) => setTimeout(resolve, 20));
    return {ok: true, binary: '/iso/runtime/opencode/2.4.6/bin/opencode', version: '2.4.6', code: '', chave: ''};
  };
  const [um, dois] = await Promise.all([desk.openCodeInstall(), desk.openCodeInstall()]);
  assert.equal(vezes, 1);
  assert.equal(um, dois);
  assert.deepEqual([um.ok, um.version], [true, '2.4.6']);
  assert.deepEqual(avanco, [{phase: 'download', percent: 40}]);
});

test('a primeira abertura mostra a falha do instalador e deixa tentar de novo', async () => {
  let tela = 'tutor';
  comandosExtras.casca_opencode_instalar = () => ({ok: false, binary: '', version: '', code: 'space', chave: 'err.opencode.install.place'});
  const falha = await desk.openCodeInstall();
  assert.deepEqual([falha.ok, falha.code, parseMessage(falha.message)?.key], [false, 'space', 'err.opencode.install.place']);
  const conta = createAccountFlow({
    desk, show: (t) => { tela = t; }, screen: () => tela, paint: () => {}, choose: () => {},
    relink: async () => {}, link: () => '', t: (k) => k, text: String, sleep: async () => {},
  });
  conta.setProgram({found: '', old: '', installable: true, platform: 'linux'});
  await conta.pick({id: 'free', name: 'OpenCode'});
  assert.equal(tela, 'installError');
});
