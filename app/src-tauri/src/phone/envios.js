/* O que saiu do celular nesta sessão: a grade de miniaturas, a foto grande ao
   tocar e o Reenviar. A grade guarda só miniaturas; as fotos prontas para
   reenviar têm um teto de memória, e as mais antigas o liberam. A que veio da
   câmera ou da galeria continua no aparelho e é preparada de novo; da folha
   digitalizada, que só existia aqui, fica a miniatura. */
function criarEnvios({textos, preencher, revisao, movimento, enfileirar, retomar, TETO = 41943040}) {
  const el = (id) => document.getElementById(id);
  const main = document.querySelector('main'), grade = el('sent'), titulo = document.querySelector('.sent-title'), foto = el('view-photo');
  const lista = [], itens = new Map(), refeitas = new Map();
  let vendo = null, urlGrande = '';

  const nome = {enviando: textos.sendingAlt, enviada: textos.sentAlt, falhou: textos.failedAlt};
  function marcar(envio, estado, motivo = '') {
    envio.estado = estado; envio.motivo = motivo;
    envio.botao.dataset.estado = estado;
    envio.botao.setAttribute('aria-label', preencher(nome[estado], {n: envio.n}));
    titulo.hidden = !lista.some((um) => um.estado === 'enviada');
    el('sent-hint').hidden = !lista.some((um) => um.estado !== 'enviando');
    if (vendo === envio) descrever();
  }

  /* ---------- a grade ---------- */
  function nova(arquivo) {
    const envio = {n: lista.length + 1, arquivo, botao: document.createElement('button'), mini: '', peso: 0, naFila: true, estado: '', motivo: ''};
    const img = document.createElement('img'), feito = document.createElement('span'), falta = document.createElement('span');
    envio.botao.type = 'button'; envio.botao.className = 'thumb';
    img.alt = ''; img.hidden = true;
    feito.className = 'done'; feito.append(el('done-mark').content.cloneNode(true));
    falta.className = 'missed'; falta.textContent = '!';
    envio.botao.append(img, feito, falta);
    envio.botao.addEventListener('click', () => abrir(envio));
    lista.push(envio);
    grade.append(envio.botao);
    return envio;
  }
  /** Desenha a miniatura da foto, a partir da versão que viaja; chame com ela pronta. */
  async function pintar(arquivo) {
    const envio = lista.find((um) => um.arquivo === arquivo);
    if (!envio || envio.pintando) return;
    envio.pintando = true;
    const pequena = await revisao.miniatura(arquivo);
    if (pequena) {
      const img = envio.botao.firstElementChild;
      img.src = envio.mini = URL.createObjectURL(pequena);
      img.hidden = false;
    }
    await pesar(envio);
  }
  /** Quanto a versão que viaja ocupa na memória; a que segue como veio está no aparelho. */
  async function pesar(envio) {
    const {arquivo} = envio;
    if (!arquivo || !revisao.pronta(arquivo)) return;
    const leve = await revisao.leve(arquivo);
    if (!envio.arquivo || !revisao.pronta(arquivo)) return;
    envio.peso = leve !== arquivo || revisao.soAqui(arquivo) ? leve.size : 0;
    podar();
  }
  /** Solta as fotos prontas mais antigas até caber no teto. */
  function podar() {
    let total = lista.reduce((soma, um) => soma + um.peso, 0);
    for (const envio of lista) {
      if (total <= TETO) return;
      if (!envio.peso || envio.naFila || envio === vendo) continue;
      total -= envio.peso;
      envio.peso = 0;
      revisao.esquecer(envio.arquivo);
      if (revisao.soAqui(envio.arquivo)) envio.arquivo = null;
    }
  }

  /* ---------- a foto grande ---------- */
  function descrever() {
    const {estado, motivo, arquivo, n} = vendo;
    el('view-title').textContent = preencher(textos.viewTitle, {n});
    el('view-status').textContent = !arquivo ? textos.viewSmall : estado === 'enviada' ? textos.viewSent : estado === 'enviando' ? textos.viewSending : motivo || textos.viewFailed;
    el('view-status').classList.toggle('bad', estado === 'falhou');
    el('view-resend').hidden = !arquivo || estado === 'enviando';
  }
  async function abrir(envio) {
    vendo = envio;
    foto.src = envio.mini;
    foto.hidden = !envio.mini;
    main.dataset.view = 'on';
    descrever();
    el('view-title').focus({preventScroll: true});
    scrollTo(0, 0);
    if (!envio.arquivo || !envio.mini) return;
    const grande = await revisao.leve(envio.arquivo);
    if (vendo !== envio) return;
    urlGrande = URL.createObjectURL(grande);
    foto.src = urlGrande;
  }
  function fechar() {
    const envio = vendo;
    if (!envio) return;
    vendo = null;
    delete main.dataset.view;
    foto.removeAttribute('src');
    URL.revokeObjectURL(urlGrande);
    urlGrande = '';
    if (!envio.peso && envio.arquivo && !envio.naFila) revisao.esquecer(envio.arquivo);
    envio.botao.focus({preventScroll: true});
    envio.botao.scrollIntoView({block: 'nearest'});
  }
  el('view-close').addEventListener('click', fechar);
  addEventListener('keydown', (tecla) => { if (tecla.key === 'Escape') fechar(); });
  /* Reenviar é um envio novo, com outro número: a Summa responde "já tenho" ao número repetido. */
  el('view-resend').addEventListener('click', () => {
    const envio = vendo;
    if (movimento.primeira('subir') && !foto.hidden) movimento.subir(foto);
    fechar();
    if (envio.naFila) { retomar(); return; }
    refeitas.set(envio.arquivo, envio);
    enfileirar([envio.arquivo]);
  });

  /* ---------- a fila conta o que aconteceu ---------- */
  return {
    pintar,
    adicionar(item) {
      const envio = refeitas.get(item.file) || nova(item.file);
      refeitas.delete(item.file);
      envio.naFila = true;
      itens.set(item, envio);
      marcar(envio, 'enviando');
      if (revisao.pronta(item.file)) pintar(item.file);
    },
    chegou(item) {
      const envio = itens.get(item);
      itens.delete(item);
      envio.naFila = false;
      envio.botao.classList.remove('riscar');
      if (movimento.primeira('visto')) envio.botao.classList.add('riscar');
      marcar(envio, 'enviada');
      void pesar(envio);
    },
    recusada(item, motivo) {
      const envio = itens.get(item);
      itens.delete(item);
      envio.naFila = false;
      marcar(envio, 'falhou', motivo);
      void pesar(envio);
    },
    /** A rede caiu (`true`) ou o envio recomeçou: as que esperam na fila mudam de cara. */
    paradas(sim) {
      for (const envio of itens.values()) if ((envio.estado === 'falhou') !== sim) marcar(envio, sim ? 'falhou' : 'enviando', sim ? textos.network : '');
    },
  };
}
