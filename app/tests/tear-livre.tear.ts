// Modelo da aba Livre (tear): a Mesa inteira do porte (`shim-boot.mjs`), com
// conversas Livres criadas, trocadas, renomeadas e promovidas a matéria enquanto há
// resposta, fila, rascunho, anexo, PDF e desenho no meio; o disco demora, recusa uma
// gravação ou a Mesa fecha em qualquer ponto e reabre. Apagar conversa Livre não
// existe na 1.5.3 nem no porte.
// O que cada invariante protege, do lado do aluno:
//   - um-lugar-so: a conversa está na Livre ou na matéria criada dela, nunca nas duas
//     nem em nenhuma;
//   - promocao-inteira: ou a matéria existe com pasta, PDFs, conversa e registro, ou
//     não sobrou nada dela (pasta, palco, matéria na lista);
//   - conversa-continua: a pergunta aceita e a resposta que terminou estão na conversa;
//   - fila-continua: a mensagem na fila continua na fila da conversa;
//   - anexo-continua: o anexo da conversa continua nela;
//   - rascunho-continua: o texto do campo volta com a conversa;
//   - material-continua: o PDF aberto está na lista e no disco; o recusado não deixa resto;
//   - nome-continua: a conversa fica com o nome que o aluno deu; promover não a renomeia;
//   - desenho-continua: a construção do GeoGebra está na conversa ou na matéria dela;
//   - termina: nada fica preso depois que o disco responde.
// Rodar: npx tear test tests/tear-livre.tear.ts --runs 200
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import { LIVRE, criarMesaSimulada, criarTela, desenhoDoB64, textosDe } from "./apoio-mesa-simulada.mjs";

type Act =
  | { op: "escrever" | "terminar" | "parar" | "nova" | "rascunho" | "anexar" | "desenhar" | "material" | "renomear" | "reabrir" }
  | { op: "conversa"; n: number }
  | { op: "promover"; pasta: boolean }
  | { op: "curso"; id: string }
  | { op: "segurar" | "soltar" | "falhar"; comando: string }
  | { op: "andar"; ms: number };

interface Conversa {
  chave: string; curso: string; /** `null`: a gravação falhou ou não voltou, e vale qualquer dos dois. */ rascunho: string | null; anexos: string[]; /** Os que a tela mostra, confirmados ou não. */ bandeja: string[]; fila: string[]; materiais: string[]; desenho: string;
  nome: string; /** `false` enquanto uma ação sobre ela não terminou. */ certa: boolean;
}
interface App {
  mesa: ReturnType<typeof criarMesaSimulada>;
  tela: ReturnType<typeof criarTela>;
  desk: any;
  pagina: any;
  serie: number;
  conversas: Conversa[];
  escritas: { texto: string; conversa: string }[];
  respostas: { conversa: string; texto: string; fim: boolean }[];
  presas: Set<string>;
  emCurso: number;
  /** O aluno escolhe a pasta da matéria nova, ou cancela. */
  escolhe: boolean;
  pdf: string;
  recusado: boolean;
  /** Quantas recusas do disco são de antes desta abertura. */
  recusadasAntes: number;
  falhas: { regra: string; que: string }[];
}

const PRESAS = ["casca_config_gravar", "casca_gravar_estado", "casca_conversa_gravar", "casca_livre_diario_abrir", "casca_livre_promover_preparar",
  "casca_livre_promover_commit", "casca_livre_diario_concluir", "casca_free_material_gravar", "casca_escolher", "casca_tray_gravar", "casca_xopp_canonico"];
const nomeDe = (conversa: string) => conversa.split("/").pop() ?? "";

/** `flushState`: o renderer salva a mesa antes de trocar, promover ou abrir um PDF. */
const salvarMesa = ({ desk, tela: { S } }: App) => desk.save({ draft: S.rascunho, theme: S.tema, study: { title: "", xopp: "/iso/a.xopp" }, pdfs: [] });

function ouvir(app: App) {
  const { tela } = app;
  let vistos = 0;
  app.desk.onEvent((e: any) => {
    for (const v of tela.S.visto.slice(vistos)) app.respostas.push({ ...v, fim: false });
    vistos = tela.S.visto.length;
    if (e.type === "agent_settled" && !e.uncertain && !e.cancelled) for (const r of app.respostas) if (r.conversa === tela.S.conversa) r.fim = true;
  });
}
function atual(app: App): Conversa | undefined {
  const { S } = app.tela;
  if (!S.conversa) return undefined;
  let c = app.conversas.find((x) => x.chave === S.conversa);
  if (!c) app.conversas.push(c = { chave: S.conversa, curso: S.curso, rascunho: S.rascunho, anexos: [], bandeja: [], fila: [], materiais: [], desenho: "", nome: "", certa: true });
  return c;
}

function olhar(app: App) {
  const { mesa, tela } = app;
  const { S } = tela;
  const { disco } = mesa;
  const falhas = [...app.falhas];
  const falha = (regra: string, que: string) => { falhas.push({ regra, que }); };
  if (app.presas.size) return { falhas };
  if (S.trocando || app.emCurso) { falha("termina", `trocando=${S.trocando} emCurso=${app.emCurso}`); return { falhas }; }
  const estado = JSON.parse(disco.estadoJson || "{}");
  const registros = Object.values(estado.free?.workspaces || {}) as any[];
  const layouts = estado.free?.sessions || {};
  const cursos = disco.config.courses as any[];
  const doServidor = [...mesa.tutor.sessoes.values()].map((s) => JSON.stringify(s.mensagens)).join();
  for (const c of app.conversas.filter((x) => x.curso === LIVRE)) {
    const r = registros.find((x) => x.nativePath === c.chave);
    if (!r) { falha("um-lugar-so", `${nomeDe(c.chave)} sem registro`); continue; }
    const promovida = r.promotion?.status === "promoted";
    const donas = Object.entries(estado.courseStates || {}).filter(([, e]: any) => (e.sessions || []).some((s: any) => s.path === c.chave)).map(([id]) => id);
    const curso = cursos.find((x) => x.id === r.promotion?.courseId);
    if (promovida ? donas.join() !== r.promotion.courseId : donas.length) falha("um-lugar-so", `${c.nome || nomeDe(c.chave)} promovida=${promovida} em [${donas}]`);
    if (promovida && (!curso || !disco.pastas.has(r.promotion.folderPath) || curso.path !== r.promotion.folderPath)) falha("promocao-inteira", `${c.nome}: matéria ${!!curso}, pasta ${disco.pastas.has(r.promotion.folderPath)}`);
    /* Recusados o commit e, em seguida, o próprio desfazer, a conversa espera a próxima
       abertura para sair de `committing`, também na 1.5.3. */
    const desfazerRecusado = r.promotion?.status === "committing" && mesa.recusadas.includes("casca_gravar_estado", app.recusadasAntes);
    if (!promovida && r.promotion && !desfazerRecusado) falha("promocao-inteira", `${c.nome}: ficou em ${r.promotion.status}`);
    if (!c.certa) continue;
    if (c.nome && r.title !== c.nome) falha("nome-continua", `"${r.title}", dado "${c.nome}"`);
    const pend = disco.pendentes.get(c.chave) || { items: [], pdfs: [] };
    const daConversa = c.chave === S.conversa ? S.fila.map((i) => i.text) : pend.items.map((i: any) => i.text);
    for (const t of c.fila) if (!daConversa.includes(t)) falha("fila-continua", `${t} fora de ${nomeDe(c.chave)}`);
    for (const a of c.anexos) if (!pend.pdfs.some((p: any) => p.path === a)) falha("anexo-continua", a);
    const layout = promovida ? estado.courseStates?.[r.promotion.courseId] : layouts[r.id];
    const vivo = estado.session === c.chave || S.conversa === c.chave;
    const rascunho = vivo ? estado.draft : promovida ? layout?.sessionLayouts?.[c.chave]?.draft ?? layout?.draft : layout?.draft;
    if (c.rascunho !== null && (rascunho || "") !== c.rascunho) falha("rascunho-continua", `${nomeDe(c.chave)} com "${rascunho}", tinha "${c.rascunho}"`);
    const nomes = r.materials.map((m: any) => m.name).sort().join();
    if (nomes !== [...c.materiais].sort().join()) falha("material-continua", `lista [${nomes}], abertos [${c.materiais}]`);
    for (const m of r.materials) if (!disco.arquivos.has(m.path)) falha("material-continua", `${m.name} fora do disco`);
    if (promovida && disco.pastas.get(r.promotion.folderPath)?.join() !== r.materials.map((m: any) => m.name).join()) falha("promocao-inteira", `pasta com [${disco.pastas.get(r.promotion.folderPath)}], conversa com [${nomes}]`);
    if (c.desenho) {
      const b64 = promovida ? disco.desenhos.get(r.promotion.courseId) : (vivo && estado.ggbBase64) || layout?.ggbBase64;
      if (!desenhoDoB64(b64).includes(c.desenho)) falha("desenho-continua", `${c.desenho} fora de ${c.nome || nomeDe(c.chave)}`);
    }
  }
  const donasDePasta = new Set(registros.filter((r) => r.promotion?.status === "promoted").map((r) => r.promotion.folderPath));
  for (const pasta of disco.pastas.keys()) if (!donasDePasta.has(pasta)) falha("promocao-inteira", `sobrou ${pasta}`);
  for (const c of cursos) if (c.path.startsWith("/iso/novas/") && !donasDePasta.has(c.path)) falha("promocao-inteira", `matéria ${c.name} sem conversa`);
  const loja = new Set(registros.flatMap((r) => r.materials.map((m: any) => m.path)));
  for (const a of disco.arquivos.keys()) if (a.startsWith("/iso/free/") && !loja.has(a)) falha("material-continua", `sobrou ${a}`);
  const arquivo = (chave: string) => (disco.conversas.get(nomeDe(chave)) ?? "") + (disco.conversas.get(`${nomeDe(chave)}.turn`) ?? "");
  const naTela = (chave: string) => (chave === S.conversa ? textosDe(S.aberta, "assistant").join() + textosDe(S.aberta, "user").join() : "");
  const tem = (chave: string, texto: string) => arquivo(chave).includes(texto) || naTela(chave).includes(texto) || doServidor.includes(texto);
  for (const e of app.escritas) {
    const aceita = mesa.tutor.recebidas.some((r) => r.texto === e.texto) && !S.enviando.includes(e.texto) && !S.incertas.includes(e.texto);
    if (aceita && !tem(e.conversa, e.texto)) falha("conversa-continua", `${e.texto} fora de ${nomeDe(e.conversa)}`);
  }
  for (const r of app.respostas) if (r.fim && !tem(r.conversa, r.texto)) falha("conversa-continua", `${r.texto} fora de ${nomeDe(r.conversa)}`);
  return { falhas };
}

const mesaHost = host<App, Act, unknown, { falhas: App["falhas"] }>({
  open: async () => {
    const mesa = criarMesaSimulada();
    const app = { mesa, serie: 0, conversas: [], escritas: [], respostas: [], presas: new Set(), emCurso: 0, escolhe: true, recusadasAntes: 0, falhas: [] } as unknown as App;
    mesa.extras.casca_escolher = async ({ tipo }: any) => (tipo === "pdf" ? { caminho: `/iso/baixados/${app.pdf}` } : app.escolhe ? { caminho: "/iso/novas" } : null);
    mesa.extras.ler_pdf = ({ caminho }: any) => Buffer.from(`%PDF-1.7 ${caminho}`).toString("base64");
    await abrir(app);
    await mesa.esperar(app.tela.trocarCurso(LIVRE));
    atual(app);
    return app;
  },
  act: async (app, a) => {
    const { mesa, tela, desk } = app;
    const { S } = tela;
    const novo = (tipo: string) => `${tipo} ${(app.serie += 1)}`;
    const comConta = (p: Promise<unknown>) => { app.emCurso += 1; void Promise.resolve(p).catch(() => {}).finally(() => { app.emCurso -= 1; }); };
    const c = atual(app);
    const livre = S.curso === LIVRE && !S.trocando;
    const salvar = () => salvarMesa(app);
    const trocar = (fazer: () => Promise<unknown>) => { if (!S.busy && !S.trocando) comConta(salvar().then(fazer)); };
    /** Uma ação que devolve a mesa inteira; falha dela não muda nada na tela. */
    const agir = (fazer: () => Promise<any>, deu: (r: any) => void) => {
      if (!c || !livre || !c.certa) return;
      c.certa = false;
      comConta(salvar().then(() => tela.trocarPor(async () => { const r = await fazer(); if (r && !r.cancelled) { deu(r); return r.data ?? r; } return null; })).finally(() => { c.certa = true; }));
    };
    switch (a.op) {
      case "escrever": if (!S.trocando) { const texto = novo("pergunta"); app.escritas.push({ texto, conversa: S.conversa }); void tela.escrever(texto); } break;
      case "terminar": { const vez = mesa.tutor.ocupadas()[0]; if (vez) mesa.tutor.terminar(vez); break; }
      case "parar": void tela.parar(); break;
      case "nova": trocar(() => tela.nova()); break;
      case "conversa": { const alvo = app.conversas[a.n % app.conversas.length]; if (alvo.chave !== S.conversa) trocar(() => (alvo.curso === S.curso ? tela.abrirConversa(alvo.chave) : tela.trocarCurso(alvo.curso))); break; }
      case "curso": if (a.id !== S.curso) trocar(() => tela.trocarCurso(a.id)); break;
      case "rascunho": if (c && !S.trocando) { const texto = novo("rascunho"); S.rascunho = texto; c.rascunho = null; comConta(salvar().then(() => { if (S.rascunho === texto) c.rascunho = texto; })); } break;
      case "anexar": if (c && livre) {
        const caminho = `/iso/baixados/${novo("anexo")}.pdf`;
        c.bandeja.push(caminho);
        const pdfs = c.bandeja.map((path) => ({ path, name: path.split("/").pop(), pages: [1] }));
        comConta(desk.traySave({ images: [], pdfs, notebooks: [] }).then(() => { c.anexos.push(caminho); }));
        break;
      } break;
      case "desenhar": if (c && livre && !app.emCurso) {
        const nome = novo("d").replace(" ", "");
        await mesa.esperar(desk.ggbShow({ visible: true, covered: false, rect: { x: 0, y: 0, width: 400, height: 300 } }).catch(() => {}));
        /* O applet ainda está restaurando o desenho salvo. */
        await mesa.relogio.andar(2000);
        app.pagina.objetos.push(nome);
        comConta(desk.ggbSnapshot().then(({ saved }: any) => { if (saved) c.desenho = nome; })); comConta(desk.ggbShow({ visible: false }));
      } break;
      case "material": { const nome = `${novo("Lista")}.pdf`; agir(() => { app.pdf = nome; return desk.freeOpenPdf(); }, () => { c!.materiais.push(nome); }); break; }
      case "renomear": { const nome = novo("nome"); agir(() => desk.freeRename(nome), () => { c!.nome = nome; }); break; }
      case "promover": { app.escolhe = a.pasta; const nome = novo("Matéria"); agir(() => desk.freePromote({ name: nome }), () => {}); break; }
      case "segurar": app.presas.add(a.comando); mesa.segurar(a.comando); break;
      case "soltar": app.presas.delete(a.comando); mesa.soltar(a.comando); break;
      case "falhar": mesa.falhar(a.comando); app.recusado ||= a.comando === "casca_gravar_estado"; break;
      case "andar": break;
      case "reabrir": {
        for (const j of [...mesa.janelas]) j.matar();
        mesa.presas.nomes.clear(); mesa.presas.fila.length = 0; app.presas.clear(); mesa.falhas.clear();
        mesa.tutor.cair();
        app.emCurso = 0; app.recusadasAntes = mesa.recusadas.length;
        /* O que o disco recusou e não foi salvo de novo se perde com o app, com o aviso na tela. */
        if (app.recusado && c) c.rascunho = null;
        app.recusado = false;
        await abrir(app);
        break;
      }
    }
    await mesa.relogio.andar(a.op === "andar" ? a.ms : 5);
    const depois = atual(app);
    const T = app.tela.S;
    if (depois && !T.trocando) depois.fila = T.fila.map((i) => i.text);
    return null;
  },
  observe: async (app) => {
    if (!app.presas.size) await app.mesa.relogio.andar(4000);
    for (let i = 0; i < 60 && !app.presas.size && (app.emCurso || app.tela.S.trocando); i += 1) await app.mesa.relogio.andar(500);
    /* O estado que o disco recusou fica na memória e vai no próximo salvamento, com
       aviso na tela: aqui e na 1.5.3 o `save` não falha por isso. */
    if (app.recusado && !app.presas.size && !app.mesa.falhas.has("casca_gravar_estado")) {
      app.recusado = false;
      await app.mesa.esperar(salvarMesa(app));
    }
    return olhar(app);
  },
  close: async (app) => { for (const j of [...app.mesa.janelas]) j.matar(); },
});

/** Abre a Mesa sobre o disco e adota o que ela mostra como o estado certo do campo. */
async function abrir(app: App) {
  const { mesa } = app;
  const janela = await mesa.abrirJanela();
  app.desk = janela.g.desk;
  app.tela = criarTela(mesa, janela);
  ouvir(app);
  await mesa.esperar(app.tela.abrir());
  app.pagina = janela.abrirGgb();
}

const REGRAS = ["um-lugar-so", "promocao-inteira", "conversa-continua", "fila-continua", "anexo-continua", "rascunho-continua", "material-continua", "nome-continua", "desenho-continua", "termina"] as const;

export default test<Act, { n: number; presas: string[] }, { mesa: typeof mesaHost }>({
  id: "livre",
  maxSteps: 30,
  hosts: { mesa: mesaHost },
  state: () => ({ n: 0, presas: [] }),
  choices(w): Choice<Act>[] {
    const n = w.state.n;
    return [
      choice<Act>({ op: "escrever" }, 5), choice<Act>({ op: "terminar" }, 5), choice<Act>({ op: "parar" }, 1),
      choice<Act>({ op: "nova" }, 3), choice<Act>({ op: "conversa", n }, 2), choice<Act>({ op: "conversa", n: n + 1 }, 2),
      choice<Act>({ op: "curso", id: LIVRE }, 3), choice<Act>({ op: "curso", id: "calculo" }, 1),
      choice<Act>({ op: "rascunho" }, 3), choice<Act>({ op: "anexar" }, 2), choice<Act>({ op: "desenhar" }, 2), choice<Act>({ op: "material" }, 3), choice<Act>({ op: "renomear" }, 1),
      choice<Act>({ op: "promover", pasta: true }, 5), choice<Act>({ op: "promover", pasta: false }, 1),
      ...[n, n + 4].map((i) => choice<Act>({ op: "segurar", comando: PRESAS[i % PRESAS.length] }, 1)),
      ...[n + 1, n + 5].map((i) => choice<Act>({ op: "falhar", comando: PRESAS[i % PRESAS.length] }, 1)),
      ...w.state.presas.map((comando) => choice<Act>({ op: "soltar", comando }, 3)),
      choice<Act>({ op: "andar", ms: 1000 }, 1), choice<Act>({ op: "reabrir" }, 2),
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
