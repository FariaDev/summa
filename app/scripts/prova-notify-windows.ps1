# Ajudante do prova-notify-windows.mjs: lê um comando por linha (campos
# separados por TAB) e responde "ok<TAB>resultado" ou "erro<TAB>mensagem".
# Fica vivo durante a prova para o Add-Type compilar uma vez só.
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

public static class ProvaNotify {
  delegate bool Visitar(IntPtr janela, IntPtr extra);
  [StructLayout(LayoutKind.Sequential)] struct Ret { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool EnumWindows(Visitar v, IntPtr extra);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr janela);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr janela);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr janela, StringBuilder texto, int max);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr janela, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr janela, out Ret r);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr janela, StringBuilder classe, int max);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr janela, int comando);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint flags, int dx, int dy, uint dados, UIntPtr extra);

  static ProvaNotify() { SetProcessDPIAware(); }

  static string Titulo(IntPtr janela) {
    var texto = new StringBuilder(512);
    GetWindowText(janela, texto, texto.Capacity);
    return texto.ToString();
  }

  public static string Janela(uint pid, string marca) {
    string achada = "";
    EnumWindows((janela, _) => {
      uint dono;
      GetWindowThreadProcessId(janela, out dono);
      if (dono != pid || !IsWindowVisible(janela) || !Titulo(janela).Contains(marca)) return true;
      Ret r;
      GetWindowRect(janela, out r);
      achada = string.Format("{0}\t{1}\t{2}\t{3}\t{4}\t{5}", janela.ToInt64(), r.L, r.T, r.R - r.L, r.B - r.T, Titulo(janela));
      return false;
    }, IntPtr.Zero);
    return achada;
  }

  public static string Foco() {
    IntPtr janela = GetForegroundWindow();
    uint pid;
    GetWindowThreadProcessId(janela, out pid);
    var classe = new StringBuilder(256);
    GetClassName(janela, classe, classe.Capacity);
    return string.Format("{0}\t{1}\t{2}\t{3}", janela.ToInt64(), pid, classe, Titulo(janela));
  }

  public static string Estado(long janela) {
    var h = new IntPtr(janela);
    return string.Format("minimizada={0} visivel={1}", IsIconic(h), IsWindowVisible(h));
  }

  public static void Minimizar(long janela) { ShowWindow(new IntPtr(janela), 6); }

  static Bitmap Tela() {
    Rectangle tela = Screen.PrimaryScreen.Bounds;
    var foto = new Bitmap(tela.Width, tela.Height, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(foto)) g.CopyFromScreen(tela.Location, Point.Empty, tela.Size);
    return foto;
  }

  public static void Foto(string caminho) { using (var foto = Tela()) foto.Save(caminho, ImageFormat.Png); }

  // Retângulo escuro novo no canto inferior direito da área de trabalho (onde
  // o Windows empilha os toasts), comparado com a foto de referência. Só
  // contam linhas e colunas majoritariamente escuras: texto e ícones que
  // outros aplicativos redesenham ali ficam de fora.
  static bool Escuro(int argb) {
    int r = (argb >> 16) & 0xff, g = (argb >> 8) & 0xff, b = argb & 0xff;
    return Math.Max(r, Math.Max(g, b)) < 0x50;
  }

  public static string Toast(string referencia) {
    Rectangle area = Screen.PrimaryScreen.WorkingArea;
    var canto = Rectangle.FromLTRB(Math.Max(area.Left, area.Right - 480), Math.Max(area.Top, area.Bottom - 400), area.Right, area.Bottom);
    using (var antes = new Bitmap(referencia))
    using (var agora = Tela()) {
      var novo = new bool[canto.Height, canto.Width];
      var porLinha = new int[canto.Height];
      BitmapData a = antes.LockBits(canto, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      BitmapData b = agora.LockBits(canto, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      var la = new int[canto.Width];
      var lb = new int[canto.Width];
      for (int y = 0; y < canto.Height; y++) {
        Marshal.Copy(a.Scan0 + y * a.Stride, la, 0, canto.Width);
        Marshal.Copy(b.Scan0 + y * b.Stride, lb, 0, canto.Width);
        for (int x = 0; x < canto.Width; x++) {
          if (la[x] == lb[x] || !Escuro(lb[x])) continue;
          novo[y, x] = true;
          porLinha[y]++;
        }
      }
      antes.UnlockBits(a);
      agora.UnlockBits(b);
      int y0 = -1, y1 = -1;
      for (int y = 0; y < canto.Height; y++) {
        if (porLinha[y] < 200) continue;
        if (y0 < 0) y0 = y;
        y1 = y;
      }
      if (y0 < 0 || y1 - y0 < 60) return "";
      int x0 = -1, x1 = -1;
      for (int x = 0; x < canto.Width; x++) {
        int escuros = 0;
        for (int y = y0; y <= y1; y++) if (novo[y, x]) escuros++;
        if (escuros * 2 < y1 - y0 + 1) continue;
        if (x0 < 0) x0 = x;
        x1 = x;
      }
      if (x0 < 0 || x1 - x0 < 200) return "";
      return string.Format("{0}\t{1}\t{2}\t{3}", canto.Left + x0, canto.Top + y0, x1 - x0 + 1, y1 - y0 + 1);
    }
  }

  public static void Mover(int x, int y) { SetCursorPos(x, y); }

  public static void Clicar(int x, int y) {
    SetCursorPos(x, y);
    mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero);
    mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
  }
}
'@
while ($null -ne ($linha = [Console]::In.ReadLine())) {
  $c = $linha -split "`t"
  try {
    $r = switch ($c[0]) {
      'janela' { [ProvaNotify]::Janela([uint32]$c[1], $c[2]) }
      'foco' { [ProvaNotify]::Foco() }
      'estado' { [ProvaNotify]::Estado([int64]$c[1]) }
      'minimizar' { [ProvaNotify]::Minimizar([int64]$c[1]) }
      'foto' { [ProvaNotify]::Foto($c[1]) }
      'toast' { [ProvaNotify]::Toast($c[1]) }
      'mover' { [ProvaNotify]::Mover([int]$c[1], [int]$c[2]) }
      'clicar' { [ProvaNotify]::Clicar([int]$c[1], [int]$c[2]) }
      default { throw "comando desconhecido: $($c[0])" }
    }
    [Console]::Out.WriteLine("ok`t$r")
  } catch {
    [Console]::Out.WriteLine("erro`t$($_.Exception.Message)")
  }
  [Console]::Out.Flush()
}
