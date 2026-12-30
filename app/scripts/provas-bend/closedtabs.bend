import Base

# ---------------------------------------------------------------------------
# Abas fechadas, para reabrir (⌘⇧T). A pilha vem com a mais recente primeiro.
# O host guarda o lugar de leitura ao lado, pelo id, e confere no disco se o
# arquivo ainda existe; aqui fica o que custaria uma aba a quem estuda:
#   - a mesma aba não ocupa duas vagas;
#   - cabem as 10 últimas;
#   - o que já voltou para a tira não se reabre;
#   - a aba volta na posição em que estava, sem passar do fim da tira.
# ---------------------------------------------------------------------------

type Closed is Data:
  Closed{id: String, at: Nat}

def limit() -> Nat:
  10n

def idOf(tab: Closed) -> String:
  match tab:
    case Closed{id, _}:
      id

def drop.head(+h: Closed, rest: List<&2, Closed>, same: Bool) -> List<&2, Closed>:
  match same:
    case True{}:
      rest
    case False{}:
      Con{h, rest}

# Tira da pilha a aba com este id (voltou, ou o arquivo sumiu).
def forget(stack: List<&2, Closed>, +id: String) -> List<&2, Closed>:
  match stack:
    case Nil{}:
      Nil{}
    case Con{+h, t}:
      drop.head(h, forget(t, id), String.eq(idOf(h), id))

def take(stack: List<&2, Closed>, n: Nat) -> List<&2, Closed>:
  match stack:
    case Nil{}:
      Nil{}
    case Con{h, t}:
      match n:
        case 0n:
          Nil{}
        case 1n+p:
          Con{h, take(t, p)}

def remember(stack: List<&2, Closed>, +tab: Closed) -> List<&2, Closed>:
  take(Con{tab, forget(stack, idOf(tab))}, limit())

# Sem as que já estão na tira: a primeira que sobra é a que se reabre.
def reopenable(open: List<&2, String>, stack: List<&2, Closed>) -> List<&2, Closed>:
  match open:
    case Nil{}:
      stack
    case Con{h, t}:
      reopenable(t, forget(stack, h))

def slot.if(at: Nat, len: Nat, over: Bool) -> Nat:
  match over:
    case True{}:
      len
    case False{}:
      at

def slot(+at: Nat, +len: Nat) -> Nat:
  slot.if(at, len, Nat.is_gt(at, len))
