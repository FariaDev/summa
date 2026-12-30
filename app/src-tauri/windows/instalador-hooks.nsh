; Hook do instalador NSIS do Tauri (bundle.windows.nsis.installerHooks):
; depois que o instalador cria os atalhos, troca o AppUserModelID deles
; (o bundle identifier) pelo WINDOWS_APP_ID da fiel 1.5.3, rodando o
; script que viaja como recurso do bundle (resources\ na pasta instalada).
; O marcador via FileWrite diz se o hook rodou; a saída do script vai
; para o mesmo log. Nada de aspas escapadas com \": em NSIS o escape é
; $\" e a string de comando aqui é simples demais para precisar dele.
; `nsExec` (plugin que vem com o NSIS) roda sem abrir a janela preta do
; cmd; o código de saída fica na pilha e sai no `Pop`.
!macro NSIS_HOOK_POSTINSTALL
  FileOpen $0 "$INSTDIR\definir-aumid.log" w
  FileWrite $0 "hook-iniciou$\r$\n"
  FileClose $0
  nsExec::Exec 'cmd.exe /c powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\definir-aumid-atalho.ps1" >> "$INSTDIR\definir-aumid.log" 2>&1'
  Pop $0
!macroend
