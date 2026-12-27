#!/usr/bin/env python3
"""Build the picture lists the game reads, for every case that has art.

    python3 tools/build_manifests.py       # from any folder

Reads   game/assets/manifest.json                (case 1, plus the room and the first equipment pictures)
        game/assets/shared.json                  (equipment pictures added later, all cases)
        game/assets/caseN/manifest.json          (cases 2 to 5)
        game/assets[/caseN]/anim/anim.json       (sprite-sheet animation, spec/ANIM_SPEC.md)
Writes  game/js/manifest.js                      (window.MANIFESTS and window.ANIMS, one entry per case)

Animation files are checked first. An error stops the script and leaves the old file alone.
"""
import glob, json, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'game')
OUT = os.path.join(ROOT, 'js', 'manifest.js')


def overlap(a, b):
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def check(d, layers, DIR):
    err, warn = [], []
    try:
        from PIL import Image
    except ImportError:
        Image = None
        warn.append('Pillow is not installed: sheet sizes are not checked')
    ch = d['channels']
    good = {}
    for n, c in ch.items():
        r, g, count, rest = c.get('rect'), c.get('grid'), c.get('count'), c.get('rest', 0)
        if not (isinstance(r, list) and len(r) == 4 and all(is_int(v) for v in r) and r[2] > 0 and r[3] > 0):
            err.append(f'{n}: rect must be four integers'); continue
        if not (isinstance(g, list) and len(g) == 2 and all(is_int(v) for v in g)):
            err.append(f'{n}: grid must be [cols, rows]'); continue
        if not is_int(count) or not 0 < count <= g[0] * g[1]:
            err.append(f'{n}: count {count} does not fit grid {g}'); continue
        good[n] = r
        if r[0] < 0 or r[1] < 0 or r[0] + r[2] > 1920 or r[1] + r[3] > 1080:
            err.append(f'{n}: rect leaves the 1920x1080 frame')
        if not 0 <= rest < count:
            err.append(f'{n}: rest frame {rest} does not exist')
        if 'poses' in c or 'lids' in c:
            lids, poses = c.get('lids', 1), c.get('poses', 1)
            if poses * lids != count:
                err.append(f'{n}: poses x lids is not count')
            if 'restPose' in c and c['restPose'] * lids != rest:
                err.append(f'{n}: restPose x lids is not rest')
            if 'angles' in c and len(c['angles']) != poses:
                err.append(f'{n}: angles must have one entry per pose')
        for k, clip in c.get('clips', {}).items():
            f = clip.get('frames') if isinstance(clip, dict) else clip
            if not isinstance(f, list) or len(f) < 2 or any(not is_int(i) or not 0 <= i < count for i in f):
                err.append(f'{n}.{k}: must be a list of at least two valid frame numbers (or an object with "frames")')
            elif f[0] != rest:
                err.append(f'{n}.{k}: does not start at the rest frame')
        for b in c.get('blockedBy', []):
            if os.path.splitext(b)[0] not in layers:
                warn.append(f'{n}: blockedBy names an unknown layer {b}')
        for layer, f in c.get('sheets', {}).items():
            p = os.path.join(DIR, f)
            if layer not in layers:
                warn.append(f'{n}: unknown layer {layer}')
            if not os.path.isfile(p):
                err.append(f'{n}: {f} is missing'); continue
            if Image:
                w, h = Image.open(p).size
                if (w, h) != (g[0] * r[2], g[1] * r[3]):
                    err.append(f'{n}: {f} is {w}x{h}, expected {g[0] * r[2]}x{g[1] * r[3]}')
                if max(w, h) > 4096:
                    warn.append(f'{n}: {f} is larger than 4096 px')
    for a in good:
        for b in good:
            always = [n for n in (a, b) if n == 'breath' or ch[n].get('variantOf') or 'lids' in ch[n] or 'poses' in ch[n]]
            if a < b and always and ch[a].get('variantOf', a) != ch[b].get('variantOf', b) and overlap(good[a], good[b]):
                err.append(f'the {a} and {b} rects overlap (rule 8)')
    return err, warn


def main():
    A = os.path.join(ROOT, 'assets')
    first = json.load(open(os.path.join(A, 'manifest.json')))
    extra = os.path.join(A, 'shared.json')
    sprites = dict(first['sprites'])
    if os.path.isfile(extra):
        sprites.update(json.load(open(extra)))
    room = {'bay_bg.jpg': first['layers']['bay_bg.jpg']}
    cases = {'case1': ('assets/', first)}
    for p in sorted(glob.glob(os.path.join(A, 'case[0-9]', 'manifest.json'))):
        name = os.path.basename(os.path.dirname(p))
        cases[name] = ('assets/' + name + '/', json.load(open(p)))
    manifests, anims, failed = {}, {}, False
    for name, (base, m) in cases.items():
        layers = dict(room)
        for f, l in m['layers'].items():
            layers[f] = {'z': l['z']}
            if not os.path.isfile(os.path.join(ROOT, base, f)):
                print(f'ERROR: {name}: {base}{f} is missing'); failed = True
        manifests[name] = {'base': base, 'layers': layers, 'hotspots': m['hotspots'], 'anchors': m['anchors']}
        folder = os.path.join(ROOT, base, 'anim')
        src = os.path.join(folder, 'anim.json')
        anims[name] = None
        if os.path.isfile(src):
            d = json.load(open(src))
            err, warn = check(d, {os.path.splitext(k)[0] for k in layers}, folder)
            for w in warn: print(f'warning: {name}: {w}')
            for e in err: print(f'ERROR: {name}: {e}'); failed = True
            for c in d['channels'].values(): c.pop('note', None)
            anims[name] = {'path': base + 'anim/', 'channels': d['channels']}
        print(name + ':', len(layers), 'layers,', 'animated' if anims[name] else 'no animation')
    for k, sp in sprites.items():
        if not os.path.isfile(os.path.join(A, sp['file'])):
            print('ERROR: missing sprite', sp['file']); failed = True
    if failed:
        print('Nothing written.'); return 1
    def js(v):   # < is escaped so no string can close a script element if the page is ever inlined
        return json.dumps(v, separators=(',', ':')).replace('<', '\\u003c')
    with open(OUT, 'w') as f:
        f.write('// Generated by tools/build_manifests.py. Do not edit. Positions are 1920x1080 frame pixels.\n')
        f.write('window.SPRITES = ' + js({k: v['file'] for k, v in sprites.items()}) + ';\n')
        f.write('window.MANIFESTS = ' + js(manifests) + ';\nwindow.ANIMS = ' + js(anims) + ';\n')
    print('Wrote', os.path.normpath(OUT))
    return 0


if __name__ == '__main__':
    sys.exit(main())
