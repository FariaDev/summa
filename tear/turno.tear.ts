// Modelo pass 1 (skill do Tear) — entrega do tutor e recuperação do turno (#119).
// Host local sobre o código real: `conversations.cjs` (descritor + recuperação)
// e `conversation-turn.cjs` (sidecar `.turn`). Ações: aceitar a fala no sidecar,
// gravar o turno completo limpo, gravar o completo e "morrer" antes de apagar o
// sidecar (queda entre writeDescriptorAtomic e clearTurnMetadata, reconstituída
// com writeJsonAtomic real sem o unlink), e reabrir (recoverNativeConversation).
// Invariantes: nenhuma fala do aluno duplicada no descritor; fala aceita nunca perdida.
import { assert, choice, host, knownBug, test, type Choice } from "@anomaly/tear/mbt";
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
interface App { runtime: string; file: string; seq: number; replies: number; pendingLabels: string[] }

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
    return { runtime, file, seq: 0, replies: 0, pendingLabels: [] } as App;
  },
  act: (app, a) => {
    if (a.op === "append") {
      const label = `q${app.seq++}`;
      turn.appendPendingMessage(app.file, userMsg(label)); // aceite real (#119)
      app.pendingLabels.push(label);
      return { label };
    }
    if (a.op === "completeClean") {
      conversations.updateNativeConversation(app.file, {
        messages: completedMessages(app),
        delivery: { id: "d1", status: "settled" },
      }, { runtime: app.runtime });
      const done = app.pendingLabels.slice(); app.pendingLabels = [];
      return { completed: done };
    }
    if (a.op === "completeCrash") {
      // Queda entre a escrita do descritor e o unlink do sidecar: mesmo arquivo
      // final, sem passar pelo clearTurnMetadata de updateNativeConversation.
      const rec = conversations.readNativeConversation(app.file, { runtime: app.runtime });
      turn.writeJsonAtomic(app.file, { ...rec, messages: completedMessages(app), delivery: { id: "d1", status: "settled" } });
      const done = app.pendingLabels.slice(); app.pendingLabels = [];
      return { completed: done };
    }
    conversations.recoverNativeConversation(app.file, { runtime: app.runtime });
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
      // Bug real do #904: fala duplicada após a queda. Mascarado até a #904
      // mesclar — aí este knownBug sai e o assert abaixo reprova de vez.
      if (n > 1) knownBug("recovery-duplicates-stale-sidecar");
      assert(n <= 1, "no-duplicate-user-message", `${label} aparece ${n}x no descritor: ${texts.join(",")}`);
    }
    for (const label of w.state.appended) {
      assert(texts.includes(label) || pending.includes(label), "accepted-not-lost",
        `${label} sumiu do descritor e do sidecar (texts=${texts.join(",")} pending=${pending.join(",")})`);
    }
  },
});
