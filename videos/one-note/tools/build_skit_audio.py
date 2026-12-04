import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, resample_poly, sosfilt

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
AUDIO = PUBLIC / 'audio' / 'skit'
ANALYSIS = ROOT / 'analysis' / 'skit'
SKILL = Path('/home/jesse/.agents/skills/ffmpeg-skill/scripts')
SCRIPT = json.loads((PUBLIC / 'production/script.json').read_text())
if SCRIPT['phase'] == 'superseded-duration-study':
    raise RuntimeError('The one-minute study is superseded. Lock the longer episode timeline before rebuilding audio.')
RATE = 48000
FPS = SCRIPT['fps']
LENGTH = round(SCRIPT['duration'] * RATE)
AUDIO.mkdir(parents=True, exist_ok=True)
ANALYSIS.mkdir(parents=True, exist_ok=True)


def read_audio(path):
    sample_rate, samples = wavfile.read(path)
    if np.issubdtype(samples.dtype, np.integer):
        samples = samples.astype(np.float64) / (np.iinfo(samples.dtype).max + 1)
    else:
        samples = samples.astype(np.float64)
    if samples.ndim == 1:
        samples = np.column_stack((samples, samples))
    if sample_rate != RATE:
        samples = resample_poly(samples, RATE, sample_rate, axis=0)
    return samples[:, :2]


def save_audio(name, samples):
    wavfile.write(AUDIO / f'{name}.wav', RATE, np.round(np.clip(samples, -0.99, 0.99) * 32767).astype(np.int16))


def place(bus, samples, at, gain=1, fade_in=0.008, fade_out=0.018):
    samples = samples.copy()
    if samples.ndim == 1:
        samples = np.column_stack((samples, samples))
    for amount, beginning in [(fade_in, True), (fade_out, False)]:
        count = min(round(amount * RATE), len(samples) // 2)
        if count > 0:
            if beginning:
                samples[:count] *= np.linspace(0, 1, count)[:, None]
            else:
                samples[-count:] *= np.linspace(1, 0, count)[:, None]
    start = round(at * RATE)
    if start < 0 or start + len(samples) > LENGTH:
        raise ValueError(f'Cue outside timeline: {at} + {len(samples) / RATE}')
    bus[start:start + len(samples)] += samples * gain


def envelope(samples):
    mono = np.mean(samples, axis=1)
    levels = np.sqrt(np.mean(mono.reshape(-1, RATE // FPS) ** 2, axis=1))
    nonzero = levels[levels > 0.001]
    scale = max(0.015, np.percentile(nonzero, 95)) if len(nonzero) else 1
    return np.clip(levels / scale, 0, 1).round(4).tolist()


dialogue = np.zeros((LENGTH, 2))
music = np.zeros_like(dialogue)
effects = np.zeros_like(dialogue)
voice_buses = {}
events = []
for line in SCRIPT['dialogue']:
    raw_path = AUDIO / f"{line['id']}-raw.mp3"
    wav_path = AUDIO / f"{line['id']}-raw.wav"
    text_path = AUDIO / f"{line['id']}.txt"
    text_path.write_text(line['text'] + '\n')
    if not raw_path.exists() or raw_path.stat().st_size == 0:
        subprocess.run(['edge-tts', '--voice', line['voice'], f"--rate={line['rate']}", f"--pitch={line['pitch']}", '--text', line['text'], '--write-media', str(raw_path), '--write-subtitles', str(AUDIO / f"{line['id']}.srt")], check=True)
    if not wav_path.exists():
        result = subprocess.run(['python3', str(SKILL / 'audio.py'), str(raw_path), '-o', str(wav_path), '--json-brief'], check=True, capture_output=True, text=True)
        (ANALYSIS / f"{line['id']}-decode.json").write_text(result.stdout)
    samples = read_audio(wav_path)
    active = np.flatnonzero(np.max(np.abs(samples), axis=1) > 0.009)
    trim_start = max(0, int(active[0]) - 480) if len(active) else 0
    trim_end = min(len(samples), int(active[-1]) + 2400) if len(active) else len(samples)
    samples = samples[trim_start:trim_end]
    samples /= max(0.1, float(np.max(np.abs(samples))))
    timeline = np.arange(len(samples)) / RATE
    samples = sosfilt(butter(2, [150, 6500], btype='bandpass', fs=RATE, output='sos'), samples, axis=0)
    modulation = 0.93 + 0.07 * np.sin(2 * np.pi * (37 if line['actor'] == 'Patch' else 29) * timeline)
    samples *= modulation[:, None]
    samples = np.tanh(samples * 1.15) / 1.15
    bus = voice_buses.setdefault(line['actor'], np.zeros_like(dialogue))
    place(bus, samples, line['at'], 0.52)
    events.append({**line, 'duration': len(samples) / RATE, 'sourceTrimStart': trim_start / RATE, 'end': line['at'] + len(samples) / RATE})
    print(f"Voice {line['id']}: {len(samples) / RATE:.2f}s at {line['at']:.2f}s", flush=True)

for bus in voice_buses.values():
    dialogue += bus
source = read_audio(PUBLIC / SCRIPT['musicSource'])
for edit in SCRIPT['music']:
    if edit['sourceIn'] < 60:
        raise ValueError('Music must start after source time 1:00')
    samples = source[round(edit['sourceIn'] * RATE):round(edit['sourceOut'] * RATE)]
    place(music, samples, edit['at'], edit['gain'], edit['fadeIn'], edit['fadeOut'])

speech_levels = np.max(np.abs(dialogue), axis=1)
duck = np.convolve(speech_levels[::480], np.ones(16) / 16, mode='same')
duck = np.interp(np.arange(LENGTH), np.arange(len(duck)) * 480, duck)
music *= (1 - np.clip(duck * 10, 0, 0.7))[:, None]


def oscillator(frequency, duration, decay=4):
    timeline = np.arange(round(duration * RATE)) / RATE
    waveform = np.sin(2 * np.pi * frequency * timeline) + 0.23 * np.sin(2 * np.pi * frequency * 3 * timeline)
    return np.tanh(waveform * 1.3) * np.minimum(1, timeline * 200) * np.exp(-timeline * decay)


for at, frequency, gain in [(0.1, 90, 0.11), (4, 55, 0.15), (9.85, 140, 0.18), (13.3, 110, 0.12), (22.2, 700, 0.05), (29.4, 95, 0.08), (38.8, 50, 0.12)]:
    place(effects, oscillator(frequency, 0.18, 27), at, gain)
place(effects, oscillator(82.4069, 2.15, 1.8), 39.65, 0.2)
place(effects, oscillator(82.4069, 1.1, 2.5), 46.25, 0.11)
for offset, frequency in enumerate([164.81, 196, 246.94, 329.63, 293.66, 246.94, 329.63]):
    place(effects, oscillator(frequency, 0.3, 9), 57.0 + offset * 0.12, 0.075)
for offset in range(12):
    place(effects, oscillator(350 + offset * 33, 0.06, 50), 27.0 + offset * 0.12, 0.012)

for name, bus in [('dialogue', dialogue), ('music', music), ('effects', effects), ('no-music', dialogue + effects), ('mix', dialogue + effects + music)]:
    save_audio(name, bus)

reactivity = {'fps': FPS, 'frames': SCRIPT['duration'] * FPS, 'voices': {actor: envelope(bus) for actor, bus in voice_buses.items()}, 'music': envelope(music), 'effects': envelope(effects)}
(PUBLIC / 'production/reactivity.json').write_text(json.dumps(reactivity))
(PUBLIC / 'production/dialogue-cues.json').write_text(json.dumps(events, indent=2))
(ANALYSIS / 'audio-edit-decision-list.json').write_text(json.dumps({'sampleRate': RATE, 'duration': SCRIPT['duration'], 'dialogue': events, 'music': SCRIPT['music'], 'musicPhraseReview': 'pending human audition', 'peak': float(np.max(np.abs(dialogue + effects + music)))}, indent=2))
print('Saved reversible 60-second dialogue, music, effects, no-music and mix stems.', flush=True)
