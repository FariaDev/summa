/* Revisão da foto antes de enviar, na página do celular: mandar como está (um
   toque) ou cortar pelos cantos da folha, endireitar e clarear. A foto original
   fica guardada até o envio, e o que viaja é a versão `leve` dela. As contas
   moram em `digitalizar.js`. */
function criarRevisao({enviar, textos, preencher, movimento}) {
  /* `LADO_ENVIO` é o maior lado que o OpenCode entrega ao modelo sem reduzir de novo, e o que a
     Summa aceita como está (`MAX_EDGE` em `phone-photo.mjs`): os dois números andam juntos. */
  const LADO_ENVIO = 2000, QUALIDADE = 0.85, TETO_PNG = 1048576;
  const LADO_FONTE = 3200, LADO_BUSCA = 240, LADO_MINI = 360, PERTO = 56, LUPA = 116;
  const el = (id) => document.getElementById(id);
  const main = document.querySelector('main'), secao = el('review'), palco = el('review-stage'), vista = el('review-view'), lupa = el('review-loupe');
  const moldura = el('review-frame').firstElementChild, cantos = [...palco.querySelectorAll('.corner')], botoes = [...secao.querySelectorAll('button')];
  const fila = [];
  let vistas = 0, clarearLigado = true, aberta = false;
  /* A folha que ainda desliza por cima do resultado. */
  let cena = null;
  const cortarCena = () => { cena?.parar(); cena = null; };
  /* `tela`: a foto em pé, do tamanho do envio; `fonte`: ela maior, só para cortar; `quadro`: os quatro cantos em pixels da fonte; `folha`: a versão endireitada. */
  let atual = null;

  const desenhar = (imagem) => {
    vista.width = imagem.width; vista.height = imagem.height;
    vista.style.setProperty('visibility', 'visible');
    const ctx = vista.getContext('2d');
    if (imagem.data) ctx.putImageData(new ImageData(imagem.data, imagem.width, imagem.height), 0, 0);
    else ctx.drawImage(imagem, 0, 0);
  };
  const reduzida = (fonte, lado) => {
    const escala = Math.min(1, lado / Math.max(fonte.width, fonte.height)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(fonte.width * escala)); canvas.height = Math.max(1, Math.round(fonte.height * escala));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(fonte, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
  const pixels = (canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const foto = (arquivo, lado) => new Promise((pronta, falhou) => {
    const url = URL.createObjectURL(arquivo), img = new Image();
    img.onload = () => { try { pronta({canvas: reduzida(img, lado), cabe: Math.max(img.width, img.height) <= lado}); } catch (erro) { falhou(erro); } finally { URL.revokeObjectURL(url); } };
    img.onerror = () => { URL.revokeObjectURL(url); falhou(Error('foto ilegível')); };
    img.src = url;
  });
  const emBlob = (canvas, tipo) => new Promise((pronto) => canvas.toBlob(pronto, tipo, QUALIDADE));

  /* ---------- o que viaja ---------- */
  const leves = new WeakMap(), feitasAqui = new WeakSet();
  async function encolher(arquivo, pronta) {
    const serve = ['image/jpeg', 'image/png'].includes(arquivo.type), {canvas, cabe} = await (pronta || foto(arquivo, LADO_ENVIO));
    if (serve && cabe) return arquivo;
    /* Captura de tela segue PNG, que não borra a letra; foto guardada em PNG pesaria demais. */
    let menor = arquivo.type === 'image/png' ? await emBlob(canvas, 'image/png') : null;
    if (!menor || menor.size > TETO_PNG) menor = await emBlob(canvas, 'image/jpeg');
    return menor && (!serve || menor.size < arquivo.size) ? menor : arquivo;
  }
  /** A foto no tamanho do envio, feita uma vez só. A que o celular não desenha vai como está, e a Summa responde se o tipo não serve. */
  function leve(arquivo, pronta) {
    if (!leves.has(arquivo)) leves.set(arquivo, encolher(arquivo, pronta).catch(() => arquivo));
    return leves.get(arquivo);
  }

  function modo(nome) {
    cortarCena();
    secao.dataset.mode = nome;
    palco.classList.remove('dragging');
    const dica = nome === 'corners' ? (atual.achou ? textos.cornersFound : textos.cornersHint) : '';
    el('review-hint').textContent = dica;
    el('review-title').textContent = nome === 'corners' ? textos.cornersTitle : vistas + fila.length > 1 ? preencher(textos.reviewOf, {n: vistas, total: vistas + fila.length}) : textos.reviewTitle;
    el('review-all').textContent = preencher(textos.sendAll, {n: fila.length + 1});
    el('review-all').hidden = nome !== 'photo' || !fila.length;
    el('review-scan').textContent = nome === 'result' ? textos.adjust : textos.scan;
    el('review-title').focus({preventScroll: true});
    scrollTo(0, 0);
  }

  async function proxima() {
    cortarCena();
    if (atual?.fonte) atual.fonte.width = atual.fonte.height = 0;
    atual = null;
    if (!fila.length) { fechar(); return; }
    const arquivo = fila.shift();
    vistas++;
    ocupar(true);
    try {
      const pronta = await foto(arquivo, LADO_ENVIO);
      atual = {arquivo, tela: pronta.canvas, fonte: null, quadro: null, achou: false, folha: null, clara: null};
      leve(arquivo, pronta);
    } catch {
      enviar([arquivo]);
      return proxima();
    } finally { ocupar(false); }
    main.dataset.review = 'on';
    desenhar(atual.tela);
    modo('photo');
  }
  function fechar() {
    vistas = 0;
    aberta = false;
    delete main.dataset.review;
    vista.width = vista.height = 0;
  }
  const ocupar = (sim) => { secao.classList.toggle('busy', sim); for (const botao of botoes) botao.disabled = sim; };
  /* Deixa a tela mostrar "ocupado" antes da conta, que segura o navegador por um instante. */
  const pensar = (conta) => { ocupar(true); setTimeout(async () => { try { await conta(); } finally { ocupar(false); } }, 40); };

  /* ---------- cantos ---------- */
  function pintarQuadro() {
    const {width, height} = atual.fonte;
    el('review-frame').setAttribute('viewBox', `0 0 ${width} ${height}`);
    moldura.setAttribute('d', `M0 0H${width}V${height}H0ZM${atual.quadro.map((p) => p.join(' ')).join('L')}Z`);
    cantos.forEach((canto, i) => {
      canto.style.setProperty('left', `${atual.quadro[i][0] / width * 100}%`);
      canto.style.setProperty('top', `${atual.quadro[i][1] / height * 100}%`);
    });
  }
  async function abrirCantos() {
    atual.fonte ??= await foto(atual.arquivo, LADO_FONTE).then(({canvas}) => canvas, () => reduzida(atual.tela, LADO_FONTE));
    const {width: w, height: h} = atual.fonte;
    if (!atual.quadro) {
      const menor = reduzida(atual.fonte, LADO_BUSCA), achado = acharCantos(pixels(menor));
      atual.achou = !!achado;
      const x = w * 0.08, y = h * 0.08;
      atual.quadro = achado ? achado.map(([u, v]) => [u * w / menor.width, v * h / menor.height]) : [[x, y], [w - x, y], [w - x, h - y], [x, h - y]];
    }
    desenhar(atual.fonte);
    pintarQuadro();
    modo('corners');
  }
  /** Leva os cantos `quais` do quadro `de` por (dx, dy), sem sair da foto nem cruzar os lados. */
  function mover(de, quais, dx, dy) {
    const {width: w, height: h} = atual.fonte;
    const novo = de.map(([x, y], i) => (quais.includes(i) ? [Math.min(w, Math.max(0, x + dx)), Math.min(h, Math.max(0, y + dy))] : [x, y]));
    if (!quadroValido(novo, w, h)) return;
    atual.quadro = novo;
    pintarQuadro();
  }
  /* O dedo pega o canto mais perto, ou o lado inteiro; arrasta de onde tocou, sem tapar o canto. */
  function pegar(x, y) {
    const escala = vista.clientWidth / atual.fonte.width, q = atual.quadro.map(([u, v]) => [u * escala, v * escala]);
    const longe = q.map(([u, v]) => Math.hypot(u - x, v - y)), canto = longe.indexOf(Math.min(...longe));
    if (longe[canto] <= PERTO) return [canto];
    const lados = q.map((a, i) => {
      const b = q[(i + 1) % 4], vx = b[0] - a[0], vy = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy)));
      return Math.hypot(a[0] + vx * t - x, a[1] + vy * t - y);
    });
    const lado = lados.indexOf(Math.min(...lados));
    return lados[lado] <= PERTO / 2 ? [lado, (lado + 1) % 4] : null;
  }
  function pintarLupa(canto) {
    const [x, y] = atual.quadro[canto], {width, height} = atual.fonte, lado = 40 / vista.clientWidth * width, densidade = Math.min(3, devicePixelRatio || 1);
    lupa.width = lupa.height = LUPA * densidade;
    const ctx = lupa.getContext('2d'), total = lupa.width;
    ctx.fillStyle = '#777'; ctx.fillRect(0, 0, total, total);
    ctx.drawImage(atual.fonte, x - lado / 2, y - lado / 2, lado, lado, 0, 0, total, total);
    ctx.lineWidth = 2 * densidade; ctx.strokeStyle = getComputedStyle(main).getPropertyValue('--brand');
    ctx.beginPath();
    for (const outro of [(canto + 3) % 4, (canto + 1) % 4]) {
      const [u, v] = atual.quadro[outro];
      ctx.moveTo(total / 2, total / 2); ctx.lineTo(total / 2 + (u - x) / lado * total, total / 2 + (v - y) / lado * total);
    }
    ctx.stroke();
    lupa.classList.toggle('right', x < width / 2);
  }
  let arrasto = null;
  palco.addEventListener('pointerdown', (toque) => {
    if (secao.dataset.mode !== 'corners' || arrasto) return;
    const caixa = vista.getBoundingClientRect(), quais = pegar(toque.clientX - caixa.left, toque.clientY - caixa.top);
    if (!quais) return;
    toque.preventDefault();
    palco.setPointerCapture(toque.pointerId);
    arrasto = {id: toque.pointerId, x: toque.clientX, y: toque.clientY, quais, de: atual.quadro, escala: atual.fonte.width / caixa.width};
    if (quais.length === 1) { palco.classList.add('dragging'); pintarLupa(quais[0]); }
  });
  palco.addEventListener('pointermove', (toque) => {
    if (toque.pointerId !== arrasto?.id) return;
    mover(arrasto.de, arrasto.quais, (toque.clientX - arrasto.x) * arrasto.escala, (toque.clientY - arrasto.y) * arrasto.escala);
    if (arrasto.quais.length === 1) pintarLupa(arrasto.quais[0]);
  });
  for (const fim of ['pointerup', 'pointercancel']) palco.addEventListener(fim, (toque) => { if (toque.pointerId === arrasto?.id) { arrasto = null; palco.classList.remove('dragging'); } });
  cantos.forEach((canto, i) => canto.addEventListener('keydown', (tecla) => {
    const [dx, dy] = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[tecla.key] || [0, 0];
    if (!dx && !dy) return;
    tecla.preventDefault();
    mover(atual.quadro, [i], dx * atual.fonte.width / 100, dy * atual.fonte.width / 100);
  }));

  /* ---------- resultado ---------- */
  function pintarFolha() {
    if (clarearLigado) atual.clara ??= clarear(atual.folha);
    desenhar(clarearLigado ? atual.clara : atual.folha);
    vista.setAttribute('aria-label', textos.resultAlt);
  }
  async function comoArquivo() {
    const blob = await emBlob(vista, 'image/jpeg');
    if (!blob) return atual.arquivo;
    const arquivo = new File([blob], 'folha.jpg', {type: 'image/jpeg'});
    leves.set(arquivo, Promise.resolve(arquivo));
    feitasAqui.add(arquivo);
    return arquivo;
  }

  /** A foto sobe e some do lugar dela; quem vem depois já está por baixo. */
  function despachar() {
    if (movimento.primeira('subir') && vistas === 1) movimento.subir(vista);
    vista.style.setProperty('visibility', 'hidden');
  }
  el('review-send').addEventListener('click', async () => {
    cortarCena();
    despachar();
    if (secao.dataset.mode !== 'result') enviar([atual.arquivo]);
    else {
      ocupar(true);
      enviar([await comoArquivo()]);
    }
    proxima();
  });
  el('review-all').addEventListener('click', () => { despachar(); enviar([atual.arquivo, ...fila.splice(0)]); proxima(); });
  el('review-scan').addEventListener('click', () => pensar(abrirCantos));
  el('review-drop').addEventListener('click', proxima);
  /** Troca para o resultado, ainda vazio e já do tamanho certo, com a folha deslizando por cima até o lugar dele. */
  function deslizar() {
    const {solta: fundo, caixa} = movimento.copia(vista), {solta: folha} = movimento.copia(vista), escala = caixa.width / atual.fonte.width;
    modo('result');
    Object.assign(vista, tamanhoDaFolha(atual.quadro, LADO_ENVIO));
    cena = movimento.endireitar({folha, fundo, caixa, cantos: atual.quadro.map(([x, y]) => [x * escala, y * escala]), alvo: vista});
  }
  el('review-done').addEventListener('click', () => {
    if (movimento.primeira('folha') && vistas === 1) deslizar();
    pensar(() => {
      try {
        atual.folha = endireitar(pixels(atual.fonte), atual.quadro, LADO_ENVIO);
        atual.clara = null;
        pintarFolha();
      } catch (erro) {
        desenhar(atual.fonte);
        modo('corners');
        throw erro;
      }
      if (cena) cena.mostrar(); else modo('result');
    });
  });
  el('review-whole').addEventListener('click', () => {
    const {width: w, height: h} = atual.fonte;
    atual.quadro = [[0, 0], [w, 0], [w, h], [0, h]];
    pintarQuadro();
  });
  for (const id of ['review-back', 'review-original']) el(id).addEventListener('click', () => { desenhar(atual.tela); vista.setAttribute('aria-label', textos.reviewTitle); modo('photo'); });
  el('review-clean').addEventListener('change', (troca) => { clarearLigado = troca.target.checked; pensar(pintarFolha); });

  return {
    leve,
    /** Já existe a versão que viaja? */
    pronta: (arquivo) => leves.has(arquivo),
    /** Solta a versão que viaja; `leve` a refaz a partir do arquivo. */
    esquecer: (arquivo) => leves.delete(arquivo),
    /** A folha digitalizada não está guardada no aparelho. */
    soAqui: (arquivo) => feitasAqui.has(arquivo),
    /** A foto em tamanho de miniatura, ou null se o celular não a desenha. */
    miniatura: (arquivo) => leve(arquivo).then((menor) => foto(menor, LADO_MINI)).then(({canvas}) => emBlob(canvas, 'image/jpeg')).catch(() => null),
    abrir(arquivos) {
      if (!arquivos.length) return;
      fila.push(...arquivos);
      if (!aberta) { aberta = true; proxima(); } else if (atual) modo(secao.dataset.mode);
    },
  };
}
