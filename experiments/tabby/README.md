# Tabby · Studio 404

From this directory run `../../node_modules/.bin/vite` in the existing Studio 404 checkout. The two physics examples and plain weave use the locally installed `~/.agents/skills/threejs-procedural-materials` library. The tearable denim example credits Scott’s [Break That Denim](https://github.com/scottstts/Break-That-Denim) under GPL-3.0-only. Keep the bundled demo local.

- [On stage](http://127.0.0.1:5420/) has a removable costume, a clay view and eleven pose and motion clips. Try [Ear flick](http://127.0.0.1:5420/?detail=ears) for a close-up of the two bend targets on each ear. [Bare chassis](http://127.0.0.1:5420/?view=base) opens in clay. Its height is 0.96 m with the soles on Y = 0. The rest pose spans 0.477 m at the hands. The approved width is 0.44 m.
- [Detached coat](http://127.0.0.1:5420/?view=wardrobe&beside) edits and exports a separate, unrigged garment. The stage version uses a different brown shell and binds the cuff spool, leg wraps and partial waistcoat to the moving character. The rear patch layout is approximate. Sleeve weights blend around the upper arm, elbow and forearm. Coat pull plays a baked NeDO simulation with the torso held still. The earlier imported-mesh study is only available via the development query `?view=fit`.
- [Parts](http://127.0.0.1:5420/reference.html) shows 30 lightweight PNG previews. Each name downloads one transparent item. The five upscales are for sampling. The source art sets the colour and construction reference. The extra grain is estimated. The 3D view’s **Render 8K** draws 16 camera tiles at 1920 × 1080 into one transparent 7680 × 4320 PNG.
- [Native inspector](http://127.0.0.1:5174/#/demo/tabby) runs in the separate Speedy img2threejs-showcase checkout. The TypeScript modules in `chassis` match its Tabby demo.

The two four-view sheets show different wardrobe states. The dressed reference came from `_Tabby_ortho_4view_1.jpg`. The base and separate pieces came from the Tabby document uploads. The coat and seam details are from the character Bible. Each upscale uses one local Real-ESRGAN x4plus pass with a 256 px tile. The enlarged original supplies 84% of the base blend. A high-frequency residual from the model pass is added before Lanczos resampling to the final dimensions. Use the originals for precise colour and stitch counts.


## Working files

Use [Tabby.glb](Tabby.glb) for the dressed character. Every new character export **replaces this file in place**. The bare chassis and detachable coat are separate studies. The earlier Tabby.mp4 is a four-move preview and predates the current walk and fabric rig.

The primary viewer is [img2threejs](http://127.0.0.1:5174/#/demo/tabby). The [Design Docs sheet](http://127.0.0.1:5173/doc/characters/studio404/tabby/character-sheet.md?study=pose) has the costume study embedded under **3D & wardrobe**. Progress and remaining checks are tracked in Beads under `moppet-choir-ygt`, `moppet-choir-e9b.8` and `moppet-choir-1kt.11`.

The local cutouts use BRIA RMBG for the turnarounds, coat and parts, and BiRefNet General Lite for the seam sheet and the four tiny fasteners. ImageMagick separated disconnected silhouettes by alpha. PhotoCraft cleaned overlapping crop edges. In VectorCraft, **Release to Layers (Sequence)** gives each placed image its own sublayer. A flat JPEG still counts as one image. No text prompt was used to extract these pieces.
