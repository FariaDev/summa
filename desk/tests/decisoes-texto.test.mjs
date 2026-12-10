/* Decisões da varredura (tokens/serviço/diagnósticos/subtítulos): as frases
   trocadas ganham asserção aqui, nos dois idiomas. Os claude.* ficam fora —
   o motor Claude sai na #721 e nenhuma chave dele é tocada. */
import test from 'node:test';
import assert from 'node:assert/strict';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};

test('medidor: porcentagem na tela; dica e aria com o número exato simples', () => {
  assert.equal(ptBR['context.usage'], 'Contexto: {n}% usado');
  assert.equal(en['context.usage'], 'Context: {n}% used');
  assert.equal(ptBR['meter.tip'], '{used} de {window} tokens');
  assert.equal(en['meter.tip'], '{used} of {window} tokens');
  assert.equal(ptBR['meter.aria'], '{used} de {window} tokens');
  assert.equal(en['meter.aria'], '{used} of {window} tokens');
  for (const key of ['meter.tip', 'meter.aria']) {
    assert.doesNotMatch(ptBR[key] + en[key], /compact|%|Contexto|Context/, `${key} repete o visível ou cita o comando`);
  }
  assert.equal(ptBR['stats.usage.cache'], '{amount} reaproveitados');
  assert.equal(en['stats.usage.cache'], '{amount} reused');
  assert.equal(ptBR['modelPicker.meta.price'], '{input}/{output} por milhão de tokens');
  assert.equal(ptBR['calc.guideLead'], 'Local: não gasta nada.');
  assert.equal(en['calc.guideLead'], 'Local: costs nothing.');
});

test('diagnósticos do OpenCode: primeira frase do aluno, sem código HTTP, porta ou id', () => {
  assert.equal(ptBR['err.opencode.badSession'], 'Esta conversa não pôde ser aberta. Comece uma conversa nova.');
  assert.equal(ptBR['err.opencode.spawnFailed'], 'O programa do tutor não abriu. Confira a instalação em Configurações → Pastas e programas.');
  assert.match(ptBR['opencodeProviders.port'], /^Não deu para ligar o programa do tutor\./);
  assert.match(ptBR['opencodeProviders.server'], /^Não deu para falar com o tutor\./);
  assert.match(ptBR['opencode.event.providerUnreachable'], /^Não foi possível falar com o serviço\./);
  for (const key of ['err.opencode.badSession', 'err.opencode.commandsFailed', 'err.opencode.spawnFailed',
                     'err.opencode.startExit', 'err.opencode.startTimeout', 'opencodeProviders.port',
                     'opencodeProviders.server', 'opencodeProviders.timeout']) {
    assert.doesNotMatch(ptBR[key] + en[key], /HTTP|porta do servidor|começa com ses|\bses\b/, `${key} voltou a mostrar detalhe técnico`);
  }
});

test('svc do OpenCode: diz o que não salvou ou por que espera, sem cache/metadados', () => {
  assert.equal(ptBR['opencode.svc.cacheFail'], 'Não foi possível salvar o histórico neste computador. A conversa continua salva no OpenCode.');
  assert.equal(ptBR['opencode.svc.metaFail'], 'Não foi possível salvar as informações desta conversa neste computador.');
  assert.equal(ptBR['opencode.svc.busy'], 'O OpenCode já está respondendo a outra mensagem.');
  assert.equal(ptBR['opencode.svc.waitTurn'], 'Espere a resposta terminar antes de trocar o modelo ou o esforço.');
});

test('subtítulos repetidos saíram do catálogo junto com o elemento', () => {
  for (const key of ['chatlib.ui.hint', 'freeModels.card.lead', 'backup.share.lead', 'compact.doneTokens']) {
    assert.equal(key in ptBR, false, `${key} voltou ao catálogo`);
    assert.equal(key in en, false, `${key} voltou ao catálogo EN`);
  }
  assert.equal(ptBR['compact.done'], 'Contexto compactado.');
});

test('paleta, backup e editor: nome curto, envio simples, verbo único', () => {
  assert.equal(ptBR['palette.newSession'], 'Sessão nova');
  assert.equal(en['palette.newSession'], 'New session');
  for (const key of ['palette.newSessionOpenCode', 'palette.newSessionOpenCode.search']) {
    assert.equal(key in ptBR, false, `${key} voltou: a paleta teria duas sessões novas iguais`);
    assert.equal(key in en, false, `${key} voltou ao catálogo EN`);
  }
  assert.equal(ptBR['backup.msg.pushOk'], 'Backup enviado: {root} → {remote}{branch}.');
  assert.equal(ptBR['backup.msg.pushing'], 'Enviando o backup…');
  assert.match(ptBR['backup.restoreNative.preRestore'], /cópia de antes de restaurar/);
  assert.doesNotMatch(ptBR['backup.restoreNative.preRestore'] + ptBR['backup.msg.previousKept'], /pré-restore|push/i);
  assert.equal(ptBR['notebook.save'], 'Salvar');
  assert.equal(en['notebook.save'], 'Save');
});

test('literais fora do catálogo entraram nos dois idiomas', () => {
  assert.equal(ptBR['activity.preview'], 'Prévia');
  assert.equal(en['activity.preview'], 'Preview');
  assert.equal(ptBR['err.preload.folder'], 'Escolha uma pasta de dados válida.');
  assert.equal(en['err.preload.folder'], 'Choose a valid data folder.');
  assert.equal(ptBR['err.preload.undo'], 'Não foi possível desfazer.');
  assert.equal(en['err.preload.request'], 'Invalid request.');
});
