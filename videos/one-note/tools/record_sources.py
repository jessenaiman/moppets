import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SFX = ROOT / 'public' / 'audio' / 'sfx'
manifest_path = SFX / 'audio-manifest.json'
manifest = json.loads(manifest_path.read_text())
processed = []
for filename, source, changes in [
    ('paper-slide-a.wav', 'fs:648387', 'FFmpeg +28 dB, stereo 48 kHz PCM; mixed at accelerating card cues with measured 0.335 s source peak offset.'),
    ('paper-slide-b.wav', 'fs:470189', 'FFmpeg +14 dB, stereo 48 kHz PCM; mixed at accelerating card cues with measured 0.145 s source peak offset.'),
    ('marker.wav', 'fs:335955', 'FFmpeg stereo 48 kHz PCM; make_audio.py selects 1.35–1.70 s and places the 350 ms gesture at 20.4 s.'),
]:
    path = SFX / filename
    processed.append({'file': filename, 'source_id': source, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'changes': changes})
(SFX / 'processed-manifest.json').write_text(json.dumps(processed, indent=2))
assets = []
for path in sorted((ROOT / 'public').rglob('*')):
    if path.is_file():
        assets.append({'file': str(path.relative_to(ROOT)), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'bytes': path.stat().st_size})
(ROOT / 'asset-hashes.json').write_text(json.dumps(assets, indent=2))
print(f'Recorded {len(assets)} local assets and {len(processed)} processed foley sources.')
