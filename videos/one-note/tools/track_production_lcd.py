import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np


def main():
    parser = argparse.ArgumentParser(description='Provisional color-derived LCD masks; every-frame observations, no silent holds.')
    parser.add_argument('source', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--roi', type=float, nargs=4, required=True, metavar=('LEFT', 'TOP', 'RIGHT', 'BOTTOM'))
    parser.add_argument('--planar', action='store_true')
    args = parser.parse_args()
    capture = cv2.VideoCapture(str(args.source))
    if not capture.isOpened():
        raise RuntimeError(f'Cannot open {args.source}')
    fps = capture.get(cv2.CAP_PROP_FPS)
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    left, top, right, bottom = args.roi
    if not (0 <= left < right <= 1 and 0 <= top < bottom <= 1):
        raise ValueError('ROI must be normalized and ordered left/top/right/bottom')
    roi_left, roi_right = round(left * width), round(right * width)
    roi_top, roi_bottom = round(top * height), round(bottom * height)
    center = np.array([(roi_left + roi_right) / 2, (roi_top + roi_bottom) / 2])
    args.output.mkdir(parents=True, exist_ok=True)
    masks = args.output / 'lcd-masks'
    masks.mkdir(exist_ok=True)
    observations = []
    frame_index = 0
    detector = cv2.SIFT_create(nfeatures=1600)
    matcher = cv2.BFMatcher()
    base_keys = None
    base_descriptors = None
    seed_polygon = None
    while True:
        success, frame = capture.read()
        if not success:
            break
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        binary = cv2.inRange(hsv, np.array([35, 38, 35]), np.array([98, 255, 255]))
        roi_mask = np.zeros_like(binary)
        roi_mask[roi_top:roi_bottom, roi_left:roi_right] = binary[roi_top:roi_bottom, roi_left:roi_right]
        feature_mask = np.zeros_like(binary)
        feature_mask[roi_top:roi_bottom, roi_left:roi_right] = 255
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        contours, _ = cv2.findContours(roi_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        candidates = []
        for contour in contours:
            area = cv2.contourArea(contour)
            if not (width * height * 0.00012 <= area <= width * height * 0.012):
                continue
            moments = cv2.moments(contour)
            if moments['m00'] <= 0:
                continue
            centroid = np.array([moments['m10'] / moments['m00'], moments['m01'] / moments['m00']])
            distance = float(np.linalg.norm(centroid - center))
            if distance < width * 0.09:
                candidates.append((area / (1 + distance), contour, centroid, area))
        polygon = None
        fit_tolerance = None
        area = 0
        mask = np.zeros((height, width), dtype=np.uint8)
        if candidates:
            _, contour, center, area = max(candidates, key=lambda candidate: candidate[0])
            hull = cv2.convexHull(contour)
            for tolerance in [0.025, 0.035, 0.045]:
                approximation = cv2.approxPolyDP(hull, cv2.arcLength(hull, True) * tolerance, True)
                if len(approximation) != 4:
                    continue
                points = approximation[:, 0, :]
                cv2.fillConvexPoly(mask, points, 255)
                polygon = [[round(float(point[0] / width), 7), round(float(point[1] / height), 7)] for point in points]
                fit_tolerance = tolerance
                break
        inliers = None
        residual = None
        if args.planar:
            if frame_index == 0:
                if polygon is None:
                    raise RuntimeError('Planar mode needs a valid first-frame LCD seed')
                seed_polygon = np.float32([[point[0] * width, point[1] * height] for point in polygon])
                base_keys, base_descriptors = detector.detectAndCompute(gray, feature_mask)
                if base_descriptors is None:
                    raise RuntimeError('No planar reference features')
            keys, descriptors = detector.detectAndCompute(gray, feature_mask)
            pairs = matcher.knnMatch(base_descriptors, descriptors, k=2) if descriptors is not None else []
            matches = [pair[0] for pair in pairs if len(pair) == 2 and pair[0].distance < 0.72 * pair[1].distance]
            polygon = None
            mask[:] = 0
            if len(matches) >= 8:
                source = np.float32([base_keys[match.queryIdx].pt for match in matches])
                destination = np.float32([keys[match.trainIdx].pt for match in matches])
                transform, selected = cv2.findHomography(source, destination, cv2.RANSAC, 2.5)
                if transform is not None:
                    projected = cv2.perspectiveTransform(seed_polygon[None], transform)[0]
                    inliers = int(selected.sum())
                    scale_ratio = cv2.contourArea(projected) / cv2.contourArea(seed_polygon)
                    if inliers >= 8 and 0.5 < scale_ratio < 1.8 and np.max(np.abs(projected - seed_polygon)) < width * 0.1:
                        fitted = cv2.perspectiveTransform(source[None], transform)[0]
                        residual = float(np.median(np.linalg.norm(fitted[selected.ravel() == 1] - destination[selected.ravel() == 1], axis=1)))
                        cv2.fillConvexPoly(mask, np.round(projected).astype(np.int32), 255)
                        polygon = [[round(float(point[0] / width), 7), round(float(point[1] / height), 7)] for point in projected]
                        area = cv2.contourArea(projected)
        accepted = polygon is not None
        cv2.imwrite(str(masks / f'{frame_index:05d}.png'), mask)
        if frame_index % max(1, round(fps)) == 0:
            diagnostic = frame.copy()
            if accepted:
                diagnostic[mask > 0] = diagnostic[mask > 0] * 0.45 + np.array([210, 45, 230]) * 0.55
            cv2.putText(diagnostic, f'{frame_index / fps:.2f}s | LCD {"observed" if accepted else "UNRESOLVED"}', (12, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (240, 240, 240), 1, cv2.LINE_AA)
            cv2.imwrite(str(args.output / f'diagnostic-{frame_index:05d}.png'), diagnostic)
        observations.append({'frame': frame_index, 'seconds': frame_index / fps, 'accepted': accepted, 'polygon': polygon, 'areaPixels': float(area), 'fitTolerance': fit_tolerance, 'inliers': inliers, 'medianResidualPixels': residual, 'held': False})
        frame_index += 1
    capture.release()
    if not observations:
        raise RuntimeError('No video frames decoded')
    report = {
        'source': str(args.source),
        'sourceSha256': hashlib.sha256(args.source.read_bytes()).hexdigest(),
        'width': width,
        'height': height,
        'fps': fps,
        'method': 'First-frame color seed, then SIFT/RANSAC head-plane homography independently observed in each frame; no silent holds.' if args.planar else 'Color-connected LCD candidate inside manually bounded head ROI; convex four-point observation per frame. Unresolved frames are empty, never silently held.',
        'review': 'Provisional analysis, requires chronological visual overlay review; observed is not human approval. No full-performer segmentation or tube mask is claimed.',
        'frames': observations,
    }
    (args.output / 'lcd-track.json').write_text(json.dumps(report))
    print(json.dumps({'frames': frame_index, 'observed': sum(item['accepted'] for item in observations), 'unresolved': sum(not item['accepted'] for item in observations), 'held': 0, 'output': str(args.output)}, indent=2))


if __name__ == '__main__':
    main()
