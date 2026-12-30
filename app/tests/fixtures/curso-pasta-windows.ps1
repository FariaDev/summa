param([int]$AppPid, [string]$Marcador, [string]$Pasta)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$root = [Windows.Automation.AutomationElement]::RootElement
$scope = [Windows.Automation.TreeScope]::Descendants
$pc = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ProcessIdProperty),$AppPid
$limite = (Get-Date).AddSeconds(40)
do {
  if (-not (Get-Process -Id $AppPid -ErrorAction SilentlyContinue)) { throw 'Summa encerrou antes do clique' }
  try {
    $win = $root.FindFirst([Windows.Automation.TreeScope]::Children,$pc)
    if ($win) {
      $nodes = $win.FindAll($scope,[Windows.Automation.Condition]::TrueCondition)
      $curso = $nodes | Where-Object { $_.Current.Name -like "*$Marcador*" } | Select-Object -First 1
      $botao = $nodes | Where-Object { $_.Current.Name -match '^(Abrir pasta|Open folder)$' -and
        $_.Current.ControlType -eq [Windows.Automation.ControlType]::Button } | Select-Object -First 1
      if ($curso -and $botao) {
        "Clique: $($botao.Current.Name)"
        $botao.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
        break
      }
    }
  } catch [Windows.Automation.ElementNotAvailableException] {}
  Start-Sleep -Milliseconds 250
} while ((Get-Date) -lt $limite)
if (-not ($curso -and $botao)) { throw 'Botao Abrir pasta nao encontrado na materia sintetica' }

$shell = New-Object -ComObject Shell.Application
for ($i=0; $i -lt 40; $i++) {
  if (-not (Get-Process -Id $AppPid -ErrorAction SilentlyContinue)) { throw 'Summa encerrou apos o clique' }
  foreach ($janela in $shell.Windows()) {
    $local = $janela.LocationURL
    if ($local -and ([Uri]$local).IsFile -and ([Uri]$local).LocalPath -eq $Pasta) {
      'Explorer abriu a pasta sintetica'
      exit 0
    }
  }
  Start-Sleep -Milliseconds 250
}
throw 'Explorer nao abriu a pasta sintetica'
