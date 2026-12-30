import Base
import reviewschedule.bend as R

# Treinar para a prova: passar por todo o Caderno de uma matéria de uma vez.
#
# A regra central: nota de treino não mexe na agenda. Data, intervalo,
# repetições e histórico seguem os da revisão; se um treino os mudasse, o aluno
# perderia o espaçamento que levou semanas para juntar. Só o "Rever amanhã",
# clicado item a item, muda alguma coisa, e muda só a data.
# O desenho, o texto e a gravação são do host (`treino.mjs`, `estudo-shim.mjs`).

# ---------- a agenda ----------

# O que a loja guarda de um item: a agenda e o histórico de revisões.
type Registro is Data:
  Registro{agenda: R.ScheduleState, historico: List<&2, R.ReviewLog>}

type Gesto is Data:
  Gesto.Nota{errou: Bool}
  Gesto.ReverAmanha{}

# O host só chama a gravação quando isto é verdade.
def grava(gesto: Gesto) -> Bool:
  match gesto:
    case Gesto.Nota{_}:
      False{}
    case Gesto.ReverAmanha{}:
      True{}

# Amanhã, ou antes se já vencia antes: o clique nunca adia uma revisão.
def amanha(hoje: Nat, due: Nat) -> Nat:
  Nat.min(1n+hoje, due)

def antecipar(hoje: Nat, registro: Registro) -> Registro:
  match registro:
    case Registro{agenda, historico}:
      match agenda:
        case R.ScheduleState{interval, reps, lapses, due}:
          Registro{R.ScheduleState{interval, reps, lapses, amanha(hoje, due)}, historico}

def depois(hoje: Nat, registro: Registro, gesto: Gesto) -> Registro:
  match gesto:
    case Gesto.Nota{_}:
      registro
    case Gesto.ReverAmanha{}:
      antecipar(hoje, registro)

# O treino inteiro: as notas, uma atrás da outra.
def depoisDasNotas(+hoje: Nat, notas: List<&2, Bool>, registro: Registro) -> Registro:
  match notas:
    case Nil{}:
      registro
    case Con{errou, resto}:
      depoisDasNotas(hoje, resto, depois(hoje, registro, Gesto.Nota{errou}))

# Só há o que oferecer quando o item venceria depois de amanhã.
def ofereceAmanha(hoje: Nat, due: Nat) -> Bool:
  Nat.is_gt(due, 1n+hoje)

# ---------- quem entra e em que ordem ----------

# `errado` é a última nota ter sido Errei; `errou`, já ter errado alguma vez.
type Item is Data:
  Item{id: String, errado: Bool, errou: Bool, lapsos: Nat, intervalo: Nat}

def itemId(item: Item) -> String:
  match item:
    case Item{id, _, _, _, _}:
      id

def jaErrou(item: Item) -> Bool:
  match item:
    case Item{_, errado, errou, _, _}:
      Bool.or(errado, errou)

def soErrados.passo(item: Item, resto: List<&2, Item>, fica: Bool) -> List<&2, Item>:
  match fica:
    case True{}:
      Con{item, resto}
    case False{}:
      resto

def soErrados(itens: List<&2, Item>) -> List<&2, Item>:
  match itens:
    case Nil{}:
      Nil{}
    case Con{+item, resto}:
      soErrados.passo(item, soErrados(resto), jaErrou(item))

# Do mais frágil ao mais firme: errado por último, já errou, mais erros,
# intervalo mais curto. Empate mantém a ordem do Caderno.
def desempata(diferente: Bool, vence: Bool, resto: Bool) -> Bool:
  match diferente:
    case True{}:
      vence
    case False{}:
      resto

def maisFragil(a: Item, b: Item) -> Bool:
  match a:
    case Item{_, +errado, +errou, +lapsos, intervalo}:
      match b:
        case Item{_, errado2, errou2, +lapsos2, intervalo2}:
          desempata(Bool.xor(errado, errado2), errado,
            desempata(Bool.xor(errou, errou2), errou,
              desempata(Bool.not(Nat.is_eq(lapsos, lapsos2)), Nat.is_gt(lapsos, lapsos2),
                Nat.is_lt(intervalo, intervalo2))))

def insere.passo(+item: Item, +h: Item, t: List<&2, Item>, resto: List<&2, Item>, passa: Bool) -> List<&2, Item>:
  match passa:
    case True{}:
      Con{h, resto}
    case False{}:
      Con{item, Con{h, t}}

def insere(+item: Item, itens: List<&2, Item>) -> List<&2, Item>:
  match itens:
    case Nil{}:
      Con{item, Nil{}}
    case Con{+h, +t}:
      insere.passo(item, h, t, insere(item, t), maisFragil(h, item))

def ordenar(itens: List<&2, Item>) -> List<&2, Item>:
  match itens:
    case Nil{}:
      Nil{}
    case Con{item, resto}:
      insere(item, ordenar(resto))

# ---------- a rodada ----------

# `volta` marca o item que errou e está passando pela segunda vez.
type Vez is Data:
  Vez{id: String, volta: Bool}

type Rodada is Data:
  Rodada{fila: List<&2, Vez>, acertos: Nat, erros: List<&2, String>}

def vezes(itens: List<&2, Item>) -> List<&2, Vez>:
  match itens:
    case Nil{}:
      Nil{}
    case Con{item, resto}:
      Con{Vez{itemId(item), False{}}, vezes(resto)}

def escolher(itens: List<&2, Item>, tudo: Bool) -> List<&2, Item>:
  match tudo:
    case True{}:
      itens
    case False{}:
      soErrados(itens)

def comecar(itens: List<&2, Item>, tudo: Bool) -> Rodada:
  Rodada{vezes(ordenar(escolher(itens, tudo))), 0n, Nil{}}

def noFim(xs: List<&2, Vez>, vez: Vez) -> List<&2, Vez>:
  match xs:
    case Nil{}:
      Con{vez, Nil{}}
    case Con{h, t}:
      Con{h, noFim(t, vez)}

def anota(erros: List<&2, String>, id: String) -> List<&2, String>:
  match erros:
    case Nil{}:
      Con{id, Nil{}}
    case Con{h, t}:
      Con{h, anota(t, id)}

# Errou na primeira vez: volta uma vez, no fim. O placar conta a primeira
# resposta; a volta é só para refazer.
def responder.primeira(+id: String, resto: List<&2, Vez>, acertos: Nat, erros: List<&2, String>, errou: Bool) -> Rodada:
  match errou:
    case True{}:
      Rodada{noFim(resto, Vez{id, True{}}), acertos, anota(erros, id)}
    case False{}:
      Rodada{resto, 1n+acertos, erros}

def responder.vez(id: String, volta: Bool, resto: List<&2, Vez>, acertos: Nat, erros: List<&2, String>, errou: Bool) -> Rodada:
  match volta:
    case True{}:
      Rodada{resto, acertos, erros}
    case False{}:
      responder.primeira(id, resto, acertos, erros, errou)

def responder(rodada: Rodada, errou: Bool) -> Rodada:
  match rodada:
    case Rodada{fila, acertos, erros}:
      match fila:
        case Nil{}:
          Rodada{Nil{}, acertos, erros}
        case Con{vez, resto}:
          match vez:
            case Vez{id, volta}:
              responder.vez(id, volta, resto, acertos, erros, errou)
