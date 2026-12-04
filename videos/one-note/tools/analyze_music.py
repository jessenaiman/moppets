import json
from pathlib import Path

import librosa
import numpy as np
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1]
destination = ROOT / 'analysis'
destination.mkdir(exist_ok=True)
audio, rate = librosa.load(ROOT / 'public/audio/suno-long.wav', sr=22050, mono=True)
_, percussion = librosa.effects.hpss(audio)
_, beats = librosa.beat.beat_track(y=percussion, sr=rate, tightness=400, units='time')
indices = np.arange(len(beats))
period, phase = np.linalg.lstsq(np.column_stack([indices, np.ones(len(indices))]), beats, rcond=None)[0]
hits = []
for kind, low, high in [('kick', 40, 160), ('snare', 160, 3000), ('hihat', 6000, 10500)]:
    filtered = sosfilt(butter(4, [low, high], btype='bandpass', fs=rate, output='sos'), percussion)
    strength = librosa.onset.onset_strength(y=filtered, sr=rate, hop_length=128)
    times = librosa.onset.onset_detect(onset_envelope=strength, sr=rate, hop_length=128, units='time', backtrack=False)
    hits.extend({'t': float(moment), 's': float(strength[min(len(strength) - 1, round(moment * rate / 128))]), 'k': kind} for moment in times)
cuts = [0]
cut_evidence = []
for target in [6, 13, 19, 25, 30.5, 36.5]:
    nearest_beat = float(beats[np.argmin(abs(beats - target))])
    candidates = [hit for hit in hits if abs(hit['t'] - nearest_beat) < 0.11]
    chosen = min(candidates, key=lambda hit: abs(hit['t'] - nearest_beat)) if candidates else {'t': nearest_beat, 'k': 'detected_beat'}
    frame = round(chosen['t'] * 30)
    cuts.append(frame)
    cut_evidence.append({'target': target, 't': chosen['t'], 'frame': frame, 'kind': chosen['k'], 'quantization_ms': (frame / 30 - chosen['t']) * 1000})
cuts.append(1296)
rms = librosa.feature.rms(y=audio).flatten()
report = {'source': 'public/audio/suno-long.wav', 'bpm': float(60 / period), 't0': float(phase), 'T': float(period), 'max_grid_residual_ms': float(np.max(abs(beats - (phase + indices * period))) * 1000), 'beats': beats.tolist(), 'hits': hits, 'rms': rms.tolist(), 'cuts': cuts, 'cut_evidence': cut_evidence, 'note': 'Cuts anchor to detected local attacks; global fit is descriptive and is not accepted as a constant grid if residuals exceed 15 ms.'}
(destination / 'beat_data.json').write_text(json.dumps(report, indent=2))
print(json.dumps({key: report[key] for key in ['bpm', 't0', 'max_grid_residual_ms', 'cuts', 'cut_evidence']}, indent=2))
