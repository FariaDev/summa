// Modelo da conversa principal (tear): a Mesa inteira do porte (`shim-boot.mjs`)
// contra o tutor falso, com o aluno enviando, enfileirando, interrompendo,
// parando e trocando de conversa e de matéria em qualquer ordem, enquanto o
// servidor responde aos pedaços, falha, cai ou perde a resposta do envio.
// O que cada invariante protege, do lado do aluno:
//   - pergunta-uma-vez: nenhuma pergunta chega duas vezes ao tutor;
//   - pergunta-tem-paradeiro: toda pergunta foi entregue, está na fila, voltou ao
//     campo ou está marcada como incerta;
//   - pergunta-na-conversa-dona: a pergunta vai para a conversa em que foi escrita,
//     mesmo a que esperou na fila;
//   - resposta-na-tela-da-dona e resposta-no-arquivo-da-dona: a resposta só
//     aparece e só é gravada na conversa que perguntou;
//   - pergunta-no-arquivo-da-dona: idem para a pergunta;
//   - texto-que-chegou-fica: o que apareceu na tela continua na conversa depois
//     do fim, do Parar, da falha e da troca;
//   - resposta-aparece: a resposta que terminou com a conversa aberta está na tela;
//   - parar-para: a pergunta que o aluno parou não segue sendo respondida;
//   - tutor-nao-fica-preso: sem resposta em curso, a tela não segue ocupada.
// Rodar: npx tear test tests/tear-conversa.tear.ts --runs 200
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import { CURSOS, LIVRE, criarMesaSimulada, criarTela, textosDe } from "./apoio-mesa-simulada.mjs";

type Act =
  | { op: "escrever" | "agora" }
  | { op: "parar" | "soltarFila" | "ligar" }
  | { op: "nova"; sempre: boolean }
  | { op: "conversa"; n: number; sempre: boolean }
  | { op: "curso"; id: string; sempre: boolean }
  | { op: "pedaco" | "terminar" | "falhar"; n: number }
  | { op: "envio"; modo: "ok" | "recusa" | "resposta-perdida" | "sem-chegar" }
  | { op: "cair" }
  | { op: "segurar" | "soltar"; comando: string }
  | { op: "andar"; ms: number };

interface Snap {
  recebidas: { sessao: string; texto: string }[];
  paradeiro: Record<string, string>;
  tela: { conversa: string; busy: boolean; trocando: boolean; enviando: number };
  telaErrada: string[];
  arquivoErrado: string[];
  perguntaErrada: string[];
  sumiu: string[];
  preso: boolean;
  calada: string[];
  trocada: string[];
  seguiu: string[];
}
interface App {
  mesa: ReturnType<typeof criarMesaSimulada>;
  tela: ReturnType<typeof criarTela>;
  escritas: { texto: string; conversa: string }[];
  conversas: string[];
  presas: Set<string>;
  sessaoDe: (conversa: string) => string;
  terminadas: { conversa: string; ultimo: string }[];
}
/** Cada pergunta é única: repetir a mesma frase de propósito não é o caso daqui. */
const nova = (app: App) => { const texto = `pergunta-${app.escritas.length}`; app.escritas.push({ texto, conversa: app.tela.S.conversa }); return texto; };
const PRESAS = ["casca_tutor_http", "casca_conversa_gravar", "casca_gravar_estado", "casca_conversa_ler"];
const PEDACO = /\[(msg_a\d+)#\d+\]/g;

function olhar(app: App): Snap {
  const { mesa, tela } = app;
  const { S } = tela;
  /* De que sessão do servidor é cada resposta, e de que sessão é cada arquivo. */
  const donaDaResposta = new Map<string, string>();
  for (const s of mesa.tutor.sessoes.values()) for (const id of s.respostas) donaDaResposta.set(id, s.id);
  const arquivos = new Map<string, { sessao: string; assistente: string; aluno: string; incerta: boolean }>();
  for (const [nome, texto] of mesa.disco.conversas) {
    if (nome.endsWith(".turn")) continue;
    const r = JSON.parse(texto);
    const lado = JSON.parse(mesa.disco.conversas.get(`${nome}.turn`) ?? "{}");
    arquivos.set(`/iso/conversations/${nome}`, {
      sessao: String(r.nativeSessionId ?? ""),
      assistente: textosDe(r.messages, "assistant").join("") + JSON.stringify(lado),
      aluno: textosDe(r.messages, "user").join("\n"),
      incerta: (lado.delivery ?? r.delivery)?.status === "uncertain",
    });
  }
  /* O arquivo tem de guardar o que apareceu. Só na conversa incerta vale também o
     histórico do servidor: nela o `connect` da 1.5.3 (`service.cjs:295`) troca a
     lista local pela dele quando as duas têm o mesmo tamanho. */
  const noServidor = new Map([...mesa.tutor.sessoes.values()].map((s) => [s.id, JSON.stringify(s.mensagens)]));
  const telaErrada: string[] = [];
  const sumiu: string[] = [];
  const vivas = new Set(mesa.tutor.ocupadas());
  for (const { conversa, texto } of S.visto) {
    const arquivo = arquivos.get(conversa);
    for (const [pedaco, resposta] of texto.matchAll(PEDACO)) {
      const dona = donaDaResposta.get(resposta);
      if (dona !== arquivo?.sessao) telaErrada.push(`${pedaco} em ${conversa}`);
      else if (!vivas.has(dona) && !app.presas.size && !S.trocando && !arquivo.assistente.includes(pedaco) && !(arquivo.incerta && noServidor.get(dona)?.includes(pedaco))) sumiu.push(`${pedaco} de ${conversa}`);
    }
  }
  const arquivoErrado: string[] = [];
  const perguntaErrada: string[] = [];
  const paradeiro: Record<string, string> = {};
  const filas = [...mesa.disco.pendentes.values()].flatMap((p) => p.items.map((i: { text: string }) => i.text));
  const trocada: string[] = [];
  for (const { texto, conversa } of app.escritas) {
    const chegou = mesa.tutor.recebidas.find((r) => r.texto.startsWith(`${texto}\n`) || r.texto === texto);
    if (chegou && arquivos.has(conversa) && arquivos.get(conversa)?.sessao !== chegou.sessao) trocada.push(texto);
    paradeiro[texto] = chegou ? "entregue"
      : S.enviando.includes(texto) ? "a caminho"
      : filas.includes(texto) || S.fila.some((i) => i.text === texto) ? "fila"
      : S.campo.includes(texto) ? "campo" : S.incertas.includes(texto) ? "incerta" : "SUMIU";
  }
  for (const [conversa, a] of arquivos) {
    for (const [pedaco, resposta] of a.assistente.matchAll(PEDACO)) if (donaDaResposta.get(resposta) !== a.sessao) arquivoErrado.push(`${pedaco} em ${conversa}`);
    for (const r of mesa.tutor.recebidas) if (r.sessao !== a.sessao && a.aluno.includes(r.texto)) perguntaErrada.push(`${r.texto} em ${conversa}`);
  }
  /* A resposta que acabou de sair do servidor, com a conversa dona na tela o
     tempo todo. A incerta não conta: ali a tela já disse que não acompanha. */
  const calada = app.terminadas.filter((t) => t.conversa === S.conversa && !S.incerta && !app.presas.size && !S.trocando
    && !S.visto.some((v) => v.conversa === t.conversa && v.texto.includes(t.ultimo))).map((t) => t.ultimo);
  const seguiu = app.presas.size || !mesa.tutor.estado.vivo ? [] : [...mesa.tutor.sessoes.values()].filter((s) => s.turno)
    .flatMap((s) => S.paradas.filter((p) => s.turno.pergunta === p || s.turno.pergunta.startsWith(`${p}\n`)));
  const daTela = arquivos.get(S.conversa)?.sessao ?? "";
  return {
    recebidas: mesa.tutor.recebidas.map((r) => ({ sessao: r.sessao, texto: r.texto })),
    paradeiro, telaErrada, arquivoErrado, perguntaErrada, sumiu,
    tela: { conversa: S.conversa, busy: S.busy, trocando: S.trocando, enviando: S.enviando.length },
    preso: S.busy && !S.trocando && !S.enviando.length && !app.presas.size && mesa.tutor.estado.vivo && !vivas.has(daTela),
    calada, seguiu, trocada,
  };
}

const mesaHost = host<App, Act, unknown, Snap>({
  open: async () => {
    const mesa = criarMesaSimulada();
    const janela = await mesa.abrirJanela();
    const tela = criarTela(mesa, janela);
    await mesa.esperar(tela.abrir());
    return { mesa, tela, escritas: [], conversas: [tela.S.conversa], presas: new Set(), terminadas: [], sessaoDe: (conversa) => {
      const texto = mesa.disco.conversas.get(conversa.split("/").pop() ?? "");
      return texto ? String(JSON.parse(texto).nativeSessionId ?? "") : "";
    } };
  },
  act: async (app, a) => {
    const { mesa, tela } = app;
    const vez = (n: number) => { const o = mesa.tutor.ocupadas(); return o.length ? o[n % o.length] : ""; };
    switch (a.op) {
      /* Escrever no meio da troca é só do renderer, igual ao da 1.5.3: fora daqui. */
      case "escrever": if (!tela.S.trocando) void tela.escrever(nova(app)); break;
      case "agora": if (!tela.S.trocando) void tela.agora(nova(app)); break;
      case "parar": void tela.parar(); break;
      case "soltarFila": void tela.soltarFila(); break;
      case "ligar": void tela.ligar(); break;
      case "nova": void tela.nova({ sempre: a.sempre }); break;
      case "conversa": void tela.abrirConversa(app.conversas[a.n % app.conversas.length], { sempre: a.sempre }); break;
      case "curso": void tela.trocarCurso(a.id, { sempre: a.sempre }); break;
      case "pedaco": case "falhar": if (vez(a.n)) mesa.tutor[a.op](vez(a.n)); break;
      case "terminar": {
        const s = mesa.tutor.sessoes.get(vez(a.n));
        if (!s) break;
        const { turno } = s;
        const aberta = app.sessaoDe(tela.S.conversa) === s.id && tela.S.busy && !tela.S.parou;
        mesa.tutor.terminar(s.id);
        if (aberta) app.terminadas.push({ conversa: tela.S.conversa, ultimo: `[${turno.id}#${turno.n}]` });
        break;
      }
      case "envio": mesa.tutor.estado.envio = a.modo; break;
      case "cair": mesa.tutor.cair(); break;
      case "segurar": app.presas.add(a.comando); mesa.segurar(a.comando); break;
      case "soltar": app.presas.delete(a.comando); mesa.soltar(a.comando); break;
      case "andar": break;
    }
    await mesa.relogio.andar(a.op === "andar" ? a.ms : 5);
    if (tela.S.conversa && !app.conversas.includes(tela.S.conversa)) app.conversas.push(tela.S.conversa);
    return null;
  },
  observe: async (app) => olhar(app),
  close: async (app) => { for (const j of [...app.mesa.janelas]) j.matar(); },
});

export default test<Act, { n: number }, { mesa: typeof mesaHost }>({
  id: "conversa-principal",
  maxSteps: 25,
  concurrency: 2,
  hosts: { mesa: mesaHost },
  state: () => ({ n: 0 }),
  choices(w): Choice<Act>[] {
    const n = w.state.n;
    return [
      choice<Act>({ op: "escrever" }, 6), choice<Act>({ op: "agora" }, 2),
      choice<Act>({ op: "parar" }, 2), choice<Act>({ op: "soltarFila" }, 1), choice<Act>({ op: "ligar" }, 1),
      choice<Act>({ op: "nova", sempre: false }, 1), choice<Act>({ op: "nova", sempre: true }, 1),
      choice<Act>({ op: "conversa", n, sempre: false }, 2), choice<Act>({ op: "conversa", n: n + 1, sempre: true }, 2),
      ...[...CURSOS.map((c) => c.id), LIVRE].map((id, i) => choice<Act>({ op: "curso", id, sempre: (n + i) % 2 === 0 }, 1)),
      choice<Act>({ op: "pedaco", n: 0 }, 5), choice<Act>({ op: "pedaco", n: 1 }, 1),
      choice<Act>({ op: "terminar", n: 0 }, 4), choice<Act>({ op: "terminar", n: 1 }, 1), choice<Act>({ op: "falhar", n: 0 }, 1),
      choice<Act>({ op: "envio", modo: "ok" }, 3), choice<Act>({ op: "envio", modo: "recusa" }, 1),
      choice<Act>({ op: "envio", modo: "resposta-perdida" }, 1), choice<Act>({ op: "envio", modo: "sem-chegar" }, 1),
      choice<Act>({ op: "cair" }, 1), choice<Act>({ op: "andar", ms: 700 }, 2),
      ...PRESAS.flatMap((comando) => [choice<Act>({ op: "segurar", comando }, 1), choice<Act>({ op: "soltar", comando }, 3)]),
    ];
  },
  act(w, a) {
    if (a.op === "escrever" || a.op === "agora") w.state.n += 1;
    w.hosts.mesa.send(a);
  },
  reply() {},
  check(w) {
    const s = w.snapshots.mesa;
    const textos = s.recebidas.map((r) => r.texto);
    assert(new Set(textos).size === textos.length, "pergunta-uma-vez", textos.join(" | "));
    const sumidas = Object.entries(s.paradeiro).filter(([, onde]) => onde === "SUMIU").map(([t]) => t);
    assert(sumidas.length === 0, "pergunta-tem-paradeiro", sumidas.join(", "));
    assert(s.trocada.length === 0, "pergunta-na-conversa-dona", s.trocada.join(", "));
    assert(s.telaErrada.length === 0, "resposta-na-tela-da-dona", s.telaErrada.join(", "));
    assert(s.arquivoErrado.length === 0, "resposta-no-arquivo-da-dona", s.arquivoErrado.join(", "));
    assert(s.perguntaErrada.length === 0, "pergunta-no-arquivo-da-dona", s.perguntaErrada.join(", "));
    assert(s.sumiu.length === 0, "texto-que-chegou-fica", s.sumiu.join(", "));
    assert(s.calada.length === 0, "resposta-aparece", s.calada.join(", "));
    assert(s.seguiu.length === 0, "parar-para", s.seguiu.join(", "));
    assert(!s.preso, "tutor-nao-fica-preso", JSON.stringify(s.tela));
  },
});
