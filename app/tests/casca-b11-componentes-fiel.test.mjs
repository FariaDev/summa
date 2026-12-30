// @ts-check
/* Contrato fiel do painel "Componentes" do Sobre (fatia sobre-componentes):
   casos do `collect`/`xournalLatest` da 1.5.3 que a suíte D29 não cobria,
   dirigidos pela interface pública do coletor com fakes nomeados. Cada caso
   nomeia a regra fiel que prova: o TTL de 24 h só barra a rede na exibição
   sem clique quando o cache é fresco (cache velho segue exibido), o clique
   manual sempre refez a rede, `latest` conhecida sem instalada é unknown
   com cache gravado, e a forma completa da linha é o contrato que o núcleo
   do renderer (`componentRows`) consome. */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  coletarComponentes,
  tagDaUltimaPaginaXournal,
  versaoCacheComponenteFresca,
} from '../casca-real/atualizador-componentes-shim.mjs';

const AGORA_FALSO = 1_700_000_000_000;
const DIA_MS = 24 * 60 * 60 * 1000;

/** A página `releases/latest` falsa: devolve o Location cru do redirect. @param {string} location */
function criarBuscadorLocalizacaoUltimaFalso(location) {
  let chamadas = 0;
  return {
    buscar: async () => { chamadas += 1; return location; },
    get chamadas() { return chamadas; },
  };
}

/** O programa do Xournal++ falso: devolve a saída crua da versão instalada. @param {string} saida */
function criarLeitorVersaoXournalFalso(saida) {
  let chamadas = 0;
  return {
    ler: async () => { chamadas += 1; return saida; },
    get chamadas() { return chamadas; },
  };
}

/** O cache da última do Xournal++ falso: anota as gravações do produtor. */
function criarGravadorUltimaXournalFalso() {
  /** @type {Array<{versao: string, at: number}>} */
  const gravacoes = [];
  return {
    gravar: (/** @type {string} */ versao, /** @type {number} */ at) => { gravacoes.push({versao, at}); },
    gravacoes,
  };
}

/** As dependências mínimas do coletor (fatos injetados, como nos testes da fiel). @param {Record<string, unknown>} extra */
function depsMinimas(extra = {}) {
  return {
    idioma: 'pt-BR', config: {xournalPath: '/Applications/Xournal++.app'}, cache: {},
    manual: false, testMode: false, systemNode: true, platform: 'darwin', now: AGORA_FALSO,
    nodeVersionFact: {version: '22.19.0', source: 'system'},
    lerVersaoXournal: criarLeitorVersaoXournalFalso('1.2.5').ler,
    ...extra,
  };
}

test('fiel: sem clique, cache velho (>24 h) segue exibido como última conhecida, sem rede', async () => {
  const pagina = criarBuscadorLocalizacaoUltimaFalso('/xournalpp/xournalpp/releases/tag/v9.9.9');
  const cache = {xournal: {version: '1.2.7', at: AGORA_FALSO - 25 * 60 * 60 * 1000}};
  const {rows} = await coletarComponentes(depsMinimas({cache, buscarLocalizacaoUltima: pagina.buscar}));
  const xournal = rows.find((r) => r.id === 'xournal');
  assert.equal(xournal.latest, '1.2.7', 'o collect fiel lê cache.xournal.version sem filtrar pelo TTL na exibição');
  assert.equal(xournal.state, 'outdated');
  assert.equal(pagina.chamadas, 0, 'abrir o Sobre não rede sem clique');
});

test('fiel: clique manual refez a rede mesmo com o cache fresco e regravou a última', async () => {
  const pagina = criarBuscadorLocalizacaoUltimaFalso('/xournalpp/xournalpp/releases/tag/v1.3.0');
  const gravador = criarGravadorUltimaXournalFalso();
  const cache = {xournal: {version: '1.2.7', at: AGORA_FALSO - 1000}};
  const {rows} = await coletarComponentes(depsMinimas({
    manual: true, cache, buscarLocalizacaoUltima: pagina.buscar, gravarUltima: gravador.gravar,
  }));
  const xournal = rows.find((r) => r.id === 'xournal');
  assert.equal(pagina.chamadas, 1, 'manual força a rede (o fresh só vale sem clique)');
  assert.equal(xournal.latest, '1.3.0');
  assert.deepEqual(gravador.gravacoes, [{versao: '1.3.0', at: AGORA_FALSO}]);
});

test('fiel: Xournal++ na última ou à frente dela está em dia, com latest preservada', async () => {
  for (const instalada of ['1.2.7', '1.3.0']) {
    const pagina = criarBuscadorLocalizacaoUltimaFalso('/xournalpp/xournalpp/releases/tag/v1.2.7');
    const leitor = criarLeitorVersaoXournalFalso(instalada);
    const {rows} = await coletarComponentes(depsMinimas({
      manual: true, lerVersaoXournal: leitor.ler, buscarLocalizacaoUltima: pagina.buscar,
    }));
    const xournal = rows.find((r) => r.id === 'xournal');
    assert.equal(xournal.state, 'ok', `instalada ${instalada} não está atrás de 1.2.7`);
    assert.equal(xournal.latest, '1.2.7');
  }
});

test('fiel: manual com rede boa e instalada vazia grava o cache e segue unknown', async () => {
  const pagina = criarBuscadorLocalizacaoUltimaFalso('https://github.com/xournalpp/xournalpp/releases/tag/v1.2.7');
  const gravador = criarGravadorUltimaXournalFalso();
  const {rows} = await coletarComponentes(depsMinimas({
    manual: true, lerVersaoXournal: criarLeitorVersaoXournalFalso('').ler,
    buscarLocalizacaoUltima: pagina.buscar, gravarUltima: gravador.gravar,
  }));
  const xournal = rows.find((r) => r.id === 'xournal');
  assert.equal(xournal.version, '');
  assert.equal(xournal.latest, '1.2.7', 'a última descoberta vale mesmo sem instalada lida');
  assert.equal(xournal.state, 'unknown', 'sem instalada nunca está em dia nem desatualizado');
  assert.deepEqual(gravador.gravacoes, [{versao: '1.2.7', at: AGORA_FALSO}]);
});

test('fiel: Node embutido antigo junta rótulo, dica e aviso do corte 22.19', async () => {
  const {rows} = await coletarComponentes(depsMinimas({
    nodeVersionFact: {version: '20.11.0', source: 'embedded'},
  }));
  const node = rows.find((r) => r.id === 'node');
  assert.equal(node.label, 'Node (embutido)');
  assert.equal(node.state, 'warn');
  assert.equal(node.note, 'abaixo de 22.19 (exige Node 22.19+)');
  assert.equal(node.hint, 'Sem node do sistema; usando o node embutido no Electron.');
});

test('fiel: forma completa da linha é o contrato do núcleo do renderer', async () => {
  const pagina = criarBuscadorLocalizacaoUltimaFalso('/xournalpp/xournalpp/releases/tag/v1.2.7');
  const {rows} = await coletarComponentes(depsMinimas({
    manual: true, opencodeVersion: 'opencode v2.2.4', opencodeFound: true,
    buscarLocalizacaoUltima: pagina.buscar,
  }));
  assert.deepEqual(rows.find((r) => r.id === 'opencode'), {
    id: 'opencode', label: 'OpenCode', version: '2.2.4', state: 'ok', latest: '',
    note: '', hint: '', link: 'https://opencode.ai', linkLabel: 'Abrir o site', canUpdate: false,
  });
  assert.deepEqual(rows.find((r) => r.id === 'xournal'), {
    id: 'xournal', label: 'Xournal++', version: '1.2.5', state: 'outdated', latest: '1.2.7',
    note: '', hint: '', link: 'https://github.com/xournalpp/xournalpp/releases/latest',
    linkLabel: 'Abrir o site', canUpdate: false,
  });
});

test('fiel: fronteiras do cache fresco de 24 h (o `fresh` do updater-core)', () => {
  assert.equal(versaoCacheComponenteFresca({version: '1.0.0', at: AGORA_FALSO}, AGORA_FALSO), true, 'agora é fresco');
  assert.equal(versaoCacheComponenteFresca({version: '1.0.0', at: AGORA_FALSO - DIA_MS + 1}, AGORA_FALSO), true, 'um ms dentro do TTL');
  assert.equal(versaoCacheComponenteFresca({version: '1.0.0', at: AGORA_FALSO - DIA_MS}, AGORA_FALSO), false, '24 h exatas já venceram');
  assert.equal(versaoCacheComponenteFresca({version: '1.0.0', at: AGORA_FALSO + 1000}, AGORA_FALSO), false, 'at no futuro não vale');
  assert.equal(versaoCacheComponenteFresca({version: '1.0.0', at: 'agora'}, AGORA_FALSO), false, 'at não numérico não vale');
  assert.equal(versaoCacheComponenteFresca(null, AGORA_FALSO), false);
});

test('fiel: o redirect da página só vale na mesma origem e repositório', () => {
  assert.equal(tagDaUltimaPaginaXournal('/xournalpp/xournalpp/releases/tag/v1.2.7/'), 'v1.2.7', 'barra final tolerada');
  assert.equal(tagDaUltimaPaginaXournal('https://github.com/xournalpp/xournalpp/releases/tag/v1.2.7?tab=1'), 'v1.2.7', 'query não entra na tag');
  assert.equal(tagDaUltimaPaginaXournal('/xournalpp/xournalpp/releases/tag/v1.2.7/extra'), '', 'segmento extra não é tag');
  assert.equal(tagDaUltimaPaginaXournal('https://github.com/xournalpp/releases/tag/v1.2.7'), '', 'sem dono/repo não vale');
  assert.equal(tagDaUltimaPaginaXournal('https://evil.example/xournalpp/xournalpp/releases/tag/v1.2.7'), '', 'outra origem não vale');
});

test('fiel: versão lida do OpenCode manda na dica mesmo com o fato dizendo não achado', async () => {
  const {rows} = await coletarComponentes(depsMinimas({opencodeVersion: '2.2.4', opencodeFound: false}));
  const opencode = rows.find((r) => r.id === 'opencode');
  assert.equal(opencode.version, '2.2.4');
  assert.equal(opencode.state, 'ok');
  assert.equal(opencode.hint, '', 'instalada conhecida nunca finge ausência');
});

test('fiel: testMode derruba a rede do clique manual sem derrubar a instalada nem o painel', async () => {
  const leitor = criarLeitorVersaoXournalFalso('1.2.5');
  const {rows} = await coletarComponentes(depsMinimas({
    manual: true, testMode: true, lerVersaoXournal: leitor.ler,
  }));
  assert.deepEqual(rows.map((r) => r.id), ['opencode', 'node', 'xournal']);
  assert.equal(leitor.chamadas, 1, 'o programa local segue medido como na fiel');
  const xournal = rows.find((r) => r.id === 'xournal');
  assert.equal(xournal.version, '1.2.5');
  assert.equal(xournal.latest, '', 'sem rede a última fica desconhecida');
  assert.equal(xournal.state, 'unknown');
});
