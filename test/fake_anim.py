#!/usr/bin/env python3
"""Placeholder animation in the format of spec/ANIM_SPEC.md, made by warping the static layers.

    python3 test/fake_anim.py [--labels]     # --labels prints the frame number in a corner of each cell
    python3 tools/make_anim_manifest.py

Replaces game/assets/anim/ completely, so it refuses to run over a folder it did not make (use --force).
"""
import json, os, shutil, sys
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'game', 'assets')
OUT = os.path.join(ROOT, 'anim')
LABELS = '--labels' in sys.argv
SAME = 24                    # largest colour difference that still counts as the same picture
NOTE = 'placeholder made by test/fake_anim.py'
PATIENT = ['patient_clothed', 'patient_exposed']


def load(layer):
    return np.array(Image.open(os.path.join(ROOT, layer + '.png')).convert('RGBA'))


def feather(w, h, edge):
    x, y = np.arange(w), np.arange(h)
    d = np.minimum(np.minimum(x, w - 1 - x)[None, :], np.minimum(y, h - 1 - y)[:, None])
    u = np.clip((d - 3) / edge, 0, 1)
    return u * u * (3 - 2 * u)


def sample(cell, dx, dy):
    """Inverse warp: out(x, y) = cell(x - dx, y - dy), bilinear on premultiplied colour."""
    h, w = cell.shape[:2]
    p = cell.astype(np.float64); a = p[..., 3:] / 255; p = np.concatenate([p[..., :3] * a, a], 2)
    yy, xx = np.mgrid[0:h, 0:w]
    sx, sy = np.clip(xx - dx, 0, w - 1.001), np.clip(yy - dy, 0, h - 1.001)
    x0, y0 = sx.astype(int), sy.astype(int); fx, fy = (sx - x0)[..., None], (sy - y0)[..., None]
    q = (p[y0, x0] * (1 - fx) + p[y0, x0 + 1] * fx) * (1 - fy) + (p[y0 + 1, x0] * (1 - fx) + p[y0 + 1, x0 + 1] * fx) * fy
    al = q[..., 3:]
    out = np.concatenate([np.where(al > 1e-6, q[..., :3] / np.maximum(al, 1e-6), 0), al * 255], 2)
    out = np.clip(np.round(out), 0, 255).astype(np.uint8)
    still = (np.abs(dx) < 1e-9) & (np.abs(dy) < 1e-9)
    out[still] = cell[still]
    return out


def shift(vx, vy):
    return lambda w, h, k: (feather(w, h, min(w, h) * 0.4) * vx * k, feather(w, h, min(w, h) * 0.4) * vy * k)


def swell(px):
    def f(w, h, k):
        yy, xx = np.mgrid[0:h, 0:w]
        u, v = (xx - w / 2) / (w / 2), (yy - h / 2) / (h / 2)
        g = feather(w, h, 40) * k * px
        return u * g, v * g - 0.4 * g
    return f


def spin(deg):
    def f(w, h, k):
        yy, xx = np.mgrid[0:h, 0:w]
        cx, cy = w * 0.55, h * 0.52
        a = np.radians(deg * k) * feather(w, h, 38)
        rx, ry = xx - cx, yy - cy
        return rx - (rx * np.cos(a) + ry * np.sin(a)), ry - (-rx * np.sin(a) + ry * np.cos(a))
    return f


def eyelids(cell, rect, amount):
    """Paint skin over the eyes (frame coordinates measured on the static picture). amount 0..1 from the top lid."""
    out = cell.astype(np.float64); yy, xx = np.mgrid[0:rect[3], 0:rect[2]]
    for ex, ey in ((441.2, 440.5), (439.6, 478)):
        skin = cell[int(ey - rect[1]), int(ex - rect[0]) - 9, :3].astype(float)
        x, y = xx + rect[0] - ex, yy + rect[1] - ey
        inside = np.clip(1.6 - ((x / 5.2) ** 2 + (y / 8.5) ** 2), 0, 1) * np.clip((-5 + 10.5 * amount - x) + 0.5, 0, 1)
        inside = inside * (cell[..., 3] > 250)
        lash = np.exp(-((x - (-5 + 10.5 * amount)) / 0.9) ** 2) * (np.abs(y) < 7.5) * (cell[..., 3] > 250)
        for i in range(3):
            out[..., i] = out[..., i] * (1 - inside) + skin[i] * inside
            out[..., i] *= 1 - 0.55 * lash
    return np.round(out).astype(np.uint8)


def label(cell, i):
    im = Image.fromarray(cell); d = ImageDraw.Draw(im)
    d.rectangle([4, 4, 26, 16], fill=(20, 20, 20, 255)); d.text((6, 4), str(i), fill=(255, 255, 0, 255))
    return np.array(im)


def write(name, layer, frames, cols):
    h, w = frames[0].shape[:2]; rows = -(-len(frames) // cols)
    sheet = np.zeros((rows * h, cols * w, 4), np.uint8)
    for i, f in enumerate(frames):
        if LABELS: f = label(f, i)
        r, c = divmod(i, cols); sheet[r * h:(r + 1) * h, c * w:(c + 1) * w] = f
    file = f'{name}_{layer}.webp'
    Image.fromarray(sheet).save(os.path.join(OUT, file), lossless=True, exact=True, quality=40, method=2)
    return file


def channel(name, rect, layers, frames_of, count, cols, **more):
    x, y, w, h = rect; sheets, seen = {}, {}
    for layer in layers:
        cell = load(layer)[y:y + h, x:x + w]
        if not cell[..., 3].any(): continue
        # the two patient layers share a sheet where they look the same (render noise aside), as rule 4 allows
        diff = np.abs(load(PATIENT[0])[y:y + h, x:x + w].astype(int) - load(PATIENT[1])[y:y + h, x:x + w])
        key = 'patient' if layer in PATIENT and diff.max() <= SAME else layer
        if key not in seen: seen[key] = write(name, key, frames_of(cell, layer), cols)
        sheets[layer] = seen[key]
    return dict({'rect': rect, 'count': count, 'rest': 0, 'grid': [cols, -(-count // cols)], 'sheets': sheets, 'note': NOTE}, **more)


def warped(moves):
    """moves = [(warp, n)]: frame 0 is the static cell, then n frames of each move."""
    def f(cell, layer):
        h, w = cell.shape[:2]; out = [cell]
        for warp, n in moves: out += [sample(cell, *warp(w, h, (i + 1) / n)) for i in range(n)]
        return out
    return f


def main():
    old = os.path.join(OUT, 'anim.json')
    if os.path.isfile(old) and NOTE not in open(old).read() and '--force' not in sys.argv:
        sys.exit('game/assets/anim holds something else (the real sheets?). Use --force to replace it.')
    shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
    ch = {}
    ch['breath'] = channel('breath', [518, 368, 252, 212], PATIENT + ['ov_ecg_leads', 'ov_monitoring', 'ov_iv_right', 'ov_wound_bleeding', 'ov_wound_controlled', 'ov_tourniquet', 'ov_blanket'],
                           warped([(swell(7), 11)]), 12, 6, clips={'inhale': list(range(12))})
    poses, rect = 17, [345, 385, 150, 170]
    angles = [-24 + 3 * i for i in range(poses)]

    def head(cell, layer):
        lids = [cell, eyelids(cell, rect, 0.55), eyelids(cell, rect, 1)] if layer in PATIENT else [cell] * 3
        return [sample(l, *spin(1)(rect[2], rect[3], a)) if a else l for a in angles for l in lids]
    ch['head'] = channel('head', rect, PATIENT + ['ov_o2_mask'], head, 51, 9, poses=poses, lids=3, restPose=8, angles=angles, clips={})
    ch['head']['rest'] = 24
    ch['legs'] = channel('legs', [860, 366, 440, 284], PATIENT + ['ov_monitoring', 'ov_io_tibia'], warped([(shift(-6, -16), 24), (shift(9, 4), 12)]), 37, 8,
                         clips={'l_knee': list(range(25)), 'feet': [0] + list(range(25, 37))}, blockedBy=['ov_blanket'])
    ch['r_hand'] = channel('r_hand', [752, 640, 116, 110], PATIENT + ['ov_monitoring'], warped([(shift(-7, -9), 16)]), 17, 9, clips={'flex': list(range(17))})
    ch['l_hand'] = channel('l_hand', [780, 262, 90, 92], PATIENT, warped([(shift(-6, 6), 10)]), 11, 6, clips={'twitch': list(range(11))})
    json.dump({'version': 1, 'frame': [1920, 1080], 'channels': ch}, open(old, 'w'), indent=1)
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(len(os.listdir(OUT)) - 1, 'sheets,', round(size / 1e6, 1), 'MB in', os.path.normpath(OUT))


if __name__ == '__main__':
    main()
