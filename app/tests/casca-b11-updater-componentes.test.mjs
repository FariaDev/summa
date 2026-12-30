// @ts-check
/* D29 (R12-followup): o produtor das linhas do painel "Componentes" do
   Sobre sai do stub mudo (`async () => ({})`) para o espelho do
   `components.cjs` fiel. Sem GUI: o módulo puro
   (`casca-real/atualizador-componentes-shim.mjs`) com fakes nomeados para
   cada costura do host fiel (programa, GETs, cache, fatos), nos dois
   idiomas dos textos do produtor; e o caminho real do renderer — o
   `shim-boot` inteiro sobre um invoke falso nomeado que espelha os
   comandos `casca_*` de `sobre.rs` — devolvendo as linhas que o
   `about-update.mjs` fiel desenha. Os casos repetem os de
   `desk/tests/components.test.mjs` da 1.5.3, adaptados às costuras do
   porte (comandos Rust em vez de spawn/fetch do Electron). */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  alvoXournalComponente,
  coletarComponentes,
  criarComponentesAtualizador,
  ehVersaoMaisNovaComponente,
  estadoLinhaComponente,
  parseVersaoComponente,
  tagDaUltimaPaginaXournal,
  ultimaVersaoXournalConhecida,
} from '../casca-real/atualizador-componentes-shim.mjs';

/* ---- Fakes nomeados: as costuras do host fiel no porte ---- */

const AGORA_FALSO = 1_700_000_000_000;

/** A página `releases/latest` falsa: devolve o Location cru do redirect. @param {string} location */
function criarBuscadorLocalizacaoUltimaFalso(location) {
  let chamadas = 0;
  return {
    buscar: async () => { chamadas += 1; return location; },
    get chamadas() { return chamadas; },
  };
}

/** A API de reserva falsa: devolve o corpo JSON cru. @param {string} corpo */
function criarBuscadorJsonUltimaFalso(corpo) {
  let chamadas = 0;
  return {
    buscar: async () => { chamadas += 1; return corpo; },
    get chamadas() { return chamadas; },
  };
}

/** O programa do Xournal++ falso: devolve a saída crua da versão instalada. @param {string} saida */
function criarLeitorVersaoXournalFalso(saida) {
  let chamadas = 0;
  /** @type {string[]} */
  const alvos = [];
  return {
    ler: async (/** @type {string} */ alvo) => { chamadas += 1; alvos.push(alvo); return saida; },
    get chamadas() { return chamadas; },
    alvos,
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

/** A medição do Node do sistema falsa (o `node --version` do host fiel). @param {{version: string, source: string}} info */
function criarMedidorNodeSistemaFalso(info) {
  let chamadas = 0;
  return {
    medir: async () => { chamadas += 1; return info; },
    get chamadas() { return chamadas; },
  };
}

/** O leitor do Xournal++ que falha: o spawn do host fiel rejeitando (a versão vira desconhecida, nunca exceção). */
function criarLeitorVersaoXournalQueFalha() {
  let chamadas = 0;
  return {
    ler: async () => { chamadas += 1; throw new Error('programa do Xournal++ falhou de mentira'); },
    get chamadas() { return chamadas; },
  };
}

/** A medição do Node que falha: o `node --version` sem responder (a fiel cai no embutido rotulado). */
function criarMedidorNodeSistemaQueFalha() {
  let chamadas = 0;
  return {
    medir: async () => { chamadas += 1; throw new Error('node --version falhou de mentira'); },
    get chamadas() { return chamadas; },
  };
}

/** As dependências mínimas do coletor (fatos injetados, como nos testes da fiel). @param {Record<string, unknown>} extra */
function depsMinimas(extra = {}) {
  return {
    idioma: 'pt-BR', config: {}, cache: {}, manual: false, testMode: true,
    systemNode: true, platform: 'linux', now: AGORA_FALSO,
    lerVersaoXournal: criarLeitorVersaoXournalFalso('').ler,
    ...extra,
  };
}

/* ---- O coletor: ordem, linhas e estados (espelho do collect fiel) ---- */

test('D29: ordem do núcleo e linhas conhecidas em pt-BR', async () => {
  const pagina = criarBuscadorLocalizacaoUltimaFalso('/xournalpp/xournalpp/releases/tag/v1.2.7');
  const {rows} = await coletarComponentes(depsMinimas({
    manual: true, buscarLocalizacaoUltima: pagina.buscar,
    nodeVersionFact: {version: '22.19.0', source: 'system'},
  }));
  assert.deepEqual(rows.map((r) => r.id), ['opencode', 'node', 'xournal']);

  const [opencode, node, xournal] = rows;
  assert.equal(opencode.label, 'OpenCode');
  assert.equal(opencode.version, '');
  assert.equal(opencode.state, 'unknown');
  assert.equal(opencode.hint, 'Não está instalado.');
  assert.equal(opencode.link, 'https://opencode.ai');
  assert.equal(opencode.linkLabel, 'Abrir o site');
  assert.equal(opencode.latest, '');
  assert.equal(opencode.canUpdate, false);

  assert.equal(node.state, 'ok');
  assert.equal(node.version, '22.19.0');
  assert.equal(node.label, 'Node (sistema)');
  assert.equal(node.hint, '');

  assert.equal(xournal.state, 'unknown');
  assert.equal(xournal.link, 'https://github.com/xournalpp/xournalpp/releases/latest');
  assert.equal(xournal.linkLabel, 'Abrir o site');
  assert.equal(xournal.canUpdate, false);
});

test('D29: os mesmos fatos em en-US (textos do produtor no outro idioma)', async () => {
  const {rows} = await coletarComponentes(depsMinimas({
    idioma: 'en', nodeVersionFact: {version: '22.19.0', source: 'system'},
  }));
  const [opencode, node] = rows;
  assert.equal(opencode.hint, 'Not installed.');
  assert.equal(opencode.linkLabel, 'Open the website');
  assert.equal(node.label, 'Node (system)');
});

test('D29: OpenCode pela versão injetada — 2.x em dia, 1.x avisa o corte nos dois idiomas', async () => {
  const nova = await coletarComponentes(depsMinimas({opencodeVersion: 'opencode v2.2.4', opencodeFound: true}));
  const linhaNova = nova.rows.find((r) => r.id === 'opencode');
  assert.equal(linhaNova.version, '2.2.4');
  assert.equal(linhaNova.state, 'ok');
  assert.equal(linhaNova.hint, '');
  assert.equal(linhaNova.note, '');

  for (const [idioma, nota] of [
    ['pt-BR', 'abaixo da 2.x (o tutor exige OpenCode 2.x ou mais novo)'],
    ['en', 'below 2.x (the tutor needs OpenCode 2.x or newer)'],
  ]) {
    const velha = await coletarComponentes(depsMinimas({idioma, opencodeVersion: '1.19.5', opencodeFound: true}));
    const linhaVelha = velha.rows.find((r) => r.id === 'opencode');
    assert.equal(linhaVelha.state, 'warn', idioma);
    assert.equal(linhaVelha.note, nota, idioma);
  }

  const corte = await coletarComponentes(depsMinimas({opencodeVersion: '2.0.0', opencodeFound: true}));
  assert.equal(corte.rows.find((r) => r.id === 'opencode').state, 'ok', 'a 2.0.0 é o corte exato');
  const zero = await coletarComponentes(depsMinimas({opencodeVersion: '0.9.9', opencodeFound: true}));
  assert.equal(zero.rows.find((r) => r.id === 'opencode').state, 'warn');
  const comV = await coletarComponentes(depsMinimas({opencodeVersion: 'v1.2.3', opencodeFound: true}));
  assert.equal(comV.rows.find((r) => r.id === 'opencode').version, '1.2.3');

  const semLeitura = await coletarComponentes(depsMinimas({opencodeVersion: '', opencodeFound: true}));
  const linhaSemLeitura = semLeitura.rows.find((r) => r.id === 'opencode');
  assert.equal(linhaSemLeitura.state, 'unknown');
  assert.equal(linhaSemLeitura.hint, '', 'achado mas ilegível não finge ausência');
});

test('D29: Node medido pela costura do sistema e o corte 22.19 do núcleo', async () => {
  const medidor = criarMedidorNodeSistemaFalso({version: '24.4.1', source: 'system'});
  const medido = await coletarComponentes(depsMinimas({lerVersaoNodeSistema: medidor.medir}));
  assert.equal(medidor.chamadas, 1);
  assert.equal(medido.rows.find((r) => r.id === 'node').label, 'Node (sistema)');
  assert.equal(medido.rows.find((r) => r.id === 'node').version, '24.4.1');

  const embutido = await coletarComponentes(depsMinimas({
    idioma: 'pt-BR', nodeVersionFact: {version: '22.19.0', source: 'embedded'},
  }));
  const linhaEmbutida = embutido.rows.find((r) => r.id === 'node');
  assert.equal(linhaEmbutida.label, 'Node (embutido)');
  assert.equal(linhaEmbutida.hint, 'Sem node do sistema; usando o node embutido no Electron.');

  const embutidoEn = await coletarComponentes(depsMinimas({
    idioma: 'en', nodeVersionFact: {version: '22.19.0', source: 'embedded'},
  }));
  assert.equal(embutidoEn.rows.find((r) => r.id === 'node').label, 'Node (embedded)');
  assert.equal(embutidoEn.rows.find((r) => r.id === 'node').hint, 'System Node missing; using the Node built into Electron.');

  const antigo = await coletarComponentes(depsMinimas({nodeVersionFact: {version: '22.18.0', source: 'system'}}));
  assert.equal(antigo.rows.find((r) => r.id === 'node').state, 'warn');
  assert.equal(antigo.rows.find((r) => r.id === 'node').note, 'abaixo de 22.19 (exige Node 22.19+)');
  const limite = await coletarComponentes(depsMinimas({nodeVersionFact: {version: '22.19.0', source: 'system'}}));
  assert.equal(limite.rows.find((r) => r.id === 'node').state, 'ok');
});

test('D29: medidor do Node que rejeita cai no embutido rotulado, sem derrubar o painel', async () => {
  const medidor = criarMedidorNodeSistemaQueFalha();
  const emPt = await coletarComponentes(depsMinimas({lerVersaoNodeSistema: medidor.medir}));
  const linhaPt = emPt.rows.find((r) => r.id === 'node');
  assert.equal(linhaPt.label, 'Node (embutido)');
  assert.equal(linhaPt.version, '');
  assert.equal(linhaPt.state, 'unknown');
  assert.equal(linhaPt.hint, 'Sem node do sistema; usando o node embutido no Electron.');

  const emEn = await coletarComponentes(depsMinimas({idioma: 'en', lerVersaoNodeSistema: medidor.medir}));
  const linhaEn = emEn.rows.find((r) => r.id === 'node');
  assert.equal(linhaEn.label, 'Node (embedded)');
  assert.equal(linhaEn.hint, 'System Node missing; using the Node built into Electron.');
  assert.equal(medidor.chamadas, 2);
});

test('D29: sem Node do sistema (bundle, #148) a linha some e nada mede node', async () => {
  const medidor = criarMedidorNodeSistemaFalso({version: '24.4.1', source: 'system'});
  const {rows} = await coletarComponentes(depsMinimas({systemNode: false, lerVersaoNodeSistema: medidor.medir}));
  assert.deepEqual(rows.map((r) => r.id), ['opencode', 'xournal']);
  assert.equal(medidor.chamadas, 0);
});

test('D29: Xournal++ manual compara com a última da página e grava o cache', async () => {
  const pagina = criarBuscadorLocalizacaoUltimaFalso('/xournalpp/xournalpp/releases/tag/v1.2.7');
  const leitor = criarLeitorVersaoXournalFalso('1.2.5\n');
  const gravador = criarGravadorUltimaXournalFalso();
  const {rows} = await coletarComponentes(depsMinimas({
    manual: true, testMode: false, config: {xournalPath: '/Applications/Xournal++.app'},
    lerVersaoXournal: leitor.ler, buscarLocalizacaoUltima: pagina.buscar, gravarUltima: gravador.gravar,
  }));
  const xournal = rows.find((r) => r.id === 'xournal');
  assert.deepEqual(leitor.alvos, ['/Applications/Xournal++.app']);
  assert.equal(xournal.version, '1.2.5');
  assert.equal(xournal.state, 'outdated');
  assert.equal(xournal.latest, '1.2.7');
  assert.deepEqual(gravador.gravacoes, [{versao: '1.2.7', at: AGORA_FALSO}]);
});

test('D29: Xournal++ manual com a página fora cai para a API; tag inválida não vira versão', async () => {
  const leitor = criarLeitorVersaoXournalFalso('1.2.5');
  const config = {xournalPath: '/Applications/Xournal++.app'};
  const comReserva = await coletarComponentes(depsMinimas({
    manual: true, testMode: false, config, lerVersaoXournal: leitor.ler,
    buscarLocalizacaoUltima: async () => { throw new Error('rede fora de mentira'); },
    buscarJsonUltima: async () => '{"tag_name":"v1.3.0"}',
  }));
  assert.equal(comReserva.rows.find((r) => r.id === 'xournal').latest, '1.3.0');
  assert.equal(comReserva.rows.find((r) => r.id === 'xournal').state, 'outdated');

  const semVersao = await coletarComponentes(depsMinimas({
    manual: true, testMode: false, config, lerVersaoXournal: leitor.ler,
    buscarLocalizacaoUltima: async () => 'https://fork.example/xournalpp/xournalpp/releases/tag/v9.9.9',
    buscarJsonUltima: async () => '{"tag_name":"v1.3.0-rc1"}',
  }));
  const linha = semVersao.rows.find((r) => r.id === 'xournal');
  assert.equal(linha.latest, '', 'redirect de outro host/fork e tag não-estável nunca viram versão');
  assert.equal(linha.state, 'unknown');
});

test('D29: a reserva da API aceita tag_name sem o v inicial, como o semverParse fiel', async () => {
  const leitor = criarLeitorVersaoXournalFalso('1.2.5');
  const gravador = criarGravadorUltimaXournalFalso();
  const {rows} = await coletarComponentes(depsMinimas({
    manual: true, testMode: false, config: {xournalPath: '/Applications/Xournal++.app'},
    lerVersaoXournal: leitor.ler,
    buscarLocalizacaoUltima: async () => { throw new Error('página fora de mentira'); },
    buscarJsonUltima: async () => '{"tag_name":"1.3.0"}',
    gravarUltima: gravador.gravar,
  }));
  const xournal = rows.find((r) => r.id === 'xournal');
  assert.equal(xournal.latest, '1.3.0', 'sem o v a versão vale como na fiel (o v é opcional no semver estrito)');
  assert.equal(xournal.state, 'outdated');
  assert.deepEqual(gravador.gravacoes, [{versao: '1.3.0', at: AGORA_FALSO}]);
});

test('D29: leitor do Xournal++ que rejeita vira desconhecida sem derrubar o painel', async () => {
  const leitor = criarLeitorVersaoXournalQueFalha();
  const {rows} = await coletarComponentes(depsMinimas({
    manual: false, config: {xournalPath: '/Applications/Xournal++.app'}, lerVersaoXournal: leitor.ler,
  }));
  assert.equal(leitor.chamadas, 1);
  assert.deepEqual(rows.map((r) => r.id), ['opencode', 'node', 'xournal'], 'a falha de uma costura não apaga as outras linhas');
  const xournal = rows.find((r) => r.id === 'xournal');
  assert.equal(xournal.version, '');
  assert.equal(xournal.state, 'unknown');
  assert.equal(xournal.hint, '', 'com alvo configurado, falhar ao ler não finge falta de config');
});

test('D29: sem clique, a última conhecida do Xournal++ vem do cache sem rede', async () => {
  const pagina = criarBuscadorLocalizacaoUltimaFalso('/xournalpp/xournalpp/releases/tag/v9.9.9');
  const leitor = criarLeitorVersaoXournalFalso('1.2.5');
  const cache = {xournal: {version: '1.2.7', at: AGORA_FALSO - 1000}};
  const {rows} = await coletarComponentes(depsMinimas({
    manual: false, testMode: false, cache, config: {xournalPath: '/Applications/Xournal++.app'},
    lerVersaoXournal: leitor.ler, buscarLocalizacaoUltima: pagina.buscar,
  }));
  assert.equal(pagina.chamadas, 0, 'abrir o Sobre não rede sem clique');
  assert.equal(rows.find((r) => r.id === 'xournal').latest, '1.2.7');
  assert.equal(rows.find((r) => r.id === 'xournal').state, 'outdated');
});

test('D29: sem alvo do Xournal++ a dica nomeia a config, nos dois idiomas, e nada roda', async () => {
  const leitor = criarLeitorVersaoXournalFalso('1.2.5');
  for (const [idioma, dica] of [
    ['pt-BR', 'Não configurado (Summa → Configurações).'],
    ['en', 'Not set (Summa → Settings).'],
  ]) {
    const {rows} = await coletarComponentes(depsMinimas({idioma, platform: 'linux', lerVersaoXournal: leitor.ler}));
    const xournal = rows.find((r) => r.id === 'xournal');
    assert.equal(xournal.hint, dica, idioma);
    assert.equal(xournal.state, 'unknown', idioma);
  }
  assert.equal(leitor.chamadas, 0);
});

test('D29: o xournalLatest direto respeita o cache fresco de 24 h e refaz o velho', async () => {
  const pagina = criarBuscadorLocalizacaoUltimaFalso('https://github.com/xournalpp/xournalpp/releases/tag/v2.0.1');
  const fresco = {xournal: {version: '1.9.9', at: AGORA_FALSO - 1000}};
  assert.deepEqual(
    await ultimaVersaoXournalConhecida({cache: fresco, manual: false, now: AGORA_FALSO, buscarLocalizacaoUltima: pagina.buscar}),
    {version: '1.9.9', known: true},
  );
  assert.equal(pagina.chamadas, 0);
  const velho = {xournal: {version: '1.9.9', at: AGORA_FALSO - 25 * 60 * 60 * 1000}};
  assert.deepEqual(
    await ultimaVersaoXournalConhecida({cache: velho, manual: false, now: AGORA_FALSO, buscarLocalizacaoUltima: pagina.buscar}),
    {version: '2.0.1', known: true},
  );
  assert.equal(pagina.chamadas, 1);
});

test('D29: utilitários fiéis — versão, alvo, comparação estrita, redirect e estado offline', () => {
  assert.equal(parseVersaoComponente('opencode v2.2.4'), '2.2.4');
  assert.equal(parseVersaoComponente('sem versão'), '');
  assert.equal(alvoXournalComponente({xournalPath: '/opt/xournalpp'}, 'darwin'), '/opt/xournalpp');
  assert.equal(alvoXournalComponente({}, 'darwin'), '/Applications/Xournal++.app');
  assert.equal(alvoXournalComponente({}, 'linux'), '');
  assert.equal(ehVersaoMaisNovaComponente('1.2.7', '1.2.5'), true);
  assert.equal(ehVersaoMaisNovaComponente('1.2.5', '1.2.7'), false);
  assert.equal(ehVersaoMaisNovaComponente('1.2.7-rc1', '1.2.5'), false, 'prerelease nunca é mais novo');
  assert.equal(tagDaUltimaPaginaXournal('/xournalpp/xournalpp/releases/tag/v1.2.7'), 'v1.2.7');
  assert.equal(tagDaUltimaPaginaXournal('https://github.com/outro/xournalpp/releases/tag/v1.2.7'), '');
  assert.deepEqual(estadoLinhaComponente({version: '1.0.0'}, {latest: '', offline: true}), {$: 'CompOffline'});
  assert.deepEqual(estadoLinhaComponente({}, {}), {$: 'CompUnknown'});
});

/**
 * O invoke dos comandos `casca_*` com a API em voo: a página falha na hora
 * (força a reserva) e o JSON só responde quando o teste libera — dois
 * pedidos concorrentes abrem dois GETs ou dividem um, como no
 * `sharedFetchJson` fiel (`desk/updater-check.cjs:149-155`).
 */
function criarInvocadorGetsConcorrentesFalso() {
  const chamadas = {pagina: 0, json: 0};
  /** @type {Array<(corpo: string) => void>} */
  const pendentes = [];
  const invoke = async (/** @type {string} */ comando) => {
    if (comando === 'casca_opencode_fatos') return {encontrado: false, versao: ''};
    if (comando === 'casca_xournal_versao') return 'xournalpp 1.2.0';
    if (comando === 'casca_xournal_ultima_pagina') {
      chamadas.pagina += 1;
      throw new Error('página fora de mentira');
    }
    if (comando === 'casca_xournal_ultima_json') {
      chamadas.json += 1;
      return new Promise((resolve) => { pendentes.push(resolve); });
    }
    throw new Error(`comando inesperado no fake: ${comando}`);
  };
  return {
    invoke,
    chamadas,
    /** Libera todos os GETs da API em voo com o mesmo corpo. @param {string} corpo */
    liberarJson(corpo) { pendentes.splice(0).forEach((resolve) => resolve(corpo)); },
  };
}

/** Os fatos do boot falsos para a fábrica do coletor: bundle sem Node, alvo padrão. */
function criarFatosComponentesFalso() {
  return async () => ({
    idioma: 'pt-BR', config: {xournalPath: '/Applications/Xournal++.app'},
    cache: {}, gravarUltima: () => {}, systemNode: false, platform: 'darwin', testMode: false,
  });
}

test('D29: GETs concorrentes da API dividem uma única resposta no coletor (dedup fiel)', async () => {
  const invocador = criarInvocadorGetsConcorrentesFalso();
  const {components} = criarComponentesAtualizador({
    invoke: invocador.invoke, registrarReal: () => {}, fatos: criarFatosComponentesFalso(),
  });
  const primeiro = components({manual: true});
  const segundo = components({manual: true});
  /* Dá tempo aos dois pedidos de caírem na reserva da API (a página já falhou). */
  for (let i = 0; i < 30; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(invocador.chamadas.json, 1, 'dois cliques rápidos dividem um único GET da API');
  invocador.liberarJson('{"tag_name":"v1.2.7"}');
  const [pedidoUm, pedidoDois] = await Promise.all([primeiro, segundo]);
  for (const pedido of [pedidoUm, pedidoDois]) {
    const xournal = pedido.rows.find((r) => r.id === 'xournal');
    assert.equal(xournal?.latest, '1.2.7');
    assert.equal(xournal?.state, 'outdated');
  }
  /* Assentada a resposta, o mapa em voo limpa (o `finally` fiel): o clique
     seguinte busca de novo. */
  const terceiro = components({manual: true});
  for (let i = 0; i < 30; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(invocador.chamadas.json, 2);
  invocador.liberarJson('{"tag_name":"v1.2.7"}');
  await terceiro;
});

/* ---- O caminho real: shim-boot inteiro sobre o invoke falso nomeado ---- */

/**
 * O invoke falso dos comandos `casca_*` de sobre.rs (mesmo contrato do
 * Rust): os fatos do OpenCode, a versão instalada e a última do Xournal++.
 */
function criarInvocadorComponentesFalso() {
  const contadores = {opencode: 0, versaoXournal: 0, pagina: 0, json: 0};
  /** @type {Array<[string, any]>} */
  const comandos = [];
  const invoke = async (/** @type {string} */ comando, /** @type {any} */ args) => {
    comandos.push([comando, args]);
    if (comando === 'casca_config') {
      return {
        dir: '/tmp/casca-teste-d29', estadoJson: null, pdf: null, medir: false,
        tutorFake: false, tutorBinario: '', capturarDisponivel: true,
        atualizadorDisponivel: true, atualizadorCheck: false, rolarCasca: false,
      };
    }
    if (comando === 'casca_config_ler') return {existe: true, config: {xournalPath: '/Applications/Xournal++.app'}, vault_existe: false};
    if (comando === 'casca_pending_ler') return {items: [], attachments: [], pdfs: [], held: false, live: false};
    if (comando === 'casca_menu_atualizar') return 6;
    if (comando === 'verificar_atualizacao') return {disponivel: false, versao: null, notas: null, versaoAtual: '0.1.0'};
    if (comando === 'casca_opencode_fatos') { contadores.opencode += 1; return {encontrado: true, versao: 'opencode v2.2.4'}; }
    if (comando === 'casca_xournal_versao') { contadores.versaoXournal += 1; return '1.2.5\n'; }
    if (comando === 'casca_xournal_ultima_pagina') {
      contadores.pagina += 1;
      return '/xournalpp/xournalpp/releases/tag/v1.2.7';
    }
    if (comando === 'casca_xournal_ultima_json') { contadores.json += 1; return '{"tag_name":"v1.2.7"}'; }
    return undefined;
  };
  return {invoke, contadores, comandos};
}

const invocador = criarInvocadorComponentesFalso();
globalThis.window = globalThis;
globalThis.location = {search: '?tema=claro', href: 'tauri://localhost/casca.html?tema=claro'};
Object.defineProperty(globalThis, 'navigator', {value: {language: 'pt-BR', languages: ['pt-BR']}, configurable: true});
globalThis.__TAURI__ = {event: {listen: async () => () => {}}};
globalThis.__TAURI_INTERNALS__ = {invoke: invocador.invoke};

await import('../casca-real/shim-boot.mjs');
const desk = globalThis.window.desk;

test('D29: desk.components pelo shim-boot devolve as linhas do bundle (sem Node do sistema)', async () => {
  const {rows} = await desk.components({manual: false});
  assert.deepEqual(rows.map((/** @type {any} */ r) => r.id), ['opencode', 'xournal']);
  const [opencode, xournal] = rows;
  assert.equal(opencode.version, '2.2.4');
  assert.equal(opencode.state, 'ok');
  assert.equal(opencode.linkLabel, 'Abrir o site');
  assert.equal(xournal.version, '1.2.5');
  assert.equal(xournal.latest, '', 'sem clique e sem cache, a última segue desconhecida');
  assert.equal(xournal.state, 'unknown');
  assert.equal(xournal.hint, '');
  assert.equal(invocador.contadores.pagina, 0);
  const versao = invocador.comandos.find(([comando]) => comando === 'casca_xournal_versao');
  const argsVazio = versao?.[1] == null
    || (typeof versao?.[1] === 'object' && !Array.isArray(versao[1]) && Object.keys(versao[1]).length === 0);
  assert.ok(argsVazio, 'a versão do Xournal++ é resolvida no Rust, sem {alvo} do renderer');
});

test('D29: verificar agora busca a última, compara e o cache em memória dispensa a rede seguinte', async () => {
  const manual = await desk.components({manual: true});
  const xournalManual = manual.rows.find((/** @type {any} */ r) => r.id === 'xournal');
  assert.equal(xournalManual.latest, '1.2.7');
  assert.equal(xournalManual.state, 'outdated');
  assert.equal(invocador.contadores.pagina, 1);
  assert.equal(invocador.contadores.json, 0, 'a página respondeu: a reserva não foi chamada');

  const seguinte = await desk.components({manual: false});
  assert.equal(invocador.contadores.pagina, 1, 'o cache gravado vale na abertura seguinte');
  assert.equal(seguinte.rows.find((/** @type {any} */ r) => r.id === 'xournal').latest, '1.2.7');
});

test('D29: os payloads declaram o bundle sem Node do sistema (a pintura "Verificando…" concorda)', async () => {
  const dados = await desk.init();
  assert.equal(dados.usesSystemNode, false);
  assert.equal((await desk.getConfig()).usesSystemNode, false);
});
