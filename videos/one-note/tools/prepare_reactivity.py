import json
import math
from pathlib import Path

import librosa
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1]
for source, name in [('suno-long.wav', 'film'), ('hold-for-four-oh-five.wav', 'hold405')]:
    rate, samples = wavfile.read(ROOT / 'public/audio' / source)
    mono = samples.astype(np.float64).mean(axis=1) / 32768
    frames = math.ceil(len(mono) / rate * 30)
    frame_samples = rate // 30
    energy = []
    for low, high in [(40, 160), (160, 1300), (1300, 6000), (6000, 11000)]:
        filtered = sosfilt(butter(3, [low, high], btype='bandpass', fs=rate, output='sos'), mono)
        filtered = np.pad(filtered, (0, frames * frame_samples - len(filtered)))
        levels = np.sqrt(np.mean(filtered.reshape(frames, frame_samples) ** 2, axis=1))
        energy.append(np.clip(levels / max(0.001, np.percentile(levels, 97)), 0, 1).round(4).tolist())
    reduced = librosa.resample(mono, orig_sr=rate, target_sr=22050)
    _, percussion = librosa.effects.hpss(reduced)
    tempo, beats = librosa.beat.beat_track(y=percussion, sr=22050, tightness=400, units='time')
    strength = librosa.onset.onset_strength(y=percussion, sr=22050, hop_length=128)
    attacks = librosa.onset.onset_detect(onset_envelope=strength, sr=22050, hop_length=128, units='time')
    seconds = []
    for start in range(math.floor(len(mono) / rate)):
        window = mono[start * rate:(start + 1) * rate]
        seconds.append({'t': start, 'rms_db': round(float(20 * np.log10(max(1e-8, np.sqrt(np.mean(window ** 2))))), 2)})
    report = {'source': source, 'fps': 30, 'duration': len(mono) / rate, 'energy': energy, 'beats': beats.tolist(), 'attacks': attacks.tolist(), 'detected_tempo': float(np.asarray(tempo).reshape(-1)[0]), 'basis': 'Measured stereo-mix frequency-band RMS and percussion beat detection; not separated singer stems. Use local attacks rather than assuming the requested BPM.'}
    (ROOT / f'public/audio/reactivity-{name}.json').write_text(json.dumps(report))
    analysis = ROOT / 'analysis'
    analysis.mkdir(exist_ok=True)
    (analysis / f'{name}-energy.json').write_text(json.dumps({'seconds': seconds, 'attacks': attacks.tolist(), 'beats': beats.tolist(), 'tempo': report['detected_tempo']}, indent=2))
    quiet = sorted([item for item in seconds if item['t'] >= 60], key=lambda item: item['rms_db'])[:12]
    print(json.dumps({'name': name, 'duration': report['duration'], 'tempo': report['detected_tempo'], 'quiet_seconds_after_60': quiet}))
