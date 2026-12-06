"""
Demo video, step 2 of 2: edit.  python3 scripts/demo/compose.py  ->  evidence/demo/gondola-demo.mp4 (+ .srt)

Reads demo-build/capture/ (from capture.cjs) and cuts it into one story with one proof spine:
  the envelope is sealed (fingerprint shown) -> one trade moves every screen -> the bell -> the browser re-checks
  the seal -> the same fingerprint, verified.
Every picture is a frame the live product painted; the edit only picks frames, crops (zooms), cuts and holds.
Captions sit in a band below the picture, so they never cover the interface. The sound is synthesised here:
a quiet music bed, a cue for each action on screen, and the Gondola bell as the signature (it opens the video,
rings the bell on screen, and closes it).
"""
import bisect, json, math, os, re, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

CAP = os.environ.get('CAP', 'demo-build/capture')
OUT = os.environ.get('OUT', 'evidence/demo/gondola-demo')
SITE = os.environ.get('SITE', 'gondola-ring.netlify.app')
FPS, W, H = 30, 1920, 1080
# The picture area (16:9) and the caption band beneath it.
PX, PY, PW, PH = 176, 16, 1568, 882
BAND_Y = PY + PH

NIGHT, PLUM, MAGENTA, SUN, CREAM, TEAL = (10, 5, 18), (29, 13, 51), (255, 45, 135), (255, 211, 110), (255, 244, 227), (52, 228, 217)
FONTS = 'public/fonts/'


def font(name, size, weight=None):
    f = ImageFont.truetype(FONTS + name, size)
    if weight:
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
    return f


F_CAP = font('Geist-Variable.woff2', 50, 600)  # big enough to read in a phone's feed
F_SMALL = font('GeistMono-Variable.woff2', 22, 500)
F_TAG = font('GeistMono-Variable.woff2', 24, 600)

cap = json.load(open(os.path.join(CAP, 'capture.json')))
VW, VH = cap['view']['width'], cap['view']['height']
M = {m['name']: m for m in cap['marks']}
T0 = M['start']['t']
frames = {k: (sorted(v, key=lambda f: f['t'])) for k, v in cap['frames'].items()}
times = {k: [f['t'] for f in v] for k, v in frames.items()}

def at(name, dt=0.0):
    return M[name]['t'] + dt * 1000

# ---- facts from the run itself (never typed in by hand) ----
seal_fp = re.sub(r'\s+', ' ', M['seal'].get('text', '')).split('·')[-1].strip()
verified_fp = M['verified'].get('text', '').split('\n')[-1].strip()
letter = M['card'].get('letter', '?')
p_before = M['card'].get('price')
moves = M['confirm'].get('moves', '').replace(' ', ' ')  # as the trade sheet showed it, e.g. '14.4% → 83.8%'
gift = M['gift'].get('text', '').strip().capitalize()
fmt = lambda p: f'{p:g}%'

# ---- the cut ----
# Each shot shows one source (A: the player, B: the party screen) from source time s0 for `dur` seconds.
# zoom: target rect (CSS px) the crop eases into; hold: seconds after which the source freezes (let the result stay).
def shot(src, s0, dur, cap_text='', zoom=None, frm=None, ease=0.8, hold=None, hl=None, pip=None, sfx=True, spine=None, card=None):
    return dict(src=src, s0=s0, dur=dur, cap=cap_text, zoom=zoom, frm=frm, ease=ease, hold=hold, hl=hl, pip=pip, sfx=sfx, spine=spine, card=card)

R = lambda name: M[name]['rect']
union = lambda a, b: {'x': min(a['x'], b['x']), 'y': min(a['y'], b['y']), 'w': max(a['x'] + a['w'], b['x'] + b['w']) - min(a['x'], b['x']), 'h': max(a['y'] + a['h'], b['y'] + b['h']) - min(a['y'], b['y'])}

# Fixed framings, in CSS px of the 1280x720 page.
CURTAIN = {'x': R('curtain')['x'], 'y': R('curtain')['y'], 'w': R('curtain')['w'], 'h': 300}  # the panel's live numbers
TOP = {'x': 280, 'y': 0, 'w': 720, 'h': 560}        # the envelope and the top of the ranking
REVEAL = {'x': 190, 'y': 40, 'w': 900, 'h': 560}    # the stamp above the gift, once the page settles
VERIFY = {'x': R('verify')['x'], 'y': R('verify')['y'], 'w': R('verify')['w'], 'h': 470}  # fingerprints and the check

SHOTS = [
    # Hook: the result first, then how it got there.
    shot('A', at('verified', 2.5), 3.6, 'This gift was picked by friends trading points.\nHere is how, and the proof.', zoom=REVEAL, frm=REVEAL, hold=1.2, sfx=False, card='hook'),
    shot(None, 0, 2.2, card='title'),
    shot('A', at('start'), 1.4, 'Gondola: a live party game for choosing a gift.', spine=None),
    shot('A', at('howto', -0.2), 4.6, 'Friends add ideas. The recipient secretly ranks them.\nEveryone trades points on their #1.', zoom=R('howto'), ease=0.9),
    shot('A', at('try', -0.4), 1.4, 'Try the sample ring: labelled bots, no signup.', zoom=R('try'), frm=R('howto'), ease=0.5),
    shot('A', at('join', -0.1), 3.2, 'Pick a name and you are in the basket.', zoom=R('join'), ease=0.4),
    shot('A', at('market', 0.3), 1.6, 'The market is live.', spine=0),
    shot('A', at('seal', -0.2), 4.4, f'Before anyone trades, the ranking is sealed.\nIts fingerprint: {seal_fp}', zoom=R('seal'), ease=0.9, hl=R('seal'), spine=0),
    shot('A', at('sky', 0.2), 3.4, 'Every idea is a balloon. Its height is its price.', zoom=R('sky'), ease=0.8, spine=1),
    shot('A', at('card', 0.0), 2.4, f'Rachel backs a long shot: idea {letter}, at {fmt(p_before)}.', zoom=R('card'), ease=0.7, hl=R('card'), spine=1),
    shot('A', at('sheet', -0.4), 3.0, 'All in: 100 points. The sheet shows the move before you buy.', zoom=R('sheet'), frm=R('sheet'), ease=0.1, spine=1),
    shot('B', at('confirm', 0.3), 5.6, f'Rachel\'s trade lifts idea {letter}: {moves}.\nEvery screen moves, and the labelled bots trade back.', pip=('A', at('confirm', 0.3)), hold=4.6, spine=1),
    shot('A', at('curtain', -0.3), 4.0, 'Behind the curtain: one Netlify Server process\nholds the market and every live socket.', zoom=CURTAIN, ease=0.7, spine=1),
    shot('A', at('bell-click', -0.1), 3.6, 'Ring the bell. Trading stops.', zoom=R('bell-click'), ease=0.0, spine=2, card='bellzoom'),
    shot('A', at('bell', 3.0), 4.4, 'The envelope opens: the recipient\'s sealed ranking.', zoom=TOP, frm=TOP, hold=(M['ranking']['t'] - 200 - at('bell', 3.0)) / 1000, spine=2),
    shot('A', at('verified', -0.1), 2.6, 'Your browser re-checks the seal itself.\nVerified: ' + verified_fp, zoom=REVEAL, frm=REVEAL, spine=3),
    shot('A', at('verified', 2.5), 3.0, f'Their real #1 becomes the gift: {gift}.', zoom=REVEAL, frm=REVEAL, spine=3),
    shot('A', at('verify', 0.0), 4.8, 'Same fingerprint as before trading.\nNobody could peek at it, or change it.', zoom=VERIFY, ease=0.7, hold=3.5, spine=3),
    shot('A', at('cta', 0.0), 3.4, f'Start a ring for someone you love.', zoom=union(R('cta'), {'x': R('cta')['x'], 'y': R('cta')['y'] - 150, 'w': 10, 'h': 10}), ease=1.0, hold=2.4, hl=M['cta'].get('link')),
    shot(None, 0, 3.6, card='end'),
]
SPINE = ['SEALED', 'TRADED', 'BELL', 'VERIFIED']
XF = 6  # crossfade frames between shots

# ---- frame source ----
_cache = {}
def src_frame(key, t):
    i = max(0, bisect.bisect_right(times[key], t) - 1)
    f = frames[key][i]['file']
    if f not in _cache:
        if len(_cache) > 24:
            _cache.pop(next(iter(_cache)))
        im = Image.open(os.path.join(CAP, f)).convert('RGB')
        if im.size != (VW, VH):  # the screencast now and then sends a smaller frame mid-scroll
            im = im.resize((VW, VH), Image.LANCZOS)
        _cache[f] = im
    return _cache[f]

def crop_for(rect, min_w=640):
    """A 16:9 crop around rect (CSS px), at least min_w wide, inside the frame."""
    if not rect:
        return (0, 0, VW, VH)
    pad = 36
    x, y, w, h = rect['x'] - pad, max(0, rect['y']) - pad, rect['w'] + 2 * pad, min(rect['h'], VH) + 2 * pad
    cw = max(w, h * 16 / 9, min_w)
    cw = min(cw, VW)
    ch = cw * 9 / 16
    cx, cy = x + w / 2, y + h / 2
    x0 = min(max(0, cx - cw / 2), VW - cw)
    y0 = min(max(0, cy - ch / 2), VH - ch)
    return (x0, y0, x0 + cw, y0 + ch)

ease_io = lambda u: 0.5 - 0.5 * math.cos(math.pi * min(1, max(0, u)))
lerp = lambda a, b, u: tuple(p + (q - p) * u for p, q in zip(a, b))

# ---- static layers ----
def background():
    bg = Image.new('RGB', (W, H), NIGHT)
    g = np.zeros((H, W, 3), np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    glow = np.exp(-(((xx - W / 2) / (W * 0.6)) ** 2 + ((yy - H * 0.35) / (H * 0.7)) ** 2))
    for c in range(3):
        g[..., c] = NIGHT[c] + (PLUM[c] - NIGHT[c]) * glow
    bg = Image.fromarray(g.clip(0, 255).astype(np.uint8))
    d = ImageDraw.Draw(bg)
    d.rounded_rectangle((PX - 3, PY - 3, PX + PW + 2, PY + PH + 2), 14, outline=(70, 40, 100), width=3)
    return bg

BG = background()
SHADOW = Image.new('L', (W, H), 0)
ImageDraw.Draw(SHADOW).rounded_rectangle((PX, PY + 10, PX + PW, PY + PH + 10), 14, fill=160)
SHADOW = SHADOW.filter(ImageFilter.GaussianBlur(18))
BG = Image.composite(Image.new('RGB', (W, H), (0, 0, 0)), BG, SHADOW)
MASK = Image.new('L', (PW, PH), 0)
ImageDraw.Draw(MASK).rounded_rectangle((0, 0, PW - 1, PH - 1), 12, fill=255)

def gradient_text(text, f, fill_top=(255, 246, 214), stops=((0, (255, 246, 214)), (0.3, SUN), (0.58, (255, 138, 61)), (1, MAGENTA))):
    box = f.getbbox(text)
    tw, th = box[2], box[3]
    m = Image.new('L', (tw, th), 0)
    ImageDraw.Draw(m).text((0, 0), text, font=f, fill=255)
    grad = np.zeros((th, tw, 3), np.float32)
    ys = np.linspace(0, 1, th)
    for c in range(3):
        grad[:, :, c] = np.interp(ys, [s for s, _ in stops], [col[c] for _, col in stops])[:, None]
    return Image.fromarray(grad.astype(np.uint8)), m

def wrap(text, f, max_w):
    lines = []
    for para in text.split('\n'):
        words, cur = para.split(' '), ''
        for w_ in words:
            t = (cur + ' ' + w_).strip()
            if f.getlength(t) <= max_w or not cur:
                cur = t
            else:
                lines.append(cur)
                cur = w_
        lines.append(cur)
    return lines

def draw_band(img, text, alpha, spine):
    d = ImageDraw.Draw(img, 'RGBA')
    # Proof spine, centred above the caption: where in the story we are.
    if spine is not None:
        sep = '   ›   '
        full = sep.join(SPINE)
        x = (W - F_SMALL.getlength(full)) / 2
        for i, label in enumerate(SPINE):
            on, cur = i <= spine, i == spine
            col = (SUN if cur else CREAM) + ((255 if cur else 150) if on else 60,)
            d.text((x, BAND_Y + 12), label, font=F_SMALL, fill=col)
            lw = F_SMALL.getlength(label)
            if cur:
                d.rounded_rectangle((x, BAND_Y + 40, x + lw, BAND_Y + 43), 2, fill=SUN + (255,))
            x += lw
            if i < len(SPINE) - 1:
                d.text((x, BAND_Y + 12), sep, font=F_SMALL, fill=CREAM + (60,))
                x += F_SMALL.getlength(sep)
    # Caption, centred, never over the picture.
    if text and alpha > 0:
        lines = wrap(text, F_CAP, 1500)
        lh = 60
        top = BAND_Y + (52 if spine is not None else 30)
        y = top + (2 - len(lines)) * lh / 2 - (6 if spine is None else 0)
        for ln in lines:
            lw = F_CAP.getlength(ln)
            d.text(((W - lw) / 2, y), ln, font=F_CAP, fill=CREAM + (int(255 * alpha),))
            y += lh

def to_screen(rect, crop):
    x0, y0, x1, y1 = crop
    s = PW / (x1 - x0)
    return (PX + (rect['x'] - x0) * s, PY + (rect['y'] - y0) * s, PX + (rect['x'] + rect['w'] - x0) * s, PY + (rect['y'] + rect['h'] - y0) * s)

def title_card(u, end=False):
    img = BG.copy()
    if end:
        hero = src_frame('A', at('cta', 2.0)).resize((PW, PH), Image.LANCZOS).filter(ImageFilter.GaussianBlur(14))
    else:
        hero = src_frame('A', at('start', 0.6)).resize((PW, PH), Image.LANCZOS).filter(ImageFilter.GaussianBlur(10))
    hero = Image.blend(Image.new('RGB', (PW, PH), NIGHT), hero, 0.55)
    img.paste(hero, (PX, PY), MASK)
    f = font('anton-latin-400-normal.woff2', 210 if not end else 170)
    g, m = gradient_text('GONDOLA', f)
    a = ease_io(u * 3)
    m = m.point(lambda v: int(v * a))
    gx, gy = (W - g.width) // 2, PY + (300 if not end else 210) - int(20 * (1 - a))
    shadow = Image.new('L', img.size, 0)
    shadow.paste(m, (gx, gy + 10))
    img.paste(Image.new('RGB', img.size, (30, 6, 40)), (0, 0), shadow.point(lambda v: int(v * 0.65)))
    img.paste(g, (gx, gy), m)
    d = ImageDraw.Draw(img, 'RGBA')
    sub = font('Geist-Variable.woff2', 46, 600)
    lines = ['A live party game for choosing a gift.'] if not end else [f'Play it now: {SITE}', 'Start a ring for someone you love.']
    y = gy + g.height + 40
    for i, ln in enumerate(lines):
        aa = ease_io(u * 3 - 0.4 - i * 0.3)
        col = (SUN if (end and i == 0) else CREAM) + (int(255 * aa),)
        d.text(((W - sub.getlength(ln)) / 2, y), ln, font=sub, fill=col)
        y += 66
    small = 'Points, never money  ·  Netlify Server + WebSockets  ·  Bots are always labelled'
    aa = ease_io(u * 3 - 1.2)
    d.text(((W - F_TAG.getlength(small)) / 2, PY + PH - 90), small, font=F_TAG, fill=CREAM + (int(170 * aa),))
    return img

def render_shot(sh, k):
    """Frame k of shot sh, as a full 1920x1080 image (without the band)."""
    t = k / FPS
    if sh['card'] == 'title':
        return title_card(t / sh['dur'])
    if sh['card'] == 'end':
        return title_card(t / sh['dur'], end=True)
    st = t if sh['hold'] is None else min(t, sh['hold'])
    src = src_frame(sh['src'], sh['s0'] + st * 1000)
    full = (0, 0, VW, VH)
    if sh['zoom']:
        a, b = crop_for(sh['frm']) if sh['frm'] else full, crop_for(sh['zoom'])
        if sh['card'] == 'bellzoom':  # start on the bell button, pull back to the whole reveal
            a, b = crop_for(sh['zoom'], 520), full
            u = ease_io((t - 0.9) / 1.0)
        else:
            u = ease_io(t / sh['ease']) if sh['ease'] > 0 else 1
        crop = lerp(a, b, u)
    else:
        crop = full
    pic = src.crop(tuple(int(round(v)) for v in crop)).resize((PW, PH), Image.LANCZOS)
    img = BG.copy()
    img.paste(pic, (PX, PY), MASK)
    d = ImageDraw.Draw(img, 'RGBA')
    if sh['hl'] and sh['zoom']:
        a = ease_io((t - sh['ease'] - 0.1) / 0.4)
        if a > 0:
            x0, y0, x1, y1 = to_screen(sh['hl'], crop)
            for g_, al in ((14, 50), (8, 90), (3, 255)):
                d.rounded_rectangle((x0 - 10 - g_ / 2, y0 - 10 - g_ / 2, x1 + 10 + g_ / 2, y1 + 10 + g_ / 2), 16, outline=MAGENTA + (int(al * a),), width=g_)
    if sh['pip']:
        key, s0 = sh['pip']
        pw, ph = 600, 338
        p = src_frame(key, s0 + st * 1000).resize((pw, ph), Image.LANCZOS)
        x, y = PX + PW - pw - 28, PY + 120
        d.rounded_rectangle((x - 6, y - 6, x + pw + 6, y + ph + 6), 14, fill=NIGHT + (255,), outline=TEAL + (255,), width=4)
        img.paste(p, (x, y))
        tag = "RACHEL'S BROWSER"
        d.rounded_rectangle((x, y + ph - 44, x + F_TAG.getlength(tag) + 28, y + ph), 8, fill=NIGHT + (230,))
        d.text((x + 14, y + ph - 38), tag, font=F_TAG, fill=TEAL + (255,))
        tag = 'PARTY SCREEN · ANOTHER BROWSER'
        tw = F_TAG.getlength(tag)
        d.rounded_rectangle((PX + 24, PY + PH - 62, PX + 24 + tw + 28, PY + PH - 18), 8, fill=NIGHT + (230,))
        d.text((PX + 38, PY + PH - 56), tag, font=F_TAG, fill=SUN + (255,))
    if sh['card'] == 'hook':
        a = ease_io(t / 0.5)
        tag = 'THE RESULT, FIRST'
        tw = F_TAG.getlength(tag)
        d.rounded_rectangle((PX + 24, PY + PH - 68, PX + 24 + tw + 28, PY + PH - 24), 8, fill=MAGENTA + (int(235 * a),))
        d.text((PX + 38, PY + PH - 62), tag, font=F_TAG, fill=CREAM + (int(255 * a),))
    return img

# ---- render ----
os.makedirs(os.path.dirname(OUT), exist_ok=True)
starts, acc = [], 0.0
for sh in SHOTS:
    starts.append(acc)
    acc += sh['dur']
TOTAL = acc
NF = int(round(TOTAL * FPS))
print(f'{len(SHOTS)} shots, {TOTAL:.1f} s')

def shot_at(n):
    t = n / FPS
    i = max(0, bisect.bisect_right(starts, t) - 1)
    return i, n - int(round(starts[i] * FPS))

caps_srt = []
ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                       '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', OUT + '.video.mp4'], stdin=subprocess.PIPE)
for n in range(NF):
    i, k = shot_at(n)
    sh = SHOTS[i]
    img = render_shot(sh, k)
    # Crossfade into the next shot over the last XF frames.
    nf = int(round(sh['dur'] * FPS))
    if i + 1 < len(SHOTS) and k >= nf - XF:
        u = (k - (nf - XF) + 1) / (XF + 1)
        img = Image.blend(img, render_shot(SHOTS[i + 1], 0), u)
    tcap = k / FPS
    prev = SHOTS[i - 1]['cap'] if i else ''
    alpha = 1.0 if sh['cap'] == prev else ease_io((tcap - 0.1) / 0.25)
    if sh['cap'] and k >= nf - 4 and (i + 1 == len(SHOTS) or SHOTS[i + 1]['cap'] != sh['cap']):
        alpha *= max(0, (nf - k) / 4)
    draw_band(img, sh['cap'], alpha, sh['spine'] if sh['card'] not in ('title', 'end') else None)
    ff.stdin.write(img.tobytes())
    if n % 150 == 0:
        print(f'  {n}/{NF}', flush=True)
ff.stdin.close()
ff.wait()

# Captions as a file too (same text, same times).
def ts(s):
    ms = int(round(s * 1000))
    return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'
srt, j = [], 0
for i, sh in enumerate(SHOTS):
    if not sh['cap'] or (i and SHOTS[i - 1]['cap'] == sh['cap']):
        continue
    end = starts[i] + sh['dur']
    while i + 1 < len(SHOTS) and SHOTS[i + 1]['cap'] == sh['cap']:
        i += 1
        end = starts[i] + SHOTS[i]['dur']
    j += 1
    srt.append(f'{j}\n{ts(starts[SHOTS.index(sh)])} --> {ts(end - 0.05)}\n{sh["cap"]}\n')
title_end = [s for s, sh in zip(starts, SHOTS) if sh['card'] == 'end'][0]
srt.append(f'{j + 1}\n{ts(title_end)} --> {ts(TOTAL)}\nPlay it now: {SITE}\n')
open(OUT + '.srt', 'w').write('\n'.join(srt))

# ---- sound ----
SR = 44100
N = int(TOTAL * SR) + SR
mus = np.zeros(N)
fx = np.zeros(N)
rng = np.random.default_rng(7)
hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)

def put(buf, t, sig, gain=1.0):
    i = int(t * SR)
    if i >= len(buf):
        return
    sig = sig[: len(buf) - i]
    buf[i:i + len(sig)] += sig * gain

def env(n, a, d):
    e = np.ones(n)
    na = max(1, int(a * SR))
    e[:na] = np.linspace(0, 1, na)
    e *= np.exp(-np.arange(n) / SR / d)
    return e

def lowpass(x, cut):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= 1 / (1 + (f / cut) ** 4)
    return np.fft.irfft(X, len(x))

def bandpass(x, lo, hi):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X *= (1 / (1 + (lo / np.maximum(f, 1)) ** 4)) * (1 / (1 + (f / hi) ** 4))
    return np.fft.irfft(X, len(x))

def bell(f0, dur=4.0, bright=1.0):
    """The Gondola bell: a struck bell's inharmonic partials (hum, prime, tierce, quint, nominal...)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.zeros(n)
    for r, a, d in ((0.5, 0.35, 2.6), (1.0, 1.0, 1.8), (1.19, 0.5, 1.2), (1.5, 0.35, 1.0), (2.0, 0.6, 0.9), (2.51, 0.3 * bright, 0.55), (3.0, 0.2 * bright, 0.45), (4.07, 0.15 * bright, 0.3)):
        s += a * np.sin(2 * np.pi * f0 * r * t + rng.random() * 6) * np.exp(-t / d)
    s *= np.minimum(1, t / 0.002)
    strike = bandpass(rng.standard_normal(n) * np.exp(-t / 0.012), 2000, 9000) * 0.6
    return s / 3 + strike

def gondola_bell(dur=4.0):
    # Two strikes, a fifth apart: the sound of the bell that ends trading.
    a = bell(hz(76), dur)
    b = bell(hz(69), dur)
    out = np.zeros(int((dur + 0.3) * SR))
    out[: len(a)] += a
    out[int(0.24 * SR): int(0.24 * SR) + len(b)] += b * 0.9
    return out

def pluck(f0, dur=0.6, d=0.18):
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = (np.sin(2 * np.pi * f0 * t) + 0.3 * np.sin(4 * np.pi * f0 * t) + 0.1 * np.sin(6 * np.pi * f0 * t)) * env(n, 0.004, d)
    return s

def pad(fs, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = np.zeros(n)
    for f0 in fs:
        for det in (-0.12, 0.0, 0.11):
            ph = 2 * np.pi * f0 * (1 + det / 100) * t
            s += np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)
    e = np.minimum(1, t / 0.9) * np.minimum(1, (dur - t) / 0.9)
    return lowpass(s * e, 1400) / (len(fs) * 3)

def click():
    n = int(0.03 * SR)
    t = np.arange(n) / SR
    return bandpass(rng.standard_normal(n), 1500, 6000) * np.exp(-t / 0.006) * 0.5 + np.sin(2 * np.pi * 1800 * t) * np.exp(-t / 0.01) * 0.25

def whoosh(dur=1.1):
    """The burner: a rising roar, as the balloon climbs."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    e = np.sin(np.pi * np.minimum(1, t / dur)) ** 1.5
    lo = bandpass(x, 120, 900) * 1.2
    hi = bandpass(x, 900, 4000) * np.linspace(0.2, 0.8, n)
    return (lo + hi) * e * 0.5

def chime(notes, gap=0.09):
    out = np.zeros(int((gap * len(notes) + 1.2) * SR))
    for i, m in enumerate(notes):
        put(out, i * gap, pluck(hz(m), 1.2, 0.35), 0.5)
    return out

def thud():
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    f = 95 * np.exp(-t / 0.08) + 45
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.12)
    c = click()
    s[: len(c)] += c
    return s

def sparkle(k=7):
    out = np.zeros(int(1.4 * SR))
    for i in range(k):
        put(out, i * 0.07 + rng.random() * 0.03, pluck(hz(rng.choice([88, 91, 93, 95, 96, 98])), 0.6, 0.12), 0.18)
    return out

# Music: a slow, warm bed at 96 bpm (A minor, F, C, G), plucked eighths over pads; one bar = 2.5 s.
BAR = 2.5
prog = [(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]
bell_t = None
for i, (s, sh) in enumerate(zip(starts, SHOTS)):
    if sh['card'] == 'bellzoom':
        bell_t = s + (M['bell']['t'] - sh['s0']) / 1000
nb = int(TOTAL / BAR) + 2
for b in range(nb):
    ch = prog[b % 4]
    t = b * BAR
    put(mus, t, pad([hz(m) for m in ch], BAR + 1.0), 0.55)
    put(mus, t, pluck(hz(ch[0] - 12), 2.0, 0.6), 0.35)
    arp = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[1] + 12]
    for e8 in range(8):
        if e8 % 2 == 0 or b % 2:
            put(mus, t + e8 * BAR / 8, pluck(hz(arp[e8 % 4]), 0.5, 0.14), 0.22 if e8 % 2 == 0 else 0.14)
# A hush for the bell: the music falls away for two and a half seconds, then returns.
g = np.ones(N)
if bell_t:
    tt = np.arange(N) / SR
    g = 1 - 0.85 * np.clip((tt - (bell_t - 0.3)) / 0.3, 0, 1) * np.clip(((bell_t + 2.6) - tt) / 0.8, 0, 1)
mus *= g

# Cues, placed where the action is on screen.
def out_time(src_ms):
    for s, sh in zip(starts, SHOTS):
        if sh['src'] == 'A' and sh['sfx'] and sh['s0'] <= src_ms < sh['s0'] + sh['dur'] * 1000:
            return s + (src_ms - sh['s0']) / 1000
    return None

title_t = [s for s, sh in zip(starts, SHOTS) if sh['card'] == 'title'][0]
put(fx, title_t + 0.05, gondola_bell(3.5), 0.55)  # the signature, as the title lands
put(fx, 0.15, sparkle(5), 0.6)  # the hook
for name, dt in (('try', 0.7), ('join', 2.8), ('card', 1.5), ('sheet', -0.9), ('curtain', -0.8)):
    ot = out_time(at(name, dt))
    if ot is not None:
        put(fx, ot, click(), 0.8)
jt = out_time(at('join', 0.05))
if jt is not None:
    for i in range(6):
        put(fx, jt + 0.11 * i, click(), 0.35)  # typing "Rachel"
trade = [s for s, sh in zip(starts, SHOTS) if sh['pip']][0]
put(fx, trade + 0.0, click(), 0.8)
put(fx, trade + 0.15, whoosh(1.3), 0.9)
put(fx, trade + 0.9, chime([76, 81, 88]), 0.7)
if bell_t:
    put(fx, bell_t - 0.6 if bell_t > 0.6 else 0, click(), 0.6)
    put(fx, bell_t, gondola_bell(5.0), 0.95)
ot = out_time(at('verified', 0.0))
if ot is not None:
    put(fx, ot + 0.1, thud(), 0.9)  # the stamp lands
gift_t = [st for st, sh in zip(starts, SHOTS) if 'becomes the gift' in sh['cap']][0]
put(fx, gift_t + 0.15, sparkle(), 0.8)
end_t = [s for s, sh in zip(starts, SHOTS) if sh['card'] == 'end'][0]
put(fx, end_t + 0.1, gondola_bell(3.4), 0.6)

mix = mus * 0.22 + fx * 0.5
fade = np.ones(N)
fl = int(1.2 * SR)
end_n = int(TOTAL * SR)
fade[end_n - fl:end_n] = np.linspace(1, 0, fl)
fade[end_n:] = 0
mix *= fade
mix = mix[:end_n]
mix = np.tanh(mix * 1.2) / np.tanh(1.2)
mix *= 0.89 / max(1e-9, np.abs(mix).max())
st = np.stack([mix, np.roll(mix, 9) * 0.98], 1)  # a touch of width
pcm = (st * 32767).astype('<i2')
with wave.open(OUT + '.wav', 'wb') as w_:
    w_.setnchannels(2); w_.setsampwidth(2); w_.setframerate(SR); w_.writeframes(pcm.tobytes())

subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', OUT + '.video.mp4', '-i', OUT + '.wav', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
                '-shortest', '-movflags', '+faststart', OUT + '.mp4'], check=True)
os.remove(OUT + '.video.mp4')
os.remove(OUT + '.wav')
print(f'wrote {OUT}.mp4 ({TOTAL:.1f} s) and {OUT}.srt')
