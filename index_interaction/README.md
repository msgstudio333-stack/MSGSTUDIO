# Hero interaction source

- `graphic_motive.3dm`: original Rhino 6 model. Source blob: `72dbeb3ff052373f606a1a690101f1dab9353089`.
- `sample.jpg`: reference for the upright stacked line structure and its Perspective view.
- `../hero-rhino-data.js`: exported original coordinates, 12 nonempty Rhino layers, 72 straight segments, and the saved Perspective camera. The empty Rhino layer is omitted.

The original CAD and JPG files stay unchanged in this private repository. Only the exported line data and generated SVG fallback are included in the public site build; the CAD source and reference JPG are not deployed.

Each floor's six segments rotate together about its own center. The top floor leads; the remaining floors trail by 0.055 seconds each. The shared automatic spin period is 3 seconds, with a bounded easing variation. Mouse position sets one shared screen-plane roll around the model center: top 0 degrees, upper-right 45 degrees, right 90 degrees, bottom 180 degrees, and left -90 degrees. Pointer angles use pixel distances so the direction stays correct in wide and tall viewports. A 24px center dead zone retains the last stable heading; shortest-path angle smoothing avoids jumps across the +/-180 degree seam. The entire structure lies down as one straight axis while its layers continue their own staggered spin. Leaving the hero returns it upright. Hidden tabs, offscreen hero, open menus and the pause button suspend animation; reduced motion uses the static Rhino SVG.

The hero is a dedicated model-only frame below the normal-flow header. Its viewport fills the section, whose height follows the remaining small viewport height (with a 480px desktop / 420px mobile minimum). Caption, description, and bottom text/link blocks are removed. Animated and static artwork use 120% of the reference envelope height, independent of viewport width, allowing top/bottom and narrow-screen side cropping inside the hero only. A standalone overlay button retains pause/resume. The source movie is not included in the public site.

Edit behavior in `../hero-spin-model.js` and lifecycle in `../hero-spin.js`. Public root files are mirrored into `msgstudio-review-site/site/` by the build. Run `npm run validate` at repository root.
