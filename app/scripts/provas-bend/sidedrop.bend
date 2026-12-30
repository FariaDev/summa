import Base

# ---------------------------------------------------------------------------
# Arrastar a aba de um PDF para um lado da folha: que PDF fica em cada leitor.
# "" é leitor vazio. A regra custa uma aba ou uma página se errar:
#   - o arrastado cai no lado escolhido;
#   - o outro lado fica com o que já estava à vista, nunca com o mesmo PDF;
#   - sem um segundo PDF, nada muda (`Sides{"", ""}`).
# ---------------------------------------------------------------------------

type Sides is Data:
  Sides{left: String, right: String}

def usable.if(empty: Bool, same: Bool) -> Bool:
  match empty:
    case True{}:
      False{}
    case False{}:
      Bool.not(same)

# Serve para o outro lado: não é vazio nem o arrastado.
def usable(+path: String, dragged: String) -> Bool:
  usable.if(String.is_empty(path), String.eq(path, dragged))

def pick(path: String, rest: String, ok: Bool) -> String:
  match ok:
    case True{}:
      path
    case False{}:
      rest

def spare(tabs: List<&2, String>, +dragged: String) -> String:
  match tabs:
    case Nil{}:
      ""
    case Con{+h, t}:
      pick(h, spare(t, dragged), usable(h, dragged))

# O que fica do lado oposto: o que está lá, senão o que sai do lado escolhido,
# senão outra aba.
def partner(+there: String, +here: String, tabs: List<&2, String>, +dragged: String) -> String:
  pick(there, pick(here, spare(tabs, dragged), usable(here, dragged)), usable(there, dragged))

def place.if(toRight: Bool, dragged: String, other: String) -> Sides:
  match toRight:
    case True{}:
      Sides{other, dragged}
    case False{}:
      Sides{dragged, other}

def place.some(none: Bool, toRight: Bool, dragged: String, other: String) -> Sides:
  match none:
    case True{}:
      Sides{"", ""}
    case False{}:
      place.if(toRight, dragged, other)

def place(toRight: Bool, dragged: String, +other: String) -> Sides:
  place.some(String.is_empty(other), toRight, dragged, other)

def chosen(toRight: Bool, left: String, right: String) -> String:
  match toRight:
    case True{}:
      right
    case False{}:
      left

def opposite(toRight: Bool, left: String, right: String) -> String:
  match toRight:
    case True{}:
      left
    case False{}:
      right

def drop(+toRight: Bool, +dragged: String, +left: String, +right: String, tabs: List<&2, String>) -> Sides:
  place(toRight, dragged, partner(opposite(toRight, left, right), chosen(toRight, left, right), tabs, dragged))
