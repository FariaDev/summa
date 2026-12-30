import Base
import msg.bend as M
import view.bend as V

# ---------------------------------------------------------------------------
# Guia da Summa: a ordem das seções, a busca dentro do guia e os nós da
# lateral. O guia é uma aba da folha (redesenho nº 29); o corpo das seções fica
# no HTML. Este núcleo decide o que não pode quebrar:
#   - com uma busca, só as seções com resultado entram na lateral, na mesma
#     ordem;
#   - a seção ativa que some da busca cede a vez à primeira que sobrou.
#
# `vis` é a lista de ids visíveis em ordem canônica (`guideVisible`). O host
# conta os resultados no texto do DOM e só entrega quais seções casaram.
# Convenções de attr: as do `view.bend` (`on:click` vira lookup na tabela de
# handlers do host; o clique lê `data-section`).
# ---------------------------------------------------------------------------

def guideAll() -> List<&2, String>:
  Con{"comecar", Con{"tutor", Con{"leitores", Con{"revisao", Con{"calc", Con{"atalhos", Nil{}}}}}}}

# ---------- texto de cada seção ----------

def guidePick(+hit: Bool, +found: String, +rest: String) -> String:
  match hit:
    case True{}:
      found
    case False{}:
      rest

def guideLabel(+id: String) -> String:
  guidePick(String.eq(id, "comecar"), M.msg("guide.label.comecar"),
  guidePick(String.eq(id, "tutor"), M.msg("guide.label.tutor"),
  guidePick(String.eq(id, "leitores"), M.msg("guide.label.leitores"),
  guidePick(String.eq(id, "revisao"), M.msg("guide.label.revisao"),
  guidePick(String.eq(id, "calc"), M.msg("guide.label.calc"),
  guidePick(String.eq(id, "atalhos"), M.msg("guide.label.atalhos"), "")))))) 

def guideTitle(+id: String) -> String:
  guidePick(String.eq(id, "comecar"), M.msg("guide.sectionTitle.comecar"),
  guidePick(String.eq(id, "tutor"), M.msg("guide.sectionTitle.tutor"),
  guidePick(String.eq(id, "leitores"), M.msg("guide.sectionTitle.leitores"),
  guidePick(String.eq(id, "revisao"), M.msg("guide.sectionTitle.revisao"),
  guidePick(String.eq(id, "calc"), M.msg("guide.sectionTitle.calc"),
  guidePick(String.eq(id, "atalhos"), M.msg("guide.label.atalhos"), "")))))) 

def guideLead(+id: String) -> String:
  guidePick(String.eq(id, "comecar"), M.msg("guide.lead.comecar"),
  guidePick(String.eq(id, "tutor"), M.msg("guide.lead.tutor"),
  guidePick(String.eq(id, "leitores"), M.msg("guide.lead.leitores"),
  guidePick(String.eq(id, "revisao"), M.msg("guide.lead.revisao"),
  guidePick(String.eq(id, "calc"), M.msg("guide.lead.calc"),
  guidePick(String.eq(id, "atalhos"), M.msg("guide.lead.atalhos"), "")))))) 

def guideSearchLabel() -> String:
  M.msg("guide.search")

def guideNoHits() -> String:
  M.msg("guide.noHits")

# ---------- a sequência ----------

def guideHas.step(+same: Bool, +rest: Bool) -> Bool:
  Bool.or(same, rest)

def guideHas(+xs: List<&2, String>, +id: String) -> Bool:
  match xs:
    case Nil{}:
      False{}
    case Con{+h, t}:
      guideHas.step(String.eq(h, id), guideHas(t, id))

# Mantém a ordem canônica: o que o host entrega (`hits`) só diz QUAIS seções.
def guideKeep.step(+hit: Bool, +h: String, +rest: List<&2, String>) -> List<&2, String>:
  match hit:
    case True{}:
      Con{h, rest}
    case False{}:
      rest

def guideKeep(+all: List<&2, String>, +hits: List<&2, String>) -> List<&2, String>:
  match all:
    case Nil{}:
      Nil{}
    case Con{+h, t}:
      guideKeep.step(guideHas(hits, h), h, guideKeep(t, hits))

# Sem busca o host entrega todas; com busca, as que casaram.
def guideVisible(+hits: List<&2, String>) -> List<&2, String>:
  guideKeep(guideAll(), hits)

def guideFirst(+xs: List<&2, String>) -> String:
  match xs:
    case Nil{}:
      ""
    case Con{h, t}:
      h

# A seção que aparece: a pedida, se ainda está na lista; senão a primeira.
def guideCurrent.pick(+member: Bool, +id: String, +first: String) -> String:
  match member:
    case True{}:
      id
    case False{}:
      first

def guideCurrent(+vis: List<&2, String>, +id: String) -> String:
  guideCurrent.pick(guideHas(vis, id), id, guideFirst(vis))

# ---------- nós ----------

def guideNavItem(+id: String, +cur: String) -> V.ViewNode:
  V.viewEl("button", [
    V.attrType("button"),
    V.attrClass("guide-nav-item"),
    V.attrData("section", id),
    V.attrAria("current", guidePick(String.eq(id, cur), "page", "false")),
    V.attrOn("click", "GuidePick")
  ], [V.viewText(guideLabel(id))])

def guideNavNodes(+vis: List<&2, String>, +cur: String) -> List<&2, V.ViewNode>:
  match vis:
    case Nil{}:
      Nil{}
    case Con{+h, t}:
      Con{guideNavItem(h, cur), guideNavNodes(t, cur)}
