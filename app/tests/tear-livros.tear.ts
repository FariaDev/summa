// Modelo do leitor de livros (tear): a Mesa inteira do porte (`shim-boot.mjs`) com dois
// livros. O aluno lê, volta páginas, marca, corrige um bloco, responde exercícios e a
// pergunta da seção, e conversa com o tutor de cada livro; fecha um, abre o outro e
// volta com tudo isso em curso, o disco demora ou recusa uma gravação, e a Mesa reabre.
// O que cada invariante protege, do lado do aluno, contando só o que a tela confirmou:
//   - progresso-fica: o livro reabre na página em que ele parou, e o já lido não encolhe;
//   - marca-fica: página marcada, trecho e nota continuam, uma vez, no livro certo;
//   - exercicio-fica: cada tentativa conferida continua no cartão, uma vez;
//   - secao-nao-volta: a pergunta de seção respondida não volta, nem conta duas vezes;
//   - conversa-do-livro: cada pergunta e resposta aparece uma vez, no livro dela;
//   - tutor-sabe-ate-onde: o tutor recebe o ponto que o aluno leu, nem antes nem depois;
//   - painel-certo: o "respondendo" da tela é o do servidor, e nada fica preso.
// Rodar: npx tear test tests/tear-livros.tear.ts --runs 200
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import { criarMesaSimulada, criarTela } from "./apoio-mesa-simulada.mjs";

type Act =
  | { op: "avancar" | "voltar" | "marcar" | "trecho" | "corrigir" | "secao" | "responder" | "perguntar" | "perguntarTrecho" | "parar" | "fechar" | "estante" | "isolado" | "reabrir" }
  | { op: "abrir" | "conferir" | "pedaco" | "terminar" | "falharTurno"; n: number }
  | { op: "segurar" | "soltar" | "falhar"; comando: string }
  | { op: "andar"; ms: number };

interface Ponto { pagina: number; passo: number }
interface Livro {
  id: string; nome: string;
  /** O último salvamento que saiu do leitor; `null` depois de uma recusa do disco. */
  salvo: (Ponto & { leu: Ponto }) | null;
  marcadas: Map<number, boolean>; gestos: Map<number, number>; trechos: Map<string, string>;
  tentativas: { exercicio: string; texto: string }[];
  secao: boolean;
  perguntas: string[]; respostas: string[];
  /** Quantas respostas já couberam no disco; as outras se perdem com o app, com o aviso de incerta. */
  guardadas: number;
}
/** O leitor aberto: o que `leitor.mjs`, `marcas-view.mjs` e `tutor-view.mjs` guardam. */
interface Leitor {
  livro: Livro; vivo: boolean; pagina: number; passo: number; leu: Ponto; passos: Map<number, number>; blocos: any[];
  quiz: any; recusado?: boolean; respondendo: boolean; corrigindo: boolean; versao: number; dados: any; ocupado: boolean; enviando: boolean;
}
interface App {
  mesa: ReturnType<typeof criarMesaSimulada>;
  desk: any; serie: number; livros: Livro[]; leitor: Leitor | null; abrindo: number;
  presas: Set<string>; emCurso: number; falhas: { regra: string; que: string }[];
}

const PRESAS = ["casca_livro_gravar", "casca_livro_ler", "casca_estudo_gravar", "casca_conversa_gravar", "casca_conversa_ler", "prompt"];
const PAGINAS = 4;
const RECORTE = "data:image/png;base64,aW52ZW50YWRv";
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64");
const deB64 = (v?: string) => (v ? JSON.parse(Buffer.from(v, "base64").toString()) : null);
const depois = (a: Ponto, b: Ponto) => a.pagina > b.pagina || (a.pagina === b.pagina && a.passo > b.passo);
const ver = (p: Ponto) => `${p.pagina}/${p.passo}`;

/** Quatro páginas de três trechos; a 2 tem dois exercícios e a 4 é o gabarito. */
const indice = (nome: string) => ({
  versao: 99, titulo: nome, paginas: PAGINAS, origemSumario: "marcadores", operacoes: [], paginasRespostas: [4],
  secoes: [{ titulo: "1 Limites", pagina: 1, nivel: 1 }, { titulo: "Respostas", pagina: 4, nivel: 1 }],
  blocos: [1, 2, 3, 4].flatMap((pagina) => [1, 2, 3].map((passo) => ({
    pagina, passo, tipo: "texto", caixa: [10, passo * 100, 300, 40],
    texto: pagina === 1 && passo === 1 ? `${nome}. ${"Texto corrido do primeiro parágrafo. ".repeat(6)}` : `${nome} p${pagina} t${passo}`,
    ...(pagina === 2 && passo > 1 ? { exercicio: String(passo), exercicioId: `1:${passo}` } : {}),
    ...(pagina === 4 && passo > 1 ? { respostaPara: `1:${passo}` } : {}),
  }))),
  respostas: { "1:2": { texto: "quarenta e dois", pagina: 4 }, "1:3": { texto: "sessenta e sete", pagina: 4 } },
});

const livroDaSessao = (app: App, sessao: string) => {
  const textos = app.mesa.tutor.recebidas.filter((r) => r.sessao === sessao).map((r) => r.texto).join("\n");
  return app.livros.find((l) => textos.includes(`Livro desta conversa: ${l.nome}.`));
};
const isoladas = (app: App) => app.mesa.tutor.ocupadas().filter((s) => !livroDaSessao(app, s));
const doTutor = (app: App) => app.mesa.tutor.ocupadas().filter((s) => livroDaSessao(app, s));

function olhar(app: App) {
  const { mesa, leitor: L } = app;
  const falhas = [...app.falhas];
  const falha = (regra: string, que: string) => { falhas.push({ regra, que }); };
  if (app.presas.size) return { falhas };
  const isolado = isoladas(app).length > 0;
  if (app.abrindo || (app.emCurso && !isolado)) { falha("painel-certo", `preso: abrindo=${app.abrindo} emCurso=${app.emCurso}`); return { falhas }; }
  for (const l of app.livros) {
    l.guardadas = l.respostas.length;
    const ler = (nome: string) => deB64(mesa.disco.livros.get(`${l.id}/${nome}`));
    const marcas = ler("marcas.json") ?? { paginas: [], trechos: [] };
    for (const [pagina, sim] of l.marcadas) if (marcas.paginas.some((p: any) => p.pagina === pagina) !== sim) falha("marca-fica", `${l.nome} página ${pagina}, marcada=${sim}`);
    for (const [onde, nota] of l.trechos) {
      const las = marcas.trechos.filter((x: any) => ver(x) === onde);
      if (las.length !== 1 || las[0].nota !== nota) falha("marca-fica", `${l.nome} trecho ${onde} "${las.map((x: any) => x.nota)}", era "${nota}"`);
    }
    const feitos = ler("exercicios.json") ?? {};
    for (const { exercicio, texto } of l.tentativas) {
      const n = (feitos[exercicio]?.attempts ?? []).filter((x: any) => x.text === texto).length;
      if (n !== 1) falha("exercicio-fica", `${l.nome} ${exercicio} "${texto}" ${n} vez(es)`);
    }
    if (l.secao && ler("quiz-secoes.json")?.[1] !== true) falha("secao-nao-volta", l.nome);
    const naRevisao = (JSON.parse(mesa.disco.estudo.get("review.json") || "{}")[`livro:${l.id}`] ?? []).filter((x: any) => x.question === `Pergunta da seção de ${l.nome}?`).length;
    if (naRevisao > 1) falha("secao-nao-volta", `${l.nome}: ${naRevisao} vezes no Caderno`);
  }
  if (!L || L.enviando) return { falhas };
  const servidor = doTutor(app).some((s) => livroDaSessao(app, s) === L.livro);
  if (L.ocupado !== servidor) falha("painel-certo", `${L.livro.nome}: respondendo=${L.ocupado}, no servidor ${servidor}`);
  const falas: any[] = L.dados?.mensagens ?? [];
  const vez = (papel: string, texto: string) => falas.filter((m) => m.role === papel && m.text.includes(texto)).length;
  for (const l of app.livros) {
    const quantas = l === L.livro ? 1 : 0;
    for (const p of l.perguntas) if (vez("user", p) !== quantas) falha("conversa-do-livro", `pergunta "${p}" de ${l.nome} aparece ${vez("user", p)}x em ${L.livro.nome}`);
    for (const r of l.respostas) if (vez("assistant", r) !== quantas) falha("conversa-do-livro", `resposta ${r} de ${l.nome} aparece ${vez("assistant", r)}x em ${L.livro.nome}`);
  }
  return { falhas };
}

const mesaHost = host<App, Act, unknown, { falhas: App["falhas"] }>({
  open: async () => {
    const mesa = criarMesaSimulada();
    const app = {
      mesa, serie: 0, leitor: null, abrindo: 0, presas: new Set(), emCurso: 0, falhas: [],
      livros: ["a", "b"].map((c) => ({ id: c.repeat(64), nome: `Livro ${c.toUpperCase()}`, salvo: null, marcadas: new Map(), gestos: new Map(), trechos: new Map(), tentativas: [], secao: false, perguntas: [], respostas: [], guardadas: 0 })),
    } as unknown as App;
    for (const l of app.livros) {
      mesa.disco.livros.set(`${l.id}/indice.json`, b64(indice(l.nome)));
      mesa.disco.livros.set(`${l.id}/livro.pdf`, b64("pdf"));
    }
    mesa.extras.casca_livros_listar = () => app.livros.map((l) => l.id);
    await abrir(app);
    return app;
  },
  act: async (app, a) => {
    const { mesa, desk, leitor: L } = app;
    const novo = (tipo: string) => `${tipo} ${(app.serie += 1)};`;
    const falha = (regra: string, que: string) => { app.falhas.push({ regra, que }); };
    const comConta = (p: Promise<unknown>) => { app.emCurso += 1; void p.catch(() => {}).finally(() => { app.emCurso -= 1; }); };
    const livre = L && !L.corrigindo;
    const salvar = (l: Leitor) => {
      const ponto = { pagina: l.pagina, passo: l.passo };
      if (l.passo > 0 && depois(ponto, l.leu)) l.leu = ponto;
      /* O leitor avisa da recusa e não repete: o já lido volta a valer ao reabrir o livro. */
      l.livro.salvo = l.recusado ? null : { ...ponto, leu: { ...l.leu } };
      comConta(desk.livrosSalvarLeitura(l.livro.id, { ...ponto, zoom: 1 }).catch(() => { l.recusado = true; l.livro.salvo = null; }));
    };
    const contar = (l: Leitor, blocos: any[]) => {
      l.blocos = blocos; l.passos = new Map();
      for (const b of blocos) l.passos.set(b.pagina, Math.max(l.passos.get(b.pagina) ?? 0, b.passo));
    };
    /** O `mostrar` de `tutor-view.mjs`. */
    const mostrar = (l: Leitor, estado: any) => {
      if (!l.vivo || (estado.versao || 0) < l.versao) return;
      l.versao = estado.versao || 0; l.dados = estado; l.ocupado = estado.ocupado || !!estado.parcial;
    };
    const perguntar = (ponto?: Ponto) => {
      if (!livre || L.ocupado || L.enviando || L.dados?.incerto) return;
      const { livro } = L;
      const texto = novo("pergunta"), leu = { ...L.leu }, sabido = !!livro.salvo, antes = mesa.tutor.recebidas.length;
      L.enviando = true;
      comConta(desk.livrosTutorEnviar(livro.id, { text: texto, ponto: ponto && { ...ponto, recorte: RECORTE } }).then((estado: any) => {
        if (!estado) return;
        livro.perguntas.push(texto);
        mostrar(L, L.dados && L.dados.versao > estado.versao ? L.dados : estado);
      }).catch((erro: any) => {
        if (sabido && livro.salvo && String(erro?.message).endsWith("livros.tutor.erro")) falha("tutor-sabe-ate-onde", `recusou "${texto}" em ${ver(leu)}`);
      }).finally(() => {
        L.enviando = false;
        const chegou = mesa.tutor.recebidas.slice(antes).find((r) => r.texto.includes(texto));
        const [, pagina, passo] = /até a página (\d+), passo (\d+)/.exec(chegou?.texto ?? "") ?? [];
        /* Com a gravação recusada pelo disco, o ponto da tela não é o do disco. */
        if (chegou && sabido && livro.salvo && `${pagina}/${passo}` !== ver(leu)) falha("tutor-sabe-ate-onde", `leu ${ver(leu)}, o tutor recebeu ${pagina}/${passo}`);
      }));
    };
    switch (a.op) {
      case "abrir": {
        const livro = app.livros[a.n % app.livros.length];
        if (app.abrindo || L?.livro === livro) break;
        if (L) L.vivo = false;
        const l = { livro, vivo: true, versao: 0, ocupado: false, enviando: false, quiz: null, respondendo: false, corrigindo: false, dados: null } as unknown as Leitor;
        const deve = livro.salvo;
        app.leitor = null; app.abrindo += 1;
        /* O índice e a leitura vêm primeiro; o painel e as marcas, depois deles. */
        void (async () => {
          const { indice: aberto, leitura } = await desk.livrosAbrir(livro.id);
          if (deve && livro.salvo === deve && (leitura.pagina !== deve.pagina || ver(leitura.leuAte) !== ver(deve.leu))) falha("progresso-fica", `${livro.nome} abriu em ${leitura.pagina} (lido ${ver(leitura.leuAte)}), ficou em ${deve.pagina} (lido ${ver(deve.leu)})`);
          contar(l, aberto.blocos);
          l.pagina = leitura.pagina; l.leu = { ...leitura.leuAte };
          l.passo = l.pagina < l.leu.pagina ? l.passos.get(l.pagina) ?? 0 : l.pagina === l.leu.pagina ? l.leu.passo : 0;
          livro.salvo = { pagina: l.pagina, passo: l.passo, leu: { ...l.leu } };
          app.leitor = l;
          const soltar = desk.onLivrosTutor(({ id, state }: any) => { if (id === livro.id) mostrar(l, state); });
          void soltar;
          comConta(desk.livrosTutorAbrir(livro.id).then((e: any) => mostrar(l, e)));
          comConta(desk.livrosMarcas(livro.id).then((m: any) => {
            for (const [p, sim] of livro.marcadas) if (m.paginas.some((x: any) => x.pagina === p) !== sim) falha("marca-fica", `${livro.nome} abriu sem a página ${p} como estava (${sim})`);
          }));
        })().catch((e) => { falha("painel-certo", `não abriu: ${e?.message || e}`); }).finally(() => { app.abrindo -= 1; });
        break;
      }
      case "fechar": if (L && !L.corrigindo) { L.vivo = false; app.leitor = null; } break;
      case "estante": if (!app.abrindo && !L) comConta(desk.livrosListar().then(({ livros }: any) => {
        for (const l of app.livros) { const x = livros.find((y: any) => y.id === l.id); if (!x) falha("progresso-fica", `${l.nome} sumiu da estante`); else if (l.salvo && x.pagina !== l.salvo.pagina) falha("progresso-fica", `a estante mostra ${l.nome} na ${x.pagina}, ficou na ${l.salvo.pagina}`); }
      })); break;
      case "avancar": if (livre) {
        if (L.passo < (L.passos.get(L.pagina) ?? 0)) L.passo += 1;
        else if (L.pagina < PAGINAS) { L.pagina += 1; L.passo = depois(L.leu, { pagina: L.pagina, passo: 0 }) ? (L.leu.pagina > L.pagina ? L.passos.get(L.pagina) ?? 0 : L.leu.passo) : 0; } else break;
        salvar(L);
      } break;
      case "voltar": if (livre && L.pagina > 1) { L.pagina -= 1; L.passo = L.passos.get(L.pagina) ?? 0; salvar(L); } break;
      case "marcar": if (livre) {
        const { livro, pagina } = L; const marcar = !livro.marcadas.get(pagina);
        const gesto = (app.serie += 1);
        livro.gestos.set(pagina, gesto); livro.marcadas.delete(pagina);
        comConta(desk.livrosMarcar(livro.id, { tipo: "pagina", pagina, marcar }).then((m: any) => {
          /* Só vale a resposta do último gesto naquela página. */
          if (livro.gestos.get(pagina) === gesto) livro.marcadas.set(pagina, m.paginas.some((x: any) => x.pagina === pagina));
        }));
      } break;
      case "trecho": if (livre && L.passo) {
        const { livro } = L; const onde = { pagina: L.pagina, passo: L.passo }, nota = novo("nota"), sabido = !!livro.salvo;
        livro.trechos.delete(ver(onde));
        comConta(desk.livrosMarcar(livro.id, { tipo: "trecho", ...onde, nota }).then(() => { livro.trechos.set(ver(onde), nota); }).catch((e: any) => {
          if (sabido && livro.salvo && /além do que já foi lido/.test(e?.message)) falha("marca-fica", `recusou guardar ${ver(onde)}, já lido`);
        }));
      } break;
      case "corrigir": if (livre && !L.ocupado && !L.enviando) {
        const daPagina = L.blocos.filter((b) => b.pagina === L.pagina && !b.exercicio && !b.respostaPara);
        if (daPagina.length < 2) break;
        const { livro } = L; const alvo = daPagina.at(-1);
        L.corrigindo = true;
        comConta(desk.livrosCorrigirBlocos(livro.id, [{ pagina: L.pagina, tipo: "tirar", alvos: [{ tipo: alvo.tipo, caixa: alvo.caixa }] }]).then((r: any) => {
          contar(L, r.indice.blocos); L.leu = { ...r.leitura.leuAte };
          L.passo = Math.min(L.passo, L.passos.get(L.pagina) ?? 0);
          L.livro.salvo = { pagina: r.leitura.pagina, passo: L.passo, leu: { ...L.leu } };
          for (const onde of [...livro.trechos.keys()]) if (onde.startsWith(`${L.pagina}/`)) livro.trechos.delete(onde);
          salvar(L);
        }).finally(() => { L.corrigindo = false; }));
      } break;
      case "conferir": if (livre) {
        const { livro } = L; const exercicio = a.n % 2 ? "1:2" : "1:3", texto = novo("tentativa");
        comConta(desk.livrosExercicio(livro.id, exercicio, "conferir", texto).then((r: any) => {
          if (r.card.attempts.some((x: any) => x.text === texto)) livro.tentativas.push({ exercicio, texto });
        }));
      } break;
      case "secao": if (livre && !L.quiz) { const { livro } = L; comConta(desk.livrosQuizAbrir(livro.id, 1).then((q: any) => {
        if (livro.secao && q?.question) falha("secao-nao-volta", `${livro.nome}: a pergunta respondida apareceu de novo`);
        if (L.vivo && q?.question) L.quiz = q;
      })); } break;
      case "responder": if (livre && L.quiz && !L.respondendo) {
        const { livro } = L; L.respondendo = true;
        comConta(desk.livrosQuizConcluir(livro.id, 1, 2).then((r: any) => { if (r) livro.secao = true; L.quiz = null; }).finally(() => { L.respondendo = false; }));
      } break;
      case "perguntar": perguntar(); break;
      case "perguntarTrecho": if (L && L.passo && L.pagina < PAGINAS) perguntar({ pagina: L.pagina, passo: L.passo }); break;
      case "parar": if (L && (L.ocupado || L.enviando)) comConta(desk.livrosTutorParar(L.livro.id)); break;
      case "pedaco": case "terminar": case "falharTurno": {
        const vez = doTutor(app); const sessao = vez[a.n % vez.length];
        if (!sessao) break;
        if (a.op === "falharTurno") { mesa.tutor.falhar(sessao); break; }
        const pedaco = mesa.tutor.pedaco(sessao);
        if (a.op === "terminar") { mesa.tutor.terminar(sessao); livroDaSessao(app, sessao)?.respostas.push(pedaco); }
        break;
      }
      case "isolado": {
        const sessao = isoladas(app)[0];
        if (!sessao) break;
        const { texto } = mesa.tutor.recebidas.findLast((r) => r.sessao === sessao)!;
        const livro = app.livros.find((l) => texto.includes(l.nome));
        mesa.tutor.responder(sessao, JSON.stringify(texto.includes('"attempt"') ? { correct: false, text: "Confira a conta." }
          : { question: `Pergunta da seção de ${livro?.nome}?`, options: [{ label: "aproximação" }, { label: "igualdade" }], correctAnswer: "aproximação", explanation: "Curta." }));
        break;
      }
      case "segurar": app.presas.add(a.comando); mesa.segurar(a.comando); break;
      case "soltar": app.presas.delete(a.comando); mesa.soltar(a.comando); break;
      case "falhar": mesa.falhar(a.comando); break;
      case "andar": break;
      case "reabrir": {
        for (const j of [...mesa.janelas]) j.matar();
        mesa.presas.nomes.clear(); mesa.presas.fila.length = 0; app.presas.clear(); mesa.falhas.clear();
        mesa.tutor.cair();
        app.emCurso = 0; app.abrindo = 0; if (L) L.vivo = false; app.leitor = null;
        /* O que saiu e não foi confirmado antes de fechar vale como estiver no disco. */
        for (const l of app.livros) { l.salvo = null; l.respostas.length = l.guardadas; }
        await abrir(app);
        break;
      }
    }
    await mesa.relogio.andar(a.op === "andar" ? a.ms : 5);
    return null;
  },
  observe: async (app) => {
    if (!app.presas.size) await app.mesa.relogio.andar(1000);
    for (let i = 0; i < 40 && !app.presas.size && !isoladas(app).length && (app.emCurso || app.abrindo); i += 1) await app.mesa.relogio.andar(500);
    return olhar(app);
  },
  close: async (app) => { for (const j of [...app.mesa.janelas]) j.matar(); },
});

async function abrir(app: App) {
  const janela = await app.mesa.abrirJanela();
  app.desk = janela.g.desk;
  await app.mesa.esperar(criarTela(app.mesa, janela).abrir());
}

const REGRAS = ["progresso-fica", "marca-fica", "exercicio-fica", "secao-nao-volta", "conversa-do-livro", "tutor-sabe-ate-onde", "painel-certo"] as const;

export default test<Act, { n: number; presas: string[] }, { mesa: typeof mesaHost }>({
  id: "livros",
  maxSteps: 32,
  hosts: { mesa: mesaHost },
  state: () => ({ n: 0, presas: [] }),
  choices(w): Choice<Act>[] {
    const n = w.state.n;
    return [
      choice<Act>({ op: "abrir", n }, 5), choice<Act>({ op: "fechar" }, 1), choice<Act>({ op: "estante" }, 1),
      choice<Act>({ op: "avancar" }, 5), choice<Act>({ op: "voltar" }, 1), choice<Act>({ op: "marcar" }, 2), choice<Act>({ op: "trecho" }, 2), choice<Act>({ op: "corrigir" }, 1),
      choice<Act>({ op: "conferir", n }, 2), choice<Act>({ op: "secao" }, 2), choice<Act>({ op: "responder" }, 2), choice<Act>({ op: "isolado" }, 4),
      choice<Act>({ op: "perguntar" }, 3), choice<Act>({ op: "perguntarTrecho" }, 2), choice<Act>({ op: "parar" }, 1),
      choice<Act>({ op: "pedaco", n }, 2), choice<Act>({ op: "terminar", n }, 3), choice<Act>({ op: "falharTurno", n }, 1),
      ...[n, n + 1].map((i) => choice<Act>({ op: "segurar", comando: PRESAS[i % PRESAS.length] }, 1)),
      choice<Act>({ op: "falhar", comando: "casca_livro_gravar" }, 1),
      ...w.state.presas.map((comando) => choice<Act>({ op: "soltar", comando }, 3)),
      choice<Act>({ op: "andar", ms: 1000 }, 1), choice<Act>({ op: "reabrir" }, 1),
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
