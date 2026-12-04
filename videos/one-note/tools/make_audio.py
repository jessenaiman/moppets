import json
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, resample_poly, sosfilt

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / 'public' / 'audio'
RATE = 48000
LENGTH = RATE * 30
RANDOM = np.random.default_rng(404)
score = np.zeros((LENGTH, 2), dtype=np.float64)
voices = [np.zeros((LENGTH, 2), dtype=np.float64) for index in range(4)]
effects = np.zeros((LENGTH, 2), dtype=np.float64)
events = []


def place(bus, sample, at, gain=1, pan=0):
    start = int(at * RATE)
    audio = np.asarray(sample)
    end = min(LENGTH, start + len(audio))
    if end <= start:
        return
    stereo = np.column_stack((audio * np.sqrt((1 - pan) / 2), audio * np.sqrt((1 + pan) / 2))) if audio.ndim == 1 else audio
    bus[start:end] += stereo[:end - start] * gain


def note(midi, duration, kind='bell'):
    timeline = np.arange(int(duration * RATE)) / RATE
    frequency = 440 * 2 ** ((midi - 69) / 12)
    if kind == 'bass':
        signal = np.sin(2 * np.pi * frequency * timeline) + 0.25 * np.sin(4 * np.pi * frequency * timeline)
        envelope = (1 - np.exp(-timeline * 160)) * np.exp(-timeline * 6)
    elif kind == 'pluck':
        signal = sum(np.sin(2 * np.pi * frequency * harmonic * timeline) / harmonic ** 1.5 * np.exp(-timeline * harmonic * 1.4) for harmonic in range(1, 7))
        envelope = (1 - np.exp(-timeline * 450)) * np.exp(-timeline * 3)
    else:
        signal = np.sin(2 * np.pi * frequency * timeline) + 0.35 * np.sin(2 * np.pi * frequency * 3.99 * timeline) * np.exp(-timeline * 5)
        envelope = (1 - np.exp(-timeline * 500)) * np.exp(-timeline * 3)
    tail = np.minimum(1, (duration - timeline) / 0.04)
    return signal * envelope * tail


def voice(name, ratio=1):
    sample_rate, sample = wavfile.read(AUDIO / f'{name}-raw.wav')
    sample = sample.astype(np.float64) / (32768 if sample.dtype == np.int16 else 1)
    if sample.ndim == 2:
        sample = sample.mean(axis=1)
    sample = resample_poly(sample, RATE, sample_rate)
    active = np.flatnonzero(np.abs(sample) > 0.012)
    if len(active):
        sample = sample[max(0, active[0] - 600):min(len(sample), active[-1] + 1500)]
    if ratio != 1:
        length = int(len(sample) / ratio)
        sample = np.interp(np.linspace(0, len(sample) - 1, length), np.arange(len(sample)), sample)
    sample /= max(0.15, np.max(np.abs(sample)))
    fade = min(500, len(sample) // 5)
    sample[:fade] *= np.linspace(0, 1, fade)
    sample[-fade:] *= np.linspace(1, 0, fade)
    return sample


samples = [voice('spool', 1.08), voice('bram', 0.8), voice('luma', 0.94), voice('tick', 1.6)]
for actor, at, gain in [(0, 2.65, 0.44), (1, 5.1, 0.42), (0, 7.4, 0.25), (1, 8.0, 0.3), (2, 8.5, 0.32), (3, 9.5, 0.22), (0, 12.0, 0.24), (2, 13.5, 0.28), (1, 15.0, 0.3), (0, 18.2, 0.3), (1, 18.7, 0.32), (2, 19.2, 0.32), (3, 19.8, 0.46), (3, 22.1, 0.28), (0, 22.7, 0.25), (1, 23.0, 0.28), (2, 23.4, 0.28)]:
    sample = samples[actor]
    if actor == 3:
        sample = sample[:int(RATE * 0.27)]
    place(voices[actor], sample, at, gain, [-0.3, -0.12, 0.18, 0.35][actor])
    events.append({'actor': actor, 'at': at, 'duration': len(sample) / RATE, 'gain': gain})

for chord_index, at in enumerate([24.0, 25.0, 26.0, 27.0]):
    for actor, ratio in enumerate([1, 0.7, 1.25, 1.5]):
        source = samples[actor][:int(RATE * 0.65)]
        pitched = np.interp(np.linspace(0, len(source) - 1, int(len(source) / ratio)), np.arange(len(source)), source)
        place(voices[actor], pitched, at + actor * 0.025, 0.18 if actor < 3 else 0.08, [-0.4, -0.15, 0.15, 0.4][actor])
place(voices[3], samples[3][:int(RATE * 0.24)], 29.1, 0.23, 0.2)

chords = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]]
for beat in range(44):
    at = 6 + beat * 0.5
    if 20.1 <= at < 22.1:
        continue
    chord = chords[(beat // 4) % len(chords)]
    root = chord[0] - 24
    place(score, note(root if beat % 2 == 0 else root + 7, 0.65, 'bass'), at, 0.15)
    for chord_tone in chord:
        place(score, note(chord_tone, 0.7, 'pluck'), at + (0.25 if beat % 2 == 0 else 0), 0.033, (chord_tone % 5 - 2) * 0.18)
    if beat >= 8:
        melody = [76, 74, 72, 71, 69, 72, 74, 67][beat % 8]
        place(score, note(melody, 0.48), at + 0.25, 0.075, 0.25)
    noise = RANDOM.standard_normal(int(RATE * 0.13))
    noise = sosfilt(butter(2, 5000, 'highpass', fs=RATE, output='sos'), noise)
    noise *= np.exp(-np.arange(len(noise)) / RATE * 45)
    place(score, noise, at, 0.015 if beat % 2 == 0 else 0.027, -0.3)

for chord_tone in [48, 55, 60, 64, 67, 72]:
    place(score, note(chord_tone, 2.4, 'pluck'), 27.9, 0.07, (chord_tone % 5 - 2) * 0.1)

for bus in [score, *voices]:
    for delay, gain in [(0.065, 0.1), (0.11, 0.06), (0.19, 0.035)]:
        offset = int(delay * RATE)
        bus[offset:] += bus[:-offset].copy() * gain

freeze_start = int(20.1 * RATE)
freeze_end = int(22.1 * RATE)
for bus in [score, *voices]:
    bus[freeze_start:freeze_end] = 0
    bus[freeze_start - 600:freeze_start] *= np.linspace(1, 0, 600)[:, None]
    bus[freeze_end:freeze_end + 600] *= np.linspace(0, 1, 600)[:, None]

for cue, gain, duration in [(0.08, 0.12, 0.07), (4.73, 0.08, 0.06), (7.67, 0.08, 0.1), (10.0, 0.07, 0.08), (20.1, 0.07, 0.06), (24.2, 0.1, 0.1), (26.67, 0.16, 0.15)]:
    place(effects, note(42, duration, 'bass'), cue, gain)

voice_mix = sum(voices) + effects
for index in range(10):
    sample_rate, paper = wavfile.read(AUDIO / 'sfx' / ('paper-slide-a.wav' if index % 2 else 'paper-slide-b.wav'))
    paper = paper.astype(np.float64) / 32768
    cue = 180 + 14 + 36 + 4 * index - 0.0792 * index * (index - 1)
    place(voice_mix, paper, cue / 30 - (0.335 if index % 2 else 0.145), 0.26 * (1 - index * 0.045))
sample_rate, marker = wavfile.read(AUDIO / 'sfx' / 'marker.wav')
marker = marker.astype(np.float64) / 32768
marker = marker[int(1.35 * RATE):int(1.7 * RATE)]
place(voice_mix, marker, 20.4, 0.8)
for name, bus in [('original-score', score), ('voices-and-effects', voice_mix)]:
    bus[-RATE // 5:] *= np.linspace(1, 0, RATE // 5)[:, None]
    peak = np.max(np.abs(bus))
    if peak > 0.85:
        bus *= 0.85 / peak
    wavfile.write(AUDIO / f'{name}.wav', RATE, (bus * 32767).astype(np.int16))

envelopes = []
for bus in voices:
    frames = bus.mean(axis=1).reshape(900, RATE // 30)
    levels = np.sqrt(np.mean(frames ** 2, axis=1))
    levels /= max(0.01, np.percentile(levels[levels > 0.001], 95))
    envelopes.append(np.clip(levels, 0, 1).round(4).tolist())
(AUDIO / 'envelopes.json').write_text(json.dumps({'voices': envelopes}))
(AUDIO / 'voice-events.json').write_text(json.dumps(events, indent=2))
print('Created original 30-second stereo score and voice/effect stems at 48 kHz.')
