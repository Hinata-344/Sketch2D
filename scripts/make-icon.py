# アイコン(1024px PNG)を純Pythonで生成。
# 参考画像の構成(正面の面 + 左の側面 + 下の台座と文字)を、青系・独自の文字("S" と "2D")で作る。
import zlib, struct, math
N = 1024
SC = 1.72                     # 単位 -> px (図形が白い角丸の約75%を占める大きさ)
OX, OY = 512 - 237.5 * SC, 512 - 225 * SC
TAU = math.pi * 2

def cov(d_px): return max(0.0, min(1.0, 0.5 - d_px))
def mix(a, b, t): return tuple(a[i]*(1-t)+b[i]*t for i in range(3))
def over(dst, src, a): return mix(dst, src, a)

def sd_rrect(px, py, x0, y0, x1, y1, r_tl, r_tr, r_br, r_bl):
    cx, cy, hw, hh = (x0+x1)/2, (y0+y1)/2, (x1-x0)/2, (y1-y0)/2
    dx, dy = px-cx, py-cy
    r = (r_tr if dy < 0 else r_br) if dx > 0 else (r_tl if dy < 0 else r_bl)
    qx, qy = abs(dx)-hw+r, abs(dy)-hh+r
    return math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r
def sd_poly(px, py, pts):
    d = (px-pts[0][0])**2 + (py-pts[0][1])**2; s = 1.0
    j = len(pts)-1
    for i in range(len(pts)):
        ex, ey = pts[j][0]-pts[i][0], pts[j][1]-pts[i][1]
        wx, wy = px-pts[i][0], py-pts[i][1]
        t = max(0, min(1, (wx*ex+wy*ey)/(ex*ex+ey*ey)))
        bx, by = wx-ex*t, wy-ey*t
        d = min(d, bx*bx+by*by)
        c = [py >= pts[i][1], py < pts[j][1], ex*wy > ey*wx]
        if all(c) or not any(c): s = -s
        j = i
    return s*math.sqrt(d)
def sd_seg(px, py, ax, ay, bx, by):
    dx, dy = bx-ax, by-ay
    t = max(0, min(1, ((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy)))
    return math.hypot(px-ax-dx*t, py-ay-dy*t)
def sd_arc(px, py, cx, cy, r, a0, a1):          # a0 < a1 (度, 画面座標=y下向き)
    a0r, a1r = math.radians(a0), math.radians(a1)
    ang = math.atan2(py-cy, px-cx)
    while ang < a0r: ang += TAU
    while ang >= a0r+TAU: ang -= TAU
    if ang <= a1r: return abs(math.hypot(px-cx, py-cy)-r)
    e0 = (cx+r*math.cos(a0r), cy+r*math.sin(a0r)); e1 = (cx+r*math.cos(a1r), cy+r*math.sin(a1r))
    return min(math.hypot(px-e0[0], py-e0[1]), math.hypot(px-e1[0], py-e1[1]))

# --- 色 (青系) ---
FRONT_T, FRONT_B = (70, 150, 255), (38, 108, 232)
SIDE = (122, 186, 255)
BASE = (22, 62, 156)
WHITE = (255, 255, 255)

# --- 形 (単位は参考画像の 480px 座標) ---
LEFT = [(55, 70), (115, 45), (115, 320), (55, 355)]
def glyph_S(u, v):      # 正面中央の大きな S
    x, y = u - 255, v - 182
    r, w = 31, 29
    d = min(sd_arc(x, y, 0, -r, r, -270, -35), sd_arc(x, y, 0, r, r, -90, 145))
    return d - w/2
def glyph_2D(u, v):     # 台座の文字 "2D"
    h, w = 23, 14
    x, y = u - 222, v - 362
    d2 = min(sd_arc(x, y, 0, -11.5, 11.5, -200, 30), sd_seg(x, y, 10, -5.7, -11.5, h), sd_seg(x, y, -11.5, h, 14, h))
    x, y = u - 290, v - 362
    dD = min(sd_seg(x, y, -10, -h, 0, -h), sd_arc(x, y, 0, 0, h, -90, 90), sd_seg(x, y, 0, h, -10, h), sd_seg(x, y, -10, -h, -10, h))
    return min(d2, dD) - w/2

rows = bytearray()
for j in range(N):
    rows.append(0)
    for i in range(N):
        x, y = i + 0.5, j + 0.5
        # 白い角丸の土台 (Dock のアイコンの大きさ・背景に合わせる)
        db = sd_rrect(x, y, 100, 100, 924, 924, 186, 186, 186, 186)
        a_bg = cov(db)
        if a_bg <= 0 and db > 14:
            rows += bytes((0, 0, 0, 0)); continue
        t = (y - 100) / 824
        c = mix((255, 255, 255), (238, 241, 246), max(0.0, min(1.0, t)))
        c = over(c, (190, 197, 208), cov(abs(db + 1.5) - 1.2) * 0.9)      # ごく薄い縁
        a = max(a_bg, 0.0)
        u, v = (x - OX) / SC, (y - OY) / SC
        g = None
        d = sd_rrect(u, v, 90, 105, 420, 405, 0, 8, 22, 22)
        ab = cov(d * SC)
        if ab > 0: g, ga = BASE, ab
        else: ga = 0.0
        d = sd_poly(u, v, LEFT); asd = cov(d * SC)
        if asd > 0: g = SIDE if g is None else over(g, SIDE, asd); ga = max(ga, asd)
        d = sd_rrect(u, v, 115, 45, 395, 320, 0, 24, 0, 0); af = cov(d * SC)
        if af > 0:
            col = mix(FRONT_T, FRONT_B, max(0, min(1, (v - 45) / 275)))
            g = col if g is None else over(g, col, af); ga = max(ga, af)
        if g is not None:
            g = over(g, WHITE, cov(glyph_S(u, v) * SC) * (1 if af > 0.5 else 0))
            if v > 322: g = over(g, WHITE, cov(glyph_2D(u, v) * SC))
            c = over(c, g, ga)
        rows += bytes((int(c[0]), int(c[1]), int(c[2]), int(min(1.0, a) * 255)))
def chunk(t, d):
    c = struct.pack('>I', len(d)) + t + d
    return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', N, N, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(bytes(rows), 9)) + chunk(b'IEND', b'')
open('scripts/app-icon.png', 'wb').write(png)
print('ok', len(png))
