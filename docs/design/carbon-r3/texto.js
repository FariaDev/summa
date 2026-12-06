// Summa · carbon-r3 · texto da interface em PT e EN, e atalhos por sistema.
// O português é o texto de referência (é o mais longo): fica no HTML. O inglês
// entra por data-i18n="chave" (texto) e data-i18n-attr="atributo:chave,…".
// data-kbd="K" vira ⌘K no macOS e Ctrl+K no Windows e no Linux.
(() => {
  const EN = {
    livre: 'Free', mesa: 'Desk', caderno: 'Notebook', geogebra: 'GeoGebra', livros: 'Books', plano: 'Plan',
    buscar: 'Search', ajustes: 'Settings', novaMateria: 'New subject', materias: 'Subjects', ferramentas: 'Tools',
    enunciado: 'Problems', formulario: 'Formulas & help', apoio: 'Support',
    buscarPdf: 'Find in PDF', maisLeitor: 'Reader options', pagina: 'Page', de: 'of',
    sessao: 'Product rule', novaSessao: 'New session', maisTutor: 'More options', sessoes: 'Sessions',
    vaiJunto: 'Goes along', editar: 'Edit', questao: 'Question 2', semMateriais: 'No materials',
    pergunte: 'Ask the tutor…', anexar: 'Attach', cadernos: 'Notebooks', conferir: 'Check my work',
    enviar: 'Send', parar: 'Stop', padrao: 'default', calculadora: 'Calculator',
    pensando: 'Thinking…', tentar: 'Try again', erroTutor: 'The tutor did not answer: the connection to OpenCode dropped.',
    erroPdf: 'Could not open Lista-3.pdf. It is no longer in the subject folder.', escolherPdf: 'Choose a PDF',
    vazioPdf: 'No PDFs in this subject yet.', abrirPasta: 'Open folder', vazioTutor: 'New session',
    desligado: 'Tutor is off.', ligar: 'Turn on in Settings', resumir: 'This session is long.', resumirAgora: 'Summarize now',
    dividir: 'Split', umLeitor: 'One reader', empilhar: 'Stack', recolher: 'Collapse sidebar', tutor: 'Tutor',
    hoje: 'Today', ontem: 'Yesterday', conferido: 'Draft page 3, checked',
  };
  const KEYS = { mac: { mod: '⌘', join: '', Enter: '↩', Shift: '⇧' }, other: { mod: 'Ctrl+', join: '+', Enter: 'Enter', Shift: 'Shift' } };

  const original = new WeakMap();
  function translate(el, en) {
    if (!original.has(el)) original.set(el, el.textContent);
    el.textContent = en ? EN[el.dataset.i18n] ?? original.get(el) : original.get(el);
  }
  function translateAttrs(el, en) {
    for (const pair of el.dataset.i18nAttr.split(',')) {
      const [attr, key] = pair.split(':');
      const store = `pt${attr.replace(/-(\w)/g, (_, c) => c.toUpperCase())}`;
      if (!(store in el.dataset)) el.dataset[store] = el.getAttribute(attr) || '';
      el.setAttribute(attr, en ? EN[key] ?? el.dataset[store] : el.dataset[store]);
    }
  }
  /** Atalho por sistema: "K" → ⌘K ou Ctrl+K; "Shift+Enter" → ⇧↩ ou Shift+Enter. */
  function shortcut(spec, os) {
    const k = os === 'mac' ? KEYS.mac : KEYS.other;
    const parts = spec.split('+').map((p) => k[p] ?? p);
    return k.mod + parts.join(k.join);
  }

  function apply() {
    const root = document.documentElement;
    const en = root.dataset.lang === 'en';
    document.querySelectorAll('[data-i18n]').forEach((el) => translate(el, en));
    document.querySelectorAll('[data-i18n-attr]').forEach((el) => translateAttrs(el, en));
    document.querySelectorAll('[data-kbd]').forEach((el) => { el.textContent = shortcut(el.dataset.kbd, root.dataset.os); });
    root.lang = en ? 'en' : 'pt-BR';
  }
  window.SummaText = { apply, shortcut };
})();
