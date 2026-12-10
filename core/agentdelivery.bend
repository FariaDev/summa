import Base

# ---------------------------------------------------------------------------
# Entrega de mensagem do motor: aceite, recusa e incerteza — e quando a fila
# pode andar. O host entrega os fatos; o núcleo decide o estado.
#
# Escopo: o núcleo NÃO observa I/O e não prova transporte. `outcome` recebe o
# veredito já medido pelo host:
#   - `accepted`: aceite comprovado (evidência nativa de init/aceite);
#   - `mayHaveSent`: a escrita/transmissão pode ter chegado sem confirmação.
# Fim de texto, `message_end` e mensagem renderizada NÃO são aceite — render é
# exibição, não liquidação. Sem dedupe nativo prometido pela porta, uma
# entrega incerta nunca é reenviada sozinha e segura a fila até conferência.
#
# `mayRetry` só em recusa comprovada; `mayAdvanceQueue` exige tudo livre
# (sem execução, permissão pendente, incerteza ou cancelamento); `canBegin`
# exige ocioso e sem incerteza. O host aplica; a decisão é a mesma nos dois.
# ---------------------------------------------------------------------------

# Veredito da entrega. `Accepted` domina `mayHaveSent` (aceite comprovado não
# vira incerto); sem aceite, `mayHaveSent` distingue incerto de recusa.
type DeliveryOutcome is Data:
  DeliveryOutcome.Accepted{}
  DeliveryOutcome.Refused{}
  DeliveryOutcome.Uncertain{}

def outcome(accepted: Bool, mayHaveSent: Bool) -> DeliveryOutcome:
  match accepted:
    case True{}:
      DeliveryOutcome.Accepted{}
    case False{}:
      match mayHaveSent:
        case True{}:
          DeliveryOutcome.Uncertain{}
        case False{}:
          DeliveryOutcome.Refused{}

# Reenviar: só a recusa comprovada. Incerto segura para conferência; aceito
# não se repete.
def mayRetry(state: DeliveryOutcome) -> Bool:
  match state:
    case DeliveryOutcome.Refused{}:
      True{}
    case DeliveryOutcome.Accepted{}:
      False{}
    case DeliveryOutcome.Uncertain{}:
      False{}

# A fila avança só com tudo livre: sem execução, sem permissão pendente, sem
# entrega incerta e sem cancelamento em confirmação.
def mayAdvanceQueue(
  busy: Bool, permissionPending: Bool, uncertain: Bool, cancelled: Bool
) -> Bool:
  Bool.and(
    Bool.not(busy),
    Bool.and(
      Bool.not(permissionPending),
      Bool.and(Bool.not(uncertain), Bool.not(cancelled))
    )
  )

# Começar um envio novo (independente da fila): ocioso e sem incerteza.
def canBegin(busy: Bool, uncertain: Bool) -> Bool:
  Bool.and(Bool.not(busy), Bool.not(uncertain))

# Um patch de entrega não pode redirecionar uma conversa a outra sessão nativa.
# Forma UUID e I/O ficam no host; igualdade da identidade fica no núcleo.
def sameNativeIdentity(existing: String, requested: String) -> Bool:
  String.eq(existing, requested)

# Um controle não pode mudar configuração enquanto envio, turno, diálogo ou
# entrega incerta ainda pertencem à configuração atual.
def canChangeControls(busy: Bool, hasTurn: Bool, permissionPending: Bool, uncertain: Bool) -> Bool:
  Bool.and(canBegin(busy, uncertain), Bool.and(Bool.not(hasTurn), Bool.not(permissionPending)))

# Reabertura depois de queda (#904): a pendente do arquivo do turno já foi
# levada pela gravação completa ou ainda não? O host mede os fatos — as duas
# entregas existem (`identityKnown`), são a mesma (`sameDelivery`), a do
# descritor é terminal (`terminal`: settled/refused) e o conteúdo casa
# (`contentMatches`). Mesma entrega terminal descarta sem exigir o conteúdo
# (a resposta entrou depois da fala, e a imagem pode mudar de forma no
# descritor); entrega diferente nunca descarta — pergunta repetida de propósito
# é outra fala. Sem identidade conhecida, só o conteúdo decide.
def pendingRecorded(identityKnown: Bool, sameDelivery: Bool, terminal: Bool, contentMatches: Bool) -> Bool:
  match identityKnown:
    case False{}:
      contentMatches
    case True{}:
      match sameDelivery:
        case False{}:
          False{}
        case True{}:
          match terminal:
            case True{}:
              True{}
            case False{}:
              contentMatches

# Steer (#57): a mensagem nova interrompe o turno do motor e é tratada agora.
# Só existe com um TURNO em voo; um envio nosso ainda sem veredito, uma troca
# de controles ou uma entrega incerta fecham a porta (a incerta nunca é
# reenviada sozinha). Sem turno, o envio é normal e passa por `canBegin`.
def canSteer(turnInFlight: Bool, sending: Bool, configuring: Bool, uncertain: Bool) -> Bool:
  Bool.and(turnInFlight, Bool.and(Bool.not(sending), Bool.and(Bool.not(configuring), Bool.not(uncertain))))
