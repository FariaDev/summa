// Modelo das Configurações e das matérias (tear): a Mesa inteira do porte
// (`shim-boot.mjs`) com matérias criadas, renomeadas, coloridas, reordenadas, tiradas
// e trocadas de pasta, enquanto calculadora, layouts, favoritos, tema e a troca de
// matéria gravam ao mesmo tempo; o disco demora ou recusa uma gravação, a pasta some
// (HD desconectado), o arquivo amanhece ilegível e a Mesa reabre.
// O que cada invariante protege, do lado do aluno, contando só o que a tela confirmou:
//   - materia-continua: a matéria criada está na configuração, com o nome, a cor e a
//     pasta que o aluno deu, uma vez só, mesmo com a pasta fora do lugar;
//   - materia-tirada-nao-volta: a que ele tirou não reaparece, nem a achada no cofre;
//   - ajuste-continua: calculadora, contexto, layout, favorito e tema ficam como ele pôs;
//   - materia-aberta-existe: a matéria na tela é uma das que existem;
//   - ilegivel-vira-copia: o `config.json` ilegível vai para a cópia, nunca some;
//   - termina: nada fica preso depois que o disco responde.
// Rodar: npx tear test tests/tear-config.tear.ts --runs 200
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import { CURSOS, LIVRE, criarMesaSimulada, criarTela } from "./apoio-mesa-simulada.mjs";

type Act =
  | { op: "criar" | "calculadora" | "contexto" | "layout" | "tema" | "reordenar" | "reabrir" | "estragar" | "escrever" | "terminar" }
  | { op: "nome" | "cor" | "pasta" | "tirar" | "favorito" | "abrir" | "desligarPasta"; n: number }
  | { op: "segurar" | "soltar" | "falhar"; comando: string }
  | { op: "andar"; ms: number };

/** `color`: só depois que o aluno escolhe; antes o app dá uma. */
interface Materia { id: string; name: string; path: string; color?: string; tirada: boolean; certa: boolean }
interface App {
  mesa: ReturnType<typeof criarMesaSimulada>;
  tela: ReturnType<typeof criarTela>;
  desk: any;
  serie: number;
  materias: Materia[];
  /** O último valor confirmado de cada ajuste; ausente enquanto não há certeza. */
  ajustes: Map<string, unknown>;
  /** A fila de `settings-save.mjs`: uma gravação de cada vez. */
  fila: Promise<unknown>;
  foraDoLugar: Set<string>;
  /** A lista que as Configurações mostram: as da config mais as achadas no cofre, menos as escondidas. */
  visiveis: any[];
  presas: Set<string>;
  emCurso: number;
  estragos: number;
  /** As Configurações pediram a config e ainda não a têm. */
  lendo: boolean;
  falhas: { regra: string; que: string }[];
}

const PRESAS = ["casca_config_gravar", "casca_config_ler", "casca_gravar_estado", "casca_bookmarks_gravar", "casca_cursos_descobrir", "casca_listar_pdfs"];
/** Matérias que existem só como pasta no cofre: tirar uma é escondê-la. */
const COFRE = "/iso/cofre", NO_COFRE = ["Quimica", "Geometria"];
const LIXO = '{"courses": [';

function olhar(app: App) {
  const { mesa, tela: { S } } = app;
  const { disco } = mesa;
  const falhas = [...app.falhas];
  const falha = (regra: string, que: string) => { falhas.push({ regra, que }); };
  if (disco.copias.filter((c) => c.nome === "config.json").length + (disco.configCru === LIXO ? 1 : 0) < app.estragos) falha("ilegivel-vira-copia", `${app.estragos} estrago(s)`);
  if (app.presas.size) return { falhas };
  if (S.trocando || app.emCurso) { falha("termina", `trocando=${S.trocando} emCurso=${app.emCurso}`); return { falhas }; }
  if (disco.configCru) return { falhas };
  const cursos = disco.config.courses as any[];
  const estado = JSON.parse(disco.estadoJson || "{}");
  for (const m of app.materias.filter((x) => x.certa)) {
    const vistas = app.visiveis.filter((c) => c.id === m.id);
    const las = m.tirada || !cursos.some((c) => c.id === m.id) ? vistas : cursos.filter((c) => c.id === m.id);
    if (m.tirada) { if (las.length) falha("materia-tirada-nao-volta", m.name); continue; }
    if (las.length !== 1) falha("materia-continua", `${m.name} aparece ${las.length} vez(es)`);
    else for (const campo of ["name", "path", "color"] as const) if (m[campo] && las[0][campo] !== m[campo]) falha("materia-continua", `${campo} "${las[0][campo]}", era "${m[campo]}"`);
  }
  const agora: Record<string, unknown> = {
    calculadora: disco.config.desk.calculator !== false, contexto: disco.config.desk.studyContext !== false, tema: estado.theme,
  };
  for (const [nome, valor] of app.ajustes) {
    const la = nome.startsWith("favorito ") ? (Object.values(disco.favoritos).flat() as any[]).some((f) => f.name === nome)
      : nome.startsWith("layout ") ? JSON.stringify(estado.layoutPresets ?? "").includes(nome) : agora[nome];
    if (la !== valor) falha("ajuste-continua", `${nome} é ${la}, ficou ${valor}`);
  }
  if (S.curso !== LIVRE && ![...cursos, ...app.visiveis].some((c) => c.id === S.curso)) falha("materia-aberta-existe", `${S.curso} aberta, há [${cursos.map((c) => c.id)}]`);
  return { falhas };
}

const mesaHost = host<App, Act, unknown, { falhas: App["falhas"] }>({
  open: async () => {
    const mesa = criarMesaSimulada();
    const app = {
      mesa, serie: 0, materias: CURSOS.map((c) => ({ ...c, tirada: false, certa: true })), ajustes: new Map(), fila: Promise.resolve(),
      foraDoLugar: new Set(), visiveis: [], presas: new Set(), emCurso: 0, estragos: 0, lendo: false, falhas: [],
    } as unknown as App;
    const { disco } = mesa;
    disco.config = { ...disco.config, vaultPath: COFRE };
    app.materias.push(...reler(app).filter((m) => m.path.startsWith(COFRE)));
    mesa.extras.casca_cursos_descobrir = () => ({ cursos: disco.config.vaultPath && !disco.configCru ? NO_COFRE : [], erro: "" });
    mesa.extras.casca_config_ler = () => ({
      existe: !disco.configCru, vault_existe: true, config: disco.configCru ? null : disco.config,
      caminhos_cursos_existentes: disco.config.courses.map((c: any) => c.path).filter((p: string) => !app.foraDoLugar.has(p)),
    });
    mesa.extras.casca_config_gravar = ({ configJson }: any) => {
      if (disco.configCru) { disco.copias.push({ nome: "config.json", texto: disco.configCru }); disco.configCru = ""; }
      return (disco.config = JSON.parse(configJson));
    };
    await abrir(app);
    return app;
  },
  act: async (app, a) => {
    const { mesa, tela, desk } = app;
    const { S } = tela;
    const novo = (tipo: string) => `${tipo} ${(app.serie += 1)}`;
    const comConta = (p: Promise<unknown>) => { app.emCurso += 1; void Promise.resolve(p).catch(() => {}).finally(() => { app.emCurso -= 1; }); };
    const emFila = (fazer: () => Promise<unknown>) => { const vez = app.fila.then(fazer, fazer); app.fila = vez.catch(() => {}); comConta(vez); };
    /** `settings-save.mjs`: lê, muda e manda a lista que está à vista; adota a resposta. */
    const guardar = (m: Materia[], mudar: (cursos: any[]) => any[], deu: () => void) => {
      for (const x of m) x.certa = false;
      emFila(async () => {
        app.lendo = true;
        const { config, visibleCourses } = await desk.getConfig().finally(() => { app.lendo = false; });
        let foi = false;
        await tela.trocarPor(async () => { const dados = await desk.saveConfig({ ...config, courses: mudar(visibleCourses ?? config.courses) }); foi = true; return dados; });
        if (foi) deu();
        /* Recusada, a tela segue com o que o disco tem. */
        for (const x of m) { if (!foi) Object.assign(x, { tirada: true }, reler(app).find((y) => y.id === x.id)); x.certa = true; }
      });
    };
    const vivas = app.materias.filter((m) => !m.tirada && m.certa && !app.foraDoLugar.has(m.path));
    const alvo = "n" in a && vivas.length ? vivas[a.n % vivas.length] : undefined;
    const trocarCampo = (campo: "name" | "color" | "path", valor: string) => {
      if (alvo) guardar([alvo], (cursos) => cursos.map((c) => (c.id === alvo.id ? { ...c, [campo]: valor } : c)), () => { alvo[campo] = valor; });
    };
    /* Entre ler a config e mandá-la de volta, um interruptor mudado se perde, também
       na 1.5.3: as duas pontas são uma chamada cada, e a tela não deixa ninguém clicar
       no meio. */
    /** Um ajuste só conta depois de confirmado, e a confirmação mais nova vale. Os
     *  interruptores não falham na tela quando o disco recusa: aí não contam. */
    const ajustar = (nome: string, valor: unknown, p: () => Promise<unknown>) => {
      app.ajustes.delete(nome);
      const recusas = mesa.recusadas.length;
      comConta(p().then(() => { if (mesa.recusadas.length === recusas) app.ajustes.set(nome, valor); }));
    };
    const quieto = !S.busy && !S.trocando;
    switch (a.op) {
      case "criar": if (quieto) {
        const m = { id: `m${(app.serie += 1)}`, name: novo("Matéria"), path: `/iso/cursos/nova${app.serie}`, tirada: false, certa: false };
        app.materias.push(m);
        guardar([m], (cursos) => [...cursos, { id: m.id, name: m.name, path: m.path }], () => {});
      } break;
      case "nome": if (quieto) trocarCampo("name", novo("Nome")); break;
      case "cor": if (quieto) trocarCampo("color", ["azul", "verde", "rosa"][(app.serie += 1) % 3]); break;
      /* A do cofre mudada de pasta volta à original quando a nova some e algo é salvo:
         o mesmo na 1.5.3 (`mergeCourses` acha a pasta do cofre com o mesmo id). */
      case "pasta": if (quieto && !NO_COFRE.includes(alvo?.id ?? "")) trocarCampo("path", `/iso/cursos/mudada${(app.serie += 1)}`); break;
      case "tirar": if (quieto && alvo) guardar([alvo], (cursos) => cursos.filter((c) => c.id !== alvo.id), () => { alvo.tirada = true; }); break;
      case "reordenar": if (quieto) guardar([], (cursos) => [...cursos].reverse(), () => {}); break;
      case "desligarPasta": if (alvo) app.foraDoLugar.add(alvo.path); break;
      case "calculadora": if (!app.lendo) { const v = (app.serie += 1) % 2 === 0; ajustar("calculadora", v, () => desk.setCalculatorVisible(v)); } break;
      case "contexto": { const v = (app.serie += 1) % 2 === 0; app.ajustes.delete("contexto"); emFila(async () => { await desk.saveDesk({ studyContext: v }); app.ajustes.set("contexto", v); }); break; }
      case "layout": { const nome = novo("layout"); ajustar(nome, true, () => desk.layoutPresetsSave({ action: "save", name: nome, layout: { chatWidth: 400 } })); break; }
      case "tema": { const v = (app.serie += 1) % 2 ? "dark" : "light"; S.tema = v; ajustar("tema", v, () => desk.save({ draft: "", theme: v, study: {}, pdfs: [] })); break; }
      case "favorito": if (alvo) { const nome = novo("favorito"); ajustar(nome, true, () => desk.bookmarksSave({ mode: "add", courseId: alvo.id, item: { name: nome, path: `${alvo.path}/L.pdf`, page: 1 } })); } break;
      case "abrir": if (quieto && alvo && alvo.id !== S.curso) comConta(tela.trocarCurso(alvo.id)); break;
      case "escrever": if (!S.trocando) void tela.escrever(novo("pergunta")); break;
      case "terminar": { const vez = mesa.tutor.ocupadas()[0]; if (vez) mesa.tutor.terminar(vez); break; }
      case "segurar": app.presas.add(a.comando); mesa.segurar(a.comando); break;
      case "soltar": app.presas.delete(a.comando); mesa.soltar(a.comando); break;
      case "falhar": mesa.falhar(a.comando); break;
      case "andar": break;
      case "estragar": case "reabrir": {
        if (a.op === "estragar" && (app.emCurso || app.presas.size || mesa.disco.configCru)) break;
        for (const j of [...mesa.janelas]) j.matar();
        mesa.presas.nomes.clear(); mesa.presas.fila.length = 0; app.presas.clear(); mesa.falhas.clear();
        mesa.tutor.cair();
        app.emCurso = 0; app.lendo = false; app.fila = Promise.resolve(); app.foraDoLugar.clear();
        if (a.op === "estragar") {
          mesa.disco.configCru = LIXO; mesa.disco.config = { ...mesa.disco.config, vaultPath: "", courses: [], hiddenCourses: [], desk: {} };
          app.estragos += 1; app.materias = []; app.ajustes.delete("calculadora"); app.ajustes.delete("contexto");
        }
        /* O que não foi confirmado antes de fechar vale como estiver no disco. */
        for (const m of reler(app)) { const x = app.materias.find((y) => y.id === m.id); if (!x) app.materias.push(m); else if (!x.certa) Object.assign(x, m); }
        for (const x of app.materias) if (!x.certa) { x.tirada = true; x.certa = true; }
        await abrir(app);
        break;
      }
    }
    await mesa.relogio.andar(a.op === "andar" ? a.ms : 5);
    return null;
  },
  observe: async (app) => {
    if (!app.presas.size) await app.mesa.relogio.andar(1000);
    for (let i = 0; i < 60 && !app.presas.size && (app.emCurso || app.tela.S.trocando); i += 1) await app.mesa.relogio.andar(500);
    if (!app.presas.size && !app.emCurso && !app.tela.S.trocando) app.visiveis = (await app.mesa.esperar(app.desk.getConfig())).visibleCourses;
    return olhar(app);
  },
  close: async (app) => { for (const j of [...app.mesa.janelas]) j.matar(); },
});

/** As matérias que o disco diz que existem. */
function reler(app: App): Materia[] {
  const { courses, hiddenCourses, vaultPath } = app.mesa.disco.config;
  const doCofre = vaultPath ? NO_COFRE.filter((id) => ![...courses, ...hiddenCourses].some((c: any) => c.id === id)) : [];
  return [...courses, ...doCofre.map((id) => ({ id, name: id, path: `${COFRE}/Courses/${id}` }))]
    .map((c: any) => ({ id: c.id, name: c.name, path: c.path, color: c.color, tirada: false, certa: true }));
}

async function abrir(app: App) {
  const { mesa } = app;
  const janela = await mesa.abrirJanela();
  app.desk = janela.g.desk;
  app.tela = criarTela(mesa, janela);
  await mesa.esperar(app.tela.abrir());
}

const REGRAS = ["materia-continua", "materia-tirada-nao-volta", "ajuste-continua", "materia-aberta-existe", "ilegivel-vira-copia", "termina"] as const;

export default test<Act, { n: number; presas: string[] }, { mesa: typeof mesaHost }>({
  id: "config-e-materias",
  maxSteps: 30,
  hosts: { mesa: mesaHost },
  state: () => ({ n: 0, presas: [] }),
  choices(w): Choice<Act>[] {
    const n = w.state.n;
    return [
      choice<Act>({ op: "criar" }, 4), choice<Act>({ op: "nome", n }, 2), choice<Act>({ op: "cor", n }, 2), choice<Act>({ op: "pasta", n }, 2), choice<Act>({ op: "tirar", n }, 2),
      choice<Act>({ op: "reordenar" }, 1), choice<Act>({ op: "desligarPasta", n }, 1), choice<Act>({ op: "abrir", n }, 3),
      choice<Act>({ op: "calculadora" }, 3), choice<Act>({ op: "contexto" }, 3), choice<Act>({ op: "layout" }, 2), choice<Act>({ op: "tema" }, 2), choice<Act>({ op: "favorito", n }, 2),
      choice<Act>({ op: "escrever" }, 1), choice<Act>({ op: "terminar" }, 2),
      ...[n, n + 2].map((i) => choice<Act>({ op: "segurar", comando: PRESAS[i % PRESAS.length] }, 1)),
      choice<Act>({ op: "falhar", comando: "casca_config_gravar" }, 1),
      ...w.state.presas.map((comando) => choice<Act>({ op: "soltar", comando }, 3)),
      choice<Act>({ op: "andar", ms: 1000 }, 1), choice<Act>({ op: "reabrir" }, 2), choice<Act>({ op: "estragar" }, 1),
    ];
  },
  act(w, a) {
    w.state.n += 1;
    if (a.op === "segurar") w.state.presas = [...new Set([...w.state.presas, a.comando])];
    if (a.op === "soltar") w.state.presas = w.state.presas.filter((c) => c !== a.comando);
    if (a.op === "reabrir" || a.op === "estragar") w.state.presas = [];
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
