import Base
import ../laws/agentdelivery.bend as Laws
import ../agentdelivery.bend as D

# Provas das leis da entrega do motor. Aceitador: `bend proofs/agentdelivery.bend`.

# ---------- veredito ----------

def Laws.agentdelivery_aceite_domina():
  {==}

def Laws.agentdelivery_aceite_sem_envio():
  {==}

def Laws.agentdelivery_incerto():
  {==}

def Laws.agentdelivery_recusa():
  {==}

# ---------- reenvio ----------

def Laws.agentdelivery_retry_recusa():
  {==}

def Laws.agentdelivery_retry_incerto():
  {==}

def Laws.agentdelivery_retry_aceito():
  {==}

def Laws.agentdelivery_retry_so_sem_aceite_nem_envio(accepted, mayHaveSent):
  match accepted:
    case True{}:
      {==}
    case False{}:
      match mayHaveSent:
        case True{}:
          {==}
        case False{}:
          {==}

# ---------- fila ----------

def Laws.agentdelivery_fila_livre():
  {==}

def Laws.agentdelivery_fila_ocupada():
  {==}

def Laws.agentdelivery_fila_permissao():
  {==}

def Laws.agentdelivery_fila_incerta():
  {==}

def Laws.agentdelivery_fila_cancelada():
  {==}

def Laws.agentdelivery_fila_parada_total():
  {==}

# ---------- começar ----------

def Laws.agentdelivery_comecar_livre():
  {==}

def Laws.agentdelivery_comecar_ocupado():
  {==}

def Laws.agentdelivery_comecar_incerto():
  {==}

def Laws.agentdelivery_identidade_preservada():
  {==}

def Laws.agentdelivery_identidade_nao_redireciona():
  {==}

def Laws.agentdelivery_controle_livre():
  {==}

def Laws.agentdelivery_controle_envio():
  {==}

def Laws.agentdelivery_controle_turno():
  {==}

def Laws.agentdelivery_controle_permissao():
  {==}

def Laws.agentdelivery_controle_incerto():
  {==}

# ---------- steer (#57) ----------

def Laws.agentdelivery_steer_turno_livre():
  {==}

def Laws.agentdelivery_steer_sem_turno():
  {==}

def Laws.agentdelivery_steer_enviando():
  {==}

def Laws.agentdelivery_steer_configurando():
  {==}

def Laws.agentdelivery_steer_incerto():
  {==}

# ---------- reabertura depois de queda (#904) ----------

def Laws.agentdelivery_pending_settled_same():
  {==}

def Laws.agentdelivery_pending_accepted_same_matches():
  {==}

def Laws.agentdelivery_pending_accepted_same_new():
  {==}

def Laws.agentdelivery_pending_other_delivery_matches():
  {==}

def Laws.agentdelivery_pending_other_delivery_new():
  {==}

def Laws.agentdelivery_pending_unknown_matches():
  {==}

def Laws.agentdelivery_pending_unknown_terminal_new():
  {==}
