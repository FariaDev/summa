/* Roda dentro da página, igual nas duas versões, pelo canal `prova-medicao`.
   Só usa o que existe nas duas: conversa, campo de mensagem e matérias. */
(async () => {
  const q = (s) => document.querySelector(s);
  const w = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const quadro = () => new Promise((ok) => requestAnimationFrame(ok));
  const pintado = async () => { await quadro(); await new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = ok; c.port2.postMessage(0); }); };
  const ate = async (f, ms = 40000) => { const fim = Date.now() + ms; let v; while (!(v = f())) { if (Date.now() > fim) throw Error('esperou demais: ' + f); await quadro(); } return v; };
  const ordenar = (l) => [...l].sort((a, b) => a - b);
  const p = (l, f) => ordenar(l)[Math.min(l.length - 1, Math.floor(l.length * f))];
  const m = {};
  try {
    if (CENA === 'parada-livro') {
      (await ate(() => q('#course-tabs [data-id="/livros"]'))).click();
      (await ate(() => q('#livros-grid [data-livro-id]'))).click();
      await ate(() => [...document.querySelectorAll('.livros-leitor canvas, .livros-pagina canvas')].some((c) => c.width > 100 && c.checkVisibility()));
      window.__medida = m;
      return;
    }
    /* A última resposta, com a fórmula montada, já visível. */
    await ate(() => document.querySelectorAll('#messages .message').length > 1 && [...document.querySelectorAll('#messages .message')].at(-1).querySelector('.katex'));
    await pintado();
    m.pronta = Date.now();
    if (CENA === 'sonda') { await w(4000); m.sonda = await SONDA(q, w); }
    if (CENA === 'parada-lateral') {
      await w(1500);
      const botao = q('#sidechat-toggle');
      if (botao) botao.click(); else window.dispatchEvent(new CustomEvent('desk-sidechat-open', {detail: {}}));
      (await ate(() => { const e = q('#sidechat-detach'); return e && !e.disabled && e; })).click();
      await w(6000);
      m.lateral_ainda_presa = q('#sidechat-composer')?.checkVisibility() ? 1 : 0;
    }
    if (CENA === 'abas') {
      await w(4000);
      const botao = (id) => q(`#course-tabs [data-id="${id}"]`);
      const materia = [...document.querySelectorAll('#course-tabs [data-id]')].map((e) => e.dataset.id).find((id) => /^(curso|materia)/.test(id));
      /* Até a última mudança na página, com 250 ms sem nenhuma outra. */
      /* Quadros em que uma folha de PDF à vista estava sem desenho. */
      let branco = 0, antes = performance.now(), olhando = true;
      (function ver() {
        const agora = performance.now();
        const vazia = [...document.querySelectorAll('.pdf-viewport')].some((v) => v.checkVisibility() && [...v.querySelectorAll('.pdf-page')]
          .some((e) => e.offsetTop < v.scrollTop + v.clientHeight && e.offsetTop + e.offsetHeight > v.scrollTop && !e.querySelector('canvas')));
        if (vazia) branco += agora - antes;
        antes = agora;
        if (olhando) requestAnimationFrame(ver);
      })();
      const ir = async (alvo) => {
        let ultima = performance.now();
        const olho = new MutationObserver(() => { ultima = performance.now(); });
        olho.observe(document.body, {subtree: true, childList: true, attributes: true, characterData: true});
        const inicio = performance.now();
        alvo.click();
        await pintado(); ultima = Math.max(ultima, performance.now());
        while (performance.now() - ultima < 250) await w(10);
        olho.disconnect();
        return ultima - inicio;
      };
      /* O Plano é aba no redesenho e quadro sobre a tela na fase 2. */
      const gatilho = q('.study-plan-trigger') || botao('plan');
      const ida = [], volta = [];
      for (let i = 0; i < 6; i += 1) { ida.push(await ir(gatilho)); volta.push(await ir(botao('plan') ? botao(materia) : gatilho)); }
      m.plano_folha_em_branco_ms = branco; branco = 0;
      m.plano_primeira_ms = ida[0]; m.plano_ida_ms = p(ida.slice(1), .5); m.plano_volta_ms = p(volta.slice(1), .5);
      for (const [nome, id] of [['caderno', 'review'], ['livros', '/livros']]) {
        if (!botao(id)) throw Error(`sem botão ${id}`);
        const ida = [], volta = [];
        for (let i = 0; i < 6; i += 1) { ida.push(await ir(botao(id))); volta.push(await ir(botao(materia))); }
        m[`${nome}_folha_em_branco_ms`] = branco; branco = 0;
        m[`${nome}_primeira_ms`] = ida[0];
        m[`${nome}_ida_ms`] = p(ida.slice(1), .5); m[`${nome}_volta_ms`] = p(volta.slice(1), .5);
      }
      olhando = false;
    }
    if (CENA === 'uso') {
      await w(5000);
      const rola = (() => { let e = q('#messages'); while (e && !(e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; return e; })();
      if (!rola) throw Error('sem área de rolagem');
      /* Sobe a conversa 90 px por quadro. O pulo é o quanto o conteúdo andou além disso. */
      const subir = async () => {
        rola.scrollTop = rola.scrollHeight; await w(600);
        const quadros = [], pulos = [];
        let antes = await quadro();
        for (let i = 0; i < 1500 && rola.scrollTop > 0; i += 1) {
          const caixa = rola.getBoundingClientRect(), meio = caixa.top + caixa.height / 2;
          const alvo = [...document.querySelectorAll('#messages .message')].find((e) => { const r = e.getBoundingClientRect(); return r.top <= meio && r.bottom >= meio; });
          const y = alvo?.getBoundingClientRect().top, passo = Math.min(90, rola.scrollTop);
          /* Sem o gesto, o app entende que ninguém rolou e volta ao fim. */
          rola.dispatchEvent(new WheelEvent('wheel', {deltaY: -passo, bubbles: true, cancelable: true}));
          rola.scrollTop -= passo;
          const agora = await quadro();
          quadros.push(agora - antes); antes = agora;
          if (alvo) pulos.push(alvo.isConnected ? Math.abs(alvo.getBoundingClientRect().top - y - passo) : 0);
        }
        return {quadros, pulos};
      };
      const um = await subir(), dois = await subir();
      m.subida1_pulo_max_px = Math.max(...um.pulos); m.subida1_pulo_soma_px = um.pulos.reduce((a, b) => a + b, 0);
      m.subida1_quadro_p95_ms = p(um.quadros, .95); m.subida1_quadros_lentos = um.quadros.filter((x) => x > 25).length;
      m.subida2_pulo_max_px = Math.max(...dois.pulos); m.subida1_quadros = um.quadros.length; m.subida2_quadros_lentos = dois.quadros.filter((x) => x > 25).length;
      rola.scrollTop = rola.scrollHeight; await w(500);
      /* 200 letras no campo, com a conversa longa montada atrás. */
      const campo = await ate(() => q('#composer .cm-content') || q('#composer [contenteditable="true"]') || q('#composer textarea'));
      campo.focus();
      const letras = [], frase = 'a derivada do produto tem dois termos ';
      for (let i = 0; i < 200; i += 1) {
        const t = performance.now();
        document.execCommand('insertText', false, frase[i % frase.length]);
        void document.body.offsetHeight;
        letras.push(performance.now() - t);
        await pintado();
      }
      m.letra_mediana_ms = p(letras, .5); m.letra_p95_ms = p(letras, .95);
      /* Trocar de matéria e voltar, até a conversa reaparecer montada. */
      const ids = [...document.querySelectorAll('#course-tabs [data-id]')].map((e) => e.dataset.id).filter((id) => /^(curso|materia)/.test(id));
      if (ids.length < 2) throw Error('matérias: ' + [...document.querySelectorAll('#course-tabs [data-id]')].map((e) => e.dataset.id).join());
      const voltas = [];
      for (let i = 0; i < 4; i += 1) {
        q(`#course-tabs [data-id="${ids[1]}"]`).click();
        await ate(() => !document.querySelector('#messages .katex')); await w(700);
        const t = performance.now();
        q(`#course-tabs [data-id="${ids[0]}"]`).click();
        await ate(() => [...document.querySelectorAll('#messages .message')].at(-1)?.querySelector('.katex'));
        await pintado();
        voltas.push(performance.now() - t); await w(700);
      }
      m.materia_ms = p(voltas, .5);
    }
    window.__medida = m;
  } catch (erro) { window.__medida = {erro: String(erro?.stack || erro)}; }
})();
