// Summa · carbon-r3 · páginas de PDF inventadas para os leitores.
// No app quem desenha é o pdf.js, em canvas; aqui a página é HTML para o
// protótipo abrir sem servidor. O conteúdo é inventado (nenhum material real).
(() => {
  const m = (inner, block) => `<math${block ? ' display="block"' : ''}>${inner}</math>`;
  const prime = (x) => `<mi>${x}</mi><mo lspace="0" rspace="0">′</mo>`;

  const PAGES = {
    apostila: [`
      <h2>2.3 Regra do produto</h2>
      <p>Se <i>f</i> e <i>g</i> são deriváveis em <i>x</i>, o produto também é, e</p>
      ${m(`<mo>(</mo><mi>f</mi><mi>g</mi><mo>)</mo><mo lspace="0" rspace="0">′</mo><mo>=</mo>${prime('f')}<mi>g</mi><mo>+</mo><mi>f</mi>${prime('g')}`, true)}
      <p>A regra não diz que a derivada do produto é o produto das derivadas. Em geral, <i>(fg)′ ≠ f′g′</i>.</p>
      <h3>Exemplo 2.5</h3>
      <p>Derive <i>h</i>(<i>x</i>) = <i>x</i>² ln <i>x</i>, para <i>x</i> &gt; 0.</p>
      <p>Tome <i>f</i>(<i>x</i>) = <i>x</i>² e <i>g</i>(<i>x</i>) = ln <i>x</i>. Então <i>f′</i>(<i>x</i>) = 2<i>x</i> e <i>g′</i>(<i>x</i>) = 1/<i>x</i>, e</p>
      ${m('<mi>h</mi><mo lspace="0" rspace="0">′</mo><mo>(</mo><mi>x</mi><mo>)</mo><mo>=</mo><mn>2</mn><mi>x</mi><mi>ln</mi><mi>x</mi><mo>+</mo><msup><mi>x</mi><mn>2</mn></msup><mo>·</mo><mfrac><mn>1</mn><mi>x</mi></mfrac><mo>=</mo><mi>x</mi><mo>(</mo><mn>2</mn><mi>ln</mi><mi>x</mi><mo>+</mo><mn>1</mn><mo>)</mo>', true)}
      <h3>Exercícios 2.6</h3>
      <ol type="a"><li>Derive <i>x</i>³ e<sup><i>x</i></sup>.</li><li>Derive (<i>x</i> + 1) sen <i>x</i>.</li><li>Mostre que (<i>fgh</i>)′ = <i>f′gh</i> + <i>fg′h</i> + <i>fgh′</i>.</li></ol>
      <div class="folio">12</div>`, `
      <h2>2.4 Regra do quociente</h2>
      <p>Se <i>g</i>(<i>x</i>) ≠ 0, a derivada do quociente é</p>
      ${m(`<mrow><mo>(</mo><mfrac><mi>f</mi><mi>g</mi></mfrac><mo>)</mo></mrow><mo lspace="0" rspace="0">′</mo><mo>=</mo><mfrac><mrow>${prime('f')}<mi>g</mi><mo>−</mo><mi>f</mi>${prime('g')}</mrow><msup><mi>g</mi><mn>2</mn></msup></mfrac>`, true)}
      <div class="folio">13</div>`],
    lista: [`
      <h2>Lista 3 — Derivadas</h2>
      <p>Resolva à mão e confira com o tutor só depois da tentativa.</p>
      <ol>
        <li>Derive ${m('<mi>f</mi><mo>(</mo><mi>x</mi><mo>)</mo><mo>=</mo><mn>3</mn><msup><mi>x</mi><mn>4</mn></msup><mo>−</mo><mn>2</mn><mi>x</mi>')}.</li>
        <li>Derive ${m('<mi>g</mi><mo>(</mo><mi>x</mi><mo>)</mo><mo>=</mo><msup><mi>e</mi><mi>x</mi></msup><mi>cos</mi><mi>x</mi>')}.</li>
        <li>Derive ${m('<mi>h</mi><mo>(</mo><mi>x</mi><mo>)</mo><mo>=</mo><mi>ln</mi><mo>(</mo><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><mn>1</mn><mo>)</mo>')}.</li>
        <li>Ache a reta tangente a ${m('<mi>y</mi><mo>=</mo><msup><mi>x</mi><mn>3</mn></msup>')} em <i>x</i> = 1.</li>
        <li>Para que valores de <i>x</i> a função ${m('<mi>p</mi><mo>(</mo><mi>x</mi><mo>)</mo><mo>=</mo><mfrac><mi>x</mi><mrow><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><mn>1</mn></mrow></mfrac>')} é crescente?</li>
        <li>Mostre que ${m('<mfrac><mi>d</mi><mrow><mi>d</mi><mi>x</mi></mrow></mfrac><mi>tg</mi><mi>x</mi><mo>=</mo><msup><mi>sec</mi><mn>2</mn></msup><mi>x</mi>')}.</li>
      </ol>
      <div class="folio">1</div>`, `
      <h2>Desafio</h2>
      <p>Seja <i>f</i> derivável com <i>f</i>(2) = 3 e <i>f′</i>(2) = −1. Calcule a derivada de <i>x f</i>(<i>x</i>) em <i>x</i> = 2.</p>
      <div class="folio">2</div>`],
  };

  /** Desenha as páginas de um material no palco do leitor, ou o estado dele. */
  function renderPdf(stage, name, state) {
    if (state === 'carregando') {
      stage.innerHTML = '<div class="pdf-skeleton" role="img" aria-label="Carregando o PDF"></div>';
      return;
    }
    if (state === 'vazio' || state === 'erro') {
      stage.innerHTML = readerNotice(state);
      return;
    }
    stage.innerHTML = PAGES[name].map((html) => `<article class="pdf-page">${html}</article>`).join('');
  }

  function readerNotice(state) {
    const vazio = state === 'vazio';
    const text = vazio
      ? '<p data-i18n="vazioPdf">Esta matéria ainda não tem PDFs.</p>'
      : '<p data-i18n="erroPdf">Não deu para abrir Lista-3.pdf. Ele não está mais na pasta da matéria.</p>';
    const action = vazio
      ? '<button type="button" class="btn btn-secondary"><svg class="icon"><use href="#i-folder"/></svg><span data-i18n="abrirPasta">Abrir a pasta</span></button>'
      : '<button type="button" class="btn btn-secondary"><span data-i18n="escolherPdf">Escolher um PDF</span></button>';
    const icon = vazio ? '' : '<svg class="icon notice-icon"><use href="#i-alert"/></svg>';
    return `<div class="reader-notice${vazio ? '' : ' is-error'}" role="${vazio ? 'status' : 'alert'}">${icon}${text}${action}</div>`;
  }

  window.SummaPdf = { renderPdf };
})();
