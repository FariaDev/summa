// Modelo de salvar, fechar e reabrir (tear): a Mesa inteira do porte
// (`shim-boot.mjs`) morre em qualquer ponto, até com gravações no meio, e abre
// outra vez sobre o mesmo disco; às vezes um arquivo amanheceu ilegível.
// O que cada invariante protege, do lado do aluno, sempre depois de reabrir:
//   - abre: a Mesa abre e o tutor liga; com a conversa ilegível, uma nova funciona;
//   - conversa-continua: a pergunta aceita e a resposta que terminou na tela estão
//     na conversa em que aconteceram, e a conversa está na lista;
//   - resposta-parcial-continua: o que apareceu há mais de 8 s também;
//   - fila-continua: a mensagem que esperava a vez continua na fila da conversa;
//   - rascunho-continua: o texto do campo e o tema salvos voltam, ao reabrir a Mesa
//     e ao voltar para a conversa;
//   - caderno-continua: o item salvo no Caderno está lá, e o removido não volta;
//   - cartao-continua: o cartão mostrado e a resposta dada continuam;
//   - ilegivel-vira-copia: o arquivo ilegível está intacto ou na cópia.
// Só conta como confirmado o que a tela confirmou: a promessa voltou, ou o fim da
// resposta chegou. Rodar: npx tear test tests/tear-reabrir.tear.ts --runs 200
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import { CURSOS, LIVRE, criarMesaSimulada, criarTela, textosDe } from "./apoio-mesa-simulada.mjs";

const ALVOS = ["", "estado", "caderno", "cartoes", "conversa"] as const;
type Alvo = (typeof ALVOS)[number];
type Act =
  | { op: "escrever" | "pedaco" | "terminar" | "parar" | "nova" | "rascunho" | "anotar" | "apagar" | "cartao" | "responder" | "soltarFila" }
  | { op: "conversa"; n: number }
  | { op: "curso"; id: string }
  | { op: "segurar" | "soltar"; comando: string }
  | { op: "andar"; ms: number }
  | { op: "reabrir"; estragar: Alvo };

interface App {
  mesa: ReturnType<typeof criarMesaSimulada>;
  tela: ReturnType<typeof criarTela>;
  desk: any;
  serie: number;
  escritas: { texto: string; conversa: string }[];
  conversas: { chave: string; curso: string }[];
  /** Pedaços de resposta que a tela mostrou, com a hora e se o fim já chegou. */
  respostas: { conversa: string; texto: string; em: number; fim: boolean }[];
  caderno: { curso: string; questao: string; saiu: boolean; certo: boolean }[];
  cartoes: { conversa: string; questao: string; id: string; respondido: boolean }[];
  salvo: { rascunho: string; tema: string; certo: boolean };
  /** O texto do campo de cada conversa, quando o aluno saiu dela. */
  rascunhos: Map<string, string>;
  presas: Set<string>;
  livreDesde: number;
  estragados: { alvo: Alvo; nome: string; texto: string }[];
  falhas: { regra: string; que: string }[];
}

const PRESAS = ["casca_conversa_gravar", "casca_conversa_turno_gravar", "casca_gravar_estado", "casca_estudo_gravar", "casca_estudo_ler", "casca_cartao_gravar", "casca_fila_gravar", "casca_ggb_cache_gravar"];
const LIXO = '{"cortado": [1, 2';
const nomeDe = (conversa: string) => conversa.split("/").pop() ?? "";

function ouvir(app: App) {
  const { tela, desk, mesa } = app;
  let vistos = 0;
  desk.onEvent((e: any) => {
    for (const v of tela.S.visto.slice(vistos)) app.respostas.push({ ...v, em: mesa.relogio.agora(), fim: false });
    vistos = tela.S.visto.length;
    if (e.type === "agent_settled" && !e.uncertain) for (const r of app.respostas) if (r.conversa === tela.S.conversa) r.fim = true;
  });
  desk.onCard((e: any) => {
    const questao = e.card?.question;
    if (e.type === "shown" && !app.cartoes.some((c) => c.id === e.card.id)) app.cartoes.push({ conversa: tela.S.conversa, questao, id: e.card.id, respondido: false });
  });
}

/** Fecha sem aviso, estraga um arquivo se pedido, abre de novo e compara. */
async function reabrir(app: App, estragar: Alvo) {
  const { mesa } = app;
  const antes = { ...app.tela.S, fila: app.tela.S.fila.map((i) => i.text) };
  const segurava = new Set(app.presas);
  const agora = mesa.relogio.agora();
  const aceitas = app.escritas.filter((e) => mesa.tutor.recebidas.some((r) => r.texto === e.texto || r.texto.startsWith(`${e.texto}\n`))
    && !antes.enviando.includes(e.texto) && !antes.incertas.includes(e.texto));
  for (const j of [...mesa.janelas]) j.matar();
  mesa.presas.nomes.clear(); mesa.presas.fila.length = 0; app.presas.clear();
  mesa.tutor.cair();

  const estragado = (alvo: Alvo) => app.estragados.some((e) => e.alvo === alvo);
  const conversaRuim = (chave: string) => app.estragados.some((e) => e.nome === nomeDe(chave));
  const { disco } = mesa;
  const legivel = (texto: string | null | undefined) => { try { return !!JSON.parse(texto ?? "null"); } catch { return false; } };
  const ler = (nome: string) => { const texto = disco.estudo.get(nome); return legivel(texto) ? JSON.parse(texto!) : {}; };
  if (estragar === "estado" && legivel(disco.estadoJson)) { app.estragados.push({ alvo: "estado", nome: "estado.json", texto: LIXO }); disco.estadoJson = LIXO; app.rascunhos.clear(); }
  if (estragar === "caderno" && legivel(disco.estudo.get("review.json"))) { app.estragados.push({ alvo: "caderno", nome: "review.json", texto: LIXO }); disco.estudo.set("review.json", LIXO); app.caderno = []; }
  if (estragar === "cartoes" && legivel(disco.estudo.get("cards.json"))) { app.estragados.push({ alvo: "cartoes", nome: "cards.json", texto: LIXO }); disco.estudo.set("cards.json", LIXO); app.cartoes = []; }
  if (estragar === "conversa" && legivel(disco.conversas.get(nomeDe(antes.conversa)))) { app.estragados.push({ alvo: "conversa", nome: nomeDe(antes.conversa), texto: LIXO }); disco.conversas.set(nomeDe(antes.conversa), LIXO); }

  const gravadas = new Map(disco.conversas);
  const falha = (regra: string, que: string) => { app.falhas.push({ regra, que }); };
  const janela = await mesa.abrirJanela();
  app.tela = criarTela(mesa, janela);
  app.desk = janela.g.desk;
  const { S } = app.tela;
  try { await mesa.esperar(app.tela.abrir()); } catch (e) { falha("abre", String(e)); return; }
  await mesa.relogio.andar(50);
  if (!S.ligado || !S.conversa) {
    if (!conversaRuim(antes.conversa)) { falha("abre", `conversa ${S.conversa || "nenhuma"} ligado=${S.ligado} ${S.erros.join(" / ")}`); return; }
    await mesa.esperar(app.tela.nova());
    if (!S.ligado || conversaRuim(S.conversa)) { falha("abre", `nem a conversa nova: ${S.erros.join(" / ")}`); return; }
  }
  ouvir(app);

  const daTela = textosDe(S.aberta, "assistant").join("");
  const perguntasDaTela = textosDe(S.aberta, "user").join("\n");
  const arquivo = (chave: string) => {
    const nome = nomeDe(chave);
    let r: any = {};
    try { r = JSON.parse(disco.conversas.get(nome) ?? "{}"); } catch { return null; }
    /* O que estava em curso espera no arquivo ao lado até a conversa ser aberta. */
    const lado = disco.conversas.get(`${nome}.turn`) ?? "";
    return { assistente: textosDe(r.messages, "assistant").join("") + lado, aluno: textosDe(r.messages, "user").join("\n") + lado };
  };
  /* A conversa fechada recebe do servidor, ao abrir, o que a queda não deixou gravar
     (`connect`, igual à 1.5.3): fora da tela vale o arquivo ou o histórico dele. */
  const doServidor = [...mesa.tutor.sessoes.values()].map((s) => JSON.stringify(s.mensagens)).join();
  const conferirTexto = (regra: string, chave: string, texto: string, papel: "aluno" | "assistente") => {
    if (conversaRuim(chave)) return;
    if (chave === S.conversa) { if (!(papel === "aluno" ? perguntasDaTela : daTela).includes(texto)) falha(regra, `${texto} fora da tela`); }
    else if (!arquivo(chave)?.[papel].includes(texto) && !doServidor.includes(texto)) falha(regra, `${texto} fora do arquivo`);
  };
  for (const e of aceitas) conferirTexto("conversa-continua", e.conversa, e.texto, "aluno");
  const velha = (r: App["respostas"][number]) => !segurava.size && agora - Math.max(r.em, app.livreDesde) > 9000;
  app.respostas = app.respostas.filter((r) => r.fim || velha(r));
  for (const r of app.respostas) {
    conferirTexto(r.fim ? "conversa-continua" : "resposta-parcial-continua", r.conversa, r.texto, "assistente");
    /* O servidor também guarda a resposta e esconderia a falta dela aqui. */
    if (!r.fim && !conversaRuim(r.conversa) && !gravadas.get(nomeDe(r.conversa))?.includes(r.texto)) falha("resposta-parcial-continua", `${r.texto} só no servidor`);
    r.fim = true;
  }
  /* A lista da matéria mora no estado: ilegível, ele recomeça sem ela, como na 1.5.3. */
  if (!estragado("estado")) for (const e of aceitas) {
    const curso = app.conversas.find((c) => c.chave === e.conversa)?.curso;
    if (curso === S.curso && !conversaRuim(e.conversa) && !S.lista.includes(e.conversa)) falha("conversa-continua", `${nomeDe(e.conversa)} fora da lista`);
  }
  const mesma = S.conversa === antes.conversa && S.curso === antes.curso;
  if (estragar !== "estado" && !antes.trocando && !mesma && !conversaRuim(antes.conversa)) falha("abre", `abriu em ${nomeDe(S.conversa)}, estava em ${nomeDe(antes.conversa)}`);
  if (mesma && !antes.trocando && !segurava.has("casca_fila_gravar")) for (const texto of antes.fila) if (!S.fila.some((i) => i.text === texto)) falha("fila-continua", texto);
  if (mesma && !antes.trocando && app.salvo.certo) {
    if (S.rascunho !== app.salvo.rascunho) falha("rascunho-continua", `campo com "${S.rascunho}", salvo "${app.salvo.rascunho}"`);
    if (S.tema !== app.salvo.tema) falha("rascunho-continua", `tema ${S.tema}, salvo ${app.salvo.tema}`);
  }
  app.salvo = { rascunho: S.rascunho, tema: S.tema, certo: true };
  const caderno = ler("review.json");
  for (const c of app.caderno) {
    const la = (caderno[c.curso] ?? []).some((i: any) => i.question === c.questao);
    if (c.certo && la === c.saiu) falha("caderno-continua", `${c.questao} ${la ? "voltou" : "sumiu"}`);
  }
  const loja = ler("cards.json").sessions ?? {};
  const cartoes = (Object.values(loja) as any[]).flatMap((s) => s.cards.map((c: any) => ({ ...c, sessao: s.session })));
  for (const c of app.cartoes) {
    const la = cartoes.find((x) => x.id === c.id && x.sessao === c.conversa);
    if (!la) falha("cartao-continua", `${c.questao} sumiu`);
    else if (c.respondido && !la.state?.answered) falha("cartao-continua", `${c.questao} perdeu a resposta`);
    else if (c.conversa === S.conversa && !S.cartoes.some((x) => x.id === c.id)) falha("cartao-continua", `${c.questao} fora da tela`);
  }
}

function conferirCopias(app: App) {
  const { disco } = app.mesa;
  const atual = (nome: string) => (nome === "estado.json" ? disco.estadoJson : disco.conversas.get(nome) ?? disco.estudo.get(nome));
  for (const nome of new Set(app.estragados.map((e) => e.nome))) {
    const vezes = app.estragados.filter((e) => e.nome === nome).length;
    const la = disco.copias.filter((c) => c.nome === nome && c.texto === LIXO).length + (atual(nome) === LIXO ? 1 : 0);
    if (la < vezes) app.falhas.push({ regra: "ilegivel-vira-copia", que: `${nome}: ${la} de ${vezes}` });
  }
}

const mesaHost = host<App, Act, unknown, { falhas: App["falhas"] }>({
  open: async () => {
    const mesa = criarMesaSimulada();
    const janela = await mesa.abrirJanela();
    const tela = criarTela(mesa, janela);
    await mesa.esperar(tela.abrir());
    const app: App = {
      mesa, tela, desk: janela.g.desk, serie: 0, escritas: [], conversas: [{ chave: tela.S.conversa, curso: tela.S.curso }], respostas: [], caderno: [], cartoes: [],
      salvo: { rascunho: "", tema: tela.S.tema, certo: false }, rascunhos: new Map(), presas: new Set(), livreDesde: 0, estragados: [], falhas: [],
    };
    ouvir(app);
    return app;
  },
  act: async (app, a) => {
    const { mesa, tela, desk } = app;
    const { S } = tela;
    const novo = (tipo: string) => `${tipo} ${(app.serie += 1)}`;
    const vez = mesa.tutor.ocupadas()[0];
    /* `layoutSaver.write()`: o renderer salva o campo antes de trocar. */
    const salvar = async (rascunho: string, tema: string) => {
      const alvo = { rascunho, tema, certo: false };
      app.salvo = alvo;
      S.rascunho = rascunho; S.tema = tema;
      await desk.save({ draft: rascunho, theme: tema, study: {}, pdfs: [] });
      alvo.certo = true;
    };
    const trocar = (fazer: () => Promise<unknown>) => {
      if (S.busy || S.trocando) return;
      const de = S.conversa;
      void salvar(S.rascunho, S.tema).then(async () => {
        app.salvo.certo = false;
        app.rascunhos.set(de, S.rascunho);
        const erros = S.erros.length;
        await fazer();
        app.salvo = { rascunho: S.rascunho, tema: S.tema, certo: S.ligado };
        const esperado = app.rascunhos.get(S.conversa) ?? "";
        if (S.erros.length === erros && S.rascunho !== esperado) app.falhas.push({ regra: "rascunho-continua", que: `${nomeDe(S.conversa)} com "${S.rascunho}", tinha "${esperado}"` });
      }).catch(() => {});
    };
    const anotar = async (item: App["caderno"][number], mode: "add" | "remove") => {
      item.certo = false;
      const ref = { name: "", page: 1, path: "" };
      await desk.reviewSave({ mode, courseId: item.curso, item: { question: item.questao, attempt: "", difficulty: "", ref } });
      item.saiu = mode === "remove"; item.certo = true;
    };
    switch (a.op) {
      case "escrever": if (!S.trocando) { const texto = novo("pergunta"); app.escritas.push({ texto, conversa: S.conversa }); void tela.escrever(texto); } break;
      case "pedaco": if (vez) mesa.tutor.pedaco(vez); break;
      case "terminar": if (vez) mesa.tutor.terminar(vez); break;
      case "parar": void tela.parar(); break;
      case "soltarFila": void tela.soltarFila(); break;
      case "nova": trocar(() => tela.nova()); break;
      case "conversa": {
        const alvo = app.conversas[a.n % app.conversas.length];
        if (alvo.curso === S.curso && alvo.chave !== S.conversa) trocar(() => tela.abrirConversa(alvo.chave));
        break;
      }
      case "curso": if (a.id !== S.curso) trocar(() => tela.trocarCurso(a.id)); break;
      case "rascunho": if (!S.trocando) void salvar(novo("rascunho"), app.serie % 2 ? "dark" : "light").catch(() => {}); break;
      case "anotar": if (!S.trocando && S.curso !== LIVRE) { const item = { curso: S.curso, questao: novo("questão"), saiu: false, certo: false }; app.caderno.push(item); void anotar(item, "add").catch(() => {}); } break;
      case "apagar": { const item = app.caderno.findLast((c) => c.certo && !c.saiu && c.curso === S.curso); if (item && !S.trocando) void anotar(item, "remove").catch(() => {}); break; }
      case "cartao":
        if (!S.trocando) mesa.emitir("casca-mesa-pedido", { id: novo("pedido"), conversa: nomeDe(S.conversa).replace(/^opencode-|\.json$/g, ""), kind: "card", cardKind: "quiz", question: novo("quiz"), options: [{ label: "3" }, { label: "4" }], correctAnswer: "4" });
        break;
      case "responder": {
        const c = app.cartoes.findLast((x) => !x.respondido && x.conversa === S.conversa);
        if (c && !S.trocando) void desk.cardAnswer({ id: c.id, answer: { text: "4" } }).then(() => { c.respondido = true; }).catch(() => {});
        break;
      }
      case "segurar": app.presas.add(a.comando); mesa.segurar(a.comando); break;
      case "soltar": app.presas.delete(a.comando); mesa.soltar(a.comando); app.livreDesde = mesa.relogio.agora(); break;
      case "andar": break;
      case "reabrir": await reabrir(app, a.estragar); break;
    }
    await mesa.relogio.andar(a.op === "andar" ? a.ms : 5);
    const agora = app.tela.S;
    if (!agora.trocando && agora.conversa && !app.conversas.some((c) => c.chave === agora.conversa)) app.conversas.push({ chave: agora.conversa, curso: agora.curso });
    conferirCopias(app);
    return null;
  },
  observe: async (app) => ({ falhas: [...app.falhas] }),
  close: async (app) => { for (const j of [...app.mesa.janelas]) j.matar(); },
});

const REGRAS = ["abre", "conversa-continua", "resposta-parcial-continua", "fila-continua", "rascunho-continua", "caderno-continua", "cartao-continua", "ilegivel-vira-copia"] as const;

export default test<Act, { n: number; presas: string[] }, { mesa: typeof mesaHost }>({
  id: "salvar-e-reabrir",
  maxSteps: 30,
  hosts: { mesa: mesaHost },
  state: () => ({ n: 0, presas: [] }),
  choices(w): Choice<Act>[] {
    const n = w.state.n;
    return [
      choice<Act>({ op: "escrever" }, 6), choice<Act>({ op: "pedaco" }, 5), choice<Act>({ op: "terminar" }, 4), choice<Act>({ op: "parar" }, 1), choice<Act>({ op: "soltarFila" }, 1),
      choice<Act>({ op: "nova" }, 2), choice<Act>({ op: "conversa", n }, 1), choice<Act>({ op: "conversa", n: n + 1 }, 1),
      ...[...CURSOS.map((c) => c.id), LIVRE].map((id) => choice<Act>({ op: "curso", id }, 1)),
      choice<Act>({ op: "rascunho" }, 4), choice<Act>({ op: "anotar" }, 4), choice<Act>({ op: "apagar" }, 1), choice<Act>({ op: "cartao" }, 2), choice<Act>({ op: "responder" }, 2),
      ...[n, n + 3].map((i) => choice<Act>({ op: "segurar", comando: PRESAS[i % PRESAS.length] }, 1)),
      ...w.state.presas.map((comando) => choice<Act>({ op: "soltar", comando }, 2)),
      choice<Act>({ op: "andar", ms: 1000 }, 2), choice<Act>({ op: "andar", ms: 9500 }, 1),
      choice<Act>({ op: "reabrir", estragar: "" }, 5), ...ALVOS.slice(1).map((estragar) => choice<Act>({ op: "reabrir", estragar }, 1)),
    ];
  },
  act(w, a) {
    w.state.n += 1;
    if (a.op === "segurar") w.state.presas = [...new Set([...w.state.presas, a.comando])];
    if (a.op === "soltar") w.state.presas = w.state.presas.filter((c) => c !== a.comando);
    if (a.op === "reabrir") w.state.presas = [];
    w.hosts.mesa.send(a);
  },
  reply() {},
  check(w) {
    const { falhas } = w.snapshots.mesa;
    for (const regra of REGRAS) {
      const destas = falhas.filter((f) => f.regra === regra);
      assert(destas.length === 0, regra, destas.map((f) => f.que).join(", "));
    }
  },
});
