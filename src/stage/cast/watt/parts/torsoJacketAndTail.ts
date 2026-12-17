import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WattMaterials } from "../wattMaterials";

export interface WattTorsoRig {
	torsoGroup: THREE.Group;
	neckRocker: THREE.Group;
	rockerMat: THREE.MeshPhysicalMaterial;
	tailBase: THREE.Group;
	tailMid: THREE.Group;
	tailTip: THREE.Group;
	setRocker: (on: boolean) => void;
}

const { sin, cos, PI } = Math;
const tau = 2 * PI;
type XYZ = [number, number, number];
type Curve = (t: number) => XYZ;
type Surface = (u: number, v: number, depth: number) => XYZ;
const V = THREE.Vector3;

// Sweep both faces and the four folded edges of a cloth panel in the same pattern.
function cutPanel(
	at: Surface,
	U: number,
	H: number,
	thickness: number,
	width: number,
	height: number,
) {
	const pos: number[] = [],
		uv: number[] = [],
		ix: number[] = [];
	const row = U + 1,
		n = row * (H + 1);
	for (const depth of [0, -thickness])
		for (let j = 0; j <= H; j++)
			for (let i = 0; i <= U; i++) {
				pos.push(...at(i / U, j / H, depth));
				uv.push((i / U) * width, (j / H) * height);
			}
	function close(a: number, b: number) {
		ix.push(a, a + n, b, b, a + n, b + n);
	}
	for (let j = 0; j < H; j++)
		for (let i = 0; i < U; i++) {
			const a = j * row + i,
				b = a + 1,
				c = a + row,
				d = c + 1;
			ix.push(a, b, c, b, d, c, a + n, c + n, b + n, b + n, c + n, d + n);
			if (i === 0) close(c, a);
			if (i === U - 1) close(b, d);
			if (j === 0) close(a, b);
			if (j === H - 1) close(d, c);
		}
	const g = new THREE.BufferGeometry();
	g.setIndex(ix);
	g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
	g.computeVertexNormals();
	return g;
}

// Slightly squared section, with enough ease at the waist for the belt.
function section(angle: number, rx: number, rz: number): [number, number] {
	const x = sin(angle),
		z = cos(angle),
		scale = (x ** 4 + z ** 4) ** -0.25;
	return [rx * x * scale, rz * z * scale];
}

export function buildWattTorsoJacketAndTail(mats: WattMaterials): WattTorsoRig {
	const torsoGroup = new THREE.Group();
	torsoGroup.name = "TorsoJacketAndTailGroup";
	function mesh(
		name: string,
		g: THREE.BufferGeometry,
		m: THREE.Material,
		parent = torsoGroup,
	) {
		const o = new THREE.Mesh(g, m);
		o.name = name;
		o.castShadow = o.receiveShadow = true;
		parent.add(o);
		return o;
	}
	function rounded(
		name: string,
		d: XYZ,
		r: number,
		p: XYZ,
		m: THREE.Material,
		parent = torsoGroup,
	) {
		return mesh(
			name,
			new RoundedBoxGeometry(...d, 4, r).translate(...p),
			m,
			parent,
		);
	}
	function stud(name: string, p: XYZ, r: XYZ, m: THREE.Material) {
		return mesh(
			name,
			new THREE.SphereGeometry(1, 20, 12).scale(...r),
			m,
		).position.set(...p);
	}
	const stitch = new THREE.MeshStandardMaterial({
		color: 0xab8d62,
		roughness: 0.89,
	});
	const embroidery = new THREE.MeshStandardMaterial({
		color: 0xe4a14e,
		roughness: 0.69,
	});
	const canvasBinding = mats.oliveCanvas.clone();
	canvasBinding.color.multiplyScalar(0.7);
	const shadedAbs = mats.creamAbs.clone();
	shadedAbs.color.multiplyScalar(0.65);
	const trim = new Map<THREE.Material, THREE.BufferGeometry[]>();
	function batch(g: THREE.BufferGeometry, m: THREE.Material) {
		if (!trim.has(m)) trim.set(m, []);
		trim.get(m)!.push(g);
	}
	function piping(F: Curve, r: number, m: THREE.Material, n = 32) {
		const c = new THREE.CatmullRomCurve3(
			Array.from({ length: n + 1 }, (_, i) => new V(...F(i / n))),
		);
		batch(new THREE.TubeGeometry(c, n, r, 6), m);
	}
	function sew(F: Curve, n: number, r = 0.00092) {
		for (let i = 0; i < n; i++) {
			const a = new V(...F((i + 0.1) / n)),
				b = new V(...F((i + 0.79) / n));
			const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 5);
			g.applyQuaternion(
				new THREE.Quaternion().setFromUnitVectors(
					new V(0, 1, 0),
					b.clone().sub(a).normalize(),
				),
			);
			batch(g.translate(...a.lerp(b, 0.5).toArray()), stitch);
		}
	}
	function ring(p: XYZ, r: number, t: number, m: THREE.Material) {
		batch(new THREE.TorusGeometry(r, t, 8, 32).translate(...p), m);
	}

	// Rounded power-strip housing. The contact wells are true openings through
	// the bevelled insulating plates, over a dark recessed socket bed.
	rounded(
		"CreamAbsPowerStripTorso",
		[0.26, 0.466, 0.22],
		0.025,
		[0, 0.747, 0],
		mats.creamAbs,
	);
	mesh(
		"SwivelPost",
		new THREE.CylinderGeometry(0.069, 0.077, 0.077, 36).translate(0, 1.035, 0),
		mats.bakeliteDark,
	);
	for (const [i, y] of [0.89, 0.743, 0.596, 0.98].entries()) {
		const socket = new THREE.Group();
		socket.name = i === 3 ? "CrownSocket" : "Outlet_" + (i + 1);
		socket.position.set(0, y, i === 3 ? 0 : 0.11);
		socket.scale.set(0.937, 0.842, 1);
		if (i === 3) socket.rotation.x = -PI / 2;
		torsoGroup.add(socket);
		const face = new THREE.Shape();
		const R = 0.016,
			W = 0.067,
			H = 0.073;
		face.moveTo(-W + R, -H);
		face.lineTo(W - R, -H);
		face.quadraticCurveTo(W, -H, W, -H + R);
		face.lineTo(W, H - R);
		face.quadraticCurveTo(W, H, W - R, H);
		face.lineTo(-W + R, H);
		face.quadraticCurveTo(-W, H, -W, H - R);
		face.lineTo(-W, -H + R);
		face.quadraticCurveTo(-W, -H, -W + R, -H);
		for (const s of [-1, 1]) {
			const path = new THREE.Path(),
				x = s * 0.035,
				w = 0.0084;
			path.moveTo(x - w, -0.001);
			path.lineTo(x + w, -0.001);
			path.lineTo(x + w, 0.049);
			path.lineTo(x - w, 0.049);
			path.closePath();
			face.holes.push(path);
		}
		const ground = new THREE.Path();
		ground.moveTo(-0.014, -0.053);
		ground.lineTo(0.014, -0.053);
		ground.lineTo(0.014, -0.04);
		ground.absarc(0, -0.04, 0.014, 0, PI, false);
		ground.closePath();
		face.holes.push(ground);
		rounded(
			"OutletSeat_" + i,
			[0.146, 0.157, 0.013],
			0.006,
			[0, 0, -0.002],
			shadedAbs,
			socket,
		);
		rounded(
			"Recess_" + i,
			[0.114, 0.124, 0.006],
			0.003,
			[0, 0, 0.003],
			mats.heatShrink,
			socket,
		);
		const plate = new THREE.ExtrudeGeometry(face, {
			depth: 0.009,
			bevelSegments: 4,
			bevelSize: 0.0019,
			bevelThickness: 0.0025,
			curveSegments: 8,
		});
		mesh(
			"DuplexOutletPlate_" + i,
			plate.translate(0, 0, 0.007),
			mats.creamAbs,
			socket,
		);
	}
	rounded(
		"RockerHousing",
		[0.118, 0.063, 0.037],
		0.008,
		[0, 0.488, 0.126],
		mats.bakeliteDark,
	);
	rounded(
		"RockerSocket",
		[0.102, 0.052, 0.014],
		0.006,
		[0, 0.488, 0.143],
		mats.heatShrink,
	);
	const neckRocker = new THREE.Group();
	neckRocker.name = "NeckRockerSwitch";
	neckRocker.position.set(0, 0.488, 0.147);
	torsoGroup.add(neckRocker);
	const rockerMat = mats.redRocker.clone();
	// Amber filament behind a ribbed red indicator. Planar coordinates keep
	// the hotspot continuous across the isolated ridges as the paddle rocks.
	const pixels = new Uint8Array(128 * 64 * 4);
	for (let row = 0; row < 64; row++)
		for (let col = 0; col < 128; col++) {
			const d = ((col - 66) / 28) ** 2 + ((row - 33) / 24) ** 2;
			const halo = Math.exp(-d),
				core = Math.exp(-4 * d);
			pixels.set(
				[12 + 243 * halo, 8 * halo + 99 * core, 5 * halo + 64 * core, 255],
				4 * (row * 128 + col),
			);
		}
	const pilot = new THREE.DataTexture(pixels, 128, 64);
	pilot.magFilter = THREE.LinearFilter;
	pilot.minFilter = THREE.LinearMipmapLinearFilter;
	pilot.generateMipmaps = true;
	pilot.needsUpdate = true;
	rockerMat.emissiveMap = pilot;
	rockerMat.emissive.setHex(0xffffff);
	rockerMat.color.setHex(0x9d111c);
	const lens = rounded(
		"RibbedPilotLens",
		[0.093, 0.042, 0.021],
		0.009,
		[0, 0, 0.001],
		rockerMat,
		neckRocker,
	);
	const grooves: THREE.BufferGeometry[] = [];
	for (let i = -10; i <= 10; i++)
		grooves.push(
			new THREE.CylinderGeometry(0.00084, 0.00084, 0.032, 6).translate(
				i * 0.00377,
				0,
				0.0118,
			),
		);
	const ribs = mesh(
		"RockerPrisms",
		mergeGeometries(grooves),
		rockerMat,
		neckRocker,
	);
	for (const { geometry } of [lens, ribs]) {
		const p = geometry.getAttribute("position"),
			uv = geometry.getAttribute("uv");
		for (let i = 0; i < p.count; i++)
			uv.setXY(i, 0.5 + p.getX(i) / 0.093, 0.5 + p.getY(i) / 0.042);
	}
	const setRocker = (on: boolean) => {
		neckRocker.rotation.x = THREE.MathUtils.degToRad(on ? 18 : 0);
		rockerMat.emissiveIntensity = on ? 1.85 : 0.66;
	};
	setRocker(false);

	// Tailored chore coat with wrinkled flanks, a flared placket and rolled hem.
	const opening = (v: number) => 0.392 + 0.021 * cos(v * PI) + 0.244 * v ** 7;
	function fabric(a: number, v: number, lift = 0): XYZ {
		const folds =
			0.006 * cos(a * 7 + v * 4) * sin(v * PI) +
			0.003 * sin(a * 16 + v * 7) +
			0.003 * sin(a * 3 + v * 23);
		const radius = 0.202 - 0.012 * v + 0.009 * sin(PI * v) - 0.028 * v ** 7;
		const [x, z] = section(
			a,
			radius + folds + lift,
			0.14 + 0.009 * cos(v * PI) + 0.65 * folds + lift - 0.019 * v ** 8,
		);
		return [
			x,
			0.507 + 0.451 * v + 0.004 * sin(5 * a + v * 2) - 0.04 * v ** 5 * cos(a),
			z,
		];
	}
	const coat: Surface = (u, v, d) =>
		fabric(opening(v) + u * (tau - 2 * opening(v)), v, d);
	mesh(
		"Olive chore jacket",
		cutPanel(coat, 90, 28, 0.009, 2.06, 0.87),
		mats.oliveCanvas,
	);
	piping((t) => coat(t, 0.008, 0), 0.0032, canvasBinding, 100);
	sew((t) => coat(t, 0.06, 0.001), 98);
	piping(
		(t) =>
			fabric(PI * 0.66 + t * PI * 0.68, 0.764 + 0.025 * cos(tau * t), 0.001),
		0.0027,
		canvasBinding,
	);
	sew(
		(t) =>
			fabric(PI * 0.66 + t * PI * 0.68, 0.744 + 0.025 * cos(tau * t), 0.002),
		42,
	);
	for (const s of [-1, 1]) {
		const lap = (v: number, d: number, l: number) =>
			fabric(s * (opening(v) + d), v, l);
		piping((t) => lap(t, 0, 0.001), 0.0035, canvasBinding);
		piping((t) => lap(t, 0.176, 0.001), 0.0018, canvasBinding);
		sew((t) => lap(t, 0.032, 0.0015), 43);
		sew((t) => lap(t, 0.157, 0.0015), 43);
		for (const [i, v] of [0.062, 0.312, 0.56, 0.779].entries()) {
			const [x, y, z] = lap(v, 0.085, 0.002);
			stud(
				"Snap_" + s + "_" + i,
				[x, y, z],
				[0.0146, 0.015, 0.0062],
				s === 1 ? mats.agedBrass : mats.blackenedBrass,
			);
			ring([x, y, z + 0.004], 0.012, 0.0029, mats.agedBrass);
			if (s === -1)
				stud(
					"Socket_" + i,
					[x, y, z + 0.006],
					[0.0055, 0.0055, 0.0021],
					mats.heatShrink,
				);
		}
	}
	// Fold over the shoulder seam from the nape to each front point.
	// The flutes run transverse to the neck and end inside a bound edge.
	const inside = new THREE.CatmullRomCurve3([
		new V(0.083, 0.862, 0.162),
		new V(0.112, 0.939, 0.129),
		new V(0.131, 0.981, 0.039),
		new V(0.119, 1.006, -0.051),
		new V(0.079, 1.012, -0.104),
		new V(0, 1.014, -0.115),
	]);
	const outside = new THREE.CatmullRomCurve3([
		new V(0.206, 0.831, 0.163),
		new V(0.209, 0.919, 0.111),
		new V(0.205, 0.959, 0.023),
		new V(0.185, 0.974, -0.077),
		new V(0.133, 0.972, -0.15),
		new V(0, 0.975, -0.167),
	]);
	function collar(u: number, v: number, d: number): XYZ {
		const signed = 2 * u - 1,
			t = 1 - Math.abs(signed);
		const p = inside.getPoint(t).lerp(outside.getPoint(t), v);
		const a = sin(v * PI),
			w = Math.min(1, t * 5);
		return [
			Math.sign(signed) * p.x,
			p.y + 0.015 * a + w * d,
			p.z + (0.013 * a + d) * (1 - 1.46 * w),
		];
	}
	// Run along the inner neckline first to keep face winding consistent.
	mesh(
		"Rolled corduroy collar",
		cutPanel(collar, 100, 12, 0.011, 1.84, 0.19),
		mats.tanCorduroy,
	);
	for (let i = 1; i < 84; i++)
		piping((v) => collar(i / 84, v, 0.0007), 0.0029, mats.tanCorduroy, 8);
	for (const s of [0, 1]) {
		piping((v) => collar(s, v, 0), 0.0042, mats.tanCorduroy, 14);
		sew((v) => collar(s ? 0.992 : 0.008, v, 0.003), 10);
	}
	piping((t) => collar(t, 1, 0.001), 0.0039, mats.tanCorduroy, 86);
	sew((t) => collar(t, 0.91, 0.003), 96);

	// Embroidered bolt sits on a raised patch pocket with folded top welt.
	const pocket: Surface = (u, v, d) =>
		fabric(
			0.565 + u * 0.408,
			0.407 + 0.216 * v + 0.019 * Math.abs(u * 2 - 1) ** 3 * (1 - v),
			0.012 + d + 0.006 * v * sin(u * PI),
		);
	mesh(
		"Electrician pocket",
		cutPanel(pocket, 12, 10, 0.014, 0.17, 0.18),
		mats.oliveCanvas,
	);
	for (const edge of [0, 1]) {
		piping((v) => pocket(edge, v, 0), 0.0028, canvasBinding, 10);
		sew((v) => pocket(edge ? 0.93 : 0.07, v, 0.002), 11);
		piping((u) => pocket(u, edge, 0), edge ? 0.004 : 0.0028, canvasBinding, 12);
		sew((u) => pocket(u, edge ? 0.91 : 0.063, 0.002), 9);
	}
	const bolt = new THREE.Shape();
	bolt.moveTo(0.005, 0.034);
	bolt.lineTo(-0.017, -0.002);
	bolt.lineTo(-0.002, -0.002);
	bolt.lineTo(-0.009, -0.033);
	bolt.lineTo(0.016, 0.008);
	bolt.lineTo(0.002, 0.008);
	bolt.lineTo(0.012, 0.034);
	bolt.closePath();
	const badge = new THREE.ExtrudeGeometry(bolt, {
		depth: 0.0013,
		bevelSize: 0.0017,
		bevelThickness: 0.0015,
		bevelSegments: 3,
	});
	const embroideryPoints = badge.getAttribute("position");
	for (let i = 0; i < embroideryPoints.count; i++) {
		const u = 0.346 + embroideryPoints.getX(i) * 11.45,
			v = 0.52 + embroideryPoints.getY(i) * 10;
		embroideryPoints.setXYZ(
			i,
			...pocket(u, v, 0.004 + embroideryPoints.getZ(i)),
		);
	}
	badge.computeVertexNormals();
	mesh("Embroidered lightning", badge, embroidery);

	// Through-window buckle and leather strap, interrupted under the red lens.
	const belt: Surface = (u, v, d) => {
		const a = 0.27 + (tau - 0.54) * u;
		const [x, z] = section(a, 0.199 + d, 0.13 + d);
		return [x, 0.463 + 0.05 * v + 0.002 * cos(3 * a), z];
	};
	mesh(
		"Saddle belt",
		cutPanel(belt, 80, 4, 0.011, 1.96, 0.1),
		mats.leatherBelt,
	);
	for (const v of [0.11, 0.89]) sew((t) => belt(t, v, 0.0008), 104, 0.00062);
	for (const a of [-0.57, 0.57, PI]) {
		const keeper: Surface = (u, v, d) => {
			const bulge = 0.008 * sin(v * PI);
			const [x, z] = section(
				a + (u - 0.5) * 0.133,
				0.204 + bulge + d,
				0.133 + bulge + d,
			);
			return [x, 0.45 + 0.071 * v, z];
		};
		mesh(
			"Belt keeper " + a,
			cutPanel(keeper, 5, 10, 0.011, 0.052, 0.14),
			mats.indigoDenim,
		);
		for (const edge of [0.11, 0.89])
			sew((t) => keeper(edge, t, 0.0004), 7, 0.00073);
	}
	for (const s of [-1, 1]) {
		rounded(
			"Buckle cheek " + s,
			[0.012, 0.072, 0.014],
			0.004,
			[s * 0.055, 0.488, 0.15],
			mats.agedBrass,
		);
		rounded(
			"Buckle rail " + s,
			[0.115, 0.01, 0.014],
			0.004,
			[0, 0.488 + s * 0.031, 0.15],
			mats.agedBrass,
		);
	}
	// A recessed, bolted brass fitting receives all strands at the back yoke.
	const port = 0.615;
	mesh(
		"TailSocket",
		new THREE.CylinderGeometry(0.077, 0.077, 0.025, 48)
			.rotateX(PI / 2)
			.translate(0, port, -0.151),
		mats.agedBrass,
	);
	mesh(
		"SocketWell",
		new THREE.CylinderGeometry(0.05, 0.05, 0.011, 40)
			.rotateX(PI / 2)
			.translate(0, port, -0.166),
		mats.heatShrink,
	);
	ring([0, port, -0.163], 0.075, 0.0035, mats.agedBrass);
	ring([0, port, -0.17], 0.048, 0.005, mats.agedBrass);
	for (let i = 0; i < 6; i++) {
		const a = (i * tau) / 6,
			x = 0.062 * sin(a),
			y = port + 0.062 * cos(a);
		stud(
			"Flange screw " + i,
			[x, y, -0.164],
			[0.008, 0.008, 0.005],
			mats.agedBrass,
		);
		batch(
			new THREE.BoxGeometry(0.011, 0.0019, 0.001)
				.rotateZ(a + 0.6)
				.translate(x, y, -0.169),
			mats.bakeliteDark,
		);
	}
	for (const [m, geometries] of trim) {
		mesh(
			"Garment trim " + torsoGroup.children.length,
			mergeGeometries(geometries),
			m,
		);
		for (const g of geometries) g.dispose();
	}
	const tailBase = new THREE.Group(),
		tailMid = new THREE.Group(),
		tailTip = new THREE.Group();
	tailBase.name = "TailBaseBone";
	tailBase.position.set(0, port, -0.166);
	torsoGroup.add(tailBase);
	tailMid.name = "TailMidBone";
	tailMid.position.set(0.126, 0.209, -0.063);
	tailBase.add(tailMid);
	tailTip.name = "TailTipBone";
	tailTip.position.set(0.016, 0.12, -0.072);
	tailMid.add(tailTip);
	// A packed gland opens into an offset spiral. Distribute wires in the roll
	// cross-section instead of drawing coplanar rings with a common centre.
	const palette = [
		0xb73535, 0xe18334, 0xe7bd47, 0x508264, 0x3d7592, 0x694679, 0xc45a79,
		0x44a9ad, 0x9c4536,
	];
	const strands = palette.map(() => [] as THREE.BufferGeometry[]);
	for (let j = 0; j < 34; j++) {
		const a = j * 2.39996323,
			r = Math.sqrt((j + 0.5) / 34),
			dx = r * cos(a),
			dy = r * sin(a);
		const x = 0.135 + 0.093 * dx,
			radius = 0.142 + 0.052 * dy;
		const points = [
			new V(0.038 * dx, 0.038 * dy, 0.007),
			new V(0.037 + 0.045 * dx, -0.014 + 0.043 * dy, -0.066),
			new V(0.099 + 0.059 * dx, 0.017 + 0.02 * dy, -0.131 + 0.039 * dy),
			new V(0.137 + 0.074 * dx, 0.123, -0.157 + 0.045 * dy),
			new V(x - 0.048, 0.207, -0.23 + radius - 0.009),
		];
		const turns = 1.138 + 0.082 * sin(a + 1);
		for (let k = 0; k <= 35; k++) {
			const t = k / 35,
				angle = tau * t * turns;
			const rho = radius + 0.004 * sin(angle * 3 + j) - 0.002 * t ** 5;
			points.push(
				new V(
					x +
						0.014 * sin(angle + j * 0.36) +
						0.017 * t -
						0.082 * cos(angle) +
						0.039 * sin(angle),
					0.309 + (rho + 0.022) * sin(angle),
					-0.224 + rho * cos(angle) - 0.035 * sin(angle),
				),
			);
		}
		const line = new THREE.CatmullRomCurve3(points);
		const cable = new THREE.TubeGeometry(line, 83, 0.009, 8, false);
		// Neck the insulation down at the gland to retain the packed bundle.
		const attr = cable.getAttribute("position");
		for (let i = 0; i <= 83; i++) {
			const center = line.getPointAt(i / 83),
				scale = 0.68 + 0.32 * THREE.MathUtils.smoothstep(i, 0, 18);
			for (let k = 0; k <= 8; k++) {
				const idx = i * 9 + k,
					p = new V().fromBufferAttribute(attr, idx).lerp(center, 1 - scale);
				attr.setXYZ(idx, p.x, p.y, p.z);
			}
		}
		const cap = new THREE.SphereGeometry(0.009, 8, 6).translate(
			...line.getPoint(1).toArray(),
		);
		strands[j % palette.length].push(cable, cap);
	}
	strands.forEach((items, i) => {
		const pvc = new THREE.MeshStandardMaterial({
			color: palette[i],
			roughness: 0.401,
			metalness: 0.015,
		});
		mesh("Wire bundle " + i, mergeGeometries(items), pvc, tailBase);
		for (const g of items) g.dispose();
	});
	return {
		torsoGroup,
		neckRocker,
		rockerMat,
		tailBase,
		tailMid,
		tailTip,
		setRocker,
	};
}
