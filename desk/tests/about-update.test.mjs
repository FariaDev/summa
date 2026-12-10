/* #160: o resultado persistido de clone sujo vira o caso novo do Sobre —
   "nada foi atualizado" com a contagem, nunca o texto de "a versão anterior
   voltou". O caminho de quem já lê `recovered` fica igual. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installDom} from './dom-shim.mjs';
import {message} from '../src/i18n.mjs';
import {formatDate,t} from '../src/ui-text.mjs';
import {fakeAboutUpdate} from './fake-about-update.mjs';

installDom();
const {resultStateOf, updateStateOf, refreshMesaUpdate, aboutHandlers} = await import('../src/about-update.mjs');
const {updateProgressLabels} = await import('../src/update-progress-ui.mjs');
const {renderAboutUpdate} = await import('../src/dialogs.mjs');
const {setInstallerSwitchSuppressed} = await import('../src/installer-switch.mjs');

function renderedText(node){
  return [node.textContent,...node.children.map(renderedText)].join(' ');
}

function renderedNodes(node){return [node,...node.children.flatMap(renderedNodes)];}

test('falhas de rede e assinatura mostram só o motivo curto e a garantia',()=>{
 const progress={status:'failed',version:'1.4.4',received:36e6,declared:137e6};
 const box=document.querySelector('#about-update');
 box.replaceChildren=function(...children){this.children=children;};
 for(const [key,expected] of [
  ['update.failureConnection','A conexão caiu em 36 de 137 MB.'],
  ['update.failureSignature','A assinatura da atualização não confere.'],
 ]){
  const {failure}=updateProgressLabels({...progress,reason:message(key)},0);
  renderAboutUpdate({$:'UpdateTransferFailed',reason:failure},aboutHandlers);
  assert.equal(renderedText(box).replace(/\s+/g,' ').trim(),
   `! Atualização não concluída · ${expected} Nada foi trocado. Tentar de novo`);
 }
});

test('refresh automático conserva recuperação e botão explícito permite tentar de novo', async () => {
 for(const status of ['recovered','failed']){
  const fake=fakeAboutUpdate({status,version:'1.3.3',reason:'erro salvo',fresh:true});
  Object.assign(window.desk,fake.desk);
  const box=document.querySelector('#about-update');
  box.replaceChildren=function(...children){this.children=children;};
  await refreshMesaUpdate(false);
  assert.match(renderedText(box),/erro salvo/);
  assert.equal(fake.checks.length,0);
  assert.ok(renderedNodes(box).some(node=>node.getAttribute('id')==='update-check'));
  await aboutHandlers.CheckUpdate();
  assert.deepEqual(fake.checks,[{manual:true}]);
  assert.doesNotMatch(renderedText(box),/erro salvo/);
  assert.match(renderedText(box),/1.3.3/);
 }
});

test('refresh automático com recuperação antiga, sem resultado ou com sucesso mantém a checagem normal', async () => {
  for(const result of [null,{status:'applied',version:'1.3.3'},
    {status:'recovered',reason:'erro antigo',fresh:false},
    {status:'recovered',reason:'cache antigo sem flag'}]){
    const fake=fakeAboutUpdate(result);
    Object.assign(window.desk,fake.desk);
    await refreshMesaUpdate(false);
    assert.deepEqual(fake.checks,[{manual:false}]);
  }
});

test('a primeira abertura da versão instalada conserva o resultado e as notas',async()=>{
 const fake=fakeAboutUpdate({status:'applied',version:'1.4.4',url:'https://example.com/release',fresh:true});
 Object.assign(window.desk,fake.desk);
 const box=document.querySelector('#about-update');
 await refreshMesaUpdate(false);
 assert.match(renderedText(box),/Atualizada para v1\.4\.4/);
 assert.ok(renderedNodes(box).some(node=>node.getAttribute('id')==='update-notes'));
 assert.equal(fake.checks.length,0);
});

test('#160: clone sujo recusado vira UpdateDirtyClone com a contagem', () => {
  assert.deepEqual(
    resultStateOf({status: 'refused', reason: 'dirty-clone', files: 3, mode: 'git', version: '0.4.1'}),
    {$: 'UpdateDirtyClone', files: '3'},
  );
});

test('#160: resultado recuperado continua no caso antigo', () => {
  assert.deepEqual(
    resultStateOf({status: 'recovered', version: '0.4.1', reason: 'npm ci morreu'}),
    {$: 'UpdateRecovered', version: '0.4.1', reason: 'npm ci morreu'},
  );
});

test('falha persistida do AppImage mostra a versão recuperada e o motivo', () => {
  assert.deepEqual(
    resultStateOf({status: 'failed', version: '1.3.4', reason: 'startup failed'}),
    {$: 'UpdateRecovered', version: '1.3.4', reason: 'startup failed'},
  );
});

test('resultado recuperado traduz o motivo marcado antes de chegar à view', () => {
  for (const status of ['recovered', 'failed']) {
   for (const key of ['err.update.dmgStillOpen', 'err.update.installerFailed', 'err.update.appImageFailed']) {
    assert.deepEqual(
      resultStateOf({status, version: '1.3.3', reason: message(key)}),
      {$: 'UpdateRecovered', version: '1.3.3', reason: t(key)},
    );
   }
  }
  assert.equal(resultStateOf({status: 'recovered'}).reason, '');
});

/* #21: a checagem marca a instalação vinda do repositório antigo; o Sobre
   mostra o aviso de reinstalar no lugar do botão que recusaria. */
test('#21: versão nova em instalação do repositório antigo vira UpdateLegacyOrigin', () => {
  assert.deepEqual(
    updateStateOf({status: 'legacy-origin', version: '1.3.0'}),
    {$: 'UpdateLegacyOrigin'},
  );
});

test('#21: o painel troca a ação de atualizar pelo aviso ao detectar origem legada', () => {
 updateStateOf({status:'update',version:'1.3.0'});
 assert.equal(document.querySelector('#update-panel-start').hidden,false);
 updateStateOf({status:'legacy-origin',version:'1.3.0'});
 assert.equal(document.querySelector('#update-panel-start').hidden,true);
 assert.match(document.querySelector('#update-panel-status').textContent,/mesa-de-estudos/);
 assert.equal(document.querySelector('#update-panel-about').hidden,false);
});

test('#21: versão nova em instalação normal continua UpdateReady', () => {
  assert.deepEqual(
    updateStateOf({status: 'update', version: '1.3.0', notes: '', url: ''}),
    {$: 'UpdateReady', version: '1.3.0', notes: '', url: ''},
  );
});

/* #598: limite da API tem frase própria com o horário de nova tentativa; nada
   de "HTTP 403" no Sobre. Sem o reset, cai na falha genérica de antes. */
test('#598: limite da API vira UpdateRateLimited com hora, sem HTTP cru', () => {
  const resetAt = Date.now() + 60 * 60 * 1000;
  const state = updateStateOf({status: 'error', error: 'rate-limited', rateLimited: true, retryAt: resetAt});
  assert.deepEqual(state, {$: 'UpdateRateLimited', time: formatDate(new Date(resetAt), {hour: 'numeric', minute: '2-digit'})});
  const box = document.querySelector('#about-update');
  renderAboutUpdate(state, aboutHandlers);
  const text = renderedText(box).replace(/\s+/g, ' ').trim();
  assert.match(text, /O GitHub limitou as consultas agora\./);
  assert.match(text, /Tente de novo às /);
  assert.doesNotMatch(text, /HTTP|403/);
  assert.deepEqual(updateStateOf({status: 'error', error: 'HTTP 403'}), {$: 'UpdateFailed'}, 'sem o reset a falha continua genérica');
  assert.deepEqual(
    updateStateOf({status: 'error', error: 'rate-limited', rateLimited: true, retryAt: Date.now() - 1000}),
    {$: 'UpdateFailed'},
    'hora de reset no passado não aparece; cai na frase genérica',
  );
});

/* Troca para o instalador (#872): com a Mesa "Atualizada.", a faixa some e a
   checagem nem consulta o host; qualquer outro resultado libera a oferta de
   novo na mesma checagem, sem esperar reabrir o diálogo. */
test('checar atualizada esconde a troca; outro resultado a repinta na hora', async () => {
  const row = document.querySelector('#about-installer-switch');
  const fakeCheck = (result) => {
    const calls = {check: 0, target: 0};
    Object.assign(window.desk, {
      updateResult: async () => null,
      updateOrigin: async () => ({kind: 'normal'}),
      updateCheck: async () => { calls.check += 1; return result; },
      updateSwitchTarget: async () => { calls.target += 1; return 'appimage'; },
    });
    return calls;
  };

  row.hidden = false;
  updateStateOf({status: 'current', current: '1.5.2'});
  assert.equal(row.hidden, true, '"Atualizada." esconde a troca na hora');

  const atual = fakeCheck({status: 'current', current: '1.5.2'});
  row.hidden = false;
  await refreshMesaUpdate(false);
  assert.equal(atual.check, 1);
  assert.equal(atual.target, 0, 'atualizada: nem consulta o formato da troca');
  assert.equal(row.hidden, true);

  const nova = fakeCheck({status: 'update', version: '1.3.3'});
  await refreshMesaUpdate(false);
  assert.equal(nova.target, 1, 'outro resultado libera a oferta na mesma checagem');
  assert.equal(row.hidden, false, 'a faixa volta com o formato válido');

  setInstallerSwitchSuppressed(false);
});
