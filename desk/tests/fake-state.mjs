// Fake nomeado do `state.mjs` para testes Node do aviso do lateral (#718):
// só o catálogo que o seletor lê e o `toast` que o erro aciona. O grafo real
// do estado exige janela; quem testa o comportamento do lateral injeta este
// retrato no lugar, como o `fake-opencode.mjs` faz para o motor.
export const S = {modelCatalog: [], engine: 'opencode'};
export const toasts = [];
export function toast(message) { toasts.push(String(message)); }
export function resetFakeState() {
  S.modelCatalog = [];
  S.engine = 'opencode';
  toasts.length = 0;
}
