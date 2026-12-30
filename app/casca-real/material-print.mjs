// @ts-check
/* Página de impressão do material do porte (B.11 D2): o mesmo trabalho da
   `src/materials/print.mjs` fiel — renderiza com o template próprio
   (`renderMaterialHtml`), espera as fontes, mede modelo e matemática e
   reporta — mas a ponte é a do porte: o Rust chama
   `window.__summaGerarMaterialPdf(carga)` por evaluateJavaScript e lê
   `window.__summaMaterialResultado` (JSON) quando a página publica. Antes
   de renderizar, a matemática é conferida (`checkMaterialMath`), o
   bloqueio que o host fiel faz em `material-pdf.cjs`. */
import '../node_modules/katex/dist/katex.min.css';
import './src/fonts.css';
import './src/materials/pdf-template.css';
import './src/materials/pdf-models.css';
import './src/materials/pdf-model-lista.css';
import './src/materials/pdf-model-apostila.css';
import './src/materials/pdf-model-resumo.css';
import './src/materials/pdf-model-simulado.css';
import './src/materials/pdf-model-formulario.css';
import './src/materials/print.css';
import {renderMaterialHtml, prepareMaterialMarkdown, checkMaterialMath, measureMaterialMath, measureMaterialModel, materialTemplateHash, MIN_MATH_FONT_PT} from './src/materials/template.mjs';
import {message as uiMsg} from './src/i18n.mjs';
import {montarRelatorioMaterial} from './material-relatorio.mjs';
import {medirFolhas} from './material-folhas.mjs';

const MAX_CHARS = 262144;
const doc = document.getElementById('doc');

function publicar(relatorio) {
  window.__summaMaterialResultado = JSON.stringify(relatorio);
}

/* Na janela oculta do WKWebView o rAF não dispara (sem pintura o WebKit
   suspende o relógio de quadros — medido na prova D2D3); a espera de
   fontes não pode depender dele: corre em paralelo com um teto curto. */
function aguardarQuadros() {
  return new Promise((resolve) => {
    const teto = setTimeout(resolve, 350);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(teto);
      resolve();
    }));
  });
}

async function settleFonts(root) {
  await aguardarQuadros();
  void root.offsetHeight;
  const families = new Set();
  try {
    for (const face of document.fonts) {
      if (face.family) families.add(face.family);
    }
  } catch { /* sem FontFaceSet: segue com o que der */ }
  const loads = [];
  for (const family of families) {
    for (const spec of ['16px', 'italic 16px', 'bold 16px', 'bold italic 16px']) {
      loads.push(Promise.resolve(document.fonts.load(`${spec} "${family}"`)).catch(() => null));
    }
  }
  await Promise.all(loads);
  try { await document.fonts.ready; } catch { /* segue */ }
  await aguardarQuadros();
}

/* Mede a área útil pela própria variável do template (178 mm), como na
   página fiel. */
function contentSize() {
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:var(--page-w);height:var(--page-h);';
  (doc.querySelector('.pdf-model') || doc).append(probe);
  const rect = probe.getBoundingClientRect();
  probe.remove();
  return {width: rect.width, height: rect.height};
}

window.__summaGerarMaterialPdf = async (payload) => {
  window.__summaMaterialResultado = '';
  try {
    const markdown = String(payload?.markdown ?? '');
    const title = String(payload?.title ?? '').slice(0, 200);
    if (markdown.length > MAX_CHARS) {
      publicar({ok: false, codigo: 'TOO_BIG', mensagem: uiMsg('err.pdf.tooBig', {received: markdown.length, max: MAX_CHARS}), diagnosticos: []});
      return;
    }
    document.title = title || 'Summa';
    const context = String(payload?.context ?? '').slice(0, 200);
    /* O bloqueio MATH do host fiel: a conferência roda sobre o Markdown
       já preparado (título deduplicado), como em `material-pdf.cjs`. */
    const prepared = prepareMaterialMarkdown({title, markdown});
    const math = checkMaterialMath(prepared.markdown);
    if (math.errors.length) {
      publicar({ok: false, codigo: 'MATH', mensagem: math.errors[0].message, diagnosticos: math.diagnostics});
      return;
    }
    const rendered = renderMaterialHtml({title, markdown, model: payload?.model, options: payload?.options, context});
    const pageStyle = document.getElementById('model-page-style');
    if (pageStyle) pageStyle.textContent = rendered.pageCss;
    if (rendered.model && rendered.model !== 'livre') doc.style.setProperty('page', rendered.model);
    else doc.style.removeProperty('page');
    doc.innerHTML = rendered.html;
    await settleFonts(doc);
    const size = contentSize();
    const modelMeasure = measureMaterialModel(doc, {availableHeightPx: size.height});
    const measured = measureMaterialMath(doc, {
      availableWidthPx: size.width,
      availableHeightPx: size.height,
      minFontPt: MIN_MATH_FONT_PT,
      useLocalWidth: Boolean(modelMeasure),
    });
    if (doc.querySelector('.math-error')) {
      publicar({ok: false, codigo: 'MATH', mensagem: uiMsg('free.diag.mathSyntax'), diagnosticos: rendered.diagnostics});
      return;
    }
    const diagnostics = [...rendered.diagnostics.filter((entry) => entry.kind === 'figure'), ...measured.adjustments];
    if (modelMeasure && modelMeasure.fit && !modelMeasure.fit.fits) {
      diagnostics.push({
        kind: 'fit', severity: 'warning', code: 'sheet-overflow',
        message: uiMsg('free.diag.sheetOverflow', {percent: modelMeasure.fit.percent}),
      });
    }
    /* Fatia pdf-escala (só Linux, caminho [data-margens-no-fluxo]):
       a fragmentação de impressão do WebKitGTK não honra o
       `break-after: avoid` dos títulos — o título ficava sozinho no
       pé da folha. Agrupa cada título com o bloco seguinte num
       `break-inside: avoid` (depois das medições, que seguem sobre
       o DOM como na tela). Medido no CI (RESULTADO-PDF-ESCALA.md). */
    if ('margensNoFluxo' in document.documentElement.dataset) {
      for (const titulo of [...doc.querySelectorAll('.pdf-doc :is(h1,h2,h3,h4,h5,h6)')]) {
        if (titulo.parentNode.classList.contains('pdf-keep')) continue;
        /* Títulos seguidos vão todos com o primeiro bloco que não é título. */
        const juntos = [titulo];
        while (juntos.at(-1)?.nextElementSibling && (juntos.length === 1 || juntos.at(-1).matches('h1,h2,h3,h4,h5,h6'))) juntos.push(juntos.at(-1).nextElementSibling);
        if (juntos.length === 1) continue;
        const grupo = document.createElement('div');
        grupo.className = 'pdf-keep';
        titulo.parentNode.insertBefore(grupo, titulo);
        grupo.append(...juntos);
      }
    }
    const modelInfo = modelMeasure
      ? {model: modelMeasure.model, options: rendered.options, columns: modelMeasure.columns, columnsAuto: modelMeasure.auto, columnsLabel: modelMeasure.label, fit: modelMeasure.fit}
      : {model: rendered.model || 'livre', options: rendered.options, columns: 1, columnsAuto: false, columnsLabel: '', fit: null};
    publicar(montarRelatorioMaterial({
      diagnosticos: diagnostics, transbordos: measured.overflows, contagemMatematica: rendered.mathCount, modelInfo,
      templateHash: materialTemplateHash(),
    }));
  } catch (error) {
    publicar({ok: false, codigo: 'ERRO', mensagem: String(error?.message || error), diagnosticos: []});
  }
};

window.addEventListener('error', (event) => {
  if (!window.__summaMaterialResultado) {
    publicar({ok: false, codigo: 'ERRO', mensagem: String(event.message || uiMsg('free.diag.pdfRenderFail')), diagnosticos: []});
  }
});

/* O Rust do macOS pede as folhas depois do render; ver `material-folhas.mjs`. */
window.__summaMedirFolhas = () => JSON.stringify(medirFolhas(doc));

/* Pronto só depois que o módulo (template + estilos) assentou: o Rust
   espera esta marca antes de disparar o render. */
window.__summaMaterialPronto = true;
window.__summaMaterialResultado = '';
