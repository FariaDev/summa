// @ts-check
/* Telas de Setup de primeira abertura no runtime virgem (`setup-virgem` e
   `setup-virgem-1100`): validador próprio dos dois lados (aceita o setup
   virgem em pt-BR e reprova matéria já criada, Setup ausente e idioma
   errado), registro no índice, semente que só trava tema/idioma/limites
   (nada de matéria, PDF ou sessão) e prova de isolamento positiva pelo
   próprio app. Sem abrir o app.

   Comportamento da 1.5.3 citado:
   - needsSetup sem config/matéria: desk/config.cjs:340-343;
   - primeira abertura decide "setup": desk/src/setup/first-run-boot.mjs:14-18,
     desk/src/setup/first-run.mjs:132-137,
     desk/src/generated/firstrun.core.js:1547-1559;
   - get-config devolve config normalizada (runtimePath) e needsSetup:
     desk/src/boot-ipc-host.mts:105-108, desk/config.cjs:192-198,
     desk/src/desk-boot-config.mts:112-115 (seedConfig com runtimePath do env);
   - tela do Setup em #setup: desk/index.html:41, desk/src/main.mjs:775-780,
     desk/src/setup/first-run.mjs:447 (body[data-first-run]);
   - textos pt-BR do passo Boas-vindas: desk/src/setup/setup-markup.mjs:31,
     desk/src/setup/setup-flow.mjs:211-213,250-252,
     desk/src/setup/setup-view.mjs:347-349,374-375,
     desk/src/locales/pt-BR.json:2564,2585,2588,2622. */
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {NOMES_TELAS, TELAS} from '../scripts/par-telas/index.mjs';
import {ambienteIsoladoDaTela} from '../scripts/capturar-par-tela.mjs';
import {validarMetadadoPar, validarMetadadoParComparador} from '../scripts/estado-par-captura.mjs';
import {
  BOUNDS_SETUP_1100, BOUNDS_SETUP_1200, ESCOPO_SETUP,
  confirmarRuntimeFielVirgem, confirmarRuntimePorteVirgem,
  confirmarValidarEFotografarVirgem, exigirCaminhoIsoladoVirgem, exigirCaminhosDaTelaVirgem,
  metadadoDoParVirgem, prepararRuntimeVirgem, validarSetupVirgem,
} from '../scripts/par-telas/setup-virgem-apoio.mjs';

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CAMINHO_SETUP = 'body>section:nth-of-type(1)';
const CAMINHO_ABAS = 'body>header:nth-of-type(1)>div:nth-of-type(1)';
const TELAS_VIRGEM = ['setup-virgem', 'setup-virgem-1100'];
const LADOS = ['fiel', 'porte'];

function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs, rect: [0, 0, 100, 20], estilo: {}};
}

function abasPrimeiraAbertura() {
  return [
    linha('body', 'body', '', {}),
    linha('body>header:nth-of-type(1)', 'header', '', {}),
    linha(CAMINHO_ABAS, 'div', '', {id: 'course-tabs', role: 'tablist', 'aria-label': 'Matérias'}),
    linha(`${CAMINHO_ABAS}>button:nth-of-type(1)`, 'button', 'Livre', {role: 'tab'}),
    linha(`${CAMINHO_ABAS}>button:nth-of-type(2)`, 'button', 'Caderno', {id: 'review-tab', role: 'tab'}),
    linha(`${CAMINHO_ABAS}>button:nth-of-type(3)`, 'button', 'GeoGebra', {role: 'tab'}),
    linha(`${CAMINHO_ABAS}>button:nth-of-type(4)`, 'button', 'Livros', {id: 'livros-tab', role: 'tab'}),
  ];
}

function escopoSetupValido(tela = 'setup-virgem') {
  const base = `${CAMINHO_SETUP}>div:nth-of-type(2)>section:nth-of-type(1)`;
  const colunaCena = tela === 'setup-virgem-1100' ? [] : [
    linha(`${CAMINHO_SETUP}>div:nth-of-type(2)>div:nth-of-type(1)`, 'div', '', {}),
    linha(`${CAMINHO_SETUP}>div:nth-of-type(2)>div:nth-of-type(1)>p:nth-of-type(1)`, 'p', 'Vamos preparar a Summa.', {}),
  ];
  return [
    linha(CAMINHO_SETUP, 'section', '', {id: 'setup', 'aria-label': 'Primeira abertura'}),
    linha(`${CAMINHO_SETUP}>div:nth-of-type(1)`, 'div', '', {}),
    linha(`${CAMINHO_SETUP}>div:nth-of-type(2)`, 'div', '', {}),
    ...colunaCena,
    linha(base, 'section', '', {id: 'setup-card'}),
    linha(`${base}>div:nth-of-type(1)`, 'div', '', {}),
    linha(`${base}>div:nth-of-type(1)>h1:nth-of-type(1)`, 'h1', 'Boas-vindas à Summa.', {}),
    linha(`${base}>div:nth-of-type(1)>div:nth-of-type(1)`, 'div', '', {}),
    linha(`${base}>div:nth-of-type(1)>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Idioma da Summa', {}),
    linha(`${base}>div:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(1)`, 'div', '', {id: 'setup-language', role: 'radiogroup'}),
    linha(`${base}>div:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', '', {role: 'radio'}),
    linha(`${base}>div:nth-of-type(1)>div:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)>strong:nth-of-type(1)`, 'strong', 'Português', {}),
    linha(`${base}>div:nth-of-type(2)`, 'div', '', {}),
    linha(`${base}>div:nth-of-type(2)>button:nth-of-type(1)`, 'button', 'Começar', {}),
  ];
}

function contextoValido(lado, extra = {}, tela = 'setup-virgem') {
  const escopo = escopoSetupValido(tela);
  const todas = [...abasPrimeiraAbertura(), ...escopo];
  return {
    escopo,
    todas,
    contexto: {lado, todas, escopo: CAMINHO_SETUP, locale: 'pt-BR', ...extra},
  };
}

test('validador: aceita o Setup virgem pt-BR correto nos dois lados e nas duas telas', () => {
  for (const tela of TELAS_VIRGEM) {
    for (const lado of LADOS) {
      const {escopo, contexto} = contextoValido(lado, {}, tela);
      assert.doesNotThrow(() => TELAS[tela].validar(escopo, contexto), `${tela} ${lado}: aceita o Setup virgem`);
      assert.doesNotThrow(() => validarSetupVirgem(escopo, contexto, tela), `${tela} ${lado}: aceita direto`);
    }
  }
});

test('validador setup-virgem-1100: reprova se .setup-scene ou .setup-speech aparecerem', () => {
  for (const lado of LADOS) {
    const base = contextoValido(lado, {}, 'setup-virgem-1100');
    const comCena = [...base.escopo, linha(`${CAMINHO_SETUP}>div:nth-of-type(2)>div:nth-of-type(1)`, 'div', '', {})];
    const comFala = [...base.escopo, linha(`${CAMINHO_SETUP}>div:nth-of-type(2)>section:nth-of-type(1)>p:nth-of-type(1)`, 'p', 'Vamos preparar a Summa.', {})];
    assert.throws(() => validarSetupVirgem(comCena, {...base.contexto, todas: comCena}, 'setup-virgem-1100'), /cenaVisivel=true/);
    assert.throws(() => validarSetupVirgem(comFala, {...base.contexto, todas: comFala}, 'setup-virgem-1100'), /falaVisivel=true/);
  }
});

test('validador: reprova matéria já criada nos dois lados', () => {
  for (const tela of TELAS_VIRGEM) {
    for (const lado of LADOS) {
      const {escopo, todas, contexto} = contextoValido(lado);
      const comMateria = [...todas, linha(`${CAMINHO_ABAS}>button:nth-of-type(5)`, 'button', 'Estudo (B.1)', {role: 'tab'})];
      assert.throws(() => TELAS[tela].validar(escopo, {...contexto, todas: comMateria}), (erro) => {
        assert.match(erro.message, /matéria já criada/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        assert.ok(erro.message.includes(tela), `nome da tela na mensagem: ${erro.message}`);
        assert.ok(erro.message.includes(lado), `lado na mensagem: ${erro.message}`);
        return true;
      }, `${tela} ${lado}: reprova matéria já criada`);
    }
  }
});

test('validador: reprova Setup ausente nos dois lados', () => {
  for (const tela of TELAS_VIRGEM) {
    for (const lado of LADOS) {
      const {contexto} = contextoValido(lado);
      assert.throws(() => TELAS[tela].validar([], contexto), (erro) => {
        assert.match(erro.message, /Setup|despejo sem linhas/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, `${tela} ${lado}: escopo vazio`);
      const semSetup = escopoSetupValido().filter((l) => l.attrs?.id !== 'setup');
      assert.throws(() => TELAS[tela].validar(semSetup, contexto), (erro) => {
        assert.match(erro.message, /Setup/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, `${tela} ${lado}: escopo sem section#setup`);
    }
  }
});

test('validador: reprova idioma errado nos dois lados (locale e textos)', () => {
  for (const tela of TELAS_VIRGEM) {
    for (const lado of LADOS) {
      const {escopo, contexto} = contextoValido(lado);
      assert.throws(() => TELAS[tela].validar(escopo, {...contexto, locale: 'en-US'}), (erro) => {
        assert.match(erro.message, /idioma|locale/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, `${tela} ${lado}: locale en-US`);
      const traducao = new Map([
        ['Boas-vindas à Summa.', 'Welcome to Summa.'],
        ['Vamos preparar a Summa.', 'Let us set up Summa.'],
        ['Começar', 'Start'],
        ['Idioma da Summa', 'Summa language'],
        ['Português', 'English'],
      ]);
      const ingles = escopoSetupValido().map((l) => ({...l, texto: traducao.get(l.texto) ?? l.texto}));
      assert.throws(() => TELAS[tela].validar(ingles, contexto), (erro) => {
        assert.match(erro.message, /idioma|pt-BR/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, `${tela} ${lado}: textos em inglês com locale pt-BR`);
    }
  }
});

test('índice: setup-virgem e setup-virgem-1100 registradas com runtime virgem e limites travados', () => {
  for (const nome of TELAS_VIRGEM) {
    assert.ok(NOMES_TELAS.includes(nome), `${nome}: ausente em scripts/par-telas/index.mjs; esperado registrada`);
    const def = TELAS[nome];
    assert.equal(def.id, nome, `${nome}: id`);
    assert.equal(def.virgem, true, `${nome}: marcador virgem`);
    assert.equal(def.estado, undefined, `${nome}: runtime virgem não usa estado travado semeado`);
    assert.equal(def.localeSistema, 'pt-BR', `${nome}: idioma pt-BR por processo (fiel)`);
    assert.equal(def.escopo?.descricao, '#setup', `${nome}: escopo #setup`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    assert.ok(Array.isArray(def.porte?.ops), `${nome}: porte.ops`);
    assert.equal(typeof def.validar, 'function', `${nome}: validar`);
  }
  assert.deepEqual(TELAS['setup-virgem'].bounds, BOUNDS_SETUP_1200, 'setup-virgem: limites 1200×700');
  assert.deepEqual(TELAS['setup-virgem-1100'].bounds, BOUNDS_SETUP_1100, 'setup-virgem-1100: limites 1100×700');
  assert.equal(ESCOPO_SETUP.descricao, '#setup');
  const virgens = NOMES_TELAS.filter((n) => TELAS[n].virgem === true).sort();
  assert.deepEqual(virgens, ['setup-virgem', 'setup-virgem-1100'], 'só as duas telas novas usam o caminho virgem');
});

test('trava das outras telas intacta: caminho não-virgem continua com estado travado e guardas sintéticas', () => {
  const fonte = readFileSync(path.join(RAIZ_TAURI, 'scripts', 'capturar-par-tela.mjs'), 'utf8');
  assert.match(fonte, /ehVirgem\s*=/, 'o runner separa o caminho virgem por definição');
  assert.match(fonte, /montarEstadoTravado\(definicao\.estado/, 'telas não-virgem continuam montando o estado travado');
  assert.match(fonte, /conferirSementeSintetica\(/, 'telas não-virgem continuam com a guarda da semente sintética');
  assert.match(fonte, /exigirMateriaSintetica\(/, 'telas não-virgem continuam exigindo a matéria sintética');
  const outras = NOMES_TELAS.filter((n) => TELAS[n].virgem !== true);
  assert.ok(outras.length >= 34, `recebido ${outras.length} telas não-virgem; esperado >= 34 no caminho travado`);
});

test('semente virgem: só tema, idioma pt-BR e limites nos dois lados; nada de matéria/PDF/sessão', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'setup-virgem-semente-'));
  try {
    const fiel = path.join(base, 'fiel');
    const porte = path.join(base, 'porte');
    mkdirSync(fiel);
    mkdirSync(porte);
    prepararRuntimeVirgem({lado: 'fiel', raiz: fiel, tema: 'escuro', bounds: BOUNDS_SETUP_1200});
    assert.deepEqual(readdirSync(fiel), ['desk.json'], 'fiel: só desk.json');
    assert.deepEqual(JSON.parse(readFileSync(path.join(fiel, 'desk.json'), 'utf8')),
      {theme: 'dark', uiLanguage: 'pt-BR', bounds: BOUNDS_SETUP_1200}, 'fiel: só tema, idioma e limites');
    prepararRuntimeVirgem({lado: 'porte', raiz: porte, tema: 'claro', bounds: BOUNDS_SETUP_1100});
    assert.deepEqual(readdirSync(porte).sort(), ['estado.json', 'janela-limites.json'], 'porte: só estado e limites');
    assert.deepEqual(JSON.parse(readFileSync(path.join(porte, 'estado.json'), 'utf8')),
      {theme: 'light', uiLanguage: 'pt-BR'}, 'porte: só tema e idioma em estado.json');
    assert.deepEqual(JSON.parse(readFileSync(path.join(porte, 'janela-limites.json'), 'utf8')),
      BOUNDS_SETUP_1100, 'porte: limites em janela-limites.json');
    for (const raiz of [fiel, porte]) {
      for (const proibido of ['config.json', 'review.json', 'review-schedule.json', 'study-stats.json',
        'pdf-notes.json', 'conversations', 'estudo', 'livros', 'fake-seed.json']) {
        assert.equal(existsSync(path.join(raiz, proibido)), false, `${path.basename(raiz)}: ${proibido} ausente no runtime virgem`);
      }
    }
    assert.throws(() => prepararRuntimeVirgem({lado: 'outro', raiz: fiel, tema: 'claro', bounds: BOUNDS_SETUP_1200}),
      (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message), 'lado inválido nomeia recebido/esperado');
    assert.throws(() => prepararRuntimeVirgem({lado: 'fiel', raiz: fiel, tema: 'sistema', bounds: BOUNDS_SETUP_1200}),
      (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message), 'tema inválido nomeia recebido/esperado');
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
});

test('confirmação fiel: aceita o runtime da base isolada com needsSetup e sem matérias; reprova divergências e caminho do app fora da regra', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'setup-virgem-runtime-'));
  try {
    const runtime = path.join(base, 'runtime');
    mkdirSync(runtime);
    const opcoes = {base, casaReal: path.join(base, 'casa-falsa'), plataforma: 'darwin'};
    const info = {config: {runtimePath: runtime, courses: []}, needsSetup: true, visibleCourses: []};
    const ok = confirmarRuntimeFielVirgem(info, runtime, opcoes);
    assert.equal(ok.ok, true, 'confirma o runtime da base isolada');
    assert.equal(path.resolve(ok.runtimePath), path.resolve(runtime), 'runtime confirmado igual à base');
    assert.equal(ok.needsSetup, true);
    const fora = path.join(base, 'fora', 'runtime');
    mkdirSync(fora, {recursive: true});
    const real = path.join(opcoes.casaReal, 'Library', 'Application Support', 'Summa Nativo');
    mkdirSync(real, {recursive: true});
    const casos = [
      ['runtimePath de outra base', {config: {runtimePath: fora, courses: []}, needsSetup: true, visibleCourses: []}],
      ['needsSetup false', {config: {runtimePath: runtime, courses: []}, needsSetup: false, visibleCourses: []}],
      ['matéria visível', {config: {runtimePath: runtime, courses: []}, needsSetup: true, visibleCourses: [{id: 'curso-b1', name: 'Estudo (B.1)'}]}],
      ['matéria no config', {config: {runtimePath: runtime, courses: [{id: 'curso-b1'}]}, needsSetup: true, visibleCourses: []}],
      ['info ausente', null],
      ['runtime devolvido pelo app em pasta real', {config: {runtimePath: real, courses: []}, needsSetup: true, visibleCourses: []}],
    ];
    for (const [rotulo, ruim] of casos) {
      assert.throws(() => confirmarRuntimeFielVirgem(ruim, runtime, opcoes), (erro) => {
        assert.match(erro.message, /runtime virgem fiel/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, rotulo);
    }
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
});

test('confirmação porte: exige sonda e caminho do app dentro da base isolada; reprova ausência, pasta real e symlink', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'setup-virgem-porte-'));
  try {
    const linhaLog = (msg) => `${JSON.stringify({ts: '2026-12-14T15:00:00.000Z', level: 'info', area: 'casca', msg})}\n`;
    const opcoes = {base, casaReal: path.join(base, 'casa-falsa'), plataforma: 'darwin'};
    const casca = path.join(base, 'runtime');
    const nativo = path.join(casca, 'conversations', 'opencode-00000000-0000-4000-8000-000000000001.json');
    const estadoApp = (nativePath) => `${JSON.stringify({theme: 'light', uiLanguage: 'pt-BR', free: {activeId: 'sessao-1', sessions: {'sessao-1': {nativePath}}, workspaces: {'sessao-1': {nativePath}}}})}\n`;
    mkdirSync(path.join(casca, 'ggb-kept'), {recursive: true});
    writeFileSync(path.join(casca, 'estado.json'), estadoApp(nativo));
    writeFileSync(path.join(casca, 'desk.log'),
      linhaLog('SUMMA_CASCA REAL desk.livre.boot sessao-1 ' + nativo)
      + linhaLog('SUMMA_CASCA REAL desk.estrutura "inicio locale=pt-BR"')
      + linhaLog('SUMMA_CASCA REAL desk.estrutura "gravado b64=123"')
      + linhaLog('SUMMA_CASCA REAL desk.estrutura "fim"'));
    writeFileSync(path.join(casca, 'ggb-kept', 'sonda-estrutura.kept.json'), '[]');
    const ok = confirmarRuntimePorteVirgem(casca, opcoes);
    assert.equal(ok.ok, true, 'confirma a sonda e o caminho do app na base isolada');
    assert.equal(ok.arquivoSonda, 'ggb-kept/sonda-estrutura.kept.json');
    assert.equal(ok.runtimeDevolvido, realpathSync(casca), 'caminho do app resolve para a casca');

    const semSonda = path.join(base, 'sem-sonda');
    mkdirSync(semSonda, {recursive: true});
    writeFileSync(path.join(semSonda, 'estado.json'), estadoApp(path.join(semSonda, 'conversations', 'opencode-x.json')));
    writeFileSync(path.join(semSonda, 'desk.log'),
      linhaLog('SUMMA_CASCA REAL desk.estrutura "inicio locale=pt-BR"')
      + linhaLog('SUMMA_CASCA REAL desk.estrutura "fim"'));
    assert.throws(() => confirmarRuntimePorteVirgem(semSonda, {...opcoes, base: semSonda}), (erro) => {
      assert.match(erro.message, /runtime virgem porte/);
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, 'sem arquivo da sonda nem reserva base64 reprova');

    const semLog = path.join(base, 'sem-log');
    mkdirSync(path.join(semLog, 'ggb-kept'), {recursive: true});
    writeFileSync(path.join(semLog, 'ggb-kept', 'sonda-estrutura.kept.json'), '[]');
    writeFileSync(path.join(semLog, 'estado.json'), estadoApp(path.join(semLog, 'conversations', 'opencode-x.json')));
    writeFileSync(path.join(semLog, 'desk.log'), linhaLog('outra coisa'));
    assert.throws(() => confirmarRuntimePorteVirgem(semLog, {...opcoes, base: semLog}), (erro) => {
      assert.match(erro.message, /desk\.log/);
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, 'desk.log sem as linhas do app reprova');

    const semCaminhoApp = path.join(base, 'sem-caminho-app');
    mkdirSync(path.join(semCaminhoApp, 'ggb-kept'), {recursive: true});
    writeFileSync(path.join(semCaminhoApp, 'ggb-kept', 'sonda-estrutura.kept.json'), '[]');
    writeFileSync(path.join(semCaminhoApp, 'estado.json'), `${JSON.stringify({theme: 'light'})}\n`);
    writeFileSync(path.join(semCaminhoApp, 'desk.log'),
      linhaLog('SUMMA_CASCA REAL desk.estrutura "inicio locale=pt-BR"')
      + linhaLog('SUMMA_CASCA REAL desk.estrutura "fim"'));
    assert.throws(() => confirmarRuntimePorteVirgem(semCaminhoApp, {...opcoes, base: semCaminhoApp}), (erro) => {
      assert.match(erro.message, /caminho/);
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, 'sem caminho devolvido pelo app reprova');

    const real = path.join(opcoes.casaReal, 'Library', 'Application Support', 'Summa Nativo');
    mkdirSync(real, {recursive: true});
    const nativoReal = path.join(real, 'conversations', 'opencode-00000000-0000-4000-8000-000000000001.json');
    const cascaRealDevolvida = path.join(base, 'app-aponta-pasta-real');
    mkdirSync(path.join(cascaRealDevolvida, 'ggb-kept'), {recursive: true});
    writeFileSync(path.join(cascaRealDevolvida, 'ggb-kept', 'sonda-estrutura.kept.json'), '[]');
    writeFileSync(path.join(cascaRealDevolvida, 'estado.json'), estadoApp(nativoReal));
    writeFileSync(path.join(cascaRealDevolvida, 'desk.log'),
      linhaLog('SUMMA_CASCA REAL desk.estrutura "inicio locale=pt-BR"')
      + linhaLog('SUMMA_CASCA REAL desk.estrutura "fim"'));
    assert.throws(() => confirmarRuntimePorteVirgem(cascaRealDevolvida, opcoes), (erro) => {
      assert.match(erro.message, /dados reais/);
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, 'caminho devolvido pelo app em pasta real reprova');

    const baseLink = path.join(base, 'app-aponta-symlink-real');
    const cascaLink = path.join(baseLink, 'runtime');
    mkdirSync(path.join(cascaLink, 'ggb-kept'), {recursive: true});
    const tipoLink = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(real, path.join(cascaLink, 'conversations'), tipoLink);
    const nativoLink = path.join(cascaLink, 'conversations', 'opencode-00000000-0000-4000-8000-000000000001.json');
    writeFileSync(path.join(cascaLink, 'ggb-kept', 'sonda-estrutura.kept.json'), '[]');
    writeFileSync(path.join(cascaLink, 'estado.json'), estadoApp(nativoLink));
    writeFileSync(path.join(cascaLink, 'desk.log'),
      linhaLog('SUMMA_CASCA REAL desk.estrutura "inicio locale=pt-BR"')
      + linhaLog('SUMMA_CASCA REAL desk.estrutura "fim"'));
    assert.throws(() => confirmarRuntimePorteVirgem(cascaLink, {...opcoes, base: baseLink}), (erro) => {
      assert.match(erro.message, /dados reais/);
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, 'caminho devolvido pelo app via symlink para pasta real reprova');

    const baseLog = path.join(base, 'base-log');
    const cascaLog = path.join(baseLog, 'runtime');
    mkdirSync(path.join(cascaLog, 'ggb-kept'), {recursive: true});
    writeFileSync(path.join(cascaLog, 'ggb-kept', 'sonda-estrutura.kept.json'), '[]');
    writeFileSync(path.join(cascaLog, 'estado.json'), `${JSON.stringify({theme: 'light'})}\n`);
    writeFileSync(path.join(cascaLog, 'desk.log'),
      linhaLog('SUMMA_CASCA REAL desk.livre.boot sessao-1 ' + path.join(cascaLog, 'conversations', 'opencode-00000000-0000-4000-8000-000000000001.json'))
      + linhaLog('SUMMA_CASCA REAL desk.estrutura "inicio locale=pt-BR"')
      + linhaLog('SUMMA_CASCA REAL desk.estrutura "fim"'));
    const okLog = confirmarRuntimePorteVirgem(cascaLog, {...opcoes, base: baseLog});
    assert.equal(okLog.ok, true, 'caminho do app pelo desk.log (livre.boot) confirma');
    assert.equal(okLog.runtimeDevolvido, realpathSync(cascaLog));
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
});

test('metadado virgem: válido só com confirmação dos dois lados', () => {
  const okF = {ok: true, runtimePath: '/x'};
  const okP = {ok: true, arquivoSonda: 'ggb-kept/sonda-estrutura.kept.json'};
  assert.deepEqual(metadadoDoParVirgem({confirmacao: okF}, {confirmacao: okP}),
    {tipo: 'runtime-virgem', fiel: okF, porte: okP, valido: true});
  assert.equal(metadadoDoParVirgem({confirmacao: okF}, {confirmacao: null}).valido, false);
  assert.equal(metadadoDoParVirgem({confirmacao: {ok: false}}, {confirmacao: okP}).valido, false);
});

test('ordem da foto nos dois lados: confirmação falha = 0 fotos; validação falha = 0 fotos; tudo certo = 1 foto depois das duas', async () => {
  for (const lado of LADOS) {
    const eventos = [];
    const confirmarOk = async () => { eventos.push('confirmar'); return {ok: true, lado}; };
    const validarOk = async (confirmacao) => { eventos.push('validar'); assert.equal(confirmacao.lado, lado); return {despejo: true}; };
    const fotografar = async () => { eventos.push('fotografar'); };
    await assert.rejects(
      confirmarValidarEFotografarVirgem({
        lado,
        confirmar: async () => { eventos.push('confirmar'); throw new Error(`confirmação falhou (${lado})`); },
        validar: validarOk,
        fotografar,
      }),
      new RegExp(`confirmação falhou \\(${lado}\\)`),
    );
    assert.deepEqual(eventos, ['confirmar'], `${lado}: confirmação falha = 0 fotos`);
    eventos.length = 0;
    await assert.rejects(
      confirmarValidarEFotografarVirgem({
        lado,
        confirmar: confirmarOk,
        validar: async () => { eventos.push('validar'); throw new Error(`validação falhou (${lado})`); },
        fotografar,
      }),
      new RegExp(`validação falhou \\(${lado}\\)`),
    );
    assert.deepEqual(eventos, ['confirmar', 'validar'], `${lado}: validação falha = 0 fotos`);
    eventos.length = 0;
    let fotos = 0;
    const resultado = await confirmarValidarEFotografarVirgem({
      lado,
      confirmar: confirmarOk,
      validar: validarOk,
      fotografar: async () => { eventos.push('fotografar'); fotos += 1; },
    });
    assert.equal(fotos, 1, `${lado}: tudo certo = 1 foto`);
    assert.deepEqual(eventos, ['confirmar', 'validar', 'fotografar'], `${lado}: foto depois das duas`);
    assert.equal(resultado.confirmacao.lado, lado);
  }
});

test('ambiente das telas virgens: SUMMA_NATIVO_CASCA_VIRGEM herdada sai nas duas telas e segue nas outras', () => {
  const iso = {
    base: '/tmp/base-iso', userDataDir: '/tmp/base-iso/user-data', homeIso: '/tmp/base-iso/home',
    tmpDir: '/tmp/base-iso/tmp', runtimeDir: '/tmp/base-iso/runtime',
  };
  for (const herdada of ['0', '1', '']) {
    const ambienteBase = {PATH: '/usr/bin', SUMMA_NATIVO_CASCA_VIRGEM: herdada};
    for (const tela of TELAS_VIRGEM) {
      for (const lado of LADOS) {
        const amb = ambienteIsoladoDaTela(iso, TELAS[tela], lado, {tema: 'claro', raiz: iso.runtimeDir}, {ambienteBase, plataforma: 'linux'});
        assert.equal(Object.prototype.hasOwnProperty.call(amb, 'SUMMA_NATIVO_CASCA_VIRGEM'), false,
          `${tela} (${lado}): herdada ${JSON.stringify(herdada)} removida (não força =1)`);
      }
    }
    for (const nome of ['busca', 'menu-pt', 'sidechat-chip']) {
      const amb = ambienteIsoladoDaTela(iso, TELAS[nome], 'fiel', {tema: 'claro', raiz: iso.runtimeDir}, {ambienteBase, plataforma: 'linux'});
      assert.equal(amb.SUMMA_NATIVO_CASCA_VIRGEM, herdada, `${nome}: herdada ${JSON.stringify(herdada)} preservada`);
    }
  }
});

test('recusa de caminho nos dois lados: fora da base, pasta real, runtimePath do config real e symlink (sintéticos)', () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'setup-virgem-caminhos-'));
  try {
    const casaFalsa = path.join(raiz, 'casa-sintetica');
    const base = path.join(raiz, 'base-isolada');
    const runtime = path.join(base, 'runtime');
    const userData = path.join(base, 'user-data');
    mkdirSync(runtime, {recursive: true});
    mkdirSync(userData, {recursive: true});
    const opcoes = {casaReal: casaFalsa, plataforma: 'darwin'};
    const iso = {base, runtimeDir: runtime, userDataDir: userData};
    for (const lado of LADOS) {
      assert.doesNotThrow(() => exigirCaminhosDaTelaVirgem(lado, iso, opcoes), `${lado}: caminhos da base aceitos`);
      assert.equal(typeof exigirCaminhoIsoladoVirgem(runtime, {base, ...opcoes}), 'string', `${lado}: devolve o caminho real`);
    }
    const fora = path.join(raiz, 'fora', 'runtime');
    mkdirSync(fora, {recursive: true});
    for (const lado of LADOS) {
      assert.throws(() => exigirCaminhosDaTelaVirgem(lado, {base, runtimeDir: fora, userDataDir: userData}, opcoes), (erro) => {
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        assert.match(erro.message, /base isolada/);
        return true;
      }, `${lado}: runtime fora da base`);
    }
    assert.throws(() => exigirCaminhosDaTelaVirgem('fiel', {base, runtimeDir: runtime, userDataDir: fora}, opcoes), (erro) => {
      assert.match(erro.message, /user-data/);
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, 'fiel: user-data fora da base');
    const real = path.join(casaFalsa, 'Library', 'Application Support', 'Summa Nativo');
    mkdirSync(real, {recursive: true});
    for (const lado of LADOS) {
      assert.throws(() => exigirCaminhosDaTelaVirgem(lado, {base, runtimeDir: real, userDataDir: userData}, opcoes), (erro) => {
        assert.match(erro.message, /dados reais/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, `${lado}: runtime em pasta real`);
    }
    const pastaMesa = path.join(casaFalsa, 'Library', 'Application Support', 'Mesa de Estudos');
    const runtimeConfigReal = path.join(raiz, 'runtime-do-config-real');
    mkdirSync(pastaMesa, {recursive: true});
    mkdirSync(runtimeConfigReal, {recursive: true});
    writeFileSync(path.join(pastaMesa, 'config.json'), `${JSON.stringify({runtimePath: runtimeConfigReal})}\n`);
    for (const lado of LADOS) {
      assert.throws(() => exigirCaminhosDaTelaVirgem(lado, {base, runtimeDir: runtimeConfigReal, userDataDir: userData}, opcoes), (erro) => {
        assert.match(erro.message, /dados reais/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, `${lado}: runtime no runtimePath do config real`);
    }
    const tipoLink = process.platform === 'win32' ? 'junction' : 'dir';
    const linkReal = path.join(base, 'runtime-link-real');
    symlinkSync(real, linkReal, tipoLink);
    for (const lado of LADOS) {
      assert.throws(() => exigirCaminhosDaTelaVirgem(lado, {base, runtimeDir: linkReal, userDataDir: userData}, opcoes), (erro) => {
        assert.match(erro.message, /dados reais/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, `${lado}: symlink para pasta real`);
    }
    const foraNaoReal = path.join(raiz, 'fora-nao-real');
    mkdirSync(foraNaoReal, {recursive: true});
    const linkFora = path.join(base, 'runtime-link-fora');
    symlinkSync(foraNaoReal, linkFora, tipoLink);
    for (const lado of LADOS) {
      assert.throws(() => exigirCaminhosDaTelaVirgem(lado, {base, runtimeDir: linkFora, userDataDir: userData}, opcoes), (erro) => {
        assert.match(erro.message, /base isolada/);
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, `${lado}: symlink para fora da base`);
    }
    const dentro = path.join(base, 'outra-pasta');
    mkdirSync(dentro, {recursive: true});
    const linkDentro = path.join(base, 'runtime-link-dentro');
    symlinkSync(dentro, linkDentro, tipoLink);
    for (const lado of LADOS) {
      assert.doesNotThrow(() => exigirCaminhosDaTelaVirgem(lado, {base, runtimeDir: linkDentro, userDataDir: userData}, opcoes),
        `${lado}: symlink para dentro da base aceito`);
    }
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
});

test('runner virgem: recusa de caminho antes do launch, pipeline e ambiente nos dois lados', () => {
  const fonte = readFileSync(path.join(RAIZ_TAURI, 'scripts', 'capturar-par-tela.mjs'), 'utf8');
  const iFiel = fonte.indexOf('async function capturarFiel');
  const iPorte = fonte.indexOf('async function capturarPorte');
  const iExec = fonte.indexOf('async function executar');
  const fiel = fonte.slice(iFiel, iPorte);
  const porte = fonte.slice(iPorte, iExec);
  assert.ok(fiel.includes("exigirCaminhosDaTelaVirgem('fiel', iso)"), 'fiel chama a recusa de caminho');
  assert.ok(porte.includes("exigirCaminhosDaTelaVirgem('porte', iso)"), 'porte chama a recusa de caminho');
  assert.ok(fiel.indexOf("exigirCaminhosDaTelaVirgem('fiel', iso)") < fiel.indexOf('lancarAppIsolado'),
    'fiel: recusa de caminho antes do launch');
  assert.ok(porte.indexOf("exigirCaminhosDaTelaVirgem('porte', iso)") < porte.indexOf('lancarAppIsolado'),
    'porte: recusa de caminho antes do launch');
  assert.ok(fiel.includes('confirmarValidarEFotografarVirgem('), 'fiel: pipeline confirma→valida→foto');
  assert.ok(porte.includes('confirmarValidarEFotografarVirgem('), 'porte: pipeline confirma→valida→foto');
  assert.ok(fiel.includes("ambienteIsoladoDaTela(iso, definicao, 'fiel'"), 'fiel: ambiente isolado da tela');
  assert.ok(porte.includes("ambienteIsoladoDaTela(iso, definicao, 'porte'"), 'porte: ambiente isolado da tela');
});

test('comparador runtime-virgem: aceita só com fiel.ok, porte.ok, valido=true e runtimes na base isolada', () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'setup-meta-ok-'));
  try {
    const casaReal = path.join(raiz, 'casa-real');
    const baseFiel = path.join(raiz, 'base-fiel');
    const basePorte = path.join(raiz, 'base-porte');
    const runtimeFiel = path.join(baseFiel, 'runtime');
    const runtimePorte = path.join(basePorte, 'runtime');
    mkdirSync(casaReal, {recursive: true});
    mkdirSync(runtimeFiel, {recursive: true});
    mkdirSync(runtimePorte, {recursive: true});
    const opcoes = {casaReal, plataforma: 'darwin'};
    const caminho = path.join(raiz, 'estado.json');
    writeFileSync(caminho, `${JSON.stringify({
      tipo: 'runtime-virgem',
      fiel: {ok: true, runtimePath: runtimeFiel, base: baseFiel},
      porte: {ok: true, runtimeDevolvido: runtimePorte, base: basePorte},
      valido: true,
    })}\n`);
    const ok = validarMetadadoParComparador(caminho, opcoes);
    assert.equal(ok.ok, true);
    assert.equal(ok.tipo, 'runtime-virgem');
    assert.equal(ok.estado, 'runtime-virgem');
    const okPar = validarMetadadoPar(caminho, opcoes);
    assert.equal(okPar.ok, true, 'validarMetadadoPar aceita runtime-virgem com as mesmas exigências');
    assert.equal(okPar.tipo, 'runtime-virgem');
    const caminhoFixture = path.join(raiz, 'estado-fixture.json');
    writeFileSync(caminhoFixture, `${JSON.stringify({
      tipo: 'runtime-virgem',
      origem: 'fixture-ci',
      fiel: {ok: true, runtimePath: runtimeFiel, base: baseFiel},
      porte: {ok: true, runtimeDevolvido: runtimePorte, base: basePorte},
      valido: true,
    })}\n`);
    assert.equal(validarMetadadoPar(caminhoFixture, opcoes).ok, false, 'validarMetadadoPar segue recusando fixture-ci');
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
});

test('comparador runtime-virgem: reprova ok=false, valido=false, caminho fora da base, realpath para fora e dados reais', () => {
  const raiz = mkdtempSync(path.join(tmpdir(), 'setup-meta-bad-'));
  try {
    const casaReal = path.join(raiz, 'casa-real');
    const dadosReais = path.join(casaReal, 'Library', 'Application Support', 'Mesa de Estudos');
    const baseFiel = path.join(raiz, 'base-fiel');
    const basePorte = path.join(raiz, 'base-porte');
    const fora = path.join(raiz, 'fora');
    const runtimeFiel = path.join(baseFiel, 'runtime');
    const runtimePorte = path.join(basePorte, 'runtime');
    const linkFora = path.join(baseFiel, 'runtime-link-fora');
    mkdirSync(dadosReais, {recursive: true});
    mkdirSync(runtimeFiel, {recursive: true});
    mkdirSync(runtimePorte, {recursive: true});
    mkdirSync(fora, {recursive: true});
    const tipoLink = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(fora, linkFora, tipoLink);
    const opcoes = {casaReal, plataforma: 'darwin'};
    const baseOk = {
      tipo: 'runtime-virgem',
      fiel: {ok: true, runtimePath: runtimeFiel, base: baseFiel},
      porte: {ok: true, runtimeDevolvido: runtimePorte, base: basePorte},
      valido: true,
    };
    const casos = [
      ['valido=false', {...baseOk, valido: false}, /valido=false/],
      ['fiel.ok=false', {...baseOk, fiel: {...baseOk.fiel, ok: false}}, /fiel\.ok=false/],
      ['porte.ok=false', {...baseOk, porte: {...baseOk.porte, ok: false}}, /porte\.ok=false/],
      ['fiel fora da base', {...baseOk, fiel: {...baseOk.fiel, runtimePath: fora}}, /fora da base isolada/],
      ['porte fora da base', {...baseOk, porte: {...baseOk.porte, runtimeDevolvido: fora}}, /fora da base isolada/],
      ['fiel symlink para fora', {...baseOk, fiel: {...baseOk.fiel, runtimePath: linkFora}}, /fora da base isolada/],
      ['fiel em dados reais', {...baseOk, fiel: {...baseOk.fiel, runtimePath: dadosReais, base: casaReal}}, /pasta de dados real/],
      ['porte em dados reais', {...baseOk, porte: {...baseOk.porte, runtimeDevolvido: dadosReais, base: casaReal}}, /pasta de dados real/],
      ['base ausente', {...baseOk, fiel: {ok: true, runtimePath: runtimeFiel}}, /base isolada ausente/],
    ];
    for (const [nome, meta, re] of casos) {
      const caminho = path.join(raiz, 'estado-bad.json');
      writeFileSync(caminho, `${JSON.stringify(meta)}\n`);
      const res = validarMetadadoParComparador(caminho, opcoes);
      assert.equal(res.ok, false, `${nome}: comparador deveria reprovar`);
      assert.match(res.mensagem, re, `${nome}: mensagem inesperada: ${res.mensagem}`);
      const resPar = validarMetadadoPar(caminho, opcoes);
      assert.equal(resPar.ok, false, `${nome}: validarMetadadoPar deveria reprovar`);
      assert.match(resPar.mensagem, re, `${nome}: mensagem inesperada (par): ${resPar.mensagem}`);
    }
  } finally {
    rmSync(raiz, {recursive: true, force: true});
  }
});
