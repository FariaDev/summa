// @ts-check
/* Apoio das telas do menu nativo da recaptura R5MENU sem semente B.7
   (menu-en e menu-pt, locale do sistema en-US e pt-BR): opções de semente
   (mesa-limpa + semUiLanguage + semRevisao, matéria sintética "Curso B11 R5",
   bounds 1191×763 -> janela 2382×1526, PDF outline sintético nas duas pontas),
   fluxo fiel/porte (idioma resolvido pelo processo, menu Estudar/Study aberto
   pela barra de menus via AX, fotos da faixa 1520×68 e do menu aberto
   1000×480) e validação do despejo estrutural no escopo do cabeçalho
   (<header>): rótulos do idioma esperado, sem Plano · agora/now, Caderno 1 e
   Simulado ... B.7. A semente mora no módulo travado
   (scripts/estado-travado/nucleo.mjs); aqui só se lê e se valida. */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';

import {gerarPdfComOutline} from '../gerar-pdf-outline-b11f15.mjs';
import {
  FAKE_OPENCODE_PADRAO, LOCAIS_PROCESSO, aguardar, ativarApp, gestos, moverPonteiroFora, regiaoPng,
} from '../par-estrutural.mjs';

export const NOME_CURSO_MENU = 'Curso B11 R5';
export const BOUNDS_MENU = Object.freeze({x: 69, y: 49, width: 1191, height: 763});
export const JANELA_MENU = Object.freeze({largura: 2382, altura: 1526});
export const FAIXA_MENU = Object.freeze({args: Object.freeze(['-R0,0,760,34']), largura: 1520, altura: 68});
export const MENU_ABERTO = Object.freeze({args: Object.freeze(['-R150,28,500,240']), largura: 1000, altura: 480});
export const TITULO_MENU = 'Estudar|Study';
export const CABECALHO = 'body>header:nth-of-type(1)';

/** Escopo do despejo estrutural: a barra do cabeçalho (menu Estudar/Study in-app,
 *  abas, Plano, Buscar ações e Configurações), sem o conteúdo do leitor/tutor. */
export const ESCOPO_CABECALHO = Object.freeze({
  descricao: 'header (barra do menu Estudar/Study, abas, Plano e busca)',
  achar(linhas) {
    const achados = (Array.isArray(linhas) ? linhas : []).filter((linha) => String(linha?.caminho || '') === CABECALHO);
    if (achados.length !== 1) {
      throw new Error(`escopo header: recebido ${achados.length} elemento(s) em ${CABECALHO}; esperado exatamente 1 (barra do cabeçalho da janela)`);
    }
    return CABECALHO;
  },
});

/** Rótulos esperados no cabeçalho e no menu nativo Estudar/Study por locale
 *  (catálogos 1.5.3 `src/locales/{en,pt-BR}.json`, conferidos com o porte). */
export const ROTULOS_MENU = Object.freeze({
  'en-US': Object.freeze({
    materias: 'Courses', livre: 'Explore', novaMateria: 'New course (opens Settings)',
    caderno: 'Notebook', cadernoAria: 'Open the Review notebook', livros: 'Books', plano: 'Plan', estudar: 'Study',
    buscaAria: 'Search actions', buscaTitulo: 'Search for an action by name', buscaTexto: 'Search…', configuracoes: 'Settings',
    itensMenu: Object.freeze(['Check Xournal++', 'Check GeoGebra', 'Toggle tutor', 'Stop']),
    proibidos: Object.freeze(['Matérias', 'Livre', 'Caderno', 'Livros', 'Plano', 'Estudar', 'Buscar ações', 'Buscar…',
      'Buscar uma ação pelo nome', 'Configurações', 'Nova matéria (abre as Configurações)']),
  }),
  'pt-BR': Object.freeze({
    materias: 'Matérias', livre: 'Livre', novaMateria: 'Nova matéria (abre as Configurações)',
    caderno: 'Caderno', cadernoAria: 'Abrir o Caderno de revisão', livros: 'Livros', plano: 'Plano', estudar: 'Estudar',
    buscaAria: 'Buscar ações', buscaTitulo: 'Buscar uma ação pelo nome', buscaTexto: 'Buscar…', configuracoes: 'Configurações',
    itensMenu: Object.freeze(['Conferir Xournal++', 'Conferir GeoGebra', 'Alternar tutor', 'Parar']),
    proibidos: Object.freeze(['Courses', 'Explore', 'Notebook', 'Books', 'Plan', 'Study', 'Search actions', 'Search…',
      'Search for an action by name', 'Settings', 'New course (opens Settings)']),
  }),
});

/** Semente do menu: mesa-limpa sem semente B.7 (sem revisão/agenda, plano limpo
 *  sem pendência e sem prova), virgem de idioma, matéria "Curso B11 R5", janela
 *  1191×763 em 69,49 e o mesmo PDF outline sintético nos dois layouts. */
export function opcoesEstadoMenu({lado, raiz}) {
  if (lado !== 'fiel' && lado !== 'porte') {
    throw new Error(`opcoesEstadoMenu: lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  }
  if (typeof raiz !== 'string' || raiz === '') {
    throw new Error(`opcoesEstadoMenu: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  }
  const pdfAula = lado === 'fiel'
    ? path.join(raiz, 'curso-b1', 'livro-outline.pdf')
    : path.join(raiz, 'curso-b1', 'material', 'livro-outline.pdf');
  mkdirSync(path.dirname(pdfAula), {recursive: true});
  writeFileSync(pdfAula, gerarPdfComOutline());
  const pdf = {path: pdfAula, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, cursoId: 'curso-b1'};
  return {
    semUiLanguage: true, semRevisao: true,
    /* Sem `study-stats.json` semeado o boot cria a loja (só `show`/batimento,
       1.5.3 desk/main.cjs:195,301) e a projeção pós-boot diverge do declarado;
       com a sessão já iniciada no instante congelado os dois lados regravam a
       loja sem mudar a projeção travada (mesmo recurso de tutor-apoio.mjs:38). */
    estudoStats: 'iniciado-congelado',
    nomeCurso: NOME_CURSO_MENU, pastaCurso: 'curso-b1', vaultPath: '', opencodePath: FAKE_OPENCODE_PADRAO,
    bounds: BOUNDS_MENU,
    extrasDesk: {chatWidth: 390, pdfSplit: 0.5, passivityNotice: true},
    extrasCurso: {pdfs: [pdf]},
    extrasEstado: {chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, pdfs: [pdf]},
  };
}

function textoDasLinhas(linhas) {
  return (Array.isArray(linhas) ? linhas : []).map((linha) => [
    linha?.texto, linha?.attrs?.title, linha?.attrs?.['aria-label'], linha?.attrs?.placeholder,
  ].filter((valor) => typeof valor === 'string' && valor !== '').join(' ')).join('\n');
}

const B7_PROIBIDOS = [
  {rotulo: 'gatilho do Plano com "agora"/"now"', re: /·\s*(?:agora|now)/},
  {rotulo: 'semente B.7', re: /B\.7/},
  {rotulo: 'nota do Plano B.7', re: /Plano sintético/},
  {rotulo: 'tarefa do Plano B.7', re: /Fazer o exercício 1\.2|Revisar limites e continuidade/},
  {rotulo: 'prova B.7', re: /Simulado sintético/},
];

/** Recusa qualquer marcador da semente B.7 no despejo completo (todas as linhas
 *  quando o runner fornece `contexto.todas`): Plano · agora/now, Caderno 1 /
 *  Notebook 1, Simulado ... B.7 e os textos do plano sintético antigo. */
export function validarSemMarcadoresB7(todas, tela, lado) {
  const linhas = Array.isArray(todas) ? todas : [];
  const texto = textoDasLinhas(linhas);
  for (const {rotulo, re} of B7_PROIBIDOS) {
    const achado = re.exec(texto);
    if (!achado) continue;
    throw new Error(`tela ${tela} (${lado}): recebido ${rotulo} ${JSON.stringify(achado[0])}; `
      + 'esperado estado sem semente B.7 (sem Plano · agora/now, Caderno 1/Notebook 1 nem Simulado ... B.7)');
  }
  const selo = linhas.find((linha) => linha?.attrs?.id === 'review-count');
  if (selo && String(selo.texto ?? '').trim() !== '0' && String(selo.texto ?? '').trim() !== '') {
    throw new Error(`tela ${tela} (${lado}): recebido selo do Caderno ${JSON.stringify(String(selo.texto ?? '').slice(0, 40))}; `
      + 'esperado Caderno sem contagem (sem Caderno 1/Notebook 1)');
  }
  const aba = linhas.find((linha) => linha?.attrs?.id === 'review-tab');
  const rotuloAba = String(aba?.attrs?.['aria-label'] ?? aba?.attrs?.title ?? '');
  if (/\d/.test(rotuloAba)) {
    throw new Error(`tela ${tela} (${lado}): recebido rotulo do Caderno ${JSON.stringify(rotuloAba)}; `
      + 'esperado sem contagem (Caderno 1/Notebook 1 ausente)');
  }
}

/** Valida o cabeçalho (despejo já recortado no escopo) no idioma do locale:
 *  abas, Plano, Estudar/Study, busca, Configurações e nome da matéria; depois
 *  recusa marcadores B.7 no despejo completo. */
export function validarMenu(locale, linhas, contexto = {}) {
  const info = LOCAIS_PROCESSO[locale];
  const rot = ROTULOS_MENU[locale];
  if (!info || !rot) throw new Error(`validarMenu: locale=${JSON.stringify(locale)}; esperado "en-US" ou "pt-BR"`);
  const tela = contexto?.tela ?? 'menu';
  const lado = contexto?.lado ?? '?';
  const lista = Array.isArray(linhas) ? linhas : [];
  if (!lista.length) {
    throw new Error(`tela ${tela} (${lado}): recebido despejo sem linhas no escopo ${CABECALHO}; esperado cabecalho da janela com o menu Estudar/Study`);
  }
  if (contexto?.locale !== undefined && !String(contexto.locale).toLowerCase().startsWith(info.prefixo)) {
    throw new Error(`tela ${tela} (${lado}): recebido locale ${JSON.stringify(contexto.locale)}; `
      + `esperado prefixo ${JSON.stringify(info.prefixo)} (idioma forcado por processo, semente virgem)`);
  }
  const porId = (id) => lista.find((linha) => linha?.attrs?.id === id) ?? null;
  const texto = (linha) => String(linha?.texto ?? '').trim();
  const sob = (linha) => lista.filter((l) => l?.caminho === linha.caminho || String(l?.caminho || '').startsWith(`${linha.caminho}>`));
  const textosSob = (linha) => sob(linha).map(texto).filter(Boolean);
  const exigirId = (id, esperado) => {
    const linha = porId(id);
    if (!linha) {
      throw new Error(`tela ${tela} (${lado}): recebido despejo sem #${id}; esperado ${esperado}`);
    }
    return linha;
  };
  const abas = exigirId('course-tabs', 'a barra de abas do cabecalho');
  if (abas.attrs?.['aria-label'] !== rot.materias) {
    throw new Error(`tela ${tela} (${lado}): recebido #course-tabs aria-label ${JSON.stringify(abas.attrs?.['aria-label'] ?? null)}; `
      + `esperado ${JSON.stringify(rot.materias)} no idioma ${locale}`);
  }
  const textosAbas = textosSob(abas);
  for (const esperado of [rot.livre, rot.caderno, 'GeoGebra', rot.livros, '+']) {
    if (!textosAbas.includes(esperado)) {
      throw new Error(`tela ${tela} (${lado}): recebido abas ${JSON.stringify(textosAbas.slice(0, 8))}; `
        + `esperado o rotulo ${JSON.stringify(esperado)} (idioma ${locale})`);
    }
  }
  const nova = exigirId('new-tab', 'o botao + do cabecalho');
  if (nova.attrs?.['aria-label'] !== rot.novaMateria || nova.attrs?.title !== rot.novaMateria) {
    throw new Error(`tela ${tela} (${lado}): recebido #new-tab ${JSON.stringify(nova.attrs ?? null)}; `
      + `esperado aria-label/title ${JSON.stringify(rot.novaMateria)} (idioma ${locale})`);
  }
  const caderno = exigirId('review-tab', 'a aba do Caderno/Notebook no cabecalho');
  if (texto(caderno) !== rot.caderno) {
    throw new Error(`tela ${tela} (${lado}): recebido aba do Caderno ${JSON.stringify(texto(caderno))}; `
      + `esperado ${JSON.stringify(rot.caderno)} (idioma ${locale})`);
  }
  if (caderno.attrs?.['aria-label'] !== rot.cadernoAria || caderno.attrs?.title !== rot.cadernoAria) {
    throw new Error(`tela ${tela} (${lado}): recebido rotulo do Caderno ${JSON.stringify(caderno.attrs?.['aria-label'] ?? null)}; `
      + `esperado ${JSON.stringify(rot.cadernoAria)} sem contagem (sem Caderno 1/Notebook 1; idioma ${locale})`);
  }
  const contagem = porId('review-count');
  if (contagem && texto(contagem) !== '' && texto(contagem) !== '0') {
    throw new Error(`tela ${tela} (${lado}): recebido selo do Caderno ${JSON.stringify(texto(contagem).slice(0, 40))}; `
      + 'esperado sem contagem (sem Caderno 1/Notebook 1)');
  }
  const livro = exigirId('livros-tab', 'a aba Livros/Books no cabecalho');
  if (!textosSob(livro).includes(rot.livros)) {
    throw new Error(`tela ${tela} (${lado}): recebido aba Livros ${JSON.stringify(textosSob(livro))}; `
      + `esperado o rotulo ${JSON.stringify(rot.livros)} (idioma ${locale})`);
  }
  const plano = exigirId('study-plan-menu', 'o gatilho do Plano no cabecalho');
  const textosPlano = textosSob(plano);
  if (!textosPlano.includes(rot.plano)) {
    throw new Error(`tela ${tela} (${lado}): recebido gatilho do Plano ${JSON.stringify(textosPlano)}; `
      + `esperado o rotulo ${JSON.stringify(rot.plano)} (idioma ${locale})`);
  }
  if (textosPlano.some((t) => t.startsWith('·'))) {
    throw new Error(`tela ${tela} (${lado}): recebido gatilho do Plano com "agora"/"now" ${JSON.stringify(textosPlano)}; `
      + `esperado so ${JSON.stringify(rot.plano)} (sem Plano · agora/now)`);
  }
  const estudar = exigirId('study-menu', 'o botao Estudar/Study no cabecalho');
  if (!textosSob(estudar).includes(rot.estudar)) {
    throw new Error(`tela ${tela} (${lado}): recebido menu Estudar/Study ${JSON.stringify(textosSob(estudar))}; `
      + `esperado o rotulo ${JSON.stringify(rot.estudar)} (idioma ${locale})`);
  }
  const busca = exigirId('palette-field', 'o campo Buscar acoes/Search actions no cabecalho');
  if (busca.attrs?.['aria-label'] !== rot.buscaAria || busca.attrs?.title !== rot.buscaTitulo) {
    throw new Error(`tela ${tela} (${lado}): recebido #palette-field ${JSON.stringify(busca.attrs ?? null)}; `
      + `esperado aria-label ${JSON.stringify(rot.buscaAria)} e title ${JSON.stringify(rot.buscaTitulo)} (idioma ${locale})`);
  }
  if (!textosSob(busca).includes(rot.buscaTexto)) {
    throw new Error(`tela ${tela} (${lado}): recebido campo de busca ${JSON.stringify(textosSob(busca))}; `
      + `esperado o texto ${JSON.stringify(rot.buscaTexto)} (idioma ${locale})`);
  }
  const config = exigirId('settings-trigger', 'o botao de Configuracoes/Settings no cabecalho');
  if (config.attrs?.['aria-label'] !== rot.configuracoes) {
    throw new Error(`tela ${tela} (${lado}): recebido #settings-trigger ${JSON.stringify(config.attrs ?? null)}; `
      + `esperado aria-label ${JSON.stringify(rot.configuracoes)} (idioma ${locale})`);
  }
  const rotuloCurso = porId('course-menu-label');
  const cursoNoLabel = rotuloCurso ? texto(rotuloCurso) : '';
  /* Em janela > 1100px com as abas cabendo na linha o header não recebe
     `tabs-compact`: o `#course-menu` fica `display:none` (1.5.3
     `desk/src/header.css:46-47`; `desk/src/header-tabs.mjs:138-146`) e o nome
     da matéria aparece na aba ativa de `#course-tabs`; em janela estreita o
     seletor `#course-menu-label` mostra o mesmo nome. Exige o nome num dos
     dois lugares, igual ao valor semeado. */
  const cursoNaAba = textosAbas.includes(NOME_CURSO_MENU);
  if (!rotuloCurso && !cursoNaAba) {
    throw new Error(`tela ${tela} (${lado}): recebido cabecalho sem o nome da materia ${JSON.stringify(NOME_CURSO_MENU)} `
      + `(sem #course-menu-label e sem aba com esse texto; abas ${JSON.stringify(textosAbas.slice(0, 8))}); `
      + `esperado o nome da materia no cabecalho (label compacto ou aba ativa; 1.5.3 desk/src/header-tabs.mjs:138-146)`);
  }
  const nomeCurso = rotuloCurso ? cursoNoLabel : NOME_CURSO_MENU;
  if (nomeCurso !== NOME_CURSO_MENU) {
    throw new Error(`tela ${tela} (${lado}): recebido nome da materia ${JSON.stringify(nomeCurso)}; `
      + `esperado ${JSON.stringify(NOME_CURSO_MENU)}`);
  }
  const valores = [];
  for (const linha of lista) {
    const proprio = texto(linha);
    if (proprio) valores.push(proprio);
    for (const campo of ['aria-label', 'title', 'placeholder']) {
      const valor = linha?.attrs?.[campo];
      if (typeof valor === 'string' && valor.trim() !== '') valores.push(valor.trim());
    }
  }
  for (const proibido of rot.proibidos) {
    if (!valores.includes(proibido)) continue;
    throw new Error(`tela ${tela} (${lado}): recebido rotulo em outro idioma ${JSON.stringify(proibido)}; `
      + `esperado apenas os rotulos de ${locale}`);
  }
  validarSemMarcadoresB7(contexto?.todas ?? lista, tela, lado);
}

/** Títulos dos itens do submenu a partir da saída do `gestos.swift clickmenu`. */
export function parseTitulosMenu(saida) {
  const texto = String(saida || '');
  const achado = /clickmenu\s+titulo=[^\n]*?\s+itens=([^\n]*)/.exec(texto);
  if (!achado) return [];
  return achado[1].split(',').map((titulo) => titulo.trim()).filter(Boolean);
}

/** Valida os itens do menu Estudar/Study no idioma do locale (ordem fiel). */
export function validarRotulosMenu(locale, titulos) {
  const rot = ROTULOS_MENU[locale];
  if (!rot) throw new Error(`validarRotulosMenu: locale=${JSON.stringify(locale)}; esperado "en-US" ou "pt-BR"`);
  const esperado = [...rot.itensMenu];
  const recebido = Array.isArray(titulos) ? titulos.map((titulo) => String(titulo).trim()).filter(Boolean) : [];
  if (JSON.stringify(recebido) !== JSON.stringify(esperado)) {
    throw new Error(`menu nativo (${locale}): recebido itens ${JSON.stringify(recebido)}; `
      + `esperado ${JSON.stringify(esperado)} (itens do menu Estudar/Study no idioma do sistema)`);
  }
}

/** Prova do idioma resolvido na fiel (CDP): navigator.language + languageGet. */
export function validarProvaIdioma(locale, prova) {
  const info = LOCAIS_PROCESSO[locale];
  if (!info) throw new Error(`validarProvaIdioma: locale=${JSON.stringify(locale)}; esperado "en-US" ou "pt-BR"`);
  const lang = String(prova?.navigatorLanguage ?? '');
  if (!lang.toLowerCase().startsWith(info.prefixo)) {
    throw new Error(`idioma da fiel (${locale}): recebido navigatorLanguage ${JSON.stringify(lang)}; `
      + `esperado prefixo ${JSON.stringify(info.prefixo)} (locale do sistema por -AppleLanguages + LANG, semente virgem)`);
  }
  const esperado = `{ui:${JSON.stringify(info.ui)}, tutor:"follow", chosen:false}`;
  const lg = prova?.languageGet;
  if (!lg || typeof lg !== 'object' || lg.ui !== info.ui || lg.tutor !== 'follow' || lg.chosen !== false) {
    throw new Error(`idioma da fiel (${locale}): recebido languageGet ${JSON.stringify(lg ?? null)}; esperado ${esperado}`);
  }
  return prova;
}

/** O estado do porte depois do boot continua virgem de idioma (uiLanguage vazio/ausente). */
export function validarIdiomaVirgemNoEstado(estado, lado = 'porte') {
  const salvo = estado?.uiLanguage;
  if (salvo !== undefined && salvo !== '') {
    throw new Error(`semente (${lado}): recebido uiLanguage ${JSON.stringify(salvo)}; `
      + 'esperado ausente/vazio (semente virgem de idioma, resolvido pelo locale do sistema)');
  }
}

/** Lê o estado.json da casca do porte (erro nomeado se ausente). */
export function lerEstadoDoPorte(casca) {
  const caminho = path.join(casca, 'estado.json');
  if (!existsSync(caminho)) {
    throw new Error(`porte: recebido ausente em ${caminho}; esperado estado.json da semente`);
  }
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

/** Espera o boot do porte publicar o menu sincronizado no desk.log (ativa o app
 *  a cada ~2 s: janela oculta estrangula o WKWebView, padrão do R5MENU). */
export async function esperarMenuNativoPorte({casca, pid, aguardar: esperar = aguardar, log = () => {}, ativar = ativarApp, limiteMs = 90000}) {
  const caminho = path.join(casca, 'desk.log');
  const inicio = Date.now();
  let voltas = 0;
  let texto = '';
  for (;;) {
    try { texto = readFileSync(caminho, 'utf8'); } catch { texto = ''; }
    if (/menuNativo[^\n]*sincronizado/.test(texto)) return texto;
    if (Date.now() - inicio >= limiteMs) {
      throw new Error(`desk.log sem menuNativo sincronizado em ${Math.round(limiteMs / 1000)}s `
        + `(recebido cauda: ${JSON.stringify(texto.slice(-600))}; esperado REAL desk.menuNativo sincronizado accelerators=...; casca ${JSON.stringify(casca)})`);
    }
    if (voltas % 4 === 0) {
      try { await ativar(pid); } catch (erro) { log(`ativar app na espera do menu falhou: ${String(erro?.message ?? erro)}`); }
    }
    voltas += 1;
    await esperar(500);
  }
}

function linhasChaveDeskLog(texto) {
  return String(texto || '').split('\n')
    .filter((linha) => linha.includes('menuNativo') || linha.includes('language') || linha.includes('configModo') || linha.includes('getConfig'));
}

/** Cria a definição de tela do menu nativo para um locale do sistema. */
export function criarTelaMenu({id, locale}) {
  const info = LOCAIS_PROCESSO[locale];
  if (!info) throw new Error(`criarTelaMenu: locale=${JSON.stringify(locale)}; esperado "en-US" ou "pt-BR"`);
  const via = `-AppleLanguages (${locale}) argv + LANG=${info.env}; semente virgem sem uiLanguage`;
  return {
    id,
    nome: `Menu nativo Estudar/Study aberto (locale do sistema ${locale}, sem semente B.7)`,
    estado: 'mesa-limpa',
    localeSistema: locale,
    marcador: NOME_CURSO_MENU,
    opcoesEstado: opcoesEstadoMenu,
    escopo: ESCOPO_CABECALHO,
    janela: JANELA_MENU,
    fiel: async ({cdp, filho, tema, aguardar: esperar = aguardar, saida, log = () => {}}) => {
      const provaJson = String(await cdp.avaliar(
        `(async () => JSON.stringify({navigatorLanguage: navigator.language,`
        + ` languageGet: window.desk ? await window.desk.languageGet() : null,`
        + ` titulo: document.title}))()`) || '');
      const prova = JSON.parse(provaJson);
      const caminhoProva = path.join(saida, `${id}-${tema}-fiel-idioma.json`);
      writeFileSync(caminhoProva, `${JSON.stringify({tema, locale, via, ...prova}, null, 1)}\n`);
      log(`IDIOMA-RESOLVIDO ${caminhoProva}: ${provaJson}`);
      validarProvaIdioma(locale, prova);
      const pid = filho.pid;
      await ativarApp(pid);
      await esperar(1200);
      await regiaoPng(FAIXA_MENU.args, path.join(saida, `${id}-${tema}-fiel-faixa.png`), FAIXA_MENU.largura, FAIXA_MENU.altura, `${id} ${tema} fiel faixa`);
      await ativarApp(pid);
      await esperar(1500);
      const ax = await gestos(pid, 'clickmenu', TITULO_MENU);
      log(`MENU-ABERTO ${id} ${tema} fiel: ${ax.trim()}`);
      writeFileSync(path.join(saida, `${id}-${tema}-fiel-menu-ax.txt`), ax);
      await esperar(900);
      await regiaoPng(MENU_ABERTO.args, path.join(saida, `${id}-${tema}-fiel-menu.png`), MENU_ABERTO.largura, MENU_ABERTO.altura, `${id} ${tema} fiel menu`);
      validarRotulosMenu(locale, parseTitulosMenu(ax));
      await gestos(pid, 'key', 'escape');
      await esperar(400);
    },
    porte: {
      ops: [],
      antes: async ({pid, casca, tema, aguardar: esperar = aguardar, saida, log = () => {}}) => {
        const texto = await esperarMenuNativoPorte({casca, pid, aguardar: esperar, log});
        if (texto.includes('?lang=')) {
          throw new Error(`porte (${id} ${tema}): recebido "?lang=" no desk.log; esperado semente virgem sem ?lang= (idioma resolvido pelo locale do sistema)`);
        }
        validarIdiomaVirgemNoEstado(lerEstadoDoPorte(casca));
        const linhas = linhasChaveDeskLog(texto);
        log(`BOOT desk.log linhas-chave:\n${linhas.slice(-12).join('\n')}`);
        writeFileSync(path.join(saida, `${id}-${tema}-porte-desklog.txt`), `tema=${tema} locale=${locale} via=${via}\n${linhas.slice(-12).join('\n')}\n`);
      },
      depois: async ({pid, tema, aguardar: esperar = aguardar, saida, log = () => {}}) => {
        await ativarApp(pid);
        await esperar(1200);
        await regiaoPng(FAIXA_MENU.args, path.join(saida, `${id}-${tema}-porte-faixa.png`), FAIXA_MENU.largura, FAIXA_MENU.altura, `${id} ${tema} porte faixa`);
        await ativarApp(pid);
        await esperar(1500);
        const ax = await gestos(pid, 'clickmenu', TITULO_MENU);
        log(`MENU-ABERTO ${id} ${tema} porte: ${ax.trim()}`);
        writeFileSync(path.join(saida, `${id}-${tema}-porte-menu-ax.txt`), ax);
        await esperar(900);
        await regiaoPng(MENU_ABERTO.args, path.join(saida, `${id}-${tema}-porte-menu.png`), MENU_ABERTO.largura, MENU_ABERTO.altura, `${id} ${tema} porte menu`);
        validarRotulosMenu(locale, parseTitulosMenu(ax));
        await gestos(pid, 'key', 'escape');
        await esperar(400);
        await moverPonteiroFora(pid, 800).catch((erro) => log(`mover ponteiro fora falhou: ${String(erro?.message ?? erro)}`));
      },
    },
    validar(linhas, contexto = {}) {
      validarMenu(locale, linhas, {...contexto, tela: id});
    },
  };
}
