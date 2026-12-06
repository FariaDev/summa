// Summa · carbon-r3 · primeira abertura na direção A.
// O que muda em relação ao app de hoje (capturas 10 e 11): o idioma aparece
// uma vez só (saiu do topo); os passos ficam numa lista vertical, como a
// lateral dos Ajustes; a ilustração vira a própria Mesa em miniatura, com a
// região de cada passo destacada; e o Xournal++ aparece ao lado, porque o
// método depende dele. ?passo=1..7 e ?sub=1..4 (Como funciona) abrem direto.
(() => {
  const ic = (id) => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const segs = (opts, sel, label) => `<div class="segmentos" role="group" aria-label="${label}">${opts.map((o, i) => `<button type="button" aria-pressed="${i === sel}">${o}</button>`).join('')}</div>`;
  const campoRot = (rot, ctl) => `<div class="su-campo"><span class="su-rot">${rot}</span>${ctl}</div>`;
  const chave = (on) => `<button type="button" class="chave" role="switch" aria-checked="${on}"></button>`;

  const COMO = [
    ['Abra o material', 'Os PDFs da matéria abrem nos leitores. Até dois, lado a lado.', 'leitores'],
    ['Pergunte ao tutor', 'Ele orienta, mas não dá a resposta antes da sua tentativa.', 'tutor'],
    ['Resolva à mão', 'No Xournal++, ao lado da Summa.', 'xournal'],
    ['Confira', 'Conferir manda a página que você escreveu para o tutor ver.', 'conferir'],
  ];
  const PDFS = [['Apostila.pdf', 0], ['Lista-3.pdf', 1], ['Formulario-derivadas.pdf', 1], ['Prova-2025.pdf', 0]];

  const PASSOS = [
    ['Boas-vindas', () => `<h1>Boas-vindas à Summa.</h1>
      ${campoRot('Idioma', segs(['Português', 'English'], 0, 'Idioma'))}
      ${campoRot('Tema', segs(['Claro', 'Escuro', 'Sistema'], 2, 'Tema'))}
      ${campoRot('Acento', '<div class="acentos" role="group" aria-label="Acento"><button type="button" class="acento" aria-pressed="true"><i style="background:#303030"></i>Grafite</button><button type="button" class="acento" aria-pressed="false"><i style="background:#8044ca"></i>Violeta</button></div>')}`, 'Começar'],
    ['Como funciona', (sub) => `<h1><span class="su-num">${sub + 1}</span>${COMO[sub][0]}</h1><p class="su-txt">${COMO[sub][1]}</p>
      <div class="su-pontos" aria-label="Parte ${sub + 1} de 4">${COMO.map((_, i) => `<i${i === sub ? ' class="on"' : ''}></i>`).join('')}</div>`, 'Próximo'],
    ['Matéria', () => `<h1>Como se chama a matéria?</h1>
      ${campoRot('Nome', '<input class="campo su-grande" value="Cálculo I" aria-label="Nome da matéria">')}
      <p class="su-txt">Dá para criar outras depois, nos Ajustes.</p>`, 'Próximo'],
    ['PDFs', () => `<h1>Onde estão os PDFs?</h1>
      ${campoRot('Pasta', `<div class="su-linha"><code class="campo campo-mono">~/Estudos/Calculo I</code><button type="button" class="btn btn-secondary">Escolher</button></div>`)}
      <div class="su-pdfs"><span class="su-rot">4 PDFs nesta pasta</span>${PDFS.map(([n, l]) => `<div class="su-pdf">${ic('single')}<span>${n}</span><select class="campo seletor" aria-label="Leitor de ${n}"><option${l ? '' : ' selected'}>Enunciado</option><option${l ? ' selected' : ''}>Formulário &amp; apoio</option></select></div>`).join('')}</div>`, 'Próximo'],
    ['Tutor', () => `<h1>Escolha o tutor</h1>
      <div class="provedor">${ic('livre')}<span>ChatGPT<small>Entra com a sua conta</small></span><button type="button" class="btn btn-secondary">Entrar</button></div>
      <div class="provedor">${ic('livre')}<span>Grok<small>Entra com a sua conta</small></span><button type="button" class="btn btn-secondary">Entrar</button></div>
      <div class="provedor"><span class="estado-dot ok" style="margin-left:6px"></span><span>Modelos gratuitos<small>OpenCode Zen · precisa de uma chave grátis</small></span><button type="button" class="btn btn-secondary">Criar chave</button></div>
      <div class="aviso-linha">${ic('alert')}<span>As contas ficam no OpenCode, nunca na Summa. Dá para estudar sem tutor e ligar depois.</span></div>`, 'Próximo'],
    ['Abas', () => `<h1>Quais abas você quer?</h1>
      ${['Caderno', 'GeoGebra', 'Livros', 'Livre', 'Plano'].map((n) => `<div class="linha"><div class="linha-txt"><b>${n}</b></div><div class="linha-ctl">${chave(n !== 'GeoGebra')}</div></div>`).join('')}`, 'Próximo'],
    ['Pronto', () => `<h1>Tudo pronto.</h1>
      <ul class="su-resumo"><li>${ic('check')}Cálculo I, com 4 PDFs</li><li>${ic('check')}Tutor: modelos gratuitos</li><li>${ic('check')}Abas: Caderno, Livros, Livre e Plano</li></ul>`, 'Abrir a mesa'],
  ];

  // Região destacada na Mesa em miniatura, em % da tela de 1440 × 900 da direção A.
  const REGIOES = { leitores: [0, 5, 70, 95], tutor: [70, 5, 30, 75], conferir: [71, 75, 28, 18] };

  let passo = 0;
  let sub = 0;
  function desenhar() {
    const [, corpo, acao] = PASSOS[passo];
    document.getElementById('su-corpo').innerHTML = corpo(sub);
    document.getElementById('su-proximo').textContent = acao;
    document.getElementById('su-voltar').hidden = passo === 0;
    document.getElementById('su-pular').hidden = passo !== 1;
    document.querySelectorAll('.su-passos li').forEach((li, i) => {
      li.classList.toggle('feito', i < passo);
      if (i === passo) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    const regiao = passo === 1 ? COMO[sub][2] : null;
    const box = document.getElementById('su-destaque');
    box.hidden = !REGIOES[regiao];
    if (REGIOES[regiao]) { const [l, t, w, h] = REGIOES[regiao]; Object.assign(box.style, { left: `${l}%`, top: `${t}%`, width: `${w}%`, height: `${h}%` }); }
    document.querySelector('.su-xournal').classList.toggle('on', regiao === 'xournal');
    document.querySelector('.su-previa').classList.toggle('esmaece', Boolean(regiao));
  }
  function andar(d) {
    if (passo === 1 && sub + d >= 0 && sub + d < COMO.length) sub += d;
    else { passo = Math.max(0, Math.min(PASSOS.length - 1, passo + d)); sub = d < 0 && passo === 1 ? COMO.length - 1 : 0; }
    desenhar();
  }

  function escala() {
    const box = document.querySelector('.su-tela');
    const f = box.querySelector('iframe');
    const s = box.clientWidth / 1440;
    box.style.height = `${900 * s}px`;
    f.style.transform = `scale(${s})`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const root = document.documentElement.dataset;
    const q = new URLSearchParams(location.search);
    passo = Math.max(0, Number(q.get('passo') || 1) - 1);
    sub = Math.max(0, Number(q.get('sub') || 1) - 1);
    document.querySelector('.su-passos').innerHTML = PASSOS.map(([n], i) => `<li><span class="n">${i + 1}</span>${n}</li>`).join('');
    document.querySelector('.su-tela iframe').src = `a-mesa.html?bare=1&theme=${root.theme}&os=${root.os}&accent=${root.accent}`;
    document.getElementById('su-proximo').addEventListener('click', () => andar(1));
    document.getElementById('su-voltar').addEventListener('click', () => andar(-1));
    document.getElementById('su-pular').addEventListener('click', () => { passo = 2; sub = 0; desenhar(); });
    document.addEventListener('click', (e) => {
      const seg = e.target.closest('.segmentos button, .acentos .acento');
      if (seg) seg.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === seg)));
      const ch = e.target.closest('.chave');
      if (ch) ch.setAttribute('aria-checked', String(ch.getAttribute('aria-checked') !== 'true'));
    });
    new ResizeObserver(escala).observe(document.querySelector('.su-tela'));
    desenhar();
  });
})();
