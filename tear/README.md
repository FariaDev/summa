# Modelos Tear (pass 1) — turno do tutor e fila lateral

Modelos do Tear (`@anomaly/tear` 0.3.0, Bun 1.4.5, fixados em `package.json`
e `bun.lock`) sobre o código real do Summa, seguindo a skill do Tear: host
local, 4 ações, invariantes nomeadas, bug plantado para provar que o modelo
pega (plant revertido depois). Nasceram num teste com prazo e foram adotados
no CI num job separado e não-bloqueante (`.github/workflows/tear.yml`), fora
do `npm test` do desk — o porquê está em `docs/agents/portoes.md`.

## Como rodar

```sh
# Bun 1.4.5 isolado (não mexe no PATH global) e dependências pelo lockfile:
curl -fsSL https://bun.sh/install | BUN_INSTALL=/tmp/tear-bun bash -s "bun-v1.4.5"
cd tear && /tmp/tear-bun/bin/bun install --frozen-lockfile
PATH=/tmp/tear-bun/bin:$PATH npx tear test fila.tear.ts --runs 200 --seed 424242
PATH=/tmp/tear-bun/bin:$PATH npx tear test turno.tear.ts --runs 200 --seed 424242
```

Replay de falha: o Tear imprime o caso mínimo encolhido e um token `tpbt1_…`
com o comando `--replay` para reproduzir só aquele caso; `--seed <N>` (a
mesma seed da rodada, registrada no log do CI) reproduz a busca inteira.

## turno.tear.ts — entrega/recuperação do turno (#119)

Host sobre `conversations.cjs` + `conversation-turn.cjs` (descritor real e
sidecar `.turn` em diretório temporário por trial). Ações: `append`
(aceite no sidecar), `completeClean` (gravação completa com clear),
`completeCrash` (gravação completa e queda antes do unlink —
reconstituída com `writeJsonAtomic` real sem o clear), `reopen`
(`recoverNativeConversation`). Concorrência 2.

Invariantes: `no-duplicate-user-message` e `accepted-not-lost`.

- Antes da #906: `PASS (masked)` 200/200, 1307 passos, ~1,7 s; o bug foi
  atingido 154 vezes nos 200 trials.
- Bug real achado (mínimo encolhido pelo Tear, replay conferido com `--twice`):
  `append q0 → completeCrash → [append q1 | completeClean]` duplica `q0`.
  Equivalente em produção, confirmado com script node mínimo contra o código
  real: descritor `[pergunta, resposta]` + sidecar velho `[pergunta]` →
  `recoverNativeConversation` devolve `[pergunta, resposta, pergunta]`.
  Causa: `pendingMessagesForRecovery`
  ([conversation-turn.cjs:239](../desk/src/agents/conversation-turn.cjs:239))
  só deduplica quando a pendente é a cauda exata do descritor; com a resposta
  depois da pergunta, a cauda difere e a pergunta entra de novo. Os testes
  atuais não pegam: `agent-turn-writes.test.mjs` reconstitui a queda com o
  descritor terminando na pergunta (sem a resposta), e
  `conversation-turn.test.mjs` fixava a semântica de cauda. Corrigido na
  #906 (#904); o `knownBug` que o mascarava saiu, e o modelo agora reprova
  duplicata.
- Caso mínimo da rodada que tirou o `knownBug` (run 48650181370):
  `append q0 → [completeCrash | completeClean]` duplicava `q0`
  (`q0,a0,q0,a1`). Veredito: artefato do modelo, não bug — em produção duas
  gravações completas da mesma entrega não ocorrem: o `flush` é idempotente
  (`service.cjs:265`), o assentamento duplicado não emite segundo `turn_end`
  (`opencode-adapter.cjs:322`), há uma ponte viva por descritor
  (`tutor-bridge-host.cjs:44`, parada em `stopBridge` na troca) e o sidecar
  carrega a entrega aceita/assentada (`opencode-adapter.cjs:315`, `:333`),
  que é o que a recuperação da #906 reconhece. O host agora espelha isso
  (entrega no sidecar, completa idempotente, pós-queda só reabre); o replay
  do caso passa e as seeds 424242/777001/31337 ficam 200/200.
- Plantado (revertido): `pendingMessagesForRecovery` devolver `current`
  sempre → `assert:accepted-not-lost` em 2 passos
  (`q0 sumiu do descritor e do sidecar`).

## fila.tear.ts — fila do chat lateral

Host sobre os módulos reais `queue-intake.mjs`, `queue-retry.mjs` e
`queue-steer.mjs`; o `send` do chat é um outcome roteirizado pelo host com o
mesmo contrato (aceite/recusa provada/incerto) e a lista espelha `queue.mjs`
(guarda de envio em voo, trava de incerteza, shift só no aceite). Ações:
`flush`, `steer`, `fireTimer`, `submit` × 3 outcomes. Concorrência 2.

Invariantes: `delivered-once`, `uncertain-never-resent`,
`uncertain-holds-queue` (estreitada ao contrato dos módulos: submit direto
sem fila segurada não volta a segurar por desenho — quem segura é o evento
`desk-failed` do renderer, fora do host).

- Limpo: `PASS` 200/200, 2000 passos, ~1,3 s.
- Plantado (revertido): `steerQueuedOutcome` devolver `restore` sempre →
  `assert:uncertain-holds-queue` em 2 passos (item incerto volta à fila).
- Falso positivo na primeira versão do modelo (corrigido no anfitrião, não no
  código): outcome compartilhado entre ações concorrentes rotulava uma recusa
  como incerteza, e faltava a trava `canBegin`/`mayAdvanceQueue` no steer.
- Nenhum bug real achado neste alvo dentro do recorte.

## Limites do recorte

- O turno modela a recuperação no disco; não modela SSE/motor ao vivo nem
  `admitTurn` concorrente (`opencode-delivery.cjs`/`opencode-cancel.cjs`) —
  pass 2 natural, com host de processo ou fake de serviço.
- A fila modela intake/retry/steer puros; a lista viva de `queue.mjs`
  (DOM/renderer, `adopt` em troca de conversa) fica fora — o espelho no host
  cobre as guardas de envio sobreposto, não a troca de sessão.
- Estado guardado só no `state` do teste (envios já feitos, textos aceitos);
  todo o estado do app é lido do código real via `observe`.
