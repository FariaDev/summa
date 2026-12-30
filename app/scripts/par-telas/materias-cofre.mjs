// @ts-check
/* Tela: lista de matérias da barra (#course-tabs, role=tablist "Matérias")
   com a matéria cadastrada no config e a pasta nova descoberta no cofre pelo
   `_state.md` sem cadastro (desk/courses.cjs:5,25-52,147-173; porte
   config-shim.mjs descobrirCursosConfig/cursosVisiveisConfig). Semente
   `materias-cofre`: plano vazio puro e sem revisão (sem "Plano · agora" nem
   selo "Caderno 1"); o par compara fiel 1.5.3 × porte no mesmo hash.
   Janela 1220×700 (`bounds`): com o `BOUNDS_PADRAO` 1100×700
   (estado-travado/nucleo.mjs:106) o `fitTabs` da 1.5.3 compacta o cabeçalho
   porque `window.innerWidth<=TABS_COMPACT_MAX` (1100; header-tabs.mjs:138-147)
   e o `tabs-compact` esconde as abas de matéria e mostra só o seletor
   `#course-menu` (header.css:45-49); 1220 > 1100 mantém as abas das duas
   matérias visíveis em #course-tabs. Sem nada para revisar, `#review-count`
   fica `display:none` e `#review-tab` leva `tabs.review.title.none`
   ("Abrir o Caderno de revisão"; conversations-dividers.css:65;
   tabsview.core.js:429-431; pt-BR.json:3004). */
import {COFRE_ROTULO_MATERIA} from '../estado-travado/nucleo.mjs';
import {escopoId} from '../par-estrutural.mjs';

const CADASTRADA = 'Estudo (B.1)';
const JANELA_LARGA = Object.freeze({x: 40, y: 50, width: 1220, height: 700});
const REVIEW_SEM_ITENS = 'Abrir o Caderno de revisão';

export default {
  id: 'materias-cofre',
  nome: 'Lista de matérias (#course-tabs) com a matéria descoberta no cofre pelo _state.md',
  estado: 'materias-cofre',
  opcoesEstado: {pastaCurso: 'curso-b1', bounds: JANELA_LARGA},
  escopo: escopoId('course-tabs'),
  fiel: async ({cdp, aguardar}) => {
    await cdp.esperar('matéria descoberta no cofre na lista de matérias', `(() => {
      const abas = [...document.querySelectorAll('#course-tabs button[role="tab"]')].map((b) => (b.textContent || '').trim());
      return abas.includes(${JSON.stringify(COFRE_ROTULO_MATERIA)}) && abas.includes(${JSON.stringify(CADASTRADA)})
        && document.querySelector('#course-tabs #review-count')?.textContent === '0';
    })()`, 30000);
    await aguardar(800);
  },
  porte: {ops: []},
  validar(linhas, {lado}) {
    const lista = Array.isArray(linhas) ? linhas : [];
    if (!lista.length) {
      throw new Error(`tela materias-cofre (${lado}): recebido despejo sem linhas no escopo #course-tabs; esperado a lista de matérias com ${JSON.stringify(COFRE_ROTULO_MATERIA)}`);
    }
    const tablist = lista.find((l) => l.attrs?.role === 'tablist' && l.attrs?.['aria-label'] === 'Matérias');
    if (!tablist) {
      throw new Error(`tela materias-cofre (${lado}): recebido escopo sem role="tablist" aria-label "Matérias"; esperado #course-tabs no despejo`);
    }
    const abas = lista.filter((l) => l.attrs?.role === 'tab').map((l) => String(l.texto || '').trim());
    for (const esperada of [COFRE_ROTULO_MATERIA, CADASTRADA]) {
      if (!abas.includes(esperada)) {
        throw new Error(`tela materias-cofre (${lado}): recebido abas ${JSON.stringify(abas)}; esperado a aba ${JSON.stringify(esperada)} na lista de matérias`);
      }
    }
    const revisao = lista.find((l) => l.attrs?.id === 'review-tab');
    if (!revisao || revisao.attrs?.role !== 'tab') {
      throw new Error(`tela materias-cofre (${lado}): recebido despejo sem a aba do Caderno #review-tab role="tab"; esperado a aba com aria-label/title ${JSON.stringify(REVIEW_SEM_ITENS)} (tabs.review.title.none, sem selo "Caderno 1")`);
    }
    if (revisao.attrs?.['aria-label'] !== REVIEW_SEM_ITENS || revisao.attrs?.title !== REVIEW_SEM_ITENS) {
      throw new Error(`tela materias-cofre (${lado}): recebido aria-label=${JSON.stringify(revisao.attrs?.['aria-label'] ?? null)} title=${JSON.stringify(revisao.attrs?.title ?? null)} em #review-tab; esperado ${JSON.stringify(REVIEW_SEM_ITENS)} (tabs.review.title.none, sem selo "Caderno 1")`);
    }
    const contagem = lista.find((l) => l.attrs?.id === 'review-count');
    if (contagem) {
      throw new Error(`tela materias-cofre (${lado}): recebido selo visível #review-count ${JSON.stringify(String(contagem.texto || '').trim())}; esperado #review-count oculto no zero (conversations-dividers.css:65), sem selo "Caderno 1"`);
    }
  },
};
