# Ayudante del copiloto de ProteoDPS para Windows.
# Lo arranca la app; habla con ella por la entrada y salida estandar, una orden por linea:
#   LISTEN <cultura> <frases en base64 (JSON UTF-8)>  -> empieza a escuchar esas frases
#   STOP                                               -> deja de escuchar
#   KEY <pasos>                                        -> pulsa teclas: kd:sc:ext, ku:sc:ext, md:1|2|3, mu:1|2|3, w:ms
#   QUIT
# Responde: READY, LISTENING <cultura>, NORECOG <instalados>, HEARD <confianza> <indice>, DONE, ERR <texto>
# Reconoce con Vosk (sin conexion; se descarga la primera vez) o, si no hay, con el de Windows (System.Speech).
# Pulsa con SendInput. Del juego solo lee Game.log (para saludar al subir a una nave); nunca su memoria.
#   VOSK <url>|off, SHIPS <base64 clase\tmp3>, LOGWATCH <ruta de Game.log>, TABLE, CONF, PAUSED, DEVICES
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
using System.Net;
using System.IO.Compression;
using System.Text.RegularExpressions;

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

    const int NBUF = 16, BUFSZ = 1600; // 16 x 50 ms a 16 kHz, 16 bits, mono (trozos cortos = respuesta mas rapida)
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


// Motor de voz Vosk (sin conexion, mucho mas preciso que el de Windows). Se descarga la primera vez.
public static class Vosk {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool SetDllDirectory(string p);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr LoadLibrary(string p);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern void vosk_set_log_level(int l);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern IntPtr vosk_model_new(byte[] path);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern int vosk_model_find_word(IntPtr m, byte[] w);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern IntPtr vosk_recognizer_new(IntPtr m, float sr);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern IntPtr vosk_recognizer_new_grm(IntPtr m, float sr, byte[] g);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern int vosk_recognizer_accept_waveform(IntPtr r, byte[] d, int n);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern IntPtr vosk_recognizer_result(IntPtr r);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern IntPtr vosk_recognizer_partial_result(IntPtr r);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern IntPtr vosk_recognizer_final_result(IntPtr r);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern void vosk_recognizer_reset(IntPtr r);
    [DllImport("libvosk.dll", CallingConvention = CallingConvention.Cdecl)] public static extern void vosk_recognizer_free(IntPtr r);
    public static IntPtr model = IntPtr.Zero;
    public static string Dir() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ProteoDPS\\vosk"); }
    public static byte[] U(string s) { return Encoding.UTF8.GetBytes(s + "\0"); }
    public static string S(IntPtr p) {
        if (p == IntPtr.Zero) return "";
        int n = 0; while (Marshal.ReadByte(p, n) != 0) n++;
        byte[] b = new byte[n]; Marshal.Copy(p, b, 0, n); return Encoding.UTF8.GetString(b);
    }
    // Texto de un resultado JSON de Vosk: {"text" : "..."} o {"partial" : "..."}
    public static string Txt(IntPtr p) {
        Match m = Regex.Match(S(p), "\"(?:text|partial)\"\\s*:\\s*\"([^\"]*)\"");
        return m.Success ? m.Groups[1].Value.Trim() : "";
    }
    static bool Ready(string d) { return File.Exists(Path.Combine(d, "libvosk.dll")) && Directory.Exists(Path.Combine(d, "modelo\\am")); }
    static volatile bool busy;
    // VOSK <url base>: carga el motor; si falta, lo descarga en segundo plano (unos 55 MB, solo la primera vez)
    public static void Start(string baseUrl) {
        Action<string> outp = ProteoCopiloto.Say;
        if (model != IntPtr.Zero) { outp("VOSK OK"); return; }
        if (busy) return; busy = true;
        Thread t = new Thread(delegate () {
            try {
                string d = Dir(); Directory.CreateDirectory(d);
                if (!Ready(d)) {
                    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                    foreach (string z in new string[] { "vosk-win64.zip", "vosk-modelo-es.zip" }) {
                        outp("VOSK DL " + z);
                        string tmp = Path.Combine(d, z);
                        using (WebClient wc = new WebClient()) wc.DownloadFile(baseUrl.TrimEnd('/') + "/" + z, tmp);
                        string dest = z.StartsWith("vosk-modelo") ? Path.Combine(d, "modelo") : d;
                        if (dest != d && Directory.Exists(dest)) Directory.Delete(dest, true);
                        using (ZipArchive a = ZipFile.OpenRead(tmp)) foreach (ZipArchiveEntry e in a.Entries) {
                            string p = Path.Combine(dest, e.FullName);
                            if (e.FullName.EndsWith("/")) { Directory.CreateDirectory(p); continue; }
                            Directory.CreateDirectory(Path.GetDirectoryName(p)); e.ExtractToFile(p, true);
                        }
                        File.Delete(tmp);
                    }
                }
                SetDllDirectory(d);
                if (LoadLibrary(Path.Combine(d, "libvosk.dll")) == IntPtr.Zero) throw new Exception("no carga libvosk.dll (error " + Marshal.GetLastWin32Error() + ")");
                vosk_set_log_level(-1);
                IntPtr m = vosk_model_new(U(Path.Combine(d, "modelo")));
                if (m == IntPtr.Zero) throw new Exception("modelo danado; borra " + d);
                model = m; outp("VOSK OK");
            } catch (Exception e) { outp("VOSK FAIL " + e.Message.Replace("\r", " ").Replace("\n", " ")); }
            busy = false;
        });
        t.IsBackground = true; t.Start();
    }
}

public static class ProteoCopiloto {
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);

    static int sendErr;
    static void Send(INPUT i) { if (SendInput(1, new INPUT[] { i }, Marshal.SizeOf(typeof(INPUT))) == 0) sendErr = Marshal.GetLastWin32Error() + 100000; }
    // Pulsa y cuenta: SENT <ventana activa> <elevada> <yo admin> ok|fail:<error>  (para saber si la tecla llego al juego)
    public static void RunReport(string steps) {
        string fg = CheckTarget(); sendErr = 0;
        Run(steps);
        Out("SENT " + fg + " " + (sendErr == 0 ? "ok" : "fail:" + (sendErr - 100000)));
    }
    static void Key(ushort sc, bool ext, bool up) {
        INPUT i = new INPUT(); i.type = 1; i.u.ki.wScan = sc;
        i.u.ki.dwFlags = 0x0008u | (ext ? 0x0001u : 0u) | (up ? 0x0002u : 0u); Send(i);
    }
    static void Mouse(int b, bool up) {
        uint[] down = { 0x0002, 0x0008, 0x0020 }, rel = { 0x0004, 0x0010, 0x0040 };
        INPUT i = new INPUT(); i.type = 0; i.u.mi.dwFlags = up ? rel[b - 1] : down[b - 1]; Send(i);
    }
    static void Wheel(int delta) { INPUT i = new INPUT(); i.type = 0; i.u.mi.dwFlags = 0x0800; i.u.mi.mouseData = (uint)delta; Send(i); }

    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    public static string Cursor() { POINT p; GetCursorPos(out p); return "CURSOR " + p.X + " " + p.Y; }
    // Aprender la ruta: graba los siguientes clics izquierdos que hagas dentro de Star Citizen (buscador, resultado, fijar ruta)
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    static volatile int recGen = 0;
    public static string RecClicks(int n) {
        int gen = ++recGen;
        Thread t = new Thread(delegate () {
            int got = 0; bool was = (GetAsyncKeyState(1) & 0x8000) != 0; DateTime end = DateTime.Now.AddSeconds(180);
            while (gen == recGen && got < n && DateTime.Now < end) {
                bool down = (GetAsyncKeyState(1) & 0x8000) != 0;
                if (down && !was) {
                    uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid);
                    string name = ""; try { name = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { }
                    if (name.StartsWith("StarCitizen", StringComparison.OrdinalIgnoreCase)) { POINT p; GetCursorPos(out p); got++; Out("CLICK " + got + " " + p.X + " " + p.Y); }
                }
                was = down; Thread.Sleep(8);
            }
            if (gen == recGen) Out(got >= n ? "CLICKSDONE" : "CLICKSFAIL " + got);
        });
        t.IsBackground = true; t.Start(); return "RECCLICKS " + n;
    }
    public static void RecStop() { recGen++; }
    // Escribe texto: letras y numeros con codigos de exploracion (los juegos los leen mejor); el resto en Unicode
    static void TypeText(string t) {
        const string row1 = "1234567890", rowq = "qwertyuiop", rowa = "asdfghjkl", rowz = "zxcvbnm";
        foreach (char ch0 in t) {
            char ch = char.ToLowerInvariant(ch0); int sc = 0; bool shift = char.IsUpper(ch0);
            int i;
            if ((i = row1.IndexOf(ch)) >= 0) sc = 0x02 + i;
            else if ((i = rowq.IndexOf(ch)) >= 0) sc = 0x10 + i;
            else if ((i = rowa.IndexOf(ch)) >= 0) sc = 0x1E + i;
            else if ((i = rowz.IndexOf(ch)) >= 0) sc = 0x2C + i;
            else if (ch == ' ') { sc = 0x39; shift = false; }
            if (sc > 0) {
                if (shift) Key(0x2A, false, false);
                Key((ushort)sc, false, false); Thread.Sleep(25); Key((ushort)sc, false, true);
                if (shift) Key(0x2A, false, true);
            } else {
                INPUT a = new INPUT(); a.type = 1; a.u.ki.wScan = ch0; a.u.ki.dwFlags = 0x0004; Send(a);
                a.u.ki.dwFlags = 0x0004 | 0x0002; Send(a);
            }
            Thread.Sleep(35);
        }
    }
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
                case "mv": SetCursorPos(int.Parse(p[1]), int.Parse(p[2])); break;
                case "tx": TypeText(Encoding.UTF8.GetString(Convert.FromBase64String(p[1]))); break;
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
        Thread k = new Thread(delegate () { foreach (string st in keyQ.GetConsumingEnumerable()) { try { RunReport(st); } catch (Exception e) { Out("ERR teclas " + e.Message); } } });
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
    public static void PlayFile(string f) { if (!paused) Snd(f); }
    public static void SetConf(string c) { minConf = float.Parse(c, CultureInfo.InvariantCulture); }
    public static void SetPaused(bool p) { paused = p; }
    // Tabla, una fila por frase: tipo \t minimo \t pasos \t sonido \t meta \t tap ; filas SND \t nombre \t archivo
    public static string SetTable(string b64) {
        StartWorkers();
        string[] lines = Encoding.UTF8.GetString(Convert.FromBase64String(b64)).Split('\n');
        List<string> ty = new List<string>(), stp = new List<string>(), sn = new List<string>(), me = new List<string>();
        List<float> mi = new List<float>(); List<bool> tp = new List<bool>(); List<string> rp = new List<string>();
        foreach (string l in lines) {
            if (l.Length == 0) continue;
            string[] c = l.Split('\t');
            if (c[0] == "SND") { if (c[1] == "sintecla") sndSinTecla = c[2]; else if (c[1] == "noentiendo") sndNoEntiendo = c[2]; continue; }
            ty.Add(c[0]); mi.Add(float.Parse(c[1], CultureInfo.InvariantCulture)); stp.Add(c[2]); sn.Add(c[3]); me.Add(c[4]); tp.Add(c[5] == "1"); rp.Add(c.Length > 6 ? c[6] : "");
        }
        tType = ty.ToArray(); tMin = mi.ToArray(); tSteps = stp.ToArray(); tSnd = sn.ToArray(); tMeta = me.ToArray(); tTap = tp.ToArray(); tRep = rp.ToArray();
        return "TABLE " + tType.Length;
    }
    // Pasos con numero: "rep" repite la orden n veces (2 puntos de energia); "sel:..." elige antes la pantalla n
    static string WithNum(int n, int num) {
        string st = tSteps[n], r = n < tRep.Length ? tRep[n] : "";
        if (r == "rep" && st.Length > 0) { int k = Math.Max(1, Math.Min(num, 10)); string o = st; for (int i = 1; i < k; i++) o += " w:120 " + st; return o; }
        if (r.StartsWith("sel:") && num > 0) {
            string[] sel = r.Substring(4).Split('|');
            string s0 = num <= sel.Length ? sel[num - 1] : "";
            if (s0.Length == 0) return st.Length == 0 ? "" : st;
            return st.Length == 0 ? s0 : s0 + " w:250 " + st;
        }
        return st;
    }
    static void Handle(int n, float c) { Handle(n, c, 0); }
    static string curText = "", curGram = "";
    static void Handle(int n, float c, int num) {
        string res = "0";
        if (n < tType.Length) {
            bool ok = c >= (tType[n] == "chat" ? 0.5f : Math.Max(minConf, tMin[n]));
            string ty = tType[n];
            if (ok && ty == "meta") {
                if (tMeta[n] == "pause") { paused = true; Snd(tSnd[n]); res = "pause"; }
                else if (tMeta[n] == "resume") { paused = false; Snd(tSnd[n]); res = "resume"; }
                else if (tMeta[n] == "undo" && !paused) {
                    if (lastTap != null && (DateTime.Now - lastTapT).TotalSeconds < 30) { keyQ.Add(lastTap); lastTap = null; Snd(tSnd[n]); res = "undo"; }
                    else { Snd(sndNoEntiendo); res = "noundo"; }
                }
            } else if (ok && !paused && ty == "chat") { Snd(tSnd[n]); res = "chat"; }
            else if (ok && !paused && ty == "cmd" && n < tRep.Length && tRep[n] == "min") {
                string sm = Second("min");
                int m = FindTail(mName, mForms, sm); if (m < 0) m = FindIn(mName, mForms, sm); if (m < 0) m = FindIn(mName, mForms, curText); if (m < 0) m = FindIn(mName, mForms, curGram);
                if (m < 0) { Snd(sndNoEntiendo); res = "nomin"; Out("NOMIN " + Convert.ToBase64String(Encoding.UTF8.GetBytes(curText))); }
                else { Snd(mClip[m]); res = "info"; Out("INFO " + Convert.ToBase64String(Encoding.UTF8.GetBytes(mName[m]))); }
            }
            else if (ok && !paused && ty == "cmd" && n < tRep.Length && tRep[n] == "num") {
                string sn = Second("num"); res = "info";
                Out("SIGQ " + Convert.ToBase64String(Encoding.UTF8.GetBytes(sn)) + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(curText)) + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(curGram)));
            }
            else if (ok && !paused && ty == "cmd") {
                string stp = WithNum(n, num);
                if (stp.Contains("{DEST}")) {
                    string sd = Second("dest");
                    string d = FindDestTail(sd) ?? FindDest(sd) ?? FindDest(curText) ?? FindDest(curGram);
                    if (d == null) { Snd(sndNoEntiendo); Out("NODEST " + Convert.ToBase64String(Encoding.UTF8.GetBytes(curText))); stp = null; res = "nodest"; }
                    else { Out("ROUTE " + Convert.ToBase64String(Encoding.UTF8.GetBytes(d))); stp = stp.Replace("{DEST}", "tx:" + Convert.ToBase64String(Encoding.UTF8.GetBytes(d))); }
                }
                if (stp == null) { }
                else
                if (stp.Length == 0) { Snd(sndSinTecla); res = "nokey"; }
                else { keyQ.Add(stp); Snd(tSnd[n]); res = "run"; if (tTap[n] && stp == tSteps[n]) { lastTap = tSteps[n]; lastTapT = DateTime.Now; } else lastTap = null; }
            } else if (ok && paused) res = "paused";
        }
        Out("HEARD " + c.ToString("0.000", CultureInfo.InvariantCulture) + " " + n + " " + res + " " + num);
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
    static string CheckTarget() {
        uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        string name = "?"; try { name = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { }
        IntPtr p = OpenProcess(0x1000, false, pid); int el = p == IntPtr.Zero ? -1 : Elevated(p); if (p != IntPtr.Zero) CloseHandle(p);
        int me = Elevated(GetCurrentProcess());
        string fg = name + " " + el + " " + me;
        if (fg != lastFg) { lastFg = fg; Out("FG " + fg); }
        return fg;
    }

    // ================= Escucha con Vosk =================
    static readonly HashSet<string> STOPW = new HashSet<string>(new string[] { "el", "la", "los", "las", "de", "a", "al", "del", "un", "una", "y", "en", "por", "favor", "me", "mi", "que", "con", "lo", "le", "porfa", "venga", "oye", "ya", "nos", "te", "se", "ahora", "rapido", "anda", "vale", "bueno", "eh", "pues", "este", "esta", "ese", "esa", "mis", "tu", "su", "para", "hasta", "hacia", "copi", "es", "cual", "aqui" });
    // Sinonimos y formas verbales -> una sola palabra: asi "dale puntos al escudo" = "anade puntos a los escudos"
    static readonly Dictionary<string, string> CANON = new Dictionary<string, string>();
    static void Syn(string to, string list) { foreach (string w in list.Split(' ')) if (w.Length > 0) CANON[w] = to; }
    static void InitCanon() {
        Syn("encender", "enciendo activo arranco prendo conecto enciende encender enciendeme enciendes encienda enciendo activa activar activame actives active arranca arrancar arrancame prende prender prendeme conecta conectar enchufa");
        Syn("apagar", "apago desactivo desconecto corto apaga apagar apagame apagues apague desactiva desactivar desconecta desconectar corta cortar");
        Syn("subir", "subo doy anado pongo meto aumento sumo agrego sube subir subeme dale da dame anade anadir anademe anada pon poner ponme mete meter metele mas aumenta aumentar incrementa sumale suma agrega agregar");
        Syn("bajar", "bajo quito reduzco resto disminuyo baja bajar bajame quita quitar quitale quitame reduce reducir menos resta restale disminuye");
        Syn("abrir", "abro muestro abre abrir abreme abras muestra muestrame mostrar ensena ensename despliega desplegar");
        Syn("cerrar", "cierro recojo pliego cierra cerrar cierrame cierres recoge recoger pliega plegar");
        Syn("equipar", "equipo equipe cojo saco selecciono cambio uso empuno pillo pilla pillame equipa equipar equipame equipes coge coger cogeme saca sacame selecciona seleccionar seleccioname cambia cambiar usa usar empuna empunar");
        Syn("ruta", "ruta rutas rumbo trayecto trazar traza trazame crea crear creame fija fijar fijame marca marcar marcame calcula calcular llevame lleva planea planear");
        Syn("energia", "energia energias potencia corriente");
        Syn("escudo", "escudo escudos escudito");
        Syn("arma", "arma armas armamento cannon canones canon");
        Syn("motor", "motor motores propulsion");
        Syn("enfriador", "enfriador enfriadores refrigeracion refrigerador refrigeradores frio");
        Syn("nave", "nave naves navecita");
        Syn("punto", "punto puntos pip pips");
        Syn("pantalla", "pantalla pantallas monitor mfd");
        Syn("multiherramienta", "multiherramienta multitool multitul multitud multitools multiusos herramienta multi");
        Syn("pistola", "pistola pistolas pista pistolita");
        Syn("medico", "medico medica medicas medicos curar curacion sanitaria curador curadora paramed medgun america americana");
        Syn("mobiglas", "mobiglas mobi movi movie mobil movil moviles mobiles movibles movible glass glas gafas reloj pulsera");
        Syn("mapa", "mapa mapas starmap");
        Syn("dejar", "deja dejar dejame ajusta ajustar ajustame establece establecer");
        Syn("estelar", "estelar estelares estrellas");
        Syn("inventario", "inventario mochila alimentario inventarios");
        Syn("luz", "luz luces");
        Syn("puerta", "puerta puertas");
        Syn("misil", "misil misiles");
        Syn("tren", "tren patas");
    }
    static string Canon(string w) {
        string c; if (CANON.TryGetValue(w, out c)) return c;
        if (w.Length > 4 && w.EndsWith("ces")) return w.Substring(0, w.Length - 3) + "z";
        if (w.Length > 5 && w.EndsWith("es") && "aeiou".IndexOf(w[w.Length - 3]) < 0) return w.Substring(0, w.Length - 2);
        if (w.Length > 3 && w.EndsWith("s") && "aeiou".IndexOf(w[w.Length - 2]) >= 0) return w.Substring(0, w.Length - 1);
        return w;
    }
    static readonly Dictionary<string, int> NUM = new Dictionary<string, int>();
    static ProteoCopiloto() {
        string[] a = { "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez" };
        string[] o = { "primera", "segunda", "tercera", "cuarta", "quinta", "sexta", "septima", "octava", "novena", "decima" };
        for (int i = 0; i < 10; i++) { NUM[a[i]] = i + 1; NUM[o[i]] = i + 1; NUM[(i + 1).ToString()] = i + 1; }
        NUM["un"] = 1; NUM["primero"] = 1; NUM["segundo"] = 2; NUM["tercero"] = 3; NUM["cuarto"] = 4; NUM["quinto"] = 5;
        InitCanon();
    }
    public static string Norm(string s) {
        string d = (s ?? "").ToLowerInvariant().Normalize(NormalizationForm.FormD);
        StringBuilder b = new StringBuilder();
        foreach (char c in d) {
            UnicodeCategory k = CharUnicodeInfo.GetUnicodeCategory(c);
            if (k == UnicodeCategory.NonSpacingMark) continue;
            b.Append(char.IsLetterOrDigit(c) ? c : ' ');
        }
        return Regex.Replace(b.ToString(), "\\s+", " ").Trim();
    }
    static int Lev(string a, string b) {
        int[] d = new int[b.Length + 1];
        for (int j = 0; j <= b.Length; j++) d[j] = j;
        for (int i = 1; i <= a.Length; i++) {
            int p = d[0]; d[0] = i;
            for (int j = 1; j <= b.Length; j++) { int t = d[j]; d[j] = Math.Min(Math.Min(d[j] + 1, d[j - 1] + 1), p + (a[i - 1] == b[j - 1] ? 0 : 1)); p = t; }
        }
        return d[b.Length];
    }
    // Dos palabras "son la misma" si coinciden, si solo cambia una letra o si una es la raiz de la otra (comunicacion / comunicaciones)
    static bool WM(string a, string b) {
        if (a == b) return true;
        int m = Math.Min(a.Length, b.Length);
        if (m >= 5 && Lev(a, b) <= 1) return true;
        if (m >= 6 && (a.StartsWith(b.Substring(0, m)) && b.StartsWith(a.Substring(0, m)))) return Math.Abs(a.Length - b.Length) <= 3;
        return false;
    }
    static HashSet<string>[] vSet; static string[] vNorm; static bool[] vWake; static IntPtr recF = IntPtr.Zero, recG = IntPtr.Zero;
    static Thread vth; static volatile bool vrun;
    static string[] tRep = new string[0];
    static HashSet<string> Words(string norm, bool dropNum) {
        HashSet<string> h = new HashSet<string>();
        foreach (string w in norm.Split(' ')) if (w.Length > 0 && !STOPW.Contains(w) && !(dropNum && NUM.ContainsKey(w))) h.Add(NUM.ContainsKey(w) ? w : Canon(w));
        return h;
    }
    static bool HasNumCmd(int i) { return i < tRep.Length && tRep[i].Length > 0; }
    // Puntua lo oido contra la frase i: palabras de la frase oidas, penalizando palabras de mas
    // ---- Destinos para "ruta a ..." ----
    static string[] dName = new string[0]; static string[][] dForms = new string[0][]; static HashSet<string> dWords = new HashSet<string>(), dRaw = new HashSet<string>();
    public static string SetDest(string b64) {
        List<string> n = new List<string>(); List<string[]> f = new List<string[]>(); HashSet<string> w = new HashSet<string>(); dRaw = new HashSet<string>();
        foreach (string l in Encoding.UTF8.GetString(Convert.FromBase64String(b64)).Split('\n')) {
            string[] c = l.Split('\t'); if (c[0].Length == 0) continue;
            List<string> forms = new List<string>(); forms.Add(Norm(c[0]));
            if (c.Length > 1) foreach (string a in c[1].Split('|')) if (a.Length > 0) forms.Add(Norm(a));
            foreach (string x in forms) foreach (string y in x.Split(' ')) if (y.Length > 0) { w.Add(Canon(y)); dRaw.Add(y); }
            n.Add(c[0]); f.Add(forms.ToArray());
        }
        dName = n.ToArray(); dForms = f.ToArray(); dWords = w; return "DEST " + dName.Length;
    }
    // Busca el destino en lo dicho: primero tal cual, luego aproximado (Lesky -> Levski)
    static string FindDest(string norm) { int i = FindIn(dName, dForms, norm); return i < 0 ? null : dName[i]; }
    static string FindDestTail(string norm) { int i = FindTail(dName, dForms, norm); return i < 0 ? null : dName[i]; }
    // ---- Minerales para "que senal da el stileron" (base de datos de mineria del juego) ----
    static string[] mName = new string[0], mClip = new string[0]; static string[][] mForms = new string[0][]; static HashSet<string> mWords = new HashSet<string>(), mRaw = new HashSet<string>();
    public static string SetMin(string b64) {
        List<string> n = new List<string>(), c = new List<string>(); List<string[]> f = new List<string[]>(); HashSet<string> w = new HashSet<string>(), r = new HashSet<string>();
        foreach (string l in Encoding.UTF8.GetString(Convert.FromBase64String(b64)).Split('\n')) {
            string[] k = l.Split('\t'); if (k.Length < 3 || k[0].Length == 0) continue;
            List<string> forms = new List<string>(); forms.Add(Norm(k[0]));
            foreach (string a in k[1].Split('|')) if (a.Length > 0) forms.Add(Norm(a));
            foreach (string x in forms) foreach (string y in x.Split(' ')) if (y.Length > 0) { w.Add(Canon(y)); r.Add(y); }
            n.Add(k[0]); f.Add(forms.ToArray()); c.Add(k[2]);
        }
        mName = n.ToArray(); mForms = f.ToArray(); mClip = c.ToArray(); mWords = w; mRaw = r; return "MIN " + mName.Length;
    }
    static HashSet<string> intentW = new HashSet<string>();
    // El nombre entero: quita las palabras de la pregunta y junta el resto ("tile ron" -> "tileron" ~ "stileron")
    static int FindTail(string[] names, string[][] forms, string norm) {
        StringBuilder b = new StringBuilder();
        foreach (string w in norm.Split(' ')) if (w.Length > 0 && !intentW.Contains(w) && !STOPW.Contains(w)) b.Append(w);
        string t = b.ToString(); if (t.Length < 3) return -1;
        int best = -1; float bs = 0.36f;
        for (int i = 0; i < names.Length; i++) foreach (string f in forms[i]) {
            string g = f.Replace(" ", ""); if (g.Length < 3) continue;
            float r = Lev(t, g) / (float)Math.Max(t.Length, g.Length);
            if (r < bs) { bs = r; best = i; }
        }
        return best;
    }
    static int FindIn(string[] names, string[][] forms, string norm) {
        string t = " " + norm + " "; int best = -1; int bl = 0; float bs = 1;
        for (int i = 0; i < names.Length; i++) foreach (string f in forms[i]) if (f.Length > bl && t.Contains(" " + f + " ")) { best = i; bl = f.Length; }
        if (best >= 0) return best;
        string[] w = norm.Split(' ');
        for (int i = 0; i < names.Length; i++) foreach (string f in forms[i]) {
            int k = f.Split(' ').Length;
            for (int a = 0; a + k <= w.Length; a++) {
                string win = string.Join(" ", w, a, k); if (win.Replace(" ", "").Length < 4) continue;
                bool allStop = true; for (int q = a; q < a + k; q++) if (!STOPW.Contains(w[q])) allStop = false;
                if (allStop) continue; // "a la" no es "Wala"
                float r = Lev(win, f) / (float)Math.Max(win.Length, f.Length);
                if (r < bs && r <= 0.34f) { bs = r; best = i; }
            }
        }
        return best;
    }
    // Palabras de numeros grandes ("tres mil doscientos setenta"): para "senal 3200" no cuentan como palabras de mas
    static readonly HashSet<string> NUMW = new HashSet<string>("cero un uno una dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veinti veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve treinta cuarenta cincuenta sesenta setenta ochenta noventa cien ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos mil y".Split(' '));
    static bool IsNumWord(string w) { if (NUMW.Contains(w) || NUMW.Contains(w + "s")) return true; foreach (char ch in w) if (!char.IsDigit(ch)) return false; return w.Length > 0; }
    static float Score(int i, HashSet<string> said, HashSet<string> saidNoNum) {
        HashSet<string> s = HasNumCmd(i) ? saidNoNum : said; HashSet<string> f = vSet[i];
        if (i < tRep.Length && tRep[i] == "dest") { s = new HashSet<string>(s); s.ExceptWith(dWords); }
        if (i < tRep.Length && tRep[i] == "min") { s = new HashSet<string>(s); s.ExceptWith(mWords); }
        if (i < tRep.Length && tRep[i] == "num") { s = new HashSet<string>(s); s.RemoveWhere(IsNumWord); }
        if (f.Count == 0 || s.Count == 0) return 0;
        int hit = 0; foreach (string w in f) foreach (string x in s) if (WM(w, x)) { hit++; break; }
        int extra = 0; foreach (string x in s) { if (x == "copiloto" && !f.Contains("copiloto")) continue; bool k = false; foreach (string w in f) if (WM(w, x)) { k = true; break; } if (!k) extra++; }
        float pen = (i < tRep.Length && (tRep[i] == "dest" || tRep[i] == "min")) ? 0.25f : 0.5f; // el nombre raro puede salir como palabras sueltas
        return hit / (f.Count + pen * extra);
    }
    static HashSet<string> allW = new HashSet<string>();
    // Junta palabras partidas por el reconocedor ("enfria dores" -> "enfriadores") si asi forman una palabra de las ordenes
    static string Join(string norm) {
        string[] w = norm.Split(' '); List<string> o = new List<string>();
        for (int i = 0; i < w.Length; i++) {
            if (i + 1 < w.Length && !allW.Contains(w[i]) && !allW.Contains(w[i + 1])) {
                string j = w[i] + w[i + 1]; bool hit = false;
                foreach (string a in allW) if (a.Length >= 6 && WM(a, j)) { hit = true; break; }
                if (hit) { o.Add(j); i++; continue; }
            }
            o.Add(w[i]);
        }
        return string.Join(" ", o.ToArray());
    }
    static int Number(string norm) { foreach (string w in norm.Split(' ')) { int n; if (NUM.TryGetValue(w, out n)) return n; } return 0; }
    static int Best(string norm, out float best) {
        HashSet<string> said = Words(norm, false), saidNo = Words(norm, true);
        bool wake = (" " + norm + " ").Contains(" copiloto ");
        best = 0; int bi = -1;
        for (int i = 0; i < vSet.Length; i++) {
            if (vWake[i] && !wake) continue;
            if (i < tRep.Length && tRep[i].StartsWith("sel") && tSteps[i].Length == 0 && Number(norm) == 0) continue; // "pantalla" sin numero
            float sc = Score(i, said, saidNo);
            if (sc > best || (sc == best && bi >= 0 && vSet[i].Count > vSet[bi].Count)) { best = sc; bi = i; }
        }
        return bi;
    }
    // Puede actuar ya (sin esperar al silencio)? Solo si ninguna otra orden contiene estas palabras y mas (energia / energia a las armas)
    static bool[] vEarly;
    static void BuildEarly() {
        vEarly = new bool[vSet.Length];
        for (int i = 0; i < vSet.Length; i++) {
            bool ok = vSet[i].Count > 0 && !HasNumCmd(i) && !(i < tRep.Length && (tRep[i] == "num" || tRep[i] == "min" || tRep[i] == "dest"));
            for (int j = 0; j < vSet.Length && ok; j++) if (j != i && vSet[j].Count > vSet[i].Count && vSet[j].IsSupersetOf(vSet[i])) ok = false;
            vEarly[i] = ok;
        }
    }
    // La charla no pulsa nada: no necesita el liston de seguridad de las ordenes
    static float Thr(int i) {
        if (i < tType.Length && (tType[i] == "chat")) return 0.5f;
        return Math.Max(0.6f, Math.Max(minConf, i < tMin.Length ? tMin[i] : 0));
    }
    static void Decide(string free, string gram, bool early) {
        string nt = Join(Norm(free)); int num = Number(nt); curText = nt; curGram = Norm(gram.Replace("[unk]", " "));
        Out("VTXT " + (early ? "1 " : "0 ") + Convert.ToBase64String(Encoding.UTF8.GetBytes(free)) + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(gram)));
        float sc = 0; int i = -1; if (nt.Length > 0) i = Best(nt, out sc);
        if (i >= 0 && sc >= Thr(i)) { Handle(i, sc, num); return; }
        // Palabras sueltas ("frena", "recarga"): la gramatica cerrada acierta mas; solo si suena parecido a lo oido en libre
        string ng = Norm(gram.Replace("[unk]", " "));
        if (ng.Length > 0 && !gram.Contains("[unk]")) {
            for (int j = 0; j < vNorm.Length; j++) {
                if (vNorm[j] != ng || (vWake[j] && !nt.Contains("copiloto"))) continue;
                if (Lev(nt, ng) <= Math.Max(2, ng.Length / 3)) { Handle(j, 0.75f, num); return; }
            }
        }
        if (nt.Length > 0) {
            Out("FREE " + sc.ToString("0.000", CultureInfo.InvariantCulture) + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(free)));
            if ((" " + nt + " ").Contains(" copiloto ") && !paused) { Snd(sndNoEntiendo); Out("ADDRESSED"); } // te hablaba a ti: que conteste algo
        }
    }
    static string Esc(string w) { return w.Replace("\\", "").Replace("\"", ""); }
    public static void PrepareVosk(string[] phrases) {
        int n = phrases.Length;
        vSet = new HashSet<string>[n]; vNorm = new string[n]; vWake = new bool[n];
        HashSet<string> vocab = new HashSet<string>();
        for (int i = 0; i < n; i++) {
            string p = phrases[i].ToLowerInvariant().Trim();
            vNorm[i] = Norm(p); vSet[i] = Words(vNorm[i], false);
            vWake[i] = i < tType.Length && tType[i] == "cmd" && vNorm[i].StartsWith("copiloto ");
            foreach (string w in Regex.Split(p, "[^\\p{L}\\p{N}]+")) if (w.Length > 0 && Vosk.vosk_model_find_word(Vosk.model, Vosk.U(w)) >= 0) vocab.Add(w);
        }
        foreach (string w in NUM.Keys) if (!char.IsDigit(w[0]) && Vosk.vosk_model_find_word(Vosk.model, Vosk.U(w)) >= 0) vocab.Add(w);
        foreach (string w in dRaw) if (Vosk.vosk_model_find_word(Vosk.model, Vosk.U(w)) >= 0) vocab.Add(w);
        foreach (string w in mRaw) if (Vosk.vosk_model_find_word(Vosk.model, Vosk.U(w)) >= 0) vocab.Add(w); // nombres de destinos escritos como suenan
        BuildEarly();
        StringBuilder g = new StringBuilder("[");
        foreach (string w in vocab) g.Append('"').Append(Esc(w)).Append("\",");
        g.Append("\"[unk]\"]");
        recF = Vosk.vosk_recognizer_new(Vosk.model, 16000f);
        recG = Vosk.vosk_recognizer_new_grm(Vosk.model, 16000f, Vosk.U(g.ToString()));
        allW = new HashSet<string>(); foreach (HashSet<string> h in vSet) allW.UnionWith(h);
        vLastG = null; vLastP = ""; vDone = null; vSame = 0; utt.Clear();
        List<string> intent = new List<string>();
        intentW = new HashSet<string>();
        for (int i = 0; i < n; i++) if (i < tRep.Length && (tRep[i] == "dest" || tRep[i] == "min")) foreach (string w in Regex.Split(phrases[i].ToLowerInvariant(), "[^\\p{L}\\p{N}]+")) { intent.Add(w); intentW.Add(Norm(w)); }
        List<string> dv = new List<string>(intent); dv.AddRange(dRaw); recDest = Narrow(dv);
        List<string> mv = new List<string>(intent); mv.AddRange(mRaw); recMin = Narrow(mv);
        List<string> nv = new List<string>(); for (int i = 0; i < n; i++) if (i < tRep.Length && tRep[i] == "num") foreach (string w in Regex.Split(phrases[i].ToLowerInvariant(), "[^\\p{L}\\p{N}]+")) nv.Add(w);
        foreach (string w in "cero un uno una dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince diecis\u00e9is diecisiete dieciocho diecinueve veinte veintiuno veintid\u00f3s veintitr\u00e9s veinticuatro veinticinco veintis\u00e9is veintisiete veintiocho veintinueve treinta cuarenta cincuenta sesenta setenta ochenta noventa cien ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos mil y".Split(' ')) nv.Add(w);
        recNum = Narrow(nv);
    }
    static string vLastG, vLastP = "", vDone; static int vSame;
    // Segunda escucha: el mismo audio con un vocabulario solo de nombres (destinos o minerales); acierta mucho mas que el libre
    static List<byte[]> utt = new List<byte[]>(); static IntPtr recDest = IntPtr.Zero, recMin = IntPtr.Zero, recNum = IntPtr.Zero;
    static IntPtr Narrow(IEnumerable<string> words) {
        StringBuilder g = new StringBuilder("[");
        HashSet<string> seen = new HashSet<string>();
        foreach (string w in words) if (w.Length > 0 && seen.Add(w) && Vosk.vosk_model_find_word(Vosk.model, Vosk.U(w)) >= 0) g.Append('"').Append(Esc(w)).Append("\",");
        g.Append("\"[unk]\"]");
        return Vosk.vosk_recognizer_new_grm(Vosk.model, 16000f, Vosk.U(g.ToString()));
    }
    static string Second(string kind) {
        IntPtr r = kind == "dest" ? recDest : kind == "num" ? recNum : recMin; if (r == IntPtr.Zero) return "";
        Vosk.vosk_recognizer_reset(r);
        foreach (byte[] b in utt) Vosk.vosk_recognizer_accept_waveform(r, b, b.Length);
        string t = Norm(Vosk.Txt(Vosk.vosk_recognizer_final_result(r)).Replace("[unk]", " "));
        Out("VSEC " + kind + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(t)));
        return t;
    }
    // Orden exacta (todas sus palabras, ninguna de mas, sin aproximar): la unica que se ejecuta sin esperar al silencio
    static int Exact(string norm) {
        HashSet<string> said = Words(norm, false);
        if (said.Count == 0) return -1;
        for (int i = 0; i < vSet.Length; i++)
            if (i < tType.Length && tType[i] == "cmd" && vEarly[i] && vSet[i].SetEquals(said) && !(vWake[i] && !said.Contains("copiloto"))) return i;
        return -1;
    }
    public static void Feed(byte[] buf, int got) {
        byte[] cp = new byte[got]; Buffer.BlockCopy(buf, 0, cp, 0, got); utt.Add(cp);
        if (utt.Count > 300) utt.RemoveAt(0); // maximo 15 s
        double sum = 0; for (int k = 0; k + 1 < got; k += 2) { short v = (short)(buf[k] | (buf[k + 1] << 8)); sum += (double)v * v; }
        if ((DateTime.Now - lastLevel).TotalMilliseconds >= 150) { lastLevel = DateTime.Now; Out("LEVEL " + Math.Min(100, (int)(Math.Sqrt(sum / Math.Max(1, got / 2)) / 32768.0 * 400))); }
        if (Vosk.vosk_recognizer_accept_waveform(recG, buf, got) == 1) vLastG = Vosk.Txt(Vosk.vosk_recognizer_result(recG));
        if (Vosk.vosk_recognizer_accept_waveform(recF, buf, got) == 1) {
            string t = Vosk.Txt(Vosk.vosk_recognizer_result(recF));
            string gg = vLastG ?? Vosk.Txt(Vosk.vosk_recognizer_final_result(recG)); vLastG = null;
            if (vDone == null) Decide(t, gg, false);
            vDone = null; vLastP = ""; utt.Clear();
        } else {
            // Respuesta inmediata: si lo dicho ya es una orden completa y lleva estable 100 ms, se ejecuta sin esperar al silencio
            string p = Vosk.Txt(Vosk.vosk_recognizer_partial_result(recF));
            vSame = (p.Length > 0 && p == vLastP) ? vSame + 1 : 0;
            if (vDone == null && vSame >= 2) {
                int i = Exact(Norm(p));
                if (i >= 0 && 1f >= Thr(i)) { vDone = p; Decide(p, "", true); }
            }
            vLastP = p;
        }
    }
    public static string ListenVosk(int device, string[] phrases) {
        Stop();
        PrepareVosk(phrases);
        mic = new MicStream(device);
        vrun = true;
        MicStream m = mic;
        vth = new Thread(delegate () {
            byte[] buf = new byte[1600];
            try {
                while (vrun) {
                    int got = m.Read(buf, 0, buf.Length);
                    if (got <= 0 || !vrun) break;
                    Feed(buf, got);
                }
            } catch (Exception e) { Out("ERR vosk " + e.Message); }
        });
        vth.IsBackground = true; vth.Start();
        return "LISTENING es-vosk " + phrases.Length + " " + device + " vosk";
    }
    static void StopVosk() {
        vrun = false;
        if (mic != null) { try { mic.Dispose(); } catch { } mic = null; }
        if (vth != null) { try { vth.Join(1500); } catch { } vth = null; }
        if (recF != IntPtr.Zero) { Vosk.vosk_recognizer_free(recF); recF = IntPtr.Zero; }
        if (recG != IntPtr.Zero) { Vosk.vosk_recognizer_free(recG); recG = IntPtr.Zero; }
        if (recDest != IntPtr.Zero) { Vosk.vosk_recognizer_free(recDest); recDest = IntPtr.Zero; }
        if (recMin != IntPtr.Zero) { Vosk.vosk_recognizer_free(recMin); recMin = IntPtr.Zero; }
    }

    // ================= Bienvenida al subir a una nave (lee Game.log; nunca la memoria del juego) =================
    static Dictionary<string, string> ships = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    static string shipDefault = "", logPath = ""; static Thread lth;
    public static string SetShips(string b64) {
        Dictionary<string, string> d = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (string l in Encoding.UTF8.GetString(Convert.FromBase64String(b64)).Split('\n')) {
            string[] c = l.Split('\t'); if (c.Length < 2) continue;
            if (c[0] == "*") shipDefault = c[1]; else d[c[0]] = c[1];
        }
        ships = d; return "SHIPS " + d.Count;
    }
    public static string ShipClip(string cls) {
        string c = Regex.Replace(cls, "_\\d+$", ""), best = null; int bl = 0;
        string f; if (ships.TryGetValue(c, out f)) return f;
        foreach (KeyValuePair<string, string> kv in ships)
            if (c.StartsWith(kv.Key + "_", StringComparison.OrdinalIgnoreCase) && kv.Key.Length > bl) { best = kv.Value; bl = kv.Key.Length; }
        return best ?? shipDefault;
    }
    // 5.0: el juego no escribe una linea clara de "subes a la nave". La senal fiable es el aviso del HUD
    // "Te has unido al canal 'Drake Marauder : Piloto'" (en ingles "You have joined channel ..."): sale al
    // subir a TU nave (o a la de un amigo) y nunca al explotar, estrellarte o morir. Antes se buscaban palabras
    // sueltas ("pilot", "driver"...) que tambien salen en errores de naves de otros jugadores: de ahi los fallos.
    static readonly Regex shipChan = new Regex("(?:unido al canal|joined (?:the )?channel|dem Kanal|rejoint le canal|entrato nel canale|entrou no canal)[^']*'([^':]{3,60}?) : [^']*'", RegexOptions.IgnoreCase);
    static string lastChan = ""; static DateTime lastChanT = DateTime.MinValue;
    public static void ShipLine(string line) {
        if (line.IndexOf("Added notification", StringComparison.OrdinalIgnoreCase) < 0) return;
        Match m = shipChan.Match(line);
        if (!m.Success) return;
        string name = m.Groups[1].Value.Trim();
        if (name == lastChan && (DateTime.Now - lastChanT).TotalSeconds < 90) return;
        lastChan = name; lastChanT = DateTime.Now;
        Out("SHIPN " + Convert.ToBase64String(Encoding.UTF8.GetBytes(name)));
    }
    // Avisos que el juego pone en el HUD (contrato aceptado, zona de armisticio...): salen en Game.log
    static string lastEvt = ""; static DateTime lastEvtT = DateTime.MinValue;
    public static void EventLine(string line) {
        if (line.IndexOf("notification", StringComparison.OrdinalIgnoreCase) < 0) return;
        Match m = Regex.Match(line, "notification \"([^\"]+)\"", RegexOptions.IgnoreCase);
        if (!m.Success) return;
        string t = Regex.Replace(m.Groups[1].Value, "\\s+", " ").Trim();
        if (t.Length == 0 || (t == lastEvt && (DateTime.Now - lastEvtT).TotalSeconds < 20)) return;
        lastEvt = t; lastEvtT = DateTime.Now;
        Out("EVENT " + Convert.ToBase64String(Encoding.UTF8.GetBytes(t)));
    }
    // Lineas de Game.log para las estadisticas de la sesion, los avisos de planos y la version del juego
    static readonly string[] statKeys = { "<Vehicle Destroyed>", "playerGEID=", "<Join PU>", "Branch:", "Changelist:", "CLocalMissionPhaseMarker::CreateMarker", "<SystemQuit>", "CSCActorCorpseUtils::PopulateItemPortForItemRecoveryEntitlement" };
    static string lastStat = "";
    public static void StatLine(string line) {
        foreach (string k in statKeys) {
            if (line.IndexOf(k, StringComparison.Ordinal) < 0) continue;
            if (k.StartsWith("CSCActorCorpse") && line.IndexOf("body_01", StringComparison.Ordinal) < 0) return;
            string t = line.Trim(); if (t.Length > 700) t = t.Substring(0, 700);
            if (t == lastStat) return; lastStat = t;
            Out("GLOG " + Convert.ToBase64String(Encoding.UTF8.GetBytes(t)));
            return;
        }
    }
    // Voz de Windows (para leer textos que cambian, como el resumen de la sesion)
    static System.Speech.Synthesis.SpeechSynthesizer tts;
    public static void Speak(string b64) {
        try {
            string t = Encoding.UTF8.GetString(Convert.FromBase64String(b64));
            if (tts == null) {
                tts = new System.Speech.Synthesis.SpeechSynthesizer();
                foreach (System.Speech.Synthesis.InstalledVoice v in tts.GetInstalledVoices())
                    if (v.Enabled && v.VoiceInfo.Culture.Name.StartsWith("es", StringComparison.OrdinalIgnoreCase)) { tts.SelectVoice(v.VoiceInfo.Name); break; }
                tts.Rate = 1;
            }
            tts.SpeakAsyncCancelAll(); tts.SpeakAsync(t);
        } catch (Exception e) { Out("ERR TTS " + e.Message); }
    }
    public static string WatchLog(string path) {
        logPath = path;
        if (lth != null) return "LOGWATCH " + path;
        lth = new Thread(delegate () {
            long posn = -1; string cur = null;
            while (true) {
                try {
                    string p = logPath;
                    if (p != cur) { cur = p; posn = -1; }
                    if (File.Exists(p)) {
                        using (FileStream fs = new FileStream(p, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) {
                            if (posn < 0) { posn = fs.Length; Out("LOGOK " + fs.Length); } else if (fs.Length < posn) posn = 0; // solo lo nuevo; si el juego rehace el archivo, desde el principio
                            if (fs.Length > posn) {
                                fs.Seek(posn, SeekOrigin.Begin);
                                byte[] b = new byte[Math.Min(fs.Length - posn, 4 << 20)];
                                int r = fs.Read(b, 0, b.Length); posn += r;
                                foreach (string l in Encoding.UTF8.GetString(b, 0, r).Split('\n')) { ShipLine(l); EventLine(l); StatLine(l); }
                            }
                        }
                    } else { if (posn != 0) Out("LOGMISSING " + p); posn = 0; }
                } catch { }
                Thread.Sleep(1000);
            }
        });
        lth.IsBackground = true; lth.Start();
        return "LOGWATCH " + path;
    }

    static SpeechRecognitionEngine eng;
    static Dictionary<string, int> idx;
    static DateTime lastLevel = DateTime.MinValue;
    static readonly object outLock = new object();
    public static void Say(string s) { Out(s); }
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
        if (Vosk.model != IntPtr.Zero && useVosk) return ListenVosk(device, phrases);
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
        // Respuesta rapida: no esperar tanto silencio para dar la frase por terminada
        try { eng.EndSilenceTimeout = TimeSpan.FromMilliseconds(250); eng.EndSilenceTimeoutAmbiguous = TimeSpan.FromMilliseconds(450); eng.BabbleTimeout = TimeSpan.FromSeconds(4); } catch { }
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
    public static bool useVosk = true;
    public static void Stop() {
        StopVosk();
        if (eng == null) { if (mic != null) { try { mic.Dispose(); } catch { } mic = null; } return; }
        try { eng.RecognizeAsyncCancel(); } catch { }
        if (mic != null) { try { mic.Dispose(); } catch { } mic = null; } // el microfono deja de dar audio: el motor termina
        try { eng.SetInputToNull(); eng.Dispose(); } catch { }
        eng = null;
    }
}
// Holograma: ventana transparente encima del juego. No recibe clics ni foco (las teclas siguen yendo al juego)
// y no toca el juego: solo es otra ventana. Necesita el juego en "ventana sin bordes".
public class HoloForm : System.Windows.Forms.Form {
    protected override System.Windows.Forms.CreateParams CreateParams {
        get { System.Windows.Forms.CreateParams cp = base.CreateParams; cp.ExStyle |= 0x80000 | 0x20 | 0x8 | 0x80 | 0x08000000; return cp; }
    }
    protected override bool ShowWithoutActivation { get { return true; } }
}
public class HoloWin {
    [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct SZ { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte op, flags, alpha, fmt; }
    [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref PT pos, ref SZ size, IntPtr src, ref PT srcPos, int key, ref BLEND b, int flags);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    HoloForm form; Thread th; readonly object lk = new object();
    string[] lines = new string[0]; DateTime until = DateTime.MinValue, shown = DateTime.MinValue;
    string corner = "tr"; float scale = 1f; bool visible = false; Random rnd = new Random();
    public HoloWin(string c) { corner = c; }
    public void Start() {
        if (th != null) return;
        th = new Thread(Run); th.SetApartmentState(ApartmentState.STA); th.IsBackground = true; th.Start();
    }
    void Run() {
        try {
            try { SetProcessDPIAware(); } catch { }
            form = new HoloForm();
            form.FormBorderStyle = System.Windows.Forms.FormBorderStyle.None; form.ShowInTaskbar = false;
            form.StartPosition = System.Windows.Forms.FormStartPosition.Manual; form.TopMost = true;
            form.Location = new System.Drawing.Point(-2000, -2000); form.Size = new System.Drawing.Size(1, 1);
            System.Windows.Forms.Timer t = new System.Windows.Forms.Timer(); t.Interval = 50; t.Tick += delegate { Tick(); }; t.Start();
            System.Windows.Forms.Application.Run(form);
        } catch (Exception e) { ProteoCopiloto.Say("ERR holo " + e.Message); }
    }
    public void Config(string c, string sc) {
        lock (lk) { corner = c; float v; if (float.TryParse(sc, NumberStyles.Float, CultureInfo.InvariantCulture, out v)) scale = Math.Max(0.6f, Math.Min(2f, v)); }
    }
    public void Show(int secs, string b64) {
        Start();
        string t = ""; try { t = Encoding.UTF8.GetString(Convert.FromBase64String(b64)); } catch { }
        lock (lk) { lines = t.Split('\n'); until = DateTime.Now.AddSeconds(Math.Max(1, secs)); shown = DateTime.Now; }
    }
    public void Hide() { lock (lk) { until = DateTime.MinValue; } }
    void Tick() {
        string[] ls; DateTime u, sh; string cor; float k;
        lock (lk) { ls = lines; u = until; sh = shown; cor = corner; k = scale; }
        double left = (u - DateTime.Now).TotalMilliseconds;
        if (left <= -600) { if (visible) { Draw(null, 0, cor, k, 0); visible = false; } return; }
        double inMs = (DateTime.Now - sh).TotalMilliseconds;
        float a = (float)Math.Min(1.0, Math.Min(inMs / 180.0, left >= 0 ? 1.0 : 1.0 + left / 600.0));
        a *= 0.92f + (float)rnd.NextDouble() * 0.08f; // parpadeo de holograma
        Draw(ls, a, cor, k, inMs); visible = true;
    }
    void Draw(string[] ls, float alpha, string cor, float k, double t) {
        using (System.Drawing.Bitmap bmp = Render(ls, k, t)) Push(bmp, alpha, cor, k);
    }
    public static System.Drawing.Bitmap Render(string[] ls, float k, double t) {
        int W = (int)(330 * k), pad = (int)(16 * k);
        System.Drawing.Font fT = new System.Drawing.Font("Segoe UI", 9.5f * k, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Pixel);
        System.Drawing.Font fB = new System.Drawing.Font("Segoe UI Semibold", 19f * k, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Pixel);
        System.Drawing.Font fN = new System.Drawing.Font("Segoe UI", 15f * k, System.Drawing.FontStyle.Regular, System.Drawing.GraphicsUnit.Pixel);
        if (ls != null) using (System.Drawing.Bitmap tmp = new System.Drawing.Bitmap(1, 1)) using (System.Drawing.Graphics mg = System.Drawing.Graphics.FromImage(tmp))
            for (int i = 0; i < ls.Length; i++) W = Math.Max(W, (int)mg.MeasureString(ls[i], i == 0 ? fB : fN).Width + pad * 2 + 8);
        W = Math.Min(W, (int)(760 * k));
        int n = ls == null ? 0 : ls.Length, H = pad * 2 + (int)(18 * k) + (n > 0 ? (int)(28 * k) : 0) + Math.Max(0, n - 1) * (int)(22 * k) + (int)(6 * k);
        System.Drawing.Bitmap bmp = new System.Drawing.Bitmap(W, H, System.Drawing.Imaging.PixelFormat.Format32bppPArgb);
        using (System.Drawing.Graphics g = System.Drawing.Graphics.FromImage(bmp)) {
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            g.Clear(System.Drawing.Color.Transparent);
            if (ls != null) {
                System.Drawing.Color cy = System.Drawing.Color.FromArgb(0, 225, 255);
                using (System.Drawing.SolidBrush bg = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(95, 0, 28, 44))) g.FillRectangle(bg, 0, 0, W, H);
                for (int y = 0; y < H; y += 3) using (System.Drawing.Pen sl = new System.Drawing.Pen(System.Drawing.Color.FromArgb(18, cy))) g.DrawLine(sl, 0, y, W, y);
                int sweep = (int)((t / 6.0) % (H + 40)) - 20; // linea de barrido
                using (System.Drawing.Pen sp = new System.Drawing.Pen(System.Drawing.Color.FromArgb(40, cy), 2f * k)) g.DrawLine(sp, 0, sweep, W, sweep);
                int c = (int)(18 * k);
                using (System.Drawing.Pen br = new System.Drawing.Pen(System.Drawing.Color.FromArgb(220, cy), 2f * k)) {
                    g.DrawLines(br, new System.Drawing.Point[] { new System.Drawing.Point(1, c), new System.Drawing.Point(1, 1), new System.Drawing.Point(c, 1) });
                    g.DrawLines(br, new System.Drawing.Point[] { new System.Drawing.Point(W - c, 1), new System.Drawing.Point(W - 2, 1), new System.Drawing.Point(W - 2, c) });
                    g.DrawLines(br, new System.Drawing.Point[] { new System.Drawing.Point(1, H - c), new System.Drawing.Point(1, H - 2), new System.Drawing.Point(c, H - 2) });
                    g.DrawLines(br, new System.Drawing.Point[] { new System.Drawing.Point(W - c, H - 2), new System.Drawing.Point(W - 2, H - 2), new System.Drawing.Point(W - 2, H - c) });
                }
                using (System.Drawing.Pen ln = new System.Drawing.Pen(System.Drawing.Color.FromArgb(70, cy), 1f)) g.DrawRectangle(ln, 0, 0, W - 1, H - 1);
                float y0 = pad;
                Glow(g, "PROTEO  //  COPILOTO", fT, cy, pad, y0, 150); y0 += 18 * k;
                for (int i = 0; i < n; i++) {
                    System.Drawing.Font f = i == 0 ? fB : fN;
                    Glow(g, ls[i], f, i == 0 ? System.Drawing.Color.FromArgb(190, 250, 255) : cy, pad, y0, i == 0 ? 255 : 215);
                    y0 += (i == 0 ? 28 : 22) * k;
                }
            }
        }
        fT.Dispose(); fB.Dispose(); fN.Dispose();
        return bmp;
    }
    static void Glow(System.Drawing.Graphics g, string s, System.Drawing.Font f, System.Drawing.Color c, float x, float y, int a) {
        using (System.Drawing.SolidBrush gl = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(a / 5, c)))
            for (int dx = -2; dx <= 2; dx += 2) for (int dy = -2; dy <= 2; dy += 2) if (dx != 0 || dy != 0) g.DrawString(s, f, gl, x + dx, y + dy);
        using (System.Drawing.SolidBrush b = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(a, c))) g.DrawString(s, f, b, x, y);
    }
    void Push(System.Drawing.Bitmap bmp, float alpha, string cor, float k) {
        System.Drawing.Rectangle sc = System.Windows.Forms.Screen.PrimaryScreen.Bounds;
        int m = (int)(28 * k), x = sc.Right - bmp.Width - m, y = sc.Top + (int)(sc.Height * 0.16);
        if (cor == "tl" || cor == "bl") x = sc.Left + m;
        if (cor == "tc") x = sc.Left + (sc.Width - bmp.Width) / 2;
        if (cor == "bl" || cor == "br") y = sc.Bottom - bmp.Height - (int)(sc.Height * 0.22);
        if (cor == "tc") y = sc.Top + (int)(sc.Height * 0.08);
        IntPtr scr = GetDC(IntPtr.Zero), mem = CreateCompatibleDC(scr), hb = IntPtr.Zero, old = IntPtr.Zero;
        try {
            hb = bmp.GetHbitmap(System.Drawing.Color.FromArgb(0)); old = SelectObject(mem, hb);
            PT pos = new PT(); pos.x = x; pos.y = y; SZ size = new SZ(); size.cx = bmp.Width; size.cy = bmp.Height; PT src = new PT();
            BLEND b = new BLEND(); b.op = 0; b.flags = 0; b.alpha = (byte)Math.Max(0, Math.Min(255, (int)(alpha * 255))); b.fmt = 1;
            UpdateLayeredWindow(form.Handle, scr, ref pos, ref size, mem, ref src, 0, ref b, 2);
            SetWindowPos(form.Handle, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010); // siempre encima, sin quitar el foco al juego
        } finally {
            ReleaseDC(IntPtr.Zero, scr); if (hb != IntPtr.Zero) { SelectObject(mem, old); DeleteObject(hb); } DeleteDC(mem);
        }
    }
}

// Holograma 3D de la nave a la que subes: abajo a la izquierda, la nave girando (la ventana de ProteoDPS
// pinta los fotogramas con el modelo 3D y los deja en un PNG temporal). Igual que el otro: no recibe clics ni foco.
public static class ShipHolo {
    [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct SZ { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte op, flags, alpha, fmt; }
    [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref PT pos, ref SZ size, IntPtr src, ref PT srcPos, int key, ref BLEND b, int flags);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    static HoloForm form; static Thread th; static readonly object lk = new object();
    static System.Drawing.Bitmap hoja; static int n = 1, fw = 1, fh = 1, cols = 1; static string nombre = "";
    static DateTime until = DateTime.MinValue, shown = DateTime.MinValue; static bool visible = false; static float scale = 1f;
    static void Start() {
        if (th != null) return;
        th = new Thread(delegate () {
            try {
                try { SetProcessDPIAware(); } catch { }
                form = new HoloForm();
                form.FormBorderStyle = System.Windows.Forms.FormBorderStyle.None; form.ShowInTaskbar = false;
                form.StartPosition = System.Windows.Forms.FormStartPosition.Manual; form.TopMost = true;
                form.Location = new System.Drawing.Point(-2000, -2000); form.Size = new System.Drawing.Size(1, 1);
                System.Windows.Forms.Timer t = new System.Windows.Forms.Timer(); t.Interval = 60; t.Tick += delegate { Tick(); }; t.Start();
                System.Windows.Forms.Application.Run(form);
            } catch (Exception e) { ProteoCopiloto.Say("ERR holonave " + e.Message); }
        });
        th.SetApartmentState(ApartmentState.STA); th.IsBackground = true; th.Start();
    }
    // b64: ruta del PNG \n fotogramas \n ancho \n alto \n columnas \n nombre \n escala
    public static void Show(int secs, string b64) {
        string[] p = Encoding.UTF8.GetString(Convert.FromBase64String(b64)).Split('\n');
        System.Drawing.Bitmap b;
        using (FileStream fs = new FileStream(p[0], FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
        using (System.Drawing.Image im = System.Drawing.Image.FromStream(fs)) b = new System.Drawing.Bitmap(im);
        float k = 1f; if (p.Length > 6) float.TryParse(p[6], NumberStyles.Float, CultureInfo.InvariantCulture, out k);
        lock (lk) {
            if (hoja != null) hoja.Dispose();
            hoja = b; n = Math.Max(1, int.Parse(p[1])); fw = int.Parse(p[2]); fh = int.Parse(p[3]); cols = Math.Max(1, int.Parse(p[4]));
            nombre = p.Length > 5 ? p[5] : ""; scale = Math.Max(0.6f, Math.Min(2f, k));
            until = DateTime.Now.AddSeconds(Math.Max(2, secs)); shown = DateTime.Now;
        }
        Start();
    }
    public static void Hide() { lock (lk) { until = DateTime.MinValue; } }
    static void Tick() {
        lock (lk) {
            double left = (until - DateTime.Now).TotalMilliseconds;
            if (hoja == null || left <= -700) { if (visible) { using (System.Drawing.Bitmap e = new System.Drawing.Bitmap(1, 1, System.Drawing.Imaging.PixelFormat.Format32bppPArgb)) Push(e, 0f); visible = false; } return; }
            double inMs = (DateTime.Now - shown).TotalMilliseconds;
            float a = (float)Math.Min(1.0, Math.Min(inMs / 250.0, left >= 0 ? 1.0 : 1.0 + left / 700.0));
            int i = (int)(inMs / 90.0) % n;
            int W = (int)(fw * scale), H = (int)(fh * scale), top = (int)(26 * scale);
            using (System.Drawing.Bitmap bmp = new System.Drawing.Bitmap(W, H + top, System.Drawing.Imaging.PixelFormat.Format32bppPArgb)) {
                using (System.Drawing.Graphics g = System.Drawing.Graphics.FromImage(bmp)) {
                    g.Clear(System.Drawing.Color.Transparent);
                    g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                    g.DrawImage(hoja, new System.Drawing.Rectangle(0, top, W, H), new System.Drawing.Rectangle((i % cols) * fw, (i / cols) * fh, fw, fh), System.Drawing.GraphicsUnit.Pixel);
                    System.Drawing.Color cy = System.Drawing.Color.FromArgb(0, 225, 255);
                    using (System.Drawing.Font f = new System.Drawing.Font("Segoe UI Semibold", 15f * scale, System.Drawing.FontStyle.Bold, System.Drawing.GraphicsUnit.Pixel)) {
                        using (System.Drawing.SolidBrush gl = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(50, cy)))
                            for (int dx = -2; dx <= 2; dx += 2) for (int dy = -2; dy <= 2; dy += 2) if (dx != 0 || dy != 0) g.DrawString(nombre, f, gl, 8 * scale + dx, 2 + dy);
                        using (System.Drawing.SolidBrush br = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(240, 190, 250, 255))) g.DrawString(nombre, f, br, 8 * scale, 2);
                    }
                    using (System.Drawing.Pen ln = new System.Drawing.Pen(System.Drawing.Color.FromArgb(150, cy), 1.5f * scale)) {
                        int y = top - 2; g.DrawLine(ln, 6, y, W * 2 / 3, y);
                    }
                }
                Push(bmp, a);
            }
            visible = true;
        }
    }
    static void Push(System.Drawing.Bitmap bmp, float alpha) {
        System.Drawing.Rectangle sc = System.Windows.Forms.Screen.PrimaryScreen.Bounds;
        int x = sc.Left + (int)(24 * scale), y = sc.Bottom - bmp.Height - (int)(sc.Height * 0.05);
        IntPtr scr = GetDC(IntPtr.Zero), mem = CreateCompatibleDC(scr), hb = IntPtr.Zero, old = IntPtr.Zero;
        try {
            hb = bmp.GetHbitmap(System.Drawing.Color.FromArgb(0)); old = SelectObject(mem, hb);
            PT pos = new PT(); pos.x = x; pos.y = y; SZ size = new SZ(); size.cx = bmp.Width; size.cy = bmp.Height; PT src = new PT();
            BLEND b = new BLEND(); b.op = 0; b.flags = 0; b.alpha = (byte)Math.Max(0, Math.Min(255, (int)(alpha * 255))); b.fmt = 1;
            UpdateLayeredWindow(form.Handle, scr, ref pos, ref size, mem, ref src, 0, ref b, 2);
            SetWindowPos(form.Handle, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
        } finally {
            ReleaseDC(IntPtr.Zero, scr); if (hb != IntPtr.Zero) { SelectObject(mem, old); DeleteObject(hb); } DeleteDC(mem);
        }
    }
}

// Dos hologramas: 0 = ordenes y avisos, 1 = senales de mineria (cada uno en su esquina)
public static class Holo {
    static readonly HoloWin[] w = { new HoloWin("tr"), new HoloWin("bl") };
    public static void Show(int ch, int secs, string b64) { w[ch & 1].Show(secs, b64); }
    public static void Config(int ch, string c, string sc) { w[ch & 1].Config(c, sc); }
    public static void Hide(int ch) { w[ch & 1].Hide(); }
    public static System.Drawing.Bitmap Render(string[] ls, float k, double t) { return HoloWin.Render(ls, k, t); }
}
'@
try {
    Add-Type -TypeDefinition $src -ReferencedAssemblies System.Speech, System.IO.Compression, System.IO.Compression.FileSystem, System.Windows.Forms, System.Drawing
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
            'KEY' { [ProteoCopiloto]::RunReport(($p[1..($p.Length - 1)]) -join ' '); [Console]::Out.WriteLine('DONE') }
            'VOSK' { [ProteoCopiloto]::useVosk = ($p[1] -ne 'off'); if ($p[1] -ne 'off') { [Vosk]::Start($p[1]) } }
            'MIN' { [Console]::Out.WriteLine([ProteoCopiloto]::SetMin($p[1])) }
            'DEST' { [Console]::Out.WriteLine([ProteoCopiloto]::SetDest($p[1])) }
            'CURSOR' { [Console]::Out.WriteLine([ProteoCopiloto]::Cursor()) }
            'RECCLICKS' { [Console]::Out.WriteLine([ProteoCopiloto]::RecClicks([int]$p[1])) }
            'RECSTOP' { [ProteoCopiloto]::RecStop() }
            'HOLO' { [Holo]::Show(0, [int]$p[1], $p[2]) }
            'HOLOM' { [Holo]::Show(1, [int]$p[1], $p[2]) }
            'HOLOCFG' { [Holo]::Config(0, $p[1], $p[2]) }
            'HOLOMCFG' { [Holo]::Config(1, $p[1], $p[2]) }
            'HOLOOFF' { [Holo]::Hide(0); [Holo]::Hide(1); [ShipHolo]::Hide() }
            'HOLONAVE' { [ShipHolo]::Show([int]$p[1], $p[2]) }
            'TTS' { [ProteoCopiloto]::Speak($p[1]) }
            'PLAY' { [ProteoCopiloto]::PlayFile((($p[1..($p.Length - 1)]) -join ' ')) }
            'SHIPS' { [Console]::Out.WriteLine([ProteoCopiloto]::SetShips($p[1])) }
            'LOGWATCH' { [Console]::Out.WriteLine([ProteoCopiloto]::WatchLog(($p[1..($p.Length - 1)]) -join ' ')) }
            'QUIT' { [ProteoCopiloto]::Stop(); exit 0 }
        }
    } catch {
        [Console]::Out.WriteLine('ERR ' + ($_.Exception.Message -replace '\s+', ' '))
    }
    [Console]::Out.Flush()
}
[ProteoCopiloto]::Stop()
