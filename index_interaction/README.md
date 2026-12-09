# Hero interaction source

- `graphic_motive.3dm`: original Rhino 6 model. Source blob: `72dbeb3ff052373f606a1a690101f1dab9353089`.
- `sample.jpg`: reference for the upright stacked line structure and its Perspective view.
- `../hero-rhino-data.js`: exported original coordinates, 12 nonempty Rhino layers, 72 straight segments, and the saved Perspective camera. The empty Rhino layer is omitted.

The original CAD and JPG files stay unchanged in this private repository. Only the exported line data and generated SVG fallback are included in the public site build; the CAD source and reference JPG are not deployed.

Each floor's six segments rotate together about its own center. The top floor leads; the remaining floors trail by 0.055 seconds each. The shared base period is 3 seconds, with a bounded easing variation. Mouse movement adds up to +/-180 degrees of yaw around the upright model axis: the left edge targets -180 degrees, the center 0 degrees, and the right edge +180 degrees. Existing pointer smoothing keeps reversals continuous through the center. Moving downward from the hero center drives a forward flip from 0 to 180 degrees (90 degrees halfway to the bottom); the upper half stays upright. Returning to the center or leaving the hero restores the upright pose through the existing layer-follow lag. Tilt rotates the full XYZ projection around the model center; zoom remains fixed and depth shading uses a rotation-invariant bound. Hidden tabs, offscreen hero, open menus and the pause button suspend animation; reduced motion uses the static Rhino SVG.

The hero is a dedicated model-only frame below the normal-flow header. Its viewport fills the section, whose height follows the remaining small viewport height (with a 480px desktop / 420px mobile minimum). Caption, description, and bottom text/link blocks are removed. Animated and static artwork use 120% of the reference envelope height, independent of viewport width, allowing top/bottom and narrow-screen side cropping inside the hero only. A standalone overlay button retains pause/resume. The source movie is not included in the public site.

Edit behavior in `../hero-spin-model.js` and lifecycle in `../hero-spin.js`. Public root files are mirrored into `msgstudio-review-site/site/` by the build. Run `npm run validate` at repository root.
