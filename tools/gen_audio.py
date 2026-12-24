"""Generate small procedural horror ambience SFX (mono 16-bit WAV, 16 kHz):
  assets/sfx/night.wav     - seamless 12 s eerie wind + low drone loop
  assets/sfx/heartbeat.wav - seamless 1.1 s double heartbeat loop (volume driven by alarm)
Run: python tools/gen_audio.py
"""
import os
import wave
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SFX = os.path.join(ROOT, 'assets', 'sfx')
SR = 16000


def save_wav(name, samples):
    p = os.path.join(SFX, name)
    data = np.clip(samples, -1.0, 1.0)
    pcm = (data * 32767.0).astype('<i2')
    with wave.open(p, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print('wrote', p, len(pcm), 'samples', round(os.path.getsize(p) / 1024, 1), 'KB')


def gen_night():
    T = 12.0
    N = int(SR * T)
    t = np.arange(N) / SR
    rng = np.random.default_rng(7)

    def periodic_band(lo, hi, spread=0.45):
        x = rng.standard_normal(N)
        X = np.fft.rfft(x)
        f = np.fft.rfftfreq(N, 1.0 / SR)
        fc = np.sqrt(lo * hi)
        H = np.exp(-0.5 * ((np.log(np.maximum(f, 1.0)) - np.log(fc)) / (spread * np.log(hi / lo))) ** 2)
        H[f < 18] = 0.0
        y = np.fft.irfft(X * H, N)
        return y / (np.max(np.abs(y)) + 1e-9)

    def lfo(k, phase):
        return np.sin(2 * np.pi * k * t / T + phase)

    # howling wind: broad low band with slow gusts + a whistling resonant band
    wind = periodic_band(55, 380, 0.5)
    gust = 0.55 + 0.24 * lfo(1, 0.3) + 0.14 * lfo(2, 1.2) + 0.07 * lfo(4, 2.4)
    whistle = periodic_band(430, 920, 0.28) * (0.28 + 0.22 * lfo(2, 0.7) + 0.09 * lfo(3, 2.1)) ** 2
    rumble = periodic_band(24, 70, 0.5)
    # low sub drone with slow beating (frequencies are multiples of 1/T for a seamless loop)
    drone = (0.26 * np.sin(2 * np.pi * 55.0 * t) + 0.18 * np.sin(2 * np.pi * 55.0 * t + 0.6 * lfo(1, 0.4)) +
             0.16 * np.sin(2 * np.pi * 82.5 * t + 0.9 * lfo(2, 1.9)) + 0.12 * np.sin(2 * np.pi * 41.25 * t))
    # faint eerie high resonance
    eerie = 0.045 * np.sin(2 * np.pi * 220.0 * t + 0.8 * lfo(1, 2.2)) * (0.5 + 0.5 * lfo(2, 0.1))
    mix = 0.55 * wind * gust + 0.34 * whistle + 0.42 * rumble * (0.6 + 0.25 * lfo(1, 4.0)) + 0.30 * drone + eerie
    mix /= np.max(np.abs(mix)) + 1e-9
    mix *= 0.72
    save_wav('night.wav', mix)


def gen_heartbeat():
    T = 1.1
    N = int(SR * T)
    t = np.arange(N) / SR
    out = np.zeros(N)

    def thump(t0, amp, f=54.0, decay=13.0):
        m = t >= t0
        tt = t[m] - t0
        env = np.exp(-decay * tt) * (1.0 - np.exp(-90.0 * tt))
        # tiny pitch drop for a chesty thud
        ph = 2 * np.pi * (f * tt - 7.0 * tt * tt)
        out[m] += amp * np.sin(ph) * env + amp * 0.18 * np.exp(-decay * 2.2 * tt) * np.sin(2 * np.pi * 105.0 * tt)

    thump(0.05, 1.0)
    thump(0.31, 0.68)
    out = np.tanh(out * 1.4)
    out /= np.max(np.abs(out)) + 1e-9
    out *= 0.82
    save_wav('heartbeat.wav', out)


if __name__ == '__main__':
    os.makedirs(SFX, exist_ok=True)
    gen_night()
    gen_heartbeat()
