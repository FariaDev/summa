// B.11 fatia 18 (tear, área a): modelo do chat lateral do porte.
// Dirige o `criarLateral` real (casca-real/sidechat-shim.mjs) por sequências
// de ações — prompt, warm, abort, save e suspender (troca de conversa) —
// inclusive rodadas concorrentes de 2 ações, contra um fake determinístico
// do tutor. Invariantes nomeados em `check`/`reply`:
//   - um-prompt-em-voo: no máximo um POST /prompt em voo no fake;
//   - delivery-quieta: fora de `transmitting` ao fim de cada passo;
//   - falas-anexadas: as falas do usuário visíveis são exatamente as que
//     os replies marcaram como enviadas ou anexadas-antes-de-interromper.
// O segundo modelo, `lateral-troca-de-janela`, está no fim do arquivo.
// Rodar: npx tear test tests/tear-lateral.tear.ts --runs 200
import { assert, choice, expect, host, test, type Choice } from "@anomaly/tear/mbt";
import { criarLateral } from "../casca-real/sidechat-shim.mjs";
import { criarMesaSimulada, criarPainelLateral, criarTela, textosDe } from "./apoio-mesa-simulada.mjs";

interface ResultadoPrompt {
  sent: boolean;
  retryable?: boolean;
  uncertain?: boolean;
  appended?: boolean;
  error?: string;
}
interface MensagemVisivel {
  role: string;
  content: unknown;
}
interface PayloadLateral {
  id: string;
  draft: string;
  delivery: { status: string; at: number } | null;
  messages: MensagemVisivel[];
}
interface MetodosLateral {
  sidechatOpen(input?: Record<string, unknown>): Promise<{ id: string }>;
  sidechatRead(input: { id: string }): Promise<PayloadLateral>;
  sidechatPrompt(input: { id: string; text: string }): Promise<ResultadoPrompt>;
  sidechatWarm(input: { id: string }): Promise<{ warmed: boolean }>;
  sidechatAbort(input: { id: string }): Promise<{ aborted: boolean; error?: string }>;
  sidechatSave(input: { id: string; draft: string }): Promise<{ ok: boolean; draft: string }>;
}
interface LateralHost {
  metodos: MetodosLateral;
  suspender(): { closed: number };
  rotaSseQuadro(quadro: unknown): boolean;
}
interface ContagemHttp {
  emVoo: number;
  maxSimultaneos: number;
}
interface AppFake {
  lateral: LateralHost;
  id: string;
  contagem: ContagemHttp;
}
interface Snap {
  deliveryStatus: string | null;
  userTexts: string[];
  draft: string;
  maxSimultaneos: number;
}
type Act =
  | { op: "prompt"; text: string }
  | { op: "warm" }
  | { op: "abort" }
  | { op: "save"; draft: string }
  | { op: "suspender" };
interface Estado {
  seq: number;
  anexadas: string[];
  rascunhos: string[];
}
const STATUS_DELIVERY = ["transmitting", "accepted", "settled", "uncertain", "refused"];

/** O fake roteirizado do tutor: prompt aceito + quadro de fecho do turno. */
function montarFake(sigla: ContagemHttp, titular: { lateral: LateralHost | null }) {
  const arquivos = new Map<string, string>();
  let contadorIds = 0;
  let contadorSessoes = 0;
  /* Loja fiel: o lateral novo grava o descritor nativo em
     conversations/opencode-<uuid>.json (createNativeConversation,
     conversations.cjs:236-246) e o lateral em sidechats/sc-<uuid>.json +
     sidechats/index.json (sidechat-store.cjs:104-115,165-178). */
  const invoke = async (comando: string, args: Record<string, unknown> = {}) => {
    if (comando === "casca_estudo_ler") return arquivos.get(String(args.nome)) ?? null;
    if (comando === "casca_estudo_gravar") {
      arquivos.set(String(args.nome), String(args.texto));
      return null;
    }
    if (comando === "casca_conversa_ler") return arquivos.get(`conversations/${String(args.nome)}`) ?? null;
    if (comando === "casca_conversa_gravar") {
      const nome = String(args.nome);
      arquivos.set(`conversations/${nome}`, String(args.texto));
      return `/tmp/casca/conversations/${nome}`;
    }
    if (comando === "casca_conversa_turno_remover") {
      return arquivos.delete(`conversations/${String(args.nome)}.turn`);
    }
    if (comando === "casca_lateral_listar") {
      return [...arquivos.keys()]
        .filter((chave) => chave.startsWith("sidechats/"))
        .map((chave) => chave.slice("sidechats/".length))
        .sort();
    }
    if (comando === "casca_lateral_ler") return arquivos.get(`sidechats/${String(args.nome)}`) ?? null;
    if (comando === "casca_lateral_gravar") {
      const nome = String(args.nome);
      arquivos.set(`sidechats/${nome}`, String(args.texto));
      return `/tmp/casca/sidechats/${nome}`;
    }
    if (comando === "casca_lateral_antiga_ler") return arquivos.get("sidechats.json") ?? null;
    if (comando === "casca_lateral_antiga_remover") return arquivos.delete("sidechats.json");
    if (comando === "casca_tutor_pasta_conversa") return `/tmp/casca/runtime/opencode-workspaces/${String(args.id)}`;
    if (comando === "casca_mesa_mcp_registrar") return { status: 200, connected: true };
    return null;
  };
  const fecharTurnoFake = (rota: string, tipoQuadro: string) => {
    const sessionId = rota.split("/")[3] ?? "";
    titular.lateral?.rotaSseQuadro({ type: tipoQuadro, data: { sessionID: sessionId } });
  };
  const tutorHttp = async (metodo: string, rota: string, corpo?: { id?: string }) => {
    if (metodo === "GET" && rota.startsWith("/api/mcp")) return { status: 200, payload: { data: [{ name: "mesa", status: "connected" }] } };
    if (metodo === "PUT" && rota.includes("/instructions/entries/")) return { status: 204, payload: null };
    if (metodo === "POST" && rota === "/api/session") {
      const id = typeof corpo?.id === "string" && corpo.id ? corpo.id : `ses_tear_${++contadorSessoes}`;
      return { status: 200, payload: { data: { id } } };
    }
    if (metodo === "GET" && rota.includes("/message")) return { status: 200, payload: { data: [] } };
    if (metodo === "POST" && rota.endsWith("/prompt")) {
      sigla.emVoo += 1;
      sigla.maxSimultaneos = Math.max(sigla.maxSimultaneos, sigla.emVoo);
      await Promise.resolve();
      await Promise.resolve();
      sigla.emVoo -= 1;
      fecharTurnoFake(rota, "session.execution.succeeded");
      return { status: 200, payload: { id: corpo?.id ?? "", type: "user" } };
    }
    if (metodo === "POST" && rota.endsWith("/interrupt")) {
      fecharTurnoFake(rota, "session.execution.interrupted");
      return { status: 200, payload: {} };
    }
    return { status: 200, payload: {} };
  };
  return {
    invoke,
    tutorHttp,
    garantirTutor: async () => {},
    tutorLigado: () => true,
    registrarReal: () => {},
    registrarChamada: () => {},
    stubNomeado: () => async () => ({}),
    dirCasca: () => "/tmp/casca",
    sessaoPrincipal: () => ({ id: "ses_local_1", path: "tutor/ses_local_1", courseId: "curso-b1" }),
    historicoPrincipal: async () => [],
    estudoAtual: () => ({ title: "Lista 3", xopp: "" }),
    estudoDesligado: () => false,
    nomeCurso: () => "Cálculo I",
    caminhosAutorizados: () => [],
    xoppPermitido: () => false,
    idioma: () => "pt-BR",
    modeloPrincipal: () => "opencode/fake-1",
    tradutorPrincipalOcupado: () => false,
    cartao: () => null,
    definirSessaoCartaoForcada: () => {},
    recusaRodada: async () => "",
    uuid: () => `00000000-0000-4000-8000-${String(++contadorIds).padStart(12, "0")}`,
  };
}

const lateralHost = host<AppFake, Act, unknown, Snap>({
  open: async () => {
    const contagem: ContagemHttp = { emVoo: 0, maxSimultaneos: 0 };
    const titular: { lateral: LateralHost | null } = { lateral: null };
    const lateral = criarLateral(montarFake(contagem, titular)) as unknown as LateralHost;
    titular.lateral = lateral;
    const aberta = await lateral.metodos.sidechatOpen({});
    return { lateral, id: aberta.id, contagem };
  },
  act: async (app, a) => {
    const m = app.lateral.metodos;
    if (a.op === "prompt") return m.sidechatPrompt({ id: app.id, text: a.text });
    if (a.op === "warm") return m.sidechatWarm({ id: app.id });
    if (a.op === "abort") return m.sidechatAbort({ id: app.id });
    if (a.op === "save") return m.sidechatSave({ id: app.id, draft: a.draft });
    return app.lateral.suspender();
  },
  observe: async (app) => {
    const payload = await app.lateral.metodos.sidechatRead({ id: app.id });
    const userTexts: string[] = [];
    for (const mensagem of payload.messages) {
      if (mensagem.role !== "user" || !Array.isArray(mensagem.content)) continue;
      for (const parte of mensagem.content) {
        if (parte && typeof parte === "object" && (parte as { type?: string }).type === "text") {
          userTexts.push(String((parte as { text?: unknown }).text ?? ""));
        }
      }
    }
    return {
      deliveryStatus: payload.delivery?.status ?? null,
      userTexts,
      draft: payload.draft,
      maxSimultaneos: app.contagem.maxSimultaneos,
    };
  },
});

export default test<Act, Estado, { lateral: typeof lateralHost }>({
  id: "lateral-entrega",
  maxSteps: 12,
  concurrency: 2,
  hosts: { lateral: lateralHost },
  state: () => ({ seq: 0, anexadas: [], rascunhos: [] }),
  choices(w): Choice<Act>[] {
    return [
      choice<Act>({ op: "prompt", text: `pergunta-${w.state.seq}-a` }, 3),
      choice<Act>({ op: "prompt", text: `pergunta-${w.state.seq}-b` }, 1),
      choice<Act>({ op: "warm" }, 1),
      choice<Act>({ op: "abort" }, 1),
      choice<Act>({ op: "save", draft: `rascunho-${w.state.seq}` }, 1),
      choice<Act>({ op: "suspender" }, 1),
    ];
  },
  act(w, a) {
    if (a.op === "prompt") w.state.seq += 1;
    if (a.op === "save") w.state.rascunhos.push(a.draft);
    w.hosts.lateral.send(a);
  },
  reply(w, sent, r) {
    const acao = sent.action as Act;
    if (acao.op !== "prompt") return;
    const res = r as ResultadoPrompt;
    if (res.sent) {
      assert(res.error === undefined, "prompt-enviado-sem-erro", `sent=true com error=${String(res.error)}`);
      w.state.anexadas.push(acao.text);
      return;
    }
    assert(typeof res.error === "string" && res.error.length > 0, "prompt-recusado-com-erro", JSON.stringify(res));
    if (res.appended === true) w.state.anexadas.push(acao.text);
  },
  check(w) {
    const snap = w.snapshots.lateral;
    assert(snap.maxSimultaneos <= 1, "um-prompt-em-voo", `maxSimultaneos=${snap.maxSimultaneos}`);
    assert(
      snap.deliveryStatus === null || STATUS_DELIVERY.includes(snap.deliveryStatus),
      "delivery-status-valido",
      `status=${String(snap.deliveryStatus)}`,
    );
    assert(snap.deliveryStatus !== "transmitting", "delivery-quieta", "delivery seguiu transmitting em repouso");
    const visiveis = [...snap.userTexts].sort();
    const anexadas = [...w.state.anexadas].sort();
    expect(visiveis, "falas-anexadas-batem-com-envios").toEqual(anexadas);
    if (snap.draft !== "") {
      assert(w.state.rascunhos.includes(snap.draft), "rascunho-veio-de-save", `draft=${snap.draft}`);
    }
  },
});

// ---------------------------------------------------------------------------
// O lateral muda de janela (destacar, trazer de volta, fechar pelo sistema) em
// qualquer ponto da pergunta, da resposta e das gravações. As duas janelas são a
// Mesa inteira (`shim-boot.mjs`) sobre o mesmo disco e o mesmo tutor falsos.
//   - sem-reenvio: cada pergunta chega ao servidor no máximo uma vez;
//   - sem-repetir: nenhum pedaço da resposta aparece duas vezes;
//   - texto-inteiro: em repouso, o painel à vista mostra as perguntas e tudo o que
//     o servidor já escreveu, na ordem, e só parece ocupado se ele estiver;
//   - incerta-com-motivo: "não sei se chegou" só aparece se a conexão caiu, se o
//     envio ou a gravação passou do prazo da troca, ou se a janela foi fechada pelo
//     sistema com um deles no meio.
interface AppTroca {
  mesa: ReturnType<typeof criarMesaSimulada>;
  principal: any;
  naPrincipal: ReturnType<typeof criarPainelLateral>;
  solto: ReturnType<typeof criarPainelLateral> | null;
  /** O painel que a pessoa vê já abriu. */
  aberto: boolean;
  serie: number;
  perguntas: string[];
  presas: Set<string>;
  desculpa: string;
  trocando: boolean;
  presoMs: number;
}
type ActTroca =
  | { op: "perguntar" | "pedaco" | "terminar" | "passo" | "falhar" | "parar" | "novo" | "destacar" | "abrirSolta" | "voltar" | "fechar" | "cair" }
  | { op: "segurar" | "soltar"; nome: string }
  | { op: "andar"; ms: number };
interface SnapTroca { repetidas: string[]; pedacos: string[]; esperado: string; visto: string; ocupado: string; incerta: string }
const PRESAS_TROCA = ["prompt", "casca_lateral_gravar", "casca_conversa_gravar", "casca_conversa_turno_gravar", "casca_sidechat_pedir"];

const trocaHost = host<AppTroca, ActTroca, unknown, SnapTroca>({
  open: async () => {
    const mesa = criarMesaSimulada();
    const principal = await mesa.abrirJanela();
    await mesa.esperar(criarTela(mesa, principal).abrir());
    const naPrincipal = criarPainelLateral(mesa, principal);
    await mesa.esperar(naPrincipal.abrir());
    const app: AppTroca = { mesa, principal, naPrincipal, solto: null, aberto: true, serie: 0, perguntas: [], presas: new Set(), desculpa: "", trocando: false, presoMs: 0 };
    principal.lateralSalvo = (dados: any) => { naPrincipal.adotar(dados); app.aberto = true; app.trocando = false; };
    return app;
  },
  act: async (app, a) => {
    const { mesa } = app;
    const { solta, tutor } = mesa;
    const painel = solta.pedida ? app.solto : app.naPrincipal;
    const vez = tutor.ocupadas()[0];
    const noMeio = () => !!painel?.P.enviando || app.presas.size > 0;
    switch (a.op) {
      case "perguntar": {
        /* Depois de "Trazer de volta" a janela já está fechando. */
        if (!app.aberto || app.trocando || !painel || painel.P.busy || painel.P.incerta || painel.P.enviando) break;
        const texto = `pergunta ${(app.serie += 1)}`;
        app.perguntas.push(texto);
        void painel.perguntar(texto);
        break;
      }
      case "pedaco": if (vez) tutor.pedaco(vez); break;
      case "terminar": if (vez) tutor.terminar(vez); break;
      case "passo": if (vez) tutor.passo(vez); break;
      case "falhar": if (vez) tutor.falhar(vez); break;
      case "parar": if (app.aberto && painel?.P.busy) void painel.parar().catch(() => {}); break;
      case "novo":
        if (!app.aberto || !painel || painel.P.busy || painel.P.enviando || app.presas.size) break;
        app.perguntas = []; app.desculpa = "";
        await mesa.esperar(painel.abrir(true));
        break;
      case "destacar":
        if (solta.pedida || !app.aberto) break;
        app.aberto = false; app.solto = null;
        app.trocando = true;
        void app.principal.gestos.soltar();
        break;
      case "abrirSolta": {
        if (!solta.pedida || solta.janela) break;
        const janela = await mesa.abrirSolta();
        const solto = criarPainelLateral(mesa, janela);
        app.solto = solto;
        void criarTela(mesa, janela).abrir().then(() => solto.abrir()).then(() => { if (app.solto === solto) { app.aberto = true; app.trocando = false; } }).catch(() => {});
        break;
      }
      case "voltar":
        if (!solta.janela || !app.aberto) break;
        app.trocando = true;
        void solta.janela.gestos.voltar().catch(() => {});
        break;
      case "fechar":
        if (!solta.janela) break;
        if (noMeio() || !app.aberto) app.desculpa ||= "fechou com algo no meio";
        app.aberto = false;
        mesa.fecharSolta();
        break;
      case "cair": tutor.cair(); app.desculpa ||= "a conexão caiu"; break;
      case "segurar": app.presas.add(a.nome); mesa.segurar(a.nome); break;
      case "soltar": app.presas.delete(a.nome); mesa.soltar(a.nome); break;
      case "andar": break;
    }
    const pedida = solta.pedida;
    const travada = app.trocando && app.presas.size > 0;
    await mesa.relogio.andar(a.op === "andar" ? a.ms : 5);
    if (pedida && !solta.pedida) app.solto = null;
    /* A troca espera 7 s por um envio ou gravação; depois disso, incerta é o certo. */
    if (travada) app.presoMs += a.op === "andar" ? a.ms : 5;
    if (app.presoMs > 6000) app.desculpa ||= "a troca passou do prazo";
    if (!app.presas.size) app.presoMs = 0;
    return null;
  },
  observe: async (app) => {
    const { mesa } = app;
    const { tutor, solta } = mesa;
    const chegou = tutor.recebidas.map((r) => r.texto.split("\n").at(-1)!);
    const painel = solta.pedida ? app.solto : app.naPrincipal;
    const snap: SnapTroca = { repetidas: chegou.filter((t, i) => chegou.indexOf(t) !== i), pedacos: [], esperado: "", visto: "", ocupado: "", incerta: "" };
    if (!painel || !app.aberto) return snap;
    const { P } = painel;
    const texto = painel.texto().join("\n");
    const pedacos = texto.match(/\[msg_[^\]]*\]/g) ?? [];
    snap.pedacos = pedacos.filter((t, i) => pedacos.indexOf(t) !== i);
    if (P.incerta) { snap.incerta = app.desculpa || "sem motivo"; return snap; }
    if (app.desculpa || app.presas.size || P.enviando) return snap;
    const sessao = tutor.sessoes.get(tutor.recebidas.findLast((r) => app.perguntas.includes(r.texto.split("\n").at(-1)!))?.sessao ?? "");
    const parte = (id: string) => (sessao.turno?.id === id ? sessao.turno.texto : textosDe(sessao.mensagens.filter((m: any) => m.id === id).map((m: any) => ({ role: "assistant", content: m.content })), "assistant").join(""));
    snap.esperado = app.perguntas.flatMap((p, i) => [p, ...(sessao?.partes[i] ?? []).map(parte).filter(Boolean)]).join("\n");
    snap.visto = texto;
    if (P.busy !== !!sessao?.turno) snap.ocupado = `painel ${P.busy}, servidor ${!!sessao?.turno}`;
    return snap;
  },
  close: async (app) => { for (const j of [...app.mesa.janelas]) j.matar(); },
});

export const trocaDeJanela = test<ActTroca, { presas: string[]; n: number }, { mesa: typeof trocaHost }>({
  id: "lateral-troca-de-janela",
  maxSteps: 30,
  hosts: { mesa: trocaHost },
  state: () => ({ presas: [], n: 0 }),
  choices(w): Choice<ActTroca>[] {
    return [
      choice<ActTroca>({ op: "perguntar" }, 6), choice<ActTroca>({ op: "pedaco" }, 6), choice<ActTroca>({ op: "terminar" }, 3), choice<ActTroca>({ op: "passo" }, 2), choice<ActTroca>({ op: "falhar" }, 1), choice<ActTroca>({ op: "parar" }, 1),
      choice<ActTroca>({ op: "novo" }, 1), choice<ActTroca>({ op: "destacar" }, 4), choice<ActTroca>({ op: "abrirSolta" }, 5), choice<ActTroca>({ op: "voltar" }, 3), choice<ActTroca>({ op: "fechar" }, 2), choice<ActTroca>({ op: "cair" }, 1),
      choice<ActTroca>({ op: "segurar", nome: PRESAS_TROCA[w.state.n % PRESAS_TROCA.length] }, 1), choice<ActTroca>({ op: "segurar", nome: "casca_sidechat_pedir" }, 1),
      ...w.state.presas.map((nome) => choice<ActTroca>({ op: "soltar", nome }, 3)),
      choice<ActTroca>({ op: "andar", ms: 1000 }, 1), choice<ActTroca>({ op: "andar", ms: 9000 }, 1),
    ];
  },
  act(w, a) {
    w.state.n += 1;
    if (a.op === "segurar") w.state.presas = [...new Set([...w.state.presas, a.nome])];
    if (a.op === "soltar") w.state.presas = w.state.presas.filter((n) => n !== a.nome);
    w.hosts.mesa.send(a);
  },
  reply() {},
  check(w) {
    const s = w.snapshots.mesa;
    assert(s.repetidas.length === 0, "sem-reenvio", s.repetidas.join(", "));
    assert(s.pedacos.length === 0, "sem-repetir", s.pedacos.join(", "));
    expect(s.visto, "texto-inteiro").toEqual(s.esperado);
    assert(s.ocupado === "", "texto-inteiro", s.ocupado);
    assert(s.incerta !== "sem motivo", "incerta-com-motivo", "entrega incerta sem motivo");
  },
});
