// Summa · carbon-r3 · controles do protótipo.
// Lê ?theme, ?accent, ?os, ?lang, ?estado, ?motion e ?bare (a URL vence o que
// ficou salvo) e monta a barra "Protótipo" no canto. Roda no <head>, antes do
// primeiro desenho, para o tema não piscar.
(() => {
  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  const KEY = 'summa-r3-';
  const read = (k) => { try { return localStorage.getItem(KEY + k); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(KEY + k, v); } catch { /* arquivo local sem storage */ } };
  const plat = navigator.userAgentData?.platform || navigator.platform || '';
  const osGuess = /mac/i.test(plat) ? 'mac' : /win/i.test(plat) ? 'win' : 'linux';
  const accents = (root.dataset.accents || 'graphite:Grafite,violet:Violeta').split(',').map((p) => p.split(':'));

  const OPTIONS = {
    theme: [['light', 'Claro'], ['dark', 'Escuro']],
    accent: accents,
    os: [['mac', 'macOS'], ['win', 'Windows'], ['linux', 'Linux']],
    lang: [['pt', 'Português'], ['en', 'English']],
    estado: [['conversa', 'Conversa'], ['longa', 'Resposta longa com fórmulas'], ['dezenas', 'Dezenas de mensagens'],
      ['carregando', 'Carregando'], ['erro', 'Erro'], ['vazio', 'Vazio'], ['desligado', 'Tutor desligado']],
    motion: [['auto', 'Do sistema'], ['reduce', 'Reduzido']],
  };
  const DEFAULTS = { theme: 'light', accent: accents[0][0], os: osGuess, lang: 'pt', estado: 'conversa', motion: 'auto' };
  const STICKY = ['theme', 'accent', 'os', 'lang', 'motion'];

  for (const key of Object.keys(DEFAULTS)) {
    const fromUrl = params.get(key);
    const saved = STICKY.includes(key) ? read(key) : null;
    const valid = (v) => OPTIONS[key].some(([id]) => id === v);
    root.dataset[key] = [fromUrl, saved].find(valid) || DEFAULTS[key];
  }
  if (params.has('bare')) root.dataset.bare = '';
  root.lang = root.dataset.lang === 'en' ? 'en' : 'pt-BR';

  /** Troca um controle; estado recarrega a página para o conteúdo ser redesenhado. */
  function setOption(key, value) {
    if (key === 'estado') {
      params.set('estado', value);
      location.replace(`${location.pathname}?${params}`);
      return;
    }
    root.dataset[key] = value;
    write(key, value);
    if (key === 'lang' || key === 'os') window.SummaText?.apply();
  }

  const LABELS = { theme: 'Tema', accent: 'Acento', os: 'Sistema', lang: 'Idioma', estado: 'Estado', motion: 'Movimento' };
  function buildBar() {
    const bar = document.createElement('details');
    bar.className = 'proto';
    bar.innerHTML = '<summary>Protótipo</summary><div class="proto-body"></div>';
    const body = bar.querySelector('.proto-body');
    for (const key of Object.keys(LABELS)) {
      const id = `proto-${key}`;
      const label = Object.assign(document.createElement('label'), { htmlFor: id, textContent: LABELS[key] });
      const select = Object.assign(document.createElement('select'), { id });
      for (const [value, text] of OPTIONS[key]) select.add(new Option(text, value, false, value === root.dataset[key]));
      select.addEventListener('change', () => setOption(key, select.value));
      body.append(label, select);
    }
    body.insertAdjacentHTML('beforeend', '<a href="index.html">Voltar ao índice da rodada</a>');
    document.body.append(bar);
  }
  document.addEventListener('DOMContentLoaded', buildBar);
})();
