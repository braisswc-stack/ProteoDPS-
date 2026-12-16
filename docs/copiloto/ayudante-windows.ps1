# Ayudante del copiloto de ProteoDPS para Windows.
# Lo arranca la app; habla con ella por la entrada y salida estandar, una orden por linea:
#   LISTEN <cultura> <frases en base64 (JSON UTF-8)>  -> empieza a escuchar esas frases
#   STOP                                               -> deja de escuchar
#   KEY <pasos>                                        -> pulsa teclas: kd:sc:ext, ku:sc:ext, md:1|2|3, mu:1|2|3, w:ms
#   QUIT
# Responde: READY, LISTENING <cultura>, NORECOG <instalados>, HEARD <confianza> <indice>, DONE, ERR <texto>
# Solo usa el reconocimiento de voz de Windows (System.Speech) y SendInput. No lee nada del juego.
$ErrorActionPreference = 'Stop'
$src = @'
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Speech.Recognition;
using System.Threading;

public static class ProteoCopiloto {
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);

    static void Send(INPUT i) { SendInput(1, new INPUT[] { i }, Marshal.SizeOf(typeof(INPUT))); }
    static void Key(ushort sc, bool ext, bool up) {
        INPUT i = new INPUT(); i.type = 1; i.u.ki.wScan = sc;
        i.u.ki.dwFlags = 0x0008u | (ext ? 0x0001u : 0u) | (up ? 0x0002u : 0u); Send(i);
    }
    static void Mouse(int b, bool up) {
        uint[] down = { 0x0002, 0x0008, 0x0020 }, rel = { 0x0004, 0x0010, 0x0040 };
        INPUT i = new INPUT(); i.type = 0; i.u.mi.dwFlags = up ? rel[b - 1] : down[b - 1]; Send(i);
    }
    static void Wheel(int delta) { INPUT i = new INPUT(); i.type = 0; i.u.mi.dwFlags = 0x0800; i.u.mi.mouseData = (uint)delta; Send(i); }

    public static void Run(string steps) {
        foreach (string s in steps.Split(' ')) {
            if (s.Length == 0) continue;
            string[] p = s.Split(':');
            switch (p[0]) {
                case "kd": Key(Convert.ToUInt16(p[1], 16), p[2] == "1", false); break;
                case "ku": Key(Convert.ToUInt16(p[1], 16), p[2] == "1", true); break;
                case "md": Mouse(int.Parse(p[1]), false); break;
                case "mu": Mouse(int.Parse(p[1]), true); break;
                case "wh": Wheel(int.Parse(p[1])); break;
                case "w": Thread.Sleep(int.Parse(p[1])); break;
            }
        }
    }

    static SpeechRecognitionEngine eng;
    static Dictionary<string, int> idx;
    static DateTime lastLevel = DateTime.MinValue;
    static readonly object outLock = new object();
    static void Out(string s) { lock (outLock) { Console.Out.WriteLine(s); Console.Out.Flush(); } }
    public static string Installed() {
        List<string> l = new List<string>();
        foreach (RecognizerInfo r in SpeechRecognitionEngine.InstalledRecognizers()) l.Add(r.Culture.Name);
        return l.Count == 0 ? "-" : string.Join(",", l.ToArray());
    }
    public static string Listen(string culture, string[] phrases) {
        Stop();
        RecognizerInfo ri = null;
        foreach (RecognizerInfo r in SpeechRecognitionEngine.InstalledRecognizers()) {
            if (r.Culture.Name.Equals(culture, StringComparison.OrdinalIgnoreCase)) { ri = r; break; }
            if (ri == null && r.Culture.TwoLetterISOLanguageName == "es") ri = r;
        }
        if (ri == null) return "NORECOG " + Installed();
        idx = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        List<string> uniq = new List<string>();
        for (int i = 0; i < phrases.Length; i++) if (!idx.ContainsKey(phrases[i])) { idx[phrases[i]] = i; uniq.Add(phrases[i]); }
        eng = new SpeechRecognitionEngine(ri);
        GrammarBuilder gb = new GrammarBuilder(new Choices(uniq.ToArray()));
        gb.Culture = ri.Culture;
        eng.LoadGrammar(new Grammar(gb));
        eng.SetInputToDefaultAudioDevice();
        eng.SpeechRecognized += delegate (object s, SpeechRecognizedEventArgs e) {
            int n;
            if (!idx.TryGetValue(e.Result.Text, out n)) return;
            Out("HEARD " + e.Result.Confidence.ToString("0.000", CultureInfo.InvariantCulture) + " " + n);
        };
        eng.SpeechRecognitionRejected += delegate (object s, SpeechRecognitionRejectedEventArgs e) {
            int n = -1; float c = 0;
            if (e.Result != null && e.Result.Alternates != null && e.Result.Alternates.Count > 0) {
                RecognizedPhrase a = e.Result.Alternates[0]; c = a.Confidence;
                if (a.Text != null && !idx.TryGetValue(a.Text, out n)) n = -1;
            }
            Out("REJECTED " + c.ToString("0.000", CultureInfo.InvariantCulture) + " " + n);
        };
        eng.AudioLevelUpdated += delegate (object s, AudioLevelUpdatedEventArgs e) {
            if ((DateTime.Now - lastLevel).TotalMilliseconds < 150) return;
            lastLevel = DateTime.Now; Out("LEVEL " + e.AudioLevel);
        };
        eng.AudioSignalProblemOccurred += delegate (object s, AudioSignalProblemOccurredEventArgs e) {
            Out("SIGNAL " + e.AudioSignalProblem.ToString());
        };
        eng.RecognizeAsync(RecognizeMode.Multiple);
        return "LISTENING " + ri.Culture.Name + " " + uniq.Count;
    }
    public static void Stop() {
        if (eng == null) return;
        try { eng.RecognizeAsyncCancel(); eng.Dispose(); } catch { }
        eng = null;
    }
}
'@
try {
    Add-Type -TypeDefinition $src -ReferencedAssemblies System.Speech
} catch {
    [Console]::Out.WriteLine('ERR ' + ($_.Exception.Message -replace '\s+', ' ')); exit 1
}
[Console]::Out.WriteLine('READY'); [Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
    $p = $line.Trim().Split(' ', 3)
    try {
        switch ($p[0]) {
            'LISTEN' {
                $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p[2]))
                $phr = [string[]](ConvertFrom-Json $json)
                [Console]::Out.WriteLine([ProteoCopiloto]::Listen($p[1], $phr))
            }
            'STOP' { [ProteoCopiloto]::Stop(); [Console]::Out.WriteLine('STOPPED') }
            'KEY' { [ProteoCopiloto]::Run($p[1] + ' ' + $p[2]); [Console]::Out.WriteLine('DONE') }
            'QUIT' { [ProteoCopiloto]::Stop(); exit 0 }
        }
    } catch {
        [Console]::Out.WriteLine('ERR ' + ($_.Exception.Message -replace '\s+', ' '))
    }
    [Console]::Out.Flush()
}
[ProteoCopiloto]::Stop()
