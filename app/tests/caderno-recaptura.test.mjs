// @ts-check
/* Estado vazio puro do Caderno e telas/validadores da recaptura sem semente
   B.7 (caderno-vazio) e da aba Compartilhar do Backup (backup-compartilhar):
   o preset caderno-vazio nasce sem revisão/notas/plano nos dois layouts com o
   mesmo hash; a semente backupPrevia lista a matéria (stale) e a referência
   para remapeamento, e o staging da prévia não muda a projeção travada; os
   validadores aceitam o despejo esperado e recusam ausências/marcadores
   nomeando recebido/esperado. Não abre o app nem roda captura. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  BACKUP_PREVIA_SNAPSHOTS, INSTANTE_CONGELADO_MS, NOMES_ESTADO_TRAVADO,
  conferirEstadoTravado, hashEstadoAtual, montarEstadoTravado, resumoSnapshotBackupPrevia,
} from '../scripts/estado-travado/nucleo.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';

const require = createRequire(import.meta.url);
const estatisticasFiel = require('../casca-real/src/study-data/statistics.cjs');
const MATERIAL_RECENTE = 'courses/Estudo (B.1)/Aula-sintetica.md';
const MATERIAL_ORIGEM = '/sintetico/Estudo (B.1)';
const MARCADORES_B7 = [/·\s*agora/, /B\.7/, /Simulado sintético B\.7/, /Plano sintético/, /semente-b7/];

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'caderno-recaptura-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function lerJson(caminho) {
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

function opcoesDaTela(nome) {
  const def = TELAS[nome];
  assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
  const opcoes = typeof def.opcoesEstado === 'function' ? def.opcoesEstado({tema: 'claro'}) : def.opcoesEstado;
  assert.ok(opcoes && typeof opcoes === 'object', `${nome}: opcoesEstado=${JSON.stringify(opcoes)}; esperado objeto/funcao de opcoes`);
  return {def, opcoes};
}

function montarPar(base, nome, tema = 'claro', destinoBackup = '') {
  const {def, opcoes} = opcoesDaTela(nome);
  const extra = destinoBackup ? {destinoBackup} : {};
  const fiel = montarEstadoTravado(def.estado, {
    ...opcoes, ...extra, lado: 'fiel', raiz: path.join(base, 'fiel'), tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
  const porte = montarEstadoTravado(def.estado, {
    ...opcoes, ...extra, lado: 'porte', raiz: path.join(base, 'porte'), tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
  return {def, opcoes, fiel, porte};
}

function conferirPar(nome, estado, fiel, porte) {
  assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${nome}: hash fiel`);
  assert.equal(fiel.hash, porte.hash, `${nome}: hash fiel x porte`);
  for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
    const conferencia = conferirEstadoTravado({nome: estado, lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
    assert.equal(conferencia.ok, true, `${nome} (${lado}): confere (${conferencia.divergencias.join('; ')})`);
  }
}

test('definicoes: caderno-vazio e backup-compartilhar existem com estado, escopo, fluxo, porte e validadores', () => {
  const caderno = TELAS['caderno-vazio'];
  assert.ok(caderno, 'caderno-vazio: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada');
  assert.equal(caderno.id, 'caderno-vazio', 'caderno-vazio: id');
  assert.equal(caderno.estado, 'caderno-vazio', 'caderno-vazio: estado sem semente B.7');
  assert.ok(NOMES_ESTADO_TRAVADO.includes('caderno-vazio'), 'caderno-vazio: preset registrado em NOMES_ESTADO_TRAVADO');
  assert.equal(caderno.escopo?.descricao, '#references', 'caderno-vazio: escopo');
  assert.equal(typeof caderno.fiel, 'function', 'caderno-vazio: fluxo fiel');
  assert.ok(Array.isArray(caderno.porte?.ops), 'caderno-vazio: porte.ops');
  assert.ok(!caderno.porte.ops.includes('moveabs'), 'caderno-vazio: o runner move o ponteiro no fim');
  assert.equal(typeof caderno.validar, 'function', 'caderno-vazio: validar');
  const compartilhar = TELAS['backup-compartilhar'];
  assert.ok(compartilhar, 'backup-compartilhar: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada');
  assert.equal(compartilhar.id, 'backup-compartilhar', 'backup-compartilhar: id');
  assert.equal(compartilhar.estado, 'caderno-vazio', 'backup-compartilhar: estado sem semente B.7 (caderno-vazio)');
  assert.equal(compartilhar.precisaDestinoBackup, true, 'backup-compartilhar: precisaDestinoBackup');
  assert.equal(compartilhar.opcoesEstado?.backupPrevia, true, 'backup-compartilhar: opcoesEstado.backupPrevia');
  assert.equal(compartilhar.escopo?.descricao, '#mesa-backup-panel', 'backup-compartilhar: escopo');
  assert.equal(typeof compartilhar.fiel, 'function', 'backup-compartilhar: fluxo fiel');
  assert.ok(Array.isArray(compartilhar.porte?.ops) && compartilhar.porte.ops.length > 0, 'backup-compartilhar: porte.ops');
  assert.ok(!compartilhar.porte.ops.includes('moveabs'), 'backup-compartilhar: o runner move o ponteiro no fim');
  assert.equal(typeof compartilhar.validar, 'function', 'backup-compartilhar: validar');
  for (const nome of ['backup-restaurar', 'backup-previa']) {
    assert.equal(TELAS[nome]?.estado, 'caderno-vazio', `${nome}: estado sem semente B.7 (caderno-vazio) reaproveitando a cena`);
    assert.equal(TELAS[nome]?.opcoesEstado?.backupPrevia, true, `${nome}: opcoesEstado.backupPrevia`);
  }
  for (const nome of ['caderno-vazio', 'backup-compartilhar']) {
    assert.throws(() => TELAS[nome].validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${nome}: validar recusa despejo vazio nomeando recebido/esperado`);
  }
});

test('semente caderno-vazio: sem revisao, notas nem plano nos dois lados, mesmo hash nos dois temas', () => {
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const fiel = montarEstadoTravado('caderno-vazio', {lado: 'fiel', raiz: path.join(base, 'fiel'), tema, instanteMs: INSTANTE_CONGELADO_MS});
      const porte = montarEstadoTravado('caderno-vazio', {lado: 'porte', raiz: path.join(base, 'porte'), tema, instanteMs: INSTANTE_CONGELADO_MS});
      conferirPar('caderno-vazio', 'caderno-vazio', fiel, porte);
      for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
        const estado = montado.estado;
        assert.deepEqual(estado.studyPlan, {tasks: [], notes: '', exams: [], examDismissedOn: ''}, `${lado}: plano vazio puro`);
        assert.equal(estado.review, null, `${lado}: review; esperado sem loja de revisao`);
        assert.equal(estado.reviewSchedule, null, `${lado}: reviewSchedule; esperado sem agenda`);
        assert.ok(estado.studyStats, `${lado}: studyStats; esperado loja vazia congelada (o boot grava study-stats no show)`);
        assert.deepEqual(estado.studyStats.activity, {}, `${lado}: stats sem atividade`);
        assert.deepEqual(estado.studyStats.prompts, [], `${lado}: stats sem prompts`);
        assert.deepEqual(estado.studyStats.usage, {}, `${lado}: stats sem uso`);
        assert.deepEqual(estado.studyStats.meta.timer, {running: true, idle: false, held: false, courseId: 'curso-b1',
          startedAt: INSTANTE_CONGELADO_MS - 120000, seconds: 120, lastSession: null}, `${lado}: cronometro congelado`);
        assert.deepEqual(estado.pdfNotes, {}, `${lado}: pdf-notes vazio`);
        assert.deepEqual(estado.notas, [], `${lado}: sem notas`);
        assert.deepEqual(estado.study, {title: '', xopp: null}, `${lado}: study vazio`);
        const arquivos = lado === 'fiel'
          ? ['review.json', 'review-schedule.json']
          : [path.join('estudo', 'review.json'), path.join('estudo', 'review-schedule.json')];
        for (const rel of arquivos) {
          assert.equal(existsSync(path.join(montado.raiz, rel)), false, `${lado}: recebido ${rel}; esperado estado vazio puro sem semente`);
        }
        const pdfNotes = lado === 'fiel'
          ? path.join(montado.raiz, 'pdf-notes.json')
          : path.join(montado.raiz, 'estudo', 'pdf-notes.json');
        assert.equal(readFileSync(pdfNotes, 'utf8'), '{}\n', `${lado}: pdf-notes.json vazio`);
        const statsArquivo = lado === 'fiel'
          ? path.join(montado.raiz, 'study-stats.json')
          : path.join(montado.raiz, 'estudo', 'study-stats.json');
        const statsBruto = lerJson(statsArquivo);
        assert.deepEqual(statsBruto.activity, {}, `${lado}: study-stats sem atividade`);
        assert.deepEqual(statsBruto.prompts, [], `${lado}: study-stats sem prompts`);
        assert.deepEqual(statsBruto.usage, {}, `${lado}: study-stats sem uso`);
        const arquivoEstado = lado === 'fiel' ? path.join(montado.raiz, 'desk.json') : path.join(montado.raiz, 'estado.json');
        const bruto = lerJson(arquivoEstado);
        assert.equal(bruto.theme, tema === 'escuro' ? 'dark' : 'light', `${lado}: tema`);
        assert.deepEqual(bruto.studyPlan, {tasks: [], notes: '', exams: [], examDismissedOn: ''}, `${lado}: studyPlan cru vazio`);
      }
      const arquivos = [
        path.join(fiel.raiz, 'desk.json'), path.join(fiel.raiz, 'config.json'),
        path.join(porte.raiz, 'estado.json'), path.join(porte.raiz, 'config.json'),
      ].map((caminho) => readFileSync(caminho, 'utf8'));
      const texto = [JSON.stringify(fiel.estado), JSON.stringify(porte.estado), ...arquivos].join('\n');
      for (const marcador of MARCADORES_B7) {
        assert.equal(marcador.test(texto), false,
          `caderno-vazio: recebido ${JSON.stringify(marcador.exec(texto)?.[0])}; esperado estado sem semente B.7`);
      }
    });
  }
});

test('semente backupPrevia: material stale no snapshot recente, referencia para remapeamento e staging fora do hash', () => {
  comBase((base) => {
    const recente = BACKUP_PREVIA_SNAPSHOTS[0];
    const material = recente.entries.find((entrada) => entrada.path === MATERIAL_RECENTE);
    assert.ok(material, `backupPrevia: snapshot recente sem ${MATERIAL_RECENTE}; esperado materia sintetica da versao`);
    assert.equal(material.kind, 'material', 'backupPrevia: entrada de material');
    assert.equal(material.courseId, 'curso-b1', 'backupPrevia: courseId do material');
    assert.equal(path.extname(MATERIAL_RECENTE), '.md', 'backupPrevia: material .md fora do passeio .pdf/.xopp da projecao');
    assert.ok(resumoSnapshotBackupPrevia(recente).entries.some((entrada) => entrada.path === MATERIAL_RECENTE), 'backupPrevia: resumo inclui o material');
    const destinoFiel = path.join(base, 'area-fiel', 'backup-destino');
    const destinoPorte = path.join(base, 'area-porte', 'backup-destino');
    const fiel = montarEstadoTravado('caderno-vazio', {backupPrevia: true, destinoBackup: destinoFiel, lado: 'fiel', raiz: path.join(base, 'runtime-fiel'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    const porte = montarEstadoTravado('caderno-vazio', {backupPrevia: true, destinoBackup: destinoPorte, lado: 'porte', raiz: path.join(base, 'runtime-porte'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    conferirPar('backup-previa', 'caderno-vazio', fiel, porte);
    assert.equal(fiel.estado.mesaBackup.destinoConteudo, porte.estado.mesaBackup.destinoConteudo, 'destino identico nos dois lados');
    for (const [lado, montado, destino] of [['fiel', fiel, destinoFiel], ['porte', porte, path.join(destinoPorte, 'Summa Nativo')]]) {
      const dir = path.join(destino, 'snapshots', recente.id);
      const manifesto = lerJson(path.join(dir, 'manifest.json'));
      assert.equal(manifesto.materials.length, 1, `${lado}: manifesto sem grupo de material`);
      assert.deepEqual(manifesto.materials[0], {
        courseId: 'curso-b1', name: 'Estudo (B.1)', archiveBase: 'courses/Estudo (B.1)',
        sourceDir: MATERIAL_ORIGEM, sourceReal: MATERIAL_ORIGEM,
      }, `${lado}: grupo de material`);
      assert.equal(existsSync(MATERIAL_ORIGEM), false, `${lado}: origem sintetica ausente => stale nos dois lados`);
      assert.equal(manifesto.policy.externalAllowlist, 0, `${lado}: sem allowlist externa`);
      const entrada = manifesto.entries.find((item) => item.path === MATERIAL_RECENTE);
      const dataMateria = path.join(dir, 'data', ...MATERIAL_RECENTE.split('/'));
      assert.equal(existsSync(dataMateria), true, `${lado}: data do material`);
      assert.equal(readFileSync(path.join(dir, 'data', 'config.json'), 'utf8').includes(MATERIAL_ORIGEM), true, `${lado}: config do snapshot cita a origem`);
      const antigo = lerJson(path.join(destino, 'snapshots', BACKUP_PREVIA_SNAPSHOTS[1].id, 'manifest.json'));
      assert.deepEqual(antigo.materials, [], `${lado}: versao antiga sem materiais`);
      /* O preview copia os dados para <runtime>/.backup/staging/<plano>/; o
         material .md não entra em arquivosPdf/arquivosXopp e o hash travado
         continua o declarado. */
      const staged = path.join(montado.raiz, '.backup', 'staging', 'plan-1-abcdef', ...MATERIAL_RECENTE.split('/'));
      mkdirSync(path.dirname(staged), {recursive: true});
      copyFileSync(dataMateria, staged);
      assert.equal(entrada.kind, 'material', `${lado}: kind da entrada`);
      assert.equal(hashEstadoAtual({nome: 'caderno-vazio', lado, raiz: montado.raiz}), fiel.hash, `${lado}: staging da previa nao muda a projecao`);
    }
  });
});

test('semente caderno-vazio sobrevive ao boot: show e batimento regravam study-stats sem mudar a projecao travada', () => {
  comBase((base) => {
    const fiel = montarEstadoTravado('caderno-vazio', {lado: 'fiel', raiz: path.join(base, 'fiel'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    const porte = montarEstadoTravado('caderno-vazio', {lado: 'porte', raiz: path.join(base, 'porte'), tema: 'claro', instanteMs: INSTANTE_CONGELADO_MS});
    conferirPar('caderno-vazio', 'caderno-vazio', fiel, porte);
    /* O boot da fiel (main.cjs:195,301) e o do porte (estudo-ciclo) gravam
       study-stats no show e no batimento de 15 s: a loja vazia congelada
       mantém a projeção (só meta.frozen muda, campo de boot). */
    for (const [lado, montado, dirStats] of [
      ['fiel', fiel, fiel.raiz],
      ['porte', porte, path.join(porte.raiz, 'estudo')],
    ]) {
      estatisticasFiel.recordLifecycle(dirStats, {id: randomUUID(), at: INSTANTE_CONGELADO_MS, kind: 'show'});
      for (let i = 0; i < 2; i++) {
        estatisticasFiel.recordActivity(dirStats, {id: randomUUID(), at: INSTANTE_CONGELADO_MS, now: INSTANTE_CONGELADO_MS,
          courseId: 'curso-b1', running: true, visible: true});
      }
      const conferencia = conferirEstadoTravado({nome: 'caderno-vazio', lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
      assert.equal(conferencia.ok, true, `${lado}: confere depois do show+batimento (${conferencia.divergencias.join('; ')})`);
      assert.equal(conferencia.valoresDeBoot['studyStats.meta.frozen'], false, `${lado}: show gravou meta.frozen false`);
      assert.equal(hashEstadoAtual({nome: 'caderno-vazio', lado, raiz: montado.raiz}), fiel.hash, `${lado}: projecao igual a declarada`);
    }
  });
});

function linhasCadernoVazio() {
  const ref = 'body>section:nth-of-type(3)';
  const barra = `${ref}>div:nth-of-type(1)`;
  const head = `${barra}>div:nth-of-type(1)`;
  const view = `${ref}>div:nth-of-type(2)`;
  return [
    {caminho: 'body', tag: 'body', texto: '', attrs: {}},
    {caminho: ref, tag: 'section', texto: '', attrs: {id: 'references', 'aria-label': 'Referências de estudo'}},
    {caminho: barra, tag: 'div', texto: '', attrs: {id: 'review-bar'}},
    {caminho: `${head}>h2:nth-of-type(1)`, tag: 'h2', texto: 'Caderno de revisão', attrs: {}},
    {caminho: `${head}>span:nth-of-type(1)`, tag: 'span', texto: 'Estudo (B.1)', attrs: {}},
    {caminho: `${head}>button:nth-of-type(1)`, tag: 'button', texto: 'Revisão', attrs: {'aria-pressed': 'true'}},
    {caminho: `${head}>button:nth-of-type(1)>span:nth-of-type(1)`, tag: 'span', texto: '0', attrs: {}},
    {caminho: `${head}>button:nth-of-type(2)`, tag: 'button', texto: 'Notas', attrs: {'aria-pressed': 'false'}},
    {caminho: `${head}>button:nth-of-type(2)>span:nth-of-type(1)`, tag: 'span', texto: '0', attrs: {}},
    {caminho: `${head}>button:nth-of-type(3)`, tag: 'button', texto: 'Fechar o Caderno', attrs: {title: 'Fechar o Caderno', 'aria-label': 'Fechar o Caderno'}},
    {caminho: view, tag: 'div', texto: '', attrs: {id: 'review-view'}},
    {caminho: `${view}>div:nth-of-type(1)`, tag: 'div', texto: '', attrs: {}},
    {caminho: `${view}>div:nth-of-type(1)>h3:nth-of-type(1)`, tag: 'h3', texto: 'Nada guardado ainda', attrs: {}},
    {caminho: `${view}>div:nth-of-type(1)>p:nth-of-type(1)`, tag: 'p', texto: 'Quando o tutor der uma boa resposta, clique no marcador dela para revisar.', attrs: {}},
  ];
}

test('validador caderno-vazio: aceita o despejo vazio e recusa conteudo, contagem e marcador B.7', () => {
  const caderno = TELAS['caderno-vazio'];
  assert.ok(caderno, 'caderno-vazio ausente');
  const linhas = linhasCadernoVazio();
  caderno.validar(linhas, {lado: 'fiel', todas: linhas});
  caderno.validar(linhas, {lado: 'porte', todas: linhas});
  const recusar = (outras, rotulo) => assert.throws(
    () => caderno.validar(outras, {lado: 'fiel', todas: [...linhas, ...outras]}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message), `${rotulo}: deveria recusar com recebido/esperado`,
  );
  recusar(linhas.filter((linha) => linha.texto !== 'Nada guardado ainda'), 'sem titulo do vazio');
  recusar(linhas.filter((linha) => linha.attrs?.id !== 'review-bar'), 'sem barra do Caderno');
  recusar(linhas.filter((linha) => linha.attrs?.id !== 'review-view'), 'sem quadro do Caderno');
  recusar(linhas.filter((linha) => !(linha.tag === 'span' && linha.texto === '0')).concat([{caminho: 'body>x', tag: 'span', texto: '0', attrs: {}}]), 'uma contagem 0 só');
  recusar([...linhas, {caminho: 'body>section:nth-of-type(3)>div:nth-of-type(2)>div:nth-of-type(2)>section:nth-of-type(1)', tag: 'section', texto: '', attrs: {id: 'review-today'}}], 'cartao de hoje presente');
  recusar([...linhas, {caminho: 'body>section:nth-of-type(3)>div:nth-of-type(2)>aside:nth-of-type(1)', tag: 'aside', texto: '', attrs: {id: 'review-list', 'aria-label': 'Todos os itens'}}], 'lista lateral presente');
  recusar([...linhas, {caminho: 'body>section:nth-of-type(3)>div:nth-of-type(3)', tag: 'div', texto: '', attrs: {id: 'notebook-notes'}}], 'vista de notas visivel');
  const comB7 = [...linhas, {caminho: 'body>header:nth-of-type(1)>div:nth-of-type(1)>span:nth-of-type(1)', tag: 'span', texto: 'Plano · agora', attrs: {}}];
  assert.throws(() => caderno.validar(linhas, {lado: 'fiel', todas: comB7}), (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message), 'marcador B.7 em todas');
});

function linhasCompartilhar() {
  const dialogo = 'body>dialog:nth-of-type(16)';
  const form = `${dialogo}>form:nth-of-type(1)`;
  const secao = `${form}>div:nth-of-type(2)>div:nth-of-type(1)>section:nth-of-type(3)`;
  return [
    {caminho: 'body', tag: 'body', texto: '', attrs: {}},
    {caminho: dialogo, tag: 'dialog', texto: '', attrs: {id: 'mesa-backup-panel'}},
    {caminho: `${form}>div:nth-of-type(1)>h2:nth-of-type(1)`, tag: 'h2', texto: 'Backup e compartilhar', attrs: {}},
    {caminho: `${form}>div:nth-of-type(2)>nav:nth-of-type(1)>button:nth-of-type(1)`, tag: 'button', texto: 'Backup', attrs: {'aria-current': 'false'}},
    {caminho: `${form}>div:nth-of-type(2)>nav:nth-of-type(1)>button:nth-of-type(2)`, tag: 'button', texto: 'Restaurar', attrs: {'aria-current': 'false'}},
    {caminho: `${form}>div:nth-of-type(2)>nav:nth-of-type(1)>button:nth-of-type(3)`, tag: 'button', texto: 'Compartilhar', attrs: {'aria-current': 'true'}},
    {caminho: secao, tag: 'section', texto: '', attrs: {'aria-label': 'Compartilhar'}},
    {caminho: `${secao}>h3:nth-of-type(1)`, tag: 'h3', texto: 'Compartilhar matéria', attrs: {}},
    {caminho: `${secao}>div:nth-of-type(1)>strong:nth-of-type(1)`, tag: 'strong', texto: 'Matéria ativa: Estudo (B.1)', attrs: {}},
    {caminho: `${secao}>div:nth-of-type(2)>span:nth-of-type(1)`, tag: 'span', texto: 'Pasta de exportação', attrs: {}},
    {caminho: `${secao}>div:nth-of-type(2)>div:nth-of-type(1)>input:nth-of-type(1)`, tag: 'input', texto: '', attrs: {id: 'mesa-bkp-share-dest', 'aria-label': 'Pasta de exportação', placeholder: 'Nenhuma pasta escolhida', value: '/tmp/base/backup-destino'}},
    {caminho: `${secao}>div:nth-of-type(2)>div:nth-of-type(1)>button:nth-of-type(1)`, tag: 'button', texto: 'Escolher pasta…', attrs: {}},
    {caminho: `${secao}>label:nth-of-type(1)`, tag: 'label', texto: 'Incluir sessões no pacote', attrs: {}},
    {caminho: `${secao}>label:nth-of-type(1)>input:nth-of-type(1)`, tag: 'input', texto: '', attrs: {id: 'mesa-bkp-conv', value: 'on'}},
    {caminho: `${secao}>div:nth-of-type(3)>button:nth-of-type(1)`, tag: 'button', texto: 'Exportar matéria…', attrs: {}},
    {caminho: `${secao}>div:nth-of-type(3)>button:nth-of-type(2)`, tag: 'button', texto: 'Importar arquivo…', attrs: {}},
    {caminho: `${form}>div:nth-of-type(3)>button:nth-of-type(1)`, tag: 'button', texto: 'Cancelar', attrs: {}},
  ];
}

test('validador backup-compartilhar: aceita a aba Compartilhar e recusa ausencias, pasta vazia e previa de importacao', () => {
  const compartilhar = TELAS['backup-compartilhar'];
  assert.ok(compartilhar, 'backup-compartilhar ausente');
  const linhas = linhasCompartilhar();
  compartilhar.validar(linhas, {lado: 'fiel'});
  compartilhar.validar(linhas, {lado: 'porte'});
  const recusar = (outras, rotulo) => assert.throws(
    () => compartilhar.validar(outras, {lado: 'fiel'}),
    (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message), `${rotulo}: deveria recusar com recebido/esperado`,
  );
  for (const texto of ['Compartilhar matéria', 'Matéria ativa: Estudo (B.1)', 'Pasta de exportação', 'Escolher pasta…', 'Incluir sessões no pacote', 'Exportar matéria…', 'Importar arquivo…']) {
    recusar(linhas.filter((linha) => linha.texto !== texto), `sem ${texto}`);
  }
  recusar(linhas.filter((linha) => linha.attrs?.id !== 'mesa-bkp-share-dest'), 'sem campo de pasta');
  recusar(linhas.filter((linha) => linha.attrs?.id !== 'mesa-bkp-conv'), 'sem incluir sessoes');
  recusar(linhas.map((linha) => (linha.attrs?.id === 'mesa-bkp-share-dest' ? {...linha, attrs: {...linha.attrs, value: ''}} : linha)), 'pasta de exportacao vazia');
  recusar([...linhas, {caminho: 'body>dialog:nth-of-type(16)>form:nth-of-type(1)>div:nth-of-type(2)>div:nth-of-type(1)>section:nth-of-type(3)>div:nth-of-type(4)>h3:nth-of-type(1)', tag: 'h3', texto: 'Prévia da importação', attrs: {}}], 'previa de importacao visivel');
  for (const tema of ['claro', 'escuro']) {
    for (const lado of ['fiel', 'porte']) {
      for (const marcador of ['Plano · agora', 'Caderno 1', 'Simulado sintético B.7']) {
        const comB7 = [...linhas, {caminho: 'body>header:nth-of-type(1)>div:nth-of-type(1)>span:nth-of-type(1)', tag: 'span', texto: marcador, attrs: {}}];
        assert.throws(() => compartilhar.validar(linhas, {lado, todas: comB7, tema}),
          (erro) => /recebido/.test(erro.message) && /esperado/.test(erro.message),
          `marcador B.7 ${JSON.stringify(marcador)} em todas (${lado}, ${tema})`);
      }
    }
  }
});
