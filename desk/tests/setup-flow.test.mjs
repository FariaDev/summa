import test from 'node:test';
import assert from 'node:assert/strict';
import ptBR from '../src/locales/pt-BR.json' with {type: 'json'};
import en from '../src/locales/en.json' with {type: 'json'};
import {createI18n} from '../src/i18n.mjs';
import {
  STEPS, TOUR, initialSetup, stepId, setupBlocked, nextSetup, backSetup, goToStep, primaryKey, hintKey,
  setupTrail, speechOf, pdfPreview, clearFolder, toggleSetupTool, SETUP_TOOLS, nextTourFrame, tourRuns, advanceTour, goToTourFrame, tourKeyFrame,
} from '../src/setup/setup-flow.mjs';

/* #64: a primeira abertura em tela cheia, um passo por vez. */
const pt = createI18n({catalogs: {'pt-BR': ptBR, en}, language: 'pt-BR'});
const at = (id, extra = {}) => ({...goToStep(initialSetup('setup'), id), ...extra});
const walk = (state, times) => Array.from({length: times}).reduce((s) => nextSetup(s), state);

test('sete passos na ordem do protótipo; "empty" já começa no nome', () => {
  assert.deepEqual([...STEPS], ['welcome', 'tour', 'name', 'folder', 'tutor', 'tools', 'ready']);
  assert.equal(stepId(initialSetup('setup')), 'welcome');
  assert.equal(stepId(initialSetup('empty')), 'name');
});

test('o estado nasce desligado, sem chamada em voo nem erro (#576)', () => {
  const s = initialSetup('setup');
  assert.equal(s.online, false);
  assert.equal(s.connecting, false);
  assert.equal(s.linkError, false);
});

test('o passeio vai quadro a quadro e o Voltar refaz o caminho', () => {
  let s = nextSetup(initialSetup('setup'));
  assert.equal(stepId(s), 'tour');
  assert.deepEqual(TOUR.map((frame) => walk(s, TOUR.indexOf(frame)).frame), [0, 1, 2, 3]);
  s = walk(s, TOUR.length);
  assert.equal(stepId(s), 'name');
  s = backSetup(s);
  assert.equal(stepId(s), 'tour');
  assert.equal(s.frame, TOUR.length - 1, 'do nome volta ao último quadro');
  assert.equal(backSetup(at('tour', {frame: 2})).frame, 1);
  assert.equal(stepId(backSetup(at('tour'))), 'welcome');
  assert.equal(stepId(backSetup(initialSetup('setup'))), 'welcome', 'o primeiro não volta');
});

test('o passeio automático para no último quadro, sem dar a volta (#90)', () => {
  assert.deepEqual([0, 1, 2, 3].map(nextTourFrame), [1, 2, 3, 3]);
  assert.equal(nextTourFrame(TOUR.length - 1), TOUR.length - 1, 'no último quadro para; não volta aos leitores');
  let s = at('tour');
  for (let i = 0; i < TOUR.length + 2; i += 1) s = advanceTour(s);
  assert.equal(s.frame, TOUR.length - 1, 'sozinho, o passeio para no último quadro');
  assert.equal(stepId(s), 'tour', 'sozinho, o passeio não sai do passo');
  assert.equal(tourRuns(s), false, 'no último quadro, o timer não é religado');
});

test('#90: depois de uma ação manual, o passeio automático não muda o quadro', () => {
  const start = at('tour');
  assert.equal(tourRuns(start), true);
  assert.equal(advanceTour(start).frame, 1, 'sem ação, o quadro anda');
  const next = nextSetup(start);
  assert.equal(next.frame, 1);
  assert.equal(tourRuns(next), false, 'Próximo parou o passeio');
  assert.equal(advanceTour(next).frame, 1, 'Próximo: para de vez');
  const back = backSetup({...start, frame: 2});
  assert.equal(back.frame, 1);
  assert.equal(tourRuns(back), false, 'Voltar parou o passeio');
  assert.equal(advanceTour(back).frame, 1, 'Voltar: para de vez');
  const dot = goToTourFrame(start, 2);
  assert.equal(dot.frame, 2);
  assert.equal(advanceTour(dot).frame, 2, 'indicador de quadro: para de vez');
  const key = tourKeyFrame(start, 'ArrowRight');
  assert.equal(key.frame, 1);
  assert.equal(advanceTour(key).frame, 1, 'tecla: para de vez');
});

test('#90: as teclas de navegação andam o quadro sem sair do passeio', () => {
  assert.equal(tourKeyFrame(at('tour'), 'ArrowRight').frame, 1);
  assert.equal(tourKeyFrame(at('tour', {frame: 3}), 'ArrowRight').frame, 3, 'no último, não sai do passo');
  assert.equal(tourKeyFrame(at('tour', {frame: 2}), 'ArrowLeft').frame, 1);
  assert.equal(tourKeyFrame(at('tour'), 'ArrowLeft').frame, 0, 'no primeiro, não volta ao passo anterior');
  assert.equal(tourKeyFrame(at('tour'), 'End').frame, 3);
  assert.equal(tourKeyFrame(at('tour', {frame: 3}), 'Home').frame, 0);
  assert.equal(tourKeyFrame(at('tour'), 'Tab').frame, 0, 'outra tecla só para o passeio');
  assert.equal(stepId(tourKeyFrame(at('name'), 'ArrowRight')), 'name', 'fora do passeio, nada');
});

test('nome e pasta travam o avanço; o tutor é opcional', () => {
  assert.equal(setupBlocked(at('name')), true);
  assert.equal(setupBlocked(at('name', {name: '   '})), true, 'só espaço não vale');
  assert.equal(stepId(nextSetup(at('name'))), 'name', 'travado não sai do lugar');
  assert.equal(stepId(nextSetup(at('name', {name: 'Cálculo I'}))), 'folder');
  assert.equal(setupBlocked(at('folder', {name: 'Cálculo I'})), true);
  assert.equal(stepId(nextSetup(at('folder', {name: 'Cálculo I', folder: '/pdfs'}))), 'tutor');
  assert.equal(setupBlocked(at('tutor')), false);
  assert.equal(setupBlocked(at('ready', {name: 'Cálculo I', folder: '/pdfs'})), false);
  assert.equal(setupBlocked(at('ready', {name: 'Cálculo I'})), true, 'sem pasta, não cria');
});

test('o último passo não avança sozinho: a matéria nasce no botão Criar a matéria', () => {
  const ready = at('ready', {name: 'Cálculo I', folder: '/pdfs'});
  assert.equal(nextSetup(ready), ready);
  assert.equal(pt.t(primaryKey(ready)), 'Criar a matéria');
});

test('o botão principal diz o que faz em cada passo', () => {
  const labels = STEPS.map((id) => pt.t(primaryKey(at(id))));
  assert.deepEqual(labels, ['Começar', 'Próximo', 'Continuar', 'Continuar', 'Pular por agora', 'Continuar', 'Criar a matéria']);
  assert.equal(pt.t(primaryKey(at('tutor', {online: true}))), 'Continuar', 'com o tutor ligado não é "pular"');
});

test('a dica diz o que falta só quando falta', () => {
  assert.equal(pt.t(hintKey(at('name'))), 'Falta o nome da matéria.');
  assert.equal(hintKey(at('name', {name: 'Física'})), '');
  assert.equal(pt.t(hintKey(at('folder'))), 'Falta a pasta dos PDFs.');
  assert.equal(hintKey(at('tutor')), '');
});

test('a trilha marca o feito com o ícone de visto e o atual', () => {
  const trail = setupTrail(at('folder'));
  assert.deepEqual(trail.map((item) => item.status), ['done', 'done', 'done', 'current', 'todo', 'todo', 'todo']);
  assert.deepEqual(trail.map((item) => item.mark), ['check', 'check', 'check', '4', '5', '6', '7']);
  assert.deepEqual(STEPS.map((id) => pt.t(`setup.step.${id}`)), ['Boas-vindas', 'Como funciona', 'Nome', 'PDFs', 'Tutor', 'Abas', 'Pronto']);
});

test('a fala diz o que aconteceu ou o que fazer, sem falar como personagem', () => {
  const say = (state) => {
    const {key, args} = speechOf(state);
    return pt.t(key, args);
  };
  assert.equal(say(initialSetup('setup')), 'Vamos preparar a Summa.');
  assert.equal(say(at('tour', {frame: 3})), '', 'o quadro fala pelo desenho, sem balão repetido');
  assert.equal(say(at('name')), 'Como se chama a matéria?');
  assert.equal(say(at('name', {writing: true})), 'Como se chama a matéria?', 'digitar não troca a fala');
  assert.equal(say(at('name', {name: ' Física II '})), 'Matéria: Física II.');
  assert.equal(say(at('folder')), 'Escolha a pasta dos PDFs.');
  assert.equal(say(at('folder', {alert: true})), 'Solte os PDFs aqui.');
  assert.equal(say(at('folder', {folder: '/pdfs', pdfCount: 12})), '12 PDFs encontrados.');
  assert.equal(say(at('folder', {folder: '/pdfs', pdfCount: 0})), 'A pasta ainda não tem PDFs. Dá para pôr depois.');
  assert.equal(say(at('tutor', {online: true})), '', 'ligado, o estado fica no indicador do passo');
  assert.equal(say(at('tutor')), '', 'o tutor opcional não repete o cartão');
  assert.equal(say(at('ready')), 'Tudo pronto. Crie a matéria para começar.');
});

/* #67: o teste cobre o catálogo todo. Exceções: o "©" dos créditos do Sobre (é o símbolo
   legal, não emoji) e a fala de apresentação do tutor, que já ficava fora desde a #64. A "★"
   de Favorita é marcador, não emoji: o ICU do Node 22 a conta como pictográfica e o do
   Node 24 não, então ela sai do texto antes da conferência. */
const TONE_EXCEPTIONS = /^(about\.copyright|about\.credit\.|firstrun\.tutor\.lead$)/;

test('nenhum texto do catálogo (#67; antes só setup, Guia, mascotes e celular) tem o tom infantil que a #64 tirou', () => {
  for (const catalog of [ptBR, en]) {
    for (const [key, value] of Object.entries(catalog)) {
      if (TONE_EXCEPTIONS.test(key)) continue;
      assert.doesNotMatch(value.replaceAll('★', ''), /Bora|Zzz|!|\ba gente\b|eu pego|I’ll|\p{Extended_Pictographic}/u, `${key}: ${value}`);
    }
  }
});

test('a linha da pasta mostra até quatro nomes e quantos sobram', () => {
  assert.deepEqual(pdfPreview(['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf'], 12), {shown: ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'], more: 8});
  assert.deepEqual(pdfPreview(['a.pdf'], 1), {shown: ['a.pdf'], more: 0});
  assert.deepEqual(pdfPreview(undefined, 0), {shown: [], more: 0});
});

test('o guia e a primeira abertura não dizem mais que a Mesa exige Xournal++ ou mesa digitalizadora', () => {
  for (const catalog of [ptBR, en]) {
    for (const key of ['guide.lead.comecar', 'guide.comecar.s2.title', 'guide.comecar.s2.body']) {
      assert.doesNotMatch(catalog[key], /digitalizadora|tablet|continua no Xournal|stays in Xournal|^Resolva no Xournal|in Xournal\+\+$/i, key);
    }
  }
  assert.equal(ptBR['guide.lead.comecar'], 'A Summa mostra o material e o tutor. A resolução fica com você: no Xournal++, em outro programa de escrita ou no caderno de papel.');
  assert.equal(ptBR['guide.comecar.s2.title'], 'Resolva do seu jeito');
});

test('"plano pago" sugeria que a Mesa tem plano; o que se dispensa é a assinatura de IA (#67)', () => {
  for (const catalog of [ptBR, en]) {
    for (const [key, value] of Object.entries(catalog)) assert.doesNotMatch(value, /plano pago|paid plan/i, `${key}: ${value}`);
  }
  assert.match(en['freeModels.settings.lead'], /^OpenCode Zen key\./);
  assert.equal(ptBR['guide.tutor.t10.title'], undefined, 'o guia não anuncia modelos grátis (#93)');
  assert.equal(en['guide.tutor.t10.title'], undefined);
  assert.equal(ptBR['freeModels.badge'], undefined, 'a marca Grátis saiu do catálogo (#93)');
  assert.equal(en['freeModels.badge'], undefined);
});

/* #70: a pasta escolhida por engano não tinha como sair do passo PDFs. */
test('#70: tirar a pasta volta ao quadro vazio e trava o Continuar', () => {
  const chosen = {...goToStep(initialSetup('setup'), 'folder'), name: 'Cálculo', folder: '/cursos/calculo', pdfCount: 3};
  assert.equal(setupBlocked(chosen), false);
  const cleared = clearFolder(chosen);
  assert.equal(cleared.folder, '');
  assert.equal(cleared.pdfCount, 0);
  assert.equal(cleared.name, 'Cálculo', 'o nome digitado fica');
  assert.equal(stepId(cleared), 'folder', 'continua no passo PDFs');
  assert.equal(setupBlocked(cleared), true);
});

/* #326: o passo Abas começa com tudo marcado e não trava o avanço. */
test('#326: o passo Abas começa com as quatro abas marcadas e alterna uma por vez', () => {
  const tools = goToStep(initialSetup('setup'), 'tools');
  assert.deepEqual(tools.tools, {notebookTab: true, geogebraTab: true, booksTab: true, freeTab: true});
  assert.deepEqual([...SETUP_TOOLS], Object.keys(tools.tools));
  assert.equal(setupBlocked(tools), false, 'desmarcar tudo também é escolha');
  const semGgb = toggleSetupTool(tools, 'geogebraTab');
  assert.equal(semGgb.tools.geogebraTab, false);
  assert.equal(semGgb.tools.notebookTab, true);
  assert.equal(toggleSetupTool(semGgb, 'geogebraTab').tools.geogebraTab, true);
  assert.equal(toggleSetupTool(tools, 'planTab'), tools, 'chave fora da lista não muda nada');
  assert.equal(stepId(nextSetup(semGgb)), 'ready');
  assert.deepEqual(nextSetup(semGgb).tools, semGgb.tools, 'a escolha segue até o Criar');
});
