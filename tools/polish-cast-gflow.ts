#!/usr/bin/env bun
/**
 * Studio 404 Cast Macro-Polish & Google Flow Queue Runner (`tools/polish-cast-gflow.ts`)
 *
 * Brings all 20 Studio 404 characters up to Click/Thrum `/img2threejs` animated-character polish:
 *   1. Selects 4–6 pure `bibleAudit`-locked canonical reference plates per character (never 1 ref,
 *      zero pixel-hacking, never mixing deprecated v1 redesign eras).
 *   2. Generates `count: 3` candidates via `gflow image gen` (`--model nano-pro`)
 *      serially with pacing so Flow's RPC rate limiter is never tripped:
 *        - `01_delit_front`: 3:4 0° 5500K flat shadow-free `#808080` orthographic master (25% headroom)
 *        - `02_ortho_turnaround`: 16:9 4-view empty-handed orthographic turnaround (`0°, 45°, 90°, 180°`)
 *        - `03_macro_details`: 16:9 4-column macro callout sheet (Headgear/Crown, Hands/Clamps/Fingers,
 *          Footwear/Boots/Laces/Soles, and Zero-Gap Shoulder/Waist/Ankle Socket Seals)
 *        - `04_acting_filmstrip`: 16:9 4-pose sequential acting filmstrip (`Ready -> Lift -> Cue -> Settle`)
 *   3. Upscales selected winners to 4K (`gflow image upscale <id> --scale 4k`, 0 credits).
 *   4. MANDATORY DESIGNCRAFT RULE: Automatically attaches EVERY new 4K image + its exact verbatim
 *      text prompt onto a new spread in `<DisplayName>.designcraft` via `designcraft-cli script`
 *      (attaching via `--connect <port>` when a live DesignCraft bridge is specified, or saving cleanly).
 *
 * Usage:
 *   bun tools/polish-cast-gflow.ts --plan
 *   bun tools/polish-cast-gflow.ts --cast watt,fuzz,gruff --execute
 *   bun tools/polish-cast-gflow.ts --cast clank,chip,tally,deck --only 01_delit_front,02_ortho_turnaround --execute
 *   bun tools/polish-cast-gflow.ts --all-remaining --execute [--connect 9229]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const GFLOW_PROFILE = process.env.GFLOW_PROFILE ?? "default";
const MANIFEST_PATH = path.join(REPO_ROOT, "public/cast/manifest.json");
const ASSETS_ROOT = "/run/media/jesse/Speedy/magic-studio-assets";
const BIBLES_ROOT = path.join(ASSETS_ROOT, "bibles/characters/studio404");
const QUEUE_OUT_DIR = path.join(ASSETS_ROOT, "moppets/cast-polish-queue");
const SPEEDY_TMP_DIR = path.join(ASSETS_ROOT, "tmp");
const MIN_FREE_GIB = 10;

/**
 * Hard storage guardrail: EVERY generated image, 4K upscale, temp buffer, and queue manifest
 * MUST live strictly inside `/run/media/jesse/Speedy/magic-studio-assets` — NEVER on `/` or `/home`.
 */
function assertInsideSpeedyAssets(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  const rootWithSep = ASSETS_ROOT.endsWith(path.sep) ? ASSETS_ROOT : ASSETS_ROOT + path.sep;
  if (resolved !== ASSETS_ROOT && !resolved.startsWith(rootWithSep)) {
    throw new Error(
      `STORAGE GUARD VIOLATION: Refusing path outside ${ASSETS_ROOT}: ${resolved}`,
    );
  }
  return resolved;
}

function assertSpeedyFreeSpace(): void {
  assertInsideSpeedyAssets(ASSETS_ROOT);
  if (!fs.existsSync(ASSETS_ROOT)) {
    throw new Error(`STORAGE GUARD: ${ASSETS_ROOT} is not mounted!`);
  }
  const st = fs.statfsSync(ASSETS_ROOT);
  const freeGiB = (Number(st.bavail) * Number(st.bsize)) / 1024 ** 3;
  if (freeGiB < MIN_FREE_GIB) {
    throw new Error(
      `STORAGE GUARD: Only ${freeGiB.toFixed(1)} GiB free on ${ASSETS_ROOT} (< ${MIN_FREE_GIB} GiB safety floor).`,
    );
  }
  fs.mkdirSync(SPEEDY_TMP_DIR, { recursive: true });
}

function speedyChildEnv(): NodeJS.ProcessEnv {
  fs.mkdirSync(SPEEDY_TMP_DIR, { recursive: true });
  return {
    ...process.env,
    GFLOW_CLI_UPDATE_CHECK: "0",
    GFLOW_CLI_OUTPUT_DIR: ASSETS_ROOT,
    TMPDIR: SPEEDY_TMP_DIR,
    TMP: SPEEDY_TMP_DIR,
    TEMP: SPEEDY_TMP_DIR,
  };
}

const CAST_FLOW_PROJECTS: Record<string, string> = {
  click: "56df6040-0746-4097-9b63-7631c13d713d",
  clank: "1a6c4b90-11cd-4576-9a28-5cb787852a4a",
  thrum: "12b01ab4-941c-4af5-bfc8-22b42e699a5a",
  chip: "97d08bc1-fb6e-4d11-a4cf-d714730ac62b",
  tally: "4a354bf5-6db1-4b4c-8fe6-c4022844354e",
  deck: "2b950684-1635-4aac-921f-3238631b2d66",
  watt: "3ac42e1f-fa82-406e-bbd3-497193eece94",
};

const ALREADY_POLISHED_FULL = new Set(["click", "thrum"]);

// Completed 4K + DesignCraft-attached deliverables recorded in this wave
const COMPLETED_DELIVERABLES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  clank: {
    "03_macro_details": "/run/media/jesse/Speedy/magic-studio-assets/images/2026-11-29/ea893464-2c7f-4898-930c-42e3f3b00250_4k.png",
    "04_acting_filmstrip": "/run/media/jesse/Speedy/magic-studio-assets/images/2026-11-29/1524fb5a-5169-4efd-a9b2-e987654ec6c3_4k.png",
  },
  chip: {
    "03_macro_details": "/run/media/jesse/Speedy/magic-studio-assets/images/2026-11-29/49c61a4d-9b4a-4e6a-9b58-9929396aac58_4k.png",
    "04_acting_filmstrip": "/run/media/jesse/Speedy/magic-studio-assets/images/2026-11-29/fc6c7b57-8634-4b8b-b816-64214ec21839_4k.png",
  },
  tally: {
    "03_macro_details": "/run/media/jesse/Speedy/magic-studio-assets/images/2026-11-29/6bf9c020-f93c-45f1-8b0d-2bfdf5c39be3_4k.png",
    "04_acting_filmstrip": "/run/media/jesse/Speedy/magic-studio-assets/images/2026-11-29/d424792e-1316-41d8-9f85-9d8595914db5_4k.png",
  },
  deck: {
    "03_macro_details": "/run/media/jesse/Speedy/magic-studio-assets/images/2026-11-29/dd4e6c0c-1a13-4c1e-b811-83268fa2c3cd_4k.png",
    "04_acting_filmstrip": "/run/media/jesse/Speedy/magic-studio-assets/images/2026-11-29/a92eb449-5262-4b45-a563-6dae0c44112b_4k.png",
  },
  watt: {
    "03_macro_details": "/run/media/jesse/Speedy/magic-studio-assets/images/2026-11-29/6e18ce31-00d3-4b11-9592-dc574f20ec55_4k.png",
  },
};

interface CastBibleAudit {
  bibleFile?: string;
  bibleHeroSrc?: string;
  bibleHeroUrl?: string;
  notes?: string;
}

interface CastCharacterEntry {
  displayName: string;
  heightDu: number;
  role?: string;
  bibleAudit?: CastBibleAudit;
}

interface DeliverableSpec {
  slug: string;
  title: string;
  aspect: "3:4" | "16:9";
  prompt: string;
  completed4kPath: string | null;
}

function walkImages(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkImages(full));
    } else if (/\.(png|jpe?g|webp)$/i.test(entry.name) && !/qa/i.test(full)) {
      results.push(full);
    }
  }
  return results.sort();
}

function selectCanonicalRefs(castId: string, entry: CastCharacterEntry): string[] {
  const displayName = entry.displayName;
  const rehearsalDir = path.join(REPO_ROOT, "public/rehearsal/cast", castId);
  const bibleImgDir = path.join(BIBLES_ROOT, displayName, "img");
  const candidates: string[] = [];

  // 1. Always anchor on the official `bibleAudit.bibleHeroSrc` and `/cast/<id>/bible-hero.webp` first
  if (entry.bibleAudit?.bibleHeroSrc) {
    const heroAbs = path.join(ASSETS_ROOT, entry.bibleAudit.bibleHeroSrc);
    if (fs.existsSync(heroAbs)) candidates.push(heroAbs);
  }
  const publicHero = path.join(REPO_ROOT, "public/cast", castId, "bible-hero.webp");
  if (fs.existsSync(publicHero) && !candidates.includes(publicHero)) {
    candidates.push(publicHero);
  }

  for (const rel of ["staged-front.webp", "turnaround.webp", "storyboard.webp"]) {
    const p = path.join(rehearsalDir, rel);
    if (fs.existsSync(p) && !candidates.includes(p)) candidates.push(p);
  }

  // Era filter so SportWalkman v3 / Wired v3 / Canon v2 never pull deprecated v1 images
  let allBibleImgs = walkImages(bibleImgDir);
  if (castId === "deck") {
    allBibleImgs = allBibleImgs.filter((p) => /(SportWalkman|3D_Rig_v3)/i.test(path.basename(p)));
  } else if (castId === "gruff") {
    allBibleImgs = allBibleImgs.filter((p) => /(v3|Wired|3D_Rig_v3)/i.test(path.basename(p)));
  }

  const priority = allBibleImgs.filter((p) =>
    /(_CANON|3D_Rig_v3|Turnaround|MechanicalCutouts|Blowout|01_Hero|02_Turnaround|SportWalkman)/i.test(
      path.basename(p),
    ),
  );
  for (const p of [...priority, ...allBibleImgs]) {
    if (!candidates.includes(p)) candidates.push(p);
    if (candidates.length >= 6) break;
  }
  return candidates.slice(0, 6);
}

function readCharacterSummary(castId: string, entry: CastCharacterEntry): string {
  const displayName = entry.displayName;
  const auditNote = entry.bibleAudit?.notes ? ` [${entry.bibleAudit.notes}]` : "";
  const rehearsalBible = path.join(REPO_ROOT, "public/rehearsal/cast", castId, "bible.md");
  if (fs.existsSync(rehearsalBible)) {
    const raw = fs.readFileSync(rehearsalBible, "utf8");
    const firstPara = raw
      .split(/\n\s*\n/)
      .map((s) => s.replace(/^#.*\n?/gm, "").replace(/!\[.*?\]\(.*?\)/g, "").trim())
      .find((s) => s.length > 25);
    if (firstPara) return `${firstPara.replace(/\s+/g, " ")}${auditNote}`;
  }
  const mdBible = path.join(BIBLES_ROOT, displayName, `${displayName}.md`);
  if (fs.existsSync(mdBible)) {
    const raw = fs.readFileSync(mdBible, "utf8").slice(0, 600).replace(/[#*`]/g, "").replace(/\s+/g, " ").trim();
    if (raw) return `${raw.slice(0, 260)}${auditNote}`;
  }
  return `${displayName}, ${entry.heightDu} DU Studio 404 stop-motion instrument puppet (${entry.role ?? "performer"})${auditNote}`;
}

function buildDeliverables(castId: string, entry: CastCharacterEntry, summary: string): DeliverableSpec[] {
  const displayName = entry.displayName;
  const doneMap = COMPLETED_DELIVERABLES[castId] ?? {};
  return [
    {
      slug: "01_delit_front",
      title: `IMG2THREEJS · 4K DE-LIT ORTHO MASTER (${displayName.toUpperCase()})`,
      aspect: "3:4",
      completed4kPath: doneMap["01_delit_front"] ?? null,
      prompt: `Full-body orthographic front 0-degree character reference plate of ${displayName} (${summary}) matching the attached canonical Studio 404 reference images, centered on a flat solid #808080 neutral studio grey backdrop under even 5500K shadow-free diffuse lighting for surface texture extraction and 3D reconstruction. Footwear or foot tips rest cleanly at the 0.90 ground baseline with 25 percent empty grey headroom above the highest crown or antenna tip. Preserve every exact canonical material, fastener, display bezel, garment seam, hand/clamp/wing mechanism, and foot/boot detail with zero air gaps at neck, shoulders, waist, wrists, or ankles. No floor shadow, no extra captions, no watermarks.`,
    },
    {
      slug: "02_ortho_turnaround",
      title: `4-VIEW ORTHO TURNAROUND (${displayName.toUpperCase()})`,
      aspect: "16:9",
      completed4kPath: doneMap["02_ortho_turnaround"] ?? null,
      prompt: `Technical four-angle orthographic character turnaround sheet of ${displayName} (${summary}) from the attached reference images, standing at identical ${entry.heightDu} DU scale and shared horizontal ground baseline from left to right on a flat solid #808080 neutral studio grey backdrop under shadow-free 5500K diffuse lighting: View 1 (far left, 0-degree Front), View 2 (center-left, 45-degree Front-Left Three-Quarter with chest and foot/boot toes both pointing 45 degrees forward-left), View 3 (center-right, 90-degree True Side Profile facing viewer-left with face/front panel AND foot/boot toes ALL pointing viewer-left together and heels aligned under the back panel), View 4 (far right, 180-degree Rear showing back panel fasteners, rear seams, and heels). Open daylight clearance between arms/wings and torso, zero floating joint gaps, no extra captions, no watermarks.`,
    },
    {
      slug: "03_macro_details",
      title: `4K MACRO CALLOUTS · HEAD · HANDS · FEET · SEALS (${displayName.toUpperCase()})`,
      aspect: "16:9",
      completed4kPath: doneMap["03_macro_details"] ?? null,
      prompt: `Technical 3D asset macro callout sheet on flat neutral #808080 studio grey under even 5500K diffuse studio lighting, showing four ultra-clear close-up orthographic component studies of ${displayName} (${entry.role ?? "Studio 404 performer"}) strictly matching the exact canonical anatomy in the attached reference images, arranged in four clean isolated columns from left to right: Study 1 (far left, Head / Crown / Face Hardware Macro): close-up of head casing bevels, screen/lens/beak details, crown hardware or headgear cushions, and fasteners with zero floating gaps. Study 2 (center-left, Arms / Wings / Clamps / Hands Macro): close-up of sleeve/conduit/bellows arm, wrist ferrule, and exact canonical mechanical fingers, clamps, or wing tips. Study 3 (center-right, Legs & Canonical Footwear / Feet Macro): close-up of leg hinge hardware and exact canonical footwear or mechanical bird/tripod feet resting flat with zero heel gap. Study 4 (far right, Garment & Zero-Gap Socket Seals Macro): close-up of vest/coat/chassis seams and neck, shoulder, and waist socket seals with zero empty air space. No extra captions, no watermarks.`,
    },
    {
      slug: "04_acting_filmstrip",
      title: `ACTING FILMSTRIP · 4-BEAT PERFORMANCE SEQUENCE (${displayName.toUpperCase()})`,
      aspect: "16:9",
      completed4kPath: doneMap["04_acting_filmstrip"] ?? null,
      prompt: `Four-pose horizontal sequential stop-motion acting filmstrip of ${displayName} (${summary}) from the attached reference images, standing side-by-side from left to right at identical ${entry.heightDu} DU scale and shared ground baseline on a clean neutral warm studio grey seamless backdrop: Pose 1 (far left, Beat 1 Ready): calm attentive Studio 404 rest stance. Pose 2 (center-left, Beat 2 Anticipation): expressive preparatory lift of primary arm/wing/clamp and subtle head tilt. Pose 3 (center-right, Beat 3 Peak Cue): signature high-energy performance gesture with clear silhouette and lit indicator/face expression, keeping exact canonical hand/clamp/foot anatomy. Pose 4 (far right, Beat 4 Settle): warm musical follow-through returning cleanly toward rest balance. Consistent proportions, hands, footwear/feet, and sealed joints across all four poses, clean separation between figures, no extra captions, no watermarks.`,
    },
  ];
}

function getSpreadCount(designcraftPath: string, connectPort: string | null): number {
  assertInsideSpeedyAssets(designcraftPath);
  const args = connectPort
    ? ["script", "-", "--connect", connectPort]
    : ["script", "-", "--in", designcraftPath];
  const res = spawnSync("designcraft-cli", args, {
    input: "document.inspect {}\n",
    encoding: "utf8",
    env: speedyChildEnv(),
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) {
    throw new Error(`designcraft-cli inspect failed (${designcraftPath}): ${res.stderr || res.stdout}`);
  }
  const parsed = JSON.parse(res.stdout.trim());
  const doc = Array.isArray(parsed) ? parsed[0] : (parsed?.results?.[0] ?? parsed);
  const spreads = doc?.spreads ?? doc?.result?.spreads;
  if (!Array.isArray(spreads)) {
    throw new Error(`Unexpected document.inspect shape for ${designcraftPath}`);
  }
  return spreads.length;
}

/**
 * MANDATORY DESIGNCRAFT RULE:
 * Attaches the newly generated/upscaled image + its exact verbatim prompt onto a new spread
 * in `<DisplayName>.designcraft` via `designcraft-cli` (`--connect` live bridge or `--in` / `--save`).
 */
export function attachImageAndPromptToDesigncraft(opts: {
  designcraftPath: string;
  imagePath: string;
  headline: string;
  flowProjectId: string;
  referenceImages: string[];
  prompt: string;
  connectPort: string | null;
}): void {
  assertInsideSpeedyAssets(opts.designcraftPath);
  assertInsideSpeedyAssets(opts.imagePath);
  const spreadIdx = getSpreadCount(opts.designcraftPath, opts.connectPort);
  const refsShort = opts.referenceImages.map((r) => path.basename(r)).join(", ");
  const storyText = `${opts.headline} (${path.basename(opts.imagePath)})\nFlow Project: ${opts.flowProjectId} (${GFLOW_PROFILE} · nano-pro · 4K upscale)\nRefs: ${refsShort}\n\nExact Prompt:\n${opts.prompt}`;

  const isPortrait = /01_delit_front/i.test(opts.headline) || /3:4/.test(opts.headline);
  const imgWidth = isPortrait ? 250 : 540;
  const textRect = isPortrait ? [304, 36, 576, 756] : [36, 356, 576, 756];

  const scriptLines = [
    `layout.pages.insert ${JSON.stringify({ count: 1 })}`,
    `file.place ${JSON.stringify({ path: opts.imagePath, spread: spreadIdx, x: 36, y: 36, width: imgWidth })}`,
    `frame.create ${JSON.stringify({ spread: spreadIdx, rect: textRect, content: "text", text: storyText })}`,
  ].join("\n") + "\n";

  const cliArgs = opts.connectPort
    ? ["script", "-", "--connect", opts.connectPort, "--save", opts.designcraftPath]
    : ["script", "-", "--in", opts.designcraftPath, "--save", opts.designcraftPath];

  const res = spawnSync("designcraft-cli", cliArgs, {
    input: scriptLines,
    encoding: "utf8",
    env: speedyChildEnv(),
    maxBuffer: 32 * 1024 * 1024,
  });
  if (res.status !== 0) {
    throw new Error(`designcraft-cli attach failed (${opts.designcraftPath}): ${res.stderr || res.stdout}`);
  }
  console.log(`  ✓ Attached ${path.basename(opts.imagePath)} + exact prompt to ${path.basename(opts.designcraftPath)} (spread ${spreadIdx})`);
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const args = process.argv.slice(2);
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as {
    characters: Record<string, CastCharacterEntry>;
  };
  const allIds = Object.keys(manifest.characters).sort();

  const castArgIdx = args.indexOf("--cast");
  const onlyArgIdx = args.indexOf("--only");
  const connectArgIdx = args.indexOf("--connect");
  const connectPort =
    connectArgIdx !== -1 && args[connectArgIdx + 1]
      ? args[connectArgIdx + 1]!
      : process.env.DESIGNCRAFT_CONNECT_PORT ?? null;

  const onlySlugs =
    onlyArgIdx !== -1 && args[onlyArgIdx + 1]
      ? new Set(args[onlyArgIdx + 1]!.split(",").map((s) => s.trim()).filter(Boolean))
      : null;

  const runAllRemaining = args.includes("--all-remaining");
  const executeNow = args.includes("--execute");
  const dryPlanOnly = args.includes("--plan") || args.includes("--list") || (!runAllRemaining && castArgIdx === -1);

  const selectedIds =
    castArgIdx !== -1 && args[castArgIdx + 1]
      ? args[castArgIdx + 1]!.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
      : allIds.filter((id) => !ALREADY_POLISHED_FULL.has(id));

  assertSpeedyFreeSpace();
  assertInsideSpeedyAssets(QUEUE_OUT_DIR);
  fs.mkdirSync(QUEUE_OUT_DIR, { recursive: true });

  const planRecords = selectedIds.map((id) => {
    const entry = manifest.characters[id];
    if (!entry) throw new Error(`Unknown cast id: ${id}`);
    const refs = selectCanonicalRefs(id, entry);
    if (refs.length < 4) {
      throw new Error(`Refusing ${id}: found only ${refs.length} canonical refs (< 4 minimum rule).`);
    }
    const designcraftPath = path.join(BIBLES_ROOT, entry.displayName, `${entry.displayName}.designcraft`);
    if (!fs.existsSync(designcraftPath)) {
      throw new Error(`Missing mandatory .designcraft bible for ${id}: ${designcraftPath}`);
    }
    const summary = readCharacterSummary(id, entry);
    const deliverables = buildDeliverables(id, entry, summary);
    return {
      castId: id,
      displayName: entry.displayName,
      role: entry.role ?? "",
      heightDu: entry.heightDu,
      bibleAuditNotes: entry.bibleAudit?.notes ?? "",
      flowProjectId: CAST_FLOW_PROJECTS[id] ?? null,
      flowProjectName: `Hoot 404 photographic cast ${id}`,
      designcraftPath,
      referenceImages: refs,
      deliverables,
    };
  });

  const planFile = path.join(QUEUE_OUT_DIR, "studio404-cast-polish-queue.json");
  const completedCount = planRecords.reduce(
    (acc, r) => acc + r.deliverables.filter((d) => d.completed4kPath !== null).length,
    0,
  );
  const pendingCount = planRecords.length * 4 - completedCount;

  fs.writeFileSync(
    planFile,
    JSON.stringify(
      {
        schema: "studio404.gflow.cast-polish-queue/v2",
        generatedAt: new Date().toISOString(),
        profile: GFLOW_PROFILE,
        model: "nano-pro",
        candidatesPerDeliverable: 3,
        upscaleTarget: "4k",
        serializedPacingMs: 2500,
        designcraftAttachRule: "mandatory-image-plus-verbatim-prompt",
        characterCount: planRecords.length,
        totalDeliverables: planRecords.length * 4,
        completed4kDeliverables: completedCount,
        pendingDeliverables: pendingCount,
        queue: planRecords,
      },
      null,
      2,
    ),
  );

  console.log(
    `Wrote Studio 404 Flow Polish Queue v2 (${planRecords.length} cast, ${completedCount} completed 4K+DesignCraft, ${pendingCount} queued): ${planFile}`,
  );
  for (const r of planRecords) {
    const doneSlugs = r.deliverables.filter((d) => d.completed4kPath).map((d) => d.slug);
    const doneTag = doneSlugs.length > 0 ? `done=[${doneSlugs.join(",")}]` : "queued=4";
    console.log(
      `  • ${r.castId.padEnd(11)} (${r.displayName.padEnd(10)}, ${String(r.heightDu).padStart(3)} DU) | refs=${r.referenceImages.length} | ${doneTag.padEnd(42)} | bible=${path.basename(r.designcraftPath)}`,
    );
  }

  if (dryPlanOnly && !executeNow) {
    console.log(
      "\nQueue v2 validated (>= 4 canonical bibleAudit refs + .designcraft verified for every character).\nRun with `--cast <ids> --execute` (or `--all-remaining --execute`) to run serialized gflow + 4K upscale + DesignCraft attach.",
    );
    return;
  }

  for (const rec of planRecords) {
    console.log(`\n=== Executing gflow + 4K + DesignCraft polish for ${rec.displayName} (${rec.castId}) ===`);
    let activeProjectId = rec.flowProjectId;

    for (const deliv of rec.deliverables) {
      if (onlySlugs && !onlySlugs.has(deliv.slug)) continue;
      if (deliv.completed4kPath && fs.existsSync(deliv.completed4kPath)) {
        console.log(`  ↷ Skipping ${deliv.slug} (already completed & attached: ${path.basename(deliv.completed4kPath)})`);
        continue;
      }

      assertSpeedyFreeSpace();
      const dateDir = assertInsideSpeedyAssets(
        path.join(ASSETS_ROOT, "images", new Date().toISOString().slice(0, 10)),
      );
      fs.mkdirSync(dateDir, { recursive: true });

      const genArgs = [
        "image",
        "gen",
        deliv.prompt,
        "--profile",
        GFLOW_PROFILE,
        "--model",
        "nano-pro",
        "--aspect",
        deliv.aspect,
        "--count",
        "3",
        "--out",
        dateDir,
        "--json",
        ...(activeProjectId ? ["--project", activeProjectId] : ["--project-name", rec.flowProjectName]),
        ...rec.referenceImages.flatMap((r) => ["--ref", r]),
      ];

      console.log(`  → Generating ${deliv.slug} (count=3, refs=${rec.referenceImages.length}) -> ${dateDir}...`);
      const genRes = spawnSync("gflow", genArgs, {
        encoding: "utf8",
        env: speedyChildEnv(),
        maxBuffer: 32 * 1024 * 1024,
      });

      if (genRes.status !== 0) {
        console.error(`  ✗ gflow image gen exited ${genRes.status} on ${rec.castId}/${deliv.slug}:\n${genRes.stderr}`);
        continue;
      }

      // `gflow image gen --json` may emit NDJSON lines or a JSON object; fall back to `gflow data list images --limit 1 --json`
      let mediaUuid: string | null = null;
      let firstFile: string | undefined;
      for (const rawLine of genRes.stdout.split("\n").map((l) => l.trim()).filter(Boolean)) {
        if (!rawLine.startsWith("{")) continue;
        try {
          const obj = JSON.parse(rawLine) as Record<string, unknown>;
          const pId = (obj.flow_project_id ?? obj.project_id ?? obj.project) as string | undefined;
          if (pId) activeProjectId = pId;
          const files = obj.files as string[] | undefined;
          const localPath = (obj.local_path ?? obj.path ?? files?.[0]) as string | undefined;
          if (localPath && !firstFile) firstFile = localPath;
          const mId = (obj.flow_media_id ?? obj.media_id ?? obj.id) as string | undefined;
          if (mId && !mediaUuid) mediaUuid = mId;
        } catch {
          // ignore non-JSON diagnostic lines
        }
      }

      if (!mediaUuid || !activeProjectId) {
        const catRes = spawnSync(
          "gflow",
          ["data", "list", "images", "--profile", GFLOW_PROFILE, "--limit", "1", "--json"],
          { encoding: "utf8", env: speedyChildEnv() },
        );
        const firstLine = catRes.stdout.split("\n").map((l) => l.trim()).find((l) => l.startsWith("{"));
        if (firstLine) {
          const row = JSON.parse(firstLine) as { media_id?: string; project_id?: string; local_path?: string };
          mediaUuid = mediaUuid ?? row.media_id ?? null;
          activeProjectId = activeProjectId ?? row.project_id ?? null;
          firstFile = firstFile ?? row.local_path;
        }
      }

      if (!mediaUuid || !activeProjectId) {
        console.error(`  ✗ Could not resolve mediaUuid/projectId from gflow output for ${rec.castId}/${deliv.slug}`);
        continue;
      }

      await sleepMs(2500);
      console.log(`  → Upscaling ${mediaUuid} to 4K (project=${activeProjectId})...`);
      const upRes = spawnSync(
        "gflow",
        [
          "image",
          "upscale",
          mediaUuid,
          "--scale",
          "4k",
          "--out",
          dateDir,
          "--project",
          activeProjectId,
          "--profile",
          GFLOW_PROFILE,
        ],
        {
          encoding: "utf8",
          env: speedyChildEnv(),
        },
      );

      const candidate4k = path.join(dateDir, `${mediaUuid}_4k.png`);
      let finalAttachPath = firstFile ?? "";
      if (upRes.status === 0 && fs.existsSync(candidate4k)) {
        finalAttachPath = candidate4k;
      } else {
        console.warn(`  ! 4K upscale warning on ${mediaUuid}; attaching candidate ${finalAttachPath}`);
      }

      if (finalAttachPath && fs.existsSync(finalAttachPath)) {
        attachImageAndPromptToDesigncraft({
          designcraftPath: rec.designcraftPath,
          imagePath: finalAttachPath,
          headline: `${rec.displayName.toUpperCase()} · ${deliv.title}`,
          flowProjectId: activeProjectId,
          referenceImages: rec.referenceImages,
          prompt: deliv.prompt,
          connectPort,
        });
      }

      await sleepMs(2500);
    }
  }
}

if (import.meta.main) {
  void main();
}
