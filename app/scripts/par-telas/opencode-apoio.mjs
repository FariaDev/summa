// @ts-check
/* Peças comuns das telas do Host OpenCode (connect/chip, lista de provedores e
   popover de modelos) no estado travado `opencode-host` (sem semente B.7): os
   dois lados sobem o `testes-fakes/fake-opencode.mjs` no lugar do opencode
   real, sem rede e sem credencial. Catálogo default do fake:
   opencode/deepseek-v4.1-flash-free ("DeepSeek V4.1 Flash Free"),
   opencode/big-pickle ("Big Pickle") e opencode/gpt-5.5 ("GPT 5.5").

   Citações 1.5.3:
   - seleção no descritor da conversa (desk/opencode-tutor-host.cjs:148) e
     `controls.view()` (desk/src/agents/opencode-controls.cjs:144-150);
   - chip `#model-indicator` (desk/index.html:187); clique real abre o popover
     e só foca a busca com `event.detail === 0`
     (desk/src/model-picker-surface.mjs:196-202);
   - popover `#model-pop` role=dialog, `#model-search` combobox com
     aria-label "Modelo" e `#model-list` role=listbox (desk/index.html:204-207);
   - opções role=option (desk/src/model-picker-rows.mjs:245), linha Automático
     `model-opt-default` (:111-112), linhas `model-opt-<n>` (:130-132); grupos
     Favoritos/Recentes (desk/src/model-picker-rows.mjs:28-30;
     desk/src/model-picker-view.mjs:366; desk/src/model-picker.mjs:252);
   - painel de provedores em `#cfg-opencode-providers`
     (desk/index.html:604,634), lista role=list
     (desk/src/opencode-providers.mjs:403), curados openai/xai
     (desk/src/opencode-providers-state.mjs:19-21), status off (:96) e título
     "Entrar com uma conta" (desk/src/opencode-providers.mjs:393,397). */
import {atalhoFiel, clicarSeletorFiel} from '../par-estrutural.mjs';
import {NOME_MODELO_OPENCODE_HOST} from '../semente-estado-travado.mjs';

/** Opções do estado `opencode-host`: a semente padrão já traz o modelo do fake. */
export const OPCOES_OPENCODE_HOST = Object.freeze({});

const TEXTO_AUTOMATICO = 'Automático (o OpenCode escolhe)';
const TEXTOS_CATALOGO_FAKE = Object.freeze(['Big Pickle', 'GPT 5.5']);
const TEXTOS_PROVEDORES = Object.freeze([
  'Entrar com uma conta', 'As contas ficam no OpenCode, nunca na Summa.',
  'ChatGPT', 'OpenAI', 'Grok', 'xAI', 'Não conectado', 'Entrar',
]);
const TEXTOS_PROVEDORES_CONECTADOS = Object.freeze([
  'Entrar com uma conta', 'As contas ficam no OpenCode, nunca na Summa.',
  'ChatGPT', 'OpenAI', 'Grok', 'xAI', 'Conectado',
]);
const TEXTOS_ERRO_CHIP = Object.freeze(['Tutor sem resposta', 'Chamando o tutor', 'Tutor desligado', 'Sem internet']);

/** @param {unknown} linhas @returns {Array<Record<string, any>>} */
function listaDe(linhas) {
  return Array.isArray(linhas) ? linhas : [];
}

/** @param {Array<Record<string, any>>} linhas @returns {string} */
function textosDe(linhas) {
  return linhas.map((l) => String(l?.texto ?? '')).join('\n');
}

/** @param {Array<Record<string, any>>} linhas @param {string} id @param {string} contexto @returns {Record<string, any>} */
function exigirId(linhas, id, contexto) {
  const achado = linhas.find((l) => String(l?.attrs?.id || '') === id);
  if (!achado) {
    throw new Error(`tela ${contexto}: recebido despejo sem #${id}; esperado o elemento #${id} visível no escopo`);
  }
  return achado;
}

/** @param {Array<Record<string, any>>} linhas @param {readonly string[]} esperados @param {string} contexto @param {string} rotulo */
function exigirTexto(linhas, esperados, contexto, rotulo) {
  const juntos = textosDe(linhas);
  const faltas = esperados.filter((esperado) => !juntos.includes(esperado));
  if (faltas.length) {
    throw new Error(`tela ${contexto}: recebido ${JSON.stringify(juntos.slice(0, 200))}; esperado ${rotulo} ${faltas.map((falta) => JSON.stringify(falta)).join(', ')}`);
  }
}

/** Espera o connect do fake e o chip do composer com o nome do modelo. @param {any} cdp */
export async function esperarChipFiel(cdp) {
  await cdp.esperar('chip com o modelo do serve fake', `(() => {
    const chip = document.querySelector('#model-indicator');
    const modelo = chip?.querySelector('.mi-model');
    return !!chip && !!modelo && (modelo.textContent || '').includes(${JSON.stringify(NOME_MODELO_OPENCODE_HOST)});
  })()`, 45000);
}

/** @param {unknown} linhas @param {{lado: string}} opcoes */
export function validarChip(linhas, {lado}) {
  const lista = listaDe(linhas);
  if (!lista.length) {
    throw new Error(`tela opencode-chip (${lado}): recebido despejo sem linhas no escopo #model-indicator; esperado o chip visível com ${JSON.stringify(NOME_MODELO_OPENCODE_HOST)}`);
  }
  const chip = exigirId(lista, 'model-indicator', `opencode-chip (${lado})`);
  exigirTexto(lista, [NOME_MODELO_OPENCODE_HOST], `opencode-chip (${lado})`, 'modelo no chip');
  const rotulo = String(chip.attrs?.['aria-label'] || '');
  if (!rotulo.includes(NOME_MODELO_OPENCODE_HOST)) {
    throw new Error(`tela opencode-chip (${lado}): recebido aria-label ${JSON.stringify(rotulo || null)}; esperado aria-label com ${JSON.stringify(NOME_MODELO_OPENCODE_HOST)} (desk/index.html:187)`);
  }
  const textos = textosDe(lista);
  for (const erro of TEXTOS_ERRO_CHIP) {
    if (textos.includes(erro)) {
      throw new Error(`tela opencode-chip (${lado}): recebido estado de erro ${JSON.stringify(erro)}; esperado o tutor ligado no modelo ${JSON.stringify(NOME_MODELO_OPENCODE_HOST)}`);
    }
  }
}

/** Abre o popover pelo clique real no chip (detail=1, sem anel na busca). @param {any} cdp @param {(ms: number) => Promise<unknown>} aguardar */
export async function abrirPopoverFiel(cdp, aguardar) {
  await esperarChipFiel(cdp);
  await clicarSeletorFiel(cdp, '#model-indicator');
  await cdp.esperar('popover de modelos aberto com o catálogo do fake', `(() => {
    const pop = document.querySelector('#model-pop');
    const lista = pop?.querySelector('#model-list');
    return !!pop && !pop.hidden && !!lista && lista.querySelectorAll('[role="option"]').length >= 4;
  })()`, 45000);
  let anterior = -1;
  let iguais = 0;
  for (let tentativa = 0; tentativa < 20 && iguais < 2; tentativa++) {
    const n = Number(await cdp.avaliar(`document.querySelectorAll('#model-pop [role="option"]').length || 0`).catch(() => 0));
    if (n > 0 && n === anterior) iguais += 1;
    else iguais = 0;
    anterior = n;
    await aguardar(500);
  }
  const busca = String(await cdp.avaliar(`document.querySelector('#model-search')?.value || ''`).catch(() => ''));
  if (busca !== '') {
    throw new Error(`tela opencode-popover: recebido busca ${JSON.stringify(busca)} no campo; esperado #model-search vazio (desk/src/model-picker-ui.mjs:64 resetModelSearch)`);
  }
  await aguardar(800);
}

/** @param {unknown} linhas @param {{lado: string}} opcoes @param {{minOpcoes?: number, textosExtras?: string[]}} [limites] */
export function validarPopover(linhas, {lado}, {minOpcoes = 4, textosExtras = []} = {}) {
  const lista = listaDe(linhas);
  if (!lista.length) {
    throw new Error(`tela opencode-popover (${lado}): recebido despejo sem linhas no escopo #model-pop; esperado o popover aberto com o catálogo fake`);
  }
  const raiz = exigirId(lista, 'model-pop', `opencode-popover (${lado})`);
  if (raiz.attrs?.role !== 'dialog') {
    throw new Error(`tela opencode-popover (${lado}): recebido #model-pop role=${JSON.stringify(raiz.attrs?.role ?? null)}; esperado role="dialog" (desk/index.html:204)`);
  }
  const busca = exigirId(lista, 'model-search', `opencode-popover (${lado})`);
  if (busca.attrs?.role !== 'combobox' || busca.attrs?.['aria-label'] !== 'Modelo' || String(busca.attrs?.value ?? '') !== '') {
    throw new Error(`tela opencode-popover (${lado}): recebido #model-search ${JSON.stringify({role: busca.attrs?.role ?? null, rotulo: busca.attrs?.['aria-label'] ?? null, valor: busca.attrs?.value ?? null})}; esperado role="combobox", aria-label="Modelo" e value vazio (desk/index.html:207)`);
  }
  const caixa = exigirId(lista, 'model-list', `opencode-popover (${lado})`);
  if (caixa.attrs?.role !== 'listbox') {
    throw new Error(`tela opencode-popover (${lado}): recebido #model-list role=${JSON.stringify(caixa.attrs?.role ?? null)}; esperado role="listbox" (desk/index.html:207)`);
  }
  const opcoes = lista.filter((l) => l.attrs?.role === 'option');
  if (opcoes.length < minOpcoes) {
    throw new Error(`tela opencode-popover (${lado}): recebido ${opcoes.length} opção(ões) role=option; esperado ao menos ${minOpcoes} (Automático + modelos do fake + a selecionada em Recentes; catálogo grande do fake por FAKE_OPENCODE_MANY_MODELS)`);
  }
  if (!opcoes.some((o) => String(o.attrs?.id || '').startsWith('model-opt-'))) {
    throw new Error(`tela opencode-popover (${lado}): recebido opções sem id model-opt-<n>; esperado as linhas do seletor (desk/src/model-picker-rows.mjs:111-112,130-132)`);
  }
  exigirTexto(lista, [TEXTO_AUTOMATICO, 'Recentes', NOME_MODELO_OPENCODE_HOST, ...TEXTOS_CATALOGO_FAKE, ...textosExtras], `opencode-popover (${lado})`, 'conteúdo do seletor');
  const titulos = lista.map((o) => String(o.attrs?.title || '')).join('\n');
  if (!titulos.includes(NOME_MODELO_OPENCODE_HOST)) {
    throw new Error(`tela opencode-popover (${lado}): recebido títulos das opções sem ${JSON.stringify(NOME_MODELO_OPENCODE_HOST)}; esperado o title da linha do modelo (desk/src/model-picker-rows.mjs:130-132)`);
  }
}

/** Abre Configurações → Pastas e programas pelo atalho e clique real na aba (reproduzindo o foco do porte) e espera a lista curada do fake. @param {any} cdp @param {(ms: number) => Promise<unknown>} aguardar @param {{esperadoStatus?: string}} [opcoes] */
export async function abrirProvedoresFiel(cdp, aguardar, {esperadoStatus = 'Não conectado'} = {}) {
  await cdp.esperar('shell da fiel com Configurações', `!!document.querySelector('#settings-dialog')`, 45000);
  await atalhoFiel(cdp, {key: ',', code: 'Comma', metaKey: true, shiftKey: false});
  await cdp.esperar('Configurações aberta',
    `document.querySelector('#settings-dialog')?.open === true`, 20000);
  await cdp.esperar('seção Pastas e programas na navegação',
    `(() => { const b = document.querySelector('#settings-tabs button[data-sec="pastas"]'); return !!b && !!(b.offsetWidth || b.offsetHeight); })()`, 15000);
  await clicarSeletorFiel(cdp, '#settings-tabs button[data-sec="pastas"]');
  await cdp.esperar('Configurações aberta em Pastas e programas', `(() => {
    const dialogo = document.querySelector('#settings-dialog');
    const secao = document.querySelector('#settings-sec-pastas');
    return !!dialogo && dialogo.open === true && !!secao && !secao.hidden;
  })()`, 20000);
  const rotulo = esperadoStatus === 'Conectado'
    ? 'painel de provedores com os curados conectados pela semente do fake'
    : 'painel de provedores com os curados do serve fake';
  await cdp.esperar(rotulo, `(() => {
    const raiz = document.querySelector('#cfg-opencode-providers');
    if (!raiz) return false;
    const linhas = raiz.querySelectorAll('[role="list"] .op-provider');
    const status = raiz.querySelectorAll('.op-status');
    if (linhas.length < 2 || status.length < 2) return false;
    return [...status].every((el) => (el.textContent || '').includes(${JSON.stringify(esperadoStatus)}));
  })()`, 60000);
  await aguardar(1200);
}

/** @param {unknown} linhas @param {{lado: string}} opcoes */
export function validarProvedores(linhas, {lado}) {
  const lista = listaDe(linhas);
  if (!lista.length) {
    throw new Error(`tela opencode-provedores (${lado}): recebido despejo sem linhas no escopo #cfg-opencode-providers; esperado o painel de provedores com os curados do serve fake`);
  }
  exigirId(lista, 'cfg-opencode-providers', `opencode-provedores (${lado})`);
  if (!lista.some((l) => l.attrs?.role === 'list')) {
    throw new Error(`tela opencode-provedores (${lado}): recebido painel sem a lista role=list; esperado role=list com os provedores (desk/src/opencode-providers.mjs:403)`);
  }
  exigirTexto(lista, TEXTOS_PROVEDORES, `opencode-provedores (${lado})`, 'conteúdo do painel');
  const naoConectado = lista.filter((l) => String(l.texto || '').trim() === 'Não conectado').length;
  if (naoConectado < 2) {
    throw new Error(`tela opencode-provedores (${lado}): recebido ${naoConectado} status "Não conectado"; esperado 2 (ChatGPT/OpenAI e Grok/xAI sem conexão no serve fake default)`);
  }
}

/** @param {unknown} linhas @param {{lado: string}} opcoes */
export function validarProvedoresConectado(linhas, {lado}) {
  const contexto = `opencode-provedores-conectado (${lado})`;
  const lista = listaDe(linhas);
  if (!lista.length) {
    throw new Error(`tela ${contexto}: recebido despejo sem linhas no escopo #cfg-opencode-providers; esperado o painel de provedores com os curados conectados pela semente do fake`);
  }
  exigirId(lista, 'cfg-opencode-providers', contexto);
  if (!lista.some((l) => l.attrs?.role === 'list')) {
    throw new Error(`tela ${contexto}: recebido painel sem a lista role=list; esperado role=list com os provedores (desk/src/opencode-providers.mjs:403)`);
  }
  exigirTexto(lista, TEXTOS_PROVEDORES_CONECTADOS, contexto, 'conteúdo do painel conectado');
  const conectado = lista.filter((l) => String(l.texto || '').trim() === 'Conectado').length;
  if (conectado < 2) {
    throw new Error(`tela ${contexto}: recebido ${conectado} status "Conectado"; esperado 2 (ChatGPT/OpenAI e Grok/xAI conectados pela semente de connections do fake)`);
  }
  const naoConectado = lista.filter((l) => String(l.texto || '').trim() === 'Não conectado').length;
  if (naoConectado > 0) {
    throw new Error(`tela ${contexto}: recebido ${naoConectado} status "Não conectado"; esperado nenhum (os dois curados conectados pela semente do fake)`);
  }
  const entrar = lista.filter((l) => l.tag === 'button' && String(l.texto || '').trim() === 'Entrar').length;
  if (entrar > 0) {
    throw new Error(`tela ${contexto}: recebido ${entrar} botão(ões) "Entrar"; esperado nenhum em linha com status connected (desk/src/opencode-providers.mjs:323-329)`);
  }
}
