import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const { sin, cos, PI, abs } = Math;
const tau = 2 * PI;
const Vec = T.Vector3;
type Line = (t: number) => number[];
type Surface = (u: number, v: number, lift: number) => number[];
type Paints = Record<string, T.MeshStandardMaterial>;

// Batch disjoint parts by fabric. Nested layers keep separate shells.
function tailoring(parent: T.Group, paints: Paints) {
	const cuts = new Map<string, T.BufferGeometry[]>();
	function piece(name: string, g: T.BufferGeometry) {
		if (!cuts.has(name)) cuts.set(name, []);
		cuts.get(name)!.push(g);
	}
	function finish() {
		for (const [key, list] of cuts) {
			const mesh = new T.Mesh(mergeGeometries(list), paints[key.split("_")[0]]);
			mesh.name = parent.name + "_" + key + "_tailoring";
			mesh.userData.explodeWithParent = true;
			mesh.castShadow = mesh.receiveShadow = true;
			parent.add(mesh);
			for (const geometry of list) geometry.dispose();
		}
	}
	// Follow the yarn continuously. Explicit caps keep the clipped ends of
	// the fringing and each small lockstitch solid under inspection.
	function cord(
		key: string,
		line: Line,
		r: number,
		N: number,
		sides = 6,
		loop = false,
	) {
		const xyz: number[] = [],
			uv: number[] = [],
			ix: number[] = [];
		const pts = Array.from(
			{ length: N + 1 },
			(_, i) => new Vec(...line(i / N)),
		);
		let normal = new Vec(0, 0, 1);
		const length = loop ? N : N + 1;
		for (let i = 0; i < length; i++) {
			const before = pts[i === 0 ? (loop ? N - 1 : 0) : i - 1],
				after = pts[Math.min(N, i + 1)];
			const tangent = after.clone().sub(before).normalize();
			if (loop) normal.set(0, 1, 0);
			if (abs(tangent.dot(normal)) > 0.995) normal.set(1, 0, 0);
			const binormal = tangent.clone().cross(normal).normalize();
			normal = binormal.clone().cross(tangent).normalize();
			for (let k = 0; k < sides; k++) {
				const angle = (tau * k) / sides;
				xyz.push(
					...pts[i]
						.clone()
						.addScaledVector(normal, r * cos(angle))
						.addScaledVector(binormal, r * sin(angle))
						.toArray(),
				);
				uv.push(i / N, k / sides);
				const a = i * sides + k,
					b = i * sides + ((k + 1) % sides);
				const c = (a + sides) % (length * sides),
					d = (b + sides) % (length * sides);
				if (i < N) ix.push(a, b, c, c, b, d);
			}
		}
		if (!loop)
			for (let k = 1; k < sides - 1; k++) {
				const end = N * sides;
				ix.push(0, k + 1, k, end, end + k, end + k + 1);
			}
		piece(key, geometry(xyz, uv, ix));
	}
	function running(line: Line, n: number, r = 0.0055, crosswise = false) {
		for (let i = 0; i < n; i++)
			cord(
				crosswise ? "thread_cross" : "thread",
				(t) => line((i + 0.09 + 0.68 * t) / n),
				r,
				1,
				5,
			);
	}
	// Both faces of a cut panel follow the vest's tapered, slightly rippled form.
	function patch(
		key: string,
		F: Surface,
		w: number,
		h: number,
		thickness: number,
		span: number,
		height: number,
	) {
		const xyz: number[] = [],
			uv: number[] = [],
			ix: number[] = [];
		const stride = w + 1,
			side = stride * (h + 1);
		for (const depth of [0, -thickness])
			for (let j = 0; j <= h; j++)
				for (let i = 0; i <= w; i++) {
					xyz.push(...F(i / w, j / h, depth));
					uv.push(((i / w) * span) / 5.3, ((j / h) * height) / 1.49);
				}
		function wall(a: number, b: number) {
			ix.push(a, a + side, b, b, a + side, b + side);
		}
		for (let j = 0; j < h; j++)
			for (let i = 0; i < w; i++) {
				const a = j * stride + i,
					b = a + 1,
					c = a + stride,
					d = c + 1;
				ix.push(
					a,
					b,
					c,
					b,
					d,
					c,
					a + side,
					c + side,
					b + side,
					b + side,
					c + side,
					d + side,
				);
				if (j === 0) wall(a, b);
				if (j === h - 1) wall(d, c);
				if (i === 0) wall(c, a);
				if (i === w - 1) wall(b, d);
			}
		piece(key, geometry(xyz, uv, ix));
	}
	return { piece, cord, running, patch, finish };
}

function geometry(pos: number[], uv: number[], index: number[]) {
	const g = new T.BufferGeometry();
	g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
	g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
	g.setIndex(index);
	g.computeVertexNormals();
	return g;
}

export function dress(
	vest: T.Group,
	scarf: T.Group,
	tail: T.Group,
	paints: Paints,
	seam: (a: number, v: number, lift?: number) => number[],
	lap: (v: number) => number,
): void {
	const denim = tailoring(vest, paints);
	const hem =
		(v: number): Line =>
		(t) =>
			seam(lap(v) + t * (tau - 2 * lap(v)), v, 0.009);
	denim.cord("denimEdge_cross", hem(0.009), 0.016, 88);
	denim.running(hem(0.039), 99, 0.0062, true);
	const yoke =
		(v: number): Line =>
		(t) =>
			seam(1.856 + t * (tau - 3.712), v - 0.019 * cos(tau * t), 0.012);
	denim.cord("denimEdge_cross", yoke(0.741), 0.015, 40);
	denim.running(yoke(0.766), 47, 0.0055, true);
	denim.running(yoke(0.716), 47, 0.0043, true);
	for (const s of [-1, 1]) {
		const side = (a: number, v: number, z: number) => seam(s * a, v, z);
		denim.cord("denimEdge", (v) => side(lap(v), v, 0.003), 0.018, 23);
		denim.running((v) => side(lap(v) + 0.032, v, 0.014), 24);
		denim.running(
			(t) => side(2.27 - 0.05 * t, 0.05 + t * 0.676, 0.011),
			19,
			0.0042,
		);
		const armhole =
			(d: number): Line =>
			(t) =>
				side(
					1.57 + (0.35 + d) * cos(tau * t),
					0.86 + (0.19 + d * 0.47) * sin(tau * t),
					0.018,
				);
		denim.cord("denimEdge", armhole(0), 0.021, 40, 7, true);
		denim.running(armhole(0.046), 32);
		// Pocket corners turn under. Ease across the mouth makes a small gap.
		const pocket: Surface = (u, v, z) => {
			const corner = Math.max(0, 1 - v * 7) ** 2;
			const across = (u - 0.5) * (0.458 - 0.1 * corner);
			const ease = 0.039 + 0.029 * sin(PI * u) * v;
			return side(
				0.905 + across,
				0.148 +
					0.292 * v +
					0.034 * (u - 0.5) +
					0.022 * corner * (2 * u - 1) ** 2,
				z + ease,
			);
		};
		const mirror =
			(F: Surface): Surface =>
			(u, v, z) =>
				F(s === 1 ? u : 1 - u, v, z);
		denim.patch("indigo", mirror(pocket), 11, 9, 0.041, 0.45, 0.44);
		for (const u of [0, 1]) {
			denim.cord("denimEdge", (v) => pocket(u, v, 0), 0.013, 10);
			denim.running((v) => pocket(u === 0 ? 0.061 : 0.939, v, 0.01), 8);
		}
		denim.cord("denimEdge_cross", (u) => pocket(u, 1, 0), 0.02, 13);
		denim.cord("denimEdge_cross", (u) => pocket(u, 0, 0), 0.012, 13);
		denim.running((u) => pocket(u, 0.061, 0.011), 8, 0.0055, true);
		denim.running((u) => pocket(u, 0.835, 0.011), 8, 0.0055, true);
		// The folded edge rolls forward into the scarf and turns out above the stud.
		const collar: Surface = (u, v, z) => {
			const tip = Math.max(0, 1 - abs(v - 0.55) / 0.55);
			const width = 0.043 + 0.352 * tip + 0.14 * v;
			const ease = 0.043 + 0.107 * sin(PI * v * 0.88) + 0.034 * cos(u * PI);
			return side(
				0.512 - 0.122 * v + width * u,
				0.575 + 0.405 * v + 0.022 * u,
				z + ease,
			);
		};
		denim.patch("indigo", mirror(collar), 9, 14, 0.034, 0.37, 0.62);
		for (const u of [0, 1])
			denim.cord("denimEdge", (v) => collar(u, v, 0), 0.015, 19);
		denim.running((t) => collar(0.923, 0.07 + 0.907 * t, 0.012), 14, 0.0061);
		const [x, y, z] = side(0.639, 0.551, 0.026);
		denim.piece(
			"brass",
			new T.SphereGeometry(0.054, 16, 10)
				.scale(1, 1, 0.62)
				.rotateY(s * 0.55)
				.translate(x, y, z),
		);
	}
	denim.finish();

	// Two knitted courses follow different dips across the front of the collar.
	const wool = tailoring(scarf, paints);
	for (const k of [-1, 1]) {
		function row(a: number, phi: number, relief: number) {
			const ridge = 0.019 * sin(3 * a + k) + 0.008 * cos(5 * a - 1.2);
			const out = relief * cos(phi) + ridge;
			const y =
				0.009 +
				k * 0.119 -
				0.044 * cos(a - 0.42 * k) +
				0.043 * k * sin(a) +
				0.137 * sin(phi);
			return [(0.762 + out) * sin(a), y, (0.613 + out) * cos(a)];
		}
		const p: number[] = [],
			uv: number[] = [],
			ix: number[] = [];
		const M = 72,
			L = 14;
		for (let i = 0; i < M; i++)
			for (let j = 0; j < L; j++) {
				p.push(...row((tau * i) / M, (tau * j) / L, 0.152));
				uv.push(i / M, j / L);
				const a = i * L + j,
					b = (a + L) % (M * L),
					c = i * L + ((j + 1) % L),
					d = (c + L) % (M * L);
				ix.push(a, b, c, b, d, c);
			}
		wool.piece("yarnShade_" + (k > 0 ? "top" : "lower"), geometry(p, uv, ix));
		// Paired rows interlock. Offset the crest and trough at each crossing.
		for (let j = 0; j < 5; j++) {
			const count = 34 - (j % 2);
			wool.cord(
				(j % 2 ? "red" : "yarn") + (k > 0 ? "_top" : "_lower"),
				(t) => {
					const a = tau * t,
						b = a * count + j * 2.59 + k;
					const phi = (j - 2) * 0.52 + 0.107 * cos(b) + 0.037 * sin(3 * a + j);
					return row(a, phi, 0.159 + 0.009 * sin(b) + 0.004 * sin(9 * a));
				},
				0.0248,
				count * 7,
				5,
				true,
			);
		}
	}
	wool.finish();

	// Scarf end turns through a half fold from the knot to a broad bound edge.
	const fringe = tailoring(tail, paints);
	function edge(t: number, v: number, z: number) {
		const twist = 0.82 * sin(PI * t) - 0.34 * t;
		const across = v * (0.242 - 0.084 * sin(PI * t));
		return [
			0.79 - 1.26 * t + 0.023 * v * t,
			0.058 -
				0.171 * sin(t * PI * 0.94) +
				0.026 * sin(3 * PI * t) +
				across * cos(twist) -
				z * sin(twist),
			0.146 +
				0.12 * sin(t * PI) -
				0.079 * t +
				across * sin(twist) +
				z * cos(twist),
		];
	}
	fringe.patch(
		"yarnShade_ground",
		(u, v, d) => edge(1 - u, v * 2 - 1, 0.059 + d),
		30,
		8,
		0.12,
		1.26,
		0.48,
	);
	for (const s of [-1, 1]) {
		for (let i = -3; i <= 3; i++) {
			fringe.cord(
				i % 2 === 0 ? "yarn" : "red",
				(t) => {
					const a = tau * 9 * t + i * 2.3;
					return edge(
						t,
						i * 0.297 + 0.065 * cos(a),
						s * (0.059 + 0.012 * sin(a)),
					);
				},
				0.026,
				64,
				5,
			);
		}
		fringe.cord("yarn_border", (t) => edge(t, s * 0.978, 0), 0.047, 27, 8);
	}
	fringe.cord("yarnShade", (u) => edge(0.982, 2 * u - 1, 0), 0.069, 14, 8);
	for (let j = -3; j <= 3; j++) {
		const r = j / 3;
		const [x, y, z] = edge(0.985, r * 0.911, 0);
		for (const side of [-1, 1]) {
			const length = 0.347 + 0.036 * cos(2 * j);
			const braid: Line = (t) => {
				const wave = tau * t * 3 + j;
				return [
					x - t * length,
					y +
						0.016 * sin(5 * t + j) +
						0.168 * r * t * t -
						0.046 * t +
						side * 0.012 * cos(wave),
					z + 0.022 * sin(4 * t + j) + side * 0.012 * sin(wave),
				];
			};
			fringe.cord(
				side === 1 ? "yarn_tassel" : "red_tassel",
				braid,
				0.0162,
				25,
				5,
			);
			const end = braid(0.976);
			for (let q = -1; q <= 1; q++)
				fringe.cord(
					(side === 1 ? "yarn" : "red") + "_tip" + q,
					(t) => [
						end[0] - 0.056 * t,
						end[1] + t * (0.035 * r + 0.014 * q),
						end[2] + t * 0.022 * sin(q + j),
					],
					0.005,
					2,
					4,
				);
		}
	}
	fringe.finish();
}
