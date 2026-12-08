/* Varredura de captura da #549 (passo mecânico): sobe a Mesa isolada, chega em
   cada tela da lista por um gesto determinístico dos testes de janela e grava
   claro/escuro a 900 e 1400 px. As imagens ficam num diretório local
   (`--out`), nunca no repositório nem numa PR.

   Uso (em desk/), sempre atrás da trava de Electron:
     electron-lock.sh node scripts/captura-consistencia.mts --out /tmp/549

   O harness é o mesmo de `verify:flow` (`tests/helpers.mjs`, `fake-opencode.mjs`,
   fixtures de Livros e do Quadro); não há segunda cópia. Toda sessão usa
   `SUMMA_AGENT=1`, `LEARNING_DESK_RUNTIME` e `LEARNING_VAULT` temporários, com
   uma matéria e PDFs sintéticos — nenhum material de curso real. */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import type {ElectronApplication, Page} from '@playwright/test';
import {loadHarness, type VerifyHarness} from './verify-flow.mts';
import {
  indiceMarkdown,
  parseCapturaArgs,
  planoDeCaptura,
  TELAS,
  type NaoCapturada,
  type Tela,
  type TelaCapturada,
} from './captura-consistencia-plano.mts';

const DESK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAKE_OPENCODE = path.join(DESK, 'tests', 'fake-opencode.mjs');
const FREE_MODEL = 'deepseek-v4.1-flash-free';
const CHAVE_ZEN = 'sk-captura-consistencia-549-11223344';

type CapturaHarness = VerifyHarness & {
  tinyPdf(text: string, repeat?: number, fontSizes?: number[]): Buffer;
  tinyPdfPages(count: number, label?: string): Buffer;
  enterFree(page: Page, options?: {timeout?: number}): Promise<void>;
  showSidechat(page: Page): Promise<void>;
  pickModel(page: Page, provider: string, id: string): Promise<void>;
  selectedModelKey(page: Page): Promise<string>;
  fakeEngineLauncher(script: string): string;
};

type Ctx = {app: ElectronApplication; page: Page; runtime: string; harness: CapturaHarness};
type Estado = {out: string; capturadas: TelaCapturada[]; naoCapturadas: NaoCapturada[]};
type ServidorFalso = {url: string; close(): Promise<void>};
function mensagemErro(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
function novoRuntime(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'summa-captura-549-'));
}
function tela(id: string): Tela {
  const found = TELAS.find((item) => item.id === id);
  if (!found) throw new Error(`tela desconhecida: "${id}". Telas: ${TELAS.map((item) => item.id).join(', ')}.`);
  return found;
}

/** Uma matéria sintética com uma apostila, uma conversa vazia e um Plano. */
function prepararCurso(runtime: string, harness: CapturaHarness): {apostila: string; session: string} {
  const curso = harness.seedCourse(runtime, 'calc');
  const apostila = path.join(curso, 'Apostila de captura.pdf');
  fs.writeFileSync(apostila, harness.tinyPdfPages(3, 'Apostila de captura'));
  const session = harness.seedNativeSession(runtime, [], {courseId: 'calc'});
  harness.writeConfigJson(runtime, {
    runtimePath: runtime,
    vaultPath: runtime,
    language: {ui: 'pt-BR', tutor: 'pt-BR'},
    courses: [{id: 'calc', name: 'Cálculo I', path: curso}],
    desk: {booksTab: true, freeTab: true, planTab: true},
  });
  harness.writeDeskJson(runtime, {
    courseId: 'calc',
    theme: 'light',
    session,
    courseStates: {
      calc: {
        session,
        sessions: [{path: session, started: Date.now()}],
        pdfs: [{path: apostila, page: 1, zoom: 1}],
        study: {title: '', xopp: ''},
        studyPlan: {
          tasks: [
            {id: 't1', text: 'Revisar limites', done: false, pdf: '', page: 0},
            {id: 't2', text: 'Lista 3', done: true, pdf: '', page: 0},
          ],
          notes: 'Anotações de captura.',
          exams: [{id: 'e1', name: 'Prova de Cálculo', date: '2099-08-21'}],
          examDismissedOn: '',
        },
      },
    },
  });
  return {apostila, session};
}

async function abrirCena(runtime: string, harness: CapturaHarness, env: NodeJS.ProcessEnv = {}): Promise<{app: ElectronApplication; page: Page}> {
  const app = await harness.launchDesk({runtime, env: {SUMMA_AGENT: '1', LEARNING_VAULT: runtime, ...env}});
  const page = await app.firstWindow();
  await page.waitForLoadState('load', {timeout: 30000}).catch(() => {});
  await harness.resizeWindow(app, page, 1400, 900);
  await harness.freezeMotion(page);
  return {app, page};
}

async function controlesVisiveis(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const noChat = (el: Element) => !!el.closest('#chat, #sidechat, .livros-tutor, #messages, .message');
    const visivel = (el: Element) => {
      const caixa = el.getBoundingClientRect();
      const estilo = getComputedStyle(el);
      if (!(caixa.width > 0 && caixa.height > 0 && estilo.visibility !== 'hidden' && estilo.display !== 'none' && Number(estilo.opacity) > 0)) return false;
      /* Coberto por diálogo, popover ou pela primeira abertura não conta como visível. */
      const alvo = document.elementFromPoint(caixa.left + caixa.width / 2, caixa.top + caixa.height / 2);
      return !!alvo && (el === alvo || el.contains(alvo));
    };
    const nome = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      const input = el as HTMLInputElement;
      const select = el as HTMLSelectElement;
      const rotulo = el.getAttribute('aria-label') || el.getAttribute('title') || '';
      const labels = input.labels ? [...input.labels].map((label) => label.textContent || '').join(' ') : '';
      const texto = tag === 'button' || el.getAttribute('role') ? (el as HTMLElement).innerText || '' : '';
      const dica = input.placeholder || (select.selectedOptions?.[0]?.textContent ?? '');
      return String(rotulo || labels || texto || dica || (el.id ? `#${el.id}` : '')).replace(/\s+/g, ' ').trim().slice(0, 80);
    };
    const tipo = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute('role');
      return role ? `${tag}[${role}]` : tag;
    };
    const saida: string[] = [];
    const vistos = new Set<string>();
    for (const el of document.querySelectorAll('button, select, input, textarea, [role="tab"], [role="switch"]')) {
      if (!visivel(el) || noChat(el)) continue;
      const rotulo = nome(el);
      if (!rotulo) continue;
      const item = `${tipo(el)} "${rotulo}"`;
      if (vistos.has(item)) continue;
      vistos.add(item);
      saida.push(item);
    }
    return saida;
  });
}

/** A janela pode recusar a altura da tela (workArea do macOS); a largura é o
    que a varredura pede, então aceita o ajuste vertical e confere a largura. */
async function redimensionar(ctx: Ctx, largura: number, altura: number): Promise<void> {
  try {
    await ctx.harness.resizeWindow(ctx.app, ctx.page, largura, altura);
  } catch (error) {
    const janela = await ctx.app.browserWindow(ctx.page);
    await janela.evaluate((bw: any, [w, h]: [number, number]) => {
      if (bw.isFullScreen?.()) bw.setFullScreen(false);
      if (bw.isMaximized?.()) bw.unmaximize();
      bw.setSize(w, h);
    }, [largura, altura]);
    await ctx.page.waitForTimeout(400);
    const [real, alturaReal] = (await janela.evaluate((bw: any) => bw.getSize())) as [number, number];
    if (real !== largura) throw error;
    console.warn(`janela em ${real}×${alturaReal} (a tela recusou ${largura}×${altura})`);
  }
}

/** Captura a tela em claro/escuro nas duas larguras; erro vira "não capturada". */
async function capturar(estado: Estado, ctx: Ctx, id: string, chegar: () => Promise<void>): Promise<void> {
  const alvo = tela(id);
  const arquivos: string[] = [];
  try {
    await chegar();
    const controles = await controlesVisiveis(ctx.page);
    for (const item of planoDeCaptura([alvo])) {
      const [largura, altura] = item.largura === 900 ? [900, 650] : [1400, 900];
      await redimensionar(ctx, largura, altura);
      await ctx.harness.setTheme(ctx.page, item.tema === 'claro' ? 'light' : 'dark');
      await ctx.harness.nextFrames(ctx.page, 2);
      await ctx.page.mouse.move(1, 1);
      await ctx.page.screenshot({path: path.join(estado.out, item.arquivo)});
      arquivos.push(item.arquivo);
    }
    estado.capturadas = estado.capturadas.filter((item) => item.tela.id !== id);
    estado.naoCapturadas = estado.naoCapturadas.filter((item) => item.id !== id);
    estado.capturadas.push({tela: alvo, arquivos, controles});
    console.log(`capturada: ${id} (${arquivos.length} arquivos)`);
  } catch (error) {
    await ctx.page.screenshot({path: path.join(estado.out, `_falha-${id}.png`)}).catch(() => {});
    for (const arquivo of arquivos) fs.rmSync(path.join(estado.out, arquivo), {force: true});
    estado.capturadas = estado.capturadas.filter((item) => item.tela.id !== id);
    estado.naoCapturadas = estado.naoCapturadas.filter((item) => item.id !== id);
    estado.naoCapturadas.push({id, motivo: mensagemErro(error)});
    console.warn(`não capturada: ${id} — ${mensagemErro(error)}`);
  }
}

async function irParaLivre(ctx: Ctx): Promise<void> {
  await ctx.page.locator('#course-tabs button[data-id="mesa-free"]').click();
  await ctx.harness.enterFree(ctx.page);
}

async function irParaMateria(ctx: Ctx): Promise<void> {
  await ctx.page.locator('#course-tabs button[data-id="calc"]').click();
  await ctx.page.waitForFunction(() => document.querySelector('#free-bar')?.hidden === true, undefined, {timeout: 15000});
  await ctx.harness.statusOnline(ctx.page);
}

async function enviar(page: Page, texto: string, prompt = '#prompt', enviar = '#send'): Promise<void> {
  await page.locator(prompt).fill(texto);
  await page.waitForFunction((seletor) => !(document.querySelector(seletor) as HTMLButtonElement | null)?.disabled, enviar, {timeout: 15000});
  await page.locator(enviar).click();
}

async function carregarPeca(): Promise<Record<string, unknown> & {titulo: string}> {
  const mod = await import(new URL('../tests/fixtures/quadro-roteiros.mjs', import.meta.url).href) as {
    roteiros: unknown[];
    specRoteiro: (roteiro: unknown) => {peca: Record<string, unknown> & {titulo: string}; alternativeMarkdown: string};
  };
  const spec = mod.roteiros.map(mod.specRoteiro)[0];
  return {...spec.peca, alternativeMarkdown: spec.alternativeMarkdown};
}

function cartaoDoLivro(page: Page) {
  return page.locator('.livros-card:not(.livros-montagem)').filter({
    has: page.getByRole('heading', {name: /^Algorithms/}),
  });
}

async function revelarSecao(page: Page): Promise<void> {
  const revelar = page.getByRole('button', {name: 'Revelar', exact: true});
  for (let passo = 0; passo < 40; passo += 1) {
    const cobertos = page.locator('.livros-velo:not(.is-revealed)');
    if ((await cobertos.count()) === 0) return;
    await revelar.click({timeout: 10000});
    await page.waitForTimeout(120);
  }
  throw new Error('a seção não terminou de revelar em 40 passos');
}

async function cenaPrincipal(ctx: Ctx, estado: Estado): Promise<void> {
  const {app, page, harness, runtime} = ctx;
  const livro = path.join(runtime, 'Algorithms in practice.pdf');
  const pdfLivre = path.join(runtime, 'Sessao livre de captura.pdf');
  fs.writeFileSync(livro, harness.gerarLivroPdf({paginas: 4}));
  fs.writeFileSync(pdfLivre, harness.tinyPdfPages(2, 'Sessao livre de captura'));
  const peca = await carregarPeca();

  await capturar(estado, ctx, 'livre', async () => {
    await irParaLivre(ctx);
    await page.waitForSelector('#free-empty:not([hidden])', {timeout: 15000});
  });

  await capturar(estado, ctx, 'dialogo-adicionar-pdf', async () => {
    await harness.escolherLivros(app, [pdfLivre]);
    await page.locator('#free-empty-open').click();
    await page.waitForSelector('#free-empty', {state: 'hidden', timeout: 30000});
    await page.waitForSelector('.pdf-panel canvas', {timeout: 30000});
    await page.locator('#free-more').click();
    await page.locator('#free-add-material').click();
    await page.waitForSelector('#free-add-dialog[open]', {timeout: 15000});
  });

  await capturar(estado, ctx, 'quadro', async () => {
    await page.locator('#free-add-dialog button[value="cancel"]').click();
    await page.waitForFunction(() => !(document.querySelector('#free-add-dialog') as HTMLDialogElement | null)?.open);
    await enviar(page, 'Mostre os passos da busca binária.');
    await page.getByRole('tab', {name: peca.titulo}).waitFor({timeout: 60000});
    await page.locator('#quadro-piece').frameLocator('iframe').getByRole('heading', {name: peca.titulo}).waitFor({timeout: 60000});
  });

  await capturar(estado, ctx, 'dialogo-cartao-revisao', async () => {
    await irParaMateria(ctx);
    await enviar(page, 'Quero um cartão de revisão sobre limites.');
    await page.waitForSelector('#review-dialog[open]', {timeout: 30000});
  });

  await capturar(estado, ctx, 'materia', async () => {
    await page.locator('#review-dialog button[value="cancel"]').click();
    await page.waitForFunction(() => !(document.querySelector('#review-dialog') as HTMLDialogElement | null)?.open);
    await page.waitForFunction(() => document.querySelector('#stop')?.hidden, undefined, {timeout: 60000});
    await page.waitForSelector('.pdf-panel canvas', {timeout: 30000}).catch(() => {});
  });

  await capturar(estado, ctx, 'livros-biblioteca', async () => {
    await page.locator('#livros-tab').click();
    const adicionar = page.getByRole('button', {name: 'Adicionar livro'});
    await adicionar.waitFor({state: 'visible', timeout: 15000});
    await harness.escolherLivros(app, [livro]);
    await adicionar.click();
    await cartaoDoLivro(page).waitFor({state: 'visible', timeout: 60000});
  });

  await capturar(estado, ctx, 'livros-leitor', async () => {
    await cartaoDoLivro(page).getByRole('button', {name: /^(Continuar|Começar)$/}).click();
    await page.locator('.livros-folha canvas').waitFor({state: 'visible', timeout: 30000});
    await page.getByRole('button', {name: 'Próxima página'}).click();
    await page.waitForFunction(() => document.querySelector('.livros-leitor-cab .livros-numero')?.textContent === 'p. 2 / 4', undefined, {timeout: 15000});
  });

  await capturar(estado, ctx, 'livros-tutor', async () => {
    const tutor = page.getByRole('complementary', {name: 'Tutor do livro'});
    await tutor.locator('textarea').fill('O que acontece nesta página?');
    await tutor.getByRole('button', {name: 'Enviar'}).click();
    await tutor.getByRole('log').getByText(/Resposta do OpenCode falso/).waitFor({timeout: 60000});
  });

  await capturar(estado, ctx, 'livros-prova', async () => {
    await revelarSecao(page);
    await page.getByRole('button', {name: 'Mais opções do livro'}).click();
    const menu = page.getByRole('region', {name: 'Mais opções do livro'});
    await menu.waitFor({state: 'visible', timeout: 15000});
    await menu.getByRole('button', {name: 'Prova do capítulo'}).click();
    const painel = page.locator('.livros-prova');
    await painel.waitFor({state: 'visible', timeout: 30000});
    await painel.locator('.livros-quiz-pergunta').waitFor({state: 'visible', timeout: 30000});
  });

  await capturar(estado, ctx, 'livros-quiz', async () => {
    const painel = page.locator('.livros-prova');
    await painel.getByRole('button', {name: /^(Fechar|Sair)$/}).click();
    await painel.waitFor({state: 'hidden', timeout: 15000});
    await page.getByRole('button', {name: 'Revelar', exact: true}).click();
    const cartao = page.getByRole('region', {name: 'Antes de seguir'});
    await cartao.waitFor({state: 'visible', timeout: 30000});
    await cartao.locator('.livros-quiz-opcoes button').first().waitFor({state: 'visible', timeout: 30000});
  });

  await irParaMateria(ctx);
  await page.keyboard.press('ControlOrMeta+,');
  await page.waitForSelector('#settings-dialog[open]', {timeout: 15000});
  await page.locator('#settings-tabs [data-sec]').first().waitFor({state: 'attached', timeout: 15000});
  const secoes = await page.locator('#settings-tabs [data-sec]').evaluateAll((nos) => nos.map((no) => (no as HTMLElement).dataset.sec || ''));
  for (const secao of secoes) {
    await capturar(estado, ctx, `configuracoes-${secao}`, async () => {
      await page.locator(`#settings-tab-${secao}`).click();
      await page.locator(`#settings-sec-${secao}`).waitFor({state: 'visible', timeout: 15000});
    });
  }
  await page.locator('#settings-dialog button[value="cancel"]').click();
  await page.waitForFunction(() => !(document.querySelector('#settings-dialog') as HTMLDialogElement | null)?.open, undefined, {timeout: 15000});

  await capturar(estado, ctx, 'plano', async () => {
    await page.locator('#study-plan-menu .study-plan-trigger').click();
    await page.locator('#study-plan-pop').waitFor({state: 'visible', timeout: 15000});
  });

  await capturar(estado, ctx, 'chat-lateral', async () => {
    await page.keyboard.press('Escape');
    await harness.showSidechat(page);
  });
}

async function cenaPrimeiraAbertura(estado: Estado): Promise<void> {
  const runtime = novoRuntime();
  const harness = (await loadHarness()) as unknown as CapturaHarness;
  let app: ElectronApplication | undefined;
  try {
    harness.writeConfigJson(runtime, {runtimePath: runtime, courses: []});
    /* O caminho de vault que ainda não existe mantém a primeira abertura no
       passo das boas-vindas ("setup"), e não na variante "empty" (que começa no
       nome). É temporário e fica dentro do runtime isolado. */
    const aberto = await abrirCena(runtime, harness, {LEARNING_VAULT: path.join(runtime, 'vault-primeira-abertura')});
    app = aberto.app;
    const ctx: Ctx = {app, page: aberto.page, runtime, harness};
    await aberto.page.waitForSelector('body[data-first-run="true"]', {timeout: 30000});
    await capturar(estado, ctx, 'primeira-abertura', async () => {});
  } finally {
    if (app) await harness.closeApp(app, {ledgerDir: runtime}).catch((error) => console.warn(`não fechou a primeira abertura: ${mensagemErro(error)}`));
    if (process.env.MESA_KEEP_RUNTIME === '1') console.log(`runtime da primeira abertura: ${runtime}`);
    else fs.rmSync(runtime, {recursive: true, force: true});
  }
}

async function cenaLimite(estado: Estado): Promise<void> {
  const runtime = novoRuntime();
  const harness = (await loadHarness()) as unknown as CapturaHarness;
  const {createFakeOpencode} = await import(new URL('../tests/fake-opencode.mjs', import.meta.url).href) as {
    createFakeOpencode: (options?: {validKeys?: string[]}) => Promise<ServidorFalso>;
  };
  const falso = await createFakeOpencode({validKeys: [CHAVE_ZEN]});
  let app: ElectronApplication | undefined;
  try {
    prepararCurso(runtime, harness);
    const clipboard = path.join(runtime, 'clipboard.txt');
    fs.writeFileSync(clipboard, 'sem chave\n');
    const aberto = await abrirCena(runtime, harness, {
      LEARNING_DESK_OPENCODE: harness.fakeEngineLauncher(FAKE_OPENCODE),
      LEARNING_DESK_OPENCODE_BASE: falso.url,
      LEARNING_DESK_SECRET_CIPHER: path.join(DESK, 'tests', 'fake-secret-cipher.cjs'),
      LEARNING_DESK_FAKE_CLIPBOARD: clipboard,
      FAKE_OPENCODE_FAIL: 'free-limit',
    });
    app = aberto.app;
    const page = aberto.page;
    const ctx: Ctx = {app, page, runtime, harness};
    await harness.statusOnline(page, {timeout: 60000});
    await page.waitForFunction(() => document.querySelectorAll('#model-list [role="option"][data-key]').length >= 3, undefined, {timeout: 30000});
    await harness.pickModel(page, 'opencode', FREE_MODEL);
    await page.waitForFunction((modelo) => {
      const linha = document.querySelector('#model-list [role="option"][data-key][aria-selected="true"]');
      const chave = linha?.getAttribute('data-key');
      return chave ? (JSON.parse(chave) as string[])[1] === modelo : false;
    }, FREE_MODEL, {timeout: 30000});

    await capturar(estado, ctx, 'aviso-limite', async () => {
      await enviar(page, 'Explique derivadas, por favor');
      await page.waitForSelector('#free-limit-note:not([hidden])', {timeout: 30000});
    });

    await capturar(estado, ctx, 'aviso-limite-lateral', async () => {
      await page.locator('#free-limit-note .free-limit-action').click();
      await page.waitForSelector('#free-models-dialog[open]', {timeout: 15000});
      await page.locator('#free-models-open-site').click();
      await page.locator('#free-models-key').waitFor({state: 'visible', timeout: 15000});
      fs.writeFileSync(clipboard, `${CHAVE_ZEN}\n`);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.locator('#free-models-clip').waitFor({state: 'visible', timeout: 15000});
      await page.locator('#free-models-clip-yes').click();
      await page.waitForSelector('#free-models-done:not(:empty)', {timeout: 30000});
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !(document.querySelector('#free-models-dialog') as HTMLDialogElement | null)?.open, undefined, {timeout: 15000});
      await harness.statusOnline(page, {timeout: 60000});
      await harness.showSidechat(page);
      page.once('dialog', (dialog) => void dialog.accept());
      await page.locator('#sidechat-new').click();
      await page.waitForFunction(() => !(document.querySelector('#sidechat-prompt') as HTMLTextAreaElement | null)?.disabled, undefined, {timeout: 15000});
      await enviar(page, 'Explique integrais, por favor', '#sidechat-prompt', '#sidechat-send');
      await page.locator('#sidechat-free-limit-note:not([hidden])').waitFor({timeout: 30000});
      await page.locator('#sidechat-free-limit-note .free-limit-action').click();
      await page.locator('#sidechat-free-limit-note .free-limit-models').waitFor({state: 'visible', timeout: 15000});
    });
  } finally {
    if (app) await harness.closeApp(app, {ledgerDir: runtime}).catch((error) => console.warn(`não fechou o limite: ${mensagemErro(error)}`));
    await falso.close();
    if (process.env.MESA_KEEP_RUNTIME === '1') console.log(`runtime do limite: ${runtime}`);
    else fs.rmSync(runtime, {recursive: true, force: true});
  }
}

async function main(): Promise<void> {
  const args = parseCapturaArgs(process.argv.slice(2));
  if (args.help) {
    console.log('uso: node scripts/captura-consistencia.mts --out <pasta>');
    return;
  }
  const out = path.resolve(args.out || path.join(DESK, '.runtime', 'captura-consistencia'));
  fs.mkdirSync(out, {recursive: true});
  for (const item of planoDeCaptura()) fs.rmSync(path.join(out, item.arquivo), {force: true});
  for (const arquivo of fs.readdirSync(out)) if (arquivo.startsWith('_falha-')) fs.rmSync(path.join(out, arquivo), {force: true});
  fs.rmSync(path.join(out, 'indice.md'), {force: true});
  const estado: Estado = {out, capturadas: [], naoCapturadas: []};
  try {
    const runtime = novoRuntime();
    const harness = (await loadHarness()) as unknown as CapturaHarness;
    let app: ElectronApplication | undefined;
    try {
      prepararCurso(runtime, harness);
      const peca = await carregarPeca();
      const aberto = await abrirCena(runtime, harness, {
        FAKE_OPENCODE_MCP_CALLS: JSON.stringify([
          {name: 'criar_peca', id: 'captura-peca', input: peca},
          {name: 'propor_revisao', id: 'captura-revisao', input: {
            question: 'Explique o limite fundamental com um exemplo curto.',
            attempt: '',
            difficulty: 'Lembrar de simplificar antes de substituir.',
          }},
        ]),
        FAKE_OPENCODE_MCP_AFTER: 'Resposta de captura.',
      });
      app = aberto.app;
      await harness.statusOnline(aberto.page, {timeout: 60000});
      await cenaPrincipal({app, page: aberto.page, runtime, harness}, estado);
    } finally {
      if (app) await harness.closeApp(app, {ledgerDir: runtime}).catch((error) => console.warn(`não fechou a cena principal: ${mensagemErro(error)}`));
      if (process.env.MESA_KEEP_RUNTIME === '1') console.log(`runtime da cena principal: ${runtime}`);
      else fs.rmSync(runtime, {recursive: true, force: true});
    }
  } catch (error) {
    console.error(`cena principal falhou: ${mensagemErro(error)}`);
  }
  await cenaPrimeiraAbertura(estado);
  await cenaLimite(estado);
  const faltando = new Set([...estado.naoCapturadas.map((item) => item.id)]);
  for (const alvo of TELAS) {
    if (estado.capturadas.some((item) => item.tela.id === alvo.id) || faltando.has(alvo.id)) continue;
    estado.naoCapturadas.push({id: alvo.id, motivo: 'a cena não chegou a esta tela nesta rodada'});
  }
  fs.writeFileSync(path.join(out, 'indice.md'), indiceMarkdown(estado.capturadas, estado.naoCapturadas));
  console.log(`capturas: ${estado.capturadas.length} telas em ${out}`);
  if (estado.naoCapturadas.length) console.warn(`não capturadas: ${estado.naoCapturadas.map((item) => item.id).join(', ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
