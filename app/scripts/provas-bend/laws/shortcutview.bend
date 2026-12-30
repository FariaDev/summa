import Base
import ../msg.bend as M
import ../shortcutview.bend as S
import ../view.bend as V

def editable(overridden: Bool) -> S.ShortcutRowFact:
  S.skRow("check", "Conferir Xournal++", "⌘⇧C", False{}, "", overridden)

def fixed() -> S.ShortcutRowFact:
  S.skRow("stop", "Parar a resposta", "Esc", True{}, "", False{})

def sections() -> List<&2, S.ShortcutSectionFact>:
  [S.skSection("keys-group-0", "Estudar", [editable(True{}), fixed()])]

def panel(capturing: String, conflict: Bool, hasOverrides: Bool) -> S.ShortcutPanelFact:
  S.skPanel(capturing, conflict, "mensagem", "info", hasOverrides, sections())

def first(xs: List<&2, V.ViewNode>) -> V.ViewNode:
  match xs:
    case Nil{}:
      V.viewText("")
    case Con{h, t}:
      h

def second(xs: List<&2, V.ViewNode>) -> V.ViewNode:
  match xs:
    case Nil{}:
      V.viewText("")
    case Con{h, t}:
      first(t)

law sk_kbd_efetivo:
  {V.textOf(first(V.kidsOf(S.skKbdNode("Ação", "⌘K")))) == "⌘K" : String}

law sk_kbd_gravando:
  {V.textOf(first(V.kidsOf(S.skRecordNode("check", "Ação", "⌘K", True{})))) == M.msg("keys.recording") : String}

law sk_kbd_vazio:
  {V.attrGet(V.attrsOf(S.skKbdNode("Ação", "")), "class") == Some{"keys-kbd empty"} : Maybe<&2, String>}

# As teclas da linha são o botão que grava, e ele diz a ação e as teclas de agora.
law sk_teclas_gravam:
  {V.attrGet(V.attrsOf(S.skRecordNode("check", "Ação", "⌘K", False{})), "on:click") == Some{"Record"} : Maybe<&2, String>}

law sk_teclas_mostram_o_atalho:
  {V.textOf(first(V.kidsOf(S.skRecordNode("check", "Ação", "⌘K", False{})))) == "⌘K" : String}

law sk_teclas_dizem_acao_e_atalho:
  {V.attrGet(V.attrsOf(S.skRecordNode("check", "Ação", "⌘K", False{})), "aria-label") == Some{M.msg2("keys.changeAria", "action", "Ação", "shortcut", "⌘K")} : Maybe<&2, String>}

law sk_linha_key:
  {V.attrGet(V.attrsOf(S.skRowNode(editable(False{}), "")), "key") == Some{"check"} : Maybe<&2, String>}

law sk_linha_gravando:
  {V.attrGet(V.attrsOf(S.skRowNode(editable(False{}), "check")), "class") == Some{"keys-row recording"} : Maybe<&2, String>}

# A nota "fixo" só aparece ao focar a linha (#90), então a linha fixa precisa
# entrar na ordem de tabulação: ela não tem botão que a alcance.
law sk_linha_fixa_focavel:
  {V.attrGet(V.attrsOf(S.skRowNode(fixed(), "")), "tabindex") == Some{"0"} : Maybe<&2, String>}

law sk_reset_visivel:
  {V.attrGet(V.attrsOf(S.skResetNode("check", True{})), "hidden") == None{} : Maybe<&2, String>}

law sk_reset_escondido:
  {V.attrGet(V.attrsOf(S.skResetNode("check", False{})), "hidden") == Some{""} : Maybe<&2, String>}

law sk_fixo_tem_nota:
  {V.textOf(first(V.kidsOf(S.skNoteNode("")))) == M.msg("keys.fixed") : String}

law sk_secao_rotulada:
  {V.attrGet(V.attrsOf(S.skSectionNode(S.skSection("keys-group-0", "Estudar", [editable(False{})]), "")), "aria-labelledby") == Some{"keys-group-0"} : Maybe<&2, String>}

law sk_conflito_forca_erro:
  {V.attrGet(V.attrsOf(S.skStatusNode("Conflito", "info", True{})), "data-kind") == Some{"error"} : Maybe<&2, String>}

law sk_sem_override_desabilita:
  {V.attrGet(V.attrsOf(first(V.kidsOf(S.skFooterNode(False{})))), "disabled") == Some{""} : Maybe<&2, String>}

law sk_com_override_habilita:
  {V.attrGet(V.attrsOf(first(V.kidsOf(S.skFooterNode(True{})))), "disabled") == None{} : Maybe<&2, String>}

law sk_painel_comeca_nos_grupos:
  {V.attrGet(V.attrsOf(first(S.skPanelChildren(panel("", False{}, True{})))), "class") == Some{"keys-groups"} : Maybe<&2, String>}

law sk_painel_diz_o_estado_depois:
  {V.attrGet(V.attrsOf(second(S.skPanelChildren(panel("", False{}, True{})))), "id") == Some{"keys-status"} : Maybe<&2, String>}

law sk_rodape_so_tem_restaurar:
  {V.attrGet(V.attrsOf(second(V.kidsOf(S.skFooterNode(True{})))), "id") == None{} : Maybe<&2, String>}
