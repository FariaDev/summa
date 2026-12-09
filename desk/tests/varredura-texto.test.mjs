/* Varredura de textos da interface: as frases trocadas por jargão ou nome
   inconsistente ganham asserção aqui, nos dois idiomas. As telas de janela
   (free-models, model-picker, about-origin, tutor-contract) provam o texto na
   tela aberta; este arquivo sem Electron guarda o catálogo e o aviso do gráfico. */
import test from 'node:test';
import assert from 'node:assert/strict';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};
import {PlotError, describePlotError} from '../src/figures/plot-error.mjs';

/* As chaves claude.* ficam fora desta varredura: o motor Claude sai na #721. */
test('chat: sessão nova sem nome do programa e atividade com o próximo passo certo', () => {
  assert.equal(en['opencode.svc.noSteer'], 'This session cannot take a message mid-answer now. Use the queue.');
  assert.equal(ptBR['opencode.event.freeTier'], 'O OpenCode Zen recusou o modelo grátis nesta sessão. Comece uma sessão nova ou escolha um modelo da sua conta.');
  assert.equal(ptBR['opencode.session.missing'], 'A sessão não estava mais disponível; a Summa abriu outra com o mesmo histórico.');
  assert.equal(ptBR['err.opencode.wrongCourse'], 'Esta sessão não é desta matéria.');
  assert.equal(en['err.opencode.wrongCourse'], 'This session is not from this course.');
  /* O erro genérico fica sem "Tente de novo." no texto: o cartão já mostra o botão com esse nome. */
  assert.equal(ptBR['activity.error.generic'], 'A atividade encontrou um erro.');
  assert.equal(ptBR['activity.error.notPublished'], 'A atividade não foi publicada. Peça ao tutor para publicar de novo.');
});

test('entrar e modelos: serviço para a empresa, conta só para a conta da pessoa', () => {
  assert.equal(ptBR['modelPicker.onlyFree'], 'Só modelos grátis do {provider}. Entre em outro serviço.');
  assert.equal(en['modelPicker.oneProvider'], 'Only {provider} models. Sign in to another service.');
  assert.equal(ptBR['opencodeProviders.chooseProvider'], 'Escolha o serviço');
  assert.equal(en['opencodeProviders.others'], 'Another service (browser or API key)');
  assert.equal(ptBR['opencodeProviders.keyLead'], 'Cole a chave de API deste serviço. Ela fica guardada no OpenCode.');
  assert.equal(ptBR['firstrun.login.lead'], 'Para entrar com ChatGPT, Grok ou outro serviço, abra um terminal e rode');
  assert.equal(ptBR['firstrun.login.hint'], 'e escolha o serviço. A conta fica no OpenCode, não na Summa.');
  assert.match(ptBR['opencode.event.providerUnreachable'], /^Não foi possível falar com o serviço\./);
  /* Reconectar é a conta da pessoa: aqui conta fica. */
  assert.equal(ptBR['opencode.event.providerAuthNoProvider'], 'Reconecte a conta em Configurações → Pastas e programas e envie de novo.');
  assert.equal(ptBR['firstrun.tutor.pickOpenCodeTitle'], 'Escolha o OpenCode que você já instalou');
  assert.equal(ptBR['freeModels.done.openCode'], 'A chave foi guardada. Comece uma sessão nova para estudar.');
  assert.equal(ptBR['freeModels.done.start'], 'Começar sessão nova');
  assert.equal(en['freeModels.done.start'], 'Start a new session');
  for (const key of ['opencodeProviders.checking', 'opencodeProviders.keyRejected', 'opencodeProviders.unsupported',
                     'firstrun.login.lead', 'firstrun.login.hint']) {
    assert.doesNotMatch(ptBR[key], /provedor/i, `${key} voltou a dizer provedor`);
  }
});

test('leitura e anotações: o mesmo verbo do botão na frase, no erro e no aviso', () => {
  assert.equal(ptBR['annot.lead'], 'Salve um trecho, uma observação ou uma dúvida da página. O PDF não é alterado.');
  assert.equal(ptBR['annot.error.save'], 'Não foi possível salvar a anotação. Tente de novo.');
  assert.equal(en['annot.error.read'], "Couldn't read the annotations. Try again.");
  assert.equal(ptBR['attach.readFailed'], 'Não foi possível ler a imagem.');
  assert.equal(en['attach.readFailed'], "Couldn't read the image.");
  assert.equal(ptBR['err.note.write'], 'Não foi possível guardar a nota.');
  assert.equal(ptBR['layout.status.saveFail'], 'Não foi possível guardar o layout.');
  assert.equal(ptBR['ggb.bar.note'], 'Peça ao tutor para construir e conferir aqui.');
  assert.equal(en['ggb.bar.note'], 'Ask the tutor to build and check here.');
  assert.equal(en['err.resume.noCourse'], 'No active course to save the record in.');
});

test('configurações e backup: sem política de binários, Release solta ou vault em PT', () => {
  assert.equal(ptBR['backup.preview.noBinaries'], 'Esta versão foi feita sem os PDFs.');
  assert.equal(ptBR['about.origin.normal'], 'Versão oficial');
  assert.equal(ptBR['context.contract.origin.vault'], 'cofre');
  assert.equal(en['context.contract.origin.vault'], 'vault');
  assert.match(ptBR['phone.guide.body'], /enquanto esta janela ficar aberta/);
  assert.match(en['phone.guide.body'], /while this window stays open/);
  assert.doesNotMatch(ptBR['phone.guide.body'], /popover/);
});

test('gráfico: o aviso do plot diz gráfico, não cerca', () => {
  const erro = new PlotError('domain', {line: 2, received: 'x: abc', expected: '`x: mín..máx`'});
  assert.equal(describePlotError(erro, 'pt-BR').title, 'Não deu para desenhar o gráfico.');
  assert.equal(describePlotError(erro, 'pt-BR').fix, 'Corrija o gráfico e mande de novo.');
  assert.equal(describePlotError(erro, 'en').title, 'The chart could not be drawn.');
  assert.equal(describePlotError(erro, 'en').fix, 'Fix the chart and send it again.');
});
