// @ts-check
/* Frente de seleção/Citar/⌘⇧N/Salvar/reabrir (B.11 seleção e tinta):
   seed travado sem B.7 (mesa-limpa + PDF outline + pdf-notes vazio), tema e
   instante coerentes, os sete tempos/fotos do par nos dois temas (28) e os
   validadores de cada estado usados pelos roteiros b11sel. Não abre app. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

import {gerarPdfComOutline} from '../scripts/gerar-pdf-outline-b11f15.mjs';
import {
  INSTANTE_CONGELADO_MS, conferirEstadoTravado, hashEstadoAtual, montarEstadoTravado,
} from '../scripts/semente-estado-travado.mjs';

const require = createRequire(import.meta.url);
const estatisticasFiel = require('../casca-real/src/study-data/statistics.cjs');

const RAIZ_TAURI = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SCRIPTS = path.join(RAIZ_TAURI, 'scripts');
const INSTANTE = INSTANTE_CONGELADO_MS;
const OBSERVACAO = 'rever o teorema desta pagina';
const ORIGEM = '(livro-outline.pdf, p. 1)';
const CARTAO = `Observação p. 1 livro-outline.pdf Capitulo 1 Fundamentos - pagina fisica 1 ${OBSERVACAO} Editar Remover`;
const HASH_SELECAO = '5e225716b855ee1636ced41bd1d0ed0177059bf670d2865bf1016ec5d0f4a67c';

let apoio = null;
async function carregarApoio() {
  apoio ??= await import('../scripts/par-telas/selecao-apoio.mjs');
  return apoio;
}

function comBase(usar) {
  const base = mkdtempSync(path.join(tmpdir(), 'selecao-recaptura-'));
  try {
    return usar(base);
  } finally {
    rmSync(base, {recursive: true, force: true});
  }
}

function montarSelecao(m, {base, lado, tema = 'claro', instanteMs = INSTANTE}) {
  const raiz = path.join(base, lado);
  const pdfPath = m.caminhoPdfSelecao({lado, raiz});
  mkdirSync(path.dirname(pdfPath), {recursive: true});
  writeFileSync(pdfPath, gerarPdfComOutline());
  const opcoes = m.opcoesEstadoSelecao({lado, raiz, tema, instanteMs, opencodePath: '/sintetico/fake-opencode.mjs'});
  const montado = montarEstadoTravado('mesa-limpa', opcoes);
  return {...montado, opcoes, pdfPath};
}

function arquivoJson(raiz, rel) {
  return JSON.parse(readFileSync(path.join(raiz, ...rel.split('/')), 'utf8'));
}

function gravarJson(raiz, rel, valor) {
  writeFileSync(path.join(raiz, ...rel.split('/')), `${JSON.stringify(valor, null, 2)}\n`);
}

test('seed: mesa-limpa sem B.7 dá o mesmo hash nos dois lados, valida e muda com o instante', async () => {
  const m = await carregarApoio();
  comBase((base) => {
    for (const tema of ['claro', 'escuro']) {
      const fiel = montarSelecao(m, {base: path.join(base, `f-${tema}`), lado: 'fiel', tema});
      const porte = montarSelecao(m, {base: path.join(base, `p-${tema}`), lado: 'porte', tema});
      assert.match(fiel.hash, /^[0-9a-f]{64}$/, 'hash sha256 do seed');
      assert.equal(fiel.hash, HASH_SELECAO, `${tema}: hash do seed de seleção`);
      assert.equal(fiel.hash, porte.hash, `${tema}: hash fiel x porte`);
      for (const lado of [fiel, porte]) {
        const conferido = conferirEstadoTravado({nome: 'mesa-limpa', lado: lado.lado, raiz: lado.raiz, hashDeclarado: lado.hash});
        assert.equal(conferido.ok, true, `${lado.lado}: confere (${conferido.divergencias.join('; ')})`);
        const info = m.validarEstadoSelecao({
          lado: lado.lado, raiz: lado.raiz, tema, instanteMs: INSTANTE, pdfText: gerarPdfComOutline().toString('latin1'),
        });
        assert.equal(info.revisoesVencendo, 0, `${lado.lado}: nenhuma revisão vencendo (sem "Caderno 1")`);
        assert.equal(info.tarefas, 1, `${lado.lado}: uma tarefa marcada sem texto (sem "Plano · agora")`);
      }
      const rawFiel = arquivoJson(fiel.raiz, 'desk.json');
      const rawPorte = arquivoJson(porte.raiz, 'estado.json');
      assert.equal(rawFiel.theme, tema === 'escuro' ? 'dark' : 'light');
      assert.equal(rawPorte.theme, tema === 'escuro' ? 'dark' : 'light');
      assert.deepEqual(rawFiel.bounds, m.LIMITES_SELECAO);
      assert.deepEqual(arquivoJson(porte.raiz, 'janela-limites.json'), m.LIMITES_SELECAO);
    }
    const a = montarSelecao(m, {base: path.join(base, 'inst-a'), lado: 'fiel'});
    const b = montarSelecao(m, {base: path.join(base, 'inst-b'), lado: 'fiel', instanteMs: INSTANTE + 24 * 60 * 60 * 1000});
    assert.notEqual(a.hash, b.hash, 'instante diferente muda o seed');
  });
});

test('seed: semente com Plano · agora/Caderno 1/Simulado B.7, tema ou instante errado é recusada', async () => {
  const m = await carregarApoio();
  const pdfText = gerarPdfComOutline().toString('latin1');
  const casos = [
    ['tarefa não marcada com texto (Plano · agora)', (raiz) => {
      const desk = arquivoJson(raiz, 'desk.json');
      desk.studyPlan.tasks[0] = {id: 't-1', text: 'Revisar limites', done: false, pdf: '', page: 0};
      gravarJson(raiz, 'desk.json', desk);
    }, /Plano · agora/],
    ['prova Simulado B.7', (raiz) => {
      const desk = arquivoJson(raiz, 'desk.json');
      desk.studyPlan.exams.push({id: 'prova-b7-1', date: '2026-12-17', name: 'Simulado sintético B.7'});
      gravarJson(raiz, 'desk.json', desk);
    }, /Simulado/],
    ['revisão vencendo hoje (Caderno 1)', (raiz) => {
      const agenda = arquivoJson(raiz, 'review-schedule.json');
      agenda.courses['curso-b1'].items[0].due = 20801;
      gravarJson(raiz, 'review-schedule.json', agenda);
    }, /vencendo|Caderno 1/],
    ['sessão com instante real', (raiz) => {
      const desk = arquivoJson(raiz, 'desk.json');
      const conv = JSON.parse(readFileSync(desk.session, 'utf8'));
      conv.started = INSTANTE + 5000;
      writeFileSync(desk.session, `${JSON.stringify(conv, null, 2)}\n`);
    }, /started/],
    ['tema trocado', () => {}, /theme/],
  ];
  for (const [nome, mutar, esperado] of casos) {
    comBase((base) => {
      const montado = montarSelecao(m, {base, lado: 'fiel', tema: nome === 'tema trocado' ? 'claro' : 'claro'});
      mutar(montado.raiz);
      const temaValidado = nome === 'tema trocado' ? 'escuro' : 'claro';
      assert.throws(
        () => m.validarEstadoSelecao({lado: 'fiel', raiz: montado.raiz, tema: temaValidado, instanteMs: INSTANTE, pdfText}),
        (erro) => {
          assert.match(erro.message, /recebido/);
          assert.match(erro.message, /esperado/);
          assert.match(erro.message, esperado);
          return true;
        },
        nome,
      );
    });
  }
});

test('validadores: os sete estados passam nas formas fiel e porte e recusam despejo vazio/errado', async () => {
  const m = await carregarApoio();
  const rect = {x: 300, y: 200, w: 120, h: 30};
  const antesFiel = {
    canvas: true, zoom: '100%', linha: {x: 150, y: 90, w: 300, h: 20}, selecao: '', botao: null,
    dialogoAberto: false, planoAgora: '', cadernoTemItens: false, cadernoContagem: '0', simuladoNoPlano: false,
  };
  const antesPorte = {innerW: 1191, innerH: 763, linha: {x: 150, y: 90, w: 300, h: 20}, enviar: rect, zoom: '100%'};
  const selecao = {botao: {x: 320, y: 120, w: 48, h: 24}, selecao: 'Capitulo 1 Fundamentos - pagina fisica 1', draft: ''};
  const citar = {draft: '> Capitulo 1 Fundamentos - pagina fisica 1\n>\n> (livro-outline.pdf, p. 1)\n\n', enviar: rect, bolhas: []};
  const enviadoFiel = {bolhas: ['Capitulo 1 Fundamentos - pagina fisica 1 (livro-outline.pdf, p. 1)']};
  const enviadoPorte = {bolha: '> Capitulo 1 Fundamentos - pagina fisica 1 > (livro-outline.pdf, p. 1)'};
  const dialogoFiel = {
    dialogoAberto: true, dialogoQuote: 'Capitulo 1 Fundamentos - pagina fisica 1',
    notaRect: rect, salvarRect: {x: 520, y: 320, w: 90, h: 30}, usarRect: null, itens: [],
  };
  const dialogoPorte = {
    quote: 'Capitulo 1 Fundamentos - pagina fisica 1', nota: rect, salvar: {x: 520, y: 320, w: 90, h: 30}, usar: null, itens: [],
  };
  const salva = {itens: [CARTAO]};
  const reaberta = {dialogoAberto: true, itens: [CARTAO]};

  const passar = [
    ['antes fiel', m.validarSelecaoAntes, antesFiel],
    ['antes porte', m.validarSelecaoAntes, antesPorte],
    ['selecao', m.validarSelecao, selecao],
    ['citar', m.validarCitar, citar],
    ['enviado fiel', m.validarEnviado, enviadoFiel],
    ['enviado porte', m.validarEnviado, enviadoPorte],
    ['dialogo fiel', m.validarDialogoNotas, dialogoFiel],
    ['dialogo porte', m.validarDialogoNotas, dialogoPorte],
    ['salva fiel', m.validarTintaSalva, salva],
    ['salva porte', m.validarTintaSalva, {itens: [CARTAO]}],
    ['reaberta fiel', m.validarTintaReaberta, reaberta],
    ['reaberta porte', m.validarTintaReaberta, {itens: [CARTAO]}],
  ];
  for (const [nome, validar, estado] of passar) {
    assert.doesNotThrow(() => validar(estado, {lado: 'fiel', tema: 'claro'}), nome);
  }

  const recusar = [
    ['antes sem linha', m.validarSelecaoAntes, {}, /linha/],
    ['antes com Plano · agora', m.validarSelecaoAntes, {...antesFiel, planoAgora: '· agora: Revisar limites'}, /Plano · agora/],
    ['antes com Caderno 1', m.validarSelecaoAntes, {...antesFiel, cadernoTemItens: true, cadernoContagem: '1'}, /Caderno 1/],
    ['antes com Simulado', m.validarSelecaoAntes, {...antesFiel, simuladoNoPlano: true}, /Simulado/],
    ['seleção sem botão', m.validarSelecao, {...selecao, botao: null}, /Citar/],
    ['seleção sem Fundamentos', m.validarSelecao, {...selecao, selecao: 'outro trecho'}, /Fundamentos/],
    ['citar sem origem', m.validarCitar, {...citar, draft: '> Capitulo 1 Fundamentos\n\n'}, /livro-outline\.pdf/],
    ['citar sem bloco >', m.validarCitar, {...citar, draft: 'Capitulo 1 Fundamentos (livro-outline.pdf, p. 1)'}, /> /],
    ['enviado sem bolha', m.validarEnviado, {bolhas: []}, /Fundamentos/],
    ['enviado sem origem', m.validarEnviado, {bolha: 'Capitulo 1 Fundamentos'}, /livro-outline\.pdf/],
    ['diálogo sem quote', m.validarDialogoNotas, {...dialogoPorte, quote: ''}, /Fundamentos/],
    ['diálogo sem Salvar', m.validarDialogoNotas, {...dialogoPorte, salvar: null}, /Salvar/],
    ['diálogo já com a observação', m.validarDialogoNotas, {...dialogoPorte, itens: [CARTAO]}, /observação/],
    ['salva sem a observação', m.validarTintaSalva, {itens: ['Observação p. 1 livro-outline.pdf']}, /observacao|Observação|observação/],
    ['salva sem página', m.validarTintaSalva, {itens: [CARTAO.replace('p. 1', 'p. ?')]}, /p\. 1/],
    ['reaberta vazia', m.validarTintaReaberta, {dialogoAberto: false, itens: []}, /anotações|observação/],
    ['reaberta sem material', m.validarTintaReaberta, {itens: [CARTAO.replace('livro-outline.pdf', 'outro.pdf')]}, /livro-outline\.pdf/],
  ];
  for (const [nome, validar, estado, esperado] of recusar) {
    assert.throws(
      () => validar(estado, {lado: 'fiel', tema: 'claro'}),
      (erro) => {
        assert.match(erro.message, /recebido/, nome);
        assert.match(erro.message, /esperado/, nome);
        assert.match(erro.message, esperado, nome);
        return true;
      },
      nome,
    );
  }
});

test('arrasto da seleção: início antes do "C" da linha com folga de 1 px e piso de 5 px', async () => {
  const m = await carregarApoio();
  assert.equal(m.calcularInicioArrastoSelecao({x: 256, w: 369}), 73, 'fiel: round(256 - 369/2) + 1 = 73');
  assert.equal(m.calcularInicioArrastoSelecao({x: 255, w: 368}), 72, 'porte: round(255 - 368/2) + 1 = 72');
  for (const [nome, x] of [['fiel', 73], ['porte', 72]]) {
    assert.ok(x < 78.5, `${nome}: início ${x} antes do meio do "C" (~78.5)`);
    assert.ok(x >= 5, `${nome}: piso de 5 px`);
  }
  assert.equal(m.calcularInicioArrastoSelecao({x: 4, w: 10}), 5, 'clamp: nunca antes de 5 px');
  assert.equal(m.calcularInicioArrastoSelecao({x: -100, w: 2}), 5, 'clamp: piso vale para linha fora à esquerda');
  assert.throws(() => m.calcularInicioArrastoSelecao({x: Number.NaN, w: 10}), /calcularInicioArrastoSelecao/, 'linha sem x numérico é recusada');
  assert.throws(() => m.calcularInicioArrastoSelecao(null), /calcularInicioArrastoSelecao/, 'linha ausente é recusada');
  const fonteFiel = readFileSync(path.join(SCRIPTS, 'capturar-153-b11sel.mjs'), 'utf8');
  const fontePorte = readFileSync(path.join(SCRIPTS, 'provar-tauri-b11sel.mjs'), 'utf8');
  const contar = (texto, trecho) => texto.split(trecho).length - 1;
  assert.equal(contar(fonteFiel, 'calcularInicioArrastoSelecao(linha)'), 2, 'fiel: HID e reserva CDP usam o helper');
  assert.equal(contar(fontePorte, 'calcularInicioArrastoSelecao(linha)'), 1, 'porte: HID usa o helper');
  for (const [nome, fonte] of [['fiel', fonteFiel], ['porte', fontePorte]]) {
    assert.ok(fonte.includes('linha.x + Math.round(linha.w * 0.48)'), `${nome}: o fim do arrasto segue x + round(w * 0.48)`);
  }
});

test('arrasto dos roteiros b11editor: início pelo helper de seleção e sem 0.48 no início', async () => {
  const contar = (texto, trecho) => texto.split(trecho).length - 1;
  for (const [nome, arquivo, chamadas] of [
    ['fiel', 'capturar-153-b11editor.mjs', 2],
    ['porte', 'provar-tauri-b11editor.mjs', 1],
  ]) {
    const fonte = readFileSync(path.join(SCRIPTS, arquivo), 'utf8');
    assert.match(fonte, /import\s*\{[^}]*\bcalcularInicioArrastoSelecao\b[^}]*\}\s*from\s*'\.\/par-telas\/selecao-apoio\.mjs'/,
      `${nome}: importa calcularInicioArrastoSelecao de ./par-telas/selecao-apoio.mjs`);
    assert.equal(contar(fonte, 'calcularInicioArrastoSelecao(linha)'), chamadas,
      `${nome}: ${chamadas} chamada(s) ao helper no início do arrasto (HID${chamadas > 1 ? ' e reserva CDP' : ''})`);
    assert.ok(!fonte.includes('linha.x - Math.round(linha.w * 0.48)'), `${nome}: início HID não usa mais 0.48`);
    assert.ok(!fonte.includes('linha.x - linha.w * 0.48'), `${nome}: início da reserva CDP não usa mais 0.48`);
    assert.equal(contar(fonte, 'linha.w * 0.48'), chamadas,
      `${nome}: todo 0.48 restante é o fim do arrasto (x + ...), nunca o início`);
    assert.ok(fonte.includes('linha.x + Math.round(linha.w * 0.48)'), `${nome}: o fim do arrasto HID segue x + round(w * 0.48)`);
  }
  const fonteFiel = readFileSync(path.join(SCRIPTS, 'capturar-153-b11editor.mjs'), 'utf8');
  assert.ok(fonteFiel.includes('linha.x + linha.w * 0.48'), 'fiel: o fim da reserva CDP segue x + w * 0.48');
});

test('validadores exigem o começo "Capitulo 1 Fundamentos": um "C" faltante reprova as seis entradas/estados', async () => {
  const m = await carregarApoio();
  const rect = {x: 300, y: 200, w: 120, h: 30};
  const comC = 'Capitulo 1 Fundamentos - pagina fisica';
  const semC = 'apitulo 1 Fundamentos - pagina fisica';
  const casos = [
    ['selecao', m.validarSelecao, (texto) => ({botao: rect, selecao: texto, draft: ''})],
    ['citar', m.validarCitar, (texto) => ({draft: `> ${texto}\n>\n> ${ORIGEM}\n\n`, enviar: rect, bolhas: []})],
    ['enviado', m.validarEnviado, (texto) => ({bolhas: [`${texto} ${ORIGEM}`]})],
    ['tinta-dialogo', m.validarDialogoNotas, (texto) => ({dialogoAberto: true, dialogoQuote: texto, notaRect: rect, salvarRect: rect, itens: []})],
    ['tinta-salva', m.validarTintaSalva, (texto) => ({itens: [`Observação p. 1 livro-outline.pdf ${texto} ${OBSERVACAO} Editar Remover`]})],
    ['tinta-reaberta', m.validarTintaReaberta, (texto) => ({dialogoAberto: true, itens: [`Observação p. 1 livro-outline.pdf ${texto} ${OBSERVACAO} Editar Remover`]})],
  ];
  for (const [nome, validar, montar] of casos) {
    assert.doesNotThrow(() => validar(montar(comC), {lado: 'fiel'}), `${nome}: aceita "${comC}"`);
    assert.throws(() => validar(montar(semC), {lado: 'fiel'}), (erro) => {
      assert.match(erro.message, /recebido/, `${nome}: mostra o recebido`);
      assert.match(erro.message, /Capitulo 1 Fundamentos/, `${nome}: cita o começo exigido`);
      return true;
    }, `${nome}: recusa "${semC}"`);
  }
});

test('fotos: sete tempos × dois lados × dois temas = 28 nomes únicos', async () => {
  const m = await carregarApoio();
  assert.deepEqual([...m.ESTADOS_SELECAO], ['antes', 'selecao', 'citar', 'enviado', 'tinta-dialogo', 'tinta-salva', 'tinta-reaberta']);
  const todas = [];
  for (const tema of ['claro', 'escuro']) {
    for (const lado of ['fiel', 'porte']) {
      const nomes = m.fotosSelecao(lado, tema);
      assert.equal(nomes.length, 7, `${lado} ${tema}: sete fotos`);
      assert.ok(nomes[0].startsWith(`${lado === 'fiel' ? '153' : 'tauri'}-${tema}-`), `${lado} ${tema}: prefixo`);
      todas.push(...nomes);
    }
  }
  assert.equal(todas.length, 28, '28 fotos no total');
  assert.equal(new Set(todas).size, 28, 'nomes únicos');
  assert.equal(m.nomeFotoSelecao('fiel', 'claro', 'citar'), '153-claro-citar.png');
  assert.equal(m.nomeFotoSelecao('porte', 'escuro', 'tinta-reaberta'), 'tauri-escuro-tinta-reaberta.png');
});

test('relógio: log congelado passa; inativo/ausente/instante errado falham citando prova-harness', async () => {
  const m = await carregarApoio();
  const linhaLogJson = `{"ts":1,"level":"info","area":"casca","msg":"SUMMA_CASCA REAL desk.relogioProva \\"congelado=${INSTANTE}\\""}`;
  const linhaLogTexto = `SUMMA_CASCA REAL desk.relogioProva "congelado=${INSTANTE}"`;
  for (const log of [linhaLogJson, linhaLogTexto]) {
    const r = m.validarRelogioProvaCongelado(log, INSTANTE, {lado: 'porte'});
    assert.equal(r.ok, true);
    assert.equal(r.congelado, String(INSTANTE));
  }
  for (const [nome, log, esperado] of [
    ['inativo', 'SUMMA_CASCA REAL desk.relogioProva "congelado=inativo"', /inativo|prova-harness/],
    ['ausente', 'SUMMA_CASCA REAL desk.estrutura "fim"', /prova-harness/],
    ['instante errado', `SUMMA_CASCA REAL desk.relogioProva "congelado=${INSTANTE + 1}"`, new RegExp(String(INSTANTE))],
  ]) {
    assert.throws(
      () => m.validarRelogioProvaCongelado(log, INSTANTE, {lado: 'porte'}),
      (erro) => {
        assert.match(erro.message, /recebido/);
        assert.match(erro.message, /esperado/);
        assert.match(erro.message, /prova-harness/);
        assert.match(erro.message, esperado);
        return true;
      },
      nome,
    );
  }
  const alvo = {Date};
  m.congelarRelogioEm(INSTANTE, alvo);
  assert.equal(alvo.Date.now(), INSTANTE);
  assert.equal(new alvo.Date().getTime(), INSTANTE);
  assert.equal(new alvo.Date(1234).getTime(), 1234);
  assert.equal(alvo.Date(), new Date(INSTANTE).toString());
  assert.ok(new alvo.Date() instanceof Date, 'instanceof Date segue real');
  const resultado = vm.runInContext(m.expressaoCongelarRelogio(INSTANTE), vm.createContext({}));
  assert.equal(resultado.now, INSTANTE);
  assert.equal(resultado.newDate, INSTANTE);
});

test('roteiros b11sel: seed pelo módulo, relógio congelado e validadores; sonda leitor-sel reutilizada', async () => {
  const fiel = readFileSync(path.join(SCRIPTS, 'capturar-153-b11sel.mjs'), 'utf8');
  const porte = readFileSync(path.join(SCRIPTS, 'provar-tauri-b11sel.mjs'), 'utf8');
  for (const [nome, fonte] of [['fiel', fiel], ['porte', porte]]) {
    assert.ok(fonte.includes("'./par-telas/selecao-apoio.mjs'"), `${nome}: importa o apoio de seleção`);
    assert.ok(fonte.includes("'-AppleShowScrollBars', 'WhenScrolling'"), `${nome}: barra de rolagem determinística (WhenScrolling) no lançamento comum aos dois boots`);
    assert.ok(fonte.includes('opcoesEstadoSelecao'), `${nome}: seed montada por opcoesEstadoSelecao`);
    assert.ok(fonte.includes('validarEstadoSelecao'), `${nome}: seed validada sem B.7`);
    for (const validador of ['validarSelecaoAntes', 'validarSelecao', 'validarCitar', 'validarEnviado', 'validarDialogoNotas', 'validarTintaSalva', 'validarTintaReaberta']) {
      assert.ok(fonte.includes(validador), `${nome}: usa ${validador}`);
    }
    const linhas = fonte.split('\n');
    if (linhas.at(-1) === '') linhas.pop();
    assert.ok(linhas.length < 500, `${nome}: ${linhas.length} linhas; esperado menos de 500`);
  }
  assert.ok(fiel.includes('congelarMainFiel(portaInspector, INSTANTE_MS)'), 'fiel: congela o main no instante do seed');
  assert.ok(fiel.includes('--inspect='), 'fiel: inspector para congelar o main');
  assert.ok(fiel.includes('expressaoCongelarRelogio(INSTANTE_MS)'), 'fiel: congela Date no renderer');
  assert.ok(porte.includes("SUMMA_NATIVO_RELOGIO_PROVA: String(INSTANTE_MS)"), 'porte: relógio congelado da prova no env');
  assert.ok(porte.includes('validarRelogioProvaCongelado'), 'porte: prova que o relógio congelou (feature prova-relogio)');
  assert.ok(porte.includes("SUMMA_NATIVO_LADO_PROVA: 'leitor-sel'"), 'porte: reusa a sonda leitor-sel existente');
});

test('porte b11sel tinta: um arrasto por ciclo, limpa no branco e refaz sem o snapshot `usar`', () => {
  const fonte = readFileSync(path.join(SCRIPTS, 'provar-tauri-b11sel.mjs'), 'utf8');
  const inicio = fonte.indexOf('/* Tinta:');
  const fim = fonte.indexOf("validarDialogoNotas(dialogo, {lado: 'porte', tema: TEMA});", inicio);
  assert.ok(inicio >= 0 && fim > inicio, 'bloco da tinta presente no roteiro do porte');
  const bloco = fonte.slice(inicio, fim);
  const contar = (texto, trecho) => texto.split(trecho).length - 1;
  assert.ok(!fonte.includes('rodada < 3'), 'o laço de três arrastos cegos saiu do roteiro');
  assert.equal(contar(bloco, 'arrastarSelecao(pid, pronta.linha, pronta.innerW, pronta.innerH)'), 1,
    'um único arrasto por tentativa no bloco da tinta');
  assert.match(fonte, /const pontoBranco = \{x: Math\.round\(pronta\.linha\.x \+ pronta\.linha\.w \/ 2 \+ 32\), y: Math\.round\(pronta\.linha\.y\)\};/,
    'ponto de limpeza no branco à direita da linha, dentro de .pdf-page e fora dos spans');
  assert.match(bloco, /clicarPonto\(pid, pontoBranco, pronta\.innerW, pronta\.innerH\);\r?\n\s+await esperar\(500\);\r?\n\s+arrastarSelecao\(/,
    'antes de cada arrasto limpa a seleção com clique no branco');
  assert.match(bloco, /gestos\(pid, \['key', 'esc'\]\)/, 'fecha com Esc o diálogo aberto com quote ruim');
  assert.match(bloco, /gestos\(pid, \['cmdshift', '45'\]\)/, 'reabre o diálogo com ⌘⇧N no ciclo');
  assert.match(bloco, /for \(let ciclo = 1; ciclo <= 3 && !dialogo; ciclo \+= 1\)/, 'tentativas limitadas a três ciclos');
  assert.match(bloco, /validarDialogoNotas\(achado, \{lado: 'porte', tema: TEMA\}\);/,
    'o trecho do diálogo é conferido pelo validador estrito antes de aceitar');
  assert.ok(!bloco.includes('dialogo.usar') && !bloco.includes('clicarPonto(pid, dialogo.usar'),
    'não usa o snapshot `usar` como caminho de passe');
});

test('semente da seleção com study-stats congelado: show e batimento dos dois lados não mudam a projeção travada', async () => {
  const m = await carregarApoio();
  const timerEsperado = {running: true, idle: false, held: false, courseId: 'curso-b1',
    startedAt: INSTANTE_CONGELADO_MS, seconds: 0, lastSession: null};
  for (const tema of ['claro', 'escuro']) {
    comBase((base) => {
      const fiel = montarSelecao(m, {base: path.join(base, `f-${tema}`), lado: 'fiel', tema});
      const porte = montarSelecao(m, {base: path.join(base, `p-${tema}`), lado: 'porte', tema});
      assert.equal(fiel.hash, HASH_SELECAO, `${tema}: hash do seed nos dois lados`);
      assert.equal(fiel.hash, porte.hash, `${tema}: hash fiel x porte`);
      for (const [lado, montado, dirStats] of [
        ['fiel', fiel, fiel.raiz],
        ['porte', porte, path.join(porte.raiz, 'estudo')],
      ]) {
        const estado = montado.estado.studyStats;
        assert.ok(estado, `${tema} (${lado}): studyStats; esperado loja congelada semeada (o boot cria study-stats.json no show)`);
        assert.deepEqual(estado.activity, {}, `${tema} (${lado}): stats sem atividade`);
        assert.deepEqual(estado.prompts, [], `${tema} (${lado}): stats sem prompts`);
        assert.deepEqual(estado.usage, {}, `${tema} (${lado}): stats sem uso`);
        assert.deepEqual(estado.meta.timer, timerEsperado, `${tema} (${lado}): cronômetro ligado no instante congelado`);
        assert.equal(estado.meta.createdAt, 0, `${tema} (${lado}): createdAt do freshStore`);
        const bruto = arquivoJson(dirStats, 'study-stats.json');
        assert.equal(bruto.meta.frozen, true, `${tema} (${lado}): seed com meta.frozen true`);
        /* Boot real: fiel statistics.cjs:483-499 (recordLifecycle show) e
           :345-395 (recordActivity, main.cjs:195,301); porte
           estudo-shim.mjs:1513-1523 (seguirCurso/registrarAtividadeStats). */
        estatisticasFiel.recordLifecycle(dirStats, {id: randomUUID(), at: INSTANTE_CONGELADO_MS, kind: 'show'});
        for (let i = 0; i < 2; i++) {
          estatisticasFiel.recordActivity(dirStats, {id: randomUUID(), at: INSTANTE_CONGELADO_MS, now: INSTANTE_CONGELADO_MS,
            courseId: 'curso-b1', running: true, visible: true});
        }
        const conferencia = conferirEstadoTravado({nome: 'mesa-limpa', lado, raiz: montado.raiz, hashDeclarado: fiel.hash});
        assert.equal(conferencia.ok, true, `${tema} (${lado}): confere depois do show+batimento (${conferencia.divergencias.join('; ')})`);
        assert.equal(conferencia.valoresDeBoot['studyStats.meta.frozen'], false, `${tema} (${lado}): show gravou meta.frozen false`);
        assert.equal(hashEstadoAtual({nome: 'mesa-limpa', lado, raiz: montado.raiz}), HASH_SELECAO, `${tema} (${lado}): projeção igual à declarada`);
        const depois = arquivoJson(dirStats, 'study-stats.json');
        assert.equal(depois.meta.timer.running, true, `${tema} (${lado}): batimento manteve a sessão ligada`);
        assert.equal(depois.meta.timer.seconds, 0, `${tema} (${lado}): batimento no mesmo instante não conta segundo`);
      }
    });
  }
});

test('ambiente do roteiro: SUMMA153_REF_DESK e SUMMA_PORTE_BIN respeitam o env com fallback', async () => {
  const m = await carregarApoio();
  assert.equal(m.resolverFonteRef(undefined), '/tmp/summa-nativo-ref/desk');
  assert.equal(m.resolverFonteRef(''), '/tmp/summa-nativo-ref/desk');
  assert.equal(m.resolverFonteRef('/Volumes/prova/ref153'), '/Volumes/prova/ref153');
  const home = '/Users/sintetico';
  const appPadrao = path.join(home, 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos', 'Summa.app');
  assert.equal(m.resolverAppOrigemPorte(undefined, home), appPadrao);
  assert.equal(m.resolverAppOrigemPorte('', home), appPadrao);
  assert.equal(m.resolverAppOrigemPorte('/Volumes/prova/Summa.app', home), path.resolve('/Volumes/prova/Summa.app'));
  assert.equal(m.resolverAppOrigemPorte('/Volumes/prova/Summa.app/Contents/MacOS/summa-nativo-tauri', home), path.resolve('/Volumes/prova/Summa.app'));
  const fiel = readFileSync(path.join(SCRIPTS, 'capturar-153-b11sel.mjs'), 'utf8');
  const porte = readFileSync(path.join(SCRIPTS, 'provar-tauri-b11sel.mjs'), 'utf8');
  assert.ok(fiel.includes('resolverFonteRef(process.env.SUMMA153_REF_DESK)'), 'fiel: FONTE_REF segue SUMMA153_REF_DESK');
  assert.ok(porte.includes('resolverAppOrigemPorte(process.env.SUMMA_PORTE_BIN'), 'porte: APP_ORIGEM segue SUMMA_PORTE_BIN');
  assert.ok(!fiel.includes('(geo.x + ponto.x)'), 'fiel: fracaoDe não soma a origem da janela (gestos já soma)');
});

test('ambiente do roteiro b11editor: SUMMA153_REF_DESK e SUMMA_PORTE_BIN com e sem env, fallback preservado', async () => {
  const m = await carregarApoio();
  const refPadrao = '/tmp/summa-editor-captura/ref153/desk';
  assert.equal(m.resolverFonteRef(undefined, refPadrao), refPadrao);
  assert.equal(m.resolverFonteRef('', refPadrao), refPadrao);
  assert.equal(m.resolverFonteRef('/Volumes/prova/f1-ref153-base/ref153', refPadrao), '/Volumes/prova/f1-ref153-base/ref153');
  const fiel = readFileSync(path.join(SCRIPTS, 'capturar-153-b11editor.mjs'), 'utf8');
  const porte = readFileSync(path.join(SCRIPTS, 'provar-tauri-b11editor.mjs'), 'utf8');
  assert.ok(fiel.includes("resolverFonteRef(process.env.SUMMA153_REF_DESK, '/tmp/summa-editor-captura/ref153/desk')"), 'b11editor fiel: REF_DESK segue SUMMA153_REF_DESK com fallback preservado');
  assert.ok(!fiel.includes("const REF_DESK = path.join(BASE, 'ref153/desk')"), 'b11editor fiel: REF_DESK não ignora o env');
  assert.ok(porte.includes("resolverAppOrigemPorte(process.env.SUMMA_PORTE_BIN, process.env.HOME || '')"), 'b11editor porte: APP_ORIGEM segue SUMMA_PORTE_BIN com fallback preservado');
});

test('caminho do PDF de b11sel: mesmo relativo nos dois lados e eco do fake byte-idêntico nos últimos 40 chars', async () => {
  const m = await carregarApoio();
  const fiel = m.caminhoPdfSelecao({lado: 'fiel', raiz: '/cache/b11sel-prova/app-claro/runtime'});
  const porte = m.caminhoPdfSelecao({lado: 'porte', raiz: '/tmp/summa-b11sel-prova/tauri-claro/casca'});
  const rel = ['curso-b1', 'material', 'livro-outline.pdf'];
  assert.deepEqual(fiel.split(path.sep).slice(-3), rel, 'fiel: PDF em curso-b1/material/livro-outline.pdf');
  assert.deepEqual(porte.split(path.sep).slice(-3), rel, 'porte: mesmo relativo do fiel');
  const brutoFiel = `> Capitulo 1 Fundamentos - pagina fisica\n>\n> (livro-outline.pdf, p. 1)\n\n\n\n[Contexto da Mesa]\n- matéria: Curso B11 Sel\n- referências abertas na mesa (abertas, não lidas por você):\n  · ${fiel} (p. 1)`;
  const brutoPorte = `> Capitulo 1 Fundamentos - pagina fisica\n>\n> (livro-outline.pdf, p. 1)\n\n\n\n[Contexto da Mesa]\n- referências abertas na mesa (abertas, não lidas por você):\n  · ${porte} (p. 1)`;
  assert.equal(brutoFiel.slice(-40), brutoPorte.slice(-40), 'raw.slice(-40) do [Contexto da Mesa] igual nos dois lados');
  assert.equal(brutoFiel.slice(-40).replaceAll(path.sep, '/'), 'rso-b1/material/livro-outline.pdf (p. 1)', 'sufixo de 40 chars cobre o relativo inteiro');
  assert.equal(`Resposta do OpenCode falso: ${brutoFiel.slice(-40)}`, `Resposta do OpenCode falso: ${brutoPorte.slice(-40)}`, 'eco do fake idêntico nos dois lados');
  const fonteFiel = readFileSync(path.join(SCRIPTS, 'capturar-153-b11sel.mjs'), 'utf8');
  const fontePorte = readFileSync(path.join(SCRIPTS, 'provar-tauri-b11sel.mjs'), 'utf8');
  assert.ok(fonteFiel.includes("caminhoPdfSelecao({lado: 'fiel', raiz: RUNTIME})"), 'fiel: roteiro usa o helper no mesmo relativo');
  assert.ok(fontePorte.includes("caminhoPdfSelecao({lado: 'porte', raiz: RUNTIME})"), 'porte: roteiro usa o helper no mesmo relativo');
  assert.ok(!fonteFiel.includes("path.join(RUNTIME, 'curso-b1/livro-outline.pdf')"), 'fiel: roteiro não volta ao layout raiz');
});

test('modo seco: b11sel monta o mesmo hash fiel×porte nos dois temas', async () => {
  const m = await carregarApoio();
  for (const tema of ['claro', 'escuro']) {
    const rodar = (script) => spawnSync(process.execPath, [path.join(SCRIPTS, script), tema, '--seco'], {
      encoding: 'utf8', env: {...process.env, SUMMA_INSTANTE_ESTADO_MS: String(INSTANTE)},
    });
    const hf = rodar('capturar-153-b11sel.mjs');
    assert.equal(hf.status, 0, `fiel ${tema}: ${hf.stderr}`);
    const hp = rodar('provar-tauri-b11sel.mjs');
    assert.equal(hp.status, 0, `porte ${tema}: ${hp.stderr}`);
    const hashFiel = /SECO .* hash=([0-9a-f]{64}) divergente_recusado=true/.exec(hf.stdout)?.[1];
    const hashPorte = /SECO .* hash=([0-9a-f]{64}) divergente_recusado=true/.exec(hp.stdout)?.[1];
    assert.ok(hashFiel, `fiel ${tema}: hash no modo seco`);
    assert.equal(hashFiel, hashPorte, `${tema}: hash fiel x porte`);
  }
  comBase((base) => {
    const fiel = montarSelecao(m, {base: path.join(base, 'f'), lado: 'fiel'});
    const porte = montarSelecao(m, {base: path.join(base, 'p'), lado: 'porte'});
    assert.equal(fiel.hash, HASH_SELECAO, 'seed com o PDF real');
    assert.equal(fiel.hash, porte.hash, 'seed com o PDF real dá o mesmo hash nos dois lados');
  });
});
