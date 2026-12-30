// @ts-check
/* Presets legados dos roteiros (lote D): editor, porte, Ambitus GUI, cópia
   B.7, CDP, fatia janela, nota Markdown, pdf-escala e MediaBox n.37. */
import {createHash} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {DESCRITOR_TUTOR, SESSAO_TUTOR} from '../../casca-real/tutor-fake.mjs';
import {INSTANTE_CONGELADO_MS, exigirOpcao, montarEstadoTravado} from './nucleo.mjs';
const LIMITES_B11_PAR = Object.freeze({x: 69, y: 49, width: 1191, height: 763});
const TEXTO_XOPP_AMBITUS_GUI = 'xopp sintético da prova B.11 Ambitus GUI — só a existência importa\n';
export const NOTA_MARKDOWN_SEMENTE = Object.freeze({
  marcador: 'Curso Sintético Notas',
  titulo: 'Aula 1 — nota da matéria',
  texto: 'Funções contínuas, limites e o teorema do valor intermediário.',
  tituloNovo: 'Nota nova: síntese',
  conteudoNovo: '# Nova nota sintética\n\nResumo para a prova de janela.\n',
  cartao: 'card-11111111-2222-4333-8444-555555555555',
});

/** Par B.11 editor (fiel/porte): mesmo estado lógico, formato de cada lado. */
export function semearRuntimeB11Editor({lado, raiz, tema, opencodePath, homeProva = null, pdfAula}) {
  exigirOpcao(lado === 'fiel' || lado === 'porte', `semearRuntimeB11Editor: lado=${JSON.stringify(lado)}; esperado 'fiel' ou 'porte'`);
  exigirOpcao(typeof raiz === 'string' && raiz !== '', `semearRuntimeB11Editor: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  exigirOpcao(pdfAula !== undefined, `semearRuntimeB11Editor: pdfAula=${JSON.stringify(pdfAula)}; esperado Buffer ou texto do PDF sintético`);
  rmSync(raiz, {recursive: true, force: true});
  if (homeProva) rmSync(homeProva, {recursive: true, force: true});
  const curso = path.join(raiz, 'curso-b1');
  const temaNome = tema === 'escuro' ? 'dark' : 'light';
  mkdirSync(path.join(curso, 'material'), {recursive: true});
  mkdirSync(path.join(raiz, 'avulso'), {recursive: true});
  if (homeProva) mkdirSync(homeProva, {recursive: true});
  writeFileSync(path.join(raiz, 'avulso/livro-outline.pdf'), pdfAula);
  if (lado === 'fiel') {
    writeFileSync(path.join(raiz, 'config.json'), `${JSON.stringify({
      vaultPath: '', runtimePath: raiz, piPath: '', claudePath: '', xournalPath: '',
      opencodePath, courses: [{id: 'curso-b1', name: 'Curso B11 Sel', path: curso, color: '#graphite'}],
      hiddenCourses: [],
    }, null, 1)}\n`);
    writeFileSync(path.join(raiz, 'desk.json'), `${JSON.stringify({
      theme: temaNome, chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, releaseNotesSeen: '1.5.3',
      bounds: {...LIMITES_B11_PAR},
    }, null, 1)}\n`);
    writeFileSync(path.join(raiz, 'estado.json'), `${JSON.stringify({
      theme: temaNome, chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, pdfs: [], releaseNotesSeen: '1.5.3',
    }, null, 1)}\n`);
    writeFileSync(path.join(raiz, 'pdf-notes.json'), '{"curso-b1": []}\n');
    return;
  }
  mkdirSync(path.join(raiz, 'estudo'), {recursive: true});
  writeFileSync(path.join(raiz, 'config.json'), `${JSON.stringify({
    language: 'pt-BR',
    vaultPath: '', runtimePath: raiz, piPath: '', claudePath: '', xournalPath: '',
    opencodePath, courses: [{id: 'curso-b1', name: 'Curso B11 Sel', path: curso, color: '#graphite'}],
    hiddenCourses: [],
  }, null, 1)}\n`);
  writeFileSync(path.join(raiz, 'estado.json'), `${JSON.stringify({
    uiLanguage: 'pt-BR', theme: temaNome, releaseNotesSeen: '1.5.3', pdfSplit: 0.5, chatWidth: 390,
    passivityNotice: true, bounds: {...LIMITES_B11_PAR},
  }, null, 1)}\n`);
  writeFileSync(path.join(raiz, 'estudo/pdf-notes.json'), '{"curso-b1": []}\n');
}

/** Runtime B.11 porte: config/estado minificados e duas sessões de tutor. */
export function semearRuntimeB11Porte({raiz, tema, opencodePath, rotulo1, rotulo2, instante1Ms, instante2Ms}) {
  exigirOpcao(typeof raiz === 'string' && raiz !== '', `semearRuntimeB11Porte: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  const temaNome = tema === 'escuro' ? 'dark' : 'light';
  rmSync(raiz, {recursive: true, force: true});
  mkdirSync(path.join(raiz, 'estudo'), {recursive: true});
  const pastaCurso = path.join(raiz, 'curso-b1');
  mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  writeFileSync(path.join(raiz, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: raiz, piPath: '', claudePath: '', xournalPath: '',
    opencodePath, uiLanguage: 'pt-BR',
    courses: [{id: 'curso-b1', name: 'Estudo (B.1)', path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(raiz, 'estado.json'), `${JSON.stringify({
    theme: temaNome, uiLanguage: 'pt-BR',
    chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
    bounds: {...LIMITES_B11_PAR},
  })}\n`);
  writeFileSync(path.join(raiz, 'estudo', 'tutor-sessoes.json'), `${JSON.stringify({
    counter: 2, current: 'ses_local_1',
    sessions: [
      {id: 'ses_local_1', path: 'tutor/ses_local_1', label: rotulo1, preview: 'Como faço fração?', started: instante1Ms, engine: 'opencode', origin: 'mesa', model: ''},
      {id: 'ses_local_2', path: 'tutor/ses_local_2', label: rotulo2, preview: 'Treino de equações', started: instante2Ms, engine: 'opencode', origin: 'mesa', model: ''},
    ],
    selecao: null, resumos: {},
  })}\n`);
  return pastaCurso;
}

/** Runtime B.11 Ambitus GUI (porte): config/estado/desk com tinta e o .xopp sintético. */
export function semearRuntimeB11AmbitusGui({raiz, tema, marcador, opencodePath}) {
  exigirOpcao(typeof raiz === 'string' && raiz !== '', `semearRuntimeB11AmbitusGui: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  const pastaCurso = path.join(raiz, 'curso-b1');
  mkdirSync(pastaCurso, {recursive: true});
  const temaNome = tema === 'escuro' ? 'dark' : 'light';
  writeFileSync(path.join(raiz, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: raiz, piPath: '', claudePath: '', xournalPath: '',
    opencodePath,
    courses: [{id: 'curso-b1', name: marcador, path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  }, null, 2)}\n`);
  writeFileSync(path.join(raiz, 'estado.json'), `${JSON.stringify({
    uiLanguage: 'pt-BR',
    theme: temaNome,
    chatWidth: 390, pdfSplit: 0.5, passivityNotice: true,
    releaseNotesSeen: '1.5.3',
    courseId: 'curso-b1', activeCourseId: 'curso-b1',
    inkReading: true,
    modelDefault: {provider: 'opencode', id: 'gpt-5.5'},
    bounds: {...LIMITES_B11_PAR},
    study: {title: marcador, xopp: ''},
  }, null, 2)}\n`);
  writeFileSync(path.join(raiz, 'desk.json'), `${JSON.stringify({
    uiLanguage: 'pt-BR',
    theme: temaNome,
    chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, releaseNotesSeen: '1.5.3',
  }, null, 2)}\n`);
  const xopp = path.join(raiz, 'caderno-sintetico-ambitus.xopp');
  writeFileSync(xopp, TEXTO_XOPP_AMBITUS_GUI);
  return xopp;
}

/** Cópia da semente B.7 para o cenário B.11 (com ou sem limpar o destino antes). */
export function copiarSementeDeOrigem({origem, destino, limparDestino = false}) {
  exigirOpcao(typeof origem === 'string' && origem !== '', `copiarSementeDeOrigem: origem=${JSON.stringify(origem)}; esperado caminho não vazio`);
  exigirOpcao(typeof destino === 'string' && destino !== '', `copiarSementeDeOrigem: destino=${JSON.stringify(destino)}; esperado caminho não vazio`);
  if (limparDestino) rmSync(destino, {recursive: true, force: true});
  cpSync(origem, destino, {recursive: true});
}

/** Runtime da captura 1.5.3 por CDP (fiel): config/desk/estado com o tema forçado. */
export function semearRuntimeCapturar153Cdp({raiz, tema, opencodePath}) {
  exigirOpcao(typeof raiz === 'string' && raiz !== '', `semearRuntimeCapturar153Cdp: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  const pastaCurso = path.join(raiz, 'curso-b1');
  mkdirSync(pastaCurso, {recursive: true});
  writeFileSync(path.join(raiz, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: raiz, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: existsSync(opencodePath) ? opencodePath : '',
    courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  }, null, 2)}\n`);
  const temaNome = tema === 'escuro' ? 'dark' : 'light';
  writeFileSync(path.join(raiz, 'desk.json'), `${JSON.stringify({
    theme: temaNome, chatWidth: 390, pdfSplit: 0.5, passivityNotice: true,
    releaseNotesSeen: '1.5.3',
  }, null, 2)}\n`);
  writeFileSync(path.join(raiz, 'estado.json'), `${JSON.stringify({
    theme: temaNome,
    chatWidth: 390, pdfSplit: 0.5, passivityNotice: true, pdfs: [], releaseNotesSeen: '1.5.3',
  }, null, 2)}\n`);
  return pastaCurso;
}

/** Runtime da fatia janela (fiel): config, link do pack e desk com sessão nativa. */
export function semearRuntimeFatiaJanela153({raiz, tema, opencodePath, pack938, homeIso, criarSessao}) {
  exigirOpcao(typeof raiz === 'string' && raiz !== '', `semearRuntimeFatiaJanela153: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  exigirOpcao(typeof criarSessao === 'function', `semearRuntimeFatiaJanela153: criarSessao=${JSON.stringify(criarSessao)}; esperado função que cria a conversa nativa`);
  rmSync(raiz, {recursive: true, force: true});
  if (homeIso) rmSync(homeIso, {recursive: true, force: true});
  const pastaCurso = path.join(raiz, 'curso-sintetico');
  mkdirSync(path.join(raiz, 'config'), {recursive: true});
  mkdirSync(pastaCurso, {recursive: true});
  symlinkSync(pack938, path.join(raiz, 'geogebra'), 'dir');
  writeFileSync(path.join(raiz, 'config.json'), `${JSON.stringify({
    vaultPath: raiz, runtimePath: raiz, opencodePath,
    courses: [{id: 'curso-sintetico', name: 'Cálculo ILucas', path: pastaCurso}],
  }, null, 2)}\n`);
  const sessao = criarSessao({runtime: raiz, courseId: 'curso-sintetico', engine: 'opencode'});
  writeFileSync(path.join(raiz, 'desk.json'), `${JSON.stringify({
    courseId: 'curso-sintetico', session: sessao,
    courseStates: {'curso-sintetico': {session: sessao, sessions: [{path: sessao}]}},
    theme: tema === 'escuro' ? 'dark' : 'light',
    uiLanguage: 'pt-BR',
    chatWidth: 390, pdfSplit: 0.5,
    bounds: {x: 40, y: 50, width: 1100, height: 700},
    releaseNotesSeen: '1.5.3',
    pdfs: [],
  }, null, 2)}\n`);
}

/** Runtime da prova da nota Markdown (porte): nota, config/estado, sessão e cartão. */
export function semearRuntimeNotaMarkdown({raiz, tema, instanteMs = INSTANTE_CONGELADO_MS}) {
  exigirOpcao(typeof raiz === 'string' && raiz !== '', `semearRuntimeNotaMarkdown: raiz=${JSON.stringify(raiz)}; esperado caminho não vazio`);
  const dados = NOTA_MARKDOWN_SEMENTE;
  const pastaCurso = path.join(raiz, 'curso-notas');
  const pastaNotas = path.join(pastaCurso, 'Notas');
  mkdirSync(pastaNotas, {recursive: true});
  const nota = path.join(pastaNotas, `${dados.titulo}.md`);
  writeFileSync(nota, `# ${dados.titulo}\n\n${dados.texto}\n`);
  writeFileSync(path.join(raiz, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: raiz, piPath: '', claudePath: '', xournalPath: '', opencodePath: '',
    courses: [{id: 'curso-notas', name: dados.marcador, path: pastaCurso, color: '#graphite'}], hiddenCourses: [],
  })}\n`);
  writeFileSync(path.join(raiz, 'estado.json'), `${JSON.stringify({
    theme: tema === 'escuro' ? 'dark' : 'light', chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
  })}\n`);
  const estudo = path.join(raiz, 'estudo');
  mkdirSync(estudo, {recursive: true});
  const sessao = {id: SESSAO_TUTOR, path: DESCRITOR_TUTOR, label: 'Conversa sintética de notas', engine: 'opencode', started: instanteMs};
  writeFileSync(path.join(estudo, 'tutor-sessoes.json'), JSON.stringify({
    counter: 1, current: sessao.id, sessions: [sessao], selecao: null, resumos: {},
  }));
  const cartao = {
    schemaVersion: 1, id: dados.cartao, kind: 'note', session: sessao.path, createdAt: sessao.started,
    state: {$: 'NoteStatus.Pending'}, title: dados.tituloNovo, content: dados.conteudoNovo,
  };
  const chave = createHash('sha256').update(sessao.path).digest('hex').slice(0, 40);
  writeFileSync(path.join(estudo, 'cards.json'), JSON.stringify({
    sessions: {[chave]: {session: sessao.path, cards: [cartao]}},
  }));
  return nota;
}

function escreverRuntimeLivrePdf(runtime, {textoAulaBase, sha256Real, comUiLanguage, comMaterial, instanteMs}) {
  const pastaCurso = path.join(runtime, 'curso-b1');
  const dirMateriais = path.join(runtime, 'free', 's1', 'materials');
  if (comMaterial) mkdirSync(path.join(pastaCurso, 'material'), {recursive: true});
  else mkdirSync(pastaCurso, {recursive: true});
  mkdirSync(dirMateriais, {recursive: true});
  const bytesBase = Buffer.from(textoAulaBase);
  writeFileSync(path.join(dirMateriais, 'Aula-base.pdf'), bytesBase);
  const shaAulaBase = sha256Real ? createHash('sha256').update(bytesBase).digest('hex') : '0'.repeat(64);
  writeFileSync(path.join(runtime, 'config.json'), `${JSON.stringify({
    vaultPath: '', runtimePath: runtime, piPath: '', claudePath: '', xournalPath: '',
    opencodePath: '', courses: [{id: 'curso-b1', name: 'Cálculo ILucas', path: pastaCurso, color: '#graphite'}],
    hiddenCourses: [],
  })}\n`);
  const agora = new Date(instanteMs).toISOString();
  writeFileSync(path.join(runtime, 'estado.json'), `${JSON.stringify({
    theme: 'light', ...(comUiLanguage ? {uiLanguage: 'pt-BR'} : {}), chatWidth: 390, pdfSplit: 0.5, releaseNotesSeen: '1.5.3',
    bounds: {...LIMITES_B11_PAR},
    courseId: 'mesa-free', activeCourseId: 'mesa-free', activeSession: 'tutor/ses_local_s1',
    courseStates: {'mesa-free': {}}, pdfs: [],
    free: {
      activeId: 's1', sessions: {},
      workspaces: {
        s1: {
          version: 2, id: 's1', title: 'Sessão livre', draft: '', nativePath: 'tutor/ses_local_s1',
          materials: [{
            id: 'materials/Aula-base.pdf', name: 'Aula-base.pdf',
            path: path.join(dirMateriais, 'Aula-base.pdf'), kind: 'generated',
            bytes: bytesBase.length, sha256: shaAulaBase, addedAt: agora,
          }],
          promotion: null, rev: 1, createdAt: agora, updatedAt: agora,
        },
      },
    },
  })}\n`);
  return dirMateriais;
}

/** Runtime mínimo da prova pdf-escala (porte), com sha256 real do material base. */
export function semearRuntimePdfEscala(runtime, instanteMs = INSTANTE_CONGELADO_MS) {
  exigirOpcao(typeof runtime === 'string' && runtime !== '', `semearRuntimePdfEscala: runtime=${JSON.stringify(runtime)}; esperado caminho não vazio`);
  return escreverRuntimeLivrePdf(runtime, {
    textoAulaBase: '%PDF-1.7 aula-base sintética da prova pdf-escala\n',
    sha256Real: true, comUiLanguage: true, comMaterial: true, instanteMs,
  });
}

/** Runtime mínimo da prova MediaBox n.37 (porte), com sha256 zerado do material base. */
export function semearRuntimeMediaboxN37(runtime, instanteMs = INSTANTE_CONGELADO_MS) {
  exigirOpcao(typeof runtime === 'string' && runtime !== '', `semearRuntimeMediaboxN37: runtime=${JSON.stringify(runtime)}; esperado caminho não vazio`);
  rmSync(runtime, {recursive: true, force: true});
  return escreverRuntimeLivrePdf(runtime, {
    textoAulaBase: '%PDF-1.7 aula-base sintética da prova n37\n',
    sha256Real: false, comUiLanguage: false, comMaterial: false, instanteMs,
  });
}

/* ---------- abrir o redesenho para usar à mão ---------- */

const TEXTOS_ABRIR_REDESENHO = {
  pt: {
    materias: ['Cálculo I', 'Física I', 'Álgebra Linear', 'Estatística', 'História'],
    lista: ['Lista 3', 'Lista 3: derivadas', ['1. Derive f(x) = 3x² - 2x.', '2. Derive g(x) = x cos x.', '3. Derive h(x) = ln(x² + 1).', '4. Ache a reta tangente a y = x² em x = 1.']],
    apostila: ['Apostila', '2.3 Regra do produto', ['A derivada de um produto não é o produto das derivadas.', 'Se f e g têm derivada em x, então', "(fg)' = f'g + fg'."]],
    outros: ['Prova 1 2025', 'Resumo de integrais'],
  },
  en: {
    materias: ['Calculus I', 'Physics I', 'Linear Algebra', 'Statistics', 'History'],
    lista: ['Problem set 3', 'Problem set 3: derivatives', ['1. Differentiate f(x) = 3x² - 2x.', '2. Differentiate g(x) = x cos x.', '3. Differentiate h(x) = ln(x² + 1).', '4. Find the line tangent to y = x² at x = 1.']],
    apostila: ['Course notes', '2.3 The product rule', ['The derivative of a product is not the product of derivatives.', 'If f and g have a derivative at x, then', "(fg)' = f'g + fg'."]],
    outros: ['Exam 1 2025', 'Integrals sheet'],
  },
};

/**
 * PDF A4 de texto corrido, sem dependência.
 * @param {string} titulo @param {string[]} linhas @param {number} paginas
 * @returns {Buffer}
 */
export function pdfInventado(titulo, linhas, paginas) {
  const escapar = (/** @type {string} */ texto) => texto.replace(/[\\()]/g, '\\$&');
  const escrever = (/** @type {string} */ fonte, /** @type {number} */ y, /** @type {string} */ texto) => `BT /${fonte} Tf 72 ${y} Td (${escapar(texto)}) Tj ET`;
  /** @type {string[]} */
  const objetos = [];
  const filhos = Array.from({length: paginas}, (_, i) => `${5 + i * 2} 0 R`).join(' ');
  objetos.push('<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${filhos}]/Count ${paginas}>>`);
  for (const fonte of ['Times-Bold', 'Times-Roman']) objetos.push(`<</Type/Font/Subtype/Type1/BaseFont/${fonte}/Encoding/WinAnsiEncoding>>`);
  for (let i = 0; i < paginas; i++) {
    const texto = [escrever('F1 22', 750, titulo), ...linhas.map((linha, n) => escrever('F2 14', 705 - n * 36, linha)), escrever('F2 11', 60, String(i + 1))].join('\n');
    objetos.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${6 + i * 2} 0 R>>`);
    objetos.push(`<</Length ${Buffer.byteLength(texto, 'latin1')}>>\nstream\n${texto}\nendstream`);
  }
  let corpo = '%PDF-1.4\n';
  const inicios = objetos.map((objeto, i) => {
    const inicio = Buffer.byteLength(corpo, 'latin1');
    corpo += `${i + 1} 0 obj\n${objeto}\nendobj\n`;
    return inicio;
  });
  const tabela = Buffer.byteLength(corpo, 'latin1');
  corpo += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${inicios.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  corpo += `trailer<</Size ${objetos.length + 1}/Root 1 0 R>>\nstartxref\n${tabela}\n%%EOF\n`;
  return Buffer.from(corpo, 'latin1');
}

/**
 * Material inventado do lançador `abrir-redesenho.mjs`: matérias, PDFs e conversa.
 * @param {{runtimeDir: string}} iso base de `criarBaseIsolada`
 * @param {any} tela a tela `tutor-sessao` de `par-telas`
 * @param {'claro'|'escuro'} tema @param {'pt'|'en'} lingua
 * @returns {string} o nome da matéria aberta
 */
export function semearAbrirRedesenho(iso, tela, tema, lingua) {
  const opcoes = typeof tela.opcoesEstado === 'function' ? tela.opcoesEstado({tema, lado: 'porte', raiz: iso.runtimeDir}) : {...tela.opcoesEstado};
  montarEstadoTravado(tela.estado, {
    ...opcoes, lado: 'porte', raiz: iso.runtimeDir, tema, uiLanguage: lingua === 'en' ? 'en' : 'pt-BR',
    instanteMs: INSTANTE_CONGELADO_MS, bounds: {x: 40, y: 60, width: 1440, height: 900},
  });
  const textos = TEXTOS_ABRIR_REDESENHO[lingua];
  const arquivoConfig = path.join(iso.runtimeDir, 'config.json');
  const config = JSON.parse(readFileSync(arquivoConfig, 'utf8'));
  const materia = config.courses[0];
  materia.name = textos.materias[0];
  textos.materias.slice(1).forEach((name, i) => {
    const pasta = path.join(iso.runtimeDir, `materia-${i + 2}`);
    mkdirSync(pasta, {recursive: true});
    config.courses.push({id: `materia-${i + 2}`, name, path: pasta});
  });
  writeFileSync(arquivoConfig, JSON.stringify(config));

  const pasta = materia.path || path.join(iso.runtimeDir, 'curso-b1');
  mkdirSync(pasta, {recursive: true});
  const gravar = (/** @type {string} */ nome, /** @type {string} */ titulo, /** @type {string[]} */ linhas) => {
    const destino = path.join(pasta, `${nome}.pdf`);
    writeFileSync(destino, pdfInventado(titulo, linhas, 6));
    return destino;
  };
  const abertos = [textos.lista, textos.apostila].map(([nome, titulo, linhas]) => gravar(/** @type {string} */ (nome), /** @type {string} */ (titulo), /** @type {string[]} */ (linhas)));
  for (const nome of textos.outros) gravar(nome, nome, /** @type {string[]} */ (textos.apostila[2]));
  const arquivoEstado = path.join(iso.runtimeDir, 'estado.json');
  const estado = JSON.parse(readFileSync(arquivoEstado, 'utf8'));
  estado.pdfs = abertos.map((caminho) => ({path: caminho, page: 1, zoom: 1, rotation: 0, scrollX: 0, scrollY: 0, invert: false, minimized: false}));
  delete estado.tabs;
  const doCurso = estado.courseStates?.[materia.id];
  if (doCurso) {
    delete doCurso.tabs;
    doCurso.pdfs = estado.pdfs;
  }
  writeFileSync(arquivoEstado, JSON.stringify(estado));
  return textos.materias[0];
}
