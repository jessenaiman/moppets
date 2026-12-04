import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.io import wavfile

from build_voice_auditions import request, save_json


ROOT = Path(__file__).resolve().parents[1]


def main():
    previous = json.loads((ROOT / 'public/production/voice-direction-episode-r2.json').read_text())
    original = json.loads((ROOT / 'public/production/voice-direction-episode.json').read_text())
    for role in previous['roles'].values():
        role['modelSize'] = '1.7B'
    name = 'Studio 404 · Little Room · Patch Own Synthetic Cork R3'
    profiles = request('/profiles')
    profile = next((profile for profile in profiles if profile['name'] == name), None)
    if profile is None:
        profile = request('/profiles', {'name': name, 'description': 'Own original synthetic bright corky Patch R3 reference, Cue kept timbre only. No real person or existing performer imitation.', 'language': 'en', 'voice_type': 'cloned', 'default_engine': 'qwen'})
    samples = request(f"/profiles/{profile['id']}/samples")
    if not samples:
        source = ROOT / 'public/audio/voice-patch-anchor-r3/patch-anchor-r3-clean-matched.wav'
        rate, audio = wavfile.read(source)
        reference = ROOT / 'public/audio/voice-anchors/patch-own-synthetic-reference.wav'
        pieces = [audio if index == 0 else np.concatenate([np.zeros(round(rate * .12), dtype=audio.dtype), audio]) for index in range(4)]
        wavfile.write(reference, rate, np.concatenate(pieces))
        reference_text = ' '.join(['First, a short plan!'] * 4)
        result = subprocess.run(['curl', '-fsS', '--max-time', '600', '-F', f'file=@{reference}', '-F', f'reference_text={reference_text}', f"http://127.0.0.1:17600/profiles/{profile['id']}/samples"], capture_output=True, text=True, check=True)
        samples = [json.loads(result.stdout)]
    previous['roles']['Patch'] = {**original['roles']['Patch'], 'name': name, 'profileId': profile['id'], 'engine': 'qwen', 'modelSize': '1.7B'}
    selected = {'tally-end', 'remi-tiny', 'remi-room', 'remi-move', 'remi-more', 'patch-plan', 'patch-begin', 'patch-update', 'patch-which', 'patch-place'}
    previous['lines'] = [line for line in original['lines'] if line['id'] in selected]
    previous['engine'] = 'Voicebox Qwen Base 1.7B, own synthetic references only'
    previous['policy'] = 'Ten previously rejected/inconsistent lines only. Keep Tally trust R2, original Hype/Tally404/check/Remianswer and all Scene06 sources untouched. Patch R3 anchor timbre kept, clipped First onset is not a shipping line.'
    save_json(ROOT / 'public/production/voice-direction-episode-r3.json', previous)
    output = ROOT / 'analysis/voice-anchors/patch-r3-provenance.json'
    save_json(output, {'profile': profile, 'samples': samples, 'reference': 'audio/voice-patch-anchor-r3/patch-anchor-r3-clean-matched.wav', 'review': 'Cue: keep timbre as reference only, not clipped First performance.'})
    print('FINISH_VOICE_DIRECTION_READY', flush=True)


if __name__ == '__main__':
    main()
