import Base
import ../view.bend as V
import ../auxview.bend as A
import ../msg.bend as M

# ---------------------------------------------------------------------------
# Contrato dos controles auxiliares da Mesa (densidade, dica e avisos).
#
# Cenários concretos, no espírito de `laws/statusview.bend`: `String.eq` não
# reduz genericamente em string livre, então as leis fixam as entradas
# (literais) e o checker normaliza os dois lados. As leis de nó comparam a
# árvore inteira, como `sessionOptions`/`ctxMeter` fazem lá.
# ---------------------------------------------------------------------------

# ---------- densidade ----------

law aux_density_valor_vazio:
  {A.densityValue("") == "padrao" : String}

law aux_density_valor_desconhecido:
  {A.densityValue("outro") == "padrao" : String}

law aux_density_valor_compacta:
  {A.densityValue("compacta") == "compacta" : String}

law aux_density_denso:
  {A.densityDense("compacta") == True{} : Bool}

law aux_density_padrao:
  {A.densityDense("padrao") == False{} : Bool}

# A marcação da faixa (id, papel, opções, tag da linha) é contrato de JS
# (`desk/tests/auxview.test.mjs`), não lei: repete só a árvore (ADR 0003).
law aux_density_campos:
  {List.length(&2, V.ViewNode, A.densityFields("padrao")) == 2n : Nat}

# ---------- balão de dica ----------

law aux_tip_classes:
  {V.classValue(A.tooltipClasses(False{})) == "tip" : String}

law aux_tip_classes_abaixo:
  {V.classValue(A.tooltipClasses(True{})) == "tip below" : String}

law aux_tip_aberto:
  {A.tooltipView(True{}, "dica", False{}) == V.viewEl("div", [V.attrClass("tip")], [V.viewText("dica")]) : V.ViewNode}

law aux_tip_aberto_sem_hidden:
  {V.attrGet(V.attrsOf(A.tooltipView(True{}, "dica", False{})), "hidden") == None{} : Maybe<&2, String>}

law aux_tip_fechado:
  {V.attrGet(V.attrsOf(A.tooltipView(False{}, "dica", False{})), "hidden") == Some{""} : Maybe<&2, String>}

law aux_tip_abaixo:
  {V.attrGet(V.attrsOf(A.tooltipView(True{}, "dica", True{})), "class") == Some{"tip below"} : Maybe<&2, String>}

law aux_tip_texto:
  {V.kidsOf(A.tooltipView(True{}, "dica", False{})) == [V.viewText("dica")] : List<&2, V.ViewNode>}

# ---------- avisos de conclusão ----------
