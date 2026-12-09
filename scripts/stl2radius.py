# Usage: python3 scripts/stl2radius.py <model.stl|.obj> public/shapes/<id>.bin <width>  (needs numpy). Sources: github.com/nasa/NASA-3D-Resources, github.com/sbn-psi/shape-models.
# Binary STL -> radius grid (lon -180..180 west->east, lat 90..-90 north->south), uint16 normalised to max radius. Assumes +z pole, +x prime meridian.
import sys, numpy as np
src, out, W = sys.argv[1], sys.argv[2], int(sys.argv[3]); H = W // 2
AX = sys.argv[4] if len(sys.argv) > 4 else 'xyz'   # axis remap, e.g. 'xz-y' for Blender y-up exports (body x, body y = -obj z, body z = obj y)
if src.lower().endswith('.obj'):
    V, F = [], []
    for ln in open(src):
        if ln.startswith('v '): V.append([float(x) for x in ln.split()[1:4]])
        elif ln.startswith('f '): F.append([int(t.split('/')[0]) for t in ln.split()[1:4]])
    V = np.array(V); F = np.array(F); F = np.where(F < 0, F + len(V), F - 1); v = V[F]; n = len(F)
else:
    d = open(src, 'rb').read(); n = np.frombuffer(d, '<u4', 1, 80)[0]
    rec = np.frombuffer(d, np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]), n, 84)
    v = rec['v'].astype(np.float64)
if AX == 'xz-y': v = np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)
# area-weighted centroid of the surface, then sample points densely over each triangle
c = v.mean(1); area = np.linalg.norm(np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]), axis=1) / 2
ctr = (c * area[:, None]).sum(0) / area.sum(); v = v - ctr
pts = [v[:, 0], v[:, 1], v[:, 2], c - ctr]
for a, b in [(.6, .2), (.2, .6), (.2, .2), (.45, .45), (.45, .1), (.1, .45)]:
    pts.append(v[:, 0] * a + v[:, 1] * b + v[:, 2] * (1 - a - b))
p = np.concatenate(pts); r = np.linalg.norm(p, axis=1)
lon = np.arctan2(p[:, 1], p[:, 0]); lat = np.arcsin(np.clip(p[:, 2] / r, -1, 1))
ix = np.clip(((lon + np.pi) / (2 * np.pi) * W).astype(int), 0, W - 1); iy = np.clip(((np.pi / 2 - lat) / np.pi * H).astype(int), 0, H - 1)
g = np.zeros((H, W)); np.maximum.at(g, (iy, ix), r)
# fill empty cells from neighbours (iterative)
for _ in range(50):
    z = g == 0
    if not z.any(): break
    s = np.zeros_like(g); k = np.zeros_like(g)
    for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
        sh = np.roll(np.roll(g, dy, 0), dx, 1); m = sh > 0; s += sh * m; k += m
    g[z & (k > 0)] = s[z & (k > 0)] / k[z & (k > 0)]
# 3x3 median removes isolated speckles (cells where only an interior sample landed), then light smoothing
gp = np.pad(g, 1, mode='edge'); gp[1:-1, 0] = g[:, -1]; gp[1:-1, -1] = g[:, 0]
g = np.median(np.stack([gp[1 + dy:H + 1 + dy, 1 + dx:W + 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)]), 0)
# light 3x3 smoothing to remove sampling speckle
gp = np.pad(g, 1, mode='edge'); gp[1:-1, 0] = g[:, -1]; gp[1:-1, -1] = g[:, 0]
g = sum(gp[1 + dy:H + 1 + dy, 1 + dx:W + 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9
ext = v.reshape(-1, 3); ext = ext.max(0) - ext.min(0)
print('tris', n, 'extent xyz', ext.round(2), 'rmin/rmax', round(g.min() / g.max(), 3))
q = np.round(g / g.max() * 65535).astype('<u2')
open(out, 'wb').write(b'RGRD' + np.array([W, H], '<u2').tobytes() + q.tobytes())
