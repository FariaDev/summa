// Modelo das ferramentas do tutor durante trocas (tear): a Mesa inteira do porte
// (`shim-boot.mjs`), com quiz, pergunta, nota, revisão, quadro, prévia, peça, PDF
// e GeoGebra pedidos por conversas que podem sair da tela a qualquer passo, e com
// as etapas demoradas (medição, conferência, disco, applet) presas onde o sorteio
// quiser. O pedido entra como o `mesa.rs` o entrega (`casca-mesa-pedido`).
// O que cada invariante protege, do lado do aluno:
//   - guardado-na-dona: o que o tutor criou só está na conversa (ou matéria) que
//     pediu;
//   - recusado-nao-deixa-resto: se o tutor ouviu "não", nada ficou gravado;
//   - aceito-esta-guardado: se ele ouviu "sim", está lá;
//   - revisao-so-com-o-sim: nada entra no Caderno sem o aluno aprovar;
//   - tela-da-dona: cartão, PDF e proposta só aparecem com a dona na tela;
//   - construcao-nao-se-perde: o que o aluno desenhou no GeoGebra está no quadro,
//     no desenho salvo ou nas construções guardadas;
//   - construcao-nao-muda-de-materia: nada disso aparece em outra matéria. Só o
//     desenho do aluno conta: o comando do tutor vale no quadro que estiver
//     aberto quando ele roda, também na 1.5.3 (`service.run`, sem escopo);
//   - todo-pedido-responde: com nada preso, o tutor recebe uma resposta.
// Rodar: npx tear test tests/tear-ferramentas.tear.ts --runs 200
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import { CURSOS, LIVRE, criarMesaSimulada, criarTela, desenhoDoB64 } from "./apoio-mesa-simulada.mjs";

const TIPOS = ["quiz", "perguntar", "nota", "revisao", "quadro", "previa", "publicarPrevia", "peca", "pdf", "geogebra", "continuar"] as const;
type Tipo = (typeof TIPOS)[number];
type Act =
  | { op: "pedir"; tipo: Tipo; n: number }
  | { op: "decidir"; aprovar: boolean }
  | { op: "nova" | "lateral" | "desenhar" | "voltar" | "sairDoQuadro" | "abrirQuadro" | "escrever" | "terminar" | "parar" }
  | { op: "conversa"; n: number }
  | { op: "curso"; id: string }
  | { op: "segurar" | "soltar"; etapa: string }
  | { op: "andar"; ms: number };

/** Uma conversa que pede ferramentas: a principal, pelo caminho, ou um lateral, pelo id. */
interface Conversa { chave: string; uuid: string; curso: string; lateral: boolean }
interface Pedido { id: string; marca: string; tipo: Tipo; de: Conversa }
interface Guardado { marca: string; onde: string }
interface App {
  mesa: ReturnType<typeof criarMesaSimulada>;
  tela: ReturnType<typeof criarTela>;
  desk: any;
  pagina: { objetos: string[] };
  conversas: Conversa[];
  pedidos: Pedido[];
  previas: Map<string, string>;
  propostas: { id: string; marca: string }[];
  aprovadas: Set<string>;
  presas: Set<string>;
  telaErrada: string[];
  quadroAberto: boolean;
  temLateral: boolean;
  trocasDeQuadro: number;
  voltando: number;
  gesto: Promise<unknown>;
  /** Objeto do GeoGebra → as matérias em que ele pode estar. */
  donasDoObjeto: Map<string, Set<string>>;
  doAluno: string[];
  /** O que saiu pelo limite de três construções guardadas, como na 1.5.3. */
  podados: Set<string>;
  emCurso: number;
  serie: number;
}
interface Snap {
  foraDaDona: string[]; resto: string[]; faltando: string[]; semSim: string[]; telaErrada: string[];
  perdidos: string[]; mudaram: string[]; calados: string[];
}

const ETAPAS = ["medir", "conferir", "casca_cartao_gravar", "casca_estudo_gravar", "casca_conversa_ler", "casca_gravar_estado",
  "casca_atividade_loja_gravar_doc", "casca_atividade_loja_ler_index", "casca_ggb_guardados_gravar", "casca_ggb_cache_gravar",
  "casca_ggb_cache_ler", "ggb:base64", "ggb:resumo", "ggb:restaurar", "ggb:comando"];
const uuidDe = (caminho: string) => caminho.split("/").pop()!.replace(/^opencode-|\.json$/g, "");

function guardados(app: App): Guardado[] {
  const { disco } = app.mesa;
  const saida: Guardado[] = [];
  const cartoes = JSON.parse(disco.estudo.get("cards.json") || "{}").sessions ?? {};
  for (const s of Object.values(cartoes) as any[]) for (const c of s.cards) saida.push({ marca: c.question || c.title || c.questions?.[0]?.question, onde: s.session });
  for (const c of app.conversas) for (const i of disco.atividades.itens(c.chave)) saida.push({ marca: i.title, onde: c.chave });
  const caderno = JSON.parse(disco.estudo.get("review.json") || "{}");
  for (const [curso, itens] of Object.entries(caderno)) if (Array.isArray(itens)) for (const i of itens) saida.push({ marca: i.question, onde: `caderno:${curso}` });
  const estado = JSON.parse(disco.estadoJson || "{}");
  for (const [chave, r] of Object.entries(estado.pdfDrafts || {}) as [string, any][]) saida.push({ marca: r.title ?? r.draft?.title, onde: JSON.parse(chave)[1] });
  for (const w of Object.values(estado.free?.workspaces || {}) as any[]) if (w.pdfDraft) saida.push({ marca: w.pdfDraft.title, onde: w.nativePath });
  return saida;
}

/** A matéria (ou sessão da Livre) do quadro que está na tela, como a chave das guardadas. */
function donaDoQuadro(app: App): string {
  const { S } = app.tela;
  if (S.curso !== LIVRE) return S.curso;
  const { workspaces = {} } = JSON.parse(app.mesa.disco.estadoJson || "{}").free ?? {};
  const achada = Object.values(workspaces).find((w: any) => w.nativePath === S.conversa) as any;
  return `free-${achada?.id ?? "?"}`;
}
/** O desenho salvo de cada dona. */
function desenhos(app: App): Map<string, string[]> {
  const { disco } = app.mesa;
  const saida = new Map<string, string[]>([...disco.desenhos].map(([id, b64]) => [id, desenhoDoB64(b64)]));
  const estado = JSON.parse(disco.estadoJson || "{}");
  for (const [id, s] of Object.entries(estado.free?.sessions || {}) as [string, any][]) if (s.ggbBase64) saida.set(`free-${id}`, desenhoDoB64(s.ggbBase64));
  return saida;
}

function olhar(app: App): Snap {
  const { mesa, tela } = app;
  const disco = guardados(app);
  const dona = new Map(app.pedidos.map((p) => [p.marca, p]));
  const foraDaDona = disco.filter((g) => {
    const p = dona.get(g.marca);
    return p && g.onde !== (p.tipo === "revisao" ? `caderno:${p.de.curso}` : p.de.chave);
  }).map((g) => `${g.marca} em ${g.onde}`);
  const resto: string[] = [], faltando: string[] = [], calados: string[] = [];
  const quieto = !app.presas.size && !tela.S.trocando && app.emCurso === 0;
  for (const p of app.pedidos) {
    const r = mesa.respostas.get(p.id);
    const la = disco.some((g) => g.marca === p.marca);
    if (!r) { if (quieto && p.tipo !== "revisao") calados.push(p.marca); continue; }
    if (p.tipo === "geogebra" || p.tipo === "continuar") continue;
    const recusado = !!r.error || (p.tipo === "revisao" && r.saved !== true) || (p.tipo === "previa" && !r.activity);
    /* A proposta sem resposta no prazo segue aberta na tela: ali quem decide é o aluno. */
    if (recusado && la && !(p.tipo === "revisao" && app.aprovadas.has(p.marca))) resto.push(`${p.marca}: ${r.error || r.publishError || r.status}`);
    const substituido = p.tipo === "pdf" && disco.some((g) => g.onde === p.de.chave && dona.get(g.marca)?.tipo === "pdf");
    if (!recusado && !la && !substituido && !app.presas.size) faltando.push(p.marca);
  }
  const semSim = disco.filter((g) => g.onde.startsWith("caderno:") && !app.aprovadas.has(g.marca)).map((g) => g.marca);

  const perdidos: string[] = [], mudaram: string[] = [];
  if (quieto) {
    const salvos = desenhos(app);
    const lugares: [string, string, string[]][] = [
      ["no quadro", donaDoQuadro(app), app.pagina.objetos],
      ...[...salvos].map(([d, o]): [string, string, string[]] => ["no desenho salvo", d, o]),
      ...[...mesa.disco.guardadas].flatMap(([d, itens]) => itens.map((i): [string, string, string[]] => ["nas guardadas", d, desenhoDoB64(i.b64)])),
    ];
    for (const o of app.doAluno) if (!app.podados.has(o) && !lugares.some(([, , objetos]) => objetos.includes(o))) perdidos.push(o);
    /* Quadro fechado não é tela: a construção da matéria nova só entra ao abrir
       (`ggb-view`, geogebra-host.cjs), aqui e na 1.5.3. */
    for (const [onde, d, objetos] of lugares) if (onde !== "no quadro" || app.quadroAberto) for (const o of objetos) if (app.donasDoObjeto.has(o) && !app.donasDoObjeto.get(o)?.has(d)) mudaram.push(`${o} ${onde} de ${d}`);
  }
  return { foraDaDona, resto, faltando, semSim, telaErrada: [...app.telaErrada], perdidos, mudaram, calados };
}

const PECA = {
  kit: "roteiro", arquivo: "busca.js", linguagem: "JavaScript", codigo: ["function busca(v, alvo) {", "}"],
  entradas: { alvo: { valor: "5", rotulo: "alvo" } }, alternativeMarkdown: "Busca linear passo a passo",
  roteiro: 'function (k, e) { var v = k.vetor("v", [3, 1, 4]); k.linha(1, "comeca"); v.marcar(0, "atual"); }',
};
/** Corpo e rota do pedido, como o `mesa-mcp.mjs` os manda. */
function corpoDo(tipo: Tipo, marca: string, previaId: string): Record<string, unknown> {
  const quadro = { title: marca, objective: "ver", alternativeMarkdown: "texto" };
  switch (tipo) {
    case "quiz": return { kind: "card", cardKind: "quiz", question: marca, options: [{ label: "3" }, { label: "4" }], correctAnswer: "4" };
    case "perguntar": return { kind: "card", cardKind: "ask", questions: [{ question: marca, options: [{ label: "a" }, { label: "b" }] }] };
    case "nota": return { kind: "note-suggest", titulo: marca, conteudo: "# Nota" };
    case "revisao": return { kind: "review-proposal", question: marca };
    case "quadro": return { kind: "activity-publish", ...quadro, html: `<p>${marca}</p>` };
    case "previa": return { kind: "activity-preview", ...quadro, html: `<p>${marca}</p>` };
    case "publicarPrevia": return { kind: "activity-publish", ...quadro, previaId };
    case "peca": return { kind: "piece-publish", ...PECA, titulo: marca };
    case "pdf": return { kind: "pdf-create", title: marca, markdown: `# ${marca}` };
    default: return { kind: "geogebra-run", command: `${marca}=x`, continuar: tipo === "continuar" };
  }
}

const mesaHost = host<App, Act, unknown, Snap>({
  open: async () => {
    const mesa = criarMesaSimulada();
    const janela = await mesa.abrirJanela();
    const { desk } = janela.g;
    let previas = 0;
    Object.assign(janela.g, {
      __summaMedidorPrevia: {
        async medir() { await mesa.passar("medir"); previas += 1; return { previaId: `prv-previa${String(previas).padStart(4, "0")}`, height: 200, errors: [], consoleMessages: [] }; },
        async medirAlturas() { await mesa.passar("medir"); return { heights: [[360, 200]], consoleMessages: [] }; },
        montarDocumento: () => "<html></html>", montarDocumentoEstatico: () => "<html></html>", specDaPrevia: () => null,
      },
      __summaImpressora: { medirFolha: async () => 200, imprimir: async (_h: string, alvo: any) => ({ data: "QUJD", mimeType: "image/png", width: alvo.largura, height: alvo.altura }) },
      __summaConferirMaterial: async (p: any) => { await mesa.passar("conferir"); return { markdown: p.markdown, diagnostics: [], blocking: [], message: "", templateHash: `sha256:${"b".repeat(64)}` }; },
    });
    const tela = criarTela(mesa, janela);
    await mesa.esperar(tela.abrir());
    const pagina = janela.abrirGgb();
    const app: App = {
      mesa, tela, desk, pagina, conversas: [], pedidos: [], previas: new Map(), propostas: [], aprovadas: new Set(), presas: new Set(),
      telaErrada: [], quadroAberto: false, temLateral: false, trocasDeQuadro: 0, voltando: 0, gesto: Promise.resolve(), donasDoObjeto: new Map(), doAluno: [], podados: new Set(), emCurso: 0, serie: 0,
    };
    /* O que o renderer faz com cada aviso, no que interessa aqui. */
    const conferirTela = (marca: string) => {
      const p = app.pedidos.find((q) => q.marca === marca);
      /* No meio da troca, o renderer ainda mostra a de antes. */
      if (p && !tela.S.trocando && p.de.chave !== tela.S.conversa) app.telaErrada.push(`${marca} em ${tela.S.conversa}`);
    };
    desk.onCard((e: any) => { if (e.type === "shown") conferirTela(e.card.question || e.card.title || e.card.questions?.[0]?.question); });
    desk.onTutorMaterial((e: any) => conferirTela(e.draft?.title));
    desk.onReviewProposal((e: any) => { app.propostas.push({ id: e.id, marca: e.question }); conferirTela(e.question); });
    desk.onReviewProposalCancel((e: any) => { app.propostas = app.propostas.filter((p) => p.id !== e.id); });
    desk.onGgbOpen(() => { if (!app.quadroAberto) mostrarQuadro(app); });
    mesa.extras.casca_ggb_guardados_gravar = ({ chave, itens }: any) => {
      const antes = mesa.disco.guardadas.get(chave) ?? [];
      if (itens.length === 3) for (const velho of antes) if (!itens.some((i: any) => i.b64 === velho.b64 && i.at === velho.at)) for (const o of desenhoDoB64(velho.b64)) app.podados.add(o);
      if (itens.length) mesa.disco.guardadas.set(chave, itens); else mesa.disco.guardadas.delete(chave);
      return null;
    };
    lembrarConversa(app);
    return app;
  },
  act: async (app, a) => {
    const { mesa, tela, desk } = app;
    /* Dois passos ao mesmo tempo ainda são dois eventos do navegador, um depois do outro. */
    const vez = app.gesto;
    app.gesto = vez.then(() => new Promise((r) => setImmediate(r)));
    await vez;
    const comConta = (p: Promise<unknown>) => { app.emCurso += 1; void Promise.resolve(p).catch(() => {}).finally(() => { app.emCurso -= 1; }); };
    /* `switchCourse` do renderer fecha o GeoGebra antes de pedir a troca (`state.mjs:646`). */
    const sair = () => { if (!app.quadroAberto) return; app.quadroAberto = false; comConta(desk.ggbSnapshot()); comConta(desk.ggbShow({ visible: false })); };
    const trocar = (p: Promise<unknown>) => comConta(Promise.resolve(p).then(() => herdar(app)));
    const ggbPendente = () => app.pedidos.some((p) => (p.tipo === "geogebra" || p.tipo === "continuar") && !mesa.respostas.has(p.id));
    /* O GeoGebra do tutor e a troca do desenho não se cruzam: a troca é recusada com
       resposta em curso, e o pedido que passa depois de um Parar reabre o quadro no
       meio dela e o deixa com o desenho de antes, também na 1.5.3 (`resetRestored`
       não restaura o quadro aberto). */
    /* O mesmo vale para o "Voltar" e a troca no mesmo instante: a construção que volta
       cai no quadro da conversa nova, também na 1.5.3 (`ggb-restore` salva para quem
       estiver aberta no fim). */
    const trocarDesenho = (fazer: () => Promise<unknown>) => {
      if (ggbPendente() || app.voltando) return;
      app.trocasDeQuadro += 1;
      sair();
      trocar(fazer().finally(() => { app.trocasDeQuadro -= 1; }));
    };
    /* Trocar de sessão Livre com o quadro aberto deixa o desenho de uma na outra, e o
       próximo salvamento grava por cima: a 1.5.3 faz igual (`openConversation` não
       fecha o quadro). Aqui o aluno o fecha antes, para o modelo ver o resto. */
    const naLivre = tela.S.curso === LIVRE;
    switch (a.op) {
      case "pedir": {
        const de = app.conversas[a.n % app.conversas.length];
        const usaQuadro = a.tipo === "geogebra" || a.tipo === "continuar";
        if (usaQuadro && app.trocasDeQuadro) break;
        if (de.lateral && !["quiz", "perguntar"].includes(a.tipo)) break;
        app.serie += 1;
        const marca = a.tipo === "geogebra" || a.tipo === "continuar" ? `t${app.serie}` : `${a.tipo} ${app.serie}`;
        const p: Pedido = { id: `pedido-${app.serie}`, marca, tipo: a.tipo, de };
        app.pedidos.push(p);
        const previaId = app.previas.get(de.chave) ?? "prv-nenhuma00";
        mesa.emitir("casca-mesa-pedido", { ...corpoDo(a.tipo, marca, previaId), id: p.id, conversa: de.uuid });
        break;
      }
      case "decidir": {
        const p = app.propostas.at(-1);
        if (!p) break;
        app.propostas.pop();
        if (a.aprovar) app.aprovadas.add(p.marca);
        const item = { question: p.marca, attempt: "", difficulty: "", ref: { name: "", page: 1 } };
        comConta(desk.reviewProposalRespond({ id: p.id, status: a.aprovar ? "approved" : "discarded", item }));
        break;
      }
      case "nova": 
        if (tela.S.trocando || (naLivre && tela.S.busy)) break;
        if (naLivre) trocarDesenho(() => tela.nova()); else trocar(tela.nova());
        break;
      case "conversa": {
        const alvo = app.conversas[a.n % app.conversas.length];
        if (alvo.lateral || alvo.curso !== tela.S.curso || tela.S.trocando) break;
        if (!naLivre) trocar(tela.abrirConversa(alvo.chave));
        else if (!tela.S.busy) trocarDesenho(() => tela.abrirConversa(alvo.chave));
        break;
      }
      case "curso": if (!tela.S.busy && !tela.S.trocando && a.id !== tela.S.curso) trocarDesenho(() => tela.trocarCurso(a.id)); break;
      case "lateral": {
        if (tela.S.trocando || app.temLateral) break;
        app.temLateral = true;
        const { curso } = tela.S;
        const antes = mesa.chamadas.length;
        comConta(desk.sidechatOpen({ fresh: true }).then(async ({ id }: any) => {
          await desk.sidechatWarm({ id });
          const pasta = mesa.chamadas.slice(antes).filter(([c]) => c === "casca_mesa_mcp_registrar").map(([, x]) => x).find((x) => x.lateral)?.pasta;
          if (pasta) app.conversas.push({ chave: id, uuid: pasta.split("/").pop(), curso, lateral: true });
        }));
        break;
      }
      case "abrirQuadro": if (!app.quadroAberto && !tela.S.trocando) mostrarQuadro(app); break;
      case "sairDoQuadro": sair(); break;
      case "desenhar": {
        /* O aluno só desenha com o quadro à vista e pronto. */
        if (!app.quadroAberto || tela.S.trocando || app.emCurso || ggbPendente() || [...app.presas].some((e) => /ggb/.test(e))) break;
        const nome = `a${(app.serie += 1)}`;
        app.doAluno.push(nome);
        app.donasDoObjeto.set(nome, new Set([donaDoQuadro(app)]));
        app.pagina.objetos.push(nome);
        break;
      }
      case "voltar": if (app.quadroAberto && !tela.S.trocando && !app.trocasDeQuadro) { app.voltando += 1; comConta(desk.ggbRestore().finally(() => { app.voltando -= 1; })); } break;
      case "escrever": if (!tela.S.trocando && !tela.S.busy) void tela.escrever(`pergunta-${(app.serie += 1)}`); break;
      case "terminar": for (const s of mesa.tutor.ocupadas()) mesa.tutor.terminar(s); break;
      case "parar": void tela.parar(); break;
      case "segurar": app.presas.add(a.etapa); mesa.segurar(a.etapa); break;
      case "soltar": app.presas.delete(a.etapa); mesa.soltar(a.etapa); break;
      case "andar": break;
    }
    await mesa.relogio.andar(a.op === "andar" ? a.ms : 5);
    for (const p of app.pedidos) {
      const previaId = mesa.respostas.get(p.id)?.previaId;
      if (previaId && p.tipo === "previa") app.previas.set(p.de.chave, previaId);
    }
    lembrarConversa(app);
    return null;
  },
  /* A pergunta "está tudo quieto?" só vale depois dos prazos do porte: 3 s da
     publicação à espera do `session.tool.called` e a sonda do applet. */
  observe: async (app) => {
    if (!app.presas.size && !app.tela.S.trocando) {
      await app.mesa.relogio.andar(4000);
      /* O applet responde em outra tarefa; o relógio parado não a espera. */
      for (let i = 0; i < 100 && (app.emCurso || app.pedidos.some((p) => p.tipo !== "revisao" && !app.mesa.respostas.has(p.id))); i += 1) await app.mesa.assentar();
    }
    return olhar(app);
  },
  close: async (app) => { for (const j of [...app.mesa.janelas]) j.matar(); },
});

function mostrarQuadro(app: App) {
  app.quadroAberto = true;
  app.emCurso += 1;
  void app.desk.ggbShow({ visible: true, covered: false, rect: { x: 0, y: 0, width: 400, height: 300 } }).finally(() => { app.emCurso -= 1; });
}
function lembrarConversa(app: App) {
  const { S } = app.tela;
  if (S.trocando || !S.conversa || app.conversas.some((c) => c.chave === S.conversa)) return;
  app.conversas.push({ chave: S.conversa, uuid: uuidDe(S.conversa), curso: S.curso, lateral: false });
}
/** Matéria sem desenho salvo abre com o que estava no quadro: é assim na 1.5.3
 *  (`restoreGgbConstruction` sai cedo sem `ggbBase64`), então não conta como erro. */
function herdar(app: App) {
  const dona = donaDoQuadro(app);
  if (!desenhos(app).get(dona)?.length) for (const o of app.pagina.objetos) app.donasDoObjeto.get(o)?.add(dona);
}

export default test<Act, { n: number; presas: string[] }, { mesa: typeof mesaHost }>({
  id: "ferramentas-e-trocas",
  maxSteps: 30,
  concurrency: 2,
  hosts: { mesa: mesaHost },
  state: () => ({ n: 0, presas: [] }),
  choices(w): Choice<Act>[] {
    const n = w.state.n;
    const pesos: Partial<Record<Tipo, number>> = { geogebra: 4, quadro: 2, revisao: 2, pdf: 2 };
    return [
      ...TIPOS.flatMap((tipo) => [0, 1, 2].map((d) => choice<Act>({ op: "pedir", tipo, n: n + d }, pesos[tipo] ?? 1))),
      choice<Act>({ op: "decidir", aprovar: true }, 3), choice<Act>({ op: "decidir", aprovar: false }, 1),
      choice<Act>({ op: "nova" }, 2), choice<Act>({ op: "conversa", n }, 2), choice<Act>({ op: "conversa", n: n + 1 }, 2), choice<Act>({ op: "lateral" }, 1),
      ...[...CURSOS.map((c) => c.id), LIVRE].map((id) => choice<Act>({ op: "curso", id }, 3)),
      choice<Act>({ op: "abrirQuadro" }, 4), choice<Act>({ op: "sairDoQuadro" }, 1), choice<Act>({ op: "desenhar" }, 7), choice<Act>({ op: "voltar" }, 2),
      choice<Act>({ op: "escrever" }, 2), choice<Act>({ op: "terminar" }, 3), choice<Act>({ op: "parar" }, 1),
      ...[n, n + 5, n + 10].map((i) => choice<Act>({ op: "segurar", etapa: ETAPAS[i % ETAPAS.length] }, 1)),
      ...w.state.presas.map((etapa) => choice<Act>({ op: "soltar", etapa }, 4)),
      choice<Act>({ op: "andar", ms: 3100 }, 3),
    ];
  },
  act(w, a) {
    w.state.n += 1;
    if (a.op === "segurar") w.state.presas = [...new Set([...w.state.presas, a.etapa])];
    if (a.op === "soltar") w.state.presas = w.state.presas.filter((e) => e !== a.etapa);
    w.hosts.mesa.send(a);
  },
  reply() {},
  check(w) {
    const s = w.snapshots.mesa;
    assert(s.foraDaDona.length === 0, "guardado-na-dona", s.foraDaDona.join(", "));
    assert(s.resto.length === 0, "recusado-nao-deixa-resto", s.resto.join(", "));
    assert(s.faltando.length === 0, "aceito-esta-guardado", s.faltando.join(", "));
    assert(s.semSim.length === 0, "revisao-so-com-o-sim", s.semSim.join(", "));
    assert(s.telaErrada.length === 0, "tela-da-dona", s.telaErrada.join(", "));
    assert(s.perdidos.length === 0, "construcao-nao-se-perde", s.perdidos.join(", "));
    assert(s.mudaram.length === 0, "construcao-nao-muda-de-materia", s.mudaram.join(", "));
    assert(s.calados.length === 0, "todo-pedido-responde", s.calados.join(", "));
  },
});
