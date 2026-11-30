# Reads jitter.js's screencasts: the day tabs' highlight, per frame, as runs of the accent
# colour along one row (3px inside the top of the pressed tab). Prints a JSON list, one
# object per press (times in ms from the press):
#   n        screencast frames from the press to the end of the recording
#   move     first frame the pill's centre left its start (> 1.5px)
#   arr      first frame within 5% of the travel's end
#   gap      longest interval between frames showing the pill at different places, move..arr
#   fi       median frame interval, move..arr
#   back     frame-to-frame steps of either edge against the way (> 1px), move..end
#   dbl      frames with two or more accent runs over 10px (a doubled highlight)
#   wob      frames where the width is outside [min(w0, w1) - 2, max(w0, w1) + 2]
#   wrev     reversals of the width's direction (> 2px each way), move..end
#   jump     a step over 2.5 x the median step (the slide catching up after a stand-still)
#   mtLag    largest difference (px) between the main thread's reading (rAF, just before
#            the frame) and the screen, move..arr
#   vtFrames frames during which a view transition ran (data-view-tx set, per rAF log)
#   trace    [t, left, right] per frame
import json, sys, os
from PIL import Image
import numpy as np

casts = json.load(open(sys.argv[1]))


def runs_of(row, acc):
    hit = np.abs(row - acc).sum(1) < 70
    out, i, n = [], 0, len(hit)
    while i < n:
        if hit[i]:
            j = i
            while j < n and hit[j]: j += 1
            out.append([i, j])
            i = j
        else: i += 1
    # (a tab's 1px border or a label's edge drawn over the pill splits its run: runs closer
    # than 5px are one)
    m = []
    for r in out:
        if m and r[0] - m[-1][1] <= 5: m[-1][1] = r[1]
        else: m.append(r)
    return [tuple(r) for r in m if r[1] - r[0] > 10]


def med(xs):
    xs = sorted(xs)
    return xs[len(xs) // 2] if xs else None


def one(c):
    g, fr = c['geo'], c['frames']
    if len(fr) < 2: return {'note': 'frames<2'}
    a0 = np.asarray(Image.open(os.path.join(c['dir'], fr[0][0])).convert('RGB')).astype(int)
    sx = a0.shape[1] / g['w']
    y = int(round(g['y'] * sx)); x0 = max(0, int(g['x0'] * sx)); x1 = min(a0.shape[1], int(g['x1'] * sx))
    acc = a0[y, int(g['onX'] * sx)]
    pts = []
    for name, ts in fr:
        a = np.asarray(Image.open(os.path.join(c['dir'], name)).convert('RGB')).astype(int)
        rs = [((p + x0) / sx, (q + x0) / sx) for p, q in runs_of(a[y, x0:x1], acc)]
        pts.append((ts * 1000 - c['t0e'] * 1000, rs))
    # (r48: the screencast's frames can arrive out of order; in time order, or an edge seems to
    # step back)
    pts.sort(key=lambda x: x[0])
    # the run followed: the one nearest the last one's centre
    tr, prev = [], g['onX']
    for t, rs in pts:
        if not rs: tr.append((t, None, None, 0)); continue
        r = min(rs, key=lambda r: abs((r[0] + r[1]) / 2 - prev))
        prev = (r[0] + r[1]) / 2
        tr.append((t, r[0], r[1], len(rs)))
    tr = [x for x in tr if x[0] >= -50]
    ok = [x for x in tr if x[1] is not None]
    if len(ok) < 2: return {'note': 'no pill'}
    c0 = (ok[0][1] + ok[0][2]) / 2; c1 = (ok[-1][1] + ok[-1][2]) / 2; travel = c1 - c0
    sg = 1 if travel >= 0 else -1
    w0, w1 = ok[0][2] - ok[0][1], ok[-1][2] - ok[-1][1]
    move = next((x for x in ok if abs((x[1] + x[2]) / 2 - c0) > 1.5), None)
    arr = next((x for x in ok if abs((x[1] + x[2]) / 2 - c0) >= .95 * abs(travel)), None)
    o = {'n': len(tr), 'travel': travel, 'move': move[0] if move else None, 'arr': arr[0] if arr else None}
    if move and arr:
        win = [x for x in ok if move[0] <= x[0] <= arr[0]]
        allw = [x for x in ok if x[0] >= move[0]]
        lastc, lastt, gap = None, move[0], 0
        for x in win:
            cc = (round(x[1], 1), round(x[2], 1))
            if cc != lastc:
                gap = max(gap, x[0] - lastt); lastt = x[0]; lastc = cc
        o['gap'] = gap
        ts = [x[0] for x in tr if move[0] <= x[0] <= arr[0]]
        o['fi'] = med([b - a for a, b in zip(ts, ts[1:])])
        back = 0; wrev = 0; wdir = 0; steps = []
        for a, b in zip(allw, allw[1:]):
            for i in (1, 2):
                if (b[i] - a[i]) * sg < -1: back += 1
            st = ((b[1] + b[2]) - (a[1] + a[2])) / 2 * sg
            if b[0] <= arr[0]: steps.append(st)
            dw = (b[2] - b[1]) - (a[2] - a[1])
            if abs(dw) > 2:
                d = 1 if dw > 0 else -1
                if wdir and d != wdir: wrev += 1
                wdir = d
        o['back'] = back; o['wrev'] = wrev
        mv = [s for s in steps if s > .5]
        ms = med(mv) or 0
        o['jump'] = sum(1 for s in mv if ms and s > 2.5 * ms)
        o['maxStep'] = max(mv) if mv else 0; o['medStep'] = ms
        lo, hi = min(w0, w1) - 2, max(w0, w1) + 2
        o['wob'] = sum(1 for x in allw if not (lo <= x[2] - x[1] <= hi))
        o['dbl'] = sum(1 for x in tr if x[3] >= 2 and x[0] >= move[0])
        # main thread vs screen
        jl = c.get('jl') or []
        lag = 0
        for x in win:
            te = c['t0e'] * 1000 + x[0]
            before = [j for j in jl if j['t'] <= te]
            if before: lag = max(lag, abs(before[-1]['l'] - x[1]))
        o['mtLag'] = lag
        o['vtFrames'] = sum(1 for j in jl if j['vt'])
        o['frzFrames'] = sum(1 for j in jl if j['frz'])
    o['trace'] = [[round(x[0]), None if x[1] is None else round(x[1], 1), None if x[2] is None else round(x[2], 1), x[3]] for x in tr]
    return o


print(json.dumps([one(c) for c in casts]))
