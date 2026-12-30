// @ts-check
/* Guarda da remoção do override do selo do tutor lateral (varredura G3,
   fatia tutor-bolhas-g3; remoção em 19/12): o selo OpenCode media
   66×17 na fiel × 68×17 no porte, nos dois temas — mesma IBM Plex Mono
   12px, mesmo padding: o avanço por glifo do WebKit saía ~0,25px mais
   largo (8 glifos × 0,25px = 2px), e o override `aplicarEstiloTutorBolhas()`
   compensava com `#sidechat .sidechat-engine{letter-spacing:-0.25px}`.
   Com `aplicarFonteMonoPeso600` eliminando o negrito sintético, o override
   ficou obsoleto e é proibido de voltar no shim e na `casca.html`
   regenerada, enquanto o gate `aplicarCorrecoesPreMonoWebKit` continua
   chamado no boot; as guardas contra pins de `#sidechat-messages` e
   contra `letter-spacing` no CSS vendorizado seguem. Sem a remoção
   este teste falha. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const shim = readFileSync(new URL('../casca-real/shim-boot.mjs', import.meta.url), 'utf8');
const casca = readFileSync(new URL('../casca.html', import.meta.url), 'utf8');
const cssTutor = readFileSync(new URL('../casca-real/src/tutor/tutor-chat.css', import.meta.url), 'utf8');
const cssDensity = readFileSync(new URL('../casca-real/src/settings/density.css', import.meta.url), 'utf8');
const cssSupport = readFileSync(new URL('../casca-real/src/support-sidechat.css', import.meta.url), 'utf8');

const REGRA_SELO = '#sidechat .sidechat-engine{letter-spacing:-0.25px}';

test('override do selo do lateral foi removido do shim e o pre-mono segue chamado no boot', () => {
  assert.ok(!shim.includes('shim-tutor-bolhas'), 'sem o override obsoleto do selo no shim');
  assert.ok(!shim.includes(REGRA_SELO), 'sem a regra do selo no #sidechat no shim');
  assert.ok(!shim.includes('aplicarEstiloTutorBolhas'), 'sem função nem chamada do override no shim');
  assert.ok(shim.includes('await aplicarCorrecoesPreMonoWebKit(typeof document === \'undefined\' ? null : document, plataformaAtual(), registrarReal)'), 'gate pre-mono continua chamado no boot');
  assert.ok(!shim.includes('#sidechat-messages .message p{margin'), 'sem pin de margem das bolhas: o compacto fiel segue valendo');
  assert.ok(!shim.includes('#sidechat-messages .message.user .body{padding'), 'sem pin de padding da bolha: o compacto fiel segue valendo');
});

test('casca.html regenerado não carrega o override do selo', () => {
  assert.ok(!casca.includes('shim-tutor-bolhas'), 'o bloco embutido da casca.html sem shim-tutor-bolhas');
  assert.ok(!casca.includes(REGRA_SELO), 'a regra de shim-tutor-bolhas fora do bloco gerado');
  assert.ok(!casca.includes('aplicarEstiloTutorBolhas'), 'sem função nem chamada do override no bloco gerado');
});

test('CSS vendorizado da fiel segue sem a compensação nas regras medidas', () => {
  assert.ok(!/\.sidechat-engine\{[^}]*letter-spacing/.test(cssSupport), 'support-sidechat.css sem letter-spacing no selo');
  assert.ok(!cssDensity.includes('#sidechat-messages'), 'density.css sem regra do painel lateral');
  assert.ok(/\.message\.user \.body\{[^}]*padding:var\(--space-4\) var\(--space-5\)/.test(cssTutor), 'tutor-chat.css mantém o padding Padrão da bolha');
});
