import Base
import fold.bend as F

# ---------------------------------------------------------------------------
# Cartões `quiz` e `perguntar` da Mesa (#92): o estado que NÃO pode quebrar.
#
# A ferramenta mostra o cartão e volta NA HORA; o aluno responde no ritmo dele
# e a Mesa envia o resultado ao tutor numa mensagem nova. Três garantias são de
# domínio e moram aqui:
#
#   - um cartão só é válido com alternativas não vazias e distintas nas
#     duas faces — o rótulo que o aluno lê e o valor que a Mesa cobra — e
#     com a resposta certa entre elas (`cartaoValidoComRotulos`);
#     alternativa vazia ou repetida iria ambígua para o
#     Caderno (#534) ou cobraria escolher entre gêmeas (#658/#661). A dobra
#     de caixa é Unicode e mora no host: rótulo, valor e certa chegam como
#     chave da alternativa (NFC exata para símbolo curto, dobrada para texto
#     longo) — o `to_lower` do Base, só ASCII, não enxerga essa fronteira,
#     então aqui as duas listas comparam exatas, sobre a chave;
#   - a resposta certa (e a explicação, que a revela) só aparece DEPOIS da
#     resposta do aluno (`revealAllowed`);
#   - o resultado é enviado NO MÁXIMO uma vez: `concludeCard` reserva o envio
#     (`Sending`); `confirmSend` fecha; `abortSend` só volta para `NotSent`
#     quando o host PROVOU que nada saiu; reserva ou envio confirmado nunca
#     reabrem (`Already`).
#
# O host guarda o cartão, mede o acerto e faz o I/O; aqui ficam só as decisões.
# ---------------------------------------------------------------------------

def textoIgual(+a: String, +b: String) -> Bool:
  String.eq(String.to_lower(a), String.to_lower(b))

def alternativaRepetida(+x: String, xs: List<&2, String>) -> Bool:
  match xs:
    case Nil{}:
      False{}
    case Con{h, t}:
      Bool.or(textoIgual(x, h), alternativaRepetida(x, t))

def alternativasValidas(xs: List<&2, String>) -> Bool:
  match xs:
    case Nil{}:
      True{}
    case Con{+h, +t}:
      Bool.and(
        Bool.not(F.soBrancos(h)),
        Bool.and(Bool.not(alternativaRepetida(h, t)), alternativasValidas(t))
      )

# Cartão ambíguo nunca vira cartão: alternativa vazia, repetida ou resposta
# certa fora das opções vai parar no Caderno sem servir para revisão (#534).
def cartaoValido(+opcoes: List<&2, String>, +certa: String) -> Bool:
  Bool.and(alternativasValidas(opcoes), alternativaRepetida(certa, opcoes))

def alternativaExataRepetida(+x: String, xs: List<&2, String>) -> Bool:
  match xs:
    case Nil{}:
      False{}
    case Con{h, t}:
      Bool.or(String.eq(x, h), alternativaExataRepetida(x, t))

def alternativasExatasValidas(xs: List<&2, String>) -> Bool:
  match xs:
    case Nil{}:
      True{}
    case Con{+h, +t}:
      Bool.and(
        Bool.not(F.soBrancos(h)),
        Bool.and(Bool.not(alternativaExataRepetida(h, t)), alternativasExatasValidas(t))
      )

def mesmoComprimento(xs: List<&2, String>, ys: List<&2, String>) -> Bool:
  match xs ys:
    case Nil{} Nil{}:
      True{}
    case Con{_, t} Con{_, fs}:
      mesmoComprimento(t, fs)
    case _ _:
      False{}

# Cartão ambíguo nunca vira cartão: rótulo vazio ou repetido, valor vazio ou
# repetido, listas de tamanhos diferentes ou resposta certa fora das opções
# param aqui (#658/#661). As duas listas vêm do host como chave única da
# alternativa (rótulo, valor e certa, na ordem das opções): NFC exata para
# símbolo curto (≤3 grafemas: `x`/`X`, `ΔH`/`δh`, `mL`/`ML` são alternativas
# legítimas, a caixa é o significado — e a correção também é exata: quem
# marcou `X` não acertou `x`) e dobrada para texto longo (`Água`/`água` é
# gêmea). Aqui as duas listas comparam exatas, sobre a chave; o aluno lê o
# rótulo, então gêmea no rótulo cobra escolher a certa entre iguais mesmo
# com valores distintos, e gêmea no valor cobra pelo mesmo motivo quando o
# valor é o próprio texto da alternativa.
def cartaoValidoComRotulos(
  +rotulos: List<&2, String>, +valores: List<&2, String>, +certa: String
) -> Bool:
  Bool.and(
    mesmoComprimento(rotulos, valores),
    Bool.and(
      alternativasExatasValidas(rotulos),
      Bool.and(alternativasExatasValidas(valores), alternativaExataRepetida(certa, valores))
    )
  )

type SendState is Data:
  SendState.NotSent{}
  SendState.Sending{}
  SendState.Sent{}

type Card is Data:
  Card{
    answered: Bool,
    correct: Bool,
    dismissed: Bool,
    send: SendState,
    choice: String
  }

type ConcludeResult is Data:
  Conclude.Start{card: Card}
  Conclude.NeedsAnswer{}
  Conclude.Dismissed{}
  Conclude.Already{}

def newCard() -> Card:
  Card{False{}, False{}, False{}, SendState.NotSent{}, ""}

# ---------- leitura ----------

def sendIsSent(send: SendState) -> Bool:
  match send:
    case SendState.Sent{}:
      True{}
    case SendState.Sending{}:
      True{}
    case SendState.NotSent{}:
      False{}

def revealAllowed(card: Card) -> Bool:
  match card:
    case Card{answered, _, _, _, _}:
      answered

def isSent(card: Card) -> Bool:
  match card:
    case Card{_, _, _, send, _}:
      sendIsSent(send)

def sendNameOf(send: SendState) -> String:
  match send:
    case SendState.NotSent{}:
      "notSent"
    case SendState.Sending{}:
      "sending"
    case SendState.Sent{}:
      "sent"

def sendName(card: Card) -> String:
  match card:
    case Card{_, _, _, send, _}:
      sendNameOf(send)

# ---------- resposta ----------

def answerBySend(
  send: SendState, answered: Bool, correctOld: Bool, dismissed: Bool, choiceOld: String,
  +choice: String, +correct: Bool
) -> Card:
  match send:
    case SendState.Sent{}:
      Card{answered, correctOld, dismissed, SendState.Sent{}, choiceOld}
    case SendState.Sending{}:
      Card{answered, correctOld, dismissed, SendState.Sending{}, choiceOld}
    case SendState.NotSent{}:
      match answered:
        case True{}:
          Card{True{}, correctOld, dismissed, SendState.NotSent{}, choiceOld}
        case False{}:
          Card{True{}, correct, dismissed, SendState.NotSent{}, choice}

# Responder uma vez. Cartão já reservado/enviado não muda mais: a resposta vira
# prova do que o tutor recebeu.
def answerCard(card: Card, +choice: String, +correct: Bool) -> Card:
  match card:
    case Card{answered, correctOld, dismissed, send, choiceOld}:
      answerBySend(send, answered, correctOld, dismissed, choiceOld, choice, correct)

# ---------- envio ----------

def concludeIfFree(
  correct: Bool, choice: String, dismissed: Bool, answered: Bool
) -> ConcludeResult:
  match dismissed:
    case True{}:
      Conclude.Dismissed{}
    case False{}:
      match answered:
        case False{}:
          Conclude.NeedsAnswer{}
        case True{}:
          Conclude.Start{Card{True{}, correct, False{}, SendState.Sending{}, choice}}

def concludeBySend(
  send: SendState, correct: Bool, choice: String, dismissed: Bool, answered: Bool
) -> ConcludeResult:
  match send:
    case SendState.Sent{}:
      Conclude.Already{}
    case SendState.Sending{}:
      Conclude.Already{}
    case SendState.NotSent{}:
      concludeIfFree(correct, choice, dismissed, answered)

def concludeCard(card: Card) -> ConcludeResult:
  match card:
    case Card{answered, correct, dismissed, send, choice}:
      concludeBySend(send, correct, choice, dismissed, answered)

def confirmBySend(send: SendState, answered: Bool, correct: Bool, dismissed: Bool, choice: String) -> Card:
  match send:
    case SendState.Sending{}:
      Card{answered, correct, dismissed, SendState.Sent{}, choice}
    case SendState.Sent{}:
      Card{answered, correct, dismissed, SendState.Sent{}, choice}
    case SendState.NotSent{}:
      Card{answered, correct, dismissed, SendState.NotSent{}, choice}

def confirmSend(card: Card) -> Card:
  match card:
    case Card{answered, correct, dismissed, send, choice}:
      confirmBySend(send, answered, correct, dismissed, choice)

def abortIfProven(answered: Bool, correct: Bool, dismissed: Bool, choice: String, provenNotSent: Bool) -> Card:
  match provenNotSent:
    case True{}:
      Card{answered, correct, dismissed, SendState.NotSent{}, choice}
    case False{}:
      Card{answered, correct, dismissed, SendState.Sending{}, choice}

def abortBySend(
  send: SendState, answered: Bool, correct: Bool, dismissed: Bool, choice: String, provenNotSent: Bool
) -> Card:
  match send:
    case SendState.Sending{}:
      abortIfProven(answered, correct, dismissed, choice, provenNotSent)
    case SendState.Sent{}:
      Card{answered, correct, dismissed, SendState.Sent{}, choice}
    case SendState.NotSent{}:
      Card{answered, correct, dismissed, SendState.NotSent{}, choice}

# Recusa comprovada (nada saiu) devolve a reserva; incerteza mantém `Sending`
# (nunca reenvia sozinho).
def abortSend(card: Card, provenNotSent: Bool) -> Card:
  match card:
    case Card{answered, correct, dismissed, send, choice}:
      abortBySend(send, answered, correct, dismissed, choice, provenNotSent)

# ---------- dispensar ----------

def dismissCard(card: Card) -> Card:
  match card:
    case Card{answered, correct, dismissed, send, choice}:
      Card{answered, correct, True{}, send, choice}
