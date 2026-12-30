// @ts-check
/* A página de impressão do material (`material-print.mjs`), de verdade num
   Chrome sem tela, alimentada pelo shim inteiro (`shim-boot.mjs`): o simulado
   e o "salvar na matéria" viram PDF, e o que se confere é o que está escrito
   nele, o que foi (ou não) para o disco e o que a pessoa lê quando falha.
   Sem Chrome na máquina o arquivo inteiro é pulado. Material inventado. */
import test, {after} from 'node:test';
import assert from 'node:assert/strict';

import {abrirImpressora, acharChrome, textoDasFolhas} from './apoio-pagina-impressao.mjs';

if (!acharChrome()) {
  test('página de impressão do material', {skip: 'sem Chrome ou Chromium nesta máquina (ou em SUMMA_CHROME)'}, () => {});
} else {
  const impressora = await abrirImpressora();
  const {abrirApp, comandosExtras, encerrar, estado, estudo} = await import('./apoio-tutor-ferramentas.mjs');

  /** Caminho → PDF em base64 que o shim mandou gravar. @type {Map<string, string>} */
  const disco = new Map();
  /** Os relatórios que a página devolveu ao shim. @type {any[]} */
  const relatorios = [];
  let questoes = /** @type {string[]} */ ([]);
  Object.defineProperty(estado, 'resposta', {configurable: true, get: () => JSON.stringify({questions: questoes})});
  Object.assign(comandosExtras, {
    casca_material_gerar_pdf: async (/** @type {any} */ a) => {
      const r = await impressora.gerar(a);
      relatorios.push(r);
      return r;
    },
    casca_curso_material_gravar: (/** @type {any} */ a) => {
      const caminho = `/iso/cursos/calculo/Materiais da Mesa/${a.nome}`;
      if (disco.has(caminho)) throw new Error(`${a.nome} já existe`);
      disco.set(caminho, a.conteudoBase64);
      return {nome: a.nome, caminho, bytes: a.conteudoBase64.length, sha256: ''};
    },
  });
  const emTresDias = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  estado.salvo = JSON.stringify({courseId: 'calculo', studyPlan: {tasks: [], notes: '', examDismissedOn: '', exams: [{id: 'p1', name: 'Prova 1', date: emTresDias}]}});
  const {desk} = await abrirApp();
  after(async () => { await impressora.fechar(); await encerrar(); });

  const vezes = (/** @type {string} */ texto, /** @type {string} */ trecho) => texto.split(trecho).length - 1;

  async function novaRodada() {
    estudo.delete('exam-rounds.json');
    disco.clear();
    relatorios.length = 0;
    await desk.newSession({roundExamId: 'p1'});
  }

  test('o simulado vira um PDF com todas as questões, o título e a matéria', async () => {
    await novaRodada();
    questoes = ['Derive a soma inventada $x^2 + x$.', 'Enuncie o teorema do sanduíche inventado.', 'Calcule $\\int_0^1 x\\,dx$ e justifique.'];
    const visao = await desk.examRound('generate');
    assert.equal(visao.pdf.name, 'Simulado Prova 1.pdf');
    const folhas = await textoDasFolhas(/** @type {string} */ (disco.get(visao.pdf.path)));
    const tudo = folhas.join(' ');
    for (const trecho of ['Simulado: Prova 1', 'Cálculo', 'Questão 1', 'Questão 2', 'Questão 3', 'Derive a soma inventada', 'teorema do sanduíche inventado', 'e justifique']) {
      assert.ok(tudo.includes(trecho), `falta ${JSON.stringify(trecho)} no PDF: ${tudo}`);
    }
    assert.ok(!tudo.includes('$') && !tudo.includes('\\int'), `a matemática saiu crua: ${tudo}`);
    assert.equal(relatorios[0].contagemMatematica, 2);
  });

  test('fórmula quebrada do tutor: nenhum arquivo, a frase do catálogo e repetir dá certo', async () => {
    await novaRodada();
    questoes = ['Calcule $\\frac{1}{$ até o fim.'];
    await assert.rejects(desk.examRound('generate'), {message: '\u{E000}exam.round.pdfFailed'});
    assert.equal(relatorios[0].codigo, 'MATH');
    assert.equal(disco.size, 0);
    assert.equal((await desk.examRound('view')).pdf, undefined);
    questoes = ['Calcule $\\frac{1}{2}$ até o fim.'];
    const visao = await desk.examRound('generate');
    assert.ok((await textoDasFolhas(/** @type {string} */ (disco.get(visao.pdf.path)))).join(' ').includes('até o fim'));
  });

  test('fórmula que não cabe na folha nem encolhida bloqueia o PDF', async () => {
    await novaRodada();
    questoes = [`Some $$${Array.from({length: 70}, (_, i) => `a_{${i}}`).join('+')}$$`];
    await assert.rejects(desk.examRound('generate'), {message: '\u{E000}exam.round.pdfFailed'});
    assert.equal(relatorios[0].codigo, 'OVERFLOW');
    assert.equal(disco.size, 0, 'nada de PDF com a conta cortada');
  });

  test('fórmula um pouco larga encolhe e o PDF sai inteiro', async () => {
    await novaRodada();
    questoes = [`Some $$${Array.from({length: 20}, (_, i) => `a_{${i}}`).join('+')} + z_{fim}$$`];
    const visao = await desk.examRound('generate');
    assert.ok(relatorios[0].diagnosticos.some((/** @type {any} */ d) => d.code === 'math-scaled'), JSON.stringify(relatorios[0].diagnosticos));
    assert.ok(disco.has(visao.pdf.path));
  });

  test('salvar na matéria: título igual ao primeiro cabeçalho aparece uma vez só', async () => {
    disco.clear();
    const salvo = await desk.courseSaveMaterial({title: 'Resumo inventado', markdown: '# Resumo inventado\n\n## Parte um\n\nPrimeiro parágrafo.\n\n## Parte dois\n\nÚltimo parágrafo.'});
    const tudo = (await textoDasFolhas(/** @type {string} */ (disco.get(salvo.material.path)))).join(' ');
    assert.equal(vezes(tudo, 'Resumo inventado'), 1, tudo);
    for (const trecho of ['Parte um', 'Primeiro parágrafo.', 'Parte dois', 'Último parágrafo.']) assert.ok(tudo.includes(trecho), tudo);
  });

  test('um material longo sai em várias folhas sem perder nem repetir parágrafo', async () => {
    disco.clear();
    const paragrafos = Array.from({length: 90}, (_, i) => `Item ${i + 1} começa aqui e segue com um texto inventado até o marco${i + 1}fim.`);
    const salvo = await desk.courseSaveMaterial({title: 'Lista longa', markdown: paragrafos.join('\n\n')});
    const folhas = await textoDasFolhas(/** @type {string} */ (disco.get(salvo.material.path)));
    assert.ok(folhas.length > 1);
    const tudo = folhas.join(' ');
    for (let i = 1; i <= 90; i += 1) assert.equal(vezes(tudo, `marco${i}fim`), 1, `parágrafo ${i}`);
  });

  test('texto acima do teto: a página recusa dizendo o tamanho e nada é gravado', async () => {
    disco.clear();
    await impressora.abrir();
    const r = await impressora.renderizar({title: 'Grande', markdown: 'a'.repeat(262145)});
    assert.equal(r.codigo, 'TOO_BIG');
    assert.match(r.mensagem, /262[.,]?145/);
    assert.equal(await impressora.avaliar("document.getElementById('doc').textContent"), '');
  });

  test('a mesma janela não devolve o resultado do material anterior', async () => {
    await impressora.abrir();
    assert.equal((await impressora.renderizar({title: 'Bom', markdown: 'Texto do primeiro.'})).ok, true);
    assert.equal((await impressora.renderizar({title: 'Ruim', markdown: '$\\frac{1}{$'})).codigo, 'MATH');
    assert.equal((await impressora.renderizar({title: 'Outro', markdown: 'Texto do terceiro.'})).ok, true);
    const tela = await impressora.avaliar("document.getElementById('doc').textContent");
    assert.match(tela, /Texto do terceiro/);
    assert.doesNotMatch(tela, /primeiro/);
    assert.equal(await impressora.avaliar('document.title'), 'Outro');
  });

  test('formulário "caber numa folha" avisa quando não cabe', async () => {
    const itens = (/** @type {number} */ n) => Array.from({length: n}, (_, i) => `- Regra inventada número ${i + 1} com uma explicação comprida o bastante para ocupar a linha toda`).join('\n');
    const gerar = async (/** @type {number} */ n) => {
      await impressora.abrir();
      return impressora.renderizar({title: 'Formulário', markdown: `## Bloco\n\n${itens(n)}`, model: 'formulario', options: {umafolha: true, colunas: '1'}});
    };
    const cabe = await gerar(5);
    assert.equal(cabe.fit.fits, true);
    assert.ok(!cabe.diagnosticos.some((/** @type {any} */ d) => d.code === 'sheet-overflow'));
    const naoCabe = await gerar(400);
    assert.equal(naoCabe.fit.fits, false);
    assert.ok(naoCabe.diagnosticos.some((/** @type {any} */ d) => d.code === 'sheet-overflow'));
  });

  test('no Linux o título anda junto do texto que vem depois, sem nada sumir', async () => {
    const markdown = '## Um\n\nDepois do um.\n\n## Dois\n\nDepois do dois.\n\n## Três\n\n### Três e meio\n\nDepois dos dois títulos.\n\n## Sem nada depois';
    const renderizar = async (/** @type {boolean} */ linux) => {
      await impressora.abrir();
      if (linux) await impressora.avaliar("document.documentElement.dataset.margensNoFluxo = ''");
      await impressora.renderizar({title: '', markdown});
      return impressora.avaliar("document.getElementById('doc').textContent.replace(/\\s+/g, '')");
    };
    const solto = await renderizar(false);
    assert.equal(await renderizar(true), solto, 'nada some nem troca de lugar');
    const grupos = await impressora.avaliar("[...document.querySelectorAll('.pdf-keep')].map((g) => [...g.children].map((e) => e.textContent.trim()))");
    assert.deepEqual(grupos, [['Um', 'Depois do um.'], ['Dois', 'Depois do dois.'], ['Três', 'Três e meio', 'Depois dos dois títulos.']]);
  });

  test('folhas do macOS: os cortes cobrem o material inteiro, sem buraco', async () => {
    await impressora.abrir();
    await impressora.renderizar({title: 'Cortes', markdown: Array.from({length: 90}, (_, i) => `Parágrafo ${i + 1}.`).join('\n\n')});
    const {alto, folhas} = JSON.parse(await impressora.avaliar('window.__summaMedirFolhas()'));
    assert.ok(folhas.length > 1);
    let y = 0;
    for (const [trecho] of folhas) {
      assert.equal(trecho.y, y, 'uma folha começa onde a anterior acabou');
      assert.ok(trecho.h > 0);
      y += trecho.h;
    }
    assert.equal(y, alto);
  });
}
