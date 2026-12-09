// Livros, Plano e a peça do Quadro da demo: o que a 1.5.0 trouxe, sem chamar modelo.
// O texto vem de content-*.js (`book`, `plan`, `quadro`); aqui só a mecânica.
import {$} from './dom.js';

/**
 * Liga as três telas novas da demo. Devolve o que o demo.js chama ao trocar de aba.
 * @param {typeof import('./content-pt.js').default} content
 * @param {{ask: (text: string) => void}} hooks
 * @example const books = createBooks(content, {ask}); books.renderBooks();
 */
export function createBooks(content, hooks) {
  const {book: B, plan: P, quadro: Q} = content;
  const state = {revealed: 2, active: true, kept: false, asked: 0, done: new Set(P.tasks.flatMap((t, i) => (t.done ? [i] : [])))};

  // Livros: a página se revela por blocos; o que falta fica sob a cortina, e a pergunta só vê o lido.
  function renderBooks() {
    const box = $('#livros');
    const blocks = B.blocks.map((b, i) => {
      const covered = state.active && i >= state.revealed;
      const tag = b.h ? 'h4' : 'p';
      return `<${tag} class="bk${covered ? ' covered' : ''}" data-i="${i}"${covered ? ' aria-hidden="true"' : ''}>${b.h || b.p}</${tag}>`;
    }).join('');
    const total = B.blocks.length;
    box.innerHTML = `<div class="bk-reader">
      <div class="bk-head"><span class="bk-chap">${B.chapter}<svg class="icon" aria-hidden="true"><use href="#i-chevron"/></svg></span>
        <span class="bk-page">${B.page}</span>
        <label class="bk-switch"><input type="checkbox" role="switch" id="bk-active"${state.active ? ' checked' : ''}><span class="bk-track" aria-hidden="true"></span>${B.labels.active}</label>
        <button class="btn icon-btn bk-mark" id="bk-keep" aria-label="${B.labels.keep}" aria-pressed="${state.kept}"><svg class="icon" aria-hidden="true"><use href="#i-bookmark"/></svg></button></div>
      <div class="bk-sheet"><div class="bk-paper">${blocks}</div></div>
      <div class="bk-bar"${state.active ? '' : ' hidden'}>
        <button class="btn" id="bk-reveal"${state.revealed >= total ? ' disabled' : ''}><svg class="icon" aria-hidden="true"><use href="#i-chevron"/></svg>${B.labels.reveal}</button>
        <span class="bk-trail" aria-hidden="true"><i style="width:${Math.round((state.revealed / total) * 100)}%"></i></span>
        <span class="bk-count">${state.revealed} / ${total}</span>
        <button class="btn" id="bk-ask">${B.labels.ask}</button></div></div>
      <aside class="bk-tutor" aria-label="${B.labels.tutor}"><div class="bk-tutor-head">${B.labels.tutor}<span>${B.where}</span></div>
        <div class="bk-thread" id="bk-thread" aria-live="polite">${state.thread || `<p class="empty">${B.labels.empty}</p>`}</div>
        <div class="bk-field" aria-hidden="true">${B.labels.field}</div></aside>`;
  }
  function reply(n) {
    return n < 3 ? B.replies[0] : n < 5 ? B.replies[1] : B.replies[2];
  }
  function ask() {
    const thread = $('#bk-thread');
    thread.querySelector('.empty')?.remove();
    state.asked++;
    const chip = `<span class="bk-chip">${B.labels.chip(state.revealed)}</span>`;
    thread.insertAdjacentHTML('beforeend', `<div class="msg-user enter">${chip}<span>${B.askText}</span></div>`);
    thread.scrollTop = thread.scrollHeight;
    const text = reply(state.revealed);
    setTimeout(() => {
      thread.insertAdjacentHTML('beforeend', `<div class="reply enter"><p>${text}</p></div>`);
      thread.scrollTop = thread.scrollHeight;
      state.thread = thread.innerHTML.replace(/ enter/g, '');
    }, 450);
    state.thread = thread.innerHTML.replace(/ enter/g, '');
  }
  $('#livros').addEventListener('click', (e) => {
    if (e.target.closest('#bk-reveal')) { state.revealed = Math.min(B.blocks.length, state.revealed + 1); renderBooks(); }
    else if (e.target.closest('#bk-ask')) ask();
    else if (e.target.closest('#bk-keep')) { state.kept = !state.kept; $('#bk-keep').setAttribute('aria-pressed', String(state.kept)); }
  });
  $('#livros').addEventListener('change', (e) => {
    if (e.target.id === 'bk-active') { state.active = e.target.checked; renderBooks(); }
  });

  // Plano: tarefas ligadas ao material; marcar atualiza a contagem.
  function renderPlan() {
    const total = P.tasks.length, done = state.done.size;
    $('#plano').innerHTML = `<div class="pl-wrap"><h3>${P.title}</h3><p class="pl-context">${P.context}</p>
      <div class="pl-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="${P.labels.progress}"><i style="width:${Math.round((done / total) * 100)}%"></i></div>
      <p class="pl-count">${P.labels.count(done, total)}</p>
      <ul class="pl-list">${P.tasks.map((t, i) => `<li><label><input type="checkbox" data-i="${i}"${state.done.has(i) ? ' checked' : ''}><span class="pl-text">${t.t}</span></label><span class="pl-ref">${t.ref}</span></li>`).join('')}</ul></div>`;
  }
  $('#plano').addEventListener('change', (e) => {
    const box = e.target.closest('input[data-i]');
    if (!box) return;
    const i = +box.dataset.i;
    if (box.checked) state.done.add(i); else state.done.delete(i);
    renderPlan();
    $(`#plano input[data-i="${i}"]`)?.focus();
  });

  // Quadro: a peça da aba Livre, com um roteiro por passos e o E se… que leva a pergunta ao tutor.
  function quadroHtml() {
    return `<div class="quadro" data-quadro><div class="q-title">${Q.title}<span>${Q.kind}</span></div>
      <div class="q-stack" id="q-stack" aria-live="polite"></div>
      <label class="q-step"><span>${Q.labels.step}</span><input type="range" id="q-range" min="0" max="${Q.steps.length - 1}" value="2" aria-label="${Q.labels.step}"><output id="q-out"></output></label>
      <p class="q-note" id="q-note"></p>
      <div class="q-actions"><button class="btn" data-q="ask">${Q.labels.ask}</button><button class="btn" data-q="whatif">${Q.labels.whatIf}</button></div></div>`;
  }
  function paintQuadro() {
    const range = $('#q-range');
    if (!range) return;
    const i = +range.value, step = Q.steps[i];
    $('#q-stack').innerHTML = step.stack.length
      ? step.stack.map((v, k) => `<div class="q-cell${k === step.stack.length - 1 ? ' top' : ''}">${v}</div>`).reverse().join('')
      : `<div class="q-empty">${Q.labels.empty}</div>`;
    $('#q-out').textContent = Q.labels.of(i + 1, Q.steps.length);
    $('#q-note').textContent = step.note;
  }
  document.addEventListener('input', (e) => { if (e.target.id === 'q-range') paintQuadro(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    const i = +$('#q-range').value;
    hooks.ask(b.dataset.q === 'ask' ? Q.labels.askText(i + 1, Q.steps[i].note) : Q.labels.whatIfText(i + 1));
  });

  return {renderBooks, renderPlan, quadroHtml, paintQuadro};
}
