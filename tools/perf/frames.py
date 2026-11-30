# The screen during a switch, from measure.js --bench screencasts (r47). For each press:
# python3 -I frames.py <bench-....json> -> JSON list, ms from the press:
#   first    first frame whose page area (below the toolbar) differs from the last frame
#            before the press: the view's first visible response (press -> first motion)
#   last     last frame that differs from the one before it: the switch has come to rest
#   gap      the longest stand-still: the longest interval, from the press to `last`,
#            between two frames that changed (the press itself counts as one); anything
#            moving on screen (the highlight's slide, the view) makes frames, so a gap is
#            time when nothing on the screen moved
#   p50, p95, fmax   intervals between changed frames from `first` to `last` (frame times
#            while the view moves; 16.7 is every frame at 60Hz)
#   nf       changed frames from `first` to `last`
# Headless Chromium composites in software: frame intervals here are the screencast's, which
# a real GPU would beat; compare engines on the same machine, not with a device.
import json, sys, os
from PIL import Image
import numpy as np

casts = json.load(open(sys.argv[1]))


def load(d, n, s):
    im = Image.open(os.path.join(d, n)).convert('L')
    return np.asarray(im.resize((max(1, im.width // s), max(1, im.height // s)))).astype(np.int16)


def q(xs, f):
    xs = sorted(xs)
    if not xs: return None
    i = (len(xs) - 1) * f; lo = int(i); hi = min(len(xs) - 1, lo + 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (i - lo)


def one(c):
    fr = c['frames']
    if len(fr) < 2: return {'note': 'frames<2'}
    s = 2
    imgs = [load(c['dir'], n, s) for n, _ in fr]
    ts = [t * 1000 - c['t0e'] for _, t in fr]   # (t0e: the press, epoch ms)
    H = imgs[0].shape[0]
    y0 = min(H - 1, int(c['tbY'] * imgs[0].shape[1] / c['w']))
    pre = [i for i, t in enumerate(ts) if t < 0]
    ref = imgs[pre[-1]] if pre else imgs[0]
    diff = lambda a, b, top=0: int((np.abs(a[top:] - b[top:]) > 10).sum())
    first = next((ts[i] for i in range(len(fr)) if ts[i] >= 0 and diff(imgs[i], ref, y0) > 30), None)
    ch = [ts[i] for i in range(1, len(fr)) if ts[i] >= 0 and diff(imgs[i], imgs[i - 1]) > 8]
    if not ch: return {'first': first, 'note': 'no change'}
    last = ch[-1]
    pts = [0.0] + ch
    gap = max(b - a for a, b in zip(pts, pts[1:]))
    o = {'first': first, 'last': last, 'gap': gap}
    if first is not None:
        mv = [t for t in ch if t >= first]
        iv = [b - a for a, b in zip(mv, mv[1:])]
        o.update({'p50': q(iv, .5), 'p95': q(iv, .95), 'fmax': max(iv) if iv else None, 'nf': len(mv)})
    return o


print(json.dumps([one(c) for c in casts]))
