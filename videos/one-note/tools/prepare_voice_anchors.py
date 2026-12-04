import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.io import wavfile

from build_voice_auditions import request, save_json


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
OUTPUT = PUBLIC / 'audio/voice-anchors'
ANALYSIS = ROOT / 'analysis/voice-anchors'


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    ANALYSIS.mkdir(parents=True, exist_ok=True)
    source = json.loads((PUBLIC / 'production/voice-direction-episode.json').read_text())
    anchors = [
        ('Tally', ['tally-404', 'tally-check'], 'Where did our four oh four go? I\'ll check the other end.'),
        ('Remi', ['remi-answer'] * 6, ' '.join(['Did it answer?'] * 6)),
    ]
    profiles = request('/profiles')
    evidence = []
    roles = {}
    for actor, clips, text in anchors:
        pieces = []
        for clip in clips:
            rate, samples = wavfile.read(PUBLIC / f'audio/voice-episode/{clip}-clean-matched.wav')
            if rate != 24000 or samples.dtype != np.int16 or samples.ndim != 1:
                raise ValueError('Expected own original clean 24kHz synthetic source')
            if pieces:
                pieces.append(np.zeros(2880, dtype=np.int16))
            pieces.append(samples)
        path = OUTPUT / f'{actor.lower()}-own-synthetic-reference.wav'
        wavfile.write(path, 24000, np.concatenate(pieces))
        name = f'Studio 404 · Little Room · {actor} Own Synthetic Anchor'
        profile = next((profile for profile in profiles if profile['name'] == name), None)
        if profile is None:
            profile = request('/profiles', {'name': name, 'description': 'Reference-anchored original synthetic performance generated in this film project. No real person or existing fictional performer cloned.', 'language': 'en', 'voice_type': 'cloned', 'default_engine': 'qwen'})
            profiles.append(profile)
        samples = request(f"/profiles/{profile['id']}/samples")
        if not samples:
            result = subprocess.run(['curl', '-fsS', '--max-time', '600', '-F', f'file=@{path}', '-F', f'reference_text={text}', f"http://127.0.0.1:17600/profiles/{profile['id']}/samples"], capture_output=True, text=True, check=True)
            samples = [json.loads(result.stdout)]
        evidence.append({'actor': actor, 'profile': profile, 'samples': samples, 'sourceClips': clips, 'referenceText': text, 'method': 'Concatenated OWN original clean synthetic takes, with 120ms quiet separators. Remi repeated transparently to provide sufficient reference duration; no new words or real speaker sample.'})
        roles[actor] = {**source['roles'][actor], 'name': name, 'profileId': profile['id'], 'engine': 'qwen', 'modelSize': '0.6B'}
    revised = {'tally-trust', 'tally-end', 'remi-tiny', 'remi-room', 'remi-move', 'remi-more'}
    direction = {'engine': 'Voicebox Qwen Base 0.6B anchored to own kept synthetic performances', 'policy': 'Only six Cue-rejected lines regenerated. Kept originals and source profiles unchanged. New reference-anchored profiles contain only project-created original synthetic audio, not real-person or existing-character cloning. Personality rewriting off.', 'roles': roles, 'lines': [line for line in source['lines'] if line['id'] in revised]}
    save_json(PUBLIC / 'production/voice-direction-episode-r2.json', direction)
    save_json(ANALYSIS / 'provenance.json', evidence)
    print('SYNTHETIC_VOICE_ANCHORS_READY', flush=True)


if __name__ == '__main__':
    main()
