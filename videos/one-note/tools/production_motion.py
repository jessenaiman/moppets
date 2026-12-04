import argparse
import json
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
BASE = 'Preserve the exact photographed handmade hardware characters, room geometry, wardrobe, proportions, lens and lighting from the first frame. Full 16:9 edge-to-edge. One locked-camera shot, tiny grounded mechanical movements, deliberate listening holds. No new props, extra limbs, morphing, human mouth, sparks, text, cuts, music or speech. '
TAKES = {
    'hype': ('shot03-done-hype-receipt.png', 6, 'The proud round felt creature holds the SAME little receipt in his right hand. He lifts it two centimeters once during seconds1–2, confidently holds it through second4, then lowers it gently. His other hand holds his mug still. Eyebrows lift once; no laughing. Paper remains rectangular and connected to the same fingers.'),
    'dial': ('shot04-tiny-remi-dial.png', 6, 'The cobalt mechanical planner makes exactly one tiny clockwise adjustment of the brass control under his existing right fingertip during seconds2–3. The finger rests before and after. His left hand holds the same paper completely still. All printing, panel lamps and paper positions remain fixed. Eyes look down at that tiny adjustment, then hold with proud satisfaction.'),
    'tally-exit': ('shot07-tally-exit.png', 6, 'The small lens-eyed bird follows the yellow floor cable toward screen RIGHT: pauses looking toward camera for seconds0–2, then takes three small articulated steps right between seconds2–5 and exits beyond the right edge. Feet plant, no sliding. His brass lens head and torn plum cloth hold shape. Yellow cable stays on floor. Hold the empty room in second6. No new wings.'),
    'patch': ('shot10-first-talkback-latch.png', 5, 'The compact closed black talkback pedal speaks only with a very small hinge lift: upper lid rises three millimeters during seconds1–2, pauses, then closes gently by second3. Brass corners and cable stay rigid. No human mouth or face. Paper on floor remains connected to the printer and completely still. No flying sheets.'),
    'paper-wide': ('shot13-room-gone-washtub-left.png', 6, 'The continuous ceiling-high paper arch holds absolutely fixed. Tall cord-coil friend at left breathes barely, holding every cable loop in its initial position. Tiny amplifier at center turns his head slightly up toward the paper at second2, then waits. Washtub remains LEFT of Gruff, broad rim down. Printed ruler remains flat and stringless. No paper feeding, broken paper, falling sheets or hand motion.'),
    'gruff': ('shot19-gruff-reverse.png', 6, 'Warm close reverse on tall cord-coil friend: dark bead eyes inside coils, no screen face. He tilts his head gently toward tiny amplifier foreground during seconds1–2, gives one tiny affectionate upward head nod in second3, then holds. Both coil-loop hands retain identical geometry and their existing slack cable. No new face or mouth. Foreground amplifier, crown tubes and flat stringless ruler remain still.'),
    'tally-return': ('shot22-tally-return.png', 6, 'The lens-eyed little bird at front holds the identical yellow cable end up a centimeter once in second2, looks toward his round felt friend at left, then holds proudly. The round friend looks back with warm recognition. Both stand with planted feet and identical hands and clothing. All ceiling paper and floor cables remain fixed. No walking or new props.'),
    'ensemble': ('shot24-leave-room-ensemble.png', 8, 'All five friends stay grounded in their exact places and exact scale. The huge cable-coil friend watches the tiny amplifier warmly. The tiny amplifier looks toward the little paper seat, then his friend. The lens bird, round felt friend and cobalt planner make small listening head inclinations one at a time, never together. Paper seat and little chair stay still. Last two seconds hold quietly. No guitar strumming or visible strings, no mouths or new instruments. All heads and hands keep their exact construction.'),
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('takes', nargs='+', choices=TAKES)
    args = parser.parse_args()
    if len(args.takes) > 2:
        raise ValueError('Review each pair before submitting another pair')
    output = ROOT / 'public/art/production/video/r5'
    records = ROOT / 'analysis/motion-r5'
    output.mkdir(parents=True, exist_ok=True)
    records.mkdir(parents=True, exist_ok=True)
    for name in args.takes:
        frame, duration, direction = TAKES[name]
        target = output / f'{name}-360.mp4'
        result_path = records / f'{name}.json'
        if result_path.exists() or target.exists():
            raise ValueError(f'Reconcile existing result before any resubmit: {name}')
        prompt = BASE + direction
        (records / f'{name}-prompt.txt').write_text(prompt + '\n')
        command = ['gflow', 'video', 'i2v', '--initial-frame', str(ROOT / 'public/art/continuity-r4' / frame), prompt,
                   '--model', 'omni-1.2-flash', '--duration', str(duration), '--resolution', '360p', '--aspect', '16:9',
                   '--count', '1', '--profile', 'mops-codex', '--project', 'e94dbc86-55f3-4677-8741-ab14a3c9723b',
                   '--max-credits', str(duration * 2), '--out-file', str(target), '--json']
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
        result_path.write_text(result.stdout)
        (records / f'{name}.log').write_text(result.stderr)
        if result.returncode:
            raise SystemExit(result.returncode)
        payload = json.loads(result.stdout)
        if not payload.get('succeeded'):
            raise RuntimeError(f'Generation did not succeed: {name}; reconcile, do not retry')
        print(f'MOTION_READY {name}', flush=True)


if __name__ == '__main__':
    main()
