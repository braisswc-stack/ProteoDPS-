#!/usr/bin/env python3
"""Voz de la copiloto de ProteoDPS («4a, menos interferencia»).

Voz femenina castellana (Piper es_ES-sharvard, hablante F), lenta y seca, bajada a ~95 Hz
y pasada por un vocoder de tono fijo con un poco de interferencia de radio.

  pip install piper-tts scipy soundfile numpy
  Modelo: es_ES-sharvard-medium.onnx (+ .onnx.json) de rhasspy/piper-voices
  python3 generar_voz.py MODELO.onnx "Comandante. Motores encendidos." salida.wav
"""
import sys, subprocess, tempfile, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, stft, istft, resample

# Ajustes de la voz elegida
VELOCIDAD = 1.35     # >1 más lenta
TONO = 0.62          # factor de tono (sale a ~95 Hz)
F0 = 95              # tono fijo del vocoder (Hz)
MEZCLA_ROBOT = 0.7   # 0 = voz natural, 1 = robot puro
ANILLO = 0.07        # vibración metálica
NIVELES = 120        # menos niveles = más crujido digital
BANDA = (150, 5500)  # filtro de radio (Hz)

def sintetizar(modelo, texto, sr_out):
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        subprocess.run(['piper', '-m', modelo, '--speaker', '1', '--length-scale', str(VELOCIDAD),
                        '--noise-scale', '0.3', '--noise-w', '0.3', '--sentence-silence', '0.45',
                        '-f', f.name], input=texto.encode(), check=True, capture_output=True)
        x, sr = sf.read(f.name)
    return x / np.abs(x).max(), sr

def norm(y): return .9 * y / np.abs(y).max()

def procesar(x, sr):
    def pitch(y, f):
        z = resample(y, int(len(y) / f)); w = int(.03 * sr); h = w // 2
        out = np.zeros(len(y) + w); win = np.hanning(w)
        for i in range(0, len(y) - w, h):
            j = min(int(i / f), len(z) - w); out[i:i + w] += z[j:j + w] * win
        return out[:len(y)]
    def vocoder(y, f0):
        t = np.arange(len(y)) / sr; car = 2 * ((t * f0) % 1) - 1
        _, _, S = stft(y, sr, nperseg=1024); _, _, C = stft(car, sr, nperseg=1024)
        k = np.ones(9) / 9
        env = np.apply_along_axis(lambda c: np.convolve(c, k, 'same'), 0, np.abs(S))
        _, o = istft(C / (np.abs(C) + 1e-6) * env, sr, nperseg=1024); return o[:len(y)]
    def puerta(y):
        n = int(.015 * sr); e = np.sqrt(np.convolve(y**2, np.ones(n) / n, 'same'))
        g = np.clip((e / e.max() - .01) / .03, 0, 1); return y * np.convolve(g, np.ones(n) / n, 'same')
    p = pitch(x, TONO); t = np.arange(len(p)) / sr
    y = (1 - MEZCLA_ROBOT) * norm(p) + MEZCLA_ROBOT * norm(vocoder(p, F0))
    y = (1 - ANILLO) * y + ANILLO * y * np.sin(2 * np.pi * 48 * t)
    d = int(sr * .0105); y[d:] += .18 * y[:-d]
    y = np.round(norm(y) * NIVELES) / NIVELES
    y = sosfilt(butter(4, BANDA, 'band', fs=sr, output='sos'), y)
    return norm(puerta(y))

if __name__ == '__main__':
    modelo, texto, salida = sys.argv[1:4]
    x, sr = sintetizar(modelo, texto, None)
    sf.write(salida, procesar(x, sr), sr)
