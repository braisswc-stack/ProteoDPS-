# ProteoDPS - lector de senales de mineria (OCR de Windows sobre la pantalla).
# Solo hace capturas de una zona de la pantalla, como un programa de grabacion: no lee la memoria del juego ni le envia nada.
# Lo arranca la app; escribe por la salida estandar:
#   OCRREADY            listo
#   OCR <n1> <n2> ...   numeros de 4 o 5 cifras vistos en la zona (cuando cambian)
#   OCRERR <texto>      algo fallo
param([double]$X = 0.2, [double]$Y = 0.12, [double]$W = 0.6, [double]$H = 0.7, [int]$Ms = 700)
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Drawing
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
    $null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType = WindowsRuntime]
    $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
    $null = [Windows.Storage.FileAccessMode, Windows.Storage, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
    Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class OcrFg {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    public static void Dpi() { try { SetProcessDPIAware(); } catch { } }
    public static string Name() {
        uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        try { return System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { return ""; }
    }
}
'@
    [OcrFg]::Dpi()
} catch { [Console]::Out.WriteLine('OCRERR carga ' + ($_.Exception.Message -replace '\s+', ' ')); exit 1 }

$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $null = $task.Wait(-1); $task.Result }

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { [Console]::Out.WriteLine('OCRERR Windows no tiene OCR para tu idioma (Configuracion > Hora e idioma > Idioma: anade el paquete de idioma con reconocimiento optico)'); exit 1 }
$tmp = Join-Path $env:TEMP 'proteodps-ocr.png'
$last = ''
[Console]::Out.WriteLine('OCRREADY'); [Console]::Out.Flush()

# Preparar la imagen: grande y en negativo gris (texto oscuro sobre claro, que el OCR lee mejor que el HUD claro sobre negro)
$m = [single[][]] @(
    [single[]]@(-0.3, -0.3, -0.3, 0, 0),
    [single[]]@(-0.59, -0.59, -0.59, 0, 0),
    [single[]]@(-0.11, -0.11, -0.11, 0, 0),
    [single[]]@(0, 0, 0, 1, 0),
    [single[]]@(1, 1, 1, 0, 1))
$cm = New-Object System.Drawing.Imaging.ColorMatrix(, $m)
$ia = New-Object System.Drawing.Imaging.ImageAttributes
$ia.SetColorMatrix($cm)

while ($true) {
    try {
        if ([OcrFg]::Name() -like 'StarCitizen*') {
            $sc = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
            $rx = [int]($sc.X + $sc.Width * $X); $ry = [int]($sc.Y + $sc.Height * $Y)
            $rw = [int]($sc.Width * $W); $rh = [int]($sc.Height * $H)
            $k = 2; if ($rw * 2 -gt 3800) { $k = 1 }
            $cap = New-Object System.Drawing.Bitmap($rw, $rh)
            $g = [System.Drawing.Graphics]::FromImage($cap); $g.CopyFromScreen($rx, $ry, 0, 0, $cap.Size); $g.Dispose()
            $big = New-Object System.Drawing.Bitmap(($rw * $k), ($rh * $k))
            $g = [System.Drawing.Graphics]::FromImage($big)
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.DrawImage($cap, (New-Object System.Drawing.Rectangle(0, 0, ($rw * $k), ($rh * $k))), 0, 0, $rw, $rh, [System.Drawing.GraphicsUnit]::Pixel, $ia)
            $g.Dispose(); $cap.Dispose()
            $big.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png); $big.Dispose()
            $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($tmp)) ([Windows.Storage.StorageFile])
            $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
            $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
            $bmp = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
            $res = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
            $stream.Dispose(); $bmp.Dispose()
            $nums = New-Object System.Collections.Generic.List[string]
            foreach ($ln in $res.Lines) {
                $t = $ln.Text -replace '(?<=\d)[\s.,''](?=\d{3}\b)', ''
                foreach ($mm in [regex]::Matches($t, '(?<![\d])\d{4,5}(?![\d])')) { if (-not $nums.Contains($mm.Value)) { $nums.Add($mm.Value) } }
            }
            $cur = ($nums | Sort-Object) -join ' '
            if ($cur -ne $last) { $last = $cur; [Console]::Out.WriteLine('OCR ' + $cur); [Console]::Out.Flush() }
        }
    } catch { [Console]::Out.WriteLine('OCRERR ' + ($_.Exception.Message -replace '\s+', ' ')); [Console]::Out.Flush(); Start-Sleep -Seconds 3 }
    Start-Sleep -Milliseconds $Ms
}
