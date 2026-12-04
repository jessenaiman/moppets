import hashlib
import json
from pathlib import Path

import cv2


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
SOURCES = [
    ('opening-v2-360.mp4', 'Opening v2 · stable connector staging', 'New constrained staging after rejected hand morph. Chronological sheet personally viewed; Cue temporal review pending. Actual motion still needs comparison to staged head-only intention.'),
    ('status-360.mp4', 'Matched terminal close view', 'New stringless frame. Chronological sheet personally viewed; head turn and blank screen hold. Screen graphics/masks remain to be composited.'),
    ('moderate-paper-360.mp4', 'Moderate paper · continuous connected folds', 'Chronological sheet personally viewed. Same set/left tub; connected strip feeds. Generated CRT blue must be replaced with controlled screen matte, not accepted as connectivity.'),
    ('listening-360.mp4', 'Fuzz · chooses one note', 'New stringless two-shot performance. Chronological sheet personally viewed; small hand lift/return and listening. Cue full-motion review and LCD/tube mask pass pending.'),
    ('opening-360.mp4', 'REJECTED opening v1 · diagnostic only', 'Cue P1 reject: connector/hand morph at 1–3s and staged-action mismatch. Do not promote or use in final film.'),
]


def main():
    sources = []
    files = [(PUBLIC / 'art/production/video/r4' / name, label, status) for name, label, status in SOURCES]
    files.append((PUBLIC / 'art/production/wrong-end-360-trial-v1.mp4', 'Wrong connector · macro', 'Root sampled chronologically and checked closest approach; Cue viewed end-to-end and keeps source geometry/air gap. Final freeze/ink, color and resolution selection remain separate.'))
    for path, label, status in files:
        if not path.exists():
            continue
        capture = cv2.VideoCapture(str(path))
        fps = capture.get(cv2.CAP_PROP_FPS)
        frames = round(capture.get(cv2.CAP_PROP_FRAME_COUNT))
        width = round(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = round(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
        capture.release()
        sources.append({'label': label, 'src': str(path.relative_to(PUBLIC)), 'status': status,
                        'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                        'detail': f'{frames/fps:.3f}s picture · {width}×{height} · {fps:g}fps · exact source hash recorded'})
    plan = {'version': 'Production R4 · actual source takes and selected voices; full cut in progress',
            'stage': 'Building the actual cut — not yet a completed film',
            'note': 'Cue and Splice use these same actual files/URLs. Old silent workbench is historical. Sources require temporal and mask/grade gates before final use. New chorus is being opened up for intelligibility; no rejected voice or clip is silently promoted.',
            'cut': None, 'sources': sources}
    output = ROOT / 'out/leave-room-review-v1.mp4'
    if output.exists():
        plan['cut'] = {'src': 'out/leave-room-review-v1.mp4', 'version': 'review-v1', 'sha256': hashlib.sha256(output.read_bytes()).hexdigest()}
        plan['stage'] = 'Actual rendered review cut available — approval status recorded separately'
    (PUBLIC / 'production/film-progress.json').write_text(json.dumps(plan, indent=2) + '\n')


if __name__ == '__main__':
    main()
