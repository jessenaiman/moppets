# Studio 404 — tool installation plan

Checked 2026-12-02 (Toronto). This is a selective setup plan, not an installer. No packages, model weights, application settings, or credentials were changed while preparing it. Commands below are for review; placeholders must be replaced before execution.

## What is already here

| Component | Observed locally | Still needs validation |
| --- | --- | --- |
| Spill | Source CLI symlink to `/run/media/jesse/Speedy/Work/Spill/src/cli.ts` | Dedicated production board, separately from the application board |
| FFmpeg | 9.1, `/usr/sbin/ffmpeg` | Final production export after the new edit |
| Blender | 5.3.0, `/home/jesse/.local/bin/blender` | Live MCP connection and a small set-building test |
| Krita | 6.0.5 | Compatible AI Diffusion plugin; see version gate below |
| Rhubarb | 1.14.0, `/home/jesse/.local/bin/rhubarb` | One isolated dialogue line and the correct mechanical mouth mapping |
| edge-tts | 7.4.2, `/home/jesse/.local/bin/edge-tts` | Voice audition and service access; CLI is present even though system Python cannot import it |
| Real-ESRGAN | `/usr/sbin/realesrgan-ncnn-vulkan` | Installed models and a one-frame quality test |
| Creative skills | Line Art Animation, Sakuga VFX, video-use, video-shotcraft are present under `~/.agents/skills` | A skill being present does not prove all runtime dependencies are installed |
| Runtime | Node 26.13.1; uv 0.13.0 | No Conda or `comfy` command found on PATH |
| GPU | NVIDIA GTX 1660, 6 GB VRAM | Not enough for every research model listed below |

Production update: Rough.js 4.6.6 was subsequently installed in this isolated video subproject for the chosen paper-plan experiment; do not reinstall it. No ComfyUI installation was found at `~/ComfyUI` or `/run/media/jesse/Speedy/ComfyUI`; that is not an exhaustive disk search. The standard Krita AI plugin directory was absent.

## Recommended order

1. Keep the existing FFmpeg, Rhubarb, edge-tts and Real-ESRGAN binaries. Smoke-test rather than reinstall.
2. Add Rough.js only to this isolated video project if the living-diagram gag is approved. Use the installed line-art/Sakuga skills to author original elements, not copy their demo artwork.
3. Verify the existing Blender connector before adding another server or touching client configuration.
4. Discover any existing ComfyUI environment before installing one. Pilot a short, low-resolution original insert before downloading a large model suite.
5. Defer Krita AI until version compatibility is resolved. Run Paints-UNDO/DynamiCrafter on an appropriately sized remote GPU if their specific gag earns a place in the film.
6. Check code, model and output licenses separately. In particular, do not treat AnimeGANv3 as unrestricted commercial tooling.

Keep research repositories outside this app, for example `~/Developer/studio404-tools`, with separate environments per project. Record the commit, model URL/license, environment lock and test output when an installation is actually made. Never paste API keys into chat or commit them.

## 1. Line Art Animation — already available as a skill

The upstream kit requires Node 22.18 or later; its skill/MCP usage does not require a general dependency installation. Our Node version clears that floor. Only clone a separate checkout if we need its source/examples:

```sh
mkdir -p "$HOME/Developer/studio404-tools"
git clone https://github.com/JDhruv14/line-art-animation.git "$HOME/Developer/studio404-tools/line-art-animation"
```

Do not duplicate the installed skill or assume a plugin is connected merely because files exist. First test: author a new ink performer that walks along Patch's plan, discovers the exit has moved, and sits down to wait. Keep it an insert within the film's existing visual language. [Upstream installation](https://github.com/JDhruv14/line-art-animation#install-the-plugin).

## 2. Sakuga VFX — skill available; component test optional

The upstream standalone examples have no dependency/build step:

```sh
git clone https://github.com/finktheartist/sakuga-vfx.git "$HOME/Developer/studio404-tools/sakuga-vfx"
cd "$HOME/Developer/studio404-tools/sakuga-vfx"
python3 -m http.server 8000
```

This serves a local demo, not a rendered video. Author our own control and impact art; do not import example pictures or footage. First test: Remi moves a dial one millimetre, causing an absurd impact burst, then dead silence. Squash the graphic effect, not Fuzz's rigid amplifier cabinet. No reason to install a UI framework just for this gag. [Upstream README](https://github.com/finktheartist/sakuga-vfx#try-them).

## 3. Rough.js — optional small project dependency

Only if we choose the hand-drawn blueprint insert:

```sh
cd /run/media/jesse/Speedy/Work/moppet-choir/videos/one-note
npm install --save roughjs
```

Keep the dependency and lockfile in this video subproject, not the main choir application. Smoke-test a deterministic, seeded SVG cable/door diagram so frame-by-frame rendering does not redraw randomly. Rough.js supplies rough shapes, not character animation by itself. [Upstream install](https://github.com/rough-stuff/rough#install).

## 4. style2paints — defer on this Linux machine

The current README offers a Windows x64 V4.5 download; it describes V5 as a preview rather than a released Linux package. There is no verified current Linux `pip install style2paints` route to recommend here. Do not invent one or install an unrelated package of the same name. If we need a painted blueprint insert, first choose a supported environment or another paint workflow, and test only our newly drawn art. [Upstream README and downloads](https://github.com/lllyasviel/style2paints).

## 5. Krita AI Diffusion — compatibility gate, not an immediate install

Installed Krita is 6.0.5. The verified latest release, v1.53.0, is explicitly for Krita 5. The handbook separates Krita 5/1.x from Krita 6/2.x support. Do not install the 1.x ZIP into Krita 6 or downgrade the system application blindly. Recheck for a compatible 2.x release; a separate supported Krita environment is another option only after choosing that route. [Release compatibility](https://github.com/Acly/krita-ai-diffusion/releases/tag/v1.53.0), [installation handbook](https://docs.interstice.cloud/installation/).

Once compatible: download the official plugin ZIP; use **Tools → Scripts → Import Python Plugin**, restart Krita, enable the **AI Image Generation** docker, then configure its backend. This includes GUI steps, not just terminal commands. Choose remote versus local inference before downloading model weights. [Upstream installation](https://github.com/Acly/krita-ai-diffusion#installation).

## 6. Paints-UNDO — remote GPU plan

Upstream says 24 GB was tested, 16 GB may work, and 8 GB does not. Our 6 GB card is below that documented range. Do not install it locally expecting success. On a selected remote GPU host with Conda, the upstream environment recipe is:

```sh
git clone https://github.com/lllyasviel/Paints-UNDO.git
cd Paints-UNDO
conda create -n paints_undo python=3.10
conda activate paints_undo
pip install xformers
pip install -r requirements.txt
python gradio_app.py
```

Resolve compatible CUDA/PyTorch/xformers versions on that host and record the working environment; this is not a tested lockfile. Its painting sequence is a generated interpretation, not recovered evidence of how an artwork was really drawn. Possible use: the plan unpaints itself with each improvement. [Upstream setup and VRAM notes](https://github.com/lllyasviel/Paints-UNDO#get-started).

## 7. AnimeGANv3 — licensing and legacy-environment gates

The README's noncommercial terms require an explicit commercial-permission check before public/commercial production use. Model weights need their own review. Its requirements include an old TensorFlow/NumPy stack; do not install them into modern project Python. [License](https://github.com/TachibanaYoshino/AnimeGANv3#-license), [requirements](https://github.com/TachibanaYoshino/AnimeGANv3/blob/master/requirements.txt).

After selecting a licensed model and compatible isolated environment, upstream documents this inference shape; the model placeholder is deliberately not executable:

```sh
git clone https://github.com/TachibanaYoshino/AnimeGANv3.git
cd AnimeGANv3
pip install -r requirements.txt
python deploy/test_by_onnx.py -i inputs/imgs/ -o output/results -m PATH_TO_LICENSED_MODEL.onnx
python tools/video2anime.py -i inputs/vid/1.mp4 -o output/results -m PATH_TO_LICENSED_MODEL.onnx
```

Use only a newly made Hertz screen insert, not sourced television footage. [Upstream usage](https://github.com/TachibanaYoshino/AnimeGANv3#-usage).

## 8. DynamiCrafter — remote GPU plan

Upstream reports roughly 11.9 GB minimum for its 256 model, 12.8 GB for 512, and 18.3 GB for 1024. The local 6 GB GPU is below those reported configurations. Its documented environment recipe is legacy Python 3.8.5, isolated from this application:

```sh
git clone https://github.com/Doubiiu/DynamiCrafter.git
cd DynamiCrafter
conda create -n dynamicrafter python=3.8.5
conda activate dynamicrafter
pip install -r requirements.txt
```

Download the selected official checkpoint into the README's matching `checkpoints/dynamicrafter_256_v1/model.ckpt`, `dynamicrafter_512_v1`, or `dynamicrafter_1024_v1` directory. Use the corresponding resolution in its launch script, for example `python gradio_app.py --res 1024` on a suitable host. Pilot one original short insert; this does not establish stable long camera orbits or hidden character geometry. [Upstream setup, checkpoints and inference](https://github.com/Doubiiu/DynamiCrafter#%EF%B8%8F-setup).

## 9. AnimateDiff Evolved — discover ComfyUI first

This is a ComfyUI extension, not a standalone video application. First locate or deliberately provision a compatible ComfyUI environment. Then use ComfyUI Manager to find the extension by author **Kosinkadink**, or clone into the verified installation:

```sh
: "${COMFYUI_ROOT:?Set this to the verified ComfyUI directory first}"
git clone https://github.com/Kosinkadink/ComfyUI-AnimateDiff-Evolved.git "$COMFYUI_ROOT/custom_nodes/ComfyUI-AnimateDiff-Evolved"
```

Install its documented dependencies in that ComfyUI environment and restart. Supply a compatible base checkpoint and motion module, with motion models under `ComfyUI/models/animatediff_models` or the extension's documented model directory. A short, small-frame pilot may be worth trying on 6 GB; full-resolution/long-shot success is not established. Preserve LCD and cable anatomy in every frame. [Upstream installation and model locations](https://github.com/Kosinkadink/ComfyUI-AnimateDiff-Evolved#installation).

## 10. Rhubarb Lip Sync — installed; test dialogue, not the song mix

Do not reinstall the working binary. On another machine, download the official OS release archive; this is not a Python package. With a clean dialogue WAV and a matching text script:

```sh
rhubarb --version
rhubarb -f json -d dialogue.txt -o cues.json dialogue.wav
```

The audio input must be a supported WAV/Ogg file. First test one dry line, inspect cue timing, then map the phonetic shapes to that character's actual mouth mechanism. Fuzz's central LCD is not a replacement mouth; singing and music-driven display graphics need a separate cue track. Rhubarb does not separate voices from a full music mix. [Upstream usage](https://github.com/DanielSWolf/rhubarb-lip-sync#how-to-run-rhubarb-lip-sync).

## 11. edge-tts — installed; online service, not voice cloning

Keep the existing isolated CLI. For a fresh machine, upstream supports installing the package; our environment-management adaptation is `uv tool install edge-tts`. Do not rerun it unnecessarily. Audition from the current voice catalog:

```sh
edge-tts --list-voices
edge-tts --voice VOICE_FROM_CATALOG --text "One tiny change." --write-media audition.mp3 --write-subtitles audition.srt
```

Replace the voice placeholder first. Store voice name/rate/pitch/volume as each character's reproducible profile. The service is online and is not custom voice cloning; arbitrary custom SSML is not supported. No API key is required by this tool. [Upstream install and options](https://github.com/rany2/edge-tts#installation).

## 12. Blender MCP — verify the existing connector first

Blender is installed and Blender MCP tools are exposed to this session, but the live connection has not been verified. First open Blender, check its existing addon/server, then request a harmless scene-info query. Do not install a duplicate connector based only on an untested connection.

For a genuinely new setup, upstream provides `uvx mcp-for-blender setup`; it installs/configures integration pieces and can change client configuration, so review that scope before running it. Manual installation has two sides: the Python MCP server and the Blender addon/socket. A successful package install alone is not an end-to-end test. [Upstream installation](https://github.com/ahujasid/mcp-for-blender#installation).

First production test: a simple measured Studio 404 blockout with matching front/three-quarter views. Real 3D depth supports orbiting; rotating a flat character card does not reveal its unseen side.

## 13. video-use — checkout/skill present; optional dependencies unverified

Do not duplicate the installed skill. For a separate source checkout on a new machine:

```sh
git clone https://github.com/browser-use/video-use.git "$HOME/Developer/studio404-tools/video-use"
cd "$HOME/Developer/studio404-tools/video-use"
uv sync
uv run python helpers/timeline_view.py --help
```

The last command is a non-billing help smoke test, not a completed video edit. Its upstream transcription workflow requires ElevenLabs Scribe credentials; local Whisper/Voicebox is an alternate workflow, not proof that Scribe is configured. Keep credentials locally and out of source control. FFmpeg is already present. Do not add yt-dlp or download external footage for this all-original production. [Upstream installation plan](https://github.com/browser-use/video-use/blob/main/install.md).

## 14. Real-ESRGAN — existing NCNN Vulkan binary

The portable NCNN/Vulkan route avoids installing the older Python restoration stack into this project. Verify the installed binary and its bundled model path before a one-frame test:

```sh
realesrgan-ncnn-vulkan -h
```

After confirming models, test one newly generated frame with a small tile size and compare at 100%: LCD edges, text, felt seams and cable count. Reject invented detail or flickering when applied across frames. Do not use face restoration on mechanical faces. Upscaling does not supply missing set geometry or make a real orbit possible. [Official portable executable route](https://github.com/xinntao/Real-ESRGAN#portable-executable-files-ncnn).

## 15. FFmpeg — installed; use the skill wrappers

No source compilation is needed. On this Arch-derived machine, `sudo pacman -S ffmpeg` would be a distribution-specific recovery option, not an upstream README installation command. Do not run it while the current installation works. [Official downloads](https://ffmpeg.org/download.html), [source README](https://github.com/FFmpeg/FFmpeg).

Production probing, edits and exports use the installed FFmpeg skill's scripts, not improvised raw command lines. Example non-destructive inspection from the video directory:

```sh
python3 /home/jesse/.agents/skills/ffmpeg-skill/scripts/probe.py public/audio/hold-for-four-oh-five.mp3 --json
```

The historical `finish_song.py` and `finish.json` still target the earlier 30-second cut. They must be revised before rebuilding the extended skit; their existence is not evidence that the new film is finished.

## Installation acceptance checklist

- [ ] Select the specific gag/tool; check code and model licenses before installation.
- [ ] Confirm an existing install has not already solved the requirement.
- [ ] Record environment, versions, commit, weights, disk use and rollback method.
- [ ] Run one original-asset smoke test; inspect output rather than trust an exit code.
- [ ] Keep credentials/configuration changes out of the repo and never expose keys in chat.
- [ ] For expensive remote jobs, test small before scheduling a batch.
- [ ] Log results and next action on the dedicated Spill production card, not the choir application's board.
