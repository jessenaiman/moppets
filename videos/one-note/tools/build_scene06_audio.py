import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.io import wavfile


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
OUTPUT = PUBLIC / 'audio/scene06-r5'
ANALYSIS = ROOT / 'analysis/scene06-r5'
RATE = 24000
DURATION = 19
SKILL = Path('/home/jesse/.agents/skills/ffmpeg-skill/scripts')


def read_pcm(path):
    rate, samples = wavfile.read(path)
    if rate != RATE or samples.dtype != np.int16 or samples.ndim != 1:
        raise ValueError(f'Expected original mono 24kHz PCM16: {path}')
    return samples


def write_pcm(path, samples):
    if not np.isfinite(samples).all() or np.max(np.abs(samples)) >= 1:
        raise ValueError(f'Non-finite or clipped stem: {path}')
    wavfile.write(path, RATE, np.round(samples * 32767).astype(np.int16))


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    ANALYSIS.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((PUBLIC / 'production/voice-auditions-r5.json').read_text())
    cast = {actor['id']: actor for actor in manifest['cast']}
    selected = [
        ('fuzz-opener', 'Fuzz', "I've got one.", 'audio/scene06-r5/fuzz-opener-trimmed.wav', 0.25, 0, 2),
        ('shelf-again', 'Shelf', 'Again?', 'audio/scene06-r5/shelf-again.wav', 6.25, 0.483, 0),
        ('fuzz-reply', 'Fuzz', cast['fuzz']['text'], cast['fuzz']['hardware'], 8.0, 0, 0),
        ('shelf-liked', 'Shelf', 'I liked that one.', 'audio/scene06-r5/shelf-liked.wav', 10.7, 0.25, 0),
        ('gruff-one', 'Gruff', cast['gruff']['text'], cast['gruff']['hardware'], 14.0, 0, 0),
    ]
    dialogue = np.zeros(round(DURATION * RATE), dtype=np.float64)
    effects = np.zeros_like(dialogue)
    events = []
    previous_end = 0
    for cue_id, actor, text, source, onset, source_onset, gain_db in selected:
        path = PUBLIC / source
        samples = read_pcm(path)
        start = round((onset - source_onset) * RATE)
        end = start + len(samples)
        if start < previous_end or start < 0 or end > len(dialogue):
            raise ValueError(f'Overlapping or out-of-scene cue: {cue_id}')
        dialogue[start:end] += samples.astype(np.float64) / 32768 * 10 ** (gain_db / 20)
        events.append({'id': cue_id, 'actor': actor, 'text': text, 'src': source,
                       'sourceSHA256': hashlib.sha256(path.read_bytes()).hexdigest(),
                       'at': start / RATE, 'duration': len(samples) / RATE, 'end': end / RATE,
                       'wordOnsetTarget': onset, 'sourceWordOnsetEstimate': source_onset, 'clipGainDb': gain_db,
                       'onsetBasis': 'Cue audition and measured Shelf pause boundaries; not phoneme alignment or lip sync'})
        previous_end = end

    note_at = 2.9
    note_duration = 2.1
    time = np.arange(round(note_duration * RATE)) / RATE
    tone = np.sin(2 * np.pi * 82.4069 * time) + 0.21 * np.sin(2 * np.pi * 82.4069 * 3 * time)
    tone = np.tanh(tone * 1.8) * np.minimum(1, time * 35) * np.exp(-time * 1.9) * 0.19
    tone[-1200:] *= np.linspace(1, 0, 1200)
    start = round(note_at * RATE)
    effects[start:start + len(tone)] += tone

    key_at = 16.3
    time = np.arange(round(0.7 * RATE)) / RATE
    key = (np.sin(2 * np.pi * 329.6276 * time) + 0.15 * np.sin(2 * np.pi * 659.2552 * time))
    key *= np.minimum(1, time / 0.035) * np.exp(-time * 5) * 0.075
    key[-1200:] *= np.linspace(1, 0, 1200)
    start = round(key_at * RATE)
    effects[start:start + len(key)] += key
    if events[0]['end'] >= note_at or note_at + note_duration >= events[1]['at'] or events[-1]['end'] >= key_at:
        raise ValueError('The note, listening pockets and keyboard answer overlap dialogue')

    write_pcm(OUTPUT / 'dialogue-balanced.wav', dialogue)
    write_pcm(OUTPUT / 'effects-balanced.wav', effects)
    result = subprocess.run(['python3', str(SKILL / 'audio.py'), str(OUTPUT / 'dialogue-balanced.wav'),
                             '--effects', str(OUTPUT / 'effects-balanced.wav'), '--effects-volume', '0',
                             '--sample-rate', '48000', '--stereo', '-o', str(OUTPUT / 'mix-balanced.wav'),
                             '--json', '--overwrite'], capture_output=True, text=True)
    (ANALYSIS / 'mix-balanced-result.json').write_text(result.stdout)
    if result.returncode:
        raise RuntimeError(result.stderr + result.stdout)
    output_rate, output_samples = wavfile.read(OUTPUT / 'mix-balanced.wav')
    if output_rate != 48000 or output_samples.shape != (DURATION * 48000, 2):
        raise ValueError('Preview mix sample count, rate or stereo layout differs from the scene budget')
    plan = {'revision': 'scene06-r5', 'status': 'assembled-preview-pending-contextual-listening',
            'durationSeconds': DURATION, 'sampleRate': output_rate, 'sampleFrames': len(output_samples),
            'fromEpisodeSeconds': 98, 'dialogue': events,
            'sounds': [{'at': note_at, 'duration': note_duration, 'frequencyHz': 82.4069,
                        'source': 'Original amplifier-like oscillator note; body produces the sound, no real guitar strings'},
                       {'at': key_at, 'duration': 0.7, 'frequencyHz': 329.6276,
                        'source': 'Original single quiet keyboard answer for Thrum; not a song or CHIMERA voice'}],
            'previewSrc': 'audio/scene06-r5/mix-balanced.wav', 'previousPreviewSrc': 'audio/scene06-r5/mix.wav',
            'peak': float(np.max(np.abs(output_samples.astype(np.float64))) / 32768),
            'review': 'Cue keeps isolated performances and reports the first contextual mix cohesive, well-paced, clean and no laughter. This version applies his requested +2dB opener-only clip gain. Picture-sync windows, room tone and amp-color polish remain for later; no final-master, animation or lip-sync approval.'}
    (PUBLIC / 'production/scene06-r5.json').write_text(json.dumps(plan, indent=2) + '\n')
    print('SCENE06_PREVIEW_READY 19s / 912000 samples / 48kHz stereo', flush=True)


if __name__ == '__main__':
    main()
