import Base
import ../treino.bend as T
import ../reviewschedule.bend as R

# ---------- a agenda ----------

# Nenhuma nota de treino mexe na data, no intervalo, nas repetições, nos lapsos
# ou no histórico: o registro sai igual ao que entrou.
law nota_nao_muda_nada:
  for hoje: Nat
  for registro: T.Registro
  for errou: Bool
  {T.depois(hoje, registro, T.Gesto.Nota{errou}) == registro : T.Registro}

# E o treino inteiro também não, com quantas notas e em que ordem forem.
law treino_inteiro_nao_muda_nada:
  for hoje: Nat
  for notas: List<&2, Bool>
  for registro: T.Registro
  {T.depoisDasNotas(hoje, notas, registro) == registro : T.Registro}

# O host nem chama a gravação por uma nota.
law nota_nao_grava:
  for errou: Bool
  {T.grava(T.Gesto.Nota{errou}) == False{} : Bool}

# "Rever amanhã" muda a data e só ela.
law rever_amanha_so_muda_a_data:
  for hoje: Nat
  for interval: Nat
  for reps: Nat
  for lapses: Nat
  for due: Nat
  for historico: List<&2, R.ReviewLog>
  {T.depois(hoje, T.Registro{R.ScheduleState{interval, reps, lapses, due}, historico}, T.Gesto.ReverAmanha{})
    == T.Registro{R.ScheduleState{interval, reps, lapses, T.amanha(hoje, due)}, historico} : T.Registro}

# Quem vencia antes continua vencendo antes: o clique nunca adia.
law rever_amanha_nunca_adia:
  for hoje: Nat
  for due: Nat
  {Nat.is_le(T.amanha(hoje, due), due) == True{} : Bool}

law rever_amanha_nao_passa_de_amanha:
  for hoje: Nat
  for due: Nat
  {Nat.is_le(T.amanha(hoje, due), 1n+hoje) == True{} : Bool}

# ---------- quem entra ----------

def soma(tem: Bool, resto: Nat) -> Nat:
  match tem:
    case True{}:
      1n+resto
    case False{}:
      resto

def contaItens(+id: String, itens: List<&2, T.Item>) -> Nat:
  match itens:
    case Nil{}:
      0n
    case Con{item, resto}:
      soma(String.eq(id, T.itemId(item)), contaItens(id, resto))

def contaErrados(+id: String, itens: List<&2, T.Item>) -> Nat:
  match itens:
    case Nil{}:
      0n
    case Con{+item, resto}:
      soma(Bool.and(T.jaErrou(item), String.eq(id, T.itemId(item))), contaErrados(id, resto))

def contaVezes(+id: String, fila: List<&2, T.Vez>) -> Nat:
  match fila:
    case Nil{}:
      0n
    case Con{vez, resto}:
      match vez:
        case T.Vez{outro, _}:
          soma(String.eq(id, outro), contaVezes(id, resto))

def filaDe(rodada: T.Rodada) -> List<&2, T.Vez>:
  match rodada:
    case T.Rodada{fila, _, _}:
      fila

# "Tudo" é tudo: ordenar não perde nem repete item. Faltar um em silêncio
# custaria a questão na prova.
law tudo_entra_uma_vez:
  for id: String
  for itens: List<&2, T.Item>
  {contaVezes(id, filaDe(T.comecar(itens, True{}))) == contaItens(id, itens) : Nat}

# "Só o que errei" leva todos os errados e mais ninguém.
law so_os_errados_entram:
  for id: String
  for itens: List<&2, T.Item>
  {contaVezes(id, filaDe(T.comecar(itens, False{}))) == contaErrados(id, itens) : Nat}

# ---------- a volta ----------

# Errou: o item vai para o fim da mesma rodada e entra na lista de erros.
law errado_volta_no_fim:
  for id: String
  for resto: List<&2, T.Vez>
  for acertos: Nat
  for erros: List<&2, String>
  {T.responder(T.Rodada{Con{T.Vez{id, False{}}, resto}, acertos, erros}, True{})
    == T.Rodada{T.noFim(resto, T.Vez{id, True{}}), acertos, T.anota(erros, id)} : T.Rodada}

# Uma vez só: na volta a fila anda e o placar não muda, seja qual for a nota.
law volta_uma_vez_so:
  for id: String
  for resto: List<&2, T.Vez>
  for acertos: Nat
  for erros: List<&2, String>
  for errou: Bool
  {T.responder(T.Rodada{Con{T.Vez{id, True{}}, resto}, acertos, erros}, errou)
    == T.Rodada{resto, acertos, erros} : T.Rodada}
