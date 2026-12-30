// @ts-check
/* Recaptura da aba Backup sem semente B.7 (item 2 do plano-14): a tela base
   backup usa o preset caderno-vazio + backupPrevia (mesmo estado das abas
   Restaurar/Prévia/Compartilhar), com mesa-backup.json/config locais, plano
   vazio, sem review/agenda/Caderno 1/Simulado B.7, study-stats vazio
   congelado e tema/instante congelados; o mesmo hash nos dois lados e nos
   dois temas. O validador recusa marcadores B.7, exige os campos da aba
   Backup preservados (destino, automático, intervalo/parado/guardar,
   Fazer backup agora, Último + última versão, abas) e, no porte pós-corte
   Git, recusa os controles de Git (o fiel 1.5.3 ainda os emite). Não abre o
   app nem toca dados reais. */
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {INSTANTE_CONGELADO_MS, conferirEstadoTravado, montarEstadoTravado} from '../scripts/semente-estado-travado.mjs';
import {compararEstruturas, filtrarLinhasIsentas} from '../scripts/estrutural.mjs';
import {TELAS} from '../scripts/par-telas/index.mjs';
import {validarSemMarcadoresB7} from '../scripts/par-telas/sidechat-apoio.mjs';

const TELAS_BACKUP = ['backup', 'backup-restaurar', 'backup-previa', 'backup-compartilhar'];
const TEMAS = ['claro', 'escuro'];
const SNAP_RECENTE = 'snap-20261214T145900000Z-a1b2c3';
const ULTIMA_VERSAO = `${SNAP_RECENTE} · 195 B`;
const MARCADORES_B7 = [/·\s*agora/, /B\.7/, /Simulado/, /Plano sintético/, /Caderno 1/, /semente-b7/];
const MARCADORES_VALIDADOR = [
  ['Plano · agora', 'Plano · agora'],
  ['Caderno 1', 'Caderno 1'],
  ['Simulado sintético B.7', 'Simulado sintético B.7'],
];

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'backup-recaptura-'));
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

function montar(raiz, destino, lado, tema, opcoes) {
  return montarEstadoTravado('caderno-vazio', {
    ...opcoes, destinoBackup: destino, lado, raiz, tema, instanteMs: INSTANTE_CONGELADO_MS,
  });
}

function conferirPar(nome, fiel, porte) {
  assert.match(fiel.hash, /^[0-9a-f]{64}$/, `${nome}: hash fiel`);
  assert.equal(fiel.hash, porte.hash, `${nome}: hash fiel x porte`);
  for (const [lado, montado] of [['fiel', fiel], ['porte', porte]]) {
    const conferencia = conferirEstadoTravado({nome: 'caderno-vazio', lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
    assert.equal(conferencia.ok, true, `${nome} (${lado}): confere (${conferencia.divergencias.join('; ')})`);
  }
}

test('definicoes: backup e as tres abas usam caderno-vazio + backupPrevia, com destino temporario e validadores', () => {
  for (const nome of TELAS_BACKUP) {
    const def = TELAS[nome];
    assert.ok(def, `${nome}: tela ausente em scripts/par-telas/index.mjs; esperado definicao registrada`);
    assert.equal(def.id, nome, `${nome}: id`);
    assert.equal(def.estado, 'caderno-vazio', `${nome}: estado sem semente B.7 (caderno-vazio)`);
    assert.equal(def.opcoesEstado?.backupPrevia, true, `${nome}: opcoesEstado.backupPrevia`);
    assert.equal(def.precisaDestinoBackup, true, `${nome}: precisaDestinoBackup`);
    assert.equal(def.escopo?.descricao, '#mesa-backup-panel', `${nome}: escopo`);
    assert.equal(typeof def.fiel, 'function', `${nome}: fluxo fiel`);
    assert.equal(typeof def.validar, 'function', `${nome}: validar`);
    assert.ok(Array.isArray(def.porte?.ops) && def.porte.ops.length > 0, `${nome}: porte.ops`);
    assert.ok(!def.porte.ops.includes('moveabs'), `${nome}: o runner move o ponteiro no fim`);
    assert.throws(() => def.validar([], {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      return true;
    }, `${nome}: validar recusa despejo vazio nomeando recebido/esperado`);
  }
});

test('semente backup: mesmo hash fiel x porte nos dois temas, plano vazio sem B.7, stats vazio congelado e tema/instante gravados', () => {
  const hashesTema = {};
  for (const tema of TEMAS) {
    comBase((base) => {
      const {def, opcoes} = opcoesDaTela('backup');
      const destinoFiel = path.join(base, 'area-fiel', 'backup-destino');
      const destinoPorte = path.join(base, 'area-porte', 'backup-destino');
      const fiel = montar(path.join(base, 'runtime-fiel'), destinoFiel, 'fiel', tema, opcoes);
      const porte = montar(path.join(base, 'runtime-porte'), destinoPorte, 'porte', tema, opcoes);
      conferirPar(`backup ${tema}`, fiel, porte);
      hashesTema[tema] = fiel.hash;
      for (const [lado, montado, destino] of [['fiel', fiel, destinoFiel], ['porte', porte, destinoPorte]]) {
        const estado = montado.estado;
        assert.deepEqual(estado.studyPlan, {tasks: [], notes: '', exams: [], examDismissedOn: ''}, `${lado}: plano vazio puro`);
        assert.equal(estado.review, null, `${lado}: sem review.json`);
        assert.equal(estado.reviewSchedule, null, `${lado}: sem agenda`);
        assert.ok(estado.studyStats, `${lado}: study-stats vazio congelado`);
        assert.deepEqual(estado.studyStats.activity, {}, `${lado}: stats sem atividade`);
        assert.deepEqual(estado.studyStats.prompts, [], `${lado}: stats sem prompts`);
        assert.deepEqual(estado.studyStats.usage, {}, `${lado}: stats sem uso`);
        assert.deepEqual(estado.studyStats.meta.timer, {running: true, idle: false, held: false, courseId: 'curso-b1',
          startedAt: INSTANTE_CONGELADO_MS - 120000, seconds: 120, lastSession: null}, `${lado}: cronometro congelado`);
        assert.deepEqual(estado.pdfNotes, {}, `${lado}: pdf-notes vazio`);
        assert.equal(estado.mesaBackup?.destination, '<destino:backup-destino>', `${lado}: destino normalizado`);
        assert.match(String(estado.mesaBackup?.destinoConteudo), /^[0-9a-f]{64}$/, `${lado}: digest do destino`);
        const arquivoEstado = lado === 'fiel' ? path.join(montado.raiz, 'desk.json') : path.join(montado.raiz, 'estado.json');
        assert.equal(lerJson(arquivoEstado).theme, tema === 'escuro' ? 'dark' : 'light', `${lado}: tema gravado`);
        const mesa = lerJson(path.join(montado.raiz, 'mesa-backup.json'));
        assert.equal(mesa.destination, destino, `${lado}: mesa-backup.json aponta o destino local da semente`);
        assert.equal(path.relative(montado.raiz, destino).startsWith('..'), true, `${lado}: destino fora do runtime`);
        assert.equal(existsSync(path.join(montado.raiz, 'config.json')), true, `${lado}: config local`);
        for (const rel of lado === 'fiel'
          ? ['review.json', 'review-schedule.json']
          : [path.join('estudo', 'review.json'), path.join('estudo', 'review-schedule.json')]) {
          assert.equal(existsSync(path.join(montado.raiz, rel)), false, `${lado}: recebido ${rel}; esperado sem review/agenda`);
        }
        const statsCaminho = lado === 'fiel' ? path.join(montado.raiz, 'study-stats.json') : path.join(montado.raiz, 'estudo', 'study-stats.json');
        const stats = lerJson(statsCaminho);
        assert.deepEqual(stats.activity, {}, `${lado}: stats cru sem atividade`);
        assert.deepEqual(stats.prompts, [], `${lado}: stats cru sem prompts`);
        assert.deepEqual(stats.usage, {}, `${lado}: stats cru sem uso`);
        assert.equal(stats.meta.frozen, true, `${lado}: meta.frozen true congelado`);
        const pdfNotes = lado === 'fiel' ? path.join(montado.raiz, 'pdf-notes.json') : path.join(montado.raiz, 'estudo', 'pdf-notes.json');
        const arquivos = [arquivoEstado, path.join(montado.raiz, 'config.json'), path.join(montado.raiz, 'mesa-backup.json'), pdfNotes, statsCaminho]
          .map((caminho) => readFileSync(caminho, 'utf8'));
        const texto = [JSON.stringify(estado), ...arquivos].join('\n');
        for (const marcador of MARCADORES_B7) {
          assert.equal(marcador.test(texto), false,
            `${lado} (${tema}): recebido ${JSON.stringify(marcador.exec(texto)?.[0])}; esperado estado sem semente B.7`);
        }
      }
      const outroInstante = montar(path.join(base, 'runtime-outro'), path.join(base, 'area-outro', 'backup-destino'), 'fiel',
        tema, opcoes);
      const diferente = montarEstadoTravado('caderno-vazio', {...opcoes, destinoBackup: path.join(base, 'area-outro', 'backup-destino'),
        lado: 'fiel', raiz: path.join(base, 'runtime-instante'), tema, instanteMs: INSTANTE_CONGELADO_MS + 24 * 60 * 60 * 1000});
      assert.equal(outroInstante.hash, fiel.hash, `${tema}: mesmo instante repete o hash`);
      assert.notEqual(diferente.hash, fiel.hash, `${tema}: outro instante muda o hash (instante congelado na projecao)`);
      assert.equal(def.estado, 'caderno-vazio', `${tema}: estado da tela sem B.7`);
    });
  }
  assert.equal(hashesTema.claro, hashesTema.escuro, 'o hash da projecao independe do tema (como nos demais presets)');
});

test('semente backup: as quatro telas de Backup compartilham a mesma semente caderno-vazio + backupPrevia (mesmo hash)', () => {
  for (const tema of TEMAS) {
    comBase((base) => {
      const hashes = TELAS_BACKUP.map((nome) => {
        const {def, opcoes} = opcoesDaTela(nome);
        const destino = path.join(base, `area-${nome}`, 'backup-destino');
        const montado = montar(path.join(base, `runtime-${nome}`), destino, 'fiel', tema, opcoes);
        assert.equal(def.estado, 'caderno-vazio', `${nome}: estado sem semente B.7`);
        return montado.hash;
      });
      assert.equal(new Set(hashes).size, 1, `${tema}: recebido hashes ${JSON.stringify(hashes)}; esperado a mesma semente nas quatro telas de Backup`);
    });
  }
});

function linha(caminho, tag, texto, attrs = {}) {
  return {caminho, tag, texto, attrs};
}

function linhasBackupBase({comGit = false, destino = '/tmp/base/backup-destino'} = {}) {
  const dialogo = 'body>dialog:nth-of-type(16)';
  const form = `${dialogo}>form:nth-of-type(1)`;
  const secao = `${form}>div:nth-of-type(2)>div:nth-of-type(1)>section:nth-of-type(1)`;
  const linhas = [
    linha('body', 'body', ''),
    linha(dialogo, 'dialog', '', {id: 'mesa-backup-panel'}),
    linha(`${form}>div:nth-of-type(1)>h2:nth-of-type(1)`, 'h2', 'Backup e compartilhar', {id: 'mesa-bkp-titulo'}),
    linha(`${form}>div:nth-of-type(2)>nav:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Backup'),
    linha(`${form}>div:nth-of-type(2)>nav:nth-of-type(1)>button:nth-of-type(2)`, 'button', 'Restaurar'),
    linha(`${form}>div:nth-of-type(2)>nav:nth-of-type(1)>button:nth-of-type(3)`, 'button', 'Compartilhar'),
    linha(secao, 'section', '', {'aria-label': 'Backup'}),
    linha(`${secao}>h3:nth-of-type(1)`, 'h3', 'Backup local'),
    linha(`${secao}>div:nth-of-type(1)>span:nth-of-type(1)`, 'span', 'Pasta de backup'),
    linha(`${secao}>div:nth-of-type(1)>div:nth-of-type(1)>input:nth-of-type(1)`, 'input', '',
      {id: 'mesa-bkp-dest', 'aria-label': 'Pasta de backup', placeholder: 'Nenhuma pasta escolhida', value: destino}),
    linha(`${secao}>div:nth-of-type(1)>div:nth-of-type(1)>button:nth-of-type(1)`, 'button', 'Escolher pasta…'),
    linha(`${secao}>label:nth-of-type(1)`, 'label', 'Backup automático'),
    linha(`${secao}>label:nth-of-type(1)>input:nth-of-type(1)`, 'input', '', {id: 'mesa-bkp-auto', value: 'on'}),
    linha(`${secao}>div:nth-of-type(2)>label:nth-of-type(1)`, 'label', 'a cada horas'),
    linha(`${secao}>div:nth-of-type(2)>label:nth-of-type(1)>input:nth-of-type(1)`, 'input', '',
      {id: 'mesa-bkp-intervalo', 'aria-label': 'Intervalo em horas', value: '24'}),
    linha(`${secao}>div:nth-of-type(2)>label:nth-of-type(2)`, 'label', 'depois de min sem uso'),
    linha(`${secao}>div:nth-of-type(2)>label:nth-of-type(2)>input:nth-of-type(1)`, 'input', '',
      {id: 'mesa-bkp-parado', 'aria-label': 'Minutos de inatividade', value: '30'}),
    linha(`${secao}>div:nth-of-type(2)>label:nth-of-type(3)`, 'label', 'guardar versões'),
    linha(`${secao}>div:nth-of-type(2)>label:nth-of-type(3)>input:nth-of-type(1)`, 'input', '',
      {id: 'mesa-bkp-guardar', 'aria-label': 'Versões guardadas', value: '10'}),
  ];
  if (comGit) {
    linhas.push(
      linha(`${secao}>label:nth-of-type(2)`, 'label', 'Versionar no Git', {title: 'destino separado do repositório do app'}),
      linha(`${secao}>label:nth-of-type(2)>input:nth-of-type(1)`, 'input', '', {id: 'mesa-bkp-git', value: 'on'}),
    );
  }
  linhas.push(
    linha(`${secao}>div:nth-of-type(4)>button:nth-of-type(1)`, 'button', 'Fazer backup agora', {title: 'Até 10 versões antigas.'}),
    linha(`${secao}>div:nth-of-type(5)>strong:nth-of-type(1)`, 'strong', 'Último: 14/12/2026, 14:59 (há 5 dias)'),
    linha(`${secao}>div:nth-of-type(5)>span:nth-of-type(1)`, 'span', ULTIMA_VERSAO),
    linha(`${form}>div:nth-of-type(3)>button:nth-of-type(1)`, 'button', 'Cancelar'),
    linha(`${form}>div:nth-of-type(3)>button:nth-of-type(2)`, 'button', 'Salvar configurações'),
  );
  return linhas;
}

test('validador backup: aceita a aba Backup esperada e recusa Git no porte, B.7 e ausencias nos dois temas', () => {
  for (const tema of TEMAS) {
    for (const lado of ['fiel', 'porte']) {
      const linhas = linhasBackupBase({comGit: lado === 'fiel'});
      TELAS.backup.validar(linhas, {lado, todas: linhas, tema});
    }
  }
  const recusar = (linhas, contexto, rotulo) => assert.throws(
    () => TELAS.backup.validar(linhas, contexto),
    (erro) => {
      assert.match(erro.message, /recebido/, `${rotulo}: mensagem deve nomear o recebido`);
      assert.match(erro.message, /esperado/, `${rotulo}: mensagem deve nomear o esperado`);
      return true;
    }, `${rotulo}: deveria recusar nomeando recebido/esperado`,
  );
  const porte = linhasBackupBase({comGit: false});
  const fiel = linhasBackupBase({comGit: true});
  recusar(linhasBackupBase({comGit: true}), {lado: 'porte', todas: linhasBackupBase({comGit: true})}, 'porte com Versionar no Git');
  const comCamposGit = [...porte,
    linha(`${porte[6].caminho}>div:nth-of-type(3)`, 'div', '', {}),
    linha(`${porte[6].caminho}>div:nth-of-type(3)>input:nth-of-type(1)`, 'input', '', {id: 'mesa-bkp-gitroot'}),
  ];
  recusar(comCamposGit, {lado: 'porte', todas: comCamposGit}, 'porte com #mesa-bkp-gitroot');
  recusar(linhasBackupBase({comGit: false}), {lado: 'fiel', todas: linhasBackupBase({comGit: false})}, 'fiel sem o controle Versionar no Git da referencia');
  for (const id of ['mesa-bkp-dest', 'mesa-bkp-auto', 'mesa-bkp-intervalo', 'mesa-bkp-parado', 'mesa-bkp-guardar']) {
    const semCampo = porte.filter((l) => l.attrs?.id !== id);
    recusar(semCampo, {lado: 'porte', todas: semCampo}, `sem #${id}`);
  }
  const semDestino = porte.map((l) => (l.attrs?.id === 'mesa-bkp-dest' ? {...l, attrs: {...l.attrs, value: ''}} : l));
  recusar(semDestino, {lado: 'porte', todas: semDestino}, 'destino vazio');
  const semRodar = porte.filter((l) => !(l.tag === 'button' && l.texto === 'Fazer backup agora'));
  recusar(semRodar, {lado: 'porte', todas: semRodar}, 'sem Fazer backup agora');
  const semUltimo = porte.filter((l) => !(l.tag === 'strong' && String(l.texto).startsWith('Último:')));
  recusar(semUltimo, {lado: 'porte', todas: semUltimo}, 'sem Ultimo');
  const semVersao = porte.filter((l) => l.texto !== ULTIMA_VERSAO);
  recusar(semVersao, {lado: 'porte', todas: semVersao}, 'sem a ultima versao da lista/ledger');
  const semAba = porte.filter((l) => !(l.tag === 'button' && l.texto === 'Restaurar'));
  recusar(semAba, {lado: 'porte', todas: semAba}, 'sem a aba Restaurar preservada');
  for (const tema of TEMAS) {
    for (const lado of ['fiel', 'porte']) {
      const base = lado === 'fiel' ? fiel : porte;
      for (const [rotulo, texto] of MARCADORES_VALIDADOR) {
        const extra = linha('body>header:nth-of-type(1)>div:nth-of-type(1)>span:nth-of-type(1)', 'span', texto);
        recusar(base, {lado, todas: [...base, extra], tema}, `B.7 ${rotulo} em todas (${lado}, ${tema})`);
      }
      const selo = linha('body>header:nth-of-type(1)>button:nth-of-type(2)', 'button', '1', {id: 'review-count'});
      recusar(base, {lado, todas: [...base, selo], tema}, `selo Caderno 1 (${lado}, ${tema})`);
    }
  }
});

test('comparador do backup: isenta so rotulo "Versionar no Git" e #mesa-bkp-git (corte 18/12), nada mais', () => {
  const def = TELAS.backup;
  assert.deepEqual(def.isencaoComparadorFiel, [
    {tag: 'label', texto: 'Versionar no Git'},
    {tag: 'input', id: 'mesa-bkp-git'},
  ]);
  const comCaixa = (linhas) => linhas.map((l) => ({...l, rect: [0, 0, 1, 1], estilo: {}}));
  const fiel = linhasBackupBase({comGit: true});
  const porte = linhasBackupBase({comGit: false});
  assert.equal(fiel.length - porte.length, 2, 'a fiel tem exatamente o rotulo e o checkbox Git a mais');
  const semIsencao = compararEstruturas(comCaixa(fiel), comCaixa(porte)).falhas;
  assert.equal(semIsencao.filter((f) => f.startsWith('FALTA-NO-PORTE ')).length, 2,
    `sem isencao deveriam faltar so o rotulo e o checkbox; recebido ${JSON.stringify(semIsencao)}`);
  const fielIsento = filtrarLinhasIsentas(fiel, def.isencaoComparadorFiel);
  assert.equal(fielIsento.length, porte.length);
  assert.deepEqual(compararEstruturas(comCaixa(fielIsento), comCaixa(porte)).falhas, [],
    'com a isencao so do rotulo + checkbox Git o par fica limpo');
  const secao = 'body>dialog:nth-of-type(16)>form:nth-of-type(1)>div:nth-of-type(2)>div:nth-of-type(1)>section:nth-of-type(1)';
  const outroRotulo = [...fiel, linha(`${secao}>label:nth-of-type(9)`, 'label', 'Pasta do repositório de backup')];
  const isentoOutroRotulo = filtrarLinhasIsentas(outroRotulo, def.isencaoComparadorFiel);
  assert.equal(isentoOutroRotulo.length, fielIsento.length + 1, 'outro rotulo Git nao pode ser isentado');
  const faltasOutroRotulo = compararEstruturas(comCaixa(isentoOutroRotulo), comCaixa(porte)).falhas;
  assert.ok(faltasOutroRotulo.some((f) => f.startsWith('FALTA-NO-PORTE ') && f.includes('label:nth-of-type(9)')),
    `rotulo Git diferente continua faltando; recebido ${JSON.stringify(faltasOutroRotulo)}`);
  const outroCampo = [...fiel, linha(`${secao}>input:nth-of-type(9)`, 'input', '', {id: 'mesa-bkp-gitroot'})];
  const isentoOutroCampo = filtrarLinhasIsentas(outroCampo, def.isencaoComparadorFiel);
  assert.equal(isentoOutroCampo.length, fielIsento.length + 1, 'outro campo Git (#mesa-bkp-gitroot) nao pode ser isentado');
  const faltasOutroCampo = compararEstruturas(comCaixa(isentoOutroCampo), comCaixa(porte)).falhas;
  assert.ok(faltasOutroCampo.some((f) => f.startsWith('FALTA-NO-PORTE ') && f.includes('input:nth-of-type(9)')),
    `campo Git diferente continua faltando; recebido ${JSON.stringify(faltasOutroCampo)}`);
  const sobraNoPorte = compararEstruturas(comCaixa(fielIsento), comCaixa(fiel)).falhas;
  assert.equal(sobraNoPorte.filter((f) => f.startsWith('SOBRA-NO-PORTE ')).length, 2,
    'porte com controles Git continua acusando SOBRA-NO-PORTE; recebido ' + JSON.stringify(sobraNoPorte));
});

test('telas de Backup congelam new Date() da fiel no mesmo instante do porte (formatWhen: backup-panel.mjs:63)', async () => {
  for (const nome of TELAS_BACKUP) {
    const janela = {Date};
    const cdp = {
      avaliar: async (/** @type {string} */ expressao) => {
        if (expressao.includes('window.Date = Fixa')) return new Function('window', `return (${expressao});`)(janela);
        if (expressao.includes('getBoundingClientRect')) return {x: 10, y: 10, w: 20, h: 12};
        return true;
      },
      esperar: async () => true,
      enviar: async () => ({}),
    };
    await TELAS[nome].fiel({cdp, aguardar: async () => {}});
    assert.equal(janela.Date.now(), INSTANTE_CONGELADO_MS,
      `${nome}: Date.now da fiel ${janela.Date.now()}; esperado o instante congelado ${INSTANTE_CONGELADO_MS} do porte`);
    assert.equal(new janela.Date().getTime(), INSTANTE_CONGELADO_MS,
      `${nome}: new Date() da fiel ${new janela.Date().getTime()}; esperado ${INSTANTE_CONGELADO_MS} (formatWhen usa new Date())`);
    assert.equal(new janela.Date(1234).getTime(), 1234, `${nome}: new Date(ms) preserva o argumento`);
  }
});

test('marcadores B.7: validarSemMarcadoresB7 recusa · agora, Caderno 1 e Simulado ... B.7 nomeando recebido/esperado', () => {
  const citacao = {
    'Plano · agora': /agora/,
    'Caderno 1': /Caderno 1/,
    'Simulado sintético B.7': /Simulado sintético B\.7/,
  };
  for (const [rotulo, texto] of MARCADORES_VALIDADOR) {
    const linhaB7 = linha('body>header:nth-of-type(1)>div:nth-of-type(1)>span:nth-of-type(1)', 'span', texto);
    assert.throws(() => validarSemMarcadoresB7([linhaB7], 'backup', 'porte'), (erro) => {
      assert.match(erro.message, /recebido/);
      assert.match(erro.message, /esperado/);
      assert.match(erro.message, citacao[rotulo], `${rotulo}: mensagem deve citar o marcador`);
      return true;
    }, `${rotulo}: deveria recusar como marcador B.7`);
  }
});
