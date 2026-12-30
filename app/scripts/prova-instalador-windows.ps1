# Ajudante do prova-instalador-windows.mjs: um comando por linha (TAB),
# responde "ok<TAB>resultado" ou "erro<TAB>mensagem <HRESULT>".
# Comandos: aumid <atalho.lnk> | diag <atalho.lnk> | autoteste |
#           toast <aumid> <titulo> <corpo> | sessao | janela <pid>
# O IPropertyStore é chamado com buffers crus (IntPtr): passar struct
# PROPERTYKEY/PROPVARIANT por ref/out truncou o fmtid (Data1-3 zerados,
# vt sempre 0) nas runs 49619240864/49622425191, mesmo espelhando o
# interop da fiel. Buffer de 20 bytes (Guid+pid) e PROPVARIANT de 16
# (vt em 0, ponteiro em 8) montados à mão não dependem disso.
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type @'
using System;
using System.Runtime.InteropServices;

[ComImport, Guid("00021401-0000-0000-C000-000000000046")]
public class ShellLink { }

[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
public interface IShellLinkW {
  void GetPath(IntPtr pszFile, int cchMaxPath, IntPtr pfd, uint fFlags);
  void GetIDList(out IntPtr ppidl);
  void SetIDList(IntPtr pidl);
  void GetDescription(IntPtr pszName, int cchMaxName);
  void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
  void GetWorkingDirectory(IntPtr pszDir, int cchMaxPath);
  void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
  void GetArguments(IntPtr pszArgs, int cchMaxPath);
  void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
  void GetHotkey(out short pwHotkey);
  void SetHotkey(short wHotkey);
  void GetShowCmd(out int piShowCmd);
  void SetShowCmd(int iShowCmd);
  void GetIconLocation(IntPtr pszIconPath, int cchIconPath, out int piIcon);
  void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
  void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, int dwReserved);
  void Resolve(IntPtr hwnd, uint fFlags);
  void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
}

[ComImport, Guid("0000010b-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPersistFile {
  void GetClassID(out Guid pClassID);
  [PreserveSig] int IsDirty();
  void Load([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, uint dwMode);
  void Save([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, [MarshalAs(UnmanagedType.Bool)] bool fRemember);
  void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string pszFileName);
  void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string ppszFileName);
}

[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPropertyStore {
  void GetCount(out uint cProps);
  void GetAt(uint iProp, IntPtr pkey);
  void GetValue(IntPtr key, IntPtr pv);
  void SetValue(IntPtr key, IntPtr pv);
  void Commit();
}

public static class LojaAtalho {
  [DllImport("ole32.dll")] static extern int PropVariantClear(IntPtr pv);

  static IntPtr BufferChave(Guid fmtid, uint pid) {
    var bytes = new byte[20];
    Array.Copy(fmtid.ToByteArray(), bytes, 16);
    Array.Copy(BitConverter.GetBytes(pid), 0, bytes, 16, 4);
    var buffer = Marshal.AllocHGlobal(20);
    Marshal.Copy(bytes, 0, buffer, 20);
    return buffer;
  }

  static IntPtr BufferPvVazio() {
    var buffer = Marshal.AllocHGlobal(16);
    Marshal.Copy(new byte[16], 0, buffer, 16);
    return buffer;
  }

  static IPropertyStore Abrir(string caminho, uint modo, out IPersistFile file) {
    var link = (IShellLinkW)new ShellLink();
    file = (IPersistFile)link;
    file.Load(caminho, modo);
    return (IPropertyStore)link;
  }

  static string TextoDoPv(IntPtr pv, out short vt) {
    vt = Marshal.ReadInt16(pv, 0);
    if (vt != 31 && vt != 8) return "";
    return Marshal.PtrToStringUni(Marshal.ReadIntPtr(pv, 8));
  }

  // System.AppUserModel.ID (9F4C2855-..., pid 5) do atalho; "" se ausente.
  // O template NSIS do Tauri grava VT_BSTR (8) e o MSI grava VT_LPWSTR (31).
  public static string Ler(string caminho) {
    IPersistFile file;
    var store = Abrir(caminho, 0, out file);
    var chave = BufferChave(new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), 5);
    var pv = BufferPvVazio();
    try {
      store.GetValue(chave, pv);
      short vt;
      string texto = TextoDoPv(pv, out vt);
      PropVariantClear(pv);
      return texto;
    } finally {
      Marshal.FreeHGlobal(chave);
      Marshal.FreeHGlobal(pv);
    }
  }

  // Grava o AUMID no atalho (mesma operação do script do instalador).
  public static void Definir(string caminho, string appId) {
    IPersistFile file;
    var store = Abrir(caminho, 2, out file);
    var chave = BufferChave(new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), 5);
    var pv = BufferPvVazio();
    try {
      Marshal.WriteInt16(pv, 0, 31);
      Marshal.WriteIntPtr(pv, 8, Marshal.StringToCoTaskMemUni(appId));
      store.SetValue(chave, pv);
      store.Commit();
      PropVariantClear(pv);
    } finally {
      Marshal.FreeHGlobal(chave);
      Marshal.FreeHGlobal(pv);
    }
    file.Save(caminho, true);
  }

  // Despejo do IPropertyStore: props=N e cada chave com vt/valor.
  public static string Diagnostico(string caminho) {
    IPersistFile file;
    var store = Abrir(caminho, 0, out file);
    uint total;
    store.GetCount(out total);
    var chave = Marshal.AllocHGlobal(20);
    var pv = BufferPvVazio();
    var partes = new System.Collections.Generic.List<string>();
    partes.Add("props=" + total);
    try {
      uint limite = total < 16 ? total : 16;
      for (uint i = 0; i < limite; i++) {
        store.GetAt(i, chave);
        var bytes = new byte[20];
        Marshal.Copy(chave, bytes, 0, 20);
        var fmtid = new Guid(new byte[] {
          bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
          bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15] });
        uint pid = BitConverter.ToUInt32(bytes, 16);
        store.GetValue(chave, pv);
        short vt;
        string texto = TextoDoPv(pv, out vt);
        PropVariantClear(pv);
        partes.Add(fmtid.ToString("B") + "/" + pid + " vt=" + vt + " '" + texto + "'");
      }
    } finally {
      Marshal.FreeHGlobal(chave);
      Marshal.FreeHGlobal(pv);
    }
    return string.Join(" ", partes);
  }
}
'@
function Comando-Toast([string]$aumid, [string]$titulo, [string]$corpo) {
  $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
  $xmlTxt = "<toast><visual><binding template=""ToastText02""><text id=""1"">$titulo</text><text id=""2"">$corpo</text></binding></visual></toast>"
  $xml = [Windows.Data.Xml.Dom.XmlDocument]::new()
  $xml.LoadXml($xmlTxt)
  $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
  $notificador = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($aumid)
  $notificador.Show($toast)
  return "aceito"
}
function Comando-MsiCa([string]$caminhoMsi) {
  $installer = New-Object -ComObject WindowsInstaller.Installer
  $db = $installer.OpenDatabase($caminhoMsi, 0)
  $saida = @()
  $consultas = @(
    "SELECT ``Action``, ``Target`` FROM ``CustomAction`` WHERE ``Action`` LIKE '%Aumid%'",
    "SELECT ``Action``, ``Condition`` FROM ``InstallExecuteSequence`` WHERE ``Action`` LIKE '%Aumid%'"
  )
  foreach ($sql in $consultas) {
    try {
      $view = $db.OpenView($sql)
      $view.Execute()
      while ($rec = $view.Fetch()) {
        $saida += "$($rec.StringData(1))=$($rec.StringData(2))"
      }
      $view.Close()
    } catch {
      $saida += "erro-sql[$sql]: $($_.Exception.Message)"
    }
  }
  if ($saida.Count -eq 0) { return '(nenhuma linha)' }
  return ($saida -join ' | ')
}
function Comando-Alvo([string]$caminho) {
  $shell = New-Object -ComObject WScript.Shell
  return $shell.CreateShortcut($caminho).TargetPath
}
function Comando-Autoteste {
  $lnk = Join-Path $env:TEMP 'prova-autoteste-summa.lnk'
  try {
    $shell = New-Object -ComObject WScript.Shell
    $atalho = $shell.CreateShortcut($lnk)
    $atalho.TargetPath = Join-Path $env:WINDIR 'System32\cmd.exe'
    $atalho.Save()
    $antes = [LojaAtalho]::Diagnostico($lnk)
    [LojaAtalho]::Definir($lnk, 'teste.autoteste')
    $depois = [LojaAtalho]::Ler($lnk)
    $diag = [LojaAtalho]::Diagnostico($lnk)
    return "antes=[$antes] lerDepois=[$depois] diagDepois=[$diag]"
  } finally {
    Remove-Item -LiteralPath $lnk -Force -ErrorAction SilentlyContinue
  }
}
while ($null -ne ($linha = [Console]::In.ReadLine())) {
  $c = $linha -split "`t"
  try {
    $r = switch ($c[0]) {
      'aumid' { [LojaAtalho]::Ler($c[1]) }
      'diag' { [LojaAtalho]::Diagnostico($c[1]) }
      'autoteste' { Comando-Autoteste }
      'alvo' { Comando-Alvo $c[1] }
      'msi-ca' { Comando-MsiCa $c[1] }
      'toast' { Comando-Toast $c[1] $c[2] $c[3] }
      'sessao' {
        $sessaoId = (Get-Process -Id $PID).SessionId
        $explorer = if (Get-Process -Name explorer -ErrorAction SilentlyContinue) { 'presente' } else { 'ausente' }
        "sessaoId=$sessaoId explorer=$explorer usuario=$env:USERNAME"
      }
      'janela' {
        $proc = Get-Process -Id ([int]$c[1]) -ErrorAction Stop
        "handle=$($proc.MainWindowHandle) titulo=$($proc.MainWindowTitle)"
      }
      default { throw "comando desconhecido: $($c[0])" }
    }
    [Console]::Out.WriteLine("ok`t$r")
  } catch {
    [Console]::Out.WriteLine("erro`t$($_.Exception.Message) 0x$('{0:X8}' -f $_.Exception.HResult)")
  }
  [Console]::Out.Flush()
}
