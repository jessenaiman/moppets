import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.io import wavfile


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = json.loads((ROOT / 'public/production/listening-dialogue.json').read_text())
OUTPUT = ROOT / 'public/audio/listening-study'
OUTPUT.mkdir(parents=True, exist_ok=True)
RATE = 48000
SKILL = Path('/home/jesse/.agents/skills/ffmpeg-skill/scripts')


def main():
    length = round(SCRIPT['duration'] * RATE)
    dialogue = np.zeros((length, 2), dtype=np.float64)
    effects = np.zeros_like(dialogue)
    events = []
    for line in SCRIPT['lines']:
        raw = OUTPUT / f"{line['id']}.mp3"
        decoded = OUTPUT / f"{line['id']}.wav"
        if not raw.exists():
            subprocess.run(['edge-tts', '--voice', line['voice'], f"--rate={line['rate']}", f"--pitch={line['pitch']}", '--text', line['text'], '--write-media', str(raw)], check=True)
        if not decoded.exists():
            subprocess.run(['python3', str(SKILL / 'audio.py'), str(raw), '-o', str(decoded), '--sample-rate', str(RATE), '--json-brief'], check=True, capture_output=True, text=True)
        rate, samples = wavfile.read(decoded)
        if rate != RATE:
            raise ValueError(f'Wrong sample rate: {decoded}')
        samples = samples.astype(np.float64) / 32768
        if samples.ndim == 1:
            samples = np.column_stack((samples, samples))
        active = np.flatnonzero(np.max(np.abs(samples), axis=1) > 0.006)
        if not len(active):
            raise ValueError(f'Silent dialogue: {raw}')
        samples = samples[max(0, active[0] - 480):min(len(samples), active[-1] + 2400)]
        samples *= 0.43 / max(0.1, np.max(np.abs(samples)))
        start = round(line['at'] * RATE)
        end = start + len(samples)
        if end > length:
            raise ValueError(f"Dialogue outside scene: {line['id']}")
        dialogue[start:end] += samples
        events.append({**line, 'duration': len(samples) / RATE, 'end': end / RATE})
        print(f"{line['id']}: {len(samples) / RATE:.3f}s", flush=True)
    for previous, following in zip(events, events[1:]):
        if previous['end'] > following['at']:
            raise ValueError(f"Unplanned overlap: {previous['id']} / {following['id']}")
    note = SCRIPT['note']
    time = np.arange(round(note['duration'] * RATE)) / RATE
    tone = np.sin(2 * np.pi * note['frequencyHz'] * time) + 0.21 * np.sin(2 * np.pi * note['frequencyHz'] * 3 * time)
    tone = np.tanh(tone * 1.8) * np.minimum(1, time * 35) * np.exp(-time * 1.9) * 0.19
    start = round(note['at'] * RATE)
    effects[start:start + len(tone)] += tone[:, None]
    mix = dialogue + effects
    if not np.isfinite(mix).all() or np.max(np.abs(mix)) >= 1:
        raise ValueError('Non-finite or clipped study mix')
    for name, samples in [('dialogue', dialogue), ('effects', effects), ('mix', mix)]:
        wavfile.write(OUTPUT / f'{name}.wav', RATE, np.round(samples * 32767).astype(np.int16))
    (OUTPUT / 'cues.json').write_text(json.dumps({'duration': SCRIPT['duration'], 'sampleRate': RATE, 'dialogue': events, 'note': note, 'peak': float(np.max(np.abs(mix))), 'review': 'Pending human audition; measurements are not listening.'}, indent=2))
    print('Saved reversible19s listening dialogue/effects study; no music.', flush=True)


if __name__ == '__main__':
    main()
