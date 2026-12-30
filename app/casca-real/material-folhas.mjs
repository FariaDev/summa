// @ts-check
/* As folhas do PDF do material no macOS. Lá o WKWebView entrega uma página
   alta única e o Rust a recorta (`material_pdf.rs`): nem `break-before` nem as
   caixas de margem do `@page` valem. Aqui saem os cortes, com o gabarito em
   folha nova quando a pessoa pediu, e as faixas de cabeçalho e rodapé que cada
   folha recebe, já com o número certo. */

/** Altura útil do Livre: os 259 mm do `@page` padrão, em px CSS. */
export const LIVRE_PX = 978.9;
/** Onde o conteúdo do Livre começa na folha (18 mm; 51,02 pt no Rust). */
const LIVRE_TOPO_PX = 51.02 / 0.75;
/** Respiro entre o filete do cabeçalho ou o rodapé e o conteúdo. */
const RESPIRO_MM = 5;

/** @typedef {{y: number, h: number}} Folha */
/** @typedef {{y: number, h: number, em: number}} Trecho  faixa da página alta e onde ela cai na folha, em px CSS */

/**
 * Corta na última borda que cabe em cada folha; uma quebra pedida sempre abre folha.
 * @param {{total: number, cortes: number[], quebras?: number[], altura?: number}} medida
 * @returns {Folha[]}
 * @example cortarFolhas({total: 1500, cortes: [400, 900], quebras: [1200]}) // [{y: 0, h: 900}, {y: 900, h: 300}, {y: 1200, h: 300}]
 */
export function cortarFolhas({total, cortes, quebras = [], altura = LIVRE_PX}) {
  const fins = [...new Set(quebras)].filter((y) => y > 0 && y < total).sort((a, b) => a - b).concat(total);
  /** @type {Folha[]} */
  const folhas = [];
  let y = 0;
  for (const fim of fins) {
    while (fim - y > altura) {
      const borda = Math.max(0, ...cortes.filter((c) => c > y && c <= y + altura));
      const corte = borda || y + altura;
      folhas.push({y, h: corte - y});
      y = corte;
    }
    folhas.push({y, h: fim - y});
    y = fim;
  }
  return folhas;
}

/** @param {Element} el */
const caixa = (el) => el.getBoundingClientRect();

/** @param {HTMLElement} dono @param {string} medida */
function emPx(dono, medida) {
  const regua = document.createElement('div');
  regua.style.cssText = `position:absolute;visibility:hidden;height:${medida};width:0`;
  dono.append(regua);
  const px = caixa(regua).height;
  regua.remove();
  return px;
}

/**
 * Mede o material já desenhado e acrescenta as faixas depois dele.
 * @param {HTMLElement} doc
 * @returns {{alto: number, folhas: Trecho[][]}} altura a capturar e os trechos de cada folha
 */
export function medirFolhas(doc) {
  const modelo = /** @type {HTMLElement | null} */ (doc.querySelector('.pdf-model'));
  const correntes = modelo ? /** @type {HTMLElement[]} */ ([...modelo.children].filter((el) => el.classList.contains('pdf-run'))) : [];
  for (const el of correntes) el.style.display = 'none';
  const total = Math.ceil(Math.max(caixa(doc).bottom, ...[...doc.children].map((el) => caixa(el).bottom)));
  const itens = [...doc.children, ...doc.querySelectorAll('.pdf-q,p,li,tr,pre,h1,h2,h3')]
    .filter((el) => !el.parentElement?.closest('.pdf-q'))
    .map((el) => ({titulo: /^H[1-6]$/.test(el.tagName), topo: caixa(el).top, fim: caixa(el).bottom}))
    .filter((r) => r.fim > r.topo && r.fim - r.topo < 978);
  /* Depois de um título não se corta: ele ficaria sozinho no pé da folha. */
  const cortes = itens.filter((r) => !r.titulo).map((r) => Math.ceil(r.fim))
    .filter((y) => y > 0 && y < total && !itens.some((r) => r.topo < y - 1 && r.fim > y + 1));
  const quebras = [...doc.querySelectorAll('.pdf-gabarito[data-break="1"]')].map((el) => Math.floor(caixa(el).top));
  if (!modelo) return {alto: total, folhas: cortarFolhas({total, cortes}).map((f) => [{...f, em: LIVRE_TOPO_PX}])};

  const estilo = getComputedStyle(modelo);
  const altura = emPx(modelo, estilo.getPropertyValue('--page-h'));
  const topo = emPx(modelo, estilo.getPropertyValue('--page-top'));
  const respiro = emPx(modelo, `${RESPIRO_MM}mm`);
  const folhas = cortarFolhas({total, cortes, quebras, altura});
  const faixas = document.createElement('div');
  faixas.className = 'pdf-model pdf-faixas';
  faixas.dataset.model = modelo.dataset.model;
  faixas.style.paddingTop = '24px';
  doc.append(faixas);
  const [cabeca, pe] = ['.pdf-run-head', '.pdf-run-foot'].map((s) => correntes.find((el) => el.matches(s)));
  /** @param {HTMLElement | undefined} base @param {string | null} direita */
  const faixa = (base, direita) => {
    if (!base) return null;
    const copia = /** @type {HTMLElement} */ (base.cloneNode(true));
    copia.style.cssText = 'margin:0 0 12px';
    const lado = copia.querySelector('.pdf-run-r');
    if (lado && direita !== null) lado.textContent = direita;
    faixas.append(copia);
    /* Fração de px cortaria o filete. */
    const r = caixa(copia);
    return r.height ? {y: Math.floor(r.top) - 1, h: Math.ceil(r.height) + 2} : null;
  };
  const depois = cabeca?.querySelector('.pdf-run-r')?.getAttribute('data-next') ?? null;
  const cabecas = [faixa(cabeca, null), folhas.length > 1 ? faixa(cabeca, depois) : null];
  const saida = folhas.map((f, i) => {
    /** @type {Trecho[]} */
    const trechos = [{...f, em: topo}];
    const alto = cabecas[i ? 1 : 0];
    if (alto) trechos.push({...alto, em: topo - respiro - alto.h});
    const baixo = faixa(pe, `${i + 1} / ${folhas.length}`);
    if (baixo) trechos.push({...baixo, em: topo + altura + respiro / 2});
    return trechos;
  });
  return {alto: Math.ceil(caixa(faixas).bottom), folhas: saida};
}
