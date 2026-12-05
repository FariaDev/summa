// Summa · carbon-r3 · abas da mesa na direção A: Caderno, GeoGebra, Livros,
// Livre e o Plano (que abre por cima da mesa, como no app de hoje, #110).
// ?aba=caderno|geogebra|livros|livre|plano escolhe a aba; ?vazio=1 mostra o
// estado vazio de Caderno e Livros.
(() => {
  const ic = (id) => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const m = (s) => `<math>${s}</math>`;
  const vazio = () => new URLSearchParams(location.search).has('vazio');
  const head = (titulo, extra = '') => `<header class="leitor-head area-head"><span class="area-titulo">${titulo}</span>${extra}</header>`;

  const cartao = `<article class="revisao-cartao">
      <p class="revisao-fonte">Da sessão "Regra do produto", 3 dez.</p>
      <h2>Por que ${m('<mo>(</mo><mi>f</mi><mi>g</mi><mo>)</mo><mo lspace="0" rspace="0">′</mo>')} não é ${m('<mi>f</mi><mo lspace="0" rspace="0">′</mo><mi>g</mi><mo lspace="0" rspace="0">′</mo>')}?</h2>
      <p class="revisao-dica">Tente responder no Xournal++ antes de virar.</p>
      <button type="button" class="btn btn-secondary revisao-virar">Mostrar a resposta <kbd>Espaço</kbd></button>
      <div class="revisao-notas" role="group" aria-label="Como foi"><button type="button" class="btn btn-secondary">De novo</button><button type="button" class="btn btn-secondary">Difícil</button><button type="button" class="btn btn-secondary">Bom</button><button type="button" class="btn btn-secondary">Fácil</button></div>
    </article>`;
  const NOTAS = [['Regra do produto: derivar cada fator e somar', 'Sessão de 3 dez · Apostila, p. 12'], ['Sinal da derivada de cos x', 'Sessão de 3 dez · Lista 3, questão 2'], ['Limite fundamental sen x / x', 'Sessão de 1 dez · Apostila, p. 4'], ['Reta tangente: ponto e inclinação', 'Sessão de 28 nov · Lista 3, questão 4'], ['Quociente: o sinal fica no numerador', 'Sessão de 28 nov · Apostila, p. 13']];

  function caderno() {
    const corpo = vazio()
      ? `<div class="reader-notice"><p>Nada guardado ainda.</p><p class="sub">Toque em ${ic('bookmark')} numa resposta do tutor para guardar.</p></div>`
      : `<div class="caderno-corpo"><div class="revisao-fila"><span>3 para revisar hoje</span><span class="barra"><i style="width:33%"></i></span><span>1 de 3</span></div>${cartao}</div>`;
    return `${head('Caderno', `<div class="segmentos" role="group" aria-label="Caderno"><button type="button" aria-pressed="true">Revisão <span class="badge">${vazio() ? 0 : 3}</span></button><button type="button" aria-pressed="false">Notas <span class="badge">${vazio() ? 0 : 5}</span></button></div><span style="flex:1"></span>`)}
      <div class="stage area-palco">${corpo}</div>`;
  }

  function geogebra() {
    // f(x) = x³ e a tangente em A = (1, 1), y = 3x − 2; 1 unidade = 120px em x e 60px em y.
    const X = (x) => 400 + x * 120;
    const Y = (y) => 240 - y * 60;
    const grade = Array.from({ length: 21 }, (_, i) => `<path d="M${i * 60 - 200} 0V480M0 ${i * 60 - 360}H800"/>`).join('');
    const curva = Array.from({ length: 77 }, (_, i) => { const x = -1.9 + i * 0.05; return `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(x ** 3).toFixed(1)}`; }).join('');
    const reta = `M${X(0)} ${Y(-2)}L${X(2.2)} ${Y(4.6)}`;
    return `${head('GeoGebra', `<span style="flex:1"></span><button type="button" class="btn btn-secondary">${ic('conferir')}Enviar a tela ao tutor</button>`)}
      <div class="stage area-palco ggb"><svg viewBox="0 0 800 480" preserveAspectRatio="xMidYMid slice" aria-label="Applet do GeoGebra (ilustração)" role="img">
        <g class="ggb-grade">${grade}</g><path class="ggb-eixo" d="M0 240H800M400 0V480"/>
        <path class="ggb-f" d="${curva}"/>
        <path class="ggb-t" d="${reta}"/><circle class="ggb-p" cx="${X(1)}" cy="${Y(1)}" r="6"/><text x="${X(1) + 14}" y="${Y(1) + 22}">A = (1, 1)</text></svg>
        <div class="ggb-algebra"><b>Álgebra</b><p>f(x) = x³</p><p>A = (1, 1)</p><p>t: y = 3x − 2</p></div></div>`;
  }

  const LIVROS = [['Cálculo', 'Volume 1', 'J. Stewart', 42], ['Um Curso de Cálculo', 'Volume 1', 'H. L. Guidorizzi', 12], ['Álgebra Linear', '', 'J. L. Boldrini', 0], ['Física Básica', 'Mecânica', 'H. M. Nussenzveig', 67]];
  function livros() {
    const capas = LIVROS.map(([t, s, a, p]) => `<button type="button" class="livro"><span class="capa"><b>${t}</b>${s ? `<i>${s}</i>` : ''}<small>${a}</small></span>
      <span class="livro-txt"><b>${t}</b><small>${p ? `${p}% lido` : 'Não começado'}</small></span>${p ? `<span class="barra"><i style="width:${p}%"></i></span>` : ''}</button>`).join('');
    const add = `<button type="button" class="livro livro-add"><span class="capa">${ic('plus')}<b>Adicionar livro</b><small>PDF ou EPUB</small></span></button>`;
    return `${head('Livros', `<span style="flex:1"></span><label class="campo" style="width:220px">${ic('search')}<input placeholder="Buscar nos livros" style="all:unset;flex:1"></label>`)}
      <div class="stage area-palco"><div class="estante">${vazio() ? add : capas + add}</div></div>`;
  }

  function livre() {
    return `${head('Livre', `<span class="area-sub">Estudo sem matéria</span><span style="flex:1"></span><button type="button" class="btn btn-secondary">${ic('folder')}Criar matéria com esta conversa</button>`)}
      <div class="stage area-palco livre-palco"><div class="soltar">${ic('folder')}<p>Solte um PDF aqui</p><button type="button" class="btn btn-secondary">Escolher um arquivo</button></div></div>`;
  }

  function mesa() {
    return `${head('<span class="doc-rotulo">Enunciado</span> <span class="doc-nome">Apostila.pdf</span>', '<span class="pagina"><input value="12" aria-label="Página"><span>/ 64</span></span>')}<div class="stage" data-pdf="apostila"></div>`;
  }

  const TAREFAS = [[true, 'Ler 2.3 Regra do produto', 'Apostila, p. 12'], [false, 'Lista 3, questões 1 a 3', 'Lista-3, p. 1'], [false, 'Rever o limite fundamental', 'Apostila, p. 4'], [false, 'Lista 3, questões 4 a 6', 'Lista-3, p. 1']];
  const plano = () => `<div class="plano" role="dialog" aria-label="Plano de Cálculo I">
      <header><b>Plano</b><span class="area-sub">Cálculo I</span><button type="button" class="icon-btn sm" aria-label="Fechar">${ic('x')}</button></header>
      <div class="plano-agora"><small>Agora</small><b>Lista 3, questões 1 a 3</b><button type="button" class="link">Abrir Lista-3, p. 1</button></div>
      <ul class="plano-lista">${TAREFAS.map(([ok, t, onde]) => `<li><button type="button" class="check" role="checkbox" aria-checked="${ok}" aria-label="${t}">${ok ? ic('check') : ''}</button><span${ok ? ' class="feita"' : ''}>${t}</span><button type="button" class="onde">${onde}</button></li>`).join('')}</ul>
      <button type="button" class="mais">${ic('plus')}Tarefa</button>
      <label class="plano-notas"><small>Anotações</small><textarea rows="3">Prova dia 12. Pedir ao tutor uma questão parecida com a 5.</textarea></label></div>`;

  const ABAS = { caderno, geogebra, livros, livre, mesa };
  function ir(aba) {
    const area = document.getElementById('area');
    const base = aba === 'plano' ? 'mesa' : aba;
    area.innerHTML = ABAS[base]() + (aba === 'plano' ? plano() : '');
    area.className = `area area-${base}`;
    area.querySelectorAll('[data-pdf]').forEach((s) => window.SummaPdf.renderPdf(s, s.dataset.pdf, 'ok'));
    document.querySelectorAll('[data-ir]').forEach((b) => {
      const on = b.dataset.ir === aba || (aba === 'plano' && b.dataset.ir === 'mesa');
      if (b.classList.contains('tab')) b.setAttribute('aria-selected', String(on));
      else b.setAttribute('aria-pressed', String(b.dataset.ir === aba));
    });
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-ir]'); if (b) ir(b.dataset.ir); });
  document.addEventListener('DOMContentLoaded', () => ir(new URLSearchParams(location.search).get('aba') || 'caderno'));
})();
