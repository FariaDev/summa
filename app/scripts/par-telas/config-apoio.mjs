// @ts-check
/* Peças comuns das telas de Configurações no par travado (`config-materias`,
   `config-leitores`, `config-abas`, `config-recursos`, `config-aparencia`,
   `config-pastas` e `config-en` em inglês). Estado travado reaproveitado:
   `caderno-vazio` (plano vazio puro, sem review.json/review-schedule.json —
   scripts/estado-travado/nucleo.mjs:607; sem semente B.7). Escopo do par: o
   diálogo inteiro (#settings-dialog), com a seção visível; o topo da janela
   continua na foto.

   Mesma semente, mesma janela e mesmo gesto dos dois lados:
   - janela 1100×700 (BOUNDS_PADRAO de estado-travado/nucleo.mjs:106);
   - fiel: ⌘, pelo DOM (`atalhoFiel`, como leitores.mjs/opencode-apoio.mjs),
     clique CDP real na aba `#settings-tabs button[data-sec="<sec>"]` e
     `.focus()` na busca do diálogo, como `capturar-153-b6.mjs`; porte: um só
     lançamento de gestos HID — `cmd 43` (⌘,), clique nas frações da aba e
     clique no centro da busca, como `provar-tauri-g4.mjs`. Frações na janela
     1100×700 (barra de título ~32 px; 2ª aba em 0.1305,0.3086 medida em
     leitores.mjs; 6ª em 0.10,0.5486 em opencode-provedores.mjs; passo de
     42 px = 40 px da aba + 2 px de vão, settings.css:39-45): 1ª aba 174 px
     (0.2486), depois 216 (0.3086), 258 (0.3686), 300 (0.4286), 342 (0.4886) e
     384 (0.5486). Busca: centro (143, 86 CSS + 32) -> (0.1300, 0.1686).
   - a foto é da janela inteira (o topo continua nela); o escopo compara o
     diálogo.

   Caminhos/idioma que precisam ser iguais no despejo dos dois lados:
   - config-materias: a pasta sintética do curso tem 20 chars
     (`materia-sintetica-b1`): o campo de caminho encurta o caminho pela
     medida (`shortenPath`, link-confirm.mjs:14-21; `fitPathDisplay` e
     `paintPathField`, path-fields.mjs:53-95,152-173) em 36 + "…" + 18 chars,
     e os últimos 18 chars ficam dentro do nome, iguais nos dois lados (o
     prefixo temporário de 36 chars é comum); o caminho completo vai no
     title/aria-label e o comparador apaga as bases isoladas.
   - config-pastas: `vaultPath: '/sintetico/cofre'` (15 chars <= PATH_MAX 60,
     link-confirm.mjs:14) não é encurtado nem contém base isolada: mesmo
     texto nos dois lados, e o cofre projetado é nulo nas duas pontas.
   - config-en: semente virgem de idioma (`semUiLanguage: true`, sem
     uiLanguage no desk.json/estado.json) + `localeSistema: 'en-US'`
     (-AppleLanguages + LANG/LC_ALL), como menu-apoio.mjs/menu-en.mjs; a fiel
     resolve o idioma pelo processo (openSettings, main.mjs:443-452).

   Citações 1.5.3:
   - diálogo #settings-dialog (desk/index.html:543), form (544), título
     #settings-title (546, settings.title), navegação #settings-tabs (547,
     aria-label settings.navAria), corpo #settings-body (549) e seções
     #settings-sec-<sec> com `hidden` nas inativas (index.html:551,558,565,582,
     604; h3 #set-<sec> em :553,560,567,584,606); Abas é inserida antes de
     Recursos da mesa (tabs-settings.mjs:19-31,87-98);
   - ordem e rótulos da navegação: sectionIds (settingsview.core.js:1544-1546),
     sectionLabel (:1554-1556), botões #settings-tab-<sec> (:1579-1587) e
     painéis #settings-sec-<sec> (:1582-1583);
   - clique na aba troca a seção (settings.mjs:31-32 SelectSection -> showSection
     :46-47) e prepareSettings (:164-168); busca #settings-search no casco
     (settings-chrome.mjs:23-29,137-143) com placeholder/aria-label
     common.search (pt-BR.json:493, en.json:493);
   - ⌘, abre as Configurações (main.mjs:243 -> openSettings :443-452);
   - âncoras das seções: Matérias (dialogsview.core.js:1161-1171; index.html:554);
     Leitores (layout-settings.mjs:225-277,290-309; layout-readers-count.mjs
     cfg-layout-count-1/2); Abas (tabs-settings.mjs:19-31); Recursos
     (index.html:565-581); Aparência (settings-reading.mjs:18-24;
     accessibility-settings.mjs:15-21; index.html:582-603); Pastas
     (index.html:604-656);
   - o despejo só registra elementos visíveis (shim-boot.mjs:7372): seção
     oculta não entra e diálogo fechado (sem [open] -> display none,
     settings.css:14) também não. */
import {atalhoFiel, clicarSeletorFiel, escopoId} from '../par-estrutural.mjs';

export const ESTADO_CONFIG = 'caderno-vazio';
export const JANELA_CONFIG = Object.freeze({x: 40, y: 50, width: 1100, height: 700});
export const PASTA_CURSO_MATERIAS = 'materia-sintetica-b1';
export const COFRE_PASTAS = '/sintetico/cofre';
export const SECOES_CONFIG = Object.freeze(['materias', 'leitores', 'abas', 'mesa', 'avisos', 'pastas']);
export const FRACAO_ABA_X = '0.1305';
export const FRACAO_ABA = Object.freeze({
  materias: '0.2486', leitores: '0.3086', abas: '0.3686',
  mesa: '0.4286', avisos: '0.4886', pastas: '0.5486',
});
export const FRACAO_BUSCA = Object.freeze({x: '0.1300', y: '0.1686'});

export const ROTULOS_CONFIG = Object.freeze({
  pt: Object.freeze({
    prefixo: 'pt', titulo: 'Configurações', navAria: 'Seções das configurações', busca: 'Buscar',
    secoes: Object.freeze({
      materias: 'Matérias', leitores: 'Leitores', abas: 'Abas',
      mesa: 'Recursos da mesa', avisos: 'Aparência e avisos', pastas: 'Pastas e programas',
    }),
  }),
  en: Object.freeze({
    prefixo: 'en', titulo: 'Settings', navAria: 'Settings sections', busca: 'Search',
    secoes: Object.freeze({
      materias: 'Courses', leitores: 'Readers', abas: 'Tabs',
      mesa: 'Summa features', avisos: 'Appearance and notices', pastas: 'Folders and programs',
    }),
  }),
});

export const ANCORAS_SECAO = Object.freeze({
  materias: Object.freeze({
    ids: Object.freeze(['settings-sec-materias', 'set-materias', 'cfg-courses', 'cfg-add-course']),
    textos: Object.freeze({
      pt: Object.freeze(['Adicionar matéria', 'Nome', 'Pasta dos PDFs']),
      en: Object.freeze(['Add course', 'Name', 'PDF folder']),
    }),
  }),
  leitores: Object.freeze({
    ids: Object.freeze(['settings-sec-leitores', 'set-leitores', 'cfg-layout', 'cfg-layout-count', 'cfg-layout-count-1',
      'cfg-layout-count-2', 'cfg-layout-panel-1', 'cfg-layout-label-1', 'cfg-layout-prefer-add-1', 'cfg-layout-printed-1']),
    textos: Object.freeze({
      pt: Object.freeze(['Leitores de PDF', 'Um leitor', 'Dois leitores', 'Como funciona']),
      en: Object.freeze(['PDF readers', 'One reader', 'Two readers', 'How it works']),
    }),
  }),
  abas: Object.freeze({
    ids: Object.freeze(['settings-sec-abas', 'set-abas', 'cfg-tabs-preview', 'cfg-desk-notebookTab',
      'cfg-desk-geogebraTab', 'cfg-desk-booksTab', 'cfg-desk-freeTab', 'cfg-desk-planTab']),
    textos: Object.freeze({
      pt: Object.freeze(['Caderno', 'Livros', 'Livre', 'Plano', 'GeoGebra']),
      en: Object.freeze(['Notebook', 'Books', 'Explore', 'Plan', 'GeoGebra']),
    }),
  }),
  mesa: Object.freeze({
    ids: Object.freeze(['settings-sec-mesa', 'set-mesa', 'cfg-title', 'cfg-desk-endDay', 'cfg-desk-studyContext',
      'cfg-desk-calculator', 'cfg-passivity-notice', 'cfg-web-search']),
    textos: Object.freeze({
      pt: Object.freeze(['Título da janela', 'Encerrar por hoje e retomada', 'Calculadora no pé do tutor',
        'Aviso de respostas sem tentativa', 'Busca na web do tutor']),
      en: Object.freeze(['Window title', 'End the day and pick up again', 'Calculator under the tutor',
        'Notice for replies without an attempt', 'Tutor web search']),
    }),
  }),
  avisos: Object.freeze({
    ids: Object.freeze(['settings-sec-avisos', 'set-avisos', 'ui-language', 'tutor-language', 'theme-mode', 'accent-mode',
      'density-row', 'density-mode', 'notify-mode', 'notify-sound', 'notify-desktop', 'notify-focused', 'reading-group',
      'reading-size', 'reading-width', 'code-size', 'pdf-dark', 'a11y-mode', 'a11y-label', 'a11y-scale', 'a11y-motion',
      'a11y-contrast', 'a11y-underline']),
    textos: Object.freeze({
      pt: Object.freeze(['Idioma', 'Tema', 'Densidade', 'Avisos de conclusão', 'Leitura', 'Acessibilidade']),
      en: Object.freeze(['Language', 'Theme', 'Density', 'Accent color', 'Completion alerts', 'Reading', 'Accessibility']),
    }),
  }),
  pastas: Object.freeze({
    ids: Object.freeze(['settings-sec-pastas', 'set-pastas', 'cfg-vault', 'cfg-vault-browse', 'cfg-xournal',
      'cfg-xournal-browse', 'cfg-xournal-clear', 'cfg-opencode-providers', 'cfg-free-models', 'cfg-opencode-key',
      'cfg-opencode-save', 'cfg-opencode-create']),
    textos: Object.freeze({
      pt: Object.freeze(['Caminhos', 'Pasta do vault / dados', 'Programas do tutor', 'Modelos gratuitos (OpenCode Zen)',
        'Escolher', 'Limpar']),
      en: Object.freeze(['Paths', 'Vault / data folder', 'Tutor engines', 'Free models (OpenCode Zen)', 'Choose', 'Clear']),
    }),
  }),
});

const CURSO_MATERIAS = Object.freeze({
  pt: Object.freeze({nomeColuna: 'Nome', nomeRotulo: 'Nome da matéria', pastaColuna: 'Pasta dos PDFs'}),
  en: Object.freeze({nomeColuna: 'Name', nomeRotulo: 'Course name', pastaColuna: 'PDF folder'}),
});

const PROIBIDOS = Object.freeze({
  pt: Object.freeze(['Settings', 'Settings sections', 'Courses', 'Readers', 'Tabs', 'Summa features',
    'Appearance and notices', 'Folders and programs', 'Search', 'Save', 'Cancel', 'Language', 'Theme', 'Density',
    'Accent color', 'Completion alerts', 'Reading', 'Accessibility', 'Add course', 'Vault / data folder', 'Paths',
    'Tutor engines', 'PDF readers', 'One reader', 'Two readers', 'How it works']),
  en: Object.freeze(['Configurações', 'Seções das configurações', 'Matérias', 'Leitores', 'Abas', 'Recursos da mesa',
    'Aparência e avisos', 'Pastas e programas', 'Buscar', 'Salvar', 'Cancelar', 'Idioma', 'Tema', 'Densidade',
    'Avisos de conclusão', 'Leitura', 'Acessibilidade', 'Adicionar matéria', 'Caminhos',
    'Programas do tutor', 'Pasta do vault / dados', 'Leitores de PDF', 'Um leitor', 'Dois leitores', 'Como funciona']),
});

/** @param {Array<Record<string, any>>} lista @param {string} id */
function porId(lista, id) {
  return lista.find((linha) => String(linha?.attrs?.id ?? '') === id) ?? null;
}

/** @param {Array<Record<string, any>>} lista */
function valoresDaLista(lista) {
  const valores = [];
  for (const linha of lista) {
    if (typeof linha?.texto === 'string' && linha.texto.trim() !== '') valores.push(linha.texto.trim());
    for (const campo of ['aria-label', 'title', 'placeholder']) {
      const valor = linha?.attrs?.[campo];
      if (typeof valor === 'string' && valor.trim() !== '') valores.push(valor.trim());
    }
  }
  return valores;
}

/** Validador da tela: diálogo #settings-dialog aberto, seção certa visível e
 *  idioma certo, com recebido/esperado em toda recusa. @param {{id: string, secao: string, idioma: 'pt'|'en'}} tela */
export function validarConfig({id, secao, idioma}) {
  const rot = ROTULOS_CONFIG[idioma];
  if (!rot) throw new Error(`validarConfig: idioma=${JSON.stringify(idioma)}; esperado "pt" ou "en"`);
  const ancoras = ANCORAS_SECAO[secao];
  if (!ancoras) throw new Error(`validarConfig: secao=${JSON.stringify(secao)}; esperado uma de ${SECOES_CONFIG.join(', ')}`);
  /** @param {unknown} linhas @param {{lado?: string, todas?: unknown, escopo?: string, locale?: string}} [contexto] */
  return function validar(linhas, contexto = {}) {
    const lado = contexto?.lado ?? '?';
    const falha = (recebido, esperado) => new Error(`tela ${id} (${lado}): recebido ${recebido}; esperado ${esperado}`);
    const lista = Array.isArray(linhas) ? linhas : [];
    const idSecao = `settings-sec-${secao}`;
    const nomeSecao = `#${idSecao}`;
    if (!lista.length) {
      throw falha('despejo sem linhas no escopo #settings-dialog (diálogo fechado ou ausente)',
        `diálogo #settings-dialog aberto com a seção ${nomeSecao} visível no idioma ${idioma}`);
    }
    const dialogo = porId(lista, 'settings-dialog');
    if (!dialogo) {
      throw falha('diálogo #settings-dialog fechado/ausente no escopo',
        'registro #settings-dialog (tag dialog) aberto; o despejo só tem elementos visíveis');
    }
    if (String(dialogo.tag ?? '') !== 'dialog') {
      throw falha(`#settings-dialog com tag ${JSON.stringify(dialogo.tag ?? null)}`, 'tag "dialog" no registro #settings-dialog');
    }
    if (contexto && Object.hasOwn(contexto, 'locale') && !String(contexto.locale ?? '').toLowerCase().startsWith(rot.prefixo)) {
      throw falha(`locale ${JSON.stringify(contexto.locale ?? null)}`, `prefixo ${JSON.stringify(rot.prefixo)} (idioma ${idioma})`);
    }
    const titulo = porId(lista, 'settings-title');
    if (!titulo) throw falha('diálogo #settings-dialog sem o título #settings-title', `#settings-title com ${JSON.stringify(rot.titulo)} (idioma ${idioma})`);
    if (String(titulo.texto ?? '').trim() !== rot.titulo) {
      throw falha(`título do diálogo ${JSON.stringify(String(titulo.texto ?? '').trim())} no idioma ${idioma}`, JSON.stringify(rot.titulo));
    }
    const nav = lista.find((linha) => linha?.tag === 'nav') ?? null;
    if (!nav) throw falha('diálogo sem a navegação <nav> das seções', `nav com aria-label ${JSON.stringify(rot.navAria)} (idioma ${idioma})`);
    if (String(nav.attrs?.['aria-label'] ?? '') !== rot.navAria) {
      throw falha(`aria-label da navegação ${JSON.stringify(nav.attrs?.['aria-label'] ?? null)} no idioma ${idioma}`, JSON.stringify(rot.navAria));
    }
    for (const nome of SECOES_CONFIG) {
      const botao = porId(lista, `settings-tab-${nome}`);
      if (!botao) throw falha(`navegação sem #settings-tab-${nome}`, `as seis abas (${SECOES_CONFIG.join(', ')}) no diálogo aberto`);
      if (String(botao.texto ?? '').trim() !== rot.secoes[nome]) {
        throw falha(`rótulo da aba ${nome} ${JSON.stringify(String(botao.texto ?? '').trim())} no idioma ${idioma}`, JSON.stringify(rot.secoes[nome]));
      }
    }
    const busca = porId(lista, 'settings-search');
    if (!busca) throw falha('diálogo sem a busca #settings-search', `#settings-search com placeholder/aria-label ${JSON.stringify(rot.busca)} (idioma ${idioma})`);
    const rotuloBusca = busca.attrs?.['aria-label'] ?? null;
    if (rotuloBusca !== rot.busca || busca.attrs?.placeholder !== rot.busca) {
      throw falha(`busca #settings-search com aria-label ${JSON.stringify(rotuloBusca)} e placeholder ${JSON.stringify(busca.attrs?.placeholder ?? null)} no idioma ${idioma}`,
        `aria-label e placeholder ${JSON.stringify(rot.busca)}`);
    }
    if (String(busca.attrs?.value ?? '') !== '') {
      throw falha(`busca #settings-search com valor ${JSON.stringify(busca.attrs?.value ?? null)}`, 'o campo de busca vazio (o gesto devolve o foco sem digitar)');
    }
    const visiveis = lista.map((linha) => String(linha?.attrs?.id ?? '')).filter((valor) => valor.startsWith('settings-sec-'));
    const outras = visiveis.filter((valor) => valor !== idSecao);
    if (outras.length) {
      throw falha(`seção errada visível (${outras.map((valor) => `#${valor}`).join(', ')})`, `só a seção ${nomeSecao} visível no diálogo aberto`);
    }
    if (!visiveis.includes(idSecao)) {
      throw falha(`seção errada (${visiveis.length ? visiveis.map((valor) => `#${valor}`).join(', ') : 'nenhuma seção visível'})`,
        `seção ${nomeSecao} visível no idioma ${idioma}`);
    }
    const cabeca = porId(lista, `set-${secao}`);
    if (!cabeca) throw falha(`seção ${nomeSecao} sem o título #set-${secao}`, `#set-${secao} com ${JSON.stringify(rot.secoes[secao])} (idioma ${idioma})`);
    if (String(cabeca.texto ?? '').trim() !== rot.secoes[secao]) {
      throw falha(`título da seção ${JSON.stringify(String(cabeca.texto ?? '').trim())} no idioma ${idioma}`, JSON.stringify(rot.secoes[secao]));
    }
    for (const idAncora of ancoras.ids) {
      if (!porId(lista, idAncora)) throw falha(`seção ${nomeSecao} sem #${idAncora}`, `#${idAncora} visível na seção ${nomeSecao} (idioma ${idioma})`);
    }
    const valores = valoresDaLista(lista);
    for (const texto of ancoras.textos[idioma]) {
      if (!valores.includes(texto)) throw falha(`seção ${nomeSecao} sem o texto ${JSON.stringify(texto)} no idioma ${idioma}`, `o texto ${JSON.stringify(texto)} na seção ${nomeSecao}`);
    }
    if (secao === 'materias') {
      const nomes = CURSO_MATERIAS[idioma];
      const entradaNome = lista.find((linha) => linha?.tag === 'input' && linha?.attrs?.placeholder === nomes.nomeColuna) ?? null;
      if (!entradaNome) throw falha('Matérias sem o campo de nome da matéria', `input com placeholder ${JSON.stringify(nomes.nomeColuna)} e aria-label ${JSON.stringify(nomes.nomeRotulo)}`);
      if (String(entradaNome.attrs?.['aria-label'] ?? '') !== nomes.nomeRotulo) {
        throw falha(`campo de nome com aria-label ${JSON.stringify(entradaNome.attrs?.['aria-label'] ?? null)} no idioma ${idioma}`, JSON.stringify(nomes.nomeRotulo));
      }
      if (String(entradaNome.attrs?.value ?? '') !== 'Estudo (B.1)') {
        throw falha(`matéria com nome ${JSON.stringify(entradaNome.attrs?.value ?? null)}`, 'a matéria sintética "Estudo (B.1)"');
      }
      const entradaPasta = lista.find((linha) => linha?.tag === 'input' && linha?.attrs?.placeholder === nomes.pastaColuna) ?? null;
      if (!entradaPasta || String(entradaPasta.attrs?.value ?? '').trim() === '') {
        throw falha('Matérias sem o campo de pasta com caminho', `input com placeholder ${JSON.stringify(nomes.pastaColuna)} e valor não vazio`);
      }
    }
    const conjunto = new Set(valores);
    for (const proibido of PROIBIDOS[idioma]) {
      if (conjunto.has(proibido)) throw falha(`rótulo de outro idioma ${JSON.stringify(proibido)} no diálogo (idioma ${idioma})`, `apenas rótulos do idioma ${idioma}`);
    }
  };
}

/** Abre Configurações (⌘,) e clica a aba da seção no fiel (CDP). @param {any} cdp @param {string} secao */
export async function abrirSecaoConfigFiel(cdp, secao) {
  await cdp.esperar('shell da fiel com Configurações', `!!document.querySelector('#settings-dialog')`, 45000);
  await atalhoFiel(cdp, {key: ',', code: 'Comma', metaKey: true, shiftKey: false});
  await cdp.esperar('Configurações aberta', `document.querySelector('#settings-dialog')?.open === true`, 20000);
  const seletor = `#settings-tabs button[data-sec="${secao}"]`;
  await cdp.esperar(`aba ${secao} na navegação`, `(() => { const b = document.querySelector(${JSON.stringify(seletor)}); return !!b && !!(b.offsetWidth || b.offsetHeight); })()`, 15000);
  await clicarSeletorFiel(cdp, seletor);
  await cdp.esperar(`seção ${secao} visível`, `(() => {
    const d = document.querySelector('#settings-dialog');
    const s = document.querySelector('#settings-sec-${secao}');
    return !!d && d.open === true && !!s && !s.hidden && !!(s.offsetWidth || s.offsetHeight);
  })()`, 20000);
}

const ESPERA_CONTEUDO_FIEL = Object.freeze({
  materias: `(() => {
    const i = document.querySelector('#cfg-courses input.cfg-name');
    return !!i && i.value === 'Estudo (B.1)' && !!(i.offsetWidth || i.offsetHeight);
  })()`,
  leitores: `(() => {
    const c = document.querySelector('#cfg-layout-count-1');
    const l = document.querySelector('#cfg-layout-label-1');
    return !!c && !!l && !!l.value && !!(l.offsetWidth || l.offsetHeight);
  })()`,
  abas: `(() => {
    const p = document.querySelector('#cfg-tabs-preview');
    return !!p && p.children.length > 0 && !!document.querySelector('#cfg-desk-notebookTab');
  })()`,
  mesa: `(() => {
    const t = document.querySelector('#cfg-title');
    const c = document.querySelector('#cfg-desk-calculator');
    return !!t && !!c && !!(t.offsetWidth || t.offsetHeight);
  })()`,
  avisos: `(() => {
    const u = document.querySelector('#ui-language');
    const t = document.querySelector('#theme-mode');
    const a = document.querySelector('#accent-mode');
    const n = document.querySelector('#notify-mode');
    return !!u && u.children.length > 0 && !!t && t.children.length > 0 && !!a && !!n && !!(a.offsetWidth || a.offsetHeight);
  })()`,
  pastas: `(() => {
    const v = document.querySelector('#cfg-vault');
    const o = document.querySelector('#cfg-opencode-providers');
    return !!v && !!o && !!(v.offsetWidth || v.offsetHeight) && !!(o.offsetWidth || o.offsetHeight);
  })()`,
});

/** Espera o conteúdo assíncrono da seção assentar na fiel. @param {any} cdp @param {string} secao */
export async function esperarConteudoConfigFiel(cdp, secao) {
  const expressao = ESPERA_CONTEUDO_FIEL[secao];
  if (!expressao) throw new Error(`esperarConteudoConfigFiel: secao=${JSON.stringify(secao)}; esperado uma de ${SECOES_CONFIG.join(', ')}`);
  await cdp.esperar(`conteúdo da seção ${secao} assentado`, expressao, 20000);
}

/** Painel de provedores do serve fake assentado (só Pastas): linhas e status como em opencode-apoio.mjs. @param {any} cdp */
export async function esperarProvedoresConfigFiel(cdp) {
  await cdp.esperar('painel de provedores do fake assentado', `(() => {
    const raiz = document.querySelector('#cfg-opencode-providers');
    if (!raiz) return false;
    const linhas = raiz.querySelectorAll('[role="list"] .op-provider');
    const status = raiz.querySelectorAll('.op-status');
    return linhas.length >= 2 && status.length >= 2 && [...status].every((el) => (el.textContent || '').includes('Não conectado'));
  })()`, 60000);
}

/** Bloco de modelos gratuitos repintado (só Pastas): sem chave salva no cofre isolado (paintFreeSettings, free-models.mjs:207-222). @param {any} cdp */
export async function esperarModelosGratisFiel(cdp) {
  await cdp.esperar('bloco de modelos gratuitos assentado', `(() => {
    const salvar = document.querySelector('#cfg-opencode-save');
    const remover = document.querySelector('#cfg-opencode-remove');
    const testar = document.querySelector('#cfg-opencode-test');
    const chave = document.querySelector('#cfg-opencode-key');
    return !!salvar && !salvar.hidden && !!chave && chave.type === 'password' && !!remover && remover.hidden && !!testar && testar.hidden;
  })()`, 20000);
}

/** Devolve o foco à busca do diálogo, como capturar-153-b6.mjs. @param {any} cdp */
export async function devolverFocoBuscaFiel(cdp) {
  await cdp.esperar('busca do diálogo visível', `(() => { const i = document.querySelector('#settings-dialog .settings-search input'); return !!i && !!(i.offsetWidth || i.offsetHeight); })()`, 10000);
  const resultado = await cdp.avaliar(`(() => {
    const i = document.querySelector('#settings-dialog .settings-search input');
    if (!i) return 'ausente';
    i.focus();
    return document.activeElement === i ? 'ok' : String(document.activeElement?.id || document.activeElement?.tagName || '');
  })()`);
  if (resultado !== 'ok') {
    throw new Error(`fiel: busca do diálogo (recebido: ${JSON.stringify(resultado)}; esperado: #settings-search com foco)`);
  }
}

/** Cria a definição da tela de Configurações para a seção/idioma.
 *  @param {{id: string, secao: string, nome: string, idioma?: 'pt'|'en', opcoesEstado?: Record<string, any>, localeSistema?: string}} tela */
export function criarTelaConfig({id, secao, nome, idioma = 'pt', opcoesEstado = {}, localeSistema = ''}) {
  if (!SECOES_CONFIG.includes(secao)) throw new Error(`criarTelaConfig: secao=${JSON.stringify(secao)}; esperado uma de ${SECOES_CONFIG.join(', ')}`);
  if (!ROTULOS_CONFIG[idioma]) throw new Error(`criarTelaConfig: idioma=${JSON.stringify(idioma)}; esperado "pt" ou "en"`);
  const fracoes = ['activate', 'cmd', '43', 'wait', '1800',
    'click', FRACAO_ABA_X, FRACAO_ABA[secao], 'wait', '1500',
    'click', FRACAO_BUSCA.x, FRACAO_BUSCA.y, 'wait', '800'];
  /** @type {Record<string, any>} */
  const definicao = {
    id,
    nome,
    estado: ESTADO_CONFIG,
    opcoesEstado: Object.freeze({bounds: JANELA_CONFIG, ...opcoesEstado}),
    escopo: escopoId('settings-dialog'),
    fiel: async ({cdp, aguardar}) => {
      await abrirSecaoConfigFiel(cdp, secao);
      await esperarConteudoConfigFiel(cdp, secao);
      if (secao === 'pastas') {
        await esperarProvedoresConfigFiel(cdp);
        await esperarModelosGratisFiel(cdp);
      }
      await devolverFocoBuscaFiel(cdp);
      await aguardar(800);
    },
    porte: {ops: fracoes},
    validar: validarConfig({id, secao, idioma}),
  };
  if (localeSistema) definicao.localeSistema = localeSistema;
  return definicao;
}
