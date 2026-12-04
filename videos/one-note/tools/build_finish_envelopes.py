import json
from pathlib import Path

import numpy as np
from scipy.io import wavfile


ROOT = Path(__file__).resolve().parents[1]


def envelope(path):
    rate, audio = wavfile.read(path)
    scale = np.iinfo(audio.dtype).max if np.issubdtype(audio.dtype, np.integer) else 1
    values = audio.astype(np.float64) / scale
    if values.ndim > 1:
        values = values.mean(axis=1)
    windows = [values[round(index * rate / 30):round((index + 1) * rate / 30)] for index in range(int(np.ceil(len(values) * 30 / rate)))]
    levels = np.array([np.sqrt(np.mean(window ** 2)) if len(window) else 0 for window in windows])
    divisor = max(.01, float(np.quantile(levels, .95)))
    return [round(float(min(1, value / divisor)), 4) for value in levels]


def main():
    files = {
        'hype': 'audio/voice-episode/hype-done-clean-matched.wav',
        'fuzzOpener': 'audio/scene06-r5/fuzz-opener-trimmed.wav',
        'fuzzReply': 'audio/voice-r4/fuzz-clean-matched.wav',
        'scene06': 'audio/scene06-r5/dialogue-balanced.wav',
        'ending': 'audio/little-room-ending-v3/mix.wav',
    }
    output = {'fps': 30, 'method': 'Actual source WAV RMS in 1/30s windows, normalized to source 95th percentile. No music or invented network waveform.', 'sources': files}
    for name, source in files.items():
        output[name] = envelope(ROOT / 'public' / source)
    (ROOT / 'public/production/finish-envelopes.json').write_text(json.dumps(output) + '\n')
    print('FINISH_ENVELOPES_READY')


if __name__ == '__main__':
    main()
