# Servicio del PC de caja: la app pide http://localhost:9555/abrir y se abre el cajón monedero.
# El cajón va conectado a la impresora (RJ11), que lo abre con el comando ESC/POS "ESC p".
param([string]$Impresora = 'GP-80 Series', [int]$Puerto = 9555)

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Crudo {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] public static extern int StartDocPrinter(IntPtr h, int l, DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool WritePrinter(IntPtr h, byte[] b, int n, out int w);
  public static void Enviar(string impresora, byte[] datos) {
    IntPtr h;
    if (!OpenPrinter(impresora, out h, IntPtr.Zero)) throw new Exception("No encuentro la impresora " + impresora);
    try {
      if (StartDocPrinter(h, 1, new DOCINFO { pDocName = "Abrir cajon", pDataType = "RAW" }) == 0) throw new Exception("No pude iniciar el trabajo");
      StartPagePrinter(h); int w; WritePrinter(h, datos, datos.Length, out w); EndPagePrinter(h); EndDocPrinter(h);
    } finally { ClosePrinter(h); }
  }
}
'@

# Pulso máximo (510 ms) por los dos conectores: el SAT 119X no abre completo con pulsos cortos
$abrir = [byte[]](0x1B, 0x70, 0x00, 0xFF, 0xFF, 0x1B, 0x70, 0x01, 0xFF, 0xFF)

$http = New-Object System.Net.HttpListener
$http.Prefixes.Add("http://localhost:$Puerto/")
$http.Start()
"Cajón listo en http://localhost:$Puerto/abrir (impresora: $Impresora)"

while ($http.IsListening) {
  $ctx = $http.GetContext()
  $r = $ctx.Response
  # La app vive en internet (Vercel) y llama a este PC: hay que permitirlo explícitamente
  $r.AddHeader('Access-Control-Allow-Origin', '*')
  $r.AddHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  $r.AddHeader('Access-Control-Allow-Private-Network', 'true')
  $r.AddHeader('Access-Control-Allow-Local-Network', 'true')
  try {
    if ($ctx.Request.HttpMethod -eq 'POST' -and $ctx.Request.Url.AbsolutePath -eq '/abrir') {
      [Crudo]::Enviar($Impresora, $abrir)
      $r.StatusCode = 200
    } elseif ($ctx.Request.HttpMethod -eq 'OPTIONS') {
      $r.StatusCode = 204
    } else {
      $r.StatusCode = 404
    }
  } catch {
    $r.StatusCode = 500
    $b = [Text.Encoding]::UTF8.GetBytes($_.Exception.Message)
    $r.OutputStream.Write($b, 0, $b.Length)
  }
  $r.Close()
}
