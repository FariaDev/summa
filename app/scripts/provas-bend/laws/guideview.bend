import Base
import ../msg.bend as M
import ../guideview.bend as N
import ../view.bend as V

# ---------------------------------------------------------------------------
# Contrato do Guia da Mesa. Prefixo `guide_`.
#
# Os ids e as listas são concretos: `String.eq` só reduz em valores concretos.
# ---------------------------------------------------------------------------

def hitsTutorRevisao() -> List<&2, String>:
  Con{"revisao", Con{"tutor", Nil{}}}

def hitsOnlyCalc() -> List<&2, String>:
  Con{"calc", Nil{}}

def visFiltered() -> List<&2, String>:
  N.guideVisible(hitsTutorRevisao())

def firstKid(xs: List<&2, V.ViewNode>) -> V.ViewNode:
  match xs:
    case Nil{}:
      V.viewText("")
    case Con{h, t}:
      h

def secondKid(xs: List<&2, V.ViewNode>) -> V.ViewNode:
  match xs:
    case Nil{}:
      V.viewText("")
    case Con{h, t}:
      firstKid(t)

def thirdKid(xs: List<&2, V.ViewNode>) -> V.ViewNode:
  match xs:
    case Nil{}:
      V.viewText("")
    case Con{h, t}:
      secondKid(t)

def kidCount(xs: List<&2, V.ViewNode>) -> Nat:
  match xs:
    case Nil{}:
      0n
    case Con{h, t}:
      Nat.add(1n, kidCount(t))

# ---------- a ordem da lateral ----------

law guide_order_is_the_sidebar:
  {N.guideAll() == Con{"comecar", Con{"tutor", Con{"leitores", Con{"revisao", Con{"calc", Con{"atalhos", Nil{}}}}}}} : List<&2, String>}

law guide_labels_follow_the_sidebar:
  {N.guideLabel("revisao") == M.msg("guide.label.revisao") : String}

law guide_label_unknown_is_empty:
  {N.guideLabel("outra") == "" : String}

law guide_title_start:
  {N.guideTitle("comecar") == M.msg("guide.sectionTitle.comecar") : String}

law guide_title_keys_repeats_label:
  {N.guideTitle("atalhos") == N.guideLabel("atalhos") : String}

law guide_visible_keeps_canonical_order:
  {visFiltered() == Con{"tutor", Con{"revisao", Nil{}}} : List<&2, String>}

law guide_visible_all_when_every_section_matches:
  {N.guideVisible(N.guideAll()) == N.guideAll() : List<&2, String>}

law guide_visible_none:
  {N.guideVisible(Nil{}) == Nil{} : List<&2, String>}

law guide_visible_drops_unknown_ids:
  {N.guideVisible(Con{"outra", Con{"calc", Nil{}}}) == hitsOnlyCalc() : List<&2, String>}

# A seção ativa que sai da busca cede a vez à primeira que sobrou.
law guide_current_keeps_a_visible_section:
  {N.guideCurrent(visFiltered(), "revisao") == "revisao" : String}

law guide_current_falls_to_first_visible:
  {N.guideCurrent(visFiltered(), "calc") == "tutor" : String}

law guide_current_empty_when_nothing_matches:
  {N.guideCurrent(Nil{}, "tutor") == "" : String}

# ---------- nós ----------

law guide_nav_one_button_per_visible_section:
  {kidCount(N.guideNavNodes(N.guideAll(), "tutor")) == 6n : Nat}

law guide_nav_filtered_count:
  {kidCount(N.guideNavNodes(visFiltered(), "tutor")) == 2n : Nat}

law guide_nav_marks_the_current_as_page:
  {V.attrGet(V.attrsOf(secondKid(N.guideNavNodes(N.guideAll(), "tutor"))), "aria-current") == Some{"page"} : Maybe<&2, String>}

law guide_nav_others_are_not_current:
  {V.attrGet(V.attrsOf(firstKid(N.guideNavNodes(N.guideAll(), "tutor"))), "aria-current") == Some{"false"} : Maybe<&2, String>}

law guide_nav_carries_the_section:
  {V.attrGet(V.attrsOf(thirdKid(N.guideNavNodes(N.guideAll(), "tutor"))), "data-section") == Some{"leitores"} : Maybe<&2, String>}

law guide_nav_label:
  {V.textOf(firstKid(V.kidsOf(thirdKid(N.guideNavNodes(N.guideAll(), "tutor"))))) == M.msg("guide.label.leitores") : String}

law guide_nav_handler:
  {V.attrGet(V.attrsOf(firstKid(N.guideNavNodes(N.guideAll(), "tutor"))), "on:click") == Some{"GuidePick"} : Maybe<&2, String>}
