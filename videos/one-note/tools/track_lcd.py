import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
capture = cv2.VideoCapture(str(ROOT / 'public/art/friends-lcd-performance.mp4'))
fps = capture.get(cv2.CAP_PROP_FPS)
success, initial = capture.read()
if not success:
    raise RuntimeError('Cannot decode the new performance clip')
height, width = initial.shape[:2]
initial_gray = cv2.cvtColor(initial, cv2.COLOR_BGR2GRAY)
head_mask = np.zeros_like(initial_gray)
head_mask[210:390, 810:1080] = 255
detector = cv2.SIFT_create(nfeatures=1600)
base_keys, base_descriptors = detector.detectAndCompute(initial_gray, head_mask)
matcher = cv2.BFMatcher()
screen = np.float32([[909, 334], [1020, 319], [1024, 349], [913, 362]])
lights = [np.float32([[887, 262], [909, 258], [921, 307], [899, 311]]), np.float32([[986, 249], [1008, 245], [1020, 291], [998, 295]])]
frames = []
previous = np.eye(3)
frame_index = 0
while success:
    gray = cv2.cvtColor(initial, cv2.COLOR_BGR2GRAY)
    keys, descriptors = detector.detectAndCompute(gray, head_mask)
    candidates = matcher.knnMatch(base_descriptors, descriptors, k=2) if descriptors is not None else []
    matches = [pair[0] for pair in candidates if len(pair) == 2 and pair[0].distance < 0.72 * pair[1].distance]
    accepted = False
    inliers = 0
    residual = None
    if len(matches) >= 8:
        source = np.float32([base_keys[item.queryIdx].pt for item in matches])
        destination = np.float32([keys[item.trainIdx].pt for item in matches])
        transform, mask = cv2.findHomography(source, destination, cv2.RANSAC, 2.5)
        if transform is not None:
            inliers = int(mask.sum())
            moved = cv2.perspectiveTransform(screen[None], transform)[0]
            area = cv2.contourArea(moved)
            if inliers >= 8 and 1700 < area < 6500 and np.max(np.abs(moved - screen)) < 85:
                previous = transform
                projected = cv2.perspectiveTransform(source[None], transform)[0]
                residual = float(np.median(np.linalg.norm(projected[mask.ravel() == 1] - destination[mask.ravel() == 1], axis=1)))
                accepted = True
    def project(points):
        transformed = cv2.perspectiveTransform(points[None], previous)[0]
        return [[round(float(point[0] / width), 7), round(float(point[1] / height), 7)] for point in transformed]
    frames.append({'frame': frame_index, 'seconds': frame_index / fps, 'screen': project(screen), 'lights': [project(points) for points in lights], 'accepted': accepted, 'inliers': inliers, 'medianResidualPixels': residual})
    frame_index += 1
    success, initial = capture.read()
capture.release()
report = {'source': 'art/friends-lcd-performance.mp4', 'method': 'SIFT initial-head features to each frame; RANSAC planar homography; rejected frames explicitly held from prior solution', 'width': width, 'height': height, 'fps': fps, 'frames': frames, 'review': 'pending chronological overlay review; metrics do not prove absence of occlusion'}
(ROOT / 'public/production/fuzz-lcd-track.json').write_text(json.dumps(report))
print(json.dumps({'frames': len(frames), 'accepted': sum(item['accepted'] for item in frames), 'held': sum(not item['accepted'] for item in frames), 'maxResidualPixels': max(item['medianResidualPixels'] or 0 for item in frames)}, indent=2))
