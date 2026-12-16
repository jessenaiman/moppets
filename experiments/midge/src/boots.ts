import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const V = T.Vector3;
const tau = Math.PI * 2;
type Station = [
	height: number,
	width: number,
	rear: number,
	toe: number,
	power: number,
];
const signed = (x: number, power: number) =>
	Math.sign(x) * Math.pow(Math.abs(x), power);

// Horizontal sections in decimetres. The broad toe narrows behind the ball.
// The final rows turn down inside the rim so that the hose enters a socket.
const leather: Station[] = [
	[-0.32, 0.434, -0.61, 0.7, 0.67],
	[-0.29, 0.457, -0.63, 0.726, 0.68],
	[-0.22, 0.47, -0.644, 0.736, 0.71],
	[-0.14, 0.467, -0.646, 0.732, 0.73],
	[-0.065, 0.448, -0.643, 0.71, 0.78],
	[0.01, 0.415, -0.63, 0.652, 0.81],
	[0.069, 0.39, -0.615, 0.568, 0.83],
	[0.102, 0.381, -0.61, 0.486, 0.82],
	[0.119, 0.376, -0.603, 0.4, 0.8],
	[0.146, 0.37, -0.598, 0.329, 0.805],
	[0.196, 0.366, -0.59, 0.275, 0.85],
	[0.258, 0.361, -0.58, 0.226, 0.87],
	[0.34, 0.358, -0.569, 0.18, 0.91],
	[0.412, 0.366, -0.567, 0.161, 0.94],
	[0.442, 0.382, -0.576, 0.176, 0.96],
	[0.471, 0.378, -0.572, 0.173, 0.965],
	[0.49, 0.362, -0.555, 0.155, 0.97],
	[0.491, 0.327, -0.526, 0.119, 0.99],
	[0.47, 0.3, -0.494, 0.091, 1],
	[0.405, 0.288, -0.487, 0.086, 1],
	[0.295, 0.279, -0.48, 0.074, 1],
	[0.259, 0.261, -0.463, 0.059, 1],
	[0.24, 0.224, -0.426, 0.022, 1],
	[0.237, 0.186, -0.388, -0.016, 1],
];
const outsole: Station[] = [
	[-0.436, 0.494, -0.682, 0.751, 0.642],
	[-0.422, 0.51, -0.694, 0.766, 0.64],
	[-0.333, 0.518, -0.7, 0.772, 0.642],
	[-0.316, 0.512, -0.695, 0.766, 0.64],
	[-0.309, 0.493, -0.68, 0.749, 0.64],
];

function station(row: Station, a: number) {
	const [height, width, rear, toe, pow] = row;
	const depth = signed(Math.cos(a), pow);
	return new V(
		width * signed(Math.sin(a), pow) * (1 - 0.12 * Math.max(0, -depth)),
		height,
		rear + ((1 + depth) * (toe - rear)) / 2,
	);
}

function sections(rows: Station[]) {
	const positions: number[] = [],
		uv: number[] = [],
		indices: number[] = [];
	const sides = 56;
	for (let j = 0; j < rows.length; j++) {
		for (let i = 0; i <= sides; i++) {
			const u = i / sides,
				k = (sides + 1) * j + i;
			positions.push(...station(rows[j], tau * (u - 0.5)).toArray());
			uv.push(u, j / (rows.length - 1));
			if (i < sides && j > 0)
				indices.push(k - sides - 1, k - sides, k, k - sides, k + 1, k);
		}
	}
	const last = (rows.length - 1) * (sides + 1);
	const cap = positions.length / 3;
	for (const row of [rows[0], rows[rows.length - 1]]) {
		positions.push(0, row[0], (row[2] + row[3]) / 2);
		uv.push(0.5, 0.5);
	}
	for (let i = 0; i < sides; i++)
		indices.push(cap, i + 1, i, cap + 1, last + i, last + i + 1);
	const g = new T.BufferGeometry();
	g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
	g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
	g.setIndex(indices);
	g.computeVertexNormals();
	const normals = g.getAttribute("normal");
	for (let start = 0; start <= last; start += sides + 1) {
		const n = new V()
			.fromBufferAttribute(normals, start)
			.add(new V().fromBufferAttribute(normals, start + sides))
			.normalize();
		normals.setXYZ(start, n.x, n.y, n.z);
		normals.setXYZ(start + sides, n.x, n.y, n.z);
	}
	return g;
}

// Positive z points towards the toe. Mirror the knot and lace drape only.
export function buildBoot(
	boot: T.Group,
	s: number,
	paints: Record<string, T.MeshStandardMaterial>,
): void {
	function add(id: string, paint: string, ...parts: T.BufferGeometry[]) {
		const geometry = parts.length === 1 ? parts[0] : mergeGeometries(parts);
		const mesh = new T.Mesh(geometry, paints[paint]);
		mesh.name = boot.name + "_" + id;
		mesh.castShadow =
			mesh.receiveShadow =
			mesh.userData.explodeWithParent =
				true;
		boot.add(mesh);
	}
	function rope(points: number[][], radius: number, steps = 22, segments = 7) {
		const path = new T.CatmullRomCurve3(points.map((p) => new V(...p)));
		const geo = new T.TubeGeometry(path, steps, radius, segments);
		const index = Array.from(geo.index!.array);
		const k = (segments + 1) * steps;
		for (let i = 1; i < segments - 1; i++)
			index.push(0, i, i + 1, k, k + i + 1, k + i);
		geo.setIndex(index);
		return geo;
	}

	add("Vamp", "oxblood", sections(leather));
	add("Midsole", "sole", sections(outsole));
	add(
		"Welt",
		"chocolate",
		sections([
			[-0.314, 0.482, -0.673, 0.74, 0.665],
			[-0.294, 0.49, -0.663, 0.743, 0.66],
			[-0.276, 0.477, -0.655, 0.728, 0.665],
		]),
	);

	// Space the lugs and stitches by distance along the outline, including the corners.
	function border(row: Station) {
		const outline = Array.from({ length: 192 }, (_, i) =>
			station(row, (i * tau) / 192),
		);
		return new T.CatmullRomCurve3(outline, true);
	}
	const perimeter = border(outsole[1]);
	const tread: T.BufferGeometry[] = [];
	for (let i = 0; i < 27; i++) {
		const t = i / 27,
			center = perimeter.getPointAt(t);
		if (center.z < -0.02 && center.z > -0.294) continue;
		const block = new T.BoxGeometry(1, 0.086, 1);
		const position = block.getAttribute("position");
		for (let k = 0; k < position.count; k++) {
			const u = (1 + t + (position.getX(k) * 0.759) / 27) % 1;
			const v = perimeter
				.getPointAt(u)
				.multiplyScalar(position.getZ(k) > 0 ? 1 : 0.73);
			position.setXYZ(k, v.x, position.getY(k) - 0.467, v.z);
		}
		block.computeVertexNormals();
		tread.push(block);
	}
	for (const z of [-0.37, 0.093, 0.257, 0.423])
		tread.push(new T.BoxGeometry(0.429, 0.085, 0.107).translate(0, -0.4675, z));
	add("Lugs", "sole", ...tread);
	const welt = border([-0.282, 0.481, -0.665, 0.742, 0.664]);
	const stitches: T.BufferGeometry[] = [];
	for (let i = 0; i < 50; i++) {
		const middle = welt.getPointAt(i / 50);
		const d = welt.getTangentAt(i / 50);
		stitches.push(
			new T.SphereGeometry(1, 8, 5)
				.scale(0.037, 0.009, 0.012)
				.rotateY(-Math.atan2(d.z, d.x))
				.translate(middle.x, middle.y, middle.z),
		);
	}
	add("WeltStitches", "thread", ...stitches);

	// Follow the vamp surface up to the collar. Each eyelet's normal follows
	// the slope of its station so the brass ferrule sits against the leather.
	const rings: T.BufferGeometry[] = [],
		insets: T.BufferGeometry[] = [];
	const rows = [leather[9], leather[11], leather[13]];
	const eyes = rows.map((row, i) => {
		const v = station(row, 0.448 + i * 0.053);
		const normal = new V(0.48, [1.1, 0.64, 0.13][i], 1).normalize();
		return { v: v.addScaledVector(normal, 0.009), normal };
	});
	for (const hand of [-1, 1]) {
		for (const { v, normal } of eyes) {
			const axis = normal.clone();
			axis.x *= hand;
			const rot = new T.Quaternion().setFromUnitVectors(new V(0, 0, 1), axis);
			rings.push(
				new T.TorusGeometry(0.046, 0.0105, 8, 22)
					.applyQuaternion(rot)
					.translate(hand * v.x, v.y, v.z),
			);
			insets.push(
				new T.SphereGeometry(1, 12, 8)
					.scale(0.044, 0.044, 0.008)
					.applyQuaternion(rot)
					.translate(hand * v.x, v.y, v.z),
			);
		}
		const piping = leather.slice(1, 15).map((row, i) => {
			const a = [
				1.36, 1.26, 1.18, 1.05, 0.88, 0.69, 0.46, 0.295, 0.269, 0.25, 0.24,
				0.278, 0.298, 0.298,
			][i];
			const v = station(row, a * hand);
			return v.toArray();
		});
		add("Quarter" + hand, "oxblood", rope(piping, 0.016, 34));
		const heel = leather
			.slice(1, 14)
			.map((r, j) => station(r, hand * (1.74 + j * 0.089)).toArray());
		add("Counter" + hand, "chocolate", rope(heel, 0.009));
	}
	add("Grommets", "brass", ...rings);
	add("EyeletRecesses", "ink", ...insets);
	for (let j = 0; j < 2; j++) {
		const a = eyes[j].v,
			b = eyes[j + 1].v;
		for (const hand of [-1, 1]) {
			const lift = hand === s ? 0.106 : 0.052;
			add(
				"Lace" + j + "_" + hand,
				"chocolate",
				rope(
					[
						[a.x * hand, a.y, a.z],
						[0.72 * a.x * hand, a.y + 0.038, a.z + 0.036],
						[0, (a.y + b.y) / 2 + 0.026, (a.z + b.z) / 2 + lift],
						[-0.69 * b.x * hand, b.y - 0.018, b.z + 0.064],
						[-b.x * hand, b.y, b.z],
					],
					0.021,
				),
			);
		}
	}
	const knot = new T.TorusGeometry(0.046, 0.022, 9, 20)
		.rotateY(Math.PI / 2)
		.translate(0, 0.416, 0.314);
	add("Knot", "chocolate", knot);
	for (const hand of [-1, 1]) {
		const h = hand * s;
		const a = eyes[2].v;
		add(
			"Wrap" + h,
			"chocolate",
			rope(
				[
					[h * a.x, a.y, a.z],
					[h * 0.13, 0.387, 0.226],
					[0.015 * h, 0.414, 0.289],
				],
				0.019,
				14,
			),
		);
		const points = [
			[0.01, 0.414, 0.297],
			[0.163, 0.493, 0.299],
			[0.286, 0.46, 0.271],
			[0.272, 0.366, 0.305],
			[0.13, 0.363, 0.347],
			[0.021, 0.419, 0.342],
		];
		add(
			"Bow" + h,
			"chocolate",
			rope(
				points.map(([x, y, z]) => [
					h * x,
					y + (x > 0.13 ? 0.019 * hand : 0),
					z,
				]),
				0.023,
				38,
			),
		);
		const end = [
			h * (hand > 0 ? 0.344 : 0.304),
			hand > 0 ? 0.204 : 0.227,
			0.444,
		];
		add(
			"Tie" + h,
			"chocolate",
			rope(
				[
					[0.014 * h, 0.42, 0.337],
					[0.147 * h, 0.365, 0.39],
					[0.248 * h, 0.309, 0.416],
					end,
				],
				0.02,
				17,
			),
		);
		const tip = new T.CylinderGeometry(0.022, 0.021, 0.063, 10)
			.rotateZ(0.57 * h)
			.translate(end[0], end[1], end[2]);
		add("Aglet" + h, "brass", tip);
	}
}
