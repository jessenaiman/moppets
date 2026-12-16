# Tabby · Studio 404

From this directory run `../../node_modules/.bin/vite` in the existing Studio 404 checkout. The two physics examples and plain weave use the locally installed `~/.agents/skills/threejs-procedural-materials` library. The tearable denim example credits Scott’s [Break That Denim](https://github.com/scottstts/Break-That-Denim) under GPL-3.0-only. Keep the bundled demo local.

- [Bare chassis](http://127.0.0.1:5420/) has three rigid joint tests, a clay view and an animated GLB. Its height is 0.96 m with the soles on Y = 0. The rest pose spans 0.477 m at the hands. The approved width is 0.44 m.
- [Detached coat](http://127.0.0.1:5420/?view=wardrobe&beside) edits and exports a separate, unrigged garment. The rear panel pattern is an interpretation. The cuff spool, leg wraps and waistcoat are still reference pieces. The earlier imported-mesh study is only available via the development query `?view=fit`.
- [8K sheets](http://127.0.0.1:5420/reference.html) offers five upscales and a seam comparison. The source art sets the colour and construction reference. The extra grain is estimated. The 3D view’s **Render 8K** draws 16 camera tiles at 1920 × 1080 into one 7680 × 4320 PNG.
- [Native inspector](http://127.0.0.1:5174/#/demo/tabby) runs in the separate Speedy img2threejs-showcase checkout. The five TypeScript files in `chassis` match its Tabby demo.

The two four-view sheets show different wardrobe states. The dressed reference came from `_Tabby_ortho_4view_1.jpg`. The base and separate pieces came from the Tabby document uploads. The coat and seam details are from the character Bible. Each upscale uses one local Real-ESRGAN x4plus pass with a 256 px tile. The enlarged original supplies 84% of the base blend. A high-frequency residual from the model pass is added before Lanczos resampling to the final dimensions. Use the originals for precise colour and stitch counts.
