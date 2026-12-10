// Modelo pass 1 (skill do Tear) — entrega do tutor e recuperação do turno (#119).
// Host local sobre o código real: `conversations.cjs` (descritor + recuperação)
// e `conversation-turn.cjs` (sidecar `.turn`). Ações: aceitar a fala no sidecar,
// gravar o turno completo limpo, gravar o completo e "morrer" antes de apagar o
// sidecar (queda entre writeDescriptorAtomic e clearTurnMetadata, reconstituída
// com writeJsonAtomic real sem o unlink), e reabrir (recoverNativeConversation).
// Invariantes: nenhuma fala do aluno duplicada no descritor; fala aceita nunca perdida.
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const conversations = require("../desk/src/agents/conversations.cjs");
const turn = require("../desk/src/agents/conversation-turn.cjs");

type Act =
  | { op: "append" }
  | { op: "completeClean" }
  | { op: "completeCrash" }
  | { op: "reopen" };
type Reply = { label?: string; completed?: string[] };
interface Snap { texts: string[]; pending: string[]; delivery: string | null }
interface State { appended: string[]; completed: string[] }
interface App { runtime: string; file: string; seq: number; replies: number; pendingLabels: string[]; deliveryId: string | null; dead: boolean }

const textOf = (m: { content?: { type?: string; text?: unknown }[] }) =>
  (m?.content || []).filter((p) => p?.type === "text").map((p) => String(p.text ?? "")).join("");
const userMsg = (text: string) => ({ role: "user", content: [{ type: "text", text }] });
const replyMsg = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] });

/** Mensagens do descritor + pendentes do sidecar + resposta. A fusão passa pela
 *  dedupe real (pendingMessagesForRecovery), a mesma da reabertura: é ela que
 *  decide o que já está no descritor. */
function completedMessages(app: App) {
  const rec = conversations.readNativeConversation(app.file, { runtime: app.runtime });
  const merged = turn.pendingMessagesForRecovery(app.file, rec.messages) || rec.messages || [];
  return [...merged, replyMsg(`a${app.replies++}`)];
}

const conv = host<App, Act, Reply, Snap>({
  open: (ctx) => {
    const runtime = path.join(ctx.dataDir, "runtime");
    fs.mkdirSync(runtime, { recursive: true });
    const file = conversations.createNativeConversation({ runtime, courseId: "c1", engine: "claude" });
    return { runtime, file, seq: 0, replies: 0, pendingLabels: [], deliveryId: null, dead: false } as App;
  },
  act: (app, a) => {
    if (a.op === "append") {
      /* Vida nova começa pela recuperação no connect, antes de qualquer
         aceite (opencode-tutor-host.cjs:137): append logo depois da queda
         recupera primeiro, como a produção. */
      if (app.dead) { conversations.recoverNativeConversation(app.file, { runtime: app.runtime }); app.dead = false; }
      const label = `q${app.seq++}`;
      turn.appendPendingMessage(app.file, userMsg(label)); // aceite real (#119)
      /* A entrega aceita é persistida no mesmo sidecar em seguida
         (opencode-adapter.cjs:315-318 -> native-persistence.cjs:52-54);
         sem ela o modelo gerava um sidecar que a produção nunca grava. */
      app.deliveryId = `entrega-${label}`;
      turn.writeTurnMetadata(app.file, { delivery: { id: app.deliveryId, status: "accepted" } });
      app.pendingLabels.push(label);
      return { label };
    }
    if (a.op === "completeClean") {
      /* flush() é idempotente (service.cjs:265-269): sem pendência em memória
         ou depois da queda, a segunda completa da mesma entrega não toca no
         disco — em produção ela nem é gerada (guarda em choices). */
      if (app.dead || !app.pendingLabels.length) return { completed: [] };
      conversations.updateNativeConversation(app.file, {
        messages: completedMessages(app),
        delivery: { id: app.deliveryId ?? "sem-entrega", status: "settled" },
      }, { runtime: app.runtime });
      const done = app.pendingLabels.slice(); app.pendingLabels = [];
      return { completed: done };
    }
    if (a.op === "completeCrash") {
      if (app.dead || !app.pendingLabels.length) return { completed: [] };
      // Queda entre a escrita do descritor e o unlink do sidecar: mesmo arquivo
      // final, sem passar pelo clearTurnMetadata de updateNativeConversation.
      // O processo morre aqui: só reopen (nova vida) volta a agir.
      const rec = conversations.readNativeConversation(app.file, { runtime: app.runtime });
      turn.writeJsonAtomic(app.file, { ...rec, messages: completedMessages(app), delivery: { id: app.deliveryId ?? "sem-entrega", status: "settled" } });
      const done = app.pendingLabels.slice(); app.pendingLabels = [];
      app.dead = true;
      return { completed: done };
    }
    conversations.recoverNativeConversation(app.file, { runtime: app.runtime });
    app.dead = false;
    return {};
  },
  observe: (app) => {
    const rec = conversations.readNativeConversation(app.file, { runtime: app.runtime });
    return {
      texts: (rec.messages || []).map(textOf),
      pending: (turn.pendingMessagesOf(app.file) || []).map(textOf),
      delivery: rec.delivery?.status || null,
    };
  },
  close: (app) => { try { fs.rmSync(app.runtime, { recursive: true, force: true }); } catch { /* trial já limpo */ } },
});

export default test<Act, State, { conv: typeof conv }>({
  id: "turno-recuperacao",
  description: "sidecar do turno: aceite, gravação completa (limpa ou com queda) e reabertura",
  maxSteps: 10,
  concurrency: 2,
  hosts: { conv },
  state: () => ({ appended: [], completed: [] }),
  choices(w): Choice<Act>[] {
    /* Pendente já concluída sobrando no disco = sobra da queda: o processo
       morreu e a vida nova começa pela recuperação (opencode-tutor-host.cjs:137),
       antes de append ou de outra completa. Duas completas da mesma entrega
       nunca são geradas — o flush idempotente (service.cjs:265-269) e o
       turn_end único (opencode-adapter.cjs:322-335) são as garantias. */
    if (w.snapshots.conv.pending.some((t) => w.state.completed.includes(t))) {
      return [choice<Act>({ op: "reopen" })];
    }
    const out: Choice<Act>[] = [choice<Act>({ op: "append" }, 2)];
    if (w.snapshots.conv.pending.length > 0) {
      out.push(choice<Act>({ op: "completeClean" }));
      out.push(choice<Act>({ op: "completeCrash" }));
    }
    if (w.state.appended.length > 0) out.push(choice<Act>({ op: "reopen" }));
    return out;
  },
  act(w, a) { w.hosts.conv.send(a); },
  reply(w, _sent, reply) {
    const r = reply as Reply;
    if (r.label) w.state.appended.push(r.label);
    if (r.completed) w.state.completed.push(...r.completed);
  },
  check(w) {
    const { texts, pending } = w.snapshots.conv;
    for (const label of w.state.appended) {
      const n = texts.filter((t) => t === label).length;
      // O #904 (fala duplicada após a queda) foi achado por este invariante
      // e corrigido na #906; daqui em diante uma duplicata reprova.
      assert(n <= 1, "no-duplicate-user-message", `${label} aparece ${n}x no descritor: ${texts.join(",")}`);
    }
    for (const label of w.state.appended) {
      assert(texts.includes(label) || pending.includes(label), "accepted-not-lost",
        `${label} sumiu do descritor e do sidecar (texts=${texts.join(",")} pending=${pending.join(",")})`);
    }
  },
});
