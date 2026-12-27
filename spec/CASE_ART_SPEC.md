# Art for cases 2 to 5 (static layers + animation)

Case 1 is finished, approved by the physician who commissioned the game ("Looks good"), and is the quality
bar and the pattern. Read `ASSETS_SPEC.md` (case 1's art spec), `ANIM_SPEC.md` (animation contract),
`../blender/README.md`, `../blender/anim/README.md`, and look at `../shots/treated_sheet.jpg`,
`../shots/decline_sheet.jpg`, `../anim_out/review/contact_head_clothed.jpg` before starting. The clinical content is in `BLUEPRINTS.md` (approved).

## What stays the same for every case
- Same room, stretcher, sheet, lights, camera and stage layout. `assets/bay_bg.jpg` and the existing `eq_*.png` sprites are shared: do not re-render them.
- Patient supine, head at screen-left, patient's LEFT side at the top of the frame, similar arm and leg pose
  (so that hotspots stay comparable), body centred on the mattress whatever the height.
- Layer recipe, manifest format, hotspot names, anchors and the animation contract.
- Shown on a projector to physicians: clinically believable, serious, no gore. Every child always wears shorts.
  Girls also keep a plain cropped sleeveless undershirt on in the "exposed" layer (all exposed renders and close-ups).

## Where things go
- Work in your own copy: `cp -r blender blender/caseN` style folder `/home/user/trauma-game/blender_caseN/` (scripts you change), scratch in `/tmp/wN/`. Never edit another case's folder, `blender/`, or `game/`.
- Deliver to `/home/user/trauma-game/art/caseN/`: layers, close-ups, `manifest.json`, `anim/` (sheets + `anim.json`), `preview_*.jpg`, `review/`.
- File names inside the folder follow case 1 (`patient_clothed.png`, `ov_o2_mask.png`, `closeup_pupils.jpg`, ...). `manifest.json` lists only this case's files; the shared background and sprites are not repeated. Add an `"anchors"` entry for every place equipment goes.
- When finished, copy the folder and your scripts (no .blend over 150 MB) to `/mnt/project-files/game-build/art/caseN/` and `/mnt/project-files/game-build/blender_caseN/` (network mount: trailing slash, never search it).

## Common layers for every case
`patient_clothed.png`, `patient_exposed.png`, `ov_monitoring.png` (pulse-ox probe + calf BP cuff), `ov_ecg_leads.png`, `ov_o2_mask.png`, `ov_blanket.png`,
an IV or IO layer as listed, `ov_fluid_saline.png` and/or `ov_fluid_blood.png` running to that access point, and close-ups `closeup_face.jpg`, `closeup_pupils.jpg`, `closeup_chest.jpg`, `closeup_abdomen.jpg`, `logroll.jpg` (960x640).
Where a layer looks the same in case 1, reuse its construction code.

`ov_ett.png` (cases 2, 3 and 5): oral endotracheal tube, tied or taped, eyes closed underneath, capnography adapter and a two-limb ventilator circuit leaving toward the head end / top-left. Replaces the O2 mask. Because the eyes are closed when a child is intubated, the head is at rest (lid = closed frame of the `head` channel, rest pose) while it is shown.
`ov_bvm.png` (cases 2 and 5): gloved hands holding a face mask with a two-hand or E-C grip and a self-inflating bag, entering from the head end (screen-left) or top-left.

## Case 2: airway burn (6-year-old girl, 20 kg, about 115 cm)
Light-brown skin, dark shoulder-length hair tied back, singed at the front. Awake, frightened, drowsy at times.
- Burns, partial thickness, about 15 % of body surface: lower face, front of the neck, upper chest, right arm (front of forearm and upper arm). Pink-red, moist, some blisters and sloughing at the edges, no charred black skin. Soot round the nose and mouth, singed eyebrows and lashes.
- Clothed: a scorched, soot-stained short-sleeved top (holes with brown burnt edges over the right shoulder and chest) and shorts. Exposed: top removed, undershirt and shorts on, burns visible.
- Access: IV in the back of the LEFT hand, present on arrival: `ov_iv_left.png` (with its line to the pole). Pulse-ox probe on a LEFT-hand finger or the left big toe (the right arm is burned); BP cuff on a calf.
- `ov_o2_mask` is on from arrival. Others: `ov_ett`, `ov_bvm`, `ov_cric.png` (needle cricothyroidotomy: cannula with a syringe/jet connector at the front of the neck), `ov_burn_sheets.png` (clean dry white sheets loosely covering chest and right arm), `ov_blanket`, `ov_fluid_saline` (Ringer's lactate bag, line to the left hand).
- Extra close-ups: `closeup_mouth.jpg` (soot in the mouth and nostrils, swollen lips), `closeup_burn_arm.jpg`, `closeup_eye_fluorescein.jpg` (normal cornea under cobalt light, optional), `closeup_vl_view.jpg` (video-laryngoscope screen: red, swollen, sooty glottis with a narrow opening).
- Animation: `breath` must show effortful upper-airway obstruction: fast, with suprasternal/subcostal retractions (the notch above the sternum and the area under the ribs draw IN while the belly rises). `head` with lids (mask follows), `legs`, one hand clip per free hand. No intubated head motion.
- Extra shared sprites (360x360, same studio setup as case 1's `sprites.py`), delivered to `art/shared/`: `eq_burn_sheet` (folded sterile white sheet), `eq_cric_needle` (large cannula on a syringe), `eq_suction` (Yankauer suction), `eq_hypertonic` (small IV bag labelled 3% saline), `eq_mannitol` (IV bag or bottle labelled mannitol), `eq_stapler` (skin stapler), `eq_ventilator` (compact transport ventilator), `eq_jaw_thrust` (two gloved hands in jaw-thrust position, or a clean equivalent), `eq_lr_bag` (Ringer's lactate), `eq_finger_thoracostomy` (scalpel and curved clamp).

## Case 3: tension pneumothorax (12-year-old boy, 40 kg, about 150 cm)
Dark-brown skin, short black hair. Awake, distressed, air-hungry (mouth slightly open), GCS 13.
- Exposed: bruising over the right front/side of the chest, right side of the chest visibly fuller (hyperexpanded), abrasions on the right flank, distended neck veins, trachea slightly to the left.
- Clothed: long shorts, T-shirt.
- Access on arrival: `ov_iv_right.png`. `ov_o2_mask` on from arrival.
- Others: `ov_needle.png` (large-bore cannula in the right second intercostal space, midclavicular line), `ov_chest_tube.png` (right fifth intercostal space just in front of the midaxillary line, dressed, tube leading to a drainage chamber hung on the near rail), `ov_ett`, `ov_blanket`, `ov_fluid_saline`, `ov_fluid_blood`.
- Extra close-ups: `closeup_neck.jpg` (distended veins, trachea off the midline), `closeup_flank.jpg`, `closeup_chest_needle.jpg`.
- Animation: `breath` in two variants. `breath` = before decompression: the LEFT chest and belly move, the RIGHT chest stays high and still, with accessory-muscle effort at the neck. `breath_sym` = after decompression: both sides move evenly and the right side is no longer over-expanded at rest. Same rect, count and grid for both, each with its own sheets; frame 0 of `breath_sym` may differ from the static layer (this is the only allowed exception to rule 2), but its outer 2 px may not. Put `"variantOf": "breath"` on it. `head` with lids, `legs`, `r_hand`, `l_hand`.

## Case 4: blunt abdominal bleeding (4-year-old girl, 16 kg, about 102 cm)
Fair skin, light-brown hair in a short bob. Quiet, lethargic, very pale.
- Exposed: undershirt and shorts; a transverse red-purple bruise and abrasion across the lower abdomen (seat belt sign), abdomen distended. Skin of the legs and arms mottled (lacy purple pattern), subtle but visible.
- Clothed: T-shirt or light dress-length top with shorts. Small gauze-and-tape squares on both elbow creases from the two failed IV attempts.
- No access on arrival. `ov_io_tibia.png` (right proximal tibia, extension tubing) is the access; `ov_fluid_saline.png` and `ov_fluid_blood.png` run to it. BP cuff on the LEFT calf or an arm so that it does not sit over the IO.
- Others: `ov_o2_mask`, `ov_blanket` (leave the IO site visible or let the line emerge plausibly), `ov_ecg_leads`.
- Extra close-ups: `closeup_seatbelt.jpg` (use as the abdomen close-up), `closeup_legs_mottled.jpg`; `logroll.jpg` shows bruising over the lumbar spine.
- Animation: `breath` (fast, belly breathing), `head` with lids, `legs`, `r_hand`, `l_hand`; small and slow movements suit a lethargic child.

## Case 5: severe head injury (8-year-old boy, 25 kg, about 128 cm)
Olive skin, short dark-brown hair. Unresponsive, eyes closed, GCS 6.
- Rigid cervical collar on from arrival (`ov_collar.png`, must work with mask, bag-mask and tube). Road dust and grazes on the clothes, swelling and bruising on the left side of the scalp/temple, blood at the mouth.
- Clothed: hoodie or T-shirt with jeans-length shorts. Exposed: shorts.
- `ov_head_blood_1.png`, `ov_head_blood_2.png`: blood soaking into the sheet from under the back of the head, small then larger (the hidden scalp wound; subtle in 1, obvious in 2).
- Access on arrival: `ov_iv_right.png`. Others: `ov_o2_mask`, `ov_bvm`, `ov_ett`, `ov_inline_hands.png` (gloved hands holding the head and jaw in line from the head end), `ov_head_dressing.png` (pressure bandage round the head after the wound is controlled), `ov_blanket`, `ov_fluid_saline` (small 3 % saline bag), `ov_ecg_leads`.
- Extra close-ups: `closeup_pupils.jpg` = left pupil 6 mm, right 3 mm (examiner's gloved fingers holding the lids open); `closeup_pupils_fixed.jpg` = both 6 mm; `closeup_mouth.jpg` (blood in the mouth); `closeup_scalp_wound.jpg` (6 cm occipital laceration, bleeding, hair parted); `closeup_scalp_stapled.jpg`; `closeup_ear.jpg` (dark blood behind the left eardrum or a trickle at the ear); `logroll.jpg` shows the occipital wound and a normal back.
- Animation: eyes closed throughout, no head turning and no lids needed (skip `head`, or deliver it with only the closed state). `breath` (slow, irregular; the player handles the rhythm). `r_arm` and `l_arm` or a combined channel with a `posture` clip: abnormal flexion to pain (elbows flex, wrists and fingers flex, slow and stiff), note `"pain"`; `legs` with a small stiff extension clip `posture`, note `"pain"`.

## Animation contract additions
- A clip may be an object `{ "frames": [...], "note": "...", "blockedBy": [...] }` instead of an array.
- Clip or channel names containing `pain` or `posture` are played only as a response to pain. Names with hand, finger, foot, feet or twitch count as small movements.
- `"variantOf": "breath"`: an alternative set of sheets for that channel; the case switches between them.

## Quality checks before you hand over
1. Same numeric checks as case 1's animation (rest frame equals static layer, borders identical, rects disjoint).
2. Look at full composites: arrival, fully treated, blanket on, intubated where relevant. No floating equipment, no cloth through skin, no see-through gaps, faces that look like a real child of that age (proportions change a lot between 4 and 12 years).
3. Look at frames of your own preview videos.
4. State candidly what still looks wrong.
