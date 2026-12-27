# Patient animation: shared contract (Blender side and browser side)

The physician who commissioned the game asked for the patient to be animated at high fidelity
("Do the bigger edit. High fidelity. Impress me."): he breathes, blinks, opens and closes his eyes,
turns his head and moves his arms and legs spontaneously. As his GCS falls the movement becomes
rarer and smaller, his eyes droop and close, and finally only (shallow) breathing is left. In arrest
breathing stops.

The game is a fixed 1920x1080 stage built from pixel-aligned full-frame layers
(`game/assets/manifest.json`: `bay_bg.jpg`, one of `patient_clothed.png` / `patient_exposed.png`,
and `ov_*.png` overlays). Animation is added WITHOUT changing those layers: each moving body
region ("channel") has a rectangle in stage pixels, and for every layer that changes inside that
rectangle there is a sprite sheet holding that layer's pixels inside the rectangle for every frame.
The browser replaces the rectangle of the layer (clear, then draw the frame).

## Output folder and files

`anim/anim.json` plus sprite sheets `anim/<channel>_<layer>.webp` (WebP with alpha, quality about
92, alpha lossless; PNG is acceptable if WebP shows artefacts). A sheet is a grid of equal cells,
each cell exactly `rect.w x rect.h`, frame `i` at column `i % cols`, row `floor(i / cols)`.
No sheet larger than 4096 px on either side (use several rows; if still too big, lower the frame
count or tighten the rect).

```json
{
  "version": 1,
  "frame": [1920, 1080],
  "channels": {
    "breath": {
      "rect": [x, y, w, h],
      "count": 12,
      "rest": 0,
      "grid": [cols, rows],
      "sheets": { "patient_clothed": "breath_patient_clothed.webp",
                  "patient_exposed": "breath_patient_exposed.webp",
                  "ov_ecg_leads": "breath_ov_ecg_leads.webp",
                  "ov_blanket": "breath_ov_blanket.webp" },
      "clips": { "inhale": [0,1,2,3,4,5,6,7,8,9,10,11] }
    },
    "head": {
      "rect": [x, y, w, h], "count": 51, "rest": 24, "grid": [cols, rows],
      "poses": 17, "lids": 3, "restPose": 8, "angles": [-24, "...", 0, "...", 24],
      "sheets": { "patient_clothed": "head_patient.webp", "patient_exposed": "head_patient.webp",
                  "ov_o2_mask": "head_ov_o2_mask.webp" },
      "clips": {}
    },
    "legs":   { "rect": [], "count": 37, "rest": 0, "grid": [], "sheets": {},
                "clips": { "l_knee": [0,1,"...",24], "feet": [0,25,26,"...",36] } },
    "r_hand": { "rect": [], "count": 17, "rest": 0, "grid": [], "sheets": {},
                "clips": { "flex": [0,1,"...",16] } },
    "l_hand": { "rect": [], "count": 11, "rest": 0, "grid": [], "sheets": {},
                "clips": { "twitch": [0,1,"...",10] } }
  }
}
```

Rules that both sides rely on:

1. `rect` is `[x, y, w, h]` in integers, stage pixels, origin top-left.
2. Frame `rest` of every channel shows exactly the static pose of the existing layers.
3. Every frame of every sheet is pixel-identical to the static layer along the outer 2 px of the
   rect (the Blender side blends each rendered frame into the static layer's own pixels with a
   feather so that replacing the rect never shows a seam). Straight (non-premultiplied) alpha,
   same as the static layers.
4. `sheets` maps a layer name (manifest layer key without extension, e.g. `patient_clothed`,
   `ov_o2_mask`) to a file. Only layers that actually change inside the rect are listed. The same
   file may be listed for both patient layers if the rect contains no shirt pixels.
5. A clip is an array of frame indices. Every clip starts at the rest frame and moves away from
   it monotonically to the end pose; the browser plays it forward, holds, and plays it backward
   to return. Clips are authored for 24 frames per second.
6. `breath`: frame 0 = end of expiration (= static pose), last frame = end of a deep inspiration.
   The browser moves back and forth along the clip with easing at the monitor's respiratory rate,
   cross-fading neighbouring frames, and uses only the first part of the clip for shallow breaths.
7. `head`: frame index = `pose * lids + lid`. Lid 0 = eyes open, 1 = half closed (drowsy),
   2 = closed. Poses run from turned fully one way to turned fully the other way; `restPose` is the
   static pose. `angles` is the head rotation in degrees for each pose, relative to rest.
8. The `breath` rect and the `head` rect must not intersect each other or any other rect, because
   breathing and blinking never stop. Limb rects (`legs`, `r_hand`, `l_hand`, and any extra limb
   channel) may overlap each other: the browser plays only one limb clip at a time and all other
   limb channels are at rest while it plays.
9. Extra channels or clips are welcome (for example `r_arm` with a forearm lift, or a `pain` clip
   in `legs`); anything in `anim.json` that follows these rules will be played. Put a
   `"note"` string on a channel or clip to say when it should be used, and `"blockedBy": ["ov_blanket"]`
   on a channel/clip that must not play while that overlay layer is shown.
