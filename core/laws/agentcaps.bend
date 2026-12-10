import Base
import ../agentcaps.bend as A

# ---------------------------------------------------------------------------
# Contrato das capacidades do motor (prefixo `caps_`). Cenários concretos: o
# host escolhe `opencodeCaps` pelo motor da conversa (e `unknownCaps` para o
# resto) e consulta `canSteer`/`canSend`/`controlVisible`.
#
# O que não saiu (e por quê): uma lei genérica "toda capacidade fora de
# imagens/permissões é false" não reduz por igualdade de lista/Data; as leis
# listam cada controle que a UI consulta. Nada aqui prova processo, login ou
# transporte — só a decisão sobre os fatos.
# ---------------------------------------------------------------------------

# ---------- OpenCode (#57) ----------

law caps_opencode_estrutural:
  {A.opencodeCaps() == A.Caps{
    True{}, True{}, True{}, True{}, False{}, False{}, False{},
    True{}, True{}, True{}, True{}, True{}
  } : A.Caps}

law caps_opencode_catalogo_ausente:
  {A.opencodeControlCaps(False{}, True{}) == A.opencodeCaps() : A.Caps}

law caps_opencode_catalogo_modelo:
  {A.controlVisible(A.opencodeControlCaps(True{}, False{}), A.ControlModelSelection{}) == True{} : Bool}

law caps_opencode_esforco_sem_metadado:
  {A.controlVisible(A.opencodeControlCaps(True{}, False{}), A.ControlEffort{}) == False{} : Bool}

law caps_opencode_esforco_com_metadado:
  {A.controlVisible(A.opencodeControlCaps(True{}, True{}), A.ControlEffort{}) == True{} : Bool}

law caps_opencode_modelo_sem_catalogo:
  {A.controlVisible(A.opencodeCaps(), A.ControlModelSelection{}) == False{} : Bool}

# Rascunho de revisão no OpenCode (#93): consulta temporária, sem MCP e sem
# ferramenta; visível com e sem catálogo de modelos.
law caps_opencode_rascunho:
  {A.controlVisible(A.opencodeControlCaps(True{}, True{}), A.ControlReviewDraft{}) == True{} : Bool}

# Ferramentas e medidor não dependem do catálogo de modelos.
law caps_opencode_comandos_catalogo:
  {A.controlVisible(A.opencodeControlCaps(True{}, False{}), A.ControlCommands{}) == True{} : Bool}

law caps_opencode_geogebra_catalogo:
  {A.controlVisible(A.opencodeControlCaps(True{}, False{}), A.ControlGeogebra{}) == True{} : Bool}

law caps_opencode_quiz_catalogo:
  {A.controlVisible(A.opencodeControlCaps(True{}, False{}), A.ControlQuiz{}) == True{} : Bool}

law caps_opencode_contexto_catalogo:
  {A.controlVisible(A.opencodeControlCaps(True{}, False{}), A.ControlContextUsage{}) == True{} : Bool}

law caps_opencode_compacto_catalogo:
  {A.controlVisible(A.opencodeControlCaps(True{}, False{}), A.ControlCompact{}) == True{} : Bool}

law caps_steer_opencode_ocupado:
  {A.canSteer(A.opencodeCaps(), True{}) == True{} : Bool}

law caps_steer_opencode_livre:
  {A.canSteer(A.opencodeCaps(), False{}) == False{} : Bool}

law caps_send_opencode_ocupado_imagem:
  {A.canSend(A.opencodeCaps(), True{}, True{}) == True{} : Bool}

# ---------- motor desconhecido ----------

# Fora dos motores conhecidos, nada vaza: nem envio com imagem, nem steer.
law caps_desconhecido_fechado:
  {A.unknownCaps() == A.Caps{
    False{}, False{}, False{}, False{}, False{}, False{}, False{},
    False{}, False{}, False{}, False{}, False{}
  } : A.Caps}

law caps_send_desconhecido_imagem:
  {A.canSend(A.unknownCaps(), False{}, True{}) == False{} : Bool}

law caps_steer_desconhecido_ocupado:
  {A.canSteer(A.unknownCaps(), True{}) == False{} : Bool}
