// @ts-check
/* Telas de Configurações no par travado (`config-materias`, `config-leitores`,
   `config-abas`, `config-recursos`, `config-aparencia`, `config-pastas` e
   `config-en`): registro no índice, estado travado reaproveitado
   (`caderno-vazio`), mesma semente/janela/gesto dos dois lados e validadores
   próprios que aceitam o diálogo aberto na seção certa e recusam diálogo
   fechado, seção errada e idioma errado nos dois lados. Não abre o app nem
   roda captura. */
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {INSTANTE_CONGELADO_MS, conferirEstadoTravado, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';
import {opcoesDeIdiomaDaTela} from '../scripts/par-estrutural.mjs';
import {NOMES_TELAS, TELAS} from '../scripts/par-telas/index.mjs';

const TELAS_CONFIG = ['config-materias', 'config-leitores', 'config-abas', 'config-recursos', 'config-aparencia', 'config-pastas', 'config-en'];
const SECAO = {
  'config-materias': 'materias', 'config-leitores': 'leitores', 'config-abas': 'abas',
  'config-recursos': 'mesa', 'config-aparencia': 'avisos', 'config-pastas': 'pastas', 'config-en': 'avisos',
};
const IDIOMA = {'config-en': 'en'};
const LOCALE = {
  'config-materias': 'pt-BR', 'config-leitores': 'pt-BR', 'config-abas': 'pt-BR', 'config-recursos': 'pt-BR',
  'config-aparencia': 'pt-BR', 'config-pastas': 'pt-BR', 'config-en': 'en-US',
};
const BOUNDS = {x: 40, y: 50, width: 1100, height: 700};
const FRACOES_ABA = {materias: '0.2486', leitores: '0.3086', abas: '0.3686', mesa: '0.4286', avisos: '0.4886', pastas: '0.5486'};
const PASTA_CURSO_MATERIAS = 'materia-sintetica-b1';
const COFRE_PASTAS = '/sintetico/cofre';

const ROTULOS = {
  pt: {
    titulo: 'Configurações', navAria: 'Seções das configurações', busca: 'Buscar',
    secoes: {materias: 'Matérias', leitores: 'Leitores', abas: 'Abas', mesa: 'Recursos da mesa', avisos: 'Aparência e avisos', pastas: 'Pastas e programas'},
  },
  en: {
    titulo: 'Settings', navAria: 'Settings sections', busca: 'Search',
    secoes: {materias: 'Courses', leitores: 'Readers', abas: 'Tabs', mesa: 'Summa features', avisos: 'Appearance and notices', pastas: 'Folders and programs'},
  },
};

const ANCORAS = {
  materias: {
    ids: ['settings-sec-materias', 'set-materias', 'cfg-courses', 'cfg-add-course'],
    textos: {pt: ['Adicionar matéria', 'Nome', 'Pasta dos PDFs'], en: ['Add course', 'Name', 'PDF folder']},
  },
  leitores: {
    ids: ['settings-sec-leitores', 'set-leitores', 'cfg-layout', 'cfg-layout-count', 'cfg-layout-count-1', 'cfg-layout-count-2',
      'cfg-layout-panel-1', 'cfg-layout-label-1', 'cfg-layout-prefer-add-1', 'cfg-layout-printed-1'],
    textos: {pt: ['Leitores de PDF', 'Um leitor', 'Dois leitores', 'Como funciona'], en: ['PDF readers', 'One reader', 'Two readers', 'How it works']},
  },
  abas: {
    ids: ['settings-sec-abas', 'set-abas', 'cfg-tabs-preview', 'cfg-desk-notebookTab', 'cfg-desk-geogebraTab',
      'cfg-desk-booksTab', 'cfg-desk-freeTab', 'cfg-desk-planTab'],
    textos: {pt: ['Caderno', 'Livros', 'Livre', 'Plano', 'GeoGebra'], en: ['Notebook', 'Books', 'Explore', 'Plan', 'GeoGebra']},
  },
  mesa: {
    ids: ['settings-sec-mesa', 'set-mesa', 'cfg-title', 'cfg-desk-endDay', 'cfg-desk-studyContext',
      'cfg-desk-calculator', 'cfg-passivity-notice', 'cfg-web-search'],
    textos: {
      pt: ['Título da janela', 'Encerrar por hoje e retomada', 'Calculadora no pé do tutor', 'Aviso de respostas sem tentativa', 'Busca na web do tutor'],
      en: ['Window title', 'End the day and pick up again', 'Calculator under the tutor', 'Notice for replies without an attempt', 'Tutor web search'],
    },
  },
  avisos: {
    ids: ['settings-sec-avisos', 'set-avisos', 'ui-language', 'tutor-language', 'theme-mode', 'accent-mode', 'density-row',
      'density-mode', 'notify-mode', 'notify-sound', 'notify-desktop', 'notify-focused', 'reading-group', 'reading-size',
      'reading-width', 'code-size', 'pdf-dark', 'a11y-mode', 'a11y-label', 'a11y-scale', 'a11y-motion', 'a11y-contrast', 'a11y-underline'],
    textos: {
      pt: ['Idioma', 'Tema', 'Densidade', 'Avisos de conclusão', 'Leitura', 'Acessibilidade'],
      en: ['Language', 'Theme', 'Density', 'Accent color', 'Completion alerts', 'Reading', 'Accessibility'],
    },
  },
  pastas: {
    ids: ['settings-sec-pastas', 'set-pastas', 'cfg-vault', 'cfg-vault-browse', 'cfg-xournal', 'cfg-xournal-browse',
      'cfg-xournal-clear', 'cfg-opencode-providers', 'cfg-free-models', 'cfg-opencode-key', 'cfg-opencode-save', 'cfg-opencode-create'],
    textos: {
      pt: ['Caminhos', 'Pasta do vault / dados', 'Programas do tutor', 'Modelos gratuitos (OpenCode Zen)', 'Escolher', 'Limpar'],
      en: ['Paths', 'Vault / data folder', 'Tutor engines', 'Free models (OpenCode Zen)', 'Choose', 'Clear'],
    },
  },
};

function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs};
}

function linhasConfig(secao, idioma) {
  const rot = ROTULOS[idioma];
  const ancoras = ANCORAS[secao];
  const dlg = 'body>dialog:nth-of-type(8)';
  const form = `${dlg}>form:nth-of-type(1)`;
  const nav = `${form}>nav:nth-of-type(1)`;
  const tabs = `${nav}>div:nth-of-type(1)`;
  const body = `${form}>div:nth-of-type(2)`;
  const sec = `${body}>section:nth-of-type(1)`;
  const linhas = [
    linha(dlg, 'dialog', '', {id: 'settings-dialog'}),
    linha(`${nav}>h2:nth-of-type(1)`, 'h2', rot.titulo, {id: 'settings-title'}),
    linha(nav, 'nav', '', {'aria-label': rot.navAria}),
    linha(tabs, 'div', '', {id: 'settings-tabs'}),
    linha(`${nav}>label:nth-of-type(1)>input:nth-of-type(1)`, 'input', '', {
      id: 'settings-search', type: 'search', placeholder: rot.busca, 'aria-label': rot.busca, value: '',
    }),
    linha(sec, 'section', '', {id: `settings-sec-${secao}`}),
    linha(`${sec}>div:nth-of-type(1)>h3:nth-of-type(1)`, 'h3', rot.secoes[secao], {id: `set-${secao}`}),
  ];
  for (const nome of Object.keys(rot.secoes)) {
    linhas.push(linha(`${tabs}>button:nth-of-type(1)`, 'button', rot.secoes[nome], {id: `settings-tab-${nome}`}));
  }
  for (const id of ancoras.ids) {
    if (id === `settings-sec-${secao}` || id === `set-${secao}`) continue;
    linhas.push(linha(`${sec}>div:nth-of-type(2)`, 'div', '', {id}));
  }
  for (const texto of ancoras.textos[idioma]) {
    linhas.push(linha(`${sec}>div:nth-of-type(3)>span:nth-of-type(1)`, 'span', texto, {}));
  }
  if (secao === 'materias') {
    linhas.push(linha(`${sec}>div:nth-of-type(4)>input:nth-of-type(1)`, 'input', '', {
      placeholder: idioma === 'pt' ? 'Nome' : 'Name',
      'aria-label': idioma === 'pt' ? 'Nome da matéria' : 'Course name',
      value: 'Estudo (B.1)',
    }));
    linhas.push(linha(`${sec}>div:nth-of-type(4)>input:nth-of-type(2)`, 'input', '', {
      placeholder: idioma === 'pt' ? 'Pasta dos PDFs' : 'PDF folder',
      'aria-label': '/sintetico/base/teria-sintetica-b1', value: '/sintetico/base/teria-sintetica-b1',
    }));
  }
  return linhas;
}

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'config-par-travado-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

test('definicoes: sete telas de Configurações registradas com estado travado, escopo no diálogo e mesmo gesto dos dois lados', () => {
  for (const nome of TELAS_CONFIG) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    assert.ok(NOMES_TELAS.includes(nome), `${nome}: ausente em NOMES_TELAS`);
    assert.equal(def.id, nome, `${nome}: id`);
    assert.equal(def.estado, 'caderno-vazio', `${nome}: estado travado reaproveitado`);
    assert.deepEqual(def.escopo?.descricao, '#settings-dialog', `${nome}: escopo do par no diálogo inteiro`);
    assert.equal(typeof def.escopo?.achar, 'function', `${nome}: escopo.achar`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    const dialogos = [linha('body', 'body', ''), linha('body>dialog:nth-of-type(8)', 'dialog', '', {id: 'settings-dialog'})];
    assert.equal(def.escopo.achar(dialogos), 'body>dialog:nth-of-type(8)', `${nome}: escopo acha o diálogo`);
    assert.throws(() => def.escopo.achar([linha('body', 'body', '')]), /recebido/, `${nome}: escopo recusa diálogo fechado/ausente`);
    assert.deepEqual(def.opcoesEstado?.bounds, BOUNDS, `${nome}: mesma janela 1100×700`);
    const idioma = IDIOMA[nome] ?? 'pt';
    assert.equal(opcoesDeIdiomaDaTela(def).prefixo, idioma === 'en' ? 'en' : 'pt', `${nome}: idioma do processo`);
    assert.equal(def.localeSistema, idioma === 'en' ? 'en-US' : undefined, `${nome}: localeSistema`);
    assert.equal(def.opcoesEstado?.semUiLanguage === true, idioma === 'en', `${nome}: semente virgem de idioma só no config-en`);
    const esperado = [
      'activate', 'cmd', '43', 'wait', '1800',
      'click', '0.1305', FRACOES_ABA[SECAO[nome]], 'wait', '1500',
      'click', '0.1300', '0.1686', 'wait', '800',
    ];
    assert.deepEqual(def.porte?.ops, esperado, `${nome}: gesto do porte (⌘, → aba da seção → busca)`);
  }
  assert.equal(TELAS['config-materias'].opcoesEstado?.pastaCurso, PASTA_CURSO_MATERIAS, 'Matérias: pasta de curso com nome longo o bastante para o caminho encurtado');
  assert.ok(PASTA_CURSO_MATERIAS.length >= 18, 'Matérias: pasta ≥ 18 chars (último trecho encurtado igual nos dois lados)');
  assert.equal(TELAS['config-pastas'].opcoesEstado?.vaultPath, COFRE_PASTAS, 'Pastas: vault sintético curto (sem encurtamento por medida)');
});

test('semente: caderno-vazio nos dois lados com mesmo hash e a mesma configuração sintética nos dois temas', () => {
  for (const nome of TELAS_CONFIG) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    for (const tema of ['claro', 'escuro']) {
      comBase((base) => {
        const opcoes = {...(def.opcoesEstado || {})};
        const fiel = montarEstadoTravado(def.estado, {...opcoes, lado: 'fiel', raiz: path.join(base, 'fiel'), tema, instanteMs: INSTANTE_CONGELADO_MS});
        const porte = montarEstadoTravado(def.estado, {...opcoes, lado: 'porte', raiz: path.join(base, 'porte'), tema, instanteMs: INSTANTE_CONGELADO_MS});
        assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${nome} (${tema}): hash fiel`);
        assert.equal(fiel.hash, porte.hash, `${nome} (${tema}): hash fiel x porte`);
        for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
          const conf = conferirEstadoTravado({nome: def.estado, lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
          assert.equal(conf.ok, true, `${nome} (${lado} ${tema}): confere (${conf.divergencias.join('; ')})`);
        }
        const configFiel = JSON.parse(readFileSync(path.join(fiel.raiz, 'config.json'), 'utf8'));
        const configPorte = JSON.parse(readFileSync(path.join(porte.raiz, 'config.json'), 'utf8'));
        const estadoFiel = JSON.parse(readFileSync(path.join(fiel.raiz, 'desk.json'), 'utf8'));
        const estadoPorte = JSON.parse(readFileSync(path.join(porte.raiz, 'estado.json'), 'utf8'));
        assert.equal(estadoFiel.theme, tema === 'escuro' ? 'dark' : 'light', `${nome} (${tema}): tema fiel`);
        assert.equal(estadoPorte.theme, tema === 'escuro' ? 'dark' : 'light', `${nome} (${tema}): tema porte`);
        assert.deepEqual({...estadoFiel.bounds}, BOUNDS, `${nome} (${tema}): bounds fiel`);
        const limitesPorte = JSON.parse(readFileSync(path.join(porte.raiz, 'janela-limites.json'), 'utf8'));
        assert.deepEqual(limitesPorte, BOUNDS, `${nome} (${tema}): janela-limites.json do porte`);
        if (IDIOMA[nome] === 'en') {
          assert.equal(estadoFiel.uiLanguage, undefined, `${nome}: desk.json virgem de uiLanguage`);
          assert.equal(estadoPorte.uiLanguage, undefined, `${nome}: estado.json virgem de uiLanguage`);
        } else {
          assert.equal(estadoFiel.uiLanguage, 'pt-BR', `${nome}: uiLanguage pt no desk.json`);
          assert.equal(estadoPorte.uiLanguage, 'pt-BR', `${nome}: uiLanguage pt no estado.json`);
        }
        if (nome === 'config-materias') {
          for (const [lado, config] of [['fiel', configFiel], ['porte', configPorte]]) {
            assert.equal(String(config.courses?.[0]?.path ?? '').split(/[\\/]/).at(-1), PASTA_CURSO_MATERIAS,
              `${nome} (${lado}): pasta do curso ${PASTA_CURSO_MATERIAS}`);
            assert.equal(config.courses[0].name, 'Estudo (B.1)', `${nome} (${lado}): nome sintético`);
          }
        }
        if (nome === 'config-pastas') {
          assert.equal(configFiel.vaultPath, COFRE_PASTAS, `${nome}: vaultPath fiel`);
          assert.equal(configPorte.vaultPath, COFRE_PASTAS, `${nome}: vaultPath porte`);
        }
        const texto = JSON.stringify({fiel: estadoFiel, porte: estadoPorte, configFiel, configPorte});
        assert.equal(/B\.7|·\s*agora|semente-b7/i.test(texto), false, `${nome} (${tema}): sem marcadores da semente B.7`);
      });
    }
  }
});

test('validador: aceita o diálogo aberto na seção certa e no idioma certo nos dois lados', () => {
  for (const nome of TELAS_CONFIG) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    const linhas = linhasConfig(SECAO[nome], IDIOMA[nome] ?? 'pt');
    for (const lado of ['fiel', 'porte']) {
      def.validar(linhas, {lado, todas: linhas, escopo: 'body>dialog:nth-of-type(8)', locale: LOCALE[nome]});
    }
  }
});

test('validador: reprova diálogo fechado, seção errada e idioma errado nos dois lados', () => {
  for (const nome of TELAS_CONFIG) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    const secao = SECAO[nome];
    const idioma = IDIOMA[nome] ?? 'pt';
    const outraSecao = secao === 'leitores' ? 'abas' : 'leitores';
    const outroIdioma = idioma === 'pt' ? 'en' : 'pt';
    for (const lado of ['fiel', 'porte']) {
      assert.throws(() => def.validar([], {lado}), (erro) => {
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        assert.match(erro.message, /diálogo|fechado/);
        return true;
      }, `${nome} (${lado}): recusa despejo vazio (diálogo fechado)`);
      const fechado = [linha('body', 'body', ''), linha('body>header:nth-of-type(1)', 'header', '')];
      assert.throws(() => def.validar(fechado, {lado, todas: fechado}), (erro) => {
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        assert.match(erro.message, /fechado|ausente/);
        return true;
      }, `${nome} (${lado}): recusa despejo sem #settings-dialog`);
      const errada = linhasConfig(outraSecao, idioma);
      assert.throws(() => def.validar(errada, {lado, todas: errada, locale: LOCALE[nome]}), (erro) => {
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        assert.match(erro.message, /seção errada/);
        assert.ok(erro.message.includes(`settings-sec-${secao}`), erro.message);
        return true;
      }, `${nome} (${lado}): recusa seção errada`);
      const estrangeiro = linhasConfig(secao, outroIdioma);
      assert.throws(() => def.validar(estrangeiro, {lado, todas: estrangeiro, locale: outroIdioma === 'pt' ? 'pt-BR' : 'en-US'}), (erro) => {
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        assert.match(erro.message, /idioma/);
        assert.match(erro.message, /locale/);
        return true;
      }, `${nome} (${lado}): recusa locale de outro idioma`);
      assert.throws(() => def.validar(estrangeiro, {lado, todas: estrangeiro, locale: LOCALE[nome]}), (erro) => {
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        assert.match(erro.message, /idioma/);
        return true;
      }, `${nome} (${lado}): recusa rótulos no idioma errado`);
      const semAncora = linhasConfig(secao, idioma).filter((l) => l.attrs?.id !== ANCORAS[secao].ids[2] && l.attrs?.id !== ANCORAS[secao].ids[3]);
      assert.throws(() => def.validar(semAncora, {lado, todas: semAncora, locale: LOCALE[nome]}), (erro) => {
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        return true;
      }, `${nome} (${lado}): recusa âncora da seção ausente`);
    }
  }
  const pt = linhasConfig('materias', 'pt');
  const comEstrangeiro = [...pt, linha('body>dialog:nth-of-type(8)>form>div>section>span', 'span', 'Settings', {})];
  assert.throws(() => TELAS['config-materias'].validar(comEstrangeiro, {lado: 'fiel', todas: comEstrangeiro, locale: 'pt-BR'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /outro idioma/);
    assert.match(erro.message, /Settings/);
    return true;
  }, 'recusa rótulo de outro idioma ainda que os rótulos esperados existam');
  const buscaPreenchida = pt.map((l) => (l.attrs?.id === 'settings-search' ? {...l, attrs: {...l.attrs, value: 'limites'}} : l));
  assert.throws(() => TELAS['config-materias'].validar(buscaPreenchida, {lado: 'porte', todas: buscaPreenchida, locale: 'pt-BR'}), (erro) => {
    assert.match(erro.message, /recebido/);
    assert.match(erro.message, /esperado/);
    assert.match(erro.message, /busca|settings-search/);
    return true;
  }, 'recusa busca preenchida (o gesto devolve o foco sem digitar)');
});
