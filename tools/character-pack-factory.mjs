#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const FLOW_PROJECT_ID = "1a6c4b90-11cd-4576-9a28-5cb787852a4a";
const FLOW_TOOL_ID = "16cdd907-9fd9-42ec-a53c-276ef4c44640";
const FLOW_TOOL_URL = `https://flow.google.com/project/${FLOW_PROJECT_ID}/tool/${FLOW_TOOL_ID}`;

function fail(msg) {
  console.error(`[character-pack-factory] ${msg}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const cmd = args[0];
  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log(`Usage:
  bun tools/character-pack-factory.mjs prepare <charId> [--out <dir>]
  bun tools/character-pack-factory.mjs ingest <zipOrDir> --char <charId>`);
    process.exit(0);
  }
  const positional = [];
  const flags = {};
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = args[i + 1] && !args[i + 1].startsWith("--") ? args[++i] : "true";
      flags[key] = val;
    } else {
      positional.push(a);
    }
  }
  return { cmd, positional, flags };
}

function loadFlowConfig(charId) {
  const cfgPath = path.join(REPO_ROOT, "public", "cast", "flow-packs", `${charId}-flow-config.json`);
  if (!fs.existsSync(cfgPath)) {
    fail(`Missing flow config: ${cfgPath}`);
  }
  return { cfgPath, config: JSON.parse(fs.readFileSync(cfgPath, "utf8")) };
}

function inferRole(filePath) {
  const lower = path.basename(filePath).toLowerCase();
  if (lower.includes("scale") || lower.includes("lineup")) return "DU Scale";
  if (lower.includes("turnaround") || lower.includes("cutout") || lower.includes("bible-hero")) return "Turnaround";
  if (lower.includes("rig") || lower.includes("limb") || lower.includes("skeleton") || lower.includes("headstates")) {
    return "Skeleton/Limbs";
  }
  if (lower.includes("instrument") || lower.includes("guitar") || lower.includes("amp") || lower.includes("shred")) {
    return "Instrument";
  }
  return "Action";
}

function collectReferenceSheets(charId, config) {
  const candidates = [];
  const seen = new Set();
  const add = (p, forcedRole) => {
    if (!p || typeof p !== "string") return;
    const abs = path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
    if (seen.has(abs) || !fs.existsSync(abs)) return;
    seen.add(abs);
    candidates.push({ source: abs, role: forcedRole ?? inferRole(abs) });
  };

  if (Array.isArray(config.referenceSheets)) {
    for (const ref of config.referenceSheets) add(ref);
  }
  add(config.portraitImage, "Turnaround");
  add(config.bodyTurnaroundImage, "Turnaround");

  const castDir = path.join(REPO_ROOT, "public", "cast", charId);
  if (fs.existsSync(castDir)) {
    for (const file of ["bible-hero.webp", "puppet-rig.webp", "idle.webp", "walk.webp", "shred.webp", "sing.webp", "bow.webp"]) {
      add(path.join(castDir, file));
    }
  }
  return candidates.slice(0, 10);
}

function cmdPrepare(charId, flags) {
  if (!charId) fail("prepare requires <charId>");
  const { cfgPath, config } = loadFlowConfig(charId);
  const outDir = flags.out
    ? path.resolve(REPO_ROOT, flags.out)
    : path.join(REPO_ROOT, "tmp", "flow-bundles", charId);
  const refsDir = path.join(outDir, "refs");
  fs.mkdirSync(refsDir, { recursive: true });

  fs.copyFileSync(cfgPath, path.join(outDir, `${charId}-flow-config.json`));

  const refs = collectReferenceSheets(charId, config);
  const bundledRefs = refs.map((ref, idx) => {
    const slugRole = ref.role.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const ext = path.extname(ref.source) || ".png";
    const destName = `${String(idx + 1).padStart(2, "0")}-${slugRole}-${path.basename(ref.source, ext)}${ext}`;
    const destPath = path.join(refsDir, destName);
    fs.copyFileSync(ref.source, destPath);
    return { index: idx + 1, role: ref.role, file: `refs/${destName}`, source: ref.source };
  });

  const bundleManifest = {
    schema: "studio404.flow-bundle/v1",
    charId,
    name: config.name ?? charId,
    du: config.du ?? 94,
    mm: config.mm ?? 239,
    fps: config.fps ?? 12,
    flowProjectId: FLOW_PROJECT_ID,
    flowToolId: FLOW_TOOL_ID,
    flowToolUrl: FLOW_TOOL_URL,
    referenceCount: bundledRefs.length,
    references: bundledRefs,
  };
  fs.writeFileSync(path.join(outDir, "bundle-manifest.json"), JSON.stringify(bundleManifest, null, 2));
  fs.writeFileSync(
    path.join(outDir, "README-FLOW-TOOL.txt"),
    [
      `Flow Custom Tool: ${FLOW_TOOL_URL}`,
      `Character: ${bundleManifest.name} (${charId}) — ${bundleManifest.du} DU (${bundleManifest.mm} mm) @ ${bundleManifest.fps} fps`,
      `1. Paste ${charId}-flow-config.json into Character Config JSON.`,
      `2. Upload ${bundledRefs.length} role-tagged sheets from refs/.`,
      `3. Set Art Style text box and export <charId>-manifest.json + turnaround.png + limbs.png + filmstrips/<anim>-12fps.png.`,
      `4. Run: bun tools/character-pack-factory.mjs ingest <zipOrDir> --char ${charId}`,
    ].join("\n") + "\n",
  );

  console.log(
    JSON.stringify({
      ok: true,
      command: "prepare",
      charId,
      outDir,
      referenceCount: bundledRefs.length,
      flowToolUrl: FLOW_TOOL_URL,
    }),
  );
}

function defringeAndConvertToWebp(jobs) {
  const rembgBin = fs.existsSync("/home/jesse/.local/bin/rembg") ? "/home/jesse/.local/bin/rembg" : "rembg";
  for (const job of jobs) {
    const tmpPng = `${job.dst}.rembg.png`;
    try {
      execFileSync(rembgBin, ["i", "-m", "birefnet-general-lite", job.src, tmpPng], { stdio: "pipe" });
      execFileSync("magick", [tmpPng, "-quality", "92", job.dst], { stdio: "pipe" });
    } finally {
      if (fs.existsSync(tmpPng)) fs.rmSync(tmpPng, { force: true });
    }
  }
}

function buildBlenderRigScript(charId, rigJson) {
  const heightM = ((rigJson.du ?? 94) / 100) * 1.8;
  const pivots = rigJson.limbPivots ?? {};
  const toWorld = (p, fallbackX = 0.5, fallbackY = 0.5) => {
    const nx = p?.x ?? fallbackX;
    const ny = p?.y ?? fallbackY;
    return [Number(((nx - 0.5) * heightM * 0.75).toFixed(4)), 0, Number(((1 - ny) * heightM).toFixed(4))];
  };
  const boneCoords = {
    root: toWorld(pivots["root-foot"], 0.5, 0.9),
    pelvis: toWorld(pivots.pelvis, 0.5, 0.7),
    spine: toWorld(pivots.spine, 0.5, 0.58),
    neck: toWorld(pivots.neck, 0.5, 0.45),
    head: toWorld(pivots["head-jaw"], 0.5, 0.3),
    shoulderL: toWorld(pivots["shoulder-l"], 0.38, 0.48),
    handL: toWorld(pivots["hand-l"], 0.43, 0.65),
    shoulderR: toWorld(pivots["shoulder-r"], 0.62, 0.48),
    handR: toWorld(pivots["hand-r"], 0.57, 0.65),
    prop: toWorld(pivots.prop, 0.5, 0.6),
  };

  return `import math
import os
import bpy

CHAR_ID = ${JSON.stringify(charId)}
HEIGHT_M = ${heightM.toFixed(4)}
CAST_DIR = os.path.dirname(os.path.abspath(__file__))
BONE_COORDS = ${JSON.stringify(boneCoords, null, 2)}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def make_matte_plane(name, image_rel, z_offset, width, height):
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, z_offset, height * 0.5), rotation=(math.pi * 0.5, 0.0, 0.0))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (width, 1.0, height)
    mat = bpy.data.materials.new(name=f"{name}_Mat")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.0
    img_path = os.path.join(CAST_DIR, image_rel)
    if os.path.exists(img_path):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(img_path)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    obj.data.materials.append(mat)
    return obj

body_plane = make_matte_plane(f"{CHAR_ID}_Turnaround", "turnaround.webp", 0.0, HEIGHT_M * 0.75, HEIGHT_M)
limbs_plane = make_matte_plane(f"{CHAR_ID}_Limbs", "limbs.webp", -0.015, HEIGHT_M * 0.75, HEIGHT_M)

arm_data = bpy.data.armatures.new(f"{CHAR_ID}_ArmatureData")
arm_obj = bpy.data.objects.new(f"{CHAR_ID}_Armature", arm_data)
scene.collection.objects.link(arm_obj)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones

def add_bone(name, head, tail, parent=None):
    b = eb.new(name)
    b.head = head
    b.tail = tail if head != tail else [tail[0], tail[1], tail[2] + 0.08]
    if parent:
        b.parent = parent
    return b

b_root = add_bone("root-foot", BONE_COORDS["root"], BONE_COORDS["pelvis"])
b_pelvis = add_bone("pelvis", BONE_COORDS["pelvis"], BONE_COORDS["spine"], b_root)
b_spine = add_bone("spine", BONE_COORDS["spine"], BONE_COORDS["neck"], b_pelvis)
b_neck = add_bone("neck", BONE_COORDS["neck"], BONE_COORDS["head"], b_spine)
b_head = add_bone("head-jaw", BONE_COORDS["head"], [BONE_COORDS["head"][0], 0.0, BONE_COORDS["head"][2] + 0.14], b_neck)
b_sh_l = add_bone("shoulder-l", BONE_COORDS["spine"], BONE_COORDS["shoulderL"], b_spine)
b_arm_l = add_bone("arm-l", BONE_COORDS["shoulderL"], BONE_COORDS["handL"], b_sh_l)
b_hand_l = add_bone("hand-l", BONE_COORDS["handL"], [BONE_COORDS["handL"][0], 0.0, BONE_COORDS["handL"][2] - 0.08], b_arm_l)
b_sh_r = add_bone("shoulder-r", BONE_COORDS["spine"], BONE_COORDS["shoulderR"], b_spine)
b_arm_r = add_bone("arm-r", BONE_COORDS["shoulderR"], BONE_COORDS["handR"], b_sh_r)
b_hand_r = add_bone("hand-r", BONE_COORDS["handR"], [BONE_COORDS["handR"][0], 0.0, BONE_COORDS["handR"][2] - 0.08], b_arm_r)
add_bone("prop", BONE_COORDS["prop"], [BONE_COORDS["prop"][0] + 0.12, -0.02, BONE_COORDS["prop"][2]], b_spine)

bpy.ops.object.mode_set(mode="POSE")
for side in ("l", "r"):
    ik_target = arm_obj.pose.bones[f"arm-{side}"]
    c = ik_target.constraints.new("IK")
    c.chain_count = 2

bpy.ops.object.mode_set(mode="OBJECT")
body_plane.parent = arm_obj
limbs_plane.parent = arm_obj

out_blend = os.path.join(CAST_DIR, f"{CHAR_ID}.blend")
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
print(f"[build_blender_rig] Saved {out_blend}")
`;
}

function cmdIngest(zipOrDir, flags) {
  const charId = flags.char;
  if (!zipOrDir || !charId) fail("ingest requires <zipOrDir> --char <charId>");
  const srcInput = path.resolve(REPO_ROOT, zipOrDir);
  if (!fs.existsSync(srcInput)) fail(`Input not found: ${srcInput}`);

  const { config } = loadFlowConfig(charId);
  let workDir = srcInput;
  let tempDir = null;
  if (fs.statSync(srcInput).isFile() && srcInput.toLowerCase().endsWith(".zip")) {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `pack-ingest-${charId}-`));
    execFileSync("unzip", ["-oq", srcInput, "-d", tempDir], { stdio: "pipe" });
    workDir = tempDir;
  }

  try {
    const manifestPath = [
      path.join(workDir, `${charId}-manifest.json`),
      path.join(workDir, "manifest.json"),
    ].find((p) => fs.existsSync(p));
    if (!manifestPath) fail(`Missing ${charId}-manifest.json or manifest.json in ${workDir}`);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

    const outCharDir = path.join(REPO_ROOT, "public", "cast", charId);
    const outFilmstripsDir = path.join(outCharDir, "filmstrips");
    fs.mkdirSync(outFilmstripsDir, { recursive: true });

    const jobs = [];
    const findImage = (base) =>
      [".png", ".webp", ".jpg"].map((ext) => path.join(workDir, `${base}${ext}`)).find((p) => fs.existsSync(p));

    const turnaroundSrc = findImage("turnaround");
    if (turnaroundSrc) jobs.push({ src: turnaroundSrc, dst: path.join(outCharDir, "turnaround.webp") });
    const limbsSrc = findImage("limbs");
    if (limbsSrc) jobs.push({ src: limbsSrc, dst: path.join(outCharDir, "limbs.webp") });

    const animEntries = {};
    const rawAnims = manifest.animations ?? {};
    for (const [animName, spec] of Object.entries(rawAnims)) {
      const sheetRel = spec.sheet ?? `filmstrips/${animName}-12fps.png`;
      const sheetBase = sheetRel.replace(/\.(png|webp|jpg)$/i, "");
      const srcSheet =
        [sheetRel, `${sheetBase}.png`, `${sheetBase}.webp`, `filmstrips/${animName}-12fps.png`, `filmstrips/${animName}-12fps.webp`]
          .map((rel) => path.join(workDir, rel))
          .find((p) => fs.existsSync(p));
      if (!srcSheet) fail(`Missing filmstrip sheet for animation "${animName}" in ${workDir}`);
      const outRel = `filmstrips/${animName}-12fps.webp`;
      jobs.push({ src: srcSheet, dst: path.join(outCharDir, outRel) });
      animEntries[animName] = {
        sheet: outRel,
        cols: spec.cols ?? 4,
        rows: spec.rows ?? 2,
        frames: spec.frames ?? (spec.cols ?? 4) * (spec.rows ?? 2),
        fps: spec.fps ?? manifest.fps ?? config.fps ?? 12,
        loop: spec.loop ?? true,
        frameWidth: spec.frameWidth ?? 256,
        frameHeight: spec.frameHeight ?? 340,
      };
    }

    if (jobs.length === 0) fail("No images found to defringe/convert.");
    defringeAndConvertToWebp(jobs);

    const rigJson = {
      schema: "studio404.rig/v1",
      id: charId,
      name: manifest.name ?? config.name ?? charId,
      du: manifest.du ?? config.du ?? 94,
      mm: manifest.mm ?? config.mm ?? 239,
      fps: manifest.fps ?? config.fps ?? 12,
      limbPivots: manifest.limbPivots ?? config.limbPivots ?? {},
      instrumentSocket: manifest.instrumentSocket ?? {
        pivot: "prop",
        offsetX: 0,
        offsetY: 0,
        zLayer: 0.02,
      },
      animations: animEntries,
    };
    const rigJsonPath = path.join(outCharDir, "rig.json");
    fs.writeFileSync(rigJsonPath, JSON.stringify(rigJson, null, 2) + "\n");

    const pyRigPath = path.join(outCharDir, "build_blender_rig.py");
    fs.writeFileSync(pyRigPath, buildBlenderRigScript(charId, rigJson));

    let blendPath = null;
    try {
      execFileSync("blender", ["--factory-startup", "--background", "--python", pyRigPath], { stdio: "pipe" });
      const candidateBlend = path.join(outCharDir, `${charId}.blend`);
      if (fs.existsSync(candidateBlend)) blendPath = candidateBlend;
    } catch {
      // Blender optional on headless CI without blender binary
    }

    console.log(
      JSON.stringify({
        ok: true,
        command: "ingest",
        charId,
        rigJsonPath,
        filmstrips: Object.keys(animEntries).length,
        pyRigPath,
        blendPath,
      }),
    );
  } finally {
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

const { cmd, positional, flags } = parseArgs(process.argv);
if (cmd === "prepare") {
  cmdPrepare(positional[0], flags);
} else if (cmd === "ingest") {
  cmdIngest(positional[0], flags);
} else {
  fail(`Unknown command: ${cmd}`);
}
