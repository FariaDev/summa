// Summa · carbon-r3 · versão D (a questão no centro). Monta a lista de
// questões, marca a questão aberta na página do PDF e troca o cabeçalho do
// tutor para a questão. ?q=1..6 escolhe a questão.
(() => {
  const ic = (id) => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const Q = [
    ['Derive f(x) = 3x⁴ − 2x', 'feita', 'Conferida'],
    ['Derive g(x) = eˣ cos x', 'rever', 'Rever: sinal de g′'],
    ['Derive h(x) = ln(x² + 1)', 'andando', 'Em andamento'],
    ['Reta tangente a y = x³ em x = 1', '', 'Não tentada'],
    ['p(x) = x / (x² + 1) é crescente onde?', '', 'Não tentada'],
    ['Mostre que (tg x)′ = sec² x', '', 'Não tentada'],
  ];
  const q = Math.min(6, Math.max(1, Number(new URLSearchParams(location.search).get('q') || 2)));
  document.addEventListener('DOMContentLoaded', () => {
    const vazio = document.documentElement.dataset.estado === 'vazio';
    const lista = document.querySelector('.q-lista');
    lista.innerHTML = vazio ? '' : Q.map(([t, e, rot], i) => `<li><button type="button" class="q"${i + 1 === q ? ' aria-current="true"' : ''}>
      <span class="q-n">${i + 1}</span><span class="q-txt">${t}</span><span class="q-est ${e}">${rot}</span></button></li>`).join('');
    if (vazio) lista.innerHTML = '<li class="reader-notice" style="margin-top:8vh"><p>Abra uma lista e a Summa separa as questões.</p><button type="button" class="btn btn-secondary">Abrir lista</button></li>';
    const feitas = Q.filter(([, e]) => e === 'feita').length;
    document.querySelector('.q-prog').innerHTML = vazio ? '' : `<span>${feitas} de ${Q.length} conferidas</span><span class="barra"><i style="width:${(feitas / Q.length) * 100}%"></i></span>`;
    document.querySelectorAll('.centro .pdf-page ol').forEach((ol) => ol.children[q - 1]?.classList.add('alvo'));
    document.querySelectorAll('.q-curto').forEach((s) => { s.textContent = `${feitas}/${Q.length}`; });
    const head = document.querySelector('.tutor .tutor-head .sessao');
    if (head && !vazio) head.outerHTML = `<div class="tutor-q"><b>Questão ${q}</b><small>${Q[q - 1][2]} · 2 conversas</small></div>`;
    document.addEventListener('click', (e) => {
      const b = e.target.closest('.q');
      if (b) { const u = new URL(location.href); u.searchParams.set('q', [...lista.querySelectorAll('.q')].indexOf(b) + 1); location.href = u; }
    });
  });
})();
