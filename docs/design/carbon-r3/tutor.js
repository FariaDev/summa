// Summa · carbon-r3 · coluna do tutor e estados da tela.
// As três direções usam a mesma marcação (classes .tutor-*, .msg, .composer) e
// cada uma veste com o próprio CSS. O estado vem de ?estado= (proto.js).
// Regra: nenhuma mensagem mostra a resposta de um exercício antes da tentativa.
(() => {
  const m = (inner, block) => `<math${block ? ' display="block"' : ''}>${inner}</math>`;
  const ic = (id) => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const integral = (cls = '') => `<svg class="integral ${cls}" viewBox="0 0 610 940" aria-hidden="true"><use href="#i-integral"/></svg>`;

  const user = (html) => `<div class="msg msg-user"><div class="msg-body">${html}</div></div>`;
  const tutor = (html, time) => `<div class="msg msg-tutor"><div class="msg-body">${html}</div>
    <div class="msg-meta"><time>${time}</time><span class="msg-actions">
      <button type="button" class="icon-btn sm" aria-label="Salvar no caderno" title="Salvar no caderno">${ic('bookmark')}</button>
      <button type="button" class="icon-btn sm" aria-label="Tentar de novo" title="Tentar de novo">${ic('retry')}</button></span></div></div>`;
  const dia = (key, text) => `<div class="dia" role="separator"><span data-i18n="${key}">${text}</span></div>`;
  const tinta = `<svg class="tinta" viewBox="0 0 120 80" aria-hidden="true"><path d="M10 18c8-6 14 4 20-2s10 2 16-1M10 34c10-4 18 3 26-1s9 2 15 0M56 34c6-5 12 3 18-1M10 52c12-3 20 4 30 0s12 2 20-1M70 52c4-4 10 2 14-1M10 68c6-3 12 2 18 0"/></svg>`;
  const conferido = `<div class="msg msg-user msg-conferir"><div class="conferir-card">${tinta}<span><b data-i18n="conferido">Rascunho, página 3, conferida</b><small>Xournal++ · 23:40</small></span></div><div class="msg-body">Fiz assim.</div></div>`;

  const CURTA = [
    dia('hoje', 'Hoje'),
    user('Como começo o exercício 2 da lista?'),
    tutor(`<p>É um produto de duas funções. Quem é <i>f</i> e quem é <i>g</i> ali? Escreva as duas e a derivada de cada uma no Xournal++. Depois use Conferir.</p>`, '23:38'),
    conferido,
    tutor(`<p>${m('<mi>f</mi><mo lspace="0" rspace="0">′</mo><mo>=</mo><msup><mi>e</mi><mi>x</mi></msup>')} está certo. Em <i>g′</i> o sinal trocou: olhe de novo a derivada de cos <i>x</i> no formulário, linha 7.</p><p>Corrija e monte a regra do produto. Depois confira de novo.</p>`, '23:41'),
  ];

  const LONGA = [
    dia('hoje', 'Hoje'),
    user('Não entendi a regra do produto. Pode explicar com calma antes de eu tentar o exercício 2?'),
    tutor(`<p>Num produto, os dois fatores mudam ao mesmo tempo, e os dois efeitos se somam.</p>
      <p>Pense num retângulo de lados <i>f</i>(<i>x</i>) e <i>g</i>(<i>x</i>). Quando <i>x</i> anda um pouco, a área muda</p>
      ${m('<mi>Δ</mi><mi>A</mi><mo>=</mo><mi>f</mi><mo>(</mo><mi>x</mi><mo>+</mo><mi>Δ</mi><mi>x</mi><mo>)</mo><mspace width=".2em"/><mi>g</mi><mo>(</mo><mi>x</mi><mo>+</mo><mi>Δ</mi><mi>x</mi><mo>)</mo><mo>−</mo><mi>f</mi><mo>(</mo><mi>x</mi><mo>)</mo><mspace width=".2em"/><mi>g</mi><mo>(</mo><mi>x</mi><mo>)</mo>', true)}
      <p>Somando e subtraindo <i>f</i>(<i>x</i> + Δ<i>x</i>) <i>g</i>(<i>x</i>) e dividindo por Δ<i>x</i>:</p>
      ${m('<mfrac><mrow><mi>Δ</mi><mi>A</mi></mrow><mrow><mi>Δ</mi><mi>x</mi></mrow></mfrac><mo>=</mo><mi>f</mi><mo>(</mo><mi>x</mi><mo>+</mo><mi>Δ</mi><mi>x</mi><mo>)</mo><mfrac><mrow><mi>g</mi><mo>(</mo><mi>x</mi><mo>+</mo><mi>Δ</mi><mi>x</mi><mo>)</mo><mo>−</mo><mi>g</mi><mo>(</mo><mi>x</mi><mo>)</mo></mrow><mrow><mi>Δ</mi><mi>x</mi></mrow></mfrac><mo>+</mo><mi>g</mi><mo>(</mo><mi>x</mi><mo>)</mo><mfrac><mrow><mi>f</mi><mo>(</mo><mi>x</mi><mo>+</mo><mi>Δ</mi><mi>x</mi><mo>)</mo><mo>−</mo><mi>f</mi><mo>(</mo><mi>x</mi><mo>)</mo></mrow><mrow><mi>Δ</mi><mi>x</mi></mrow></mfrac>', true)}
      <p>Com Δ<i>x</i> → 0, a primeira parcela vai a <i>f g′</i> e a segunda a <i>f′ g</i>:</p>
      ${m('<mo>(</mo><mi>f</mi><mi>g</mi><mo>)</mo><mo lspace="0" rspace="0">′</mo><mo>=</mo><mi>f</mi><mo lspace="0" rspace="0">′</mo><mi>g</mi><mo>+</mo><mi>f</mi><mi>g</mi><mo lspace="0" rspace="0">′</mo>', true)}
      <p>Três cuidados:</p>
      <ol><li><i>(fg)′</i> não é <i>f′g′</i>. Teste com <i>f</i> = <i>g</i> = <i>x</i>: ${m('<mo>(</mo><msup><mi>x</mi><mn>2</mn></msup><mo>)</mo><mo lspace="0" rspace="0">′</mo><mo>=</mo><mn>2</mn><mi>x</mi>')}, mas <i>f′g′</i> = 1.</li>
      <li>A ordem das parcelas não importa.</li>
      <li>Com três fatores, aplique a regra duas vezes, como no exercício 2.6 c da apostila.</li></ol>
      <p>No exercício 2, quem são <i>f</i> e <i>g</i>? Escreva <i>f′</i> e <i>g′</i> no Xournal++ e use Conferir. O resultado eu só comento depois da sua tentativa.</p>`, '23:52'),
  ];

  const PARES = [
    ['O limite de sen x / x quando x vai a 0 é 1 mesmo?', 'É. Você lembra de onde vem? Tente pelo círculo trigonométrico e me mostre.'],
    ['Fiz pelo círculo, mas travei na desigualdade.', 'Compare as três áreas: o triângulo de dentro, o setor e o triângulo de fora.'],
    ['Agora saiu.', 'Boa. Agora a definição de derivada: escreva o limite para f(x) = x².'],
    ['Deu 2x.', 'Certo. Faça o mesmo para x³ e veja o padrão.'],
    ['3x². Então é sempre n xⁿ⁻¹?', 'Para expoente inteiro positivo, sim. Para os outros, a apostila prova na seção 2.7.'],
    ['E a derivada de uma constante?', 'O que acontece com o quociente de Newton quando f não muda?'],
    ['Fica zero.', 'Exato.'],
    ['Posso usar isso na lista 2?', 'Pode. A questão 4 da lista 2 pede exatamente isso.'],
    ['Errei o sinal na 4.', 'Me mostre a linha onde ele trocou, com Conferir.'],
    ['Achei, era o parêntese.', 'Isso acontece muito. Vale escrever o parêntese sempre que derivar uma soma.'],
  ];
  function dezenas() {
    const out = [dia('ontem', 'Ontem')];
    for (let round = 0; round < 2; round += 1) {
      PARES.forEach(([q, a], i) => {
        if (round === 1 && i === 0) out.push(dia('hoje', 'Hoje'));
        out.push(user(q), tutor(`<p>${a}</p>`, `${round ? 22 : 19}:${String(10 + i * 4).padStart(2, '0')}`));
      });
    }
    return out.concat(CURTA.slice(1));
  }

  const pensando = `<div class="msg msg-tutor is-pending" aria-live="polite"><span class="pensando">${integral()}<span data-i18n="pensando">Pensando…</span></span></div>`;
  const erro = `<div class="msg msg-erro" role="alert">${ic('alert')}<div><p data-i18n="erroTutor">O tutor não respondeu: a conexão com o OpenCode caiu.</p>
    <button type="button" class="btn btn-ghost">${ic('retry')}<span data-i18n="tentar">Tentar de novo</span></button></div></div>`;
  const vazio = `<div class="conversa-vazia">${integral('marca-vazia')}</div>`;

  const CONVERSA = {
    conversa: () => CURTA,
    longa: () => LONGA,
    dezenas,
    carregando: () => [...CURTA, user('Corrigi o sinal. Agora a regra do produto fica assim?'), pensando],
    erro: () => [...CURTA, user('Corrigi o sinal. Agora a regra do produto fica assim?'), erro],
    vazio: () => [vazio],
    desligado: () => CURTA,
  };

  const chip = (text, key) => `<button type="button" class="chip"${key ? ` data-i18n="${key}"` : ''}>${text}</button>`;
  function vaiJunto(estado) {
    const items = estado === 'vazio'
      ? chip('Sem materiais', 'semMateriais')
      : chip('Apostila.pdf · p. 12') + chip('Lista-3.pdf · p. 1') + chip('Questão 2', 'questao');
    return `<div class="vai-junto"><span class="vj-label" data-i18n="vaiJunto">Vai junto</span><span class="vj-items">${items}</span>
      <button type="button" class="vj-edit" data-i18n="editar">Editar</button></div>`;
  }

  function composer(estado, calcInside, variant) {
    if (estado !== 'desligado' && window.SummaComposer?.[variant]) return window.SummaComposer[variant](estado);
    if (estado === 'desligado') {
      return `<div class="tutor-off" role="status">${ic('power')}<span data-i18n="desligado">Tutor desligado.</span>
        <button type="button" class="btn btn-secondary" data-i18n="ligar">Ligar nos Ajustes</button></div>`;
    }
    const busy = estado === 'carregando';
    const longa = estado === 'dezenas'
      ? `<div class="sessao-longa"><span data-i18n="resumir">A sessão está longa.</span><button type="button" class="link" data-i18n="resumirAgora">Resumir agora</button></div>` : '';
    return `<form class="composer" onsubmit="return false">${longa}${vaiJunto(estado)}
      <label class="sr-only" for="msg">Mensagem para o tutor</label>
      <textarea id="msg" rows="3" placeholder="Pergunte ao tutor…" data-i18n-attr="placeholder:pergunte"></textarea>
      ${calcInside ? calc : ''}<div class="composer-row">
        <button type="button" class="icon-btn" aria-label="Anexar" title="Anexar" data-i18n-attr="aria-label:anexar,title:anexar">${ic('clip')}</button>
        <button type="button" class="icon-btn" aria-label="Cadernos" title="Cadernos" data-i18n-attr="aria-label:cadernos,title:cadernos">${ic('cadernos')}</button>
        <button type="button" class="btn btn-conferir" title="Capturar o Xournal++ e anexar">${ic('conferir')}<span data-i18n="conferir">Conferir</span></button>
        <span class="composer-spacer"></span>
        <button type="button" class="modelo"><span class="dot" aria-hidden="true"></span><span data-i18n="padrao">padrão</span>${ic('down')}</button>
        <button type="submit" class="btn-enviar${busy ? ' is-busy' : ''}" aria-label="${busy ? 'Parar' : 'Enviar'}" data-i18n-attr="aria-label:${busy ? 'parar' : 'enviar'}">${ic(busy ? 'stop' : 'send')}</button>
      </div></form>`;
  }

  const calc = `<div class="calc"><span class="calc-icon" title="Calculadora">${ic('calc')}</span>
    <label class="sr-only" for="calc">Calculadora</label><input id="calc" class="calc-input" value="sqrt(16) + sin(pi/2)" spellcheck="false">
    <output class="calc-out" for="calc">= 5</output><button type="button" class="calc-mode">RAD</button></div>`;

  window.SummaTutorKit = { ic, calc };

  /** Monta a coluna do tutor dentro de el, para o estado dado. */
  function renderTutor(el, estado) {
    const title = estado === 'vazio' ? '<span data-i18n="vazioTutor">Nova sessão</span>' : '<span data-i18n="sessao">Regra do produto</span>';
    el.innerHTML = `<header class="tutor-head">
        <button type="button" class="sessao" aria-haspopup="menu" title="Sessões">${title}${ic('down')}</button>
        <span class="tutor-tools">
          <button type="button" class="icon-btn" aria-label="Nova sessão" title="Nova sessão" data-i18n-attr="aria-label:novaSessao,title:novaSessao">${ic('nova')}</button>
          <button type="button" class="icon-btn" aria-label="Mais opções" title="Mais opções" data-i18n-attr="aria-label:maisTutor,title:maisTutor">${ic('more')}</button>
        </span></header>
      <div class="conversa" role="log" aria-label="Conversa com o tutor" tabindex="0"><div class="conversa-inner">${CONVERSA[estado]().join('')}</div></div>
      ${composer(estado, el.dataset.calc === 'dentro', el.dataset.composer || document.documentElement.dataset.composer)}${el.dataset.calc === '' ? calc : ''}`;
    const log = el.querySelector('.conversa');
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  }

  /** Estado de cada leitor: carregando no primeiro; erro no segundo; vazio nos dois. */
  function readerState(estado, index) {
    if (estado === 'vazio') return 'vazio';
    if (estado === 'carregando' && index === 0) return 'carregando';
    if (estado === 'erro' && index === 1) return 'erro';
    return 'ok';
  }

  function wireTabs() {
    document.querySelectorAll('[role="tablist"]').forEach((list) => {
      list.addEventListener('click', (event) => {
        const tab = event.target.closest('[role="tab"]');
        if (!tab) return;
        list.querySelectorAll('[role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    const estado = document.documentElement.dataset.estado;
    document.querySelectorAll('[data-pdf]').forEach((stage, i) => window.SummaPdf.renderPdf(stage, stage.dataset.pdf, readerState(estado, Number(stage.dataset.index ?? i))));
    document.querySelectorAll('[data-tutor]').forEach((el) => renderTutor(el, estado));
    wireTabs();
    window.SummaText.apply();
  });
})();
