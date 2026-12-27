# Blender asset spec: pediatric trauma game, case 1

## What this is for
A browser game (HTML/JS, 1920x1080 stage, shown on a lecture-room projector) that teaches pediatric
residents the trauma primary and secondary survey. The player is the trauma team leader. The stage shows a
Blender-rendered trauma bay with a child on a stretcher. The game composites pre-rendered, pixel-aligned
image layers (background + patient + overlays) and puts HTML UI on top. The person who commissioned it asked
for the graphics to be "incredibly realistic" and rendered in Blender. Realism of the patient and the room is
the main quality bar: it should read as a real pediatric trauma bay, clinical and serious, not cartoonish.

## Case 1 patient
9-year-old child, 30 kg, about 133 cm tall. Supine on a trauma stretcher. Deep glass laceration of the LEFT
upper arm just above the elbow (lateral/anterior), arterial bleeding, with a blood-soaked field pressure
dressing on it on arrival. Small superficial glass cuts on the left forearm and left cheek. Pale. Awake, eyes
open, anxious. Wearing a short-sleeved T-shirt and shorts on arrival. NEVER render the child without
shorts/underwear. Blood should be clinically believable, not gratuitous.

## Stage layout (all coordinates are pixels in the 1920x1080 frame, origin top-left)
HTML UI will cover: the left 300 px (action menu), the right 600 px (monitor and log), the top 70 px and the
bottom 180 px (equipment tray). So the patient, stretcher and anything the player must see or click must sit
inside x 320..1300, y 90..880. The background must still fill the whole 1920x1080 frame (room continues under
the UI, which is semi-opaque dark).

Camera: fixed for every layer. Looking down at the supine patient from the patient's RIGHT side, steep
(about 65-75 degrees below horizontal), mild perspective (50-70 mm equivalent). Patient lies horizontally in
frame: HEAD AT SCREEN-LEFT, feet at screen-right. Both arms slightly abducted (about 25-35 degrees) and
resting on the mattress or arm boards so the left upper arm (far side, upper part of the frame) and the right
antecubital fossa are both clearly visible and not hidden by the torso. Palms up.

## Deliverables (write finals to /home/user/trauma-game/assets/)
All "layer" files are full-frame 1920x1080 and pixel-aligned to the same camera so they can be stacked at 0,0.
PNG RGBA with straight alpha for layers; JPG (quality ~90) for opaque images. Keep each PNG under ~2.5 MB
(crop to bounding box + record the offset in the manifest if needed, or quantize).

### P0 (must have, deliver these first)
1. `bay_bg.jpg` - trauma bay without the patient: stretcher with mattress and white sheet, floor, walls,
   believable equipment (IV pole near the head end inside the visible area, supply cart, wall suction/oxygen
   panel, overhead exam light glow, sharps box, etc). Bright clinical lighting.
2. `patient_clothed.png` - the child as described, clothed, INCLUDING the contact shadow on the mattress.
   Left upper arm is bare below the short sleeve. Do NOT include the dressing/blood in this layer (see 4).
3. `patient_exposed.png` - same pose, T-shirt cut away/removed (chest and abdomen visible), shorts kept on.
4. `ov_wound_bleeding.png` - blood-soaked gauze pressure dressing on the left upper arm wound with blood
   running down the arm and a fresh pool on the sheet. Arrival state.
   `ov_wound_controlled.png` - same dressing, darker, no fresh spreading pool growth (bleeding stopped).
5. `ov_tourniquet.png` - a black windlass tourniquet (CAT style, red tip, white time strap) on the left upper
   arm, proximal to the wound (between wound and shoulder), tightened.
6. `ov_pressure_hand.png` - a gloved (blue nitrile) hand and forearm of a nurse entering from the top edge,
   pressing gauze firmly on the wound.
7. `ov_o2_mask.png` - pediatric non-rebreather mask with reservoir bag on the face, strap, green tubing
   leaving toward the head end.
8. `ov_iv_right.png` - IV cannula in the right antecubital fossa, clear dressing, IV line running off toward
   the IV pole.
9. `ov_monitoring.png` - pulse oximeter probe on a right-hand finger with cable, and a BP cuff on the right
   calf with tubing (cables leave toward the right/top edge).
10. `ov_blanket.png` - warm blanket covering torso and legs, arms and head left out.
11. `ov_fluid_saline.png` and `ov_fluid_blood.png` - a bag hanging on the IV pole (clear crystalloid bag;
    dark red blood unit) with the drip chamber and line. (Pole itself is in the background.)
12. Equipment sprites for the tray, each a separate object render on transparent background, about 360x360
    px, consistent 3/4 top-down studio lighting, files `eq_<name>.png`:
    tourniquet, gauze (trauma dressing), nrb_mask, iv_kit (cannula), io_driver, blood_bag, saline_bag,
    txa_syringe (syringe + vial), blanket (folded), stethoscope, penlight, shears, bvm (bag-valve-mask),
    video_laryngoscope, ett (endotracheal tube), c_collar, decompression_needle (large-bore angiocath),
    chest_tube, pelvic_binder, us_probe (ultrasound probe), bp_cuff, thermometer.
13. `manifest.json` (see below).

### P1 (do after all P0 is delivered and looks good)
14. `ov_io_tibia.png` - intraosseous needle in the right proximal tibia with extension tubing.
15. `ov_ecg_leads.png` - three ECG electrodes with lead wires on the chest (for the exposed state).
16. Close-up inset renders, 960x640 JPG, tighter camera: `closeup_wound_bleeding.jpg`,
    `closeup_wound_tourniquet.jpg` (tourniquet on, bleeding stopped, hand pale), `closeup_face.jpg`
    (pale, anxious, small cheek cuts), `closeup_pupils.jpg`, `closeup_chest.jpg`, `closeup_abdomen.jpg`.
17. `logroll.jpg` - 960x640, the child log-rolled onto the right side showing a normal back, gloved hands
    holding head/shoulder/hip in line.

## manifest.json
```json
{
  "frame": [1920, 1080],
  "layers": { "<file>": {"x":0, "y":0, "w":1920, "h":1080, "z": <suggested stacking order int>} , ... },
  "sprites": { "<name>": {"file":"eq_<name>.png", "w":360, "h":360} },
  "hotspots": {   // polygons in frame pixels, 6-20 points each, following the body outline
     "head": [[x,y],...], "neck": [...], "chest": [...], "abdomen": [...], "pelvis": [...],
     "l_upper_arm": [...], "l_forearm_hand": [...], "r_upper_arm": [...], "r_forearm_hand": [...],
     "l_leg": [...], "r_leg": [...]
  },
  "anchors": {   // single points in frame pixels, for drag-and-drop targets and labels
     "wound": [x,y], "tourniquet_site": [x,y], "face": [x,y], "r_antecubital": [x,y],
     "r_tibia": [x,y], "chest_center": [x,y], "iv_pole_hook": [x,y], "r_hand": [x,y], "l_hand": [x,y]
  },
  "notes": "anything the game developer must know (license of any third-party meshes, quirks)"
}
```
Compute hotspots/anchors by projecting 3D landmarks through the render camera
(bpy_extras.object_utils.world_to_camera_view), then check them by drawing them over the composite.

## Technical environment
- Blender is available as the Python module: `/tmp/bl/bin/python` (venv with `bpy` 5.3.1). Use Cycles on CPU
  (4 cores, 15 GB RAM, no GPU; EEVEE will not work headless). Use denoising (OpenImageDenoise) and moderate
  samples; a full-frame render should take a few minutes at most. Test at low res/samples, final at full.
- pip (PyPI) and github.com are reachable. extensions.blender.org and download.blender.org are BLOCKED. Do
  not probe lots of hosts; if something you need is blocked, find it on GitHub/PyPI or build it yourself.
- Leads for a realistic child body (unverified, check licences; CC0 or similarly free only): the MakeHuman /
  MPFB2 base mesh and age/proportion targets (github.com/makehumancommunity), which can produce a child of a
  given age; MakeHuman community assets on GitHub. If no usable human base mesh can be obtained, model the
  body yourself as well as you can and say so in the manifest notes.
- Skin: use a proper skin shader (subsurface scattering, slight pallor for this child). Hair, eyes, eyebrows
  matter a lot for realism from this camera. Clothing can be modelled simply but must look like fabric.
- For overlays, the usual trick is to render with the overlay object visible and everything else as holdout /
  shadow catcher, or to render with and without and derive alpha from the difference. Whichever you choose,
  verify by compositing bg + patient + overlay in Python (PIL) and LOOKING at the result with the Read tool.
- Keep scripts and the .blend in /home/user/trauma-game/blender/ so renders are reproducible and later cases
  (different child, different injuries, same bay) can reuse them. Write a short README there.

## How to work
- Look at your renders (Read tool on the PNG/JPG) often and iterate. Judge them the way a physician would:
  does this look like a real child on a real trauma stretcher? Fix the most fake-looking thing first.
- Deliver P0 before polishing. Write manifest.json as soon as the first layers exist and keep it current, so
  partial output is usable.
- Also save `preview_arrival.jpg` (bg + clothed patient + bleeding wound + monitoring) and
  `preview_treated.jpg` (bg + exposed patient + tourniquet + controlled wound + mask + IV + blood bag) in the
  assets folder.
- Final reply: list what was delivered (P0/P1), what was not and why, how the body mesh was obtained and its
  licence, and any known visual flaws. Be candid about how realistic it actually looks.
