import json
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / 'public' / 'audio'
RATE = 48000
sample_rate, song = wavfile.read(AUDIO / 'suno-song-30.wav')
assert sample_rate == RATE and len(song) == 30 * RATE
effects = np.zeros((30 * RATE, 2))
for index in range(10):
    path = AUDIO / 'sfx' / ('paper-slide-a.wav' if index % 2 else 'paper-slide-b.wav')
    sample_rate, sample = wavfile.read(path)
    sample = sample.astype(np.float64) / 32768
    cue = (180 + 14 + 36 + 4 * index - 0.0792 * index * (index - 1)) / 30
    start = int((cue - (0.335 if index % 2 else 0.145)) * RATE)
    effects[start:start + len(sample)] += sample * 0.17 * (1 - index * 0.045)
sample_rate, marker = wavfile.read(AUDIO / 'sfx' / 'marker.wav')
marker = marker[int(1.35 * RATE):int(1.7 * RATE)].astype(np.float64) / 32768
start = int(20.4 * RATE)
effects[start:start + len(marker)] += marker * 0.35
wavfile.write(AUDIO / 'action-effects.wav', RATE, (np.clip(effects, -1, 1) * 32767).astype(np.int16))
mono = song.astype(np.float64).mean(axis=1) / 32768
bands = [(250, 4000), (70, 650), (400, 6000), (1500, 11000)]
envelopes = []
for low, high in bands:
    signal = sosfilt(butter(3, [low, high], 'bandpass', fs=RATE, output='sos'), mono)
    levels = np.sqrt(np.mean(signal.reshape(900, RATE // 30) ** 2, axis=1))
    levels /= max(0.001, np.percentile(levels, 97))
    envelopes.append(np.clip(levels, 0, 1).round(4).tolist())
(AUDIO / 'envelopes.json').write_text(json.dumps({'voices': envelopes, 'basis': 'Frequency-band RMS of the selected Suno stereo mix; these are visualizers, not isolated singer stems.'}))
print('Prepared action-only effects and music-driven visualizer envelopes for the selected Suno song.')
