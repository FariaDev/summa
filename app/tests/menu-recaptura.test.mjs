// @ts-check
/* Telas e semente da recaptura R5MENU (menu nativo do SO e atalhos, item 6
   do plano dos 14 abertos): menu-en e menu-pt em mesa-limpa sem semente B.7
   (semUiLanguage + semRevisao), matéria sintética "Curso B11 R5", bounds
   1191×763 (janela 2382×1526), PDF outline sintético nos dois layouts; idioma
   forçado por processo (-AppleLanguages + LANG, sem --lang, sem
   LEARNING_DESK_LOCALE, sem ?lang=); os validadores do cabeçalho aceitam o
   despejo no idioma esperado e recusam troca de idioma e marcadores B.7
   nomeando recebido/esperado. Não abre o app nem roda captura. */
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {
  INSTANTE_CONGELADO_MS, conferirEstadoTravado, hashEstadoAtual, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';
import * as par from '../scripts/par-estrutural.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';

const require = createRequire(import.meta.url);
const estatisticasFiel = require('../casca-real/src/study-data/statistics.cjs');
const ROOT_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TELAS_MENU = ['menu-en', 'menu-pt'];
const NOME_CURSO = 'Curso B11 R5';
const CABECALHO = 'body>header:nth-of-type(1)';
const PDF_FIEL = ['curso-b1', 'livro-outline.pdf'];
const PDF_PORTE = ['curso-b1', 'material', 'livro-outline.pdf'];
const B7 = [/·\s*(?:agora|now)/, /B\.7/, /Plano sintético/, /Fazer o exercício 1\.2|Revisar limites e continuidade/,
  /Simulado sintético/, /Caderno\s+1|Notebook\s+1/];

const ROTULOS = {
  'en-US': {
    materias: 'Courses', livre: 'Explore', novaMateria: 'New course (opens Settings)',
    caderno: 'Notebook', cadernoAria: 'Open the Review notebook', livros: 'Books', plano: 'Plan', estudar: 'Study',
    buscaAria: 'Search actions', buscaTitulo: 'Search for an action by name', buscaTexto: 'Search…', configuracoes: 'Settings',
    itensMenu: ['Check Xournal++', 'Check GeoGebra', 'Toggle tutor', 'Stop'],
    agora: '· now: Fazer o exercício 1.2 (f(3))',
    proibidos: ['Matérias', 'Livre', 'Caderno', 'Livros', 'Plano', 'Estudar', 'Buscar ações', 'Buscar…',
      'Buscar uma ação pelo nome', 'Configurações', 'Nova matéria (abre as Configurações)'],
  },
  'pt-BR': {
    materias: 'Matérias', livre: 'Livre', novaMateria: 'Nova matéria (abre as Configurações)',
    caderno: 'Caderno', cadernoAria: 'Abrir o Caderno de revisão', livros: 'Livros', plano: 'Plano', estudar: 'Estudar',
    buscaAria: 'Buscar ações', buscaTitulo: 'Buscar uma ação pelo nome', buscaTexto: 'Buscar…', configuracoes: 'Configurações',
    itensMenu: ['Conferir Xournal++', 'Conferir GeoGebra', 'Alternar tutor', 'Parar'],
    agora: '· agora: Fazer o exercício 1.2 (f(3))',
    proibidos: ['Courses', 'Explore', 'Notebook', 'Books', 'Plan', 'Study', 'Search actions', 'Search…',
      'Search for an action by name', 'Settings', 'New course (opens Settings)'],
  },
};

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'menu-recaptura-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

async function comBaseAsync(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'menu-recaptura-'));
  try {
    return await usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function ler(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function opcoesDaTela(nome, lado, raiz, tema = 'claro') {
  const def = TELAS[nome];
  assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
  const opcoes = typeof def.opcoesEstado === 'function' ? def.opcoesEstado({tema, lado, raiz}) : {...(def.opcoesEstado || {})};
  assert.ok(opcoes && typeof opcoes === 'object', `${nome}: opcoesEstado=${JSON.stringify(opcoes)}; esperado objeto de opcoes`);
  return {def, opcoes};
}

function montarPar(base, nome, tema) {
  const raizFiel = path.join(base, 'fiel');
  const raizPorte = path.join(base, 'porte');
  const {def, opcoes: opcoesFiel} = opcoesDaTela(nome, 'fiel', raizFiel, tema);
  const {opcoes: opcoesPorte} = opcoesDaTela(nome, 'porte', raizPorte, tema);
  const fiel = montarEstadoTravado(def.estado, {...opcoesFiel, lado: 'fiel', raiz: raizFiel, tema, instanteMs: INSTANTE_CONGELADO_MS});
  const porte = montarEstadoTravado(def.estado, {...opcoesPorte, lado: 'porte', raiz: raizPorte, tema, instanteMs: INSTANTE_CONGELADO_MS});
  return {def, fiel, porte};
}

function conferirPar(nome, fiel, porte) {
  assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${nome}: hash fiel`);
  assert.equal(fiel.hash, porte.hash, `${nome}: hash fiel x porte`);
  for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
    const conferencia = conferirEstadoTravado({nome: 'mesa-limpa', lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
    assert.equal(conferencia.ok, true, `${nome} (${lado}): confere (${conferencia.divergencias.join('; ')})`);
  }
}

function linhasDoCabecalho(rot, extras = []) {
  const cab = CABECALHO;
  const fio = `${cab}>div:nth-of-type(1)`;
  const tabs = `${fio}>div:nth-of-type(2)`;
  const barra2 = `${cab}>div:nth-of-type(2)`;
  return [
    {caminho: cab, tag: 'header', texto: '', attrs: {}},
    {caminho: fio, tag: 'div', texto: '', attrs: {}},
    {caminho: `${fio}>div:nth-of-type(1)`, tag: 'div', texto: '', attrs: {id: 'course-menu'}},
    {caminho: `${fio}>div:nth-of-type(1)>span:nth-of-type(1)`, tag: 'span', texto: NOME_CURSO, attrs: {id: 'course-menu-label'}},
    {caminho: tabs, tag: 'div', texto: '', attrs: {id: 'course-tabs', role: 'tablist', 'aria-label': rot.materias}},
    {caminho: `${tabs}>button:nth-of-type(1)`, tag: 'button', texto: rot.livre, attrs: {role: 'tab'}},
    {caminho: `${tabs}>button:nth-of-type(3)`, tag: 'button', texto: '+', attrs: {id: 'new-tab', 'aria-label': rot.novaMateria, title: rot.novaMateria}},
    {caminho: `${tabs}>button:nth-of-type(4)`, tag: 'button', texto: rot.caderno, attrs: {id: 'review-tab', role: 'tab', 'aria-label': rot.cadernoAria, title: rot.cadernoAria}},
    {caminho: `${tabs}>button:nth-of-type(5)>span:nth-of-type(1)`, tag: 'span', texto: 'GeoGebra', attrs: {}},
    {caminho: `${tabs}>button:nth-of-type(6)`, tag: 'button', texto: '', attrs: {id: 'livros-tab', role: 'tab'}},
    {caminho: `${tabs}>button:nth-of-type(6)>span:nth-of-type(1)`, tag: 'span', texto: rot.livros, attrs: {}},
    {caminho: `${fio}>div:nth-of-type(3)`, tag: 'div', texto: '', attrs: {id: 'study-plan-menu'}},
    {caminho: `${fio}>div:nth-of-type(3)>button:nth-of-type(1)>span:nth-of-type(2)`, tag: 'span', texto: rot.plano, attrs: {}},
    {caminho: `${barra2}>div:nth-of-type(2)`, tag: 'div', texto: '', attrs: {id: 'study-menu'}},
    {caminho: `${barra2}>div:nth-of-type(2)>button:nth-of-type(1)`, tag: 'button', texto: rot.estudar, attrs: {}},
    {caminho: `${barra2}>button:nth-of-type(2)`, tag: 'button', texto: '', attrs: {id: 'palette-field', 'aria-label': rot.buscaAria, title: rot.buscaTitulo}},
    {caminho: `${barra2}>button:nth-of-type(2)>span:nth-of-type(1)`, tag: 'span', texto: rot.buscaTexto, attrs: {}},
    {caminho: `${barra2}>div:nth-of-type(3)>button:nth-of-type(1)`, tag: 'button', texto: '', attrs: {id: 'settings-trigger', 'aria-label': rot.configuracoes, title: rot.configuracoes}},
    ...extras,
  ];
}

test('definicoes: menu-en e menu-pt existem com estado sem B.7, escopo do cabecalho, janela 2382x1526 e fluxo fiel/porte/validadores', () => {
  for (const nome of TELAS_MENU) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    assert.equal(def.id, nome, `${nome}: id`);
    assert.equal(def.estado, 'mesa-limpa', `${nome}: estado sem semente B.7`);
    assert.equal(def.localeSistema, nome === 'menu-en' ? 'en-US' : 'pt-BR', `${nome}: locale do sistema forcado por processo`);
    assert.equal(def.marcador, NOME_CURSO, `${nome}: marcador da materia sintetica`);
    assert.equal(typeof def.escopo?.descricao, 'string', `${nome}: escopo.descricao`);
    assert.equal(typeof def.escopo?.achar, 'function', `${nome}: escopo.achar`);
    assert.deepEqual(def.janela, {largura: 2382, altura: 1526}, `${nome}: janela 2382x1526`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    assert.ok(Array.isArray(def.porte?.ops), `${nome}: porte.ops`);
    assert.ok(!def.porte.ops.includes('moveabs'), `${nome}: o runner move o ponteiro no fim`);
    assert.equal(typeof def.porte?.antes, 'function', `${nome}: porte.antes (espera do menu sincronizado)`);
    assert.equal(typeof def.porte?.depois, 'function', `${nome}: porte.depois (faixa, menu aberto e escape)`);
    assert.equal(typeof def.validar, 'function', `${nome}: validar`);
    assert.throws(() => def.validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${nome}: validar recusa despejo vazio nomeando recebido/esperado`);
  }
});

test('semente sem B.7: as duas telas dao o mesmo hash nos dois lados e temas, sem Plano · agora/now, Caderno 1 nem Simulado B.7', () => {
  for (const nome of TELAS_MENU) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const {fiel, porte} = montarPar(base, nome, tema);
        conferirPar(nome, fiel, porte);
        for (const [lado, montado, arquivoEstado] of [
          ['fiel', fiel, path.join(fiel.raiz, 'desk.json')],
          ['porte', porte, path.join(porte.raiz, 'estado.json')],
        ]) {
          const estado = montado.estado;
          assert.ok(Array.isArray(estado.studyPlan?.tasks), `${nome} (${lado}): studyPlan.tasks`);
          assert.deepEqual(estado.studyPlan.exams, [], `${nome} (${lado}): plano sem prova`);
          assert.equal(estado.studyPlan.tasks.some((tarefa) => !tarefa.done), false,
            `${nome} (${lado}): tarefa pendente daria Plano · agora; esperado plano sem pendencia`);
          assert.equal(estado.review, null, `${nome} (${lado}): review; esperado sem loja de revisao`);
          assert.equal(estado.reviewSchedule, null, `${nome} (${lado}): reviewSchedule; esperado sem agenda`);
          assert.equal((estado.study?.title || ''), '', `${nome} (${lado}): study; esperado estudo vazio`);
          const bruto = ler(arquivoEstado);
          assert.equal('uiLanguage' in bruto, false, `${nome} (${lado}): uiLanguage; esperado semente virgem de idioma`);
          assert.equal(bruto.theme, tema === 'escuro' ? 'dark' : 'light', `${nome} (${lado}): tema`);
          assert.equal(bruto.chatWidth, 390, `${nome} (${lado}): chatWidth`);
          assert.equal(bruto.pdfSplit, 0.5, `${nome} (${lado}): pdfSplit`);
          assert.equal(bruto.passivityNotice, true, `${nome} (${lado}): passivityNotice`);
          const config = ler(path.join(montado.raiz, 'config.json'));
          assert.equal(config.courses[0].name, NOME_CURSO, `${nome} (${lado}): nome da materia sintetica`);
          assert.equal(config.courses[0].path, path.join(montado.raiz, 'curso-b1'), `${nome} (${lado}): pasta da materia`);
          const limites = lado === 'fiel' ? bruto.bounds : ler(path.join(montado.raiz, 'janela-limites.json'));
          assert.deepEqual({largura: limites.width, altura: limites.height}, {largura: 1191, altura: 763}, `${nome} (${lado}): janela`);
          assert.equal(limites.x, 69, `${nome} (${lado}): x da janela`);
          assert.equal(limites.y, 49, `${nome} (${lado}): y da janela`);
          for (const revisao of ['review.json', 'review-schedule.json',
            path.join('estudo', 'review.json'), path.join('estudo', 'review-schedule.json')]) {
            assert.equal(existsSync(path.join(montado.raiz, revisao)), false,
              `${nome} (${lado}): recebido ${revisao}; esperado semente sem revisao (sem Caderno 1)`);
          }
        }
        const arquivos = [
          path.join(fiel.raiz, 'desk.json'), path.join(fiel.raiz, 'config.json'), path.join(fiel.raiz, 'estado.json'),
          path.join(porte.raiz, 'estado.json'), path.join(porte.raiz, 'config.json'),
          path.join(porte.raiz, 'janela-limites.json'),
        ].filter((caminho) => existsSync(caminho)).map((caminho) => readFileSync(caminho, 'utf8'));
        const texto = [JSON.stringify(fiel.estado), JSON.stringify(porte.estado), ...arquivos].join('\n');
        for (const marcador of B7) {
          assert.equal(marcador.test(texto), false,
            `${nome}: recebido ${JSON.stringify(marcador.exec(texto)?.[0])}; esperado estado sem semente B.7`);
        }
      });
    }
  }
});

test('semente menu: study-stats iniciado-congelado mantem a projecao depois do show e do batimento', () => {
  for (const nome of TELAS_MENU) {
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const {fiel, porte} = montarPar(base, nome, tema);
        conferirPar(nome, fiel, porte);
        for (const [lado, montado, dirStats] of [
          ['fiel', fiel, fiel.raiz],
          ['porte', porte, path.join(porte.raiz, 'estudo')],
        ]) {
          assert.ok(montado.estado.studyStats, `${nome} (${lado}): studyStats; esperado loja semeada`);
          assert.equal(montado.estado.studyStats.meta.timer.running, true,
            `${nome} (${lado}): timer ligado no instante congelado`);
          estatisticasFiel.recordLifecycle(dirStats, {id: randomUUID(), at: INSTANTE_CONGELADO_MS, kind: 'show'});
          for (let i = 0; i < 2; i++) {
            estatisticasFiel.recordActivity(dirStats, {id: randomUUID(), at: INSTANTE_CONGELADO_MS, now: INSTANTE_CONGELADO_MS,
              courseId: 'curso-b1', running: true, visible: true});
          }
          const conferencia = conferirEstadoTravado({nome: 'mesa-limpa', lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
          assert.equal(conferencia.ok, true, `${nome} (${lado}): confere depois do show+batimento (${conferencia.divergencias.join('; ')})`);
          assert.equal(conferencia.valoresDeBoot['studyStats.meta.frozen'], false, `${nome} (${lado}): show gravou meta.frozen false`);
          assert.equal(hashEstadoAtual({nome: 'mesa-limpa', lado, raiz: montado.raiz}), fiel.hash, `${nome} (${lado}): projecao igual a declarada`);
        }
      });
    }
  }
});

test('semente menu: PDF outline sintetico igual nos dois layouts entra no hash e na projecao (basename + sha256)', () => {
  comBase((base) => {
    const {fiel, porte} = montarPar(base, 'menu-en', 'claro');
    conferirPar('menu', fiel, porte);
    const caminhoFiel = path.join(fiel.raiz, ...PDF_FIEL);
    const caminhoPorte = path.join(porte.raiz, ...PDF_PORTE);
    assert.equal(existsSync(caminhoFiel), true, `fiel: recebido ausente em ${caminhoFiel}; esperado PDF outline sintetico`);
    assert.equal(existsSync(caminhoPorte), true, `porte: recebido ausente em ${caminhoPorte}; esperado PDF outline sintetico`);
    const shaFiel = createHash('sha256').update(readFileSync(caminhoFiel)).digest('hex');
    const shaPorte = createHash('sha256').update(readFileSync(caminhoPorte)).digest('hex');
    assert.equal(shaFiel, shaPorte, 'PDF sintetico identico nos dois lados');
    assert.equal(fiel.estado.pdfs.length, 1, 'fiel: projecao pdfs');
    assert.deepEqual(fiel.estado.pdfs, porte.estado.pdfs, 'pdfs iguais nos dois lados');
    assert.equal(fiel.estado.pdfs[0].arquivo.nome, 'livro-outline.pdf', 'nome do PDF projetado');
    assert.equal(fiel.estado.pdfs[0].arquivo.sha256, shaFiel, 'sha256 do PDF projetado');
    assert.equal(fiel.estado.pdfs[0].page, 1, 'pagina do PDF');
    assert.deepEqual(fiel.estado.arquivosPdf, porte.estado.arquivosPdf, 'arquivosPdf iguais nos dois lados');
    assert.deepEqual(fiel.estado.arquivosPdf.map((item) => item.nome), ['livro-outline.pdf'], 'arquivosPdf lista o outline');
  });
});

test('opcao semRevisao: mesa-limpa semRevisao nao grava review nem agenda nos dois layouts e muda o hash', () => {
  comBase((base) => {
    const baseOpcoes = {instanteMs: INSTANTE_CONGELADO_MS, semUiLanguage: true};
    const fielSem = montarEstadoTravado('mesa-limpa', {...baseOpcoes, semRevisao: true, lado: 'fiel', raiz: path.join(base, 'fiel-sem')});
    const porteSem = montarEstadoTravado('mesa-limpa', {...baseOpcoes, semRevisao: true, lado: 'porte', raiz: path.join(base, 'porte-sem')});
    assert.equal(fielSem.hash, porteSem.hash, 'semRevisao: hash fiel x porte');
    assert.equal(fielSem.estado.review, null, 'fiel semRevisao: review');
    assert.equal(fielSem.estado.reviewSchedule, null, 'fiel semRevisao: reviewSchedule');
    assert.equal(porteSem.estado.review, null, 'porte semRevisao: review');
    assert.equal(porteSem.estado.reviewSchedule, null, 'porte semRevisao: reviewSchedule');
    for (const caminho of [path.join(fielSem.raiz, 'review.json'), path.join(fielSem.raiz, 'review-schedule.json'),
      path.join(porteSem.raiz, 'estudo', 'review.json'), path.join(porteSem.raiz, 'estudo', 'review-schedule.json')]) {
      assert.equal(existsSync(caminho), false, `recebido ${caminho}; esperado ausente com semRevisao`);
    }
    const fielCom = montarEstadoTravado('mesa-limpa', {...baseOpcoes, lado: 'fiel', raiz: path.join(base, 'fiel-com')});
    assert.notEqual(fielCom.estado.review, null, 'mesa-limpa sem a opcao tem review (a opcao e que remove)');
    assert.notEqual(fielCom.hash, fielSem.hash, 'semRevisao muda o hash da projecao');
  });
});

test('opcoesDeIdiomaDaTela: menu-en e menu-pt forcam o locale por processo; telas existentes seguem pt-BR por --lang', () => {
  for (const [nome, esperado] of [
    ['menu-en', {viaProcesso: true, locale: 'en-US', prefixo: 'en', env: 'en_US.UTF-8', apple: '(en-US)', ui: 'en'}],
    ['menu-pt', {viaProcesso: true, locale: 'pt-BR', prefixo: 'pt', env: 'pt_BR.UTF-8', apple: '(pt-BR)', ui: 'pt-BR'}],
  ]) {
    const def = TELAS[nome];
    if (!def) assert.fail(`${nome}: tela ausente; esperado definicao com localeSistema`);
    assert.deepEqual({...par.opcoesDeIdiomaDaTela(def)}, esperado, `${nome}: opcoes de idioma do processo`);
  }
  const busca = par.opcoesDeIdiomaDaTela(TELAS.busca);
  assert.equal(busca.viaProcesso, false, 'telas existentes seguem o caminho --lang pt-BR');
  assert.equal(busca.locale, 'pt-BR');
  assert.equal(busca.prefixo, 'pt');
  assert.equal(Object.hasOwn(par.LOCAIS_PROCESSO, 'en-US'), true);
  assert.equal(Object.hasOwn(par.LOCAIS_PROCESSO, 'pt-BR'), true);
  assert.throws(() => par.opcoesDeIdiomaDaTela({id: 'x', localeSistema: 'fr'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.ok(erro.message.includes('"fr"'), erro.message);
    assert.ok(erro.message.includes('"en-US" ou "pt-BR"'), erro.message);
    return true;
  }, 'localeSistema invalido recusa nomeando recebido e esperado');
});

test('validadores do menu: aceitam o cabecalho no idioma esperado e recusam troca de idioma, Plano · agora/now e marcadores B.7', async () => {
  const apoio = await import('../scripts/par-telas/menu-apoio.mjs');
  assert.equal(typeof apoio.validarMenu, 'function', 'menu-apoio: esperado validarMenu');
  assert.equal(typeof apoio.validarSemMarcadoresB7, 'function', 'menu-apoio: esperado validarSemMarcadoresB7');
  assert.equal(apoio.ESCOPO_CABECALHO.descricao.length > 0, true, 'menu-apoio: escopo do cabecalho');
  const en = linhasDoCabecalho(ROTULOS['en-US']);
  const pt = linhasDoCabecalho(ROTULOS['pt-BR']);
  assert.equal(apoio.ESCOPO_CABECALHO.achar(en), CABECALHO, 'escopo acha o header');
  assert.throws(() => apoio.ESCOPO_CABECALHO.achar([{caminho: 'body', tag: 'body', texto: '', attrs: {}}]), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, 'escopo do cabecalho recusa despejo sem header');
  apoio.validarMenu('en-US', en, {lado: 'fiel', todas: en, locale: 'en-US', tela: 'menu-en'});
  apoio.validarMenu('pt-BR', pt, {lado: 'porte', todas: pt, locale: 'pt-BR', tela: 'menu-pt'});
  /* Janela 1191px sem tabs-compact: sem #course-menu-label, nome na aba ativa. */
  const larga = pt.filter((linha) => !String(linha.caminho).includes('course-menu'))
    .concat([{caminho: `${CABECALHO}>div:nth-of-type(1)>div:nth-of-type(2)>button:nth-of-type(2)`, tag: 'button', texto: NOME_CURSO, attrs: {role: 'tab'}}]);
  apoio.validarMenu('pt-BR', larga, {lado: 'fiel', todas: larga, locale: 'pt-BR', tela: 'menu-pt'});
  const semCurso = larga.filter((linha) => linha.texto !== NOME_CURSO);
  assert.throws(() => apoio.validarMenu('pt-BR', semCurso, {lado: 'fiel', todas: semCurso, locale: 'pt-BR', tela: 'menu-pt'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.ok(erro.message.includes(NOME_CURSO));
    return true;
  }, 'nome da materia ausente no label e nas abas recusado');
  assert.throws(() => apoio.validarMenu('pt-BR', en, {lado: 'fiel', todas: en, locale: 'en-US', tela: 'menu-pt'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, 'ingles recusado no validador pt-BR');
  assert.throws(() => apoio.validarMenu('en-US', pt, {lado: 'porte', todas: pt, locale: 'pt-BR', tela: 'menu-en'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, 'portugues recusado no validador en-US');
  const rot = ROTULOS['en-US'];
  const comAgora = linhasDoCabecalho(rot, [{
    caminho: `${CABECALHO}>div:nth-of-type(1)>div:nth-of-type(3)>button:nth-of-type(1)>span:nth-of-type(3)`, tag: 'span', texto: rot.agora, attrs: {},
  }]);
  assert.throws(() => apoio.validarMenu('en-US', comAgora, {lado: 'fiel', todas: comAgora, locale: 'en-US', tela: 'menu-en'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /·\s*now|agora/);
    return true;
  }, 'Plano · now recusado no validador en-US');
  const comB7 = linhasDoCabecalho(rot, [{caminho: 'body>section:nth-of-type(1)', tag: 'section', texto: 'Simulado sintético B.7', attrs: {}}]);
  assert.throws(() => apoio.validarMenu('en-US', en, {lado: 'fiel', todas: comB7, locale: 'en-US', tela: 'menu-en'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /B\.7/);
    return true;
  }, 'Simulado B.7 fora do escopo recusado por contexto.todas');
  const comSelo = linhasDoCabecalho({...rot, cadernoAria: 'Open the Review notebook — 1 item'}, [
    {caminho: `${CABECALHO}>div:nth-of-type(1)>div:nth-of-type(2)>button:nth-of-type(4)>span:nth-of-type(1)`, tag: 'span', texto: '1', attrs: {id: 'review-count'}},
  ]);
  assert.throws(() => apoio.validarMenu('en-US', comSelo, {lado: 'fiel', todas: comSelo, locale: 'en-US', tela: 'menu-en'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, 'Caderno/Notebook 1 recusado no validador');
  const comContagem = linhasDoCabecalho(rot, [
    {caminho: `${CABECALHO}>div:nth-of-type(1)>div:nth-of-type(2)>button:nth-of-type(4)>span:nth-of-type(1)`, tag: 'span', texto: '1', attrs: {id: 'review-count'}},
  ]);
  assert.throws(() => apoio.validarMenu('en-US', comContagem, {lado: 'fiel', todas: comContagem, locale: 'en-US', tela: 'menu-en'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /selo do Caderno/);
    return true;
  }, 'selo do Caderno 1 recusado mesmo com rotulos limpos');
  const semEstudar = en.map((linha) => (linha.texto === rot.estudar ? {...linha, texto: ''} : linha));
  assert.throws(() => apoio.validarMenu('en-US', semEstudar, {lado: 'fiel', todas: semEstudar, locale: 'en-US', tela: 'menu-en'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, 'rotulo Study ausente recusado');
  const comProibido = linhasDoCabecalho(rot, [
    {caminho: `${CABECALHO}>div:nth-of-type(2)>button:nth-of-type(3)`, tag: 'span', texto: 'Buscar…', attrs: {}},
  ]);
  assert.throws(() => apoio.validarMenu('en-US', comProibido, {lado: 'fiel', todas: comProibido, locale: 'en-US', tela: 'menu-en'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, 'rotulo em portugues recusado no validador en-US');
  apoio.validarSemMarcadoresB7(en, 'menu-en', 'fiel');
});

test('rotulos do menu nativo: parseTitulosMenu e validarRotulosMenu conferem os itens do Estudar/Study no idioma do sistema', async () => {
  const apoio = await import('../scripts/par-telas/menu-apoio.mjs');
  assert.equal(typeof apoio.parseTitulosMenu, 'function', 'menu-apoio: esperado parseTitulosMenu');
  assert.equal(typeof apoio.validarRotulosMenu, 'function', 'menu-apoio: esperado validarRotulosMenu');
  for (const locale of ['en-US', 'pt-BR']) {
    const itens = ROTULOS[locale].itensMenu;
    const saida = `clickmenu titulo=${locale === 'en-US' ? 'Study' : 'Estudar'} itens=${itens.join(',')}\n`;
    assert.deepEqual(apoio.parseTitulosMenu(saida), itens, `${locale}: parse dos titulos AX`);
    apoio.validarRotulosMenu(locale, itens);
    assert.throws(() => apoio.validarRotulosMenu(locale, itens.slice(0, 3)), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${locale}: item faltando recusado`);
    const outro = locale === 'en-US' ? 'pt-BR' : 'en-US';
    assert.throws(() => apoio.validarRotulosMenu(locale, ROTULOS[outro].itensMenu), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${locale}: itens do outro idioma recusados`);
  }
  assert.deepEqual(apoio.parseTitulosMenu('sem saida'), [], 'saida sem clickmenu devolve lista vazia');
  assert.throws(() => apoio.validarRotulosMenu('en-US', []), /recebido/, 'sem titulos AX recusado nomeando recebido');
});

test('clickmenu do gestos.swift: abre o submenu por AXPress (nao por clique sintetico) e le o AXMenu', () => {
  const fonte = readFileSync(path.join(ROOT_TAURI, 'scripts', 'gestos.swift'), 'utf8');
  const inicio = fonte.indexOf('func abrirMenuAX');
  const fim = fonte.indexOf('// Teclas virtuais ANSI');
  assert.ok(inicio >= 0 && fim > inicio, 'bloco abrirMenuAX presente no gestos.swift');
  const bloco = fonte.slice(inicio, fim);
  assert.match(bloco, /AXUIElementPerformAction\(submenu, kAXPressAction as CFString\)/,
    'clickmenu usa AXPress no item real do NSMenu (o clique por coordenadas nao abre menu nesta maquina)');
  assert.doesNotMatch(bloco, /leftMouseDown|leftMouseUp/, 'clickmenu sem clique sintetico por coordenadas');
  assert.match(bloco, /listaAX\(submenu\)/, 'clickmenu le o AXMenu como filho do item da barra (AXChildren)');
  assert.match(bloco, /atributoAX\(submenu, "AXMenu"\)/, 'mantem o atributo AXMenu como fallback');
  assert.match(bloco, /print\("clickmenu titulo=/, 'mantem o contrato de saida lido por parseTitulosMenu');
});

test('prova do idioma: validarProvaIdioma e validarIdiomaVirgemNoEstado exigem locale do sistema e semente sem uiLanguage', async () => {
  const apoio = await import('../scripts/par-telas/menu-apoio.mjs');
  assert.equal(typeof apoio.validarProvaIdioma, 'function', 'menu-apoio: esperado validarProvaIdioma');
  assert.equal(typeof apoio.validarIdiomaVirgemNoEstado, 'function', 'menu-apoio: esperado validarIdiomaVirgemNoEstado');
  const provaEn = {navigatorLanguage: 'en-US', languageGet: {ui: 'en', tutor: 'follow', chosen: false}, titulo: 'Summa — Curso B11 R5 — p. 1'};
  const provaPt = {navigatorLanguage: 'pt-BR', languageGet: {ui: 'pt-BR', tutor: 'follow', chosen: false}, titulo: 'Summa — Curso B11 R5 — p. 1'};
  apoio.validarProvaIdioma('en-US', provaEn);
  apoio.validarProvaIdioma('pt-BR', provaPt);
  assert.throws(() => apoio.validarProvaIdioma('en-US', provaPt), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, 'prova pt recusada no en-US');
  assert.throws(() => apoio.validarProvaIdioma('en-US', {...provaEn, languageGet: {...provaEn.languageGet, chosen: true}}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, 'chosen=true recusado (semente nao seria virgem)');
  assert.throws(() => apoio.validarProvaIdioma('en-US', {...provaEn, languageGet: {ui: 'pt-BR', tutor: 'follow', chosen: false}}), /recebido/, 'ui trocada recusada');
  apoio.validarIdiomaVirgemNoEstado({uiLanguage: ''});
  apoio.validarIdiomaVirgemNoEstado({});
  assert.throws(() => apoio.validarIdiomaVirgemNoEstado({uiLanguage: 'pt-BR'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    return true;
  }, 'uiLanguage salvo recusado no estado virgem');
});

test('espera do menu nativo no porte: esperarMenuNativoPorte aguarda desk.log com menuNativo sincronizado e falha nomeando recebido/esperado', async () => {
  const apoio = await import('../scripts/par-telas/menu-apoio.mjs');
  assert.equal(typeof apoio.esperarMenuNativoPorte, 'function', 'menu-apoio: esperado esperarMenuNativoPorte');
  const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await comBaseAsync(async (base) => {
    const casca = path.join(base, 'casca');
    const caminhoLog = path.join(casca, 'desk.log');
    mkdirSync(casca, {recursive: true});
    writeFileSync(caminhoLog, '{"area":"casca","msg":"SUMMA_CASCA REAL desk.configModo \\"config\\""}\n');
    let ativacoes = 0;
    const timer = setTimeout(() => {
      writeFileSync(caminhoLog, `${readFileSync(caminhoLog, 'utf8')}`
        + '{"area":"casca","msg":"SUMMA_CASCA REAL desk.menuNativo \\"sincronizado accelerators=6 conferir=true\\""}\n');
    }, 35);
    try {
      const texto = await apoio.esperarMenuNativoPorte({
        pid: 1, casca, limiteMs: 3000, ativar: async () => { ativacoes += 1; }, aguardar: () => dormir(10),
      });
      assert.match(texto, /desk\.menuNativo.*sincronizado accelerators=6/, 'texto do desk.log com a linha do menu');
      assert.ok(ativacoes >= 1, 'ativou o app enquanto esperava');
    } finally {
      clearTimeout(timer);
    }
  });
  await comBaseAsync(async (base) => {
    const casca = path.join(base, 'casca');
    mkdirSync(casca, {recursive: true});
    writeFileSync(path.join(casca, 'desk.log'), '{"area":"casca","msg":"vazio"}\n');
    await assert.rejects(() => apoio.esperarMenuNativoPorte({
      pid: 1, casca, limiteMs: 45, ativar: async () => {}, aguardar: () => dormir(10),
    }), (erro) => {
      assert.match(erro.message, /desk\.log sem menuNativo sincronizado/);
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, 'prazo sem menuNativo falha nomeando recebido/esperado');
  });
});
