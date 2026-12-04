import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'public/art/production/gruff-answer-frame-v1.jpg'
OUTPUT = ROOT / 'public/art/production/gruff-layers'


def main():
    image = cv2.imread(str(SOURCE))
    if image is None:
        raise RuntimeError('Missing reviewed Gruff production still')
    height, width = image.shape[:2]
    if (width, height) != (1376, 768):
        raise ValueError('Authored mask coordinates require the1376x768 source')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    actor = np.int32([[420, 140], [530, 140], [617, 184], [667, 300], [727, 361], [782, 400], [834, 464], [840, 529], [779, 565], [688, 573], [681, 630], [704, 692], [691, 737], [565, 758], [481, 732], [413, 757], [297, 744], [289, 690], [315, 646], [320, 608], [276, 597], [241, 562], [232, 480], [261, 420], [286, 373], [337, 325], [346, 264], [340, 215], [363, 174]])
    tub = np.int32([[705, 552], [827, 537], [861, 579], [888, 727], [683, 743], [693, 604]])
    pole = np.int32([[787, 136], [819, 136], [807, 564], [783, 564]])
    seed = np.zeros((height, width), np.uint8)
    for polygon in [actor, tub, pole]:
        cv2.fillPoly(seed, [polygon], cv2.GC_PR_FGD)
    for left, top, right, bottom in [(420, 200, 570, 310), (390, 360, 620, 535), (365, 650, 460, 695), (560, 650, 650, 700), (285, 480, 330, 530), (745, 470, 790, 510), (730, 600, 820, 690), (797, 170, 802, 420)]:
        seed[top:bottom, left:right] = cv2.GC_FGD
    cv2.grabCut(image, seed, None, np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64), 6, cv2.GC_INIT_WITH_MASK)
    alpha = np.where((seed == cv2.GC_FGD) | (seed == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    cv2.line(alpha, (814, 164), (853, 712), 255, 2, cv2.LINE_AA)
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0.5)
    head_shape = np.zeros_like(alpha)
    head_polygon = np.int32([[408, 144], [534, 144], [612, 192], [644, 274], [617, 337], [549, 367], [434, 347], [369, 299], [353, 229], [374, 179]])
    cv2.fillPoly(head_shape, [head_polygon], 255)
    head_shape = cv2.GaussianBlur(head_shape, (7, 7), 1.3)
    head_alpha = np.minimum(alpha, head_shape)
    body_alpha = cv2.subtract(alpha, cv2.erode(head_shape, np.ones((9, 9), np.uint8)))
    rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    for name, channel in [('foreground', alpha), ('body', body_alpha), ('head', head_alpha)]:
        Image.fromarray(np.dstack((rgb, channel))).save(OUTPUT / f'{name}.png')
    composite = Image.new('RGB', (width * 3, height))
    foreground = Image.open(OUTPUT / 'foreground.png')
    for index, color in enumerate(['#101010', '#ffffff', '#bc3c91']):
        background = Image.new('RGBA', (width, height), color)
        background.alpha_composite(foreground)
        composite.paste(background.convert('RGB'), (index * width, 0))
    composite.thumbnail((2400, 800))
    composite.save(ROOT / 'out/qa/gruff-matte-backgrounds.png')
    manifest = {
        'source': 'art/production/gruff-answer-frame-v1.jpg',
        'sourceSha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
        'width': width,
        'height': height,
        'parts': [{'id': 'body', 'parent': 'root', 'layer': 10}, {'id': 'head', 'parent': 'body', 'layer': 20, 'pivot': [515, 352], 'rotationDegrees': [-1.8, 1.8]}],
        'method': 'Manually seeded GrabCut foreground plus authored head split; new production still only. No generative reconstruction or hidden source-library footage.',
        'constraints': ['Feet, hands, broomstick and tub remain fixed; only the separate cable-head layer makes a small nod.', 'No mouth replacement, speech visemes, neon face, screen or light is added.'],
        'review': 'Provisional local still-animation rig; inspect matte over all backgrounds and head/body seam through the nod. Not a canonical full rig or accepted Flow clip.',
    }
    (OUTPUT / 'rig.json').write_text(json.dumps(manifest, indent=2))
    print(json.dumps({'width': width, 'height': height, 'transparentPixels': int((alpha == 0).sum()), 'opaquePixels': int((alpha == 255).sum()), 'output': str(OUTPUT)}, indent=2))


if __name__ == '__main__':
    main()
