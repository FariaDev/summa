import Base
import ../msg.bend as M
import ../settingsview.bend as S
import ../view.bend as V

# ---------------------------------------------------------------------------
# Contrato das Configurações com seções na lateral (ticket #20, redesenho).
# Prefixo `settings_`.
#
# O que as leis fixam:
#   - as nove seções, na ordem do redesenho, e que a aba abre em Aparência;
#     seção desconhecida volta para ela;
#   - a lateral: um botão por seção, só a corrente com `aria-current`;
#   - pasta e matéria não mudam no meio de uma resposta: a mudança espera;
#   - a validação das matérias: linha em branco é ignorada, nome sem pasta é um
#     erro na pasta, nome repetido é um erro no nome;
#   - o aviso de erro é um `role="alert"` com o id que o campo aponta.
#
# As leis fecham em valores concretos: `String.trim`/`String.eq` de variável
# livre não reduzem, então cada caso é uma linha real de formulário.
# ---------------------------------------------------------------------------

def row(id: String, name: String, path: String) -> S.SettingsRow:
  S.SettingsRow{id, name, path}

# ---------- seções ----------

law settings_primeira_secao_e_aparencia:
  {S.firstSection() == "aparencia" : String}

law settings_nove_secoes_na_ordem_do_redesenho:
  {S.sectionIds() == ["aparencia", "materias", "tutor", "pdfs", "escrita", "leitura", "atalhos", "dados", "sobre"] : List<&2, String>}

law settings_rotulo_aparencia:
  {S.sectionLabel("aparencia") == M.msg("settings.sec.look") : String}

law settings_rotulo_materias:
  {S.sectionLabel("materias") == M.msg("settings.sec.courses") : String}

law settings_rotulo_tutor:
  {S.sectionLabel("tutor") == M.msg("settings.sec.tutor") : String}

law settings_rotulo_pdfs:
  {S.sectionLabel("pdfs") == M.msg("settings.sec.pdfs") : String}

law settings_rotulo_escrita:
  {S.sectionLabel("escrita") == M.msg("settings.sec.ink") : String}

law settings_rotulo_leitura:
  {S.sectionLabel("leitura") == M.msg("settings.sec.reading") : String}

law settings_rotulo_atalhos:
  {S.sectionLabel("atalhos") == M.msg("settings.sec.keys") : String}

law settings_rotulo_dados:
  {S.sectionLabel("dados") == M.msg("settings.sec.data") : String}

law settings_rotulo_sobre:
  {S.sectionLabel("sobre") == M.msg("settings.sec.about") : String}

# Seção que o núcleo não conhece vale a primeira: nunca uma aba sem painel.
law settings_secao_valida_fica:
  {S.activeSection("dados") == "dados" : String}

law settings_secao_desconhecida_vale_aparencia:
  {S.activeSection("layout") == "aparencia" : String}

law settings_secao_vazia_vale_aparencia:
  {S.activeSection("") == "aparencia" : String}

# ---------- lateral ----------

# Só a seção corrente leva `aria-current`.
law settings_nav_corrente_marcada:
  {V.attrGet(V.attrsOf(S.navButton("tutor", "tutor")), "aria-current") == Some{"page"} : Maybe<&2, String>}

law settings_nav_outra_nao_marcada:
  {V.attrGet(V.attrsOf(S.navButton("tutor", "pdfs")), "aria-current") == None{} : Maybe<&2, String>}

law settings_nav_botao_diz_a_secao:
  {V.attrGet(V.attrsOf(S.navButton("materias", "dados")), "data-sec") == Some{"dados"} : Maybe<&2, String>}

law settings_nav_botao_aponta_o_painel:
  {V.attrGet(V.attrsOf(S.navButton("materias", "dados")), "aria-controls") == Some{"settings-sec-dados"} : Maybe<&2, String>}

law settings_nav_botao_chama_handler:
  {V.attrGet(V.attrsOf(S.navButton("materias", "dados")), "on:click") == Some{"SelectSection"} : Maybe<&2, String>}

law settings_nav_botao_texto:
  {V.kidsOf(S.navButton("materias", "tutor")) == [V.viewText(M.msg("settings.sec.tutor"))] : List<&2, V.ViewNode>}

# A lateral inteira: nove botões, na ordem, com a corrente marcada.
law settings_nav_nove_botoes:
  {S.navChildren("pdfs") == [
    S.navButton("pdfs", "aparencia"),
    S.navButton("pdfs", "materias"),
    S.navButton("pdfs", "tutor"),
    S.navButton("pdfs", "pdfs"),
    S.navButton("pdfs", "escrita"),
    S.navButton("pdfs", "leitura"),
    S.navButton("pdfs", "atalhos"),
    S.navButton("pdfs", "dados"),
    S.navButton("pdfs", "sobre")
  ] : List<&2, V.ViewNode>}

# Seção desconhecida: a lateral marca Aparência.
law settings_nav_desconhecida_marca_aparencia:
  {S.navChildren("nada") == S.navChildren("aparencia") : List<&2, V.ViewNode>}

# ---------- guardar com o tutor respondendo (#42) ----------

law config_espera_respondendo:
  {S.saveBlocked(True{}, True{}) == True{} : Bool}

# Sem mudança pendente, nada espera, mesmo respondendo.
law config_sem_mudanca_nao_espera:
  for busy: Bool
  {S.saveBlocked(busy, False{}) == False{} : Bool}

# Tutor livre: nada espera.
law config_tutor_livre_nao_espera:
  for dirty: Bool
  {S.saveBlocked(False{}, dirty) == False{} : Bool}

law config_linha_diz_a_espera:
  {S.waitingHint(True{}, True{}) == M.msg("settings.hint.busy") : String}

law config_linha_calada_sem_espera:
  {S.waitingHint(False{}, True{}) == "" : String}

# ---------- validação das matérias ----------

law settings_sem_linhas_sem_erro:
  {S.settingsIssues(Nil{}) == Nil{} : List<&2, S.SettingsIssue>}

# Linha em branco (a que a lista vazia mostra) é ignorada, como sempre foi.
law settings_linha_em_branco_ignorada:
  {S.settingsIssues([row("", "", "")]) == Nil{} : List<&2, S.SettingsIssue>}

law settings_linha_so_espacos_ignorada:
  {S.settingsIssues([row("", "  ", "\t ")]) == Nil{} : List<&2, S.SettingsIssue>}

law settings_linha_completa_sem_erro:
  {S.settingsIssues([row("calc", "Cálculo", "/pdfs/calc")]) == Nil{} : List<&2, S.SettingsIssue>}

# Nome sem pasta deixa de ser descartado em silêncio: é um erro na pasta.
law settings_nome_sem_pasta_erra_na_pasta:
  {S.settingsIssues([row("", "Física", "")])
    == [S.SettingsIssue{"materias", 0n, "path", M.msg("settings.error.folder")}]
    : List<&2, S.SettingsIssue>}

# Pasta sem nome segue valendo: o nome cai para o último segmento da pasta.
law settings_pasta_sem_nome_vale:
  {S.settingsIssues([row("", "", "/pdfs/Fisica")]) == Nil{} : List<&2, S.SettingsIssue>}

# O erro cai na linha certa.
law settings_erro_na_segunda_linha:
  {S.settingsIssues([row("calc", "Cálculo", "/pdfs/calc"), row("", "Física", "")])
    == [S.SettingsIssue{"materias", 1n, "path", M.msg("settings.error.folder")}]
    : List<&2, S.SettingsIssue>}

# Nome repetido: a segunda linha leva o erro, no campo do nome.
law settings_nome_repetido_erra_no_nome:
  {S.settingsIssues([row("", "Cálculo", "/pdfs/a"), row("", "Cálculo", "/pdfs/b")])
    == [S.SettingsIssue{"materias", 1n, "name", M.msg("settings.error.duplicate")}]
    : List<&2, S.SettingsIssue>}

# O id guardado vence o nome: renomear uma matéria não a duplica.
law settings_id_guardado_nao_duplica:
  {S.settingsIssues([row("calc", "Cálculo I", "/pdfs/a"), row("calc2", "Cálculo", "/pdfs/b")])
    == Nil{} : List<&2, S.SettingsIssue>}

# Duas pastas com o mesmo último segmento e sem nome geram o mesmo id.
law settings_pasta_repetida_sem_nome_erra:
  {S.settingsIssues([row("", "", "/a/Fisica"), row("", "", "/b/Fisica")])
    == [S.SettingsIssue{"materias", 1n, "name", M.msg("settings.error.duplicate")}]
    : List<&2, S.SettingsIssue>}

# Uma linha dá no máximo um erro, e a linha com erro de pasta não entra na
# conta dos repetidos.
law settings_linha_sem_pasta_nao_acusa_a_seguinte:
  {S.settingsIssues([row("", "Física", ""), row("", "Física", "/pdfs/f")])
    == [S.SettingsIssue{"materias", 0n, "path", M.msg("settings.error.folder")}]
    : List<&2, S.SettingsIssue>}

law settings_dois_erros_na_ordem_das_linhas:
  {S.settingsIssues([row("", "A", ""), row("", "B", "/b"), row("", "B", "/c"), row("", "C", "")])
    == [
      S.SettingsIssue{"materias", 0n, "path", M.msg("settings.error.folder")},
      S.SettingsIssue{"materias", 2n, "name", M.msg("settings.error.duplicate")},
      S.SettingsIssue{"materias", 3n, "path", M.msg("settings.error.folder")}
    ] : List<&2, S.SettingsIssue>}

# ---------- para onde o diálogo leva ----------

law settings_sem_erro_nao_leva_a_lugar_nenhum:
  {S.issueSection(Nil{}) == "" : String}

law settings_erro_leva_a_secao_do_erro:
  {S.issueSection(S.settingsIssues([row("", "Física", "")])) == "materias" : String}

# ---------- aviso ao lado do campo ----------

law settings_aviso_tem_role_alert:
  {V.attrGet(V.attrsOf(S.errorNode("row-0-path", "Falta a pasta.")), "role") == Some{"alert"} : Maybe<&2, String>}

law settings_aviso_tem_o_id_que_o_campo_aponta:
  {V.attrGet(V.attrsOf(S.errorNode("row-0-path", "Falta a pasta.")), "id") == Some{"settings-error-row-0-path"} : Maybe<&2, String>}

law settings_aviso_diz_a_mensagem:
  {V.kidsOf(S.errorNode("row-0-path", "Falta a pasta.")) == [V.viewText("Falta a pasta.")] : List<&2, V.ViewNode>}
