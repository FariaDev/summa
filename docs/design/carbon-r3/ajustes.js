// Summa · carbon-r3 · Ajustes na direção A.
// O que muda em relação ao app de hoje (capturas 20 a 25 do summa-redesenho):
// toda seção usa a mesma linha (nome e descrição à esquerda, controle à
// direita); campos sempre preenchidos, nunca com borda; opções agrupadas pelo
// que fazem; caminhos como texto com um botão só; nome "Ajustes" em todo lugar.
(() => {
  const ic = (id) => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const chave = (on, label) => `<button type="button" class="chave" role="switch" aria-checked="${on}" aria-label="${label}"></button>`;
  const linha = (nome, desc, ctl, id) => `<div class="linha"><div class="linha-txt"><${id ? `label for="${id}"` : 'b'}>${nome}</${id ? 'label' : 'b'}>${desc ? `<small>${desc}</small>` : ''}</div><div class="linha-ctl">${ctl}</div></div>`;
  const seletor = (id, opts, sel = 0) => `<select id="${id}" class="campo seletor">${opts.map((o, i) => `<option${i === sel ? ' selected' : ''}>${o}</option>`).join('')}</select>`;
  const segs = (opts, sel = 0, label = '') => `<div class="segmentos" role="group" aria-label="${label}">${opts.map((o, i) => `<button type="button" aria-pressed="${i === sel}">${o}</button>`).join('')}</div>`;
  const grupo = (nome, corpo) => `<section class="grupo"><h2 class="grupo-nome">${nome}</h2>${corpo}</section>`;

  const materia = (nome, pasta) => `<div class="materia-linha"><b>${nome}</b><code title="${pasta}">${pasta}</code>
    <span class="linha-ctl"><button type="button" class="btn btn-secondary">Trocar pasta</button><button type="button" class="icon-btn" aria-label="Remover ${nome}" title="Remover">${ic('x')}</button></span></div>`;

  const leitor = (n, nome, termos, extra = '') => `<div class="leitor-cartao"><h2>Leitor ${n}</h2>
    ${linha('Nome do leitor', 'Aparece no cabeçalho do leitor.', `<input id="ln${n}" class="campo" value="${nome}">`, `ln${n}`)}
    ${linha('Abre sozinho PDFs com', 'Trechos do nome do arquivo. Vazio usa o padrão.', `<div class="termos">${termos.map((t) => `<span class="etiqueta">${t}<button type="button" aria-label="Tirar ${t}">${ic('x')}</button></span>`).join('')}<button type="button" class="etiqueta" style="padding-right:8px">${ic('plus')}Termo</button></div>`)}
    ${linha('Numeração impressa', 'Usa o número que está na página, não a posição no PDF.', chave(n === 1, 'Numeração impressa'))}${extra}</div>`;

  const SECOES = {
    materias: ['Matérias', `
      ${materia('Cálculo I', '~/Estudos/Calculo I')}
      ${materia('Física I', '~/Estudos/Fisica I')}
      ${materia('Álgebra Linear', '~/Estudos/Algebra Linear')}
      <p style="margin-top:12px"><button type="button" class="mais">${ic('plus')}Adicionar matéria</button></p>`],
    leitores: ['Leitores', `
      ${linha('Quantos leitores', 'Dois põem o enunciado e o apoio lado a lado.', segs(['Um', 'Dois'], 1, 'Quantos leitores'))}
      ${leitor(1, 'Enunciado', ['Limites', 'Lista'])}
      ${leitor(2, 'Formulário &amp; apoio', ['Formul'])}
      <p style="margin-top:16px"><button type="button" class="mais">${ic('right')}Disposições salvas</button></p>`],
    abas: ['Abas', `
      <div class="abas-previa" aria-hidden="true"><span class="materias" style="display:flex"><span class="tab">Livre</span><span class="tab" aria-selected="true">Cálculo I</span></span>
        <span class="abas"><span class="aba" data-aba="caderno">${ic('caderno')}Caderno</span><span class="aba" data-aba="geogebra">${ic('geogebra')}GeoGebra</span><span class="aba" data-aba="livros">${ic('livros')}Livros</span><span class="aba" data-aba="plano">${ic('plano')}Plano</span></span></div>
      ${linha('Livre', 'Estudo fora das matérias.', chave(true, 'Livre'))}
      ${linha('Caderno', 'Notas e revisão de cada matéria.', chave(true, 'Caderno').replace('class="chave"', 'class="chave" data-liga="caderno"'))}
      ${linha('GeoGebra', 'Desligado, os gráficos continuam no Quadro e no chat.', chave(true, 'GeoGebra').replace('class="chave"', 'class="chave" data-liga="geogebra"'))}
      ${linha('Livros', 'Ler livros com o tutor.', chave(true, 'Livros').replace('class="chave"', 'class="chave" data-liga="livros"'))}
      ${linha('Plano', 'Plano de estudo da matéria.', chave(true, 'Plano').replace('class="chave"', 'class="chave" data-liga="plano"'))}`],
    mesa: ['Recursos da mesa', `
      ${grupo('Estudo', `${linha('Questão ativa e rascunho .xopp', 'Vão junto com cada mensagem.', chave(true, 'Questão ativa'))}
        ${linha('Encerrar por hoje', 'Fecha a sessão com um resumo e retoma de onde parou.', chave(true, 'Encerrar por hoje'))}
        ${linha('Avisar quando o tutor responder sem tentativa', '', chave(true, 'Aviso sem tentativa'))}`)}
      ${grupo('Programa de escrita', `${linha('Conferir', 'Captura a janela do programa de escrita e anexa à mensagem.', chave(true, 'Conferir'))}
        ${linha('Botão para abrir o programa de escrita', '', chave(true, 'Botão do programa'))}`)}
      ${grupo('Ferramentas', `${linha('Calculadora', '', chave(true, 'Calculadora'))}
        ${linha('Botão de referências', 'Esconder o botão não tira os PDFs das mensagens.', chave(true, 'Botão de referências'))}
        ${linha('Buscar também na escrita à mão', 'As páginas com tinta vão ao seu modelo e viram texto na busca.', chave(false, 'Busca na escrita à mão'))}`)}`],
    aparencia: ['Aparência e avisos', `
      ${grupo('Aparência', `${linha('Tema', '', segs(['Claro', 'Escuro', 'Sistema'], 0, 'Tema'))}
        ${linha('Acento', '', '<div class="acentos" role="group" aria-label="Acento"><button type="button" class="acento" aria-pressed="true"><i style="background:#303030"></i>Grafite</button><button type="button" class="acento" aria-pressed="false"><i style="background:#8044ca"></i>Violeta</button></div>')}
        ${linha('Densidade', '', segs(['Confortável', 'Compacta'], 0, 'Densidade'))}
        ${linha('Texto do chat', '', segs(['P', 'M', 'G'], 1, 'Texto do chat'))}
        ${linha('Fórmulas', '', seletor('f1', ['Igual ao texto', 'Maiores']))}
        ${linha('Largura da coluna de leitura', '', seletor('f2', ['Normal', 'Larga', 'Toda a coluna']))}
        ${linha('Página do PDF no escuro', 'Só a exibição muda; o PDF nunca é alterado.', seletor('f3', ['Inverter', 'Manter branca']))}`)}
      ${grupo('Idioma', `${linha('Idioma da Summa', '', seletor('f4', ['Português', 'English']), 'f4')}
        ${linha('Idioma do tutor', '', seletor('f5', ['Acompanhar minhas mensagens', 'Português', 'English']), 'f5')}`)}
      ${grupo('Quando o tutor terminar', `${linha('Som', '', chave(true, 'Som'))}${linha('Notificação', '', chave(true, 'Notificação'))}
        ${linha('Avisar mesmo com a janela em foco', '', chave(false, 'Avisar com a janela em foco'))}`)}`],
    pastas: ['Pastas e programas', `
      ${grupo('Pastas', `${linha('Pasta de estudos', 'Onde ficam as matérias e os dados da Summa.', `<code class="campo campo-mono" title="~/Estudos">~/Estudos</code><button type="button" class="btn btn-secondary">Escolher</button>`)}`)}
      ${grupo('Programa de escrita', `${linha('Programa', 'O Conferir captura a janela dele.', seletor('p1', ['Xournal++', 'Outro programa…']), 'p1')}
        ${linha('Xournal++', '', `<code class="campo campo-mono">/usr/bin/xournalpp</code><button type="button" class="btn btn-secondary">Escolher</button>`)}`)}
      ${grupo('Tutor', `<div class="provedor">${ic('livre')}<span>ChatGPT<small>Não conectado</small></span><button type="button" class="btn btn-secondary">Entrar</button></div>
        <div class="provedor">${ic('livre')}<span>Grok<small>Não conectado</small></span><button type="button" class="btn btn-secondary">Entrar</button></div>
        <div class="provedor"><span class="estado-dot ok" style="margin-left:6px"></span><span>OpenCode Zen<small>Modelos gratuitos · chave guardada no cofre do sistema</small></span><button type="button" class="btn btn-secondary">Trocar chave</button></div>
        <p style="margin-top:12px"><button type="button" class="mais">${ic('plus')}Outro provedor ou chave de API</button></p>
        <div class="aviso-linha">${ic('alert')}<span>As contas ficam no OpenCode, nunca na Summa.</span></div>`)}`],
  };
  const NOTAS = { pastas: 'Os caminhos valem depois de salvar.', aparencia: 'Vale na hora.' };

  function mostrar(id) {
    const [titulo, corpo] = SECOES[id];
    document.getElementById('aj-sec').innerHTML = `<h1>${titulo}</h1>${corpo}`;
    document.querySelectorAll('.aj-nav .sec').forEach((b) => { if (b.dataset.sec === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    document.getElementById('aj-nota').textContent = NOTAS[id] || '';
  }

  document.addEventListener('click', (e) => {
    const sec = e.target.closest('.aj-nav .sec');
    if (sec) mostrar(sec.dataset.sec);
    const ch = e.target.closest('.chave');
    if (ch) {
      ch.setAttribute('aria-checked', String(ch.getAttribute('aria-checked') !== 'true'));
      if (ch.dataset.liga) document.querySelector(`.abas-previa [data-aba="${ch.dataset.liga}"]`).hidden = ch.getAttribute('aria-checked') !== 'true';
    }
    const seg = e.target.closest('.segmentos button, .acentos .acento');
    if (seg) seg.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === seg)));
  });
  document.addEventListener('DOMContentLoaded', () => mostrar(new URLSearchParams(location.search).get('secao') || 'aparencia'));
})();
