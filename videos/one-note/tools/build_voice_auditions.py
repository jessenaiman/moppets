import argparse
import hashlib
import json
import subprocess
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
API = 'http://127.0.0.1:17600'
RECORDS = ROOT / 'analysis/voice-r3'
OUTPUT = ROOT / 'public/audio/voice-r3'
MANIFEST = ROOT / 'public/production/voice-auditions-r3.json'


def request(route, payload=None, timeout=60):
    data = json.dumps(payload).encode() if payload is not None else None
    call = urllib.request.Request(API + route, data=data, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(call, timeout=timeout) as response:
        return json.load(response)


def save_json(path, value):
    path.write_text(json.dumps(value, indent=2) + '\n')


def await_generation(generation):
    if generation['status'] == 'completed':
        return generation
    if generation['status'] in ('failed', 'cancelled'):
        raise RuntimeError(generation.get('error') or generation['status'])
    with urllib.request.urlopen(API + f"/generate/{generation['id']}/status", timeout=1800) as response:
        for line in response:
            if not line.startswith(b'data:'):
                continue
            event = json.loads(line[5:].strip())
            print(json.dumps({'generation': generation['id'], 'event': event}), flush=True)
            if event.get('status') in ('completed', 'failed', 'cancelled'):
                final = request('/history/' + generation['id'])
                if final['status'] != 'completed':
                    raise RuntimeError(final.get('error') or final['status'])
                return final
    raise RuntimeError('Generation stream ended without completion; retain the id and reconcile, do not blindly resubmit.')


def download(route, path):
    if path.exists():
        return
    with urllib.request.urlopen(API + route, timeout=120) as response:
        payload = response.read()
    if not payload.startswith(b'RIFF'):
        raise ValueError('Expected WAV audio from Voicebox')
    path.write_bytes(payload)


def match_level(source):
    output = source.with_name(source.stem + '-matched.wav')
    if not output.exists():
        result = subprocess.run(['python3', '/home/jesse/.agents/skills/ffmpeg-skill/scripts/loudness.py', str(source), '-I', '-20', '--tp', '-2', '-o', str(output), '--json'], capture_output=True, text=True)
        (RECORDS / (source.stem + '-loudness.json')).write_text(result.stdout)
        if result.returncode:
            raise RuntimeError(result.stderr + result.stdout)
    return output


def main():
    global RECORDS, OUTPUT, MANIFEST
    parser = argparse.ArgumentParser()
    parser.add_argument('--revision', choices=['r3', 'r4', 'r5', 'episode', 'episode-r2', 'episode-r3', 'patch-anchor', 'patch-anchor-r3'], default='r3')
    revision = parser.parse_args().revision
    RECORDS = ROOT / f'analysis/voice-{revision}'
    OUTPUT = ROOT / f'public/audio/voice-{revision}'
    MANIFEST = ROOT / f'public/production/voice-auditions-{revision}.json'
    RECORDS.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    direction = json.loads((ROOT / f'public/production/voice-direction-{revision}.json').read_text())
    if 'roles' in direction:
        direction['cast'] = [{**direction['roles'][line['actor']], **line} for line in direction['lines']]
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {'status': 'rendering', 'review': 'Pending Jesse audition; technical completion does not prove character or emotion.', 'source': direction['engine'], 'cast': []}
    save_json(MANIFEST, manifest)
    profiles = request('/profiles')
    for index, actor in enumerate(direction['cast']):
        profile = next((profile for profile in profiles if profile['id'] == actor['profileId']), None) if actor.get('profileId') else next((profile for profile in profiles if profile['name'] == actor['name']), None)
        if actor.get('profileId') and profile is None:
            raise RuntimeError('Requested existing voice identity is missing; do not replace it silently.')
        if profile is None:
            profile = request('/profiles', {'name': actor['name'], 'description': 'Original Studio 404 voice audition; not approved final casting.', 'language': 'en', 'voice_type': 'designed', 'design_prompt': actor['design'], 'default_engine': 'qwen_voice_design'})
            profiles.append(profile)
        save_json(RECORDS / f"{actor['id']}-profile.json", profile)
        generation_path = RECORDS / f"{actor['id']}-generation.json"
        if generation_path.exists():
            generation = json.loads(generation_path.read_text())
            generation = request('/history/' + generation['id'])
        else:
            generation = request('/generate', {'profile_id': profile['id'], 'text': actor['text'], 'language': 'en', 'seed': actor.get('seed', 404300 + index), 'model_size': actor.get('modelSize', '1.7B'), 'engine': actor.get('engine', 'qwen_voice_design'), 'instruct': actor['instruct'], 'personality': False, 'normalize': True, 'effects_chain': []}, timeout=1800)
            save_json(generation_path, generation)
        generation = await_generation(generation)
        save_json(generation_path, generation)
        clean = OUTPUT / f"{actor['id']}-clean.wav"
        download('/audio/' + generation['id'], clean)
        version_path = RECORDS / f"{actor['id']}-hardware-version.json"
        if version_path.exists():
            version = json.loads(version_path.read_text())
        else:
            version = request(f"/generations/{generation['id']}/versions/apply-effects", {'effects_chain': actor['effects'], 'label': revision.upper() + ' hardware-body audition — clean source retained', 'set_as_default': False}, timeout=120)
            save_json(version_path, version)
        hardware = OUTPUT / f"{actor['id']}-hardware.wav"
        download('/audio/version/' + version['id'], hardware)
        matched_clean = match_level(clean)
        matched_hardware = match_level(hardware)
        row = {'id': actor['id'], 'name': actor['name'], 'text': actor['text'], 'profileId': profile['id'], 'generationId': generation['id'], 'duration': generation.get('duration'), 'instruct': actor['instruct'], 'clean': str(matched_clean.relative_to(ROOT / 'public')), 'hardware': str(matched_hardware.relative_to(ROOT / 'public')), 'originalClean': str(clean.relative_to(ROOT / 'public')), 'originalHardware': str(hardware.relative_to(ROOT / 'public')), 'cleanSHA256': hashlib.sha256(matched_clean.read_bytes()).hexdigest(), 'hardwareSHA256': hashlib.sha256(matched_hardware.read_bytes()).hexdigest(), 'levelMatch': 'Both audition versions normalized independently toward -20 LUFS / -2 dBTP; originals retained.', 'review': 'Awaiting human audition; no claim the generated delivery succeeded.'}
        row.update({key: actor[key] for key in ('feedback', 'selection', 'actor', 'at', 'shot') if key in actor})
        manifest['cast'] = [existing for existing in manifest['cast'] if existing['id'] != actor['id']] + [row]
        if revision in ('r3', 'r4', 'r5'):
            manifest['cast'].sort(key=lambda existing: ['fuzz', 'fuzz-opener', 'gruff', 'shelf'].index(existing['id']))
        save_json(MANIFEST, manifest)
        print(f"VOICE_READY {actor['id']} {generation.get('duration')}s", flush=True)
    manifest['status'] = 'ready-for-audition'
    save_json(MANIFEST, manifest)
    print('VOICE_AUDITIONS_READY', flush=True)


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        if MANIFEST.parent.exists():
            manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {'cast': []}
            manifest.update({'status': 'failed-needs-review', 'error': str(error), 'review': 'No automatic regeneration. Preserve any generation ids and reconcile before retrying.'})
            save_json(MANIFEST, manifest)
        raise
