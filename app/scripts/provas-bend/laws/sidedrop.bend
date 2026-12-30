import Base
import ../sidedrop.bend as S

# ---------------------------------------------------------------------------
# Contrato de arrastar a aba para um lado. Prefixo `side_`.
#
# O que o enunciado NÃO prova: que cada leitor volta na página em que estava
# (mundo; o host guarda o lugar antes de trocar).
# ---------------------------------------------------------------------------

def tabs() -> List<&2, String>:
  ["a", "b", "c"]

# Uma folha só, mostrando "a".
law side_one_sheet_drop_right:
  {S.drop(True{}, "b", "a", "", tabs()) == S.Sides{"a", "b"} : S.Sides}

law side_one_sheet_drop_left:
  {S.drop(False{}, "b", "a", "", tabs()) == S.Sides{"b", "a"} : S.Sides}

# Arrastar a própria aba aberta: o outro lado ganha outra aba.
law side_dragging_the_shown_tab:
  {S.drop(True{}, "a", "a", "", tabs()) == S.Sides{"b", "a"} : S.Sides}

# Dois lados: o oposto fica como está.
law side_two_sheets_keep_the_other:
  {S.drop(True{}, "c", "a", "b", tabs()) == S.Sides{"a", "c"} : S.Sides}

law side_two_sheets_keep_the_other_left:
  {S.drop(False{}, "c", "a", "b", tabs()) == S.Sides{"c", "b"} : S.Sides}

# Arrastar para o lado oposto um que já está à vista troca os dois.
law side_two_sheets_swap:
  {S.drop(True{}, "a", "a", "b", tabs()) == S.Sides{"b", "a"} : S.Sides}

law side_already_there:
  {S.drop(True{}, "b", "a", "b", tabs()) == S.Sides{"a", "b"} : S.Sides}

# Um PDF só: não há o que pôr ao lado.
law side_single_pdf_changes_nothing:
  {S.drop(True{}, "a", "a", "", ["a"]) == S.Sides{"", ""} : S.Sides}

law side_never_twice_from_a_lone_tab:
  {S.drop(False{}, "a", "a", "a", ["a"]) == S.Sides{"", ""} : S.Sides}

law side_lands_where_it_was_dropped:
  for dragged: String
  {S.place.if(True{}, dragged, "x") == S.Sides{"x", dragged} : S.Sides}
