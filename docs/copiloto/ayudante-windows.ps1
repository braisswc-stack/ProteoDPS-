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
using System.Speech.AudioFormat;
using System.Speech.Recognition;
using System.Threading;
using System.IO;
using System.Text;
using System.Collections.Concurrent;

// Captura de un microfono concreto con WinMM (waveIn), para no depender del predeterminado de Windows.
public class MicStream : Stream {
    [StructLayout(LayoutKind.Sequential)] struct WAVEFORMATEX { public ushort wFormatTag, nChannels; public uint nSamplesPerSec, nAvgBytesPerSec; public ushort nBlockAlign, wBitsPerSample, cbSize; }
    [StructLayout(LayoutKind.Sequential)] struct WAVEHDR { public IntPtr lpData; public uint dwBufferLength, dwBytesRecorded; public IntPtr dwUser; public uint dwFlags, dwLoops; public IntPtr lpNext, reserved; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct WAVEINCAPS { public ushort wMid, wPid; public uint vDriverVersion; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szPname; public uint dwFormats; public ushort wChannels, wReserved1; }
    [DllImport("winmm.dll")] public static extern int waveInGetNumDevs();
    [DllImport("winmm.dll", CharSet = CharSet.Unicode, EntryPoint = "waveInGetDevCapsW")] public static extern int waveInGetDevCaps(IntPtr id, out WAVEINCAPS caps, int size);
    [DllImport("winmm.dll")] static extern int waveInOpen(out IntPtr h, IntPtr id, ref WAVEFORMATEX fmt, IntPtr cb, IntPtr inst, int flags);
    [DllImport("winmm.dll")] static extern int waveInPrepareHeader(IntPtr h, IntPtr hdr, int size);
    [DllImport("winmm.dll")] static extern int waveInUnprepareHeader(IntPtr h, IntPtr hdr, int size);
    [DllImport("winmm.dll")] static extern int waveInAddBuffer(IntPtr h, IntPtr hdr, int size);
    [DllImport("winmm.dll")] static extern int waveInStart(IntPtr h);
    [DllImport("winmm.dll")] static extern int waveInReset(IntPtr h);
    [DllImport("winmm.dll")] static extern int waveInClose(IntPtr h);

    const int NBUF = 8, BUFSZ = 3200; // 8 x 100 ms a 16 kHz, 16 bits, mono
    IntPtr h; IntPtr[] hdrs = new IntPtr[NBUF]; AutoResetEvent ev = new AutoResetEvent(false);
    BlockingCollection<byte[]> q = new BlockingCollection<byte[]>(200);
    byte[] cur; int curPos; long pos; volatile bool running = true; Thread th;
    static int HSZ = Marshal.SizeOf(typeof(WAVEHDR));

    public static string List() {
        StringBuilder sb = new StringBuilder();
        int n = waveInGetNumDevs();
        for (int i = 0; i < n; i++) {
            WAVEINCAPS c; if (waveInGetDevCaps((IntPtr)i, out c, Marshal.SizeOf(typeof(WAVEINCAPS))) == 0) sb.Append(i).Append('\t').Append(c.szPname).Append('\n');
        }
        return Convert.ToBase64String(Encoding.UTF8.GetBytes(sb.ToString()));
    }
    public MicStream(int device) {
        WAVEFORMATEX f = new WAVEFORMATEX(); f.wFormatTag = 1; f.nChannels = 1; f.nSamplesPerSec = 16000; f.wBitsPerSample = 16;
        f.nBlockAlign = 2; f.nAvgBytesPerSec = 32000;
        int r = waveInOpen(out h, (IntPtr)device, ref f, ev.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, 0x00050000);
        if (r != 0) throw new Exception("No se puede abrir el microfono " + device + " (error " + r + ")");
        for (int i = 0; i < NBUF; i++) {
            WAVEHDR w = new WAVEHDR(); w.lpData = Marshal.AllocHGlobal(BUFSZ); w.dwBufferLength = BUFSZ;
            hdrs[i] = Marshal.AllocHGlobal(HSZ); Marshal.StructureToPtr(w, hdrs[i], false);
            waveInPrepareHeader(h, hdrs[i], HSZ); waveInAddBuffer(h, hdrs[i], HSZ);
        }
        th = new Thread(Loop); th.IsBackground = true; th.Start();
        waveInStart(h);
    }
    void Loop() {
        while (running) {
            ev.WaitOne(200);
            for (int i = 0; i < NBUF && running; i++) {
                WAVEHDR w = (WAVEHDR)Marshal.PtrToStructure(hdrs[i], typeof(WAVEHDR));
                if ((w.dwFlags & 1) == 0) continue; // WHDR_DONE
                if (w.dwBytesRecorded > 0) { byte[] b = new byte[w.dwBytesRecorded]; Marshal.Copy(w.lpData, b, 0, b.Length); q.TryAdd(b); }
                waveInAddBuffer(h, hdrs[i], HSZ);
            }
        }
    }
    public override int Read(byte[] buffer, int offset, int count) {
        int done = 0;
        while (done == 0) {
            if (cur == null || curPos >= cur.Length) { if (!running) return 0; if (!q.TryTake(out cur, 500)) continue; curPos = 0; }
            int n = Math.Min(count, cur.Length - curPos);
            Buffer.BlockCopy(cur, curPos, buffer, offset, n); curPos += n; done = n;
        }
        pos += done; return done;
    }
    protected override void Dispose(bool disposing) {
        if (running) {
            running = false; try { th.Join(500); } catch { }
            waveInReset(h);
            for (int i = 0; i < NBUF; i++) { waveInUnprepareHeader(h, hdrs[i], HSZ); WAVEHDR w = (WAVEHDR)Marshal.PtrToStructure(hdrs[i], typeof(WAVEHDR)); Marshal.FreeHGlobal(w.lpData); Marshal.FreeHGlobal(hdrs[i]); }
            waveInClose(h);
        }
        base.Dispose(disposing);
    }
    public override bool CanRead { get { return true; } }
    public override bool CanSeek { get { return false; } }
    public override bool CanWrite { get { return false; } }
    public override long Length { get { return -1; } }
    public override long Position { get { return pos; } set { } }
    public override void Flush() { }
    public override long Seek(long o, SeekOrigin so) { return 0; }
    public override void SetLength(long v) { }
    public override void Write(byte[] b, int o, int c) { }
}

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

    // ---- Decidir y actuar aqui mismo: funciona aunque la ventana de ProteoDPS este en segundo plano ----
    static string[] tType = new string[0], tSteps = new string[0], tSnd = new string[0], tMeta = new string[0];
    static float[] tMin = new float[0]; static bool[] tTap = new bool[0];
    static float minConf = 0.45f; static volatile bool paused;
    static string sndSinTecla = "", sndNoEntiendo = "", lastTap; static DateTime lastTapT;
    static BlockingCollection<string> keyQ = new BlockingCollection<string>(), sndQ = new BlockingCollection<string>();
    static bool workers;
    [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern int mciSendString(string cmd, StringBuilder ret, int len, IntPtr cb);
    static void StartWorkers() {
        if (workers) return; workers = true;
        Thread k = new Thread(delegate () { foreach (string st in keyQ.GetConsumingEnumerable()) { try { CheckTarget(); Run(st); } catch (Exception e) { Out("ERR teclas " + e.Message); } } });
        k.IsBackground = true; k.Start();
        Thread a = new Thread(delegate () {
            foreach (string f in sndQ.GetConsumingEnumerable()) {
                try {
                    mciSendString("close pvoz", null, 0, IntPtr.Zero);
                    int r = mciSendString("open \"" + f + "\" type mpegvideo alias pvoz", null, 0, IntPtr.Zero);
                    if (r == 0) r = mciSendString("play pvoz", null, 0, IntPtr.Zero);
                    if (r != 0) Out("NOSOUND " + r);
                } catch (Exception e) { Out("NOSOUND " + e.GetType().Name); }
            }
        });
        a.IsBackground = true; a.Start();
    }
    static void Snd(string f) { if (!string.IsNullOrEmpty(f)) sndQ.TryAdd(f); }
    public static void SetConf(string c) { minConf = float.Parse(c, CultureInfo.InvariantCulture); }
    public static void SetPaused(bool p) { paused = p; }
    // Tabla, una fila por frase: tipo \t minimo \t pasos \t sonido \t meta \t tap ; filas SND \t nombre \t archivo
    public static string SetTable(string b64) {
        StartWorkers();
        string[] lines = Encoding.UTF8.GetString(Convert.FromBase64String(b64)).Split('\n');
        List<string> ty = new List<string>(), stp = new List<string>(), sn = new List<string>(), me = new List<string>();
        List<float> mi = new List<float>(); List<bool> tp = new List<bool>();
        foreach (string l in lines) {
            if (l.Length == 0) continue;
            string[] c = l.Split('\t');
            if (c[0] == "SND") { if (c[1] == "sintecla") sndSinTecla = c[2]; else if (c[1] == "noentiendo") sndNoEntiendo = c[2]; continue; }
            ty.Add(c[0]); mi.Add(float.Parse(c[1], CultureInfo.InvariantCulture)); stp.Add(c[2]); sn.Add(c[3]); me.Add(c[4]); tp.Add(c[5] == "1");
        }
        tType = ty.ToArray(); tMin = mi.ToArray(); tSteps = stp.ToArray(); tSnd = sn.ToArray(); tMeta = me.ToArray(); tTap = tp.ToArray();
        return "TABLE " + tType.Length;
    }
    static void Handle(int n, float c) {
        string res = "0";
        if (n < tType.Length) {
            bool ok = c >= Math.Max(minConf, tMin[n]);
            string ty = tType[n];
            if (ok && ty == "meta") {
                if (tMeta[n] == "pause") { paused = true; Snd(tSnd[n]); res = "pause"; }
                else if (tMeta[n] == "resume") { paused = false; Snd(tSnd[n]); res = "resume"; }
                else if (tMeta[n] == "undo" && !paused) {
                    if (lastTap != null && (DateTime.Now - lastTapT).TotalSeconds < 30) { keyQ.Add(lastTap); lastTap = null; Snd(tSnd[n]); res = "undo"; }
                    else { Snd(sndNoEntiendo); res = "noundo"; }
                }
            } else if (ok && !paused && ty == "chat") { Snd(tSnd[n]); res = "chat"; }
            else if (ok && !paused && ty == "cmd") {
                if (tSteps[n].Length == 0) { Snd(sndSinTecla); res = "nokey"; }
                else { keyQ.Add(tSteps[n]); Snd(tSnd[n]); res = "run"; if (tTap[n]) { lastTap = tSteps[n]; lastTapT = DateTime.Now; } else lastTap = null; }
            } else if (ok && paused) res = "paused";
        }
        Out("HEARD " + c.ToString("0.000", CultureInfo.InvariantCulture) + " " + n + " " + res);
    }
    // ---- Aviso si el juego va como administrador (Windows bloquea las teclas de un programa normal) ----
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr p, uint access, out IntPtr tok);
    [DllImport("advapi32.dll")] static extern bool GetTokenInformation(IntPtr tok, int cls, out int info, int len, out int ret);
    static int Elevated(IntPtr proc) { // 1 si, 0 no, -1 no se puede saber (normalmente: es de administrador y nosotros no)
        IntPtr t; if (!OpenProcessToken(proc, 8, out t)) return -1;
        int e, l; bool ok = GetTokenInformation(t, 20, out e, 4, out l); CloseHandle(t); return ok ? (e != 0 ? 1 : 0) : -1;
    }
    static string lastFg = "";
    static void CheckTarget() {
        uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        string name = "?"; try { name = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { }
        IntPtr p = OpenProcess(0x1000, false, pid); int el = p == IntPtr.Zero ? -1 : Elevated(p); if (p != IntPtr.Zero) CloseHandle(p);
        int me = Elevated(GetCurrentProcess());
        string fg = name + " " + el + " " + me;
        if (fg != lastFg) { lastFg = fg; Out("FG " + fg); }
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
    static MicStream mic;
    public static string Devices() { return "DEVICES " + MicStream.List(); }
    public static string Listen(string culture, int device, string[] phrases) { return Listen(culture, device, phrases, true); }
    public static string Listen(string culture, int device, string[] phrases, bool freeSpeech) {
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
        Grammar g = new Grammar(gb); g.Name = "ordenes"; g.Priority = 1;
        eng.LoadGrammar(g);
        // Filtro de charla: el dictado libre compite con las ordenes; si gana, lo dicho no era una orden.
        string dict = "sin-dictado";
        if (freeSpeech) {
            try { DictationGrammar dg = new DictationGrammar(); dg.Name = "charla"; dg.Weight = 0.6f; eng.LoadGrammar(dg); dict = "dictado"; }
            catch (Exception ex) { Out("NODICT " + ex.Message.Replace("\r", " ").Replace("\n", " ")); }
        }
        if (device < 0) eng.SetInputToDefaultAudioDevice();
        else {
            mic = new MicStream(device);
            eng.SetInputToAudioStream(mic, new SpeechAudioFormatInfo(16000, AudioBitsPerSample.Sixteen, AudioChannel.Mono));
        }
        eng.SpeechRecognized += delegate (object s, SpeechRecognizedEventArgs e) {
            int n;
            if (e.Result.Grammar != null && e.Result.Grammar.Name == "charla") { Out("FREE " + e.Result.Confidence.ToString("0.000", CultureInfo.InvariantCulture) + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(e.Result.Text ?? ""))); return; }
            if (!idx.TryGetValue(e.Result.Text, out n)) return;
            Handle(n, e.Result.Confidence);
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
        return "LISTENING " + ri.Culture.Name + " " + uniq.Count + " " + device + " " + dict;
    }
    public static void Stop() {
        if (eng == null) { if (mic != null) { try { mic.Dispose(); } catch { } mic = null; } return; }
        try { eng.RecognizeAsyncCancel(); } catch { }
        if (mic != null) { try { mic.Dispose(); } catch { } mic = null; } // el microfono deja de dar audio: el motor termina
        try { eng.SetInputToNull(); eng.Dispose(); } catch { }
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
    $p = $line.Trim().Split(' ', 4)
    try {
        switch ($p[0]) {
            'LISTEN' {
                # LISTEN <cultura> <microfono: -1 = predeterminado> <frases en base64>
                $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p[3]))
                $phr = [string[]](ConvertFrom-Json $json)
                $mic = $p[2]; $free = $true
                if ($mic.EndsWith('n')) { $free = $false; $mic = $mic.TrimEnd('n') }
                [Console]::Out.WriteLine([ProteoCopiloto]::Listen($p[1], [int]$mic, $phr, $free))
            }
            'TABLE' { [Console]::Out.WriteLine([ProteoCopiloto]::SetTable($p[1])) }
            'CONF' { [ProteoCopiloto]::SetConf($p[1]) }
            'PAUSED' { [ProteoCopiloto]::SetPaused($p[1] -eq '1') }
            'DEVICES' { [Console]::Out.WriteLine([ProteoCopiloto]::Devices()) }
            'STOP' { [ProteoCopiloto]::Stop(); [Console]::Out.WriteLine('STOPPED') }
            'KEY' { [ProteoCopiloto]::Run(($p[1..($p.Length - 1)]) -join ' '); [Console]::Out.WriteLine('DONE') }
            'QUIT' { [ProteoCopiloto]::Stop(); exit 0 }
        }
    } catch {
        [Console]::Out.WriteLine('ERR ' + ($_.Exception.Message -replace '\s+', ' '))
    }
    [Console]::Out.Flush()
}
[ProteoCopiloto]::Stop()
