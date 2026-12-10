// Modelo pass 1 (skill do Tear) — fila do chat lateral sobre os módulos reais:
// `queue-intake.mjs` (submit direto e rehold), `queue-retry.mjs` (orçamento de
// retry), `queue-steer.mjs` (destino do item via steer). O `send` do chat entra
// como outcome roteirizado pelo host (aceite / recusa provada / incerto), com o
// mesmo contrato de chat.mjs: aceite devolve true; recusa devolve false com
// onFailure(true); incerto devolve false com onFailure(false). O anfitrião
// espelha a lista de queue.mjs (splice/shift/guarda de envio sobreposto) — as
// decisões (retry, destino do steer, rehold) são as do código real.
// Invariantes: entrega incerta nunca reenviada; aceite uma vez por texto; fila
// segurada (sem retry pendente) depois de uma entrega incerta.
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import { createQueueIntake } from "../desk/src/queue/queue-intake.mjs";
import { createQueueRetry } from "../desk/src/queue/queue-retry.mjs";
import { steerQueuedOutcome, restoreQueuedAt } from "../desk/src/queue/queue-steer.mjs";

type Outcome = "accepted" | "refused" | "uncertain";
type Act =
  | { op: "flush"; outcome: Outcome }
  | { op: "steer"; outcome: Outcome }
  | { op: "fireTimer"; outcome: Outcome }
  | { op: "submit"; outcome: Outcome };
interface Reply { text?: string; outcome?: Outcome; blocked?: boolean; kind?: string; wasHeld?: boolean }
interface Snap { queue: string[]; held: boolean; retryPending: boolean }
interface State { sends: { text: string; outcome: Outcome; kind: string; wasHeld: boolean }[] }
interface App {
  queue: { id: string; text: string }[];
  held: boolean; sendingId: string; seq: number; nextOutcome: Outcome; retryOutcome: Outcome;
  uncertain: boolean; // trava do serviço (canBegin/mayAdvanceQueue): uma incerteza fecha a sessão
  lastRetry?: Promise<Reply>;
  timers: { cb: () => void; cancelled: boolean }[];
  intake: ReturnType<typeof createQueueIntake>;
  retries: ReturnType<typeof createQueueRetry>;
}

/** Contrato do send() do chat: aceite=true; falha chama onFailure(safe) e devolve false. */
async function fakeSend(app: App, _text: string, outcome: Outcome, onFailure?: (safe: boolean) => void): Promise<boolean> {
  await Promise.resolve(); // o envio real espera connect/prompt: sobreposição enxerga o envio em voo
  if (outcome === "accepted") return true;
  onFailure?.(outcome === "refused");
  return false;
}

function makeApp(): App {
  const app = {
    queue: [{ id: "q0", text: "queued-1" }], held: false, sendingId: "", seq: 0,
    nextOutcome: "accepted" as Outcome, retryOutcome: "accepted" as Outcome, uncertain: false, timers: [],
  } as App;
  app.retries = createQueueRetry({
    retry: () => { app.lastRetry = flushHead(app, app.retryOutcome); },
    hold: () => { app.held = true; },
    waiting: () => {},
    schedule: (cb: () => void) => { const t = { cb, cancelled: false }; app.timers.push(t); return t as unknown as ReturnType<typeof setTimeout>; },
    cancel: (h: unknown) => { (h as { cancelled: boolean }).cancelled = true; },
  });
  app.intake = createQueueIntake({
    enqueue: (text: string) => { app.queue.push({ id: `q${app.queue.length}-s${app.seq++}`, text }); },
    release: () => { app.held = false; },
    isHeld: () => app.held,
    rehold: () => { app.held = true; },
    send: (text: string, _images: undefined, options: { steer?: boolean }) => fakeSend(app, text, app.nextOutcome),
    isComposerCommand: () => false,
    state: () => ({ attachments: [], pdfAttachments: [], connected: true, busy: false, switching: false }),
    prompt: () => null,
    connect: async () => {},
  });
  return app;
}

/** Espelho do flushQueue de queue.mjs: guarda de voo, trava de incerteza (mayAdvanceQueue), shift só no aceite, fail(safe) no resto. */
async function flushHead(app: App, outcome: Outcome): Promise<Reply> {
  if (app.sendingId || !app.queue.length || app.held || app.retries.pending || app.uncertain) return { blocked: true };
  const item = app.queue[0];
  app.sendingId = item.id;
  let retryable = false;
  const posted = await fakeSend(app, item.text, outcome, (safe) => { retryable = safe; });
  app.sendingId = "";
  if (outcome === "uncertain") app.uncertain = true;
  if (app.queue[0] === item && posted) app.queue.shift();
  if (!posted && !app.held) app.retries.fail(retryable);
  return { text: item.text, outcome, kind: "flush" };
}

/** Espelho do steerNow de queue.mjs: sai antes, volta só na recusa provada; incerto segura.
 *  Com entrega incerta na conversa o serviço recusa antes da escrita
 *  (canSteer/canBegin): posted=false, safe=true — o item volta, nada foi reenviado. */
async function steerHead(app: App, outcome: Outcome): Promise<Reply> {
  const at = 0;
  const item = app.queue[at];
  if (!item || app.sendingId === item.id) return { blocked: true }; // canSteerQueued recusa o que está em voo
  app.queue.splice(at, 1);
  if (app.uncertain) {
    restoreQueuedAt(app.queue, item, at);
    return { text: item.text, outcome: "refused", kind: "steer" };
  }
  let safe = false;
  const posted = await fakeSend(app, item.text, outcome, (v) => { safe = v; });
  if (outcome === "uncertain") app.uncertain = true;
  const decision = steerQueuedOutcome(posted, safe);
  if (decision === "restore") restoreQueuedAt(app.queue, item, at);
  else if (decision === "hold") app.held = true;
  return { text: item.text, outcome, kind: "steer" };
}

const fila = host<App, Act, Reply, Snap>({
  open: () => makeApp(),
  act: async (app, a) => {
    if (a.op === "flush") return flushHead(app, a.outcome);
    if (a.op === "steer") return steerHead(app, a.outcome);
    if (a.op === "fireTimer") {
      const t = app.timers.find((x) => !x.cancelled);
      if (!t) return { blocked: true };
      t.cancelled = true;
      app.retryOutcome = a.outcome;
      t.cb(); // retry chama flushHead lendo retryOutcome já fixado
      return app.lastRetry || { blocked: true };
    }
    app.nextOutcome = a.outcome; // o closure do send do intake lê na chamada, síncrona no submit
    if (app.uncertain) return { blocked: true }; // canBegin recusa antes da escrita
    const text = `direct-${app.seq++}`;
    const wasHeld = app.held;
    await app.intake.submit(text);
    if (a.outcome === "uncertain") app.uncertain = true;
    return { text, outcome: a.outcome, kind: "submit", wasHeld };
  },
  observe: (app) => ({
    queue: app.queue.map((i) => i.text),
    held: app.held,
    retryPending: app.retries.pending,
  }),
});

const OUTCOMES: Outcome[] = ["accepted", "refused", "uncertain"];

export default test<Act, State, { fila: typeof fila }>({
  id: "fila-lateral",
  description: "envios sobrepostos, recusa provada, incerteza, steer e retry da fila",
  maxSteps: 10,
  concurrency: 2,
  hosts: { fila },
  state: () => ({ sends: [] }),
  choices(w): Choice<Act>[] {
    const out: Choice<Act>[] = [];
    for (const outcome of OUTCOMES) {
      out.push(choice<Act>({ op: "flush", outcome }));
      out.push(choice<Act>({ op: "steer", outcome }));
      out.push(choice<Act>({ op: "submit", outcome }, 1));
      if (w.snapshots.fila.retryPending) out.push(choice<Act>({ op: "fireTimer", outcome }));
    }
    return out;
  },
  act(w, a) { w.hosts.fila.send(a); },
  reply(w, _sent, reply) {
    const r = reply as Reply;
    if (r.text && r.outcome) w.state.sends.push({ text: r.text, outcome: r.outcome, kind: r.kind || "flush", wasHeld: r.wasHeld === true });
  },
  check(w) {
    const byText = new Map<string, Outcome[]>();
    for (const s of w.state.sends) byText.set(s.text, [...(byText.get(s.text) || []), s.outcome]);
    for (const [text, kinds] of byText) {
      assert(kinds.filter((k) => k === "accepted").length <= 1, "delivered-once",
        `${text} aceito ${kinds.filter((k) => k === "accepted").length}x (${kinds.join(",")})`);
      const firstUncertain = kinds.indexOf("uncertain");
      assert(firstUncertain < 0 || kinds.slice(firstUncertain + 1).every((k) => k === "refused"),
        "uncertain-never-resent", `${text} reenviado após incerteza (${kinds.join(",")})`);
    }
    const last = w.state.sends[w.state.sends.length - 1];
    // Submit direto sem fila segurada não volta a segurar por desenho
    // (queue-intake.mjs): quem segura nesse caminho é o evento desk-failed do
    // renderer + mayAdvanceQueue, fora deste host — invariante só para flush/
    // steer e para submit com fila segurada (reholdAfterSend).
    if (last?.outcome === "uncertain" && w.snapshots.fila.queue.length > 0 && (last.kind !== "submit" || last.wasHeld)) {
      assert(w.snapshots.fila.held && !w.snapshots.fila.retryPending, "uncertain-holds-queue",
        `após incerteza: held=${w.snapshots.fila.held} retryPending=${w.snapshots.fila.retryPending} fila=${w.snapshots.fila.queue.join(",")}`);
    }
  },
});
