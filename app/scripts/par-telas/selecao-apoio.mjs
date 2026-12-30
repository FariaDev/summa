// @ts-check
/* Apoio da frente de seleção/Citar/⌘⇧N/Salvar/reabrir (B.11 seleção e tinta):
   seed travado sem B.7 (mesa-limpa + PDF outline + pdf-notes vazio), os sete
   tempos/fotos do par fiel 1.5.3 × porte Tauri nos dois temas (28) e os
   validadores de cada estado reusados por `capturar-153-b11sel.mjs` e
   `provar-tauri-b11sel.mjs`. Não abre app, não toca no shim e não escreve
   estado (o montarEstadoTravado do módulo travado é quem grava). Citações
   1.5.3: reader-selection.mjs:14-37 (snapshot), chat-quote.mjs:64-71
   (pdfQuote), :148-186 (insertQuote), pdf-notes.mjs:470-507 (openPdfNotes),
   :537-544 (⌘⇧N), :601-633 (guarda de seleção). */
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';

import {INSTANTE_CONGELADO_MS, diaCongelado} from '../semente-estado-travado.mjs';

export const TEXTO_OBSERVACAO = 'rever o teorema desta pagina';
export const TEXTO_ORIGEM = '(livro-outline.pdf, p. 1)';
export const INICIO_TRECHO_SELECAO = 'Capitulo 1 Fundamentos';
export const TEXTO_PDF_SELECAO = 'Capitulo 1 Fundamentos - pagina fisica 1';
export const CURSO_SELECAO = 'curso-b1';
export const NOME_CURSO_SELECAO = 'Curso B11 Sel';
export const LIMITES_SELECAO = Object.freeze({x: 69, y: 49, width: 1191, height: 763});
export const PDF_NOTAS_SELECAO = '{"curso-b1": []}\n';
export const MARCAS_B7 = Object.freeze(['Plano · agora', 'Caderno 1', 'Simulado']);
export const ESTADOS_SELECAO = Object.freeze(['antes', 'selecao', 'citar', 'enviado', 'tinta-dialogo', 'tinta-salva', 'tinta-reaberta']);

const PREFIXO_FOTO = Object.freeze({fiel: '153', porte: 'tauri'});

/** Caminho da cópia fiel 1.5.3: env SUMMA153_REF_DESK ou o padrão do roteiro.
 *  @param {string | undefined} valor @param {string} [padrao] */
export function resolverFonteRef(valor, padrao = '/tmp/summa-nativo-ref/desk') {
  return valor || padrao;
}

/** Bundle do porte: env SUMMA_PORTE_BIN aceita o Summa.app ou o executável
 *  dentro dele; sem env, o bundle padrão do cache.
 *  @param {string | undefined} valor @param {string} [home] */
export function resolverAppOrigemPorte(valor, home = '') {
  const padrao = path.join(home, 'Library/Caches/summa-nativo/target-tauri/release/bundle/macos', 'Summa.app');
  if (typeof valor !== 'string' || valor.trim() === '') return padrao;
  const caminho = path.resolve(valor.trim());
  let atual = caminho;
  for (;;) {
    if (atual.endsWith('.app')) return atual;
    const pai = path.dirname(atual);
    if (pai === atual) break;
    atual = pai;
  }
  return caminho;
}

/** Caminho do PDF sintético com outline no mesmo relativo dos dois lados
 *  (`curso-b1/material/livro-outline.pdf`): a varredura recursiva da fiel 1.5.3
 *  (`courses.cjs`/`scanFiles`) e a do porte (`casca_listar_pdfs`) aceitam a
 *  subpasta, e o sufixo relativo (42 chars com " (p. 1)") cobre os últimos 40
 *  chars do `[Contexto da Mesa]` mesmo com raízes `runtime/` × `casca/`. */
export function caminhoPdfSelecao({lado, raiz}) {
  if (lado !== 'fiel' && lado !== 'porte') throw new Error(`caminhoPdfSelecao: lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  if (typeof raiz !== 'string' || raiz === '') throw new Error(`caminhoPdfSelecao: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  const rel = 'curso-b1/material/livro-outline.pdf';
  return path.join(raiz, ...rel.split('/'));
}

/** Opções do preset `mesa-limpa` para a frente de seleção: sem B.7 visível
 *  (tarefa marcada sem texto, revisão futura, sem prova, pdf-notes vazio),
 *  tema e instante passados ao módulo travado. */
export function opcoesEstadoSelecao({lado, raiz, tema = 'claro', instanteMs = INSTANTE_CONGELADO_MS, opencodePath = ''} = {}) {
  if (lado !== 'fiel' && lado !== 'porte') throw new Error(`opcoesEstadoSelecao: lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  if (typeof raiz !== 'string' || raiz === '') throw new Error(`opcoesEstadoSelecao: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  const temaFinal = tema === 'escuro' ? 'escuro' : 'claro';
  const pdfAula = caminhoPdfSelecao({lado, raiz});
  const dadosPdf = {path: pdfAula, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, cursoId: CURSO_SELECAO};
  const base = {
    lado, raiz, tema: temaFinal, instanteMs, nomeCurso: NOME_CURSO_SELECAO, pastaCurso: CURSO_SELECAO,
    opencodePath, bounds: {...LIMITES_SELECAO}, pdfNotes: PDF_NOTAS_SELECAO, estudoStats: 'iniciado-congelado',
  };
  if (lado === 'fiel') {
    return {
      ...base, vaultPath: '',
      extrasDesk: {chatWidth: 390, pdfSplit: 0.5, passivityNotice: true},
      extrasCurso: {pdfs: [dadosPdf]},
      extrasEstado: {chatWidth: 390, pdfSplit: 0.5, passivityNotice: true},
    };
  }
  return {...base, cursoId: CURSO_SELECAO, extrasEstado: {passivityNotice: true, pdfs: [dadosPdf]}};
}

/** X CSS de início do arrasto da linha do título: entra pela metade esquerda
 *  com 1 px de folga, antes do meio do "C" — as duas capturas reais da 1.5.3
 *  (x=256/w=369 fiel, x=255/w=368 porte) começavam em 73/72 e um começo
 *  depois do "C" perdia a primeira letra do trecho. Piso de 5 px do viewport
 *  para o gesto nunca cair na borda. @param {{x: number, w: number}} linha */
export function calcularInicioArrastoSelecao(linha) {
  if (!linha || typeof linha !== 'object' || !Number.isFinite(Number(linha.x)) || !Number.isFinite(Number(linha.w))) {
    throw new Error(`calcularInicioArrastoSelecao: linha=${JSON.stringify(linha)}; esperado {x,w} numéricos`);
  }
  return Math.max(5, Math.round(Number(linha.x) - Number(linha.w) / 2) + 1);
}

/** Nome da foto de um tempo do par (7 por lado/tema; 28 no total). */
export function nomeFotoSelecao(lado, tema, estado) {
  if (!PREFIXO_FOTO[lado]) throw new Error(`nomeFotoSelecao: lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  if (tema !== 'claro' && tema !== 'escuro') throw new Error(`nomeFotoSelecao: tema=${JSON.stringify(tema)}; esperado 'claro' ou 'escuro'`);
  if (!ESTADOS_SELECAO.includes(estado)) throw new Error(`nomeFotoSelecao: estado=${JSON.stringify(estado)}; esperado um de ${ESTADOS_SELECAO.join(', ')}`);
  return `${PREFIXO_FOTO[lado]}-${tema}-${estado}.png`;
}

/** As sete fotos de um lado num tema, na ordem dos tempos. */
export function fotosSelecao(lado, tema) {
  return ESTADOS_SELECAO.map((estado) => nomeFotoSelecao(lado, tema, estado));
}

function erro(tela, lado, recebido, esperado) {
  return new Error(`tela ${tela} (${lado}): recebido ${JSON.stringify(recebido)}; esperado ${esperado}`);
}

function resumo(valor, limite = 180) {
  const texto = typeof valor === 'string' ? valor : JSON.stringify(valor);
  return String(texto ?? 'null').replace(/\s+/g, ' ').slice(0, limite);
}

function ehRetangulo(valor) {
  if (!valor || typeof valor !== 'object') return false;
  return ['x', 'y', 'w', 'h'].every((chave) => Number.isFinite(Number(valor[chave]))) && Number(valor.w) > 0 && Number(valor.h) > 0;
}

function iguais(a, b) {
  if (!a || typeof a !== 'object') return false;
  return Object.keys(b).every((chave) => a[chave] === b[chave]);
}

function lerJson(raiz, rel, lado) {
  const caminho = path.join(raiz, ...rel.split('/'));
  if (!existsSync(caminho)) throw erro('seed-selecao', lado, `arquivo ausente ${rel}`, 'arquivo presente na semente');
  try {
    return JSON.parse(readFileSync(caminho, 'utf8'));
  } catch {
    throw erro('seed-selecao', lado, `arquivo ilegível ${rel}`, 'JSON válido na semente');
  }
}

/** Confere o seed montado do lado (fiel×porte): tema/idioma/limites coerentes,
 *  instante congelado igual à sessão, plano sem tarefa pendente (sem
 *  "Plano · agora") e sem prova ("Simulado"), revisão futura (sem "Caderno 1")
 *  e pdf-notes vazio. @param {{lado: 'fiel'|'porte', raiz: string, tema: 'claro'|'escuro', instanteMs: number, pdfText?: string}} opcoes */
export function validarEstadoSelecao({lado, raiz, tema, instanteMs, pdfText = ''}) {
  if (lado !== 'fiel' && lado !== 'porte') throw erro('seed-selecao', '?', `lado=${JSON.stringify(lado)}`, "'fiel' ou 'porte'");
  if (tema !== 'claro' && tema !== 'escuro') throw erro('seed-selecao', lado, `tema=${JSON.stringify(tema)}`, "'claro' ou 'escuro'");
  if (!Number.isFinite(Number(instanteMs)) || Number(instanteMs) <= 0) throw erro('seed-selecao', lado, `instanteMs=${JSON.stringify(instanteMs)}`, 'instante congelado em ms');
  const principal = lerJson(raiz, lado === 'fiel' ? 'desk.json' : 'estado.json', lado);
  const config = lerJson(raiz, 'config.json', lado);
  const esperadoTema = tema === 'escuro' ? 'dark' : 'light';
  if (principal.theme !== esperadoTema) throw erro('seed-selecao', lado, `theme=${JSON.stringify(principal.theme)}`, `theme=${JSON.stringify(esperadoTema)} (tema ${tema})`);
  if (principal.uiLanguage !== 'pt-BR') throw erro('seed-selecao', lado, `uiLanguage=${JSON.stringify(principal.uiLanguage)}`, 'uiLanguage="pt-BR"');
  if (!config?.courses?.[0] || config.courses[0].id !== CURSO_SELECAO || config.courses[0].name !== NOME_CURSO_SELECAO) {
    throw erro('seed-selecao', lado, resumo(config?.courses?.[0] ?? null), `curso ${CURSO_SELECAO} "${NOME_CURSO_SELECAO}"`);
  }
  const limites = lado === 'fiel' ? principal.bounds : lerJson(raiz, 'janela-limites.json', lado);
  if (!iguais(limites, LIMITES_SELECAO)) throw erro('seed-selecao', lado, resumo(limites), `bounds ${JSON.stringify(LIMITES_SELECAO)}`);
  const plano = principal.studyPlan;
  const tarefas = Array.isArray(plano?.tasks) ? plano.tasks : [];
  const pendente = tarefas.find((tarefa) => tarefa?.done !== true && String(tarefa?.text ?? '').trim() !== '');
  if (pendente) throw erro('seed-selecao', lado, resumo(pendente), 'nenhuma tarefa não marcada com texto (sem "Plano · agora")');
  const provas = Array.isArray(plano?.exams) ? plano.exams : [];
  if (provas.length) throw erro('seed-selecao', lado, resumo(provas), 'nenhuma prova no Plano (sem "Simulado" B.7)');
  const dirEstudo = lado === 'fiel' ? '' : 'estudo/';
  const review = lerJson(raiz, `${dirEstudo}review.json`, lado);
  const agenda = lerJson(raiz, `${dirEstudo}review-schedule.json`, lado);
  const notas = lerJson(raiz, `${dirEstudo}pdf-notes.json`, lado);
  for (const [nome, valor] of [['desk/estado', principal], ['config', config], ['review', review], ['review-schedule', agenda], ['pdf-notes', notas]]) {
    const texto = JSON.stringify(valor);
    for (const marca of MARCAS_B7) {
      if (texto.includes(marca)) throw erro('seed-selecao', lado, `${nome} contém ${JSON.stringify(marca)}`, `sem ${JSON.stringify(marca)} na semente`);
    }
  }
  const itens = agenda?.courses?.[CURSO_SELECAO]?.items;
  if (!Array.isArray(itens)) throw erro('seed-selecao', lado, resumo(agenda ?? null), `agenda com courses.${CURSO_SELECAO}.items`);
  const hoje = diaCongelado(Number(instanteMs));
  const vencendo = itens.filter((item) => Number(item?.due) <= hoje).length;
  if (vencendo > 0) throw erro('seed-selecao', lado, `${vencendo} revisão(ões) vencendo hoje (hoje=${hoje}; due=${resumo(itens.map((item) => item?.due))})`, 'zero revisões vencendo hoje (sem "Caderno 1")');
  if (JSON.stringify(notas) !== JSON.stringify({[CURSO_SELECAO]: []})) throw erro('seed-selecao', lado, resumo(notas), `pdf-notes.json vazio ${JSON.stringify({[CURSO_SELECAO]: []})}`);
  const pdfRef = lado === 'fiel' ? principal?.courseStates?.[CURSO_SELECAO]?.pdfs?.[0] : principal?.pdfs?.[0];
  const pdfPath = pdfRef?.path;
  if (typeof pdfPath !== 'string' || pdfPath === '' || path.basename(pdfPath) !== 'livro-outline.pdf' || !existsSync(pdfPath)) {
    throw erro('seed-selecao', lado, resumo(pdfRef ?? null), 'PDF sintético livro-outline.pdf aberto na semente');
  }
  if (typeof pdfText === 'string' && pdfText !== '') {
    if (!pdfText.includes(TEXTO_PDF_SELECAO)) throw erro('seed-selecao', lado, resumo(pdfText, 120), `linha sintética "${TEXTO_PDF_SELECAO}" no PDF`);
    for (const marca of MARCAS_B7) {
      if (pdfText.includes(marca)) throw erro('seed-selecao', lado, `PDF contém ${JSON.stringify(marca)}`, `sem ${JSON.stringify(marca)} no PDF`);
    }
  }
  const caminhoSessao = principal?.session;
  if (typeof caminhoSessao !== 'string' || caminhoSessao === '' || !existsSync(caminhoSessao)) {
    throw erro('seed-selecao', lado, resumo(caminhoSessao ?? null), 'descritor da sessão na semente');
  }
  let sessao;
  try { sessao = JSON.parse(readFileSync(caminhoSessao, 'utf8')); } catch { sessao = null; }
  if (!sessao || sessao.started !== Number(instanteMs)) {
    throw erro('seed-selecao', lado, `started=${JSON.stringify(sessao?.started ?? null)}`, `started=${Number(instanteMs)} (instante congelado do seed)`);
  }
  if (lado === 'porte') {
    const loja = lerJson(raiz, 'estudo/tutor-sessoes.json', lado);
    const primeira = loja?.sessions?.[0];
    if (!primeira || primeira.started !== Number(instanteMs)) {
      throw erro('seed-selecao', lado, `tutor-sessoes started=${JSON.stringify(primeira?.started ?? null)}`, `started=${Number(instanteMs)} (instante congelado do seed)`);
    }
  }
  return {ok: true, lado, tema, hoje, revisoesVencendo: vencendo, tarefas: tarefas.length, pdf: pdfPath};
}

/** Estado antes do gesto: leitor pronto (linha e zoom), sem seleção, sem
 *  "Plano · agora"/"Caderno 1"/"Simulado" quando o lado expõe o cabeçalho. */
export function validarSelecaoAntes(estado, contexto = {}) {
  const lado = contexto.lado ?? '?';
  if (!estado || typeof estado !== 'object' || Array.isArray(estado)) throw erro('selecao-antes', lado, estado ?? null, 'objeto do estado antes da seleção');
  const linha = estado.linha;
  if (!linha || typeof linha !== 'object' || !['x', 'y'].every((chave) => Number.isFinite(Number(linha[chave])))
    || !['w', 'h'].every((chave) => Number.isFinite(Number(linha[chave])) && Number(linha[chave]) > 0)) {
    throw erro('selecao-antes', lado, resumo(linha ?? null), 'linha do leitor {x,y,w,h} com w>0 e h>0');
  }
  if (typeof estado.zoom !== 'string' || estado.zoom.trim() === '') throw erro('selecao-antes', lado, resumo(estado.zoom ?? null), 'zoom do leitor preenchido');
  if (estado.canvas !== undefined && estado.canvas !== true) throw erro('selecao-antes', lado, resumo(estado.canvas), 'canvas do leitor renderizado');
  if (estado.selecao !== undefined && String(estado.selecao).trim() !== '') throw erro('selecao-antes', lado, resumo(estado.selecao), 'nenhuma seleção antes do arrasto');
  if (estado.botao !== undefined && estado.botao) throw erro('selecao-antes', lado, resumo(estado.botao), 'botão "Citar" oculto antes do arrasto');
  if (estado.dialogoAberto !== undefined && estado.dialogoAberto !== false) throw erro('selecao-antes', lado, resumo(estado.dialogoAberto), 'diálogo de anotações fechado');
  if (estado.planoAgora !== undefined && String(estado.planoAgora).trim() !== '') throw erro('selecao-antes', lado, resumo(estado.planoAgora), 'sem "Plano · agora" (semente sem B.7)');
  if (estado.cadernoTemItens !== undefined && estado.cadernoTemItens !== false) {
    throw erro('selecao-antes', lado, resumo({temItens: estado.cadernoTemItens, contagem: estado.cadernoContagem ?? null}), 'selo "Caderno 1" ausente (semente sem B.7)');
  }
  if (estado.cadernoContagem !== undefined && !['', '0'].includes(String(estado.cadernoContagem).trim())) {
    throw erro('selecao-antes', lado, resumo(estado.cadernoContagem), 'contagem 0 no Caderno (sem "Caderno 1")');
  }
  if (estado.simuladoNoPlano !== undefined && estado.simuladoNoPlano !== false) {
    throw erro('selecao-antes', lado, resumo(estado.simuladoNoPlano), 'sem "Simulado" B.7 no Plano');
  }
  return true;
}

/** Seleção ativa com o botão "Citar" visível sobre o trecho. */
export function validarSelecao(estado, contexto = {}) {
  const lado = contexto.lado ?? '?';
  const selecao = String(estado?.selecao ?? '').replace(/\s+/g, ' ').trim();
  if (!selecao.startsWith(INICIO_TRECHO_SELECAO)) {
    throw erro('selecao', lado, resumo(estado?.selecao ?? null), `seleção começando em "${INICIO_TRECHO_SELECAO}" no leitor (o "C" inicial incluído)`);
  }
  if (!ehRetangulo(estado?.botao)) throw erro('selecao', lado, resumo(estado?.botao ?? null), 'botão "Citar" visível {x,y,w,h}');
  if (estado?.draft !== undefined && String(estado.draft).includes(TEXTO_ORIGEM)) {
    throw erro('selecao', lado, resumo(estado.draft), 'rascunho ainda sem a origem citada');
  }
  return true;
}

/** Rascunho do composer com o trecho citado em linhas "> " e a origem. */
export function validarCitar(estado, contexto = {}) {
  const lado = contexto.lado ?? '?';
  const draft = String(estado?.draft ?? '');
  if (!draft.includes(`> ${INICIO_TRECHO_SELECAO}`)) {
    throw erro('citar', lado, resumo(draft), `rascunho com o trecho "> ${INICIO_TRECHO_SELECAO}" (o "C" inicial incluído)`);
  }
  if (!/> /.test(draft)) throw erro('citar', lado, resumo(draft), 'linhas citadas com prefixo "> "');
  if (!draft.includes(`> ${TEXTO_ORIGEM}`)) throw erro('citar', lado, resumo(draft), `origem citada "> ${TEXTO_ORIGEM}"`);
  if (estado?.enviar !== undefined && !ehRetangulo(estado.enviar)) throw erro('citar', lado, resumo(estado.enviar), 'botão Enviar {x,y,w,h}');
  if (estado?.bolhas !== undefined && (!Array.isArray(estado.bolhas) || estado.bolhas.length !== 0)) {
    throw erro('citar', lado, resumo(estado.bolhas), 'nenhuma bolha enviada ainda (só rascunho)');
  }
  return true;
}

/** Envio: bolha do usuário com o trecho e a origem. */
export function validarEnviado(estado, contexto = {}) {
  const lado = contexto.lado ?? '?';
  const texto = typeof estado?.bolha === 'string' ? estado.bolha : Array.isArray(estado?.bolhas) ? estado.bolhas.join(' ') : '';
  if (!texto.includes(INICIO_TRECHO_SELECAO)) {
    throw erro('enviado', lado, resumo(texto), `bolha do usuário com o trecho "${INICIO_TRECHO_SELECAO}" (o "C" inicial incluído)`);
  }
  if (!texto.includes(TEXTO_ORIGEM)) throw erro('enviado', lado, resumo(texto), `bolha do usuário com "${TEXTO_ORIGEM}"`);
  return true;
}

/** Diálogo "Anotações do material" aberto com o trecho preenchido, campo e Salvar. */
export function validarDialogoNotas(estado, contexto = {}) {
  const lado = contexto.lado ?? '?';
  if (estado?.dialogoAberto !== undefined && estado.dialogoAberto !== true) throw erro('tinta-dialogo', lado, resumo(estado.dialogoAberto), 'diálogo "Anotações do material" aberto');
  const quote = String(estado?.quote ?? estado?.dialogoQuote ?? '').replace(/\s+/g, ' ').trim();
  if (!quote.startsWith(INICIO_TRECHO_SELECAO)) {
    throw erro('tinta-dialogo', lado, resumo(quote || null), `diálogo aberto com o trecho selecionado "${INICIO_TRECHO_SELECAO}" (o "C" inicial incluído)`);
  }
  const nota = estado?.nota ?? estado?.notaRect;
  if (!ehRetangulo(nota)) throw erro('tinta-dialogo', lado, resumo(nota ?? null), 'campo da observação visível {x,y,w,h}');
  const salvar = estado?.salvar ?? estado?.salvarRect;
  if (!ehRetangulo(salvar)) throw erro('tinta-dialogo', lado, resumo(salvar ?? null), 'botão Salvar visível {x,y,w,h}');
  const itens = Array.isArray(estado?.itens) ? estado.itens : [];
  if (itens.some((item) => String(item).includes(TEXTO_OBSERVACAO))) {
    throw erro('tinta-dialogo', lado, resumo(itens), 'lista ainda sem a observação digitada');
  }
  return true;
}

function validarCartao(tela, estado, contexto) {
  const lado = contexto?.lado ?? '?';
  if (tela === 'tinta-reaberta' && estado?.dialogoAberto !== undefined && estado.dialogoAberto !== true) {
    throw erro(tela, lado, resumo(estado.dialogoAberto), 'diálogo de anotações aberto após reabrir');
  }
  const itens = Array.isArray(estado?.itens) ? estado.itens.map(String) : null;
  if (!itens || !itens.length) throw erro(tela, lado, resumo(estado?.itens ?? null), 'lista de anotações com o cartão salvo');
  const cartao = itens.find((item) => item.includes(TEXTO_OBSERVACAO));
  if (!cartao) throw erro(tela, lado, resumo(itens), `cartão com a observação "${TEXTO_OBSERVACAO}"`);
  if (!cartao.includes(INICIO_TRECHO_SELECAO)) {
    throw erro(tela, lado, resumo(cartao), `cartão com o trecho citado "${INICIO_TRECHO_SELECAO}" (o "C" inicial incluído)`);
  }
  if (!cartao.includes('p. 1')) throw erro(tela, lado, resumo(cartao), 'cartão com a página "p. 1"');
  if (!cartao.includes('livro-outline.pdf')) throw erro(tela, lado, resumo(cartao), 'cartão com o material "livro-outline.pdf"');
  return true;
}

/** Anotação salva (lista do diálogo com observação, trecho, página e material). */
export function validarTintaSalva(estado, contexto = {}) {
  return validarCartao('tinta-salva', estado, contexto);
}

/** Anotação intacta na lista depois de matar o processo e reabrir o runtime. */
export function validarTintaReaberta(estado, contexto = {}) {
  return validarCartao('tinta-reaberta', estado, contexto);
}

/** Lê o `relogioProva` do desk.log (linha JSON com aspas escapadas ou texto). */
export function estadoRelogioProvaNoLog(texto, instanteMs) {
  const achados = [...String(texto || '').matchAll(/relogioProva[^\n]*?congelado=([A-Za-z0-9]+)/gi)];
  const valores = achados.map((achado) => achado[1]);
  const congelado = valores.length ? valores.at(-1) : null;
  return {encontrado: valores.length > 0, congelado, ok: congelado === String(instanteMs)};
}

/** Exige o relógio congelado da prova no porte: build local com a meta-feature
 *  `prova-harness` (a leaf `prova-relogio` serve só a recorte estreito) e
 *  `SUMMA_NATIVO_RELOGIO_PROVA` no mesmo instante do seed. */
export function validarRelogioProvaCongelado(texto, instanteMs, contexto = {}) {
  const lado = contexto.lado ?? 'porte';
  const achado = estadoRelogioProvaNoLog(texto, instanteMs);
  if (!achado.encontrado) {
    throw erro('relogio-prova', lado, 'linha relogioProva ausente no desk.log', `relogioProva "congelado=${instanteMs}" (build de prova local com SUMMA_TAURI_FEATURES=prova-harness)`);
  }
  if (!achado.ok) {
    throw erro('relogio-prova', lado, `congelado=${achado.congelado}`, `congelado=${instanteMs} (build de prova local com SUMMA_TAURI_FEATURES=prova-harness; inativo = feature ausente)`);
  }
  return {ok: true, congelado: achado.congelado};
}

/** Congela `Date.now`, `new Date()` sem argumento e `Date()` sem `new` no alvo,
 *  como `casca-real/relogio-prova-renderer.mjs` (argumentos explícitos,
 *  `parse`/`UTC` e `instanceof Date` seguem reais). @param {number} instanteMs @param {any} [alvo] */
export function congelarRelogioEm(instanteMs, alvo = globalThis) {
  const DataReal = alvo.Date;
  const agoraCongelado = () => instanteMs;
  const DataCongelada = new Proxy(DataReal, {
    construct(Alvo, args, novoAlvo) {
      return Reflect.construct(Alvo, args.length === 0 ? [instanteMs] : args, novoAlvo);
    },
    apply() {
      return new DataReal(instanteMs).toString();
    },
    get(Alvo, prop) {
      if (prop === 'now') return agoraCongelado;
      return Reflect.get(Alvo, prop, Alvo);
    },
  });
  alvo.Date = DataCongelada;
  return () => { alvo.Date = DataReal; };
}

/** Expressão CDP que aplica o relógio congelado no renderer da fiel e devolve
 *  `{now, newDate}` para conferência. @param {number} instanteMs */
export function expressaoCongelarRelogio(instanteMs) {
  if (!Number.isFinite(Number(instanteMs)) || Number(instanteMs) <= 0) {
    throw new Error(`expressaoCongelarRelogio: instanteMs=${JSON.stringify(instanteMs)}; esperado instante congelado em ms`);
  }
  const ms = Number(instanteMs);
  return `(() => {
    (${congelarRelogioEm.toString()})(${ms}, globalThis);
    return {now: Date.now(), newDate: new Date().getTime()};
  })()`;
}

/** Expressão de leitura do DOM da fiel usada pelos gestos e validadores da seleção. */
export const EXPRESSAO_ESTADO_FIEL = `(() => {
  const ret = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
    return r.width > 0 ? {x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2),
      w: Math.round(r.width), h: Math.round(r.height)} : null; };
  const painel = [...document.querySelectorAll('.pdf-panel')]
    .find((p) => p.querySelector('.pdf-select')?.value?.includes('livro-outline.pdf'))
    || document.querySelector('.pdf-panel');
  const spans = [...(painel?.querySelectorAll('.pdf-page .textLayer span') ?? [])]
    .filter((s) => s.getBoundingClientRect().width > 0);
  let linha = null;
  if (spans.length) {
    const r0 = spans[0].getBoundingClientRect();
    const uniao = spans.filter((s) => Math.abs(s.getBoundingClientRect().y - r0.y) < 4)
      .reduce((acc, s) => { const r = s.getBoundingClientRect();
        return {left: Math.min(acc.left, r.left), top: Math.min(acc.top, r.top),
          right: Math.max(acc.right, r.right), bottom: Math.max(acc.bottom, r.bottom)}; },
        {left: r0.left, top: r0.top, right: r0.right, bottom: r0.bottom});
    linha = {x: Math.round((uniao.left + uniao.right) / 2), y: Math.round((uniao.top + uniao.bottom) / 2),
      w: Math.round(uniao.right - uniao.left), h: Math.round(uniao.bottom - uniao.top)};
  }
  const botao = document.querySelector('#quote-btn');
  const dialogo = document.querySelector('#study-notes-dialog');
  return {
    canvas: !!painel?.querySelector('.pdf-page canvas'),
    foco: document.hasFocus() ? (document.activeElement?.tagName || '?') : 'sem-foco-window',
    zoom: painel?.querySelector('.zoom-label')?.textContent?.trim() || '',
    innerW: window.innerWidth, innerH: window.innerHeight, linha,
    botao: botao && !botao.hidden ? ret(botao) : null,
    selecao: String(window.getSelection()?.toString() || '').replace(/\\s+/g, ' ').trim().slice(0, 160),
    draft: document.getElementById('composer-field')?.value || '',
    enviar: ret(document.querySelector('#send')),
    bolhas: [...document.querySelectorAll('#messages .message.user')]
      .map((b) => (b.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 200)),
    dialogoAberto: !!dialogo?.open,
    dialogoQuote: document.querySelector('#study-note-quote')?.value || '',
    notaValor: document.querySelector('#study-note-note')?.value || '',
    notaRect: ret(document.querySelector('#study-note-note')),
    salvarRect: ret(document.querySelector('#study-note-save')),
    usarRect: ret(document.querySelector('#study-note-use-selection')),
    itens: [...document.querySelectorAll('#study-notes-list .study-note-card')]
      .map((c) => (c.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 250)),
    planoAgora: String(document.querySelector('#study-plan-menu .study-plan-now')?.textContent || '').trim(),
    cadernoTemItens: document.querySelector('#review-tab')?.classList.contains('has-items') === true,
    cadernoContagem: String(document.querySelector('#review-tab #review-count')?.textContent || '').trim(),
    simuladoNoPlano: /Simulado/.test(String(document.querySelector('#study-plan-menu')?.textContent || '')),
  };
})()`;
