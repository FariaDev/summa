/* Fumaça do OpenCode REAL (#529, fatia 4 da #522): o app de verdade, o binário
   `@opencode/cli` da versão testada e um provedor de modelo falso local. Tudo
   do OpenCode para dentro do app é real — `serve`, senha, MCP, catálogo,
   sessões, SSE e os hosts dos Livros; só a resposta do modelo é roteirizada,
   para a tela e o `desk.log` serem determinísticos.

   Cenários, cada um com a resposta na tela e uma linha do `desk.log`:
   1. chat principal: escolhe o modelo do provedor falso e manda uma pergunta;
   2. configurações: abre, salva e grava o `config.json` da pasta isolada;
   3. Livros: abre um PDF do acervo, troca o modelo no tutor, pergunta e recebe,
      o quiz da seção gera e a prova do capítulo gera.

   HOME/XDG apontam para o runtime do teste: o OpenCode não lê nem grava a
   configuração, o `auth.json` ou as sessões reais da máquina. Roda no CI Linux
   sob xvfb e localmente (`npm run ui -- fumaca --jobs 1`); o binário vem do
   cache `desk/.runtime/opencode-fumaca` ou é baixado pelo script da versão
   fixada, e o download que falha reprova o teste. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {_electron as electron} from '@playwright/test';
import {expect} from '@playwright/test';
import {DESK, deskEnv, newRuntime, seedCourse, seedNativeSession, writeConfigJson, writeDeskJson, statusOnline, sendEnabled, withArtifacts, writeUserDataEntry, currentEngine, pickModel, selectedModelKey, closeModelPop} from './helpers.mjs';
import {pollUntil} from './waits.mjs';
import {escolherLivros} from './fixtures/fake-livros-picker.mjs';
import {gerarLivroPdf} from './fixtures/livros-pdf.mjs';
import {createProvedorDeFumaca} from './fumaca-provider.mts';
import {ensureFumacaBinario} from '../scripts/opencode-fumaca-binario.mts';

const SHOTS = process.env.SUMMA_FUMACA_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const shot = async (page, nome) => { if (SHOTS) await page.screenshot({path: path.join(SHOTS, `${nome}.png`), animations: 'disabled'}); };
/* Linhas `level: "error"` que o fluxo pode deixar no desk.log; vazio = nenhuma.
   Cada entrada diz o motivo e a issue; não esconda erro novo com regex larga. */
const ERROS_ESPERADOS_NO_LOG = [];

/** O `opencode.json` da pessoa, na pasta isolada: o app o lê como config pessoal. */
function escreverProvedorPessoal(runtime, provider) {
  const dir = path.join(runtime, '.config', 'opencode');
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'opencode.json'), `${JSON.stringify({
    model: 'fumaca/fumaca-1',
    provider: {
      fumaca: {
        npm: '@ai-sdk/openai-compatible',
        name: 'Provedor de fumaça',
        options: {baseURL: provider.baseURL, apiKey: 'chave-de-fumaca'},
        models: {
          'fumaca-1': {name: 'Modelo de fumaça 1', tool_call: true, limit: {context: 128000, output: 8192}},
          'fumaca-2': {name: 'Modelo de fumaça 2', tool_call: true, limit: {context: 128000, output: 8192}},
        },
      },
    },
  }, null, 2)}\n`);
}

/** As entradas do `desk.log`, linha a linha (arquivo ausente = lista vazia). */
function lerLog(arquivo) {
  if (!fs.existsSync(arquivo)) return [];
  return fs.readFileSync(arquivo, 'utf8').split('\n').filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(Boolean);
}

const provider = await createProvedorDeFumaca();
try {
  await withArtifacts('fumaca-opencode-real', async (ctx) => {
    const runtime = ctx.runtime = newRuntime('fumaca-opencode-real');
    const curso = seedCourse(runtime, 'calc');
    const algebra = seedCourse(runtime, 'algebra');
    const arquivoLivro = path.join(runtime, 'Algorithms in practice.pdf');
    const logFile = path.join(runtime, 'desk.log');
    const binario = await ensureFumacaBinario();
    const sessao = seedNativeSession(runtime, [], {engine: 'opencode', courseId: 'calc', model: 'fumaca/fumaca-1'});
    /* A abertura é no estado da #538: a aba Livre lembrada, escondida e com
       duas matérias. O `applyTabChoice` do boot troca para a primeira matéria
       (Cálculo) e a primeira subida do OpenCode real tem de ligar sozinha,
       sem "Chamar de novo". */
    writeConfigJson(runtime, {vaultPath: runtime, runtimePath: runtime, language: {ui: 'pt-BR', tutor: 'pt-BR'}, desk: {freeTab: false}, courses: [{id: 'calc', name: 'Cálculo', path: curso}, {id: 'algebra', name: 'Álgebra', path: algebra}]});
    writeDeskJson(runtime, {courseId: 'mesa-free', theme: 'light', accent: 'violet', bounds: {width: 1280, height: 860},
      modelDefault: {provider: 'fumaca', id: 'fumaca-1'},
      courseStates: {calc: {session: sessao, sessions: [{path: sessao}]}}});
    fs.writeFileSync(arquivoLivro, gerarLivroPdf({paginas: 4}));
    escreverProvedorPessoal(runtime, provider);
    const entry = writeUserDataEntry(runtime);
    const env = deskEnv(runtime, {
      LEARNING_VAULT: runtime,
      LEARNING_DESK_OPENCODE: binario,
      LEARNING_DESK_VISIBLE_ENGINES: 'opencode',
    }, false);
    /* Com `persistConfig`, o Salvar das Configurações grava o `config.json`
       desta pasta: o runtime isolado é o `userData` do entry. */
    delete env.LEARNING_DESK_RUNTIME;
    const app = ctx.app = await electron.launch({args: [entry], cwd: DESK, env});
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const submit = async (text) => { await page.locator('#prompt').fill(text); await page.locator('#send').click(); };
    const body = (text) => page.waitForFunction((value) => [...document.querySelectorAll('.message.assistant .body')].some((el) => el.textContent.includes(value)), text, {timeout: 60000});
    const contaLog = (area, regex) => lerLog(logFile).filter((entry) => entry.area === area && regex.test(String(entry.msg || ''))).length;
    const esperaLog = (area, regex, oQue, minimo = 1) => pollUntil(() => contaLog(area, regex) >= minimo, Boolean, {what: `a linha do desk.log (${oQue})`, timeout: 60000});
    /* A primeira subida do `serve` real liga sozinha; o teste não clica em
       "Chamar de novo". A abertura trocou da aba Livre para Cálculo no boot
       (#538): se a troca derrubar a subida, este `statusOnline` reprova. */
    await statusOnline(page, {timeout: 120000});
    await esperaLog('tutor', /^Ponte do tutor parada: troca de matéria para calc$/, 'troca de matéria no boot');
    await page.waitForFunction(() => document.querySelector('#session-title')?.dataset.engine === 'opencode', undefined, {timeout: 30000});
    assert.equal(await currentEngine(page), 'opencode', 'a conversa salva abre no OpenCode');
    await page.waitForFunction(async () => {
      const {S} = await import('./src/state.mjs');
      return Array.isArray(S.modelCatalog) && S.modelCatalog.some((model) => model.provider === 'fumaca' && model.id === 'fumaca-2');
    }, undefined, {timeout: 60000});
    await pickModel(page, 'fumaca', 'fumaca-2');
    await page.waitForFunction((key) => document.querySelector('#model-list [role="option"][data-key][aria-selected="true"]')?.dataset.key === key, '["fumaca","fumaca-2"]', {timeout: 30000});
    assert.equal(await selectedModelKey(page), '["fumaca","fumaca-2"]', 'o popover marca o modelo escolhido');
    await closeModelPop(page);
    await submit('Pergunta do chat de fumaça');
    await body('Resposta de fumaça: Pergunta do chat de fumaça');
    await sendEnabled(page);
    const pedidoDoChat = provider.pedidos.filter((pedido) => pedido.fala.includes('Pergunta do chat de fumaça')).at(-1);
    assert.ok(pedidoDoChat, 'o provedor falso recebeu o turno do chat');
    assert.equal(pedidoDoChat.modelo, 'fumaca-2', 'a troca de modelo no popover chegou ao modelo que respondeu');
    await esperaLog('opencode', /^MCP mesa conectado em \d+ ms$/, 'chat');
    await shot(page, '01-chat');

    /* ---- 2. configurações: abre, salva e grava ---- */
    await page.keyboard.press('ControlOrMeta+,');
    await page.waitForSelector('#settings-dialog[open]');
    await page.locator('#settings-tab-mesa').click();
    await page.locator('#cfg-title').fill('Mesa da fumaça');
    await shot(page, '02-configuracoes');
    await page.locator('#settings-save').click();
    await page.waitForFunction(() => !document.querySelector('#settings-dialog').open, undefined, {timeout: 30000});
    const salvo = JSON.parse(fs.readFileSync(path.join(runtime, 'config.json'), 'utf8'));
    assert.equal(salvo.desk?.title, 'Mesa da fumaça', 'o Salvar gravou o config.json da pasta isolada');
    await esperaLog('config', /^configurações salvas$/, 'configurações');
    /* O Salvar passa por `stopBridge`; a segunda pergunta só funciona se o
       chat religou de verdade. O catálogo velho de `S.modelCatalog` não serve
       como prova. */
    await statusOnline(page, {timeout: 60000});
    await submit('Segunda pergunta do chat de fumaça');
    await body('Resposta de fumaça: Segunda pergunta do chat de fumaça');
    await sendEnabled(page);
    assert.ok(provider.pedidos.some((pedido) => pedido.fala.includes('Segunda pergunta do chat de fumaça')), 'o chat religou depois do Salvar');
    const mcpDoChat = contaLog('opencode', /^MCP mesa conectado em \d+ ms$/);

    /* ---- 3. Livros: acervo, tutor com modelo, quiz da seção e prova do capítulo ---- */
    await escolherLivros(app, [arquivoLivro]);
    await page.locator('#livros-tab').click();
    await page.getByRole('button', {name: 'Adicionar livro'}).click();
    await page.getByRole('button', {name: /^(Continuar|Começar)$/}).click();
    await expect(page.locator('.livros-numero').first()).toHaveText('p. 1 / 4');
    const tutor = page.getByRole('complementary', {name: 'Tutor do livro'});
    const chip = tutor.locator('.livros-tutor-modelo');
    await expect(chip).toContainText('Modelo de fumaça 1', {timeout: 60000});
    await chip.click();
    const pop = page.locator('#livros-model-pop');
    await expect(pop).toBeVisible();
    /* Escopado ao grupo do provedor (#654): depois do pick o modelo também
       aparece no grupo de recentes, e o locator solto cai no strict mode. */
    const alvo = pop.locator('.model-group[data-kind="provider"]').locator(`[data-key='${JSON.stringify(['fumaca', 'fumaca-2'])}']`);
    await expect(alvo).toBeVisible({timeout: 60000});
    await alvo.click();
    await expect(chip).toContainText('Modelo de fumaça 2', {timeout: 60000});
    await expect(alvo).toHaveAttribute('aria-selected', 'true', {timeout: 60000});
    /* A troca é IPC: o chip e a linha marcada só mudam quando o host devolve
       o estado; o submit ignora o clique enquanto a troca corre. */
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    const campo = tutor.getByRole('textbox');
    await campo.fill('Pergunta do tutor de fumaça');
    const enviar = tutor.getByRole('button', {name: 'Enviar'});
    await expect(enviar).toBeEnabled({timeout: 15000});
    await enviar.click();
    await expect(tutor.getByRole('log')).toContainText('Resposta de fumaça: Pergunta do tutor de fumaça', {timeout: 60000});
    const pedidoDoTutor = provider.pedidos.filter((pedido) => pedido.fala.includes('Pergunta do tutor de fumaça')).at(-1);
    assert.ok(pedidoDoTutor, 'o provedor falso recebeu o turno do tutor do livro');
    assert.equal(pedidoDoTutor.modelo, 'fumaca-2', 'a escolha do seletor do livro chegou ao modelo');
    assert.match(pedidoDoTutor.fala, /Livro desta conversa: Algorithms in practice/, 'o turno leva o contexto do livro');
    await esperaLog('opencode', /^MCP mesa conectado em \d+ ms$/, 'Livros', mcpDoChat + 1);
    await shot(page, '03-tutor-livro');

    /* Quiz da seção: revelar os passos da p. 2 e seguir dispara o cartão, que
       gera a pergunta pelo rascunho do OpenCode de verdade. A capa também tem
       um cartão ("Início do livro"); o leitor anda com ele pulado, como a
       pessoa faria. */
    const marker = page.locator('.livros-numero').first();
    const revelar = page.getByRole('button', {name: 'Revelar'});
    const cobertos = page.locator('.livros-velo:not(.is-revealed)');
    const quiz = page.getByRole('region', {name: 'Antes de seguir'});
    const lerAte = async (pagina) => {
      for (let volta = 0; volta < 300; volta += 1) {
        if ((await marker.textContent()).startsWith(pagina) && !(await cobertos.count())) return;
        if (await quiz.isVisible()) {
          const pular = quiz.getByRole('button', {name: 'Pular'});
          await expect(pular).toBeEnabled({timeout: 30000}).catch(() => null);
          if (await pular.isEnabled()) await pular.click();
          await expect(quiz).toBeHidden({timeout: 30000}).catch(() => null);
          continue;
        }
        if (await revelar.isEnabled()) await revelar.click();
        else await Promise.race([expect(revelar).toBeEnabled({timeout: 15000}), expect(quiz).toBeVisible({timeout: 15000})]).catch(() => null);
      }
      throw Error(`o leitor não chegou a ${pagina}`);
    };
    await lerAte('p. 2');
    await expect(marker).toHaveText('p. 2 / 4');
    if (!(await quiz.isVisible())) await revelar.click();
    await expect(quiz).toBeVisible({timeout: 60000});
    await expect(quiz).toContainText('Pergunta de fumaça', {timeout: 60000});
    const pedidoDoQuiz = provider.pedidos.filter((pedido) => /"section"\s*:/.test(pedido.fala)).at(-1);
    assert.ok(pedidoDoQuiz, 'o quiz da seção chamou o provedor');
    assert.match(pedidoDoQuiz.fala, /"section":"Arrays"/, 'o quiz leva a seção da p. 2');
    assert.match(pedidoDoQuiz.fala, /This paragraph describes an algorithm\./, 'o quiz leva o texto da p. 2');
    await shot(page, '04-quiz-secao');
    await quiz.getByRole('button', {name: 'Pular'}).click();
    await expect(quiz).toBeHidden({timeout: 30000});
    /* O Pular segue para a p. 3, que já é outro capítulo ("Answers"); a prova
       é do capítulo lido, então volta um passo antes de abrir o menu. */
    await page.getByRole('button', {name: 'Página anterior'}).click();
    await expect(marker).toHaveText('p. 2 / 4');

    /* Prova do capítulo: mesma geração, com a pergunta integradora. */
    await page.getByRole('button', {name: 'Mais opções do livro'}).click();
    const itemProva = page.getByRole('button', {name: 'Prova do capítulo'});
    await expect(itemProva).toBeEnabled({timeout: 30000});
    const pedidosAntesDaProva = provider.pedidos.length;
    await itemProva.click();
    const prova = page.getByRole('region', {name: 'Prova do capítulo'});
    await expect(prova).toBeVisible({timeout: 60000});
    await expect(prova).toContainText('Pergunta de fumaça', {timeout: 60000});
    const pedidosDaProva = provider.pedidos.slice(pedidosAntesDaProva).filter((pedido) => /"section"\s*:/.test(pedido.fala));
    assert.ok(pedidosDaProva.length >= 2, `a prova pediu as seções e a integradora (${pedidosDaProva.length} pedidos)`);
    const pedidoDaSecaoDaProva = pedidosDaProva.find((pedido) => /"section":"Arrays"/.test(pedido.fala));
    assert.ok(pedidoDaSecaoDaProva, 'a prova leva a seção "Arrays" da p. 2');
    assert.match(pedidoDaSecaoDaProva.fala, /This paragraph describes an algorithm\./, 'a prova leva o texto da p. 2');
    await shot(page, '05-prova-capitulo');
    const total = Number((await prova.locator('.livros-quiz-fracao').textContent()).split('/')[1]);
    assert.ok(total >= 2, `a prova do capítulo tem as seções e a integradora (total ${total})`);
    for (let i = 1; i <= total; i += 1) {
      await expect(prova.locator('.livros-quiz-fracao')).toHaveText(`${i} / ${total}`);
      await prova.getByRole('button', {name: 'Pular'}).click();
      await prova.getByRole('button', {name: i === total ? 'Ver resultado' : 'Próxima'}).click();
    }
    await expect(prova.getByRole('status')).toContainText(`Você acertou 0 de ${total}.`);
    assert.deepEqual(errors, [], 'nenhum erro de página no renderer');
    const inesperados = lerLog(logFile).filter((entry) => entry.level === 'error'
      && !ERROS_ESPERADOS_NO_LOG.some((motivo) => motivo.re.test(String(entry.msg || ''))));
    assert.deepEqual(inesperados, [], `linhas level:error não esperadas no desk.log: ${JSON.stringify(inesperados)}`);
    if (SHOTS) fs.copyFileSync(logFile, path.join(SHOTS, 'desk.log'));
  });
} finally {
  await provider.fechar();
}
