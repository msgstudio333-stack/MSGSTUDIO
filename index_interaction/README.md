# Hero interaction source

- `graphic_motive.3dm`: original Rhino 6 model. Source blob: `72dbeb3ff052373f606a1a690101f1dab9353089`.
- `sample.jpg`: reference for the upright stacked line structure and its Perspective view.
- `../hero-rhino-data.js`: exported original coordinates, 12 nonempty Rhino layers, 72 straight segments, and the saved Perspective camera. The empty Rhino layer is omitted.

The original CAD and JPG files stay unchanged in this private repository. Only the exported line data and generated SVG fallback are included in the public site build; the CAD source and reference JPG are not deployed.

Each floor's six segments rotate together about its own center. The top floor leads; the remaining floors trail by 0.055 seconds each. The shared base period is 3 seconds, with a bounded easing variation. Mouse movement adds up to +/-90 degrees of yaw and +/-30 degrees of view tilt relative to the center, preserving the existing layer-follow lag. Hidden tabs, offscreen hero, open menus and the pause button suspend animation; reduced motion uses the static Rhino SVG.

The hero reserves a normal-flow viewport between its caption and message. Both animated and static artwork are clipped inside that viewport; model fitting uses at most 84% of its width and 90% of its height. The header and hero text have their own layout space. The source movie is not included in the public site.

Edit behavior in `../hero-spin-model.js` and lifecycle in `../hero-spin.js`. Public root files are mirrored into `msgstudio-review-site/site/` by the build. Run `npm run validate` at repository root.
