// Summa · carbon-r3 · três composers para a direção A (pedido do Lucas em
// 2026-12-04: o composer da A ficou "meio paia"). O da A original fica como
// referência. Escolha por ?composer=linha|campo|conferir, ou data-composer
// na coluna do tutor.
(() => {
  const ic = (id) => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const vai = (estado) => (estado === 'vazio'
    ? '<span data-i18n="semMateriais">Sem materiais</span>'
    : 'Apostila.pdf, p. 12 · Lista-3.pdf, p. 1 · <span data-i18n="questao">Questão 2</span>');
  const junto = (estado) => `<div class="cv-junto"><span class="cv-junto-txt"><span class="vj-label" data-i18n="vaiJunto">Vai junto</span> ${vai(estado)}</span>
    <button type="button" class="vj-edit" data-i18n="editar">Editar</button></div>`;
  const longa = (estado) => (estado === 'dezenas'
    ? '<div class="sessao-longa"><span data-i18n="resumir">A sessão está longa.</span><button type="button" class="link" data-i18n="resumirAgora">Resumir agora</button></div>' : '');
  const campo = (rows = 3) => `<label class="sr-only" for="msg">Mensagem para o tutor</label>
    <textarea id="msg" rows="${rows}" placeholder="Pergunte ao tutor…" data-i18n-attr="placeholder:pergunte"></textarea>`;
  const enviar = (estado) => {
    const busy = estado === 'carregando';
    return `<button type="submit" class="btn-enviar${busy ? ' is-busy' : ''}" aria-label="${busy ? 'Parar' : 'Enviar'}">${ic(busy ? 'stop' : 'send')}</button>`;
  };
  const anexar = `<button type="button" class="icon-btn" aria-label="Anexar" title="Anexar">${ic('clip')}</button>`;
  const cadernos = `<button type="button" class="icon-btn" aria-label="Cadernos" title="Cadernos">${ic('cadernos')}</button>`;
  const modelo = `<button type="button" class="modelo"><span class="dot" aria-hidden="true"></span><span data-i18n="padrao">padrão</span>${ic('down')}</button>`;
  const conferir = (cls = '') => `<button type="button" class="cv-conferir ${cls}" title="Capturar o Xournal++ e anexar">${ic('conferir')}<span data-i18n="conferir">Conferir</span></button>`;

  window.SummaComposer = {
    /** Linha: sem caixa, como o de hoje. Um fio separa a conversa; "Vai junto" vira uma linha de texto. */
    linha: (estado) => `<form class="composer cv cv-linha" onsubmit="return false">${longa(estado)}${junto(estado)}${campo()}
      <div class="composer-row">${anexar}${cadernos}${conferir()}<span class="composer-spacer"></span>${modelo}${enviar(estado)}</div></form>`,

    /** Campo: um campo branco com borda, como qualquer caixa de texto; o que acompanha a mensagem fica embaixo, fora dele. */
    campo: (estado) => `<form class="composer cv cv-campo" onsubmit="return false">${longa(estado)}
      <div class="cv-caixa">${campo()}<div class="composer-row">${anexar}${cadernos}${conferir()}<span class="composer-spacer"></span>${enviar(estado)}</div></div>
      <div class="cv-pe">${junto(estado)}${modelo}</div></form>`,

    /** Conferir em cima: o gesto do método vira uma barra larga; o campo fica com uma linha só e cresce ao escrever. */
    conferir: (estado) => `<form class="composer cv cv-topo" onsubmit="return false">${longa(estado)}
      ${conferir('cv-conferir-largo')}
      <div class="cv-caixa">${campo(1)}${anexar}${cadernos}${enviar(estado)}</div>
      <div class="cv-pe">${junto(estado)}${modelo}</div></form>`,
  };
})();
