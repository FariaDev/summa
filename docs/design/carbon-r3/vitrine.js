// Summa · carbon-r3 · molduras de comparar, estados e meia tela.
// Cada tela entra num iframe no tamanho real e é reduzida por escala, para
// o que se vê ser o desenho em 1440, 1024 ou 960 px, não um layout espremido.
(() => {
  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  const DIRS = [['a', 'A. Mesa afinada', 'a-mesa.html'], ['b', 'B. Margem', 'b-margem.html'], ['c', 'C. Foco', 'c-foco.html'], ['d', 'D. A questão no centro', 'd-questao.html'], ['e', 'E. A Summa ao lado', 'e-lado.html']];
  const ATUAL = ['atual', 'Hoje (captura do app)'];
  const ESTADOS = [['conversa', 'Conversa'], ['longa', 'Resposta longa com fórmulas'], ['dezenas', 'Dezenas de mensagens'],
    ['carregando', 'Carregando'], ['erro', 'Erro'], ['vazio', 'Vazio'], ['desligado', 'Tutor desligado']];
  const file = (id) => DIRS.find(([d]) => d === id)[2];
  const src = (id, extra = '') => `${file(id)}?bare=1&theme=${root.dataset.theme}&os=${root.dataset.os}&lang=${root.dataset.lang}${extra}`;
  const atualImg = (w) => {
    const dark = root.dataset.theme === 'dark';
    if (w === 1440) return dark ? 'capturas-atuais/02-principal-1440-escuro.png' : 'capturas-atuais/01-principal-1440-claro.png';
    return dark ? 'capturas-atuais/03-principal-1024-escuro.png' : 'capturas-atuais/04-principal-1024-claro.png';
  };

  function fill(select, options, value) {
    for (const [v, t] of options) select.add(new Option(t, v, false, v === value));
    select.addEventListener('change', () => { params.set(select.id, select.value); location.replace(`?${params}`); });
  }
  /** Põe uma tela de w × h dentro de box, reduzida para caber na largura. */
  function frame(box, w, h, node) {
    const scale = box.clientWidth / w;
    box.style.height = `${h * scale}px`;
    Object.assign(node.style, { width: `${w}px`, height: `${h}px`, transform: `scale(${scale})` });
    box.append(node);
  }
  const iframe = (url, title) => Object.assign(document.createElement('iframe'), { src: url, title, loading: 'lazy' });
  const height = (w) => (w === 1440 ? 900 : 680);

  function comparar() {
    const all = [ATUAL, ...DIRS];
    const esq = params.get('esq') || 'atual';
    const dir = params.get('dir') || 'a';
    const w = Number(params.get('w') || 1440);
    fill(document.getElementById('esq'), all, esq);
    fill(document.getElementById('dir'), all, dir);
    document.getElementById('w').value = String(w);
    document.getElementById('w').addEventListener('change', (e) => { params.set('w', e.target.value); location.replace(`?${params}`); });
    for (const id of [esq, dir]) {
      const par = document.createElement('section');
      par.className = 'par';
      par.innerHTML = `<h2>${all.find(([d]) => d === id)[1]}</h2><div class="tela"></div>`;
      document.getElementById('pares').append(par);
      const node = id === 'atual' ? Object.assign(document.createElement('img'), { src: atualImg(w), alt: 'Tela principal de hoje' }) : iframe(src(id), id);
      frame(par.querySelector('.tela'), w, height(w), node);
    }
  }

  function estados() {
    const dir = params.get('dir') || 'a';
    const w = Number(params.get('w') || 1024);
    fill(document.getElementById('dir'), DIRS, dir);
    document.getElementById('w').value = String(w);
    document.getElementById('w').addEventListener('change', (e) => { params.set('w', e.target.value); location.replace(`?${params}`); });
    for (const [id, nome] of ESTADOS) {
      const par = document.createElement('section');
      par.className = 'par';
      par.innerHTML = `<h2>${nome}</h2><div class="tela"></div>`;
      document.getElementById('pares').append(par);
      frame(par.querySelector('.tela'), w, height(w), iframe(src(dir, `&estado=${id}`), nome));
    }
  }

  function lado() {
    const dir = params.get('dir') || 'c';
    const w = Number(params.get('w') || 1920);
    const h = w === 1920 ? 1080 : 900;
    // A E já traz o Xournal++ na própria página: aqui entram só as que ocupam a tela inteira.
    fill(document.getElementById('dir'), DIRS.filter(([d]) => d !== 'e'), dir);
    document.getElementById('w').value = String(w);
    document.getElementById('w').addEventListener('change', (e) => { params.set('w', e.target.value); location.replace(`?${params}`); });
    const monitor = document.getElementById('monitor');
    monitor.style.setProperty('--ratio', `${w}/${h}`);
    const scale = monitor.clientWidth / w;
    const summa = document.getElementById('summa');
    summa.src = src(dir);
    Object.assign(summa.style, { width: `${w / 2}px`, height: `${h}px`, transform: `scale(${scale})` });
    const xo = document.getElementById('xournal');
    Object.assign(xo.style, { width: `${w / 2}px`, height: `${h}px`, left: `${(w / 2) * scale}px`, transform: `scale(${scale})` });
  }

  const PAGES = { comparar, estados, lado };
  document.addEventListener('DOMContentLoaded', () => PAGES[document.body.dataset.pagina]());
})();
