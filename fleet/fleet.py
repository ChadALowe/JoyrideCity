import bpy, bmesh, math, json
from pathlib import Path

def lin(c): return c/12.92 if c <= 0.04045 else ((c+0.055)/1.055)**2.4
def hexc(h):
    h = h.lstrip('#'); return tuple(lin(int(h[i:i+2], 16)/255) for i in (0, 2, 4))

bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = {}
def mat(name, hx, emit=False):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*hexc(hx), 1)
    b.inputs["Roughness"].default_value = 0.6
    if emit:
        b.inputs["Emission Color"].default_value = (*hexc(hx), 1)
        b.inputs["Emission Strength"].default_value = 1.5
    MATS[name] = m
    return m

mat('Glass', '#2f5570'); mat('Trim', '#1b1c20'); mat('Chrome', '#c9ced4')
mat('Head', '#fff2b0', True); mat('Tail', '#e01010', True); mat('Blue', '#2a6bff', True)
mat('Amber', '#ffa000', True); mat('White', '#f2f2f0'); mat('Yellow', '#f5c518')
mat('Red', '#cc2a1d'); mat('Grey', '#8a9099'); mat('Tan', '#c9a46a'); mat('Navy', '#1c4fd8')
mat('Flag', '#1d3b8f')

class V:
    def __init__(s, id, paint, accent):
        s.id = id; s.o = []; s.m = {}; s.paint = paint; s.accent = accent
    def mat(s, name):
        if name in ('Paint', 'Accent'):
            k = name+'.'+s.id
            if k not in s.m:
                m = bpy.data.materials.new(k); m.use_nodes = True
                b = m.node_tree.nodes["Principled BSDF"]
                b.inputs["Base Color"].default_value = (*hexc(s.paint if name == 'Paint' else s.accent), 1)
                b.inputs["Roughness"].default_value = 0.5
                s.m[k] = m
            return s.m[k]
        return MATS[name]

def mk(v, verts, faces, m, fix=True):
    me = bpy.data.meshes.new('p'); me.from_pydata(verts, [], faces); me.update()
    if fix:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('p', me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(v.mat(m)); v.o.append(ob)
    return ob

def boxx(v, xa, xb, y0, y1, z0, z1, m):
    vt = [(xa, y0, z0), (xb, y0, z0), (xb, y1, z0), (xa, y1, z0), (xa, y0, z1), (xb, y0, z1), (xb, y1, z1), (xa, y1, z1)]
    fc = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return mk(v, vt, fc, m)

def box(v, y0, y1, z0, z1, W, m, x=0):
    return boxx(v, x-W/2, x+W/2, y0, y1, z0, z1, m)

def prof(v, pts, xa, xb, m):
    n = len(pts)
    vt = [(xa, y, z) for y, z in pts] + [(xb, y, z) for y, z in pts]
    fc = [list(range(n))[::-1], list(range(n, 2*n))] + [(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)]
    return mk(v, vt, fc, m)

def cyl(v, c, r, d, m, axis='x', seg=12, r2=None, rot=None):
    r_ = {'x': (0, math.pi/2, 0), 'y': (math.pi/2, 0, 0), 'z': (0, 0, 0)}[axis] if rot is None else rot
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=d, location=c, rotation=r_)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r, radius2=r2, depth=d, location=c, rotation=r_)
    ob = bpy.context.object; ob.data.materials.append(v.mat(m)); v.o.append(ob)
    return ob

def sl(seg, z):
    (y0, z0), (y1, z1) = seg
    return y0 + (y1-y0)*(z-z0)/(z1-z0)

def finish(v, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in v.o: o.select_set(True)
    bpy.context.view_layer.objects.active = v.o[0]
    bpy.ops.object.join()
    o = bpy.context.object; o.name = name; o.data.name = name
    return o

# ---------- shared parts ----------
def arches(v, axles, W):
    for a in axles:
        for s in (-1, 1):
            cyl(v, (s*(W/2-0.01), a['y'], a['R']*1.03), a['R']*1.1, 0.06, 'Trim', 'x', 14)

def axle(y, R, W, w, steer=0, drive=0):
    return dict(y=y, R=R, x=W/2+0.04-w/2, w=w, steer=steer, drive=drive)

def batten(v, y0, y1, z0, W, m1, m2, rows=2, sq=0.4, h=0.17):
    n = int((y1-y0)/sq)
    for i in range(n):
        for r in range(rows):
            m = m1 if (i+r) % 2 == 0 else m2
            boxx(v, W/2, W/2+0.012, y0+i*sq, y0+(i+1)*sq, z0+r*h, z0+(r+1)*h, m)
            boxx(v, -W/2-0.012, -W/2, y0+i*sq, y0+(i+1)*sq, z0+r*h, z0+(r+1)*h, m)

def lightbar(v, y, z, W):
    box(v, y-0.15, y+0.15, z, z+0.1, W, 'Trim')
    for s in (-1, 1):
        box(v, y-0.14, y+0.14, z+0.1, z+0.25, W*0.42, 'Blue', x=s*W*0.24)

def greenhouse(v, ywb, ywt, yrt, yrb, zb, zk, H, Wg, pil=0.1, rear=True):
    prof(v, [(ywb, zb-0.02), (ywt, H), (yrt, H), (yrb, zk-0.02)], -Wg/2, Wg/2, 'Paint')
    F = ((ywb, zb), (ywt, H)); R = ((yrb, zk), (yrt, H))
    z1 = max(zb, zk)+0.04; z2 = H-0.09
    prof(v, [(sl(F, z1)-pil, z1), (sl(F, z2)-pil, z2), (sl(R, z2)+pil, z2), (sl(R, z1)+pil, z1)], -Wg/2-0.012, Wg/2+0.012, 'Glass')
    za, zt = zb+0.04, H-0.07
    prof(v, [(sl(F, za), za), (sl(F, zt), zt), (sl(F, zt)+0.013, zt+0.007), (sl(F, za)+0.013, za+0.007)], -Wg/2+0.09, Wg/2-0.09, 'Glass')
    if rear:
        za, zt = zk+0.04, H-0.07
        prof(v, [(sl(R, za), za), (sl(R, zt), zt), (sl(R, zt)-0.013, zt+0.007), (sl(R, za)-0.013, za+0.007)], -Wg/2+0.09, Wg/2-0.09, 'Glass')

def car_details(v, P, ywb, zk, mirrors=True):
    L, W, c, zf, zb = P['L'], P['W'], P['c'], P['zf'], P['zb']
    box(v, L/2-0.05, L/2+0.08, c, c+0.2, W+0.04, 'Trim'); box(v, -L/2-0.08, -L/2+0.05, c, c+0.2, W+0.04, 'Trim')
    box(v, L/2-0.03, L/2+0.02, zf-0.22, zf-0.03, W*0.5, 'Trim')
    for s in (-1, 1):
        box(v, L/2-0.05, L/2+0.03, zf-0.2, zf-0.01, 0.34, 'Head', x=s*(W/2-0.3))
        box(v, -L/2-0.03, -L/2+0.05, zk-0.28, zk-0.08, 0.3, 'Tail', x=s*(W/2-0.26))
        if mirrors:
            boxx(v, s*(W/2-0.02) if s > 0 else -(W/2+0.16), (W/2+0.16) if s > 0 else -(W/2-0.02), ywb-0.2, ywb-0.04, zb+0.05, zb+0.2, 'Trim')
    box(v, L/2+0.05, L/2+0.1, c+0.02, c+0.14, 0.5, 'White'); box(v, -L/2-0.1, -L/2-0.05, c+0.05, c+0.17, 0.5, 'Yellow')

def car(v, P):
    L, W, c, zf, zb, zk, H = P['L'], P['W'], P['c'], P['zf'], P['zb'], P['zk'], P['H']
    f = lambda fr: L/2-fr*L
    ywb, ywt, yrt, yrb = f(P['wb']), f(P['at']), f(P['re']), f(P['rb'])
    nose = P.get('nose', 0.3)
    prof(v, [(-L/2, c), (L/2, c), (L/2, zf), (L/2-nose, zb), (-L/2+0.2, zk), (-L/2, zk-0.1)], -W/2, W/2, 'Paint')
    Wg = W-0.16
    greenhouse(v, ywb, ywt, yrt, yrb, zb, zk, H, Wg, P.get('pil', 0.1))
    if P.get('roofacc'): box(v, yrt-0.02, ywt+0.02, H-0.01, H+0.03, Wg+0.02, 'Accent')
    if P.get('flag'):
        s = 0.0
        vt = [(-Wg/2+0.04, yrt+0.03, H+0.032), (Wg/2-0.04, yrt+0.03, H+0.032), (Wg/2-0.04, ywt-0.03, H+0.032), (-Wg/2+0.04, ywt-0.03, H+0.032)]
        ob = mk(v, vt, [(0, 1, 2, 3)], 'Flag', fix=False)
        me = ob.data; uv = me.uv_layers.new(name='UVMap')
        for i, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[i].uv = co
    car_details(v, P, ywb, zk)
    wb = P['wbase']; of = P.get('of', (L-wb)*0.5)
    yf = L/2-of; yr = yf-wb; R = P['R']; w = P.get('w', 0.22)
    ax = [axle(yf, R, W, w, 1, 0), axle(yr, R, W, w, 0, 1)]
    arches(v, ax, W)
    return dict(L=L, W=W, H=H, axles=ax, hull=[[-L/2, L/2, c, zb, W], [yrb, ywb, zb, H, Wg]]), ywb, ywt, yrt, yrb, Wg

def van(v, P):
    L, W, H, c, zf, zbn, nose = P['L'], P['W'], P['H'], P['c'], P['zf'], P['zbn'], P.get('nose', 0.35)
    ywb, ywt = L/2-P['fb'], L/2-P['wt']
    prof(v, [(-L/2, c), (L/2, c), (L/2, zf), (L/2-nose, zbn), (ywb, zbn), (ywt, H), (-L/2, H)], -W/2, W/2, 'Paint')
    F = ((ywb, zbn), (ywt, H))
    za, zt = zbn+0.05, H-0.1
    prof(v, [(sl(F, za), za), (sl(F, zt), zt), (sl(F, zt)+0.013, zt+0.007), (sl(F, za)+0.013, za+0.007)], -W/2+0.1, W/2-0.1, 'Glass')
    ycr = ywb-P.get('cabw', 1.15)
    z1, z2 = zbn+0.12, H-0.15
    prof(v, [(sl(F, z1)-0.08, z1), (sl(F, z2)-0.08, z2), (ycr, z2), (ycr, z1)], -W/2-0.012, W/2+0.012, 'Glass')
    box(v, ycr-0.015, ycr+0.015, c+0.25, z1-0.02, W+0.02, 'Trim')
    box(v, L/2-0.05, L/2+0.08, c, c+0.22, W+0.04, 'Trim'); box(v, -L/2-0.08, -L/2+0.05, c, c+0.22, W+0.04, 'Trim')
    box(v, L/2-0.03, L/2+0.02, zf-0.25, zf-0.03, W*0.5, 'Trim')
    for s in (-1, 1):
        box(v, L/2-0.05, L/2+0.03, zf-0.22, zf-0.02, 0.36, 'Head', x=s*(W/2-0.3))
        box(v, -L/2-0.03, -L/2+0.05, c+0.45, c+0.95, 0.16, 'Tail', x=s*(W/2-0.12))
        boxx(v, s*(W/2-0.02) if s > 0 else -(W/2+0.2), (W/2+0.2) if s > 0 else -(W/2-0.02), ywb-0.1, ywb+0.05, zbn+0.2, zbn+0.55, 'Trim')
    box(v, -L/2-0.012, -L/2+0.01, c+0.3, H-0.15, 0.025, 'Trim')
    box(v, L/2+0.05, L/2+0.1, c+0.02, c+0.14, 0.5, 'White'); box(v, -L/2-0.1, -L/2-0.05, c+0.05, c+0.17, 0.5, 'Yellow')
    wb = P['wbase']; of = P.get('of', (L-wb)*0.45)
    yf = L/2-of; yr = yf-wb; R = P['R']; w = P.get('w', 0.26)
    ax = [axle(yf, R, W, w, 1, 0), axle(yr, R, W, w, 0, 1)]
    arches(v, ax, W)
    return dict(L=L, W=W, H=H, axles=ax, hull=[[-L/2, L/2, c, zbn, W], [-L/2, ywb, zbn, H, W]]), ywb, ycr

def cab(v, yf, yb, z0, zs, Hc, W, mat='Paint', rake=0.25, lights=True):
    prof(v, [(yb, z0), (yf, z0), (yf, zs), (yf-rake, Hc), (yb, Hc)], -W/2, W/2, mat)
    F = ((yf, zs), (yf-rake, Hc)); za, zt = zs+0.08, Hc-0.18
    prof(v, [(sl(F, za), za), (sl(F, zt), zt), (sl(F, zt)+0.013, zt+0.003), (sl(F, za)+0.013, za+0.003)], -W/2+0.18, W/2-0.18, 'Glass')
    boxx(v, -W/2-0.012, W/2+0.012, yb+0.15, yf-0.55, zs+0.1, Hc-0.15, 'Glass')
    box(v, yf-0.02, yf+0.04, z0+0.15, zs-0.1, W-0.5, 'Trim')
    box(v, yf, yf+0.2, z0-0.15, z0+0.3, W+0.04, 'Trim')
    for s in (-1, 1):
        box(v, yf-0.02, yf+0.06, z0+0.35, z0+0.6, 0.4, 'Head', x=s*(W/2-0.3))
        boxx(v, s*(W/2) if s > 0 else -(W/2+0.35), (W/2+0.35) if s > 0 else -(W/2), yf-0.65, yf-0.52, zs+0.05, zs+0.75, 'Trim')
    box(v, yf+0.06, yf+0.11, z0-0.1, z0+0.02, 0.5, 'White')

def chassis(v, y0, y1, z0, z1, W=1.3):
    box(v, y0, y1, z0, z1, W, 'Trim')

def rear_lights(v, yb, z, W):
    for s in (-1, 1): box(v, yb-0.03, yb+0.05, z, z+0.3, 0.22, 'Tail', x=s*(W/2-0.2))
    box(v, yb-0.1, yb-0.05, z-0.2, z-0.08, 0.5, 'Yellow')

# ======================= builders =======================
def b_mini(v):
    P = dict(L=3.05, W=1.4, R=0.25, c=0.17, zf=0.5, zb=0.68, zk=0.68, H=1.33, wb=0.22, at=0.34, re=0.79, rb=0.89, wbase=2.0, of=0.5, nose=0.2, w=0.18, roofacc=1, flag=1)
    s, *_ = car(v, P); return dict(s, mass=200, power=0.8, vmax=24)

def b_hatch(v):
    P = dict(L=3.95, W=1.72, R=0.3, c=0.21, zf=0.55, zb=0.82, zk=0.84, H=1.48, wb=0.25, at=0.41, re=0.8, rb=0.94, wbase=2.5, of=0.72)
    s, *_ = car(v, P); return dict(s, mass=260, power=0.85, vmax=28)

def b_saloon(v):
    P = dict(L=4.8, W=1.85, R=0.33, c=0.24, zf=0.6, zb=0.86, zk=0.9, H=1.43, wb=0.27, at=0.43, re=0.66, rb=0.77, wbase=2.9, of=0.9)
    s, *_ = car(v, P); return dict(s, mass=330, power=1.0, vmax=32)

def b_estate(v):
    P = dict(L=4.7, W=1.82, R=0.33, c=0.24, zf=0.6, zb=0.86, zk=0.88, H=1.5, wb=0.26, at=0.4, re=0.93, rb=0.975, wbase=2.8, of=0.9)
    s, ywb, ywt, yrt, yrb, Wg = car(v, P)
    for sd in (-1, 1): box(v, yrt, ywt, P['H']+0.02, P['H']+0.07, 0.05, 'Trim', x=sd*(Wg/2-0.08))
    return dict(s, mass=340, power=0.9, vmax=30)

def b_sports(v):
    P = dict(L=4.5, W=1.85, R=0.33, c=0.2, zf=0.5, zb=0.72, zk=0.78, H=1.2, wb=0.4, at=0.52, re=0.68, rb=0.8, wbase=2.7, of=0.85, nose=0.5, pil=0.14)
    s, *_ = car(v, P)
    box(v, -L_ if False else -2.25, -2.0, 0.78, 0.84, 1.2, 'Paint')
    return dict(s, mass=300, power=1.25, vmax=40)

def car_from_sections(v, sections, clearance, cabin, wheelbase, radius, tyre, awd=False):
    # Cross-sections run from rear to front with chamfered shoulders and sills.
    verts = []
    for y, half_width, top in sections:
        ring = [(0.88, clearance), (1, clearance+0.12), (1, top-0.08), (0.85, top)]
        verts.extend((x*half_width, y, z) for x, z in ring)
        verts.extend((-x*half_width, y, z) for x, z in reversed(ring))
    last = len(verts)-8
    faces = [tuple(reversed(range(8))), tuple(range(last, last+8))]
    for start in range(0, last, 8):
        for i in range(8):
            a, b = start+i, start+(i+1)%8
            faces.append((a, b, b+8, a+8))
    mk(v, verts, faces, 'Paint')

    ywb, ywt, yrt, yrb, deck, height, cabin_width = cabin
    greenhouse(v, ywb, ywt, yrt, yrb, deck, deck, height, cabin_width)
    width = 2*max(section[1] for section in sections)
    rear, front = sections[0][0], sections[-1][0]
    axles = [axle(wheelbase/2, radius, width, tyre, steer=1, drive=int(awd)),
             axle(-wheelbase/2, radius, width, tyre, drive=1)]
    arches(v, axles, width)
    for side in (-1, 1):
        box(v, ywb-0.22, ywb-0.07, deck+0.045, deck+0.14, 0.22, 'Trim', x=side*(cabin_width/2+0.06))
    box(v, front-0.015, front+0.045, clearance+0.08, clearance+0.19, 0.34, 'White')
    box(v, rear-0.045, rear+0.015, clearance+0.09, clearance+0.20, 0.34, 'Yellow')
    return dict(L=front-rear, W=width, H=height, axles=axles,
                hull=[[rear, front, clearance, deck, width],
                      [yrb, ywb, deck, height, cabin_width]])

def b_kestrel(v):
    # Low wedge, raised pop-up lamps and a broad rear light bar.
    sections = [(-2.14, 0.75, 0.68), (-1.39, 0.87, 0.76), (-1.05, 0.84, 0.76),
                (0.61, 0.83, 0.76), (1.28, 0.87, 0.64), (2.14, 0.73, 0.48)]
    spec = car_from_sections(v, sections, 0.17, (0.60, 0.03, -0.47, -1.35, 0.76, 1.15, 1.43),
                       2.57, 0.30, 0.235)
    box(v, 2.03, 2.16, 0.20, 0.255, 1.42, 'Accent')
    box(v, 2.10, 2.15, 0.27, 0.36, 0.93, 'Trim')
    for side in (-1, 1):
        x = side*0.53
        prof(v, [(1.50, 0.57), (1.89, 0.49), (1.89, 0.69), (1.77, 0.70)],
             x-0.145, x+0.145, 'Paint')
        box(v, 1.89, 1.914, 0.564, 0.668, 0.244, 'Head', x=x)
    box(v, -2.16, -2.12, 0.46, 0.63, 1.27, 'Trim')
    for side in (-1, 1):
        box(v, -2.179, -2.15, 0.49, 0.60, 0.52, 'Tail', x=side*0.35)
    box(v, -2.16, -1.94, 0.69, 0.75, 1.42, 'Accent')
    return dict(spec, mass=275, power=1.36, vmax=42)

def b_tsukimi(v):
    # Rounded fastback with large rear haunches and a pedestal wing.
    sections = [(-2.23, 0.78, 0.69), (-1.76, 0.95, 0.77), (-1.25, 0.96, 0.81),
                (-0.68, 0.91, 0.81), (0.62, 0.86, 0.81), (1.32, 0.94, 0.71),
                (1.87, 0.88, 0.63), (2.23, 0.73, 0.52)]
    spec = car_from_sections(v, sections, 0.18, (0.61, 0.01, -0.60, -1.42, 0.81, 1.23, 1.50),
                       2.66, 0.32, 0.28)
    box(v, 2.16, 2.245, 0.28, 0.42, 0.92, 'Trim')
    for side in (-1, 1):
        x = side*0.57
        prof(v, [(1.76, 0.625), (2.235, 0.49), (2.24, 0.55), (1.91, 0.661)],
             x-0.15, x+0.15, 'Head')
        box(v, -2.08, -1.88, 0.70, 0.97, 0.085, 'Paint', x=x)
        box(v, -2.245, -2.219, 0.44, 0.63, 0.45, 'Trim', x=side*0.48)
        for offset in (-0.10, 0.10):
            cyl(v, (side*0.48+offset, -2.253, 0.535), 0.071, 0.035, 'Tail', 'y', 10)
    box(v, -2.20, -1.82, 0.96, 1.04, 1.66, 'Accent')
    return dict(spec, mass=335, power=1.70, vmax=49)

def b_aokaze(v):
    # Squared-off all-wheel-drive coupe with a vented bonnet.
    sections = [(-2.25, 0.83, 0.77), (-1.39, 0.92, 0.84), (-1.05, 0.90, 0.85),
                (0.76, 0.88, 0.85), (1.38, 0.91, 0.78), (2.25, 0.83, 0.68)]
    spec = car_from_sections(v, sections, 0.21, (0.75, 0.18, -0.74, -1.37, 0.85, 1.36, 1.57),
                       2.76, 0.33, 0.26, awd=True)
    box(v, 2.235, 2.265, 0.49, 0.629, 1.48, 'Trim')
    box(v, 2.20, 2.29, 0.21, 0.265, 1.58, 'Accent')
    box(v, 2.235, 2.27, 0.34, 0.468, 0.84, 'Trim')
    for side in (-1, 1):
        x = side*0.57
        box(v, 2.26, 2.283, 0.515, 0.615, 0.31, 'Head', x=x)
        box(v, 2.26, 2.283, 0.52, 0.61, 0.075, 'Amber', x=side*0.755)
        for y in (1.00, 1.14, 1.28):
            z = 0.85-(y-0.76)*(0.07/0.62)
            prof(v, [(y, z-0.03), (y+0.08, z-0.03), (y+0.08, z+0.005), (y, z+0.014)],
                 side*0.31-0.13, side*0.31+0.13, 'Trim')
        box(v, -2.272, -2.238, 0.54, 0.69, 0.48, 'Tail', x=x)
        box(v, -2.287, -2.26, 0.55, 0.60, 0.12, 'White', x=side*0.43)
    box(v, -2.20, -1.93, 0.77, 0.85, 1.54, 'Accent')
    return dict(spec, mass=360, power=1.52, vmax=45)

def b_fellrunner(v):
    sections = [(-2.02, 0.83, 0.99), (-1.31, 0.92, 1.04), (-0.85, 0.87, 1.04),
                (0.91, 0.86, 1.04), (1.28, 0.91, 0.96), (2.02, 0.77, 0.79)]
    spec = car_from_sections(v, sections, 0.35, (0.90, 0.28, -1.44, -1.93, 1.02, 1.61, 1.52),
                             2.59, 0.37, 0.26, awd=True)
    box(v, 1.99, 2.07, 0.40, 0.63, 1.50, 'Trim')
    box(v, 2.04, 2.08, 0.64, 0.76, 1.41, 'Trim')
    for side in (-1, 1):
        box(v, 2.075, 2.102, 0.65, 0.75, 0.32, 'Head', x=side*0.51)
        cyl(v, (side*0.25, 2.11, 0.75), 0.11, 0.11, 'Trim', 'y')
        cyl(v, (side*0.25, 2.17, 0.75), 0.085, 0.025, 'Head', 'y')
        box(v, -2.06, -2.007, 0.70, 0.94, 0.21, 'Tail', x=side*0.66)
        for y in (-1.31, 1.28):
            box(v, y-0.40, y-0.34, 0.23, 0.55, 0.24, 'Accent', x=side*0.81)
        box(v, -0.82, 0.81, 0.45, 0.55, 0.045, 'Accent', x=side*0.862)
    box(v, -2.02, -1.52, 1.52, 1.60, 1.58, 'Accent')
    box(v, -0.51, -0.12, 1.605, 1.68, 0.39, 'Accent')
    return dict(spec, H=1.68, mass=310, power=1.45, vmax=39, suspensionTravel=0.48, steeringResponse=13)

def b_komame(v):
    # Cab-forward kei truck with a shallow, open load bed.
    length, width, height = 3.30, 1.43, 1.76
    rear, front, cab_back = -length/2, length/2, 0.24
    box(v, rear, cab_back, 0.24, 0.52, width, 'Paint')
    box(v, rear+0.07, cab_back, 0.52, 0.57, width-0.15, 'Trim')
    for side in (-1, 1):
        box(v, rear, cab_back, 0.52, 0.82, 0.075, 'Paint', x=side*(width/2-0.038))
        box(v, rear-0.033, rear+0.02, 0.35, 0.47, 0.20, 'Tail', x=side*0.52)
    box(v, rear, rear+0.09, 0.52, 0.82, width, 'Paint')
    box(v, rear-0.052, rear+0.012, 0.34, 0.47, 0.33, 'Yellow')
    for x in (-0.43, -0.22, 0, 0.22, 0.43):
        box(v, rear+0.12, cab_back-0.02, 0.56, 0.58, 0.045, 'Grey', x=x)

    prof(v, [(cab_back, 0.22), (front, 0.22), (front, 1.17),
             (front-0.21, height), (cab_back, height)], -width/2, width/2, 'Paint')
    windshield = ((front, 1.17), (front-0.21, height))
    lower, upper = 1.23, 1.65
    prof(v, [(sl(windshield, lower), lower), (sl(windshield, upper), upper),
             (sl(windshield, upper)+0.016, upper), (sl(windshield, lower)+0.016, lower)],
         -0.56, 0.56, 'Glass')
    prof(v, [(0.36, lower), (1.48, lower), (1.34, upper), (0.36, upper)],
         -width/2-0.012, width/2+0.012, 'Glass')
    box(v, cab_back-0.02, cab_back+0.01, 1.26, 1.62, 0.75, 'Glass')
    box(v, front-0.06, front+0.06, 0.27, 0.42, width+0.04, 'Accent')
    box(v, front-0.02, front+0.03, 0.57, 0.72, 0.66, 'Trim')
    box(v, front+0.06, front+0.082, 0.29, 0.40, 0.33, 'White')
    for side in (-1, 1):
        box(v, front-0.015, front+0.035, 0.74, 0.91, 0.24, 'Head', x=side*0.51)
        box(v, front-0.015, front+0.035, 0.66, 0.73, 0.20, 'Amber', x=side*0.51)
        box(v, 1.22, 1.38, 1.30, 1.43, 0.16, 'Trim', x=side*(width/2+0.06))
    axles = [axle(1.04, 0.245, width, 0.15, steer=1), axle(-0.88, 0.245, width, 0.15, drive=1)]
    arches(v, axles, width)
    return dict(L=length, W=width, H=height, axles=axles, mass=215, power=0.59, vmax=22,
                hull=[[rear, cab_back, 0.24, 0.82, width], [cab_back, front, 0.22, height, width]])

def b_ironwood(v):
    sections = [(-2.47, 0.91, 0.77), (-1.55, 0.99, 0.87), (-1.18, 0.96, 0.86),
                (0.50, 0.92, 0.86), (1.53, 0.97, 0.84), (2.47, 0.89, 0.74)]
    spec = car_from_sections(v, sections, 0.23, (0.49, -0.13, -0.70, -1.52, 0.86, 1.30, 1.60),
                             2.95, 0.34, 0.28)
    box(v, 2.455, 2.501, 0.39, 0.46, 1.78, 'Chrome')
    box(v, 2.458, 2.501, 0.51, 0.70, 1.64, 'Trim')
    box(v, -2.502, -2.455, 0.38, 0.45, 1.79, 'Chrome')
    box(v, -2.495, -2.456, 0.54, 0.72, 1.55, 'Trim')
    prof(v, [(0.83, 0.84), (1.76, 0.81), (1.76, 0.99), (1.36, 1.01)],
         -0.26, 0.26, 'Accent')
    box(v, 1.755, 1.78, 0.862, 0.954, 0.44, 'Trim')
    for side in (-1, 1):
        for offset in (-0.107, 0.107):
            cyl(v, (side*0.58+offset, 2.504, 0.606), 0.075, 0.04, 'Head', 'y')
        box(v, -2.523, -2.487, 0.56, 0.69, 0.49, 'Tail', x=side*0.48)
        cyl(v, (side*0.70, -2.495, 0.28), 0.057, 0.10, 'Chrome', 'y')
    return dict(spec, mass=405, power=1.84, vmax=46, rearGrip=1.65, engine='v8')

def b_peregrine(v):
    sections = [(-2.29, 0.87, 0.65), (-1.78, 0.99, 0.73), (-1.17, 1.01, 0.79),
                (-0.57, 0.92, 0.75), (0.72, 0.91, 0.70), (1.36, 0.99, 0.63),
                (1.84, 0.89, 0.52), (2.29, 0.71, 0.40)]
    spec = car_from_sections(v, sections, 0.15, (0.69, 0.02, -0.61, -1.11, 0.70, 1.10, 1.49),
                             2.70, 0.33, 0.29)
    box(v, 2.15, 2.31, 0.18, 0.23, 1.41, 'Trim')
    box(v, -2.31, -2.12, 0.16, 0.31, 1.40, 'Trim')
    box(v, -2.29, -2.17, 0.64, 0.72, 1.60, 'Accent')
    for side in (-1, 1):
        x = side*0.57
        prof(v, [(1.48, 0.60), (2.03, 0.45), (2.04, 0.49), (1.51, 0.622)],
             x-0.15, x+0.15, 'Head')
        intake = [(-1.06, 0.38), (-0.52, 0.39), (-0.93, 0.66), (-1.12, 0.66)]
        prof(v, intake, min(side*0.88, side*1.013), max(side*0.88, side*1.013), 'Trim')
        box(v, -2.318, -2.278, 0.52, 0.59, 0.52, 'Tail', x=side*0.58)
        box(v, -1.24, -0.37, 0.25, 0.32, 0.11, 'Accent', x=side*0.93)
    # Louvres over the engine behind the cockpit.
    for y in (-1.68, -1.54, -1.40, -1.26):
        z = 0.73 + (y+1.78)*(0.06/0.61)
        box(v, y, y+0.07, z, z+0.029, 0.94, 'Trim')
    return dict(spec, mass=300, power=1.97, vmax=54, frontGrip=3.05, rearGrip=2.60, steeringResponse=14)

def loft(v, rings, material):
    """Join successive cross sections into a closed shell."""
    size = len(rings[0])
    vertices = [point for ring in rings for point in ring]
    last = len(vertices) - size
    faces = [tuple(reversed(range(size))), tuple(range(last, last + size))]
    for start in range(0, last, size):
        for i in range(size):
            a, b = start + i, start + (i + 1) % size
            faces.append((a, b, b + size, a + size))
    return mk(v, vertices, faces, material)


def section_at(sections, y):
    for a, b in zip(sections, sections[1:]):
        if y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return tuple(p + (q - p) * t for p, q in zip(a[1:], b[1:]))
    return sections[-1][1:]


def sections_between(sections, start, end):
    return [start, *(row[0] for row in sections if start < row[0] < end), end]


def skin(v, points, offset, material):
    """A thin solid for trim and glazing laid over the body surfaces."""
    n = len(points)
    back = [tuple(p - d for p, d in zip(point, offset)) for point in points]
    faces = [tuple(range(n)), tuple(reversed(range(n, n * 2)))]
    faces.extend((i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n))
    mk(v, points + back, faces, material)


def fascia(v, y, outline, material):
    skin(v, [(x, y, z) for x, z in outline], (0, math.copysign(0.025, y), 0), material)


def mirror_fascia(v, y, outline, material):
    for side in (-1, 1):
        fascia(v, y, [(side * x, z) for x, z in outline], material)


def family_body(v, body, sill, width, wheel_y, radius, tyre, trim_width, awd=False):
    """Shape the sill around the actual wheel openings, with trim following the edge."""
    axles = [axle(wheel_y[0], radius, width, tyre, steer=1, drive=1),
             axle(wheel_y[1], radius, width, tyre, drive=int(awd))]
    opening = radius + 0.045
    # The sill is below the hub, so the semicircular opening ends with
    # short vertical edges that meet the sill.
    samples = {row[0] for row in body}
    for center in wheel_y:
        samples.update(center + opening * math.sin(math.pi * step / 16) for step in range(-8, 9))
        samples.update((center - opening - 0.008, center + opening + 0.008))

    def edge(y):
        for center in wheel_y:
            distance = abs(y - center)
            if distance <= opening + 1e-8:
                return max(sill, radius + math.sqrt(max(0, opening**2 - distance**2)))
        return sill

    rings = []
    for y in sorted(samples):
        half, shoulder = section_at(body, y)
        bottom = edge(y)
        outer = min(bottom + 0.024, shoulder - 0.125)
        right = [(half * 0.92, y, bottom), (half, y, outer),
                 (half, y, shoulder - 0.083), (half * 0.90, y, shoulder),
                 (half * 0.66, y, shoulder + 0.022)]
        rings.append([(-x, y, z) for x, y, z in reversed(right)] + right)
    loft(v, rings, 'Paint')

    if trim_width:
        for side in (-1, 1):
            for a, b in zip(rings, rings[1:]):
                a_edge, b_edge = a[6], b[6]
                points = []
                for x, y, z in (a_edge, b_edge):
                    points.append((side * (x + 0.006), y, z))
                for ring in (b, a):
                    x, y, z = ring[6]
                    points.append((side * (x + 0.006), y, min(z + trim_width, ring[7][2])))
                skin(v, points, (side * 0.012, 0, 0), 'Trim')

    underbody_width = width * 0.66
    box(v, body[0][0] + 0.22, body[-1][0] - 0.22, sill - 0.025, sill + 0.13, underbody_width, 'Trim')
    return axles


def family_cabin(v, sections, side_windows, rear_window, front_window, roof='Paint'):
    # Rows describe the belt and the roof separately so the glass tapers inwards.
    def outline(y):
        lower, belt, upper, top = section_at(sections, y)
        return [(-lower, y, belt), (-upper, y, top - 0.036), (-upper * 0.82, y, top),
                (upper * 0.82, y, top), (upper, y, top - 0.036), (lower, y, belt)]

    cabin_rings = [outline(row[0]) for row in sections]
    shell = loft(v, cabin_rings, 'Paint')
    if roof != 'Paint':
        shell.data.materials.append(v.mat(roof))
        for face in shell.data.polygons:
            if all(abs(shell.data.vertices[i].co.x) <= section_at(
                    sections, shell.data.vertices[i].co.y)[2] * 0.83 for i in face.vertices):
                face.material_index = 1

    for side in (-1, 1):
        def point(y, fraction):
            lower, belt, upper, crown = section_at(sections, y)
            return (side * (lower + (upper - lower) * fraction + 0.024), y,
                    belt + (crown - 0.036 - belt) * fraction)

        for start, end, bottom, top in side_windows:
            stations = sections_between(sections, start, end)
            for a, b in zip(stations, stations[1:]):
                skin(v, [point(a, bottom), point(b, bottom), point(b, top), point(a, top)],
                     (side * 0.032, 0, 0), 'Glass')

    def screen_edges(y):
        _, _, upper, top = section_at(sections, y)
        return [(-upper * 0.91, y, top - 0.005), (-upper * 0.80, y, top + 0.012),
                (upper * 0.80, y, top + 0.012), (upper * 0.91, y, top - 0.005)]

    for start, end in (rear_window, front_window):
        stations = sections_between(sections, start, end)
        for a, b in zip(stations, stations[1:]):
            left, right = screen_edges(a), screen_edges(b)
            for i in range(3):
                skin(v, [left[i], right[i], right[i + 1], left[i + 1]], (0, 0, 0.022), 'Glass')


def family_side_trim(v, body, handles, mirror, rubbing_strip=None):
    for side in (-1, 1):
        for y in handles:
            half, shoulder = section_at(body, y)
            box(v, y - 0.075, y + 0.075, shoulder - 0.17, shoulder - 0.129,
                0.028, 'Chrome', x=side * half)
        y, z = mirror
        half, _ = section_at(body, y)
        box(v, y - 0.09, y + 0.068, z - 0.085, z, 0.19, 'Trim', x=side * (half + 0.035))
        box(v, y - 0.077, y + 0.057, z - 0.026, z + 0.025, 0.176, 'Paint', x=side * (half + 0.035))
        if rubbing_strip:
            start, end, z = rubbing_strip
            a, _ = section_at(body, start)
            b, _ = section_at(body, end)
            skin(v, [(side * (a + 0.012), start, z), (side * (b + 0.012), end, z),
                     (side * (b + 0.012), end, z + 0.066), (side * (a + 0.012), start, z + 0.066)],
                 (side * 0.022, 0, 0), 'Accent')


def family_spec(body, cabin, axles, width, height, sill, mass, power, vmax):
    rear, front = body[0][0], body[-1][0]
    belt = min(row[2] for row in cabin)
    return dict(L=front-rear, W=width, H=height, axles=axles, mass=mass, power=power, vmax=vmax,
                hull=[[rear, front, sill, belt, width],
                      [cabin[0][0], cabin[-1][0], belt, height, max(row[1] for row in cabin)*2]])


def b_auditt(v):
    # 8N Coupé. The belt stays nearly level between two pronounced fender arches.
    length, width, height = 4.041, 1.764, 1.346
    rear, front = -length / 2, length / 2
    front_axle, rear_axle, radius, sill = 1.197, -1.231, .321, .195
    axles = [axle(front_axle, radius, width - .10, .225, steer=1, drive=1),
             axle(rear_axle, radius, width - .10, .225, drive=1)]
    body = [(rear, .775, .780), (-1.90, .818, .844), (-1.63, .858, .876),
            (-1.23, .866, .885), (-.79, .851, .873), (.56, .851, .849),
            (1.20, .867, .841), (1.58, .856, .816), (1.86, .818, .775),
            (front, .766, .704)]
    stations = {row[0] for row in body}
    arch_stations = set()
    for center in (rear_axle, front_axle):
        for step in range(13):
            angle = math.pi * step / 12
            y = center - .36 * math.cos(angle)
            arch_stations.add(y)
        stations.update((center - .361, center + .361))
    stations.update(arch_stations)

    rings = []
    for y in sorted(stations):
        half, belt = section_at(body, y)
        arch_distance = min(abs(y - center) for center in (rear_axle, front_axle))
        in_arch = arch_distance <= .36 + 1e-8
        edge = radius + math.sqrt(max(0, .36**2 - arch_distance**2)) if in_arch else sill
        flare = .015 if in_arch else 0
        # Sweep bumper corners back into the sides, and round the fender shoulders.
        sweep = math.copysign(.19 * (abs(y) / front)**7, y)
        side = [(half*.92, edge, .93), (half+flare, edge+.016, 1),
                (half+flare, max(edge+.028, belt-.14), 1),
                (half*.965, belt-.055, .95), (half*.84, belt, .71),
                (half*.58, belt+.016, .34), (0, belt+.024, 0)]
        half_ring = [(x, y-sweep*curve, z) for x, z, curve in side]
        rings.append([(-x, yy, z) for x, yy, z in half_ring[:-1]] + half_ring[::-1])
    loft(v, rings, 'Paint')
    box(v, -1.73, 1.72, sill, .25, 1.17, 'Trim')

    # Each station runs from the rear hatch to the foot of the windscreen.
    # Dedicated glazing faces keep the curved glass flush with the roof.
    cabin = [(-1.69, .65, .861, .56, .892), (-1.51, .70, .871, .55, 1.014),
             (-1.28, .72, .875, .54, 1.142), (-.97, .727, .870, .535, 1.251),
             (-.65, .729, .860, .53, 1.319), (-.27, .726, .853, .528, height),
             (.09, .720, .847, .53, 1.337), (.39, .711, .844, .534, 1.295),
             (.66, .701, .843, .54, 1.206), (.90, .685, .840, .55, 1.073),
             (1.14, .66, .833, .57, .908), (1.23, .643, .830, .57, .860)]
    roof_rings = []
    for i, (y, base, belt, crown, top) in enumerate(cabin):
        # Pull the window corners into the A- and C-pillars.
        lower = .09 if 2 < i < 9 else .19
        upper = .89 if 2 < i < 9 else .69
        def glass_edge(t):
            return (base + (crown - base)*t + .026*math.sin(math.pi*t),
                    y, belt + (top-.045-belt)*t)
        half_ring = [(base, y, belt), glass_edge(lower), glass_edge(upper),
                     (crown, y, top-.045), (crown*.81, y, top-.009), (0, y, top)]
        roof_rings.append([(-x, yy, z) for x, yy, z in half_ring[:-1]] + half_ring[::-1])
    roof = loft(v, roof_rings, 'Paint')
    roof.data.materials.append(v.mat('Glass'))
    for segment in range(len(cabin)-1):
        if 2 <= segment <= 8:
            for band in (1, 8):
                roof.data.polygons[2 + segment*11 + band].material_index = 1
        if 0 < segment < 4 or 7 <= segment < 11:
            for band in (3, 4, 5, 6):
                roof.data.polygons[2 + segment*11 + band].material_index = 1
    family_side_trim(v, body, (-.55,), (.91, .97))
    for side in (-1, 1):
        box(v, .85, .97, .854, .94, .16, 'Trim', x=side*.78)
        a, b = roof_rings[3], roof_rings[4]
        lo, hi = (1, 2) if side < 0 else (9, 8)
        points = []
        for index, fraction in ((lo,.83), (lo,.95), (hi,.70), (hi,.58)):
            point = tuple(x+(y-x)*fraction for x,y in zip(a[index], b[index]))
            points.append((point[0]+side*.005, *point[1:]))
        skin(v, points, (side*.01, 0, 0), 'Trim')

    # The horizontal grille and separate lower intakes define the early 8N nose.
    fascia(v, front+.014, [(-.40,.687), (-.365,.753), (.365,.753), (.40,.687),
                           (.346,.554), (-.346,.554)], 'Chrome')
    fascia(v, front+.022, [(-.377,.684), (-.35,.735), (.35,.735), (.377,.684),
                           (.331,.574), (-.331,.574)], 'Trim')
    for z in (.602, .633, .664, .695):
        box(v, front+.019, front+.029, z, z+.009, .66, 'Grey')
    for x in (-.081, -.027, .027, .081):
        bpy.ops.mesh.primitive_torus_add(major_segments=12, minor_segments=4,
                                        location=(x, front+.039, .669), rotation=(math.pi/2, 0, 0),
                                        major_radius=.036, minor_radius=.0045)
        badge = bpy.context.object
        badge.data.materials.append(v.mat('Chrome'))
        v.o.append(badge)
    box(v, front, front+.021, .423, .511, .43, 'White')
    box(v, front-.003, front+.014, .245, .367, .66, 'Trim')
    box(v, rear-.023, rear+.001, .482, .585, .46, 'Yellow')

    for side in (-1, 1):
        def lamp(points, material, direction):
            skin(v, [(side*x, y, z) for x, y, z in points], (0, direction*.026, .014), material)
        lamp([(.412,2.031,.717), (.63,1.992,.671), (.776,1.835,.706),
              (.741,1.793,.796), (.57,1.864,.814), (.442,1.963,.769)], 'Glass', 1)
        lamp([(.442,2.035,.716), (.55,2.015,.694), (.603,1.961,.759),
              (.493,1.986,.775)], 'White', 1)
        lamp([(.576,2.01,.689), (.635,1.99,.68), (.708,1.919,.704),
              (.65,1.942,.713)], 'Amber', 1)
        lamp([(.385,-2.036,.667), (.555,-2.023,.648), (.764,-1.894,.665),
              (.80,-1.821,.753), (.671,-1.920,.807), (.427,-2.026,.776)], 'Tail', -1)
        lamp([(.415,-2.044,.686), (.556,-2.031,.670), (.685,-1.963,.683),
              (.573,-2.027,.698)], 'Grey', -1)
        lamp([(.385,1.989,.273), (.63,1.910,.267), (.73,1.858,.326),
              (.634,1.925,.372), (.398,1.992,.365)], 'Trim', 1)
        cyl(v, (side*.52, rear+.107, .242), .059, .16, 'Chrome', 'y', 16)
        cyl(v, (side*.52, rear+.024, .242), .044, .009, 'Trim', 'y', 16)

    # The recall spoiler is a short integrated lip across the tail.
    spoiler = [(-1.979, .60, .817), (-1.944, .655, .908),
               (-1.855, .669, .907), (-1.755, .66, .842)]
    loft(v, [[(-w,y,z-.035), (w,y,z-.035), (w,y,z), (-w,y,z)]
             for y,w,z in spoiler], 'Paint')
    cap_rotation = (0, math.radians(26), 0)
    cyl(v, (.749,-1.45,.887), .101, .018, 'Trim', seg=24, rot=cap_rotation)
    cyl(v, (.755,-1.45,.899), .089, .012, 'Chrome', seg=24, rot=cap_rotation)
    cyl(v, (.760,-1.45,.908), .066, .007, 'Grey', seg=24, rot=cap_rotation)
    return dict(L=length, W=width, H=height, axles=axles, mass=350, power=1.52, vmax=43,
                hull=[[rear+.04, front-.04, sill, .85, width-.065],
                      [-1.47, .99, .85, height, 1.34]])


def b_qashqai(v):
    # J12 at launch: short overhangs, rising belt, dark roof and angular V-motion nose.
    width, height, sill = 1.835, 1.625, 0.235
    body = [(-2.2125, 0.76, 0.91), (-2.05, 0.85, 1.03), (-1.55, 0.915, 1.075),
            (-0.90, 0.9175, 1.035), (0.50, 0.897, 0.975), (1.35, 0.9175, 0.96),
            (1.91, 0.867, 0.925), (2.2125, 0.72, 0.855)]
    cabin = [(-2.05, 0.78, 1.03, 0.73, 1.095), (-1.78, 0.80, 1.055, 0.67, 1.43),
             (-1.53, 0.79, 1.075, 0.65, 1.55), (-0.94, 0.79, 1.037, 0.67, 1.607),
             (-0.27, 0.78, 1.01, 0.67, height), (0.34, 0.78, 0.985, 0.66, 1.59),
             (0.63, 0.78, 0.97, 0.67, 1.43), (1.15, 0.79, 0.967, 0.745, 0.995)]
    axles = family_body(v, body, sill, width, (1.31, -1.355), 0.355, 0.225, 0.065)
    family_cabin(v, cabin, [(-1.72, -1.21, 0.16, 0.84), (-1.16, -0.365, 0.13, 0.88),
                            (-0.30, 0.94, 0.12, 0.87)], (-1.99, -1.62), (0.385, 1.095), 'Accent')
    family_side_trim(v, body, (-0.28, -1.12), (0.77, 1.105))
    front, rear = body[-1][0], body[0][0]
    fascia(v, front + 0.012, [(-0.57, .835), (-0.36, .50), (0.36, .50), (0.57, .835)], 'Chrome')
    fascia(v, front + 0.021, [(-0.52, .831), (-0.32, .545), (0.32, .545), (0.52, .831)], 'Trim')
    cyl(v, (0, front + 0.031, .733), .062, .024, 'Chrome', 'y', 12)
    box(v, front, front + 0.035, .303, .43, 1.13, 'Trim')
    box(v, front + 0.03, front + 0.051, .431, .524, .46, 'White')
    mirror_fascia(v, front + 0.017, [(.48, .81), (.728, .854), (.715, .755), (.545, .688)], 'Trim')
    mirror_fascia(v, front + 0.029, [(.51, .801), (.711, .835), (.707, .801), (.538, .762)], 'White')
    mirror_fascia(v, front + 0.029, [(.55, .754), (.70, .785), (.695, .74), (.567, .706)], 'Head')
    mirror_fascia(v, rear - 0.012, [(.35, .865), (.73, .913), (.74, .827), (.56, .819)], 'Tail')
    for side in (-1, 1):
        skin(v, [(side*.674, front+.020, .823), (side*.717, front+.013, .842),
                 (side*.859, 1.905, .897), (side*.819, 1.892, .922),
                 (side*.718, 2.091, .907)], (0, .015, .03), 'White')
        skin(v, [(side*.71, rear-.010, .91), (side*.82, -2.105, .964),
                 (side*.877, -1.95, .969), (side*.849, -2.018, .894), (side*.72, rear-.010, .826)],
             (0, -.023, 0), 'Tail')
    box(v, -1.89, -1.69, 1.423, 1.472, 1.30, 'Accent')
    box(v, rear - .026, rear, .53, .63, .46, 'Yellow')
    box(v, rear - .024, rear, .29, .41, 1.29, 'Trim')
    return family_spec(body, cabin, axles, width, height, sill, 355, 1.17, 34)


def b_picasso(v):
    # Facelift Xsara Picasso: high oval roof with a continuous bonnet-to-screen curve.
    width, height, sill = 1.75, 1.64, 0.205
    body = [(-2.14, 0.69, 0.84), (-2.00, 0.79, 0.90), (-1.63, 0.855, 0.935),
            (-1.12, 0.875, 0.92), (0.30, 0.875, 0.885), (1.33, 0.845, 0.84),
            (1.82, 0.776, 0.775), (2.02, 0.711, 0.695), (2.14, 0.65, 0.64)]
    cabin = [(-2.07, 0.66, 0.875, 0.64, .94), (-1.90, 0.73, 0.915, 0.64, 1.19),
             (-1.63, 0.77, 0.935, 0.65, 1.435), (-1.24, 0.78, 0.923, 0.674, 1.565),
             (-0.74, 0.785, 0.916, 0.69, 1.628), (-0.23, 0.785, 0.902, 0.69, height),
             (0.29, 0.78, 0.886, 0.671, 1.592), (0.68, 0.775, 0.87, 0.664, 1.487),
             (1.01, 0.765, 0.855, 0.674, 1.30), (1.47, 0.74, 0.824, 0.688, 1.00),
             (1.72, 0.70, 0.793, 0.688, .821)]
    axles = family_body(v, body, sill, width, (1.27, -1.49), 0.312, 0.195, 0)
    family_cabin(v, cabin, [(-1.70, -1.21, 0.14, 0.85), (-1.15, -0.32, 0.12, 0.89),
                            (-0.255, 0.76, 0.12, 0.89), (0.82, 1.36, 0.13, 0.84)],
                 (-2.02, -1.56), (0.66, 1.62))
    family_side_trim(v, body, (-0.24, -1.11), (0.78, 1.005), (-1.02, 0.97, 0.495))
    front, rear = body[-1][0], body[0][0]
    box(v, front, front + .021, .31, .41, 1.08, 'Trim')
    box(v, front + .01, front + .031, .435, .530, .45, 'White')
    for dz in (0, .036):
        fascia(v, front + .017, [(-.37, .557+dz), (-.11, .557+dz), (0, .589+dz),
                                (.11, .557+dz), (.37, .557+dz), (.37, .572+dz),
                                (.11, .572+dz), (0, .606+dz), (-.11, .572+dz), (-.37, .572+dz)], 'Chrome')
    for side in (-1, 1):
        skin(v, [(side*.439, front+.020, .61), (side*.62, front+.014, .623),
                 (side*.726, 1.98, .731), (side*.759, 1.824, .798),
                 (side*.688, 1.818, .818), (side*.579, 1.949, .762)],
             (0, .022, .025), 'Head')
        skin(v, [(side*.65, rear-.011, .735), (side*.718, -2.105, .78),
                 (side*.754, -2.042, .971), (side*.707, -2.02, 1.065),
                 (side*.655, -2.055, .985), (side*.62, rear-.011, .795)], (0, -.026, 0), 'Tail')
    box(v, rear - .03, rear, .50, .603, .47, 'Yellow')
    return family_spec(body, cabin, axles, width, height, sill, 345, .94, 32)


def b_xc90(v):
    # Early second generation XC90: blunt bonnet, square tail and upright glasshouse.
    width, height, sill = 1.923, 1.776, .265
    body = [(-2.475, .821, 1.015), (-2.33, .894, 1.095), (-1.65, .951, 1.12),
            (-1.22, .958, 1.105), (.26, .95, 1.05), (1.52, .9615, 1.05),
            (2.20, .911, 1.014), (2.475, .802, .966)]
    cabin = [(-2.39, .802, 1.083, .762, 1.146), (-2.29, .80, 1.097, .738, 1.475),
             (-2.145, .799, 1.109, .731, 1.684), (-1.94, .81, 1.111, .737, 1.734),
             (-1.15, .813, 1.101, .75, 1.757), (-.15, .821, 1.069, .744, height),
             (.43, .825, 1.055, .725, 1.73), (.64, .824, 1.053, .726, 1.622),
             (1.21, .84, 1.05, .792, 1.079)]
    axles = family_body(v, body, sill, width, (1.58, -1.404), .386, .25, .036, awd=True)
    family_cabin(v, cabin, [(-2.19, -1.52, .16, .85), (-1.46, -.56, .12, .88),
                            (-.49, 1.02, .12, .88)], (-2.349, -2.16), (.482, 1.155))
    family_side_trim(v, body, (-.45, -1.43), (.89, 1.18))
    for side in (-1, 1):
        box(v, -1.89, .34, 1.74, 1.788, .046, 'Chrome', x=side*.642)
        box(v, -1.03, .8, .317, .352, .033, 'Chrome', x=side*.939)
        skin(v, [(side*.76, -2.22, 1.677), (side*.792, -2.36, 1.43),
                 (side*.82, -2.486, 1.01), (side*.80, -2.486, .879),
                 (side*.58, -2.486, .875), (side*.56, -2.486, .984),
                 (side*.733, -2.486, 1.001), (side*.722, -2.27, 1.641)], (0, -.029, 0), 'Tail')
    front, rear = body[-1][0], body[0][0]
    fascia(v, front + .015, [(-.405, .956), (-.365, .604), (.365, .604), (.405, .956)], 'Chrome')
    fascia(v, front + .024, [(-.373, .927), (-.339, .632), (.339, .632), (.373, .927)], 'Trim')
    for i in range(-4, 5):
        box(v, front+.019, front+.029, .652, .907, .015, 'Grey', x=i*.073)
    fascia(v, front + .037, [(-.36, .651), (-.36, .692), (.369, .919), (.369, .878)], 'Chrome')
    cyl(v, (0, front+.043, .785), .061, .021, 'Chrome', 'y', 12)
    mirror_fascia(v, front + .019, [(.416, .9), (.763, .916), (.792, .810), (.429, .788)], 'Trim')
    mirror_fascia(v, front + .038, [(.442, .867), (.57, .862), (.572, .895), (.61, .898),
                                   (.608, .862), (.742, .880), (.751, .837), (.613, .817),
                                   (.613, .798), (.572, .797), (.573, .825), (.447, .824)], 'White')
    for side in (-1, 1):
        skin(v, [(side*.735, front+.037, .879), (side*.768, front+.032, .890),
                 (side*.89, 2.238, .944), (side*.877, 2.209, .910),
                 (side*.753, front+.037, .838)], (0, .018, .025), 'White')
    mirror_fascia(v, front + .019, [(.51, .46), (.722, .49), (.738, .364), (.505, .363)], 'Trim')
    box(v, front+.01, front+.041, .475, .566, .472, 'White')
    box(v, rear-.041, rear, .616, .721, .472, 'Yellow')
    box(v, rear-.018, rear+.031, .338, .385, 1.34, 'Chrome')
    return family_spec(body, cabin, axles, width, height, sill, 438, 1.19, 36)


def b_4x4(v):
    P = dict(L=4.0, W=1.8, R=0.42, c=0.46, zf=1.0, zb=1.2, zk=1.2, H=2.0, wb=0.27, at=0.31, re=0.96, rb=0.985, wbase=2.4, of=0.75, nose=0.15, w=0.3, pil=0.06)
    s, ywb, ywt, yrt, yrb, Wg = car(v, P)
    for sd in (-1, 1): box(v, yrt, ywt, 2.02, 2.09, 0.05, 'Trim', x=sd*(Wg/2-0.1))
    for i in range(5): box(v, yrt+0.1+i*(ywt-yrt-0.2)/4, yrt+0.16+i*(ywt-yrt-0.2)/4, 2.02, 2.1, Wg-0.1, 'Trim')
    cyl(v, (0, -2.12, 1.1), 0.4, 0.2, 'Trim', 'y', 12)
    return dict(s, mass=380, power=0.9, vmax=26)

def b_taxi(v):
    P = dict(L=4.6, W=1.8, R=0.33, c=0.24, zf=0.6, zb=0.8, zk=0.82, H=1.82, wb=0.23, at=0.29, re=0.9, rb=0.94, wbase=2.9, of=0.8, nose=0.3, pil=0.06)
    s, ywb, ywt, yrt, yrb, Wg = car(v, P)
    box(v, ywt-0.9, ywt-0.3, 1.82, 1.99, 0.5, 'Yellow')
    return dict(s, mass=360, power=0.8, vmax=26)

def b_police(v):
    P = dict(L=4.7, W=1.82, R=0.33, c=0.24, zf=0.6, zb=0.86, zk=0.88, H=1.5, wb=0.26, at=0.4, re=0.93, rb=0.975, wbase=2.8, of=0.9)
    s, ywb, ywt, yrt, yrb, Wg = car(v, P)
    batten(v, -2.05, 1.65, 0.42, P['W'], 'Accent', 'Yellow', 2, 0.4, 0.2)
    lightbar(v, (ywt+yrt)/2, P['H']+0.02, 1.0)
    return dict(s, mass=340, power=1.15, vmax=38)

def b_camper(v):
    P = dict(L=4.3, W=1.72, H=1.95, c=0.3, zf=0.7, zbn=0.95, nose=0.05, fb=0.45, wt=0.7, R=0.33, wbase=2.4, of=0.6, cabw=0.95)
    s, ywb, ycr = van(v, P)
    box(v, -2.15, 2.1, 1.9, 1.99, P['W']+0.02, 'Accent')
    prof(v, [(-2.1, 1.99), (1.5, 1.99), (1.3, 2.18), (-1.9, 2.18)], -0.8, 0.8, 'Accent')
    box(v, ycr-1.4, ycr-0.4, 1.0, 1.6, P['W']+0.02, 'Glass')
    return dict(s, mass=320, power=0.6, vmax=20)

def b_transit(v):
    P = dict(L=5.3, W=2.0, H=2.1, c=0.3, zf=0.7, zbn=1.0, fb=1.0, wt=1.5, R=0.36, wbase=3.3)
    s, ywb, ycr = van(v, P)
    for sd in (-1, 1): box(v, -2.4, 1.0, 2.12, 2.17, 0.05, 'Trim', x=sd*0.55)
    return dict(s, mass=360, power=0.8, vmax=28)

def b_post(v):
    P = dict(L=4.9, W=1.95, H=2.15, c=0.3, zf=0.7, zbn=1.0, fb=0.95, wt=1.4, R=0.36, wbase=3.0)
    s, ywb, ycr = van(v, P)
    boxx(v, 1.0, 1.012, ycr-1.3, ycr-0.1, 0.9, 1.0, 'Accent'); boxx(v, -1.012, -1.0, ycr-1.3, ycr-0.1, 0.9, 1.0, 'Accent')
    box(v, -2.4, ywb, 0.78, 0.9, P['W']+0.012, 'Accent')
    return dict(s, mass=330, power=0.75, vmax=24)

def b_ambulance(v):
    P = dict(L=5.9, W=2.05, H=2.65, c=0.34, zf=0.75, zbn=1.15, fb=1.1, wt=1.7, R=0.38, wbase=3.6)
    s, ywb, ycr = van(v, P)
    batten(v, -2.7, ycr-0.15, 0.7, P['W'], 'Accent', 'Yellow', 2, 0.4, 0.2)
    lightbar(v, ywb-0.4, P['H']+0.0, 1.3)
    box(v, -2.5, 0, 2.2, 2.45, P['W']+0.02, 'Accent')
    return dict(s, mass=420, power=0.9, vmax=32)

def b_icecream(v):
    P = dict(L=5.0, W=2.0, H=2.3, c=0.3, zf=0.7, zbn=1.0, fb=1.0, wt=1.45, R=0.36, wbase=3.1)
    s, ywb, ycr = van(v, P)
    boxx(v, 1.0, 1.015, -1.4, ycr-0.4, 1.1, 1.9, 'Glass'); boxx(v, -1.015, -1.0, -1.4, ycr-0.4, 1.1, 1.9, 'Glass')
    boxx(v, 1.0, 1.02, -1.5, ycr-0.35, 1.9, 2.05, 'Accent'); boxx(v, -1.02, -1.0, -1.5, ycr-0.35, 1.9, 2.05, 'Accent')
    cyl(v, (0, -0.6, 2.7), 0.38, 0.8, 'Tan', 'z', 8, 0.05)
    cyl(v, (0, -0.6, 3.12), 0.36, 0.4, 'White', 'z', 8)
    cyl(v, (0, -0.6, 3.38), 0.22, 0.25, 'White', 'z', 8)
    return dict(s, mass=330, power=0.6, vmax=20)

def b_riot(v):
    P = dict(L=5.6, W=2.0, H=2.4, c=0.32, zf=0.72, zbn=1.05, fb=1.0, wt=1.5, R=0.37, wbase=3.4)
    s, ywb, ycr = van(v, P)
    batten(v, -2.55, ycr-0.1, 0.62, P['W'], 'Accent', 'Yellow', 2, 0.4, 0.2)
    lightbar(v, ywb-0.4, P['H'], 1.2)
    for yy in (-1.8, -0.8, 0.2):
        boxx(v, 1.0, 1.02, yy, yy+0.6, 1.4, 1.9, 'Trim'); boxx(v, -1.02, -1.0, yy, yy+0.6, 1.4, 1.9, 'Trim')
    return dict(s, mass=400, power=0.8, vmax=28)

def b_milk(v):
    L, W = 3.9, 1.7; R = 0.28; c = 0.2
    prof(v, [(-L/2, c), (L/2, c), (L/2, 0.7), (L/2-0.2, 0.9), (-L/2, 0.9)], -W/2, W/2, 'Paint')
    for sx in (-1, 1):
        for yy in (1.7, -0.2):
            box(v, yy, yy+0.07, 0.9, 1.9, 0.07, 'Trim', x=sx*(W/2-0.06))
    box(v, -0.3, 1.9, 1.88, 1.96, W+0.04, 'Accent')
    box(v, 1.7, 1.77, 1.0, 1.88, W-0.2, 'Glass')
    box(v, 0.1, 0.9, 0.9, 1.25, W-0.5, 'Trim', 0)
    for i, y0 in enumerate((-1.9, -1.35, -0.8)):
        for j, sx in enumerate((-0.4, 0.4)):
            for k in range(2):
                box(v, y0, y0+0.52, 0.9+k*0.34, 0.9+k*0.34+0.32, 0.7, 'Red', x=sx)
                for b in (-0.18, 0.0, 0.18):
                    box(v, y0+0.2, y0+0.32, 0.9+k*0.34+0.32, 0.9+k*0.34+0.4, 0.08, 'White', x=sx+b)
    box(v, L/2-0.03, L/2+0.03, 0.4, 0.62, 0.9, 'Trim')
    for s in (-1, 1): box(v, L/2-0.03, L/2+0.04, 0.45, 0.62, 0.22, 'Head', x=s*0.55)
    box(v, -L/2-0.06, -L/2, 0.4, 0.55, 0.5, 'Yellow')
    ax = [axle(1.35, R, W, 0.18, 1, 0), axle(-1.2, R, W, 0.18, 0, 1)]
    arches(v, ax, W)
    return dict(L=L, W=W, H=2.0, axles=ax, hull=[[-L/2, L/2, c, 0.95, W], [-0.3, 1.9, 0.95, 1.96, W-0.1]], mass=250, power=0.35, vmax=8)

def b_pickup(v):
    L, W, R, c = 5.1, 1.9, 0.4, 0.34
    prof(v, [(-0.3, c), (L/2, c), (L/2, 0.82), (L/2-0.4, 1.04), (-0.3, 1.04)], -W/2, W/2, 'Paint')
    greenhouse(v, 1.45, 1.05, -0.15, -0.3, 1.04, 1.04, 1.78, W-0.2, 0.08)
    box(v, -L/2, -0.3, c, 0.78, W, 'Paint'); box(v, -L/2+0.05, -0.3, 0.78, 0.84, W-0.2, 'Trim')
    for s in (-1, 1): box(v, -L/2, -0.3, 0.78, 1.2, 0.1, 'Paint', x=s*(W/2-0.05))
    box(v, -L/2, -L/2+0.1, 0.78, 1.2, W, 'Paint'); box(v, -0.42, -0.3, 0.78, 1.2, W, 'Paint')
    box(v, L/2-0.05, L/2+0.1, c, c+0.22, W+0.04, 'Trim'); box(v, -L/2-0.1, -L/2+0.05, c, c+0.22, W+0.04, 'Trim')
    box(v, L/2-0.03, L/2+0.02, 0.62, 0.8, W*0.5, 'Trim')
    for s in (-1, 1):
        box(v, L/2-0.05, L/2+0.03, 0.62, 0.8, 0.34, 'Head', x=s*(W/2-0.3))
        box(v, -L/2, -L/2+0.12, 0.9, 1.1, 0.2, 'Tail', x=s*(W/2-0.12))
        boxx(v, s*(W/2-0.02) if s > 0 else -(W/2+0.16), (W/2+0.16) if s > 0 else -(W/2-0.02), 1.55, 1.7, 1.1, 1.26, 'Trim')
    box(v, L/2+0.05, L/2+0.1, c+0.02, c+0.14, 0.5, 'White'); box(v, -L/2-0.1, -L/2-0.05, 0.4, 0.52, 0.5, 'Yellow')
    ax = [axle(1.6, R, W, 0.3, 1, 0), axle(-1.6, R, W, 0.3, 0, 1)]
    arches(v, ax, W)
    return dict(L=L, W=W, H=1.78, axles=ax, hull=[[-L/2, L/2, c, 1.04, W], [-0.3, 1.45, 1.04, 1.78, W-0.2]], mass=350, power=1.0, vmax=30)

def b_bin(v):
    W, R = 2.5, 0.5
    cab(v, 4.3, 2.3, 0.7, 1.75, 3.0, W, 'Accent')
    chassis(v, -4.0, 2.3, 0.6, 1.1)
    prof(v, [(-4.35, 1.1), (2.2, 1.1), (2.2, 3.55), (-3.2, 3.55), (-4.35, 2.7)], -W/2, W/2, 'Paint')
    box(v, -4.42, -3.9, 1.2, 2.3, W-0.5, 'Trim')
    for s in (-1, 1): box(v, -4.5, -4.4, 1.2, 3.0, 0.15, 'Grey', x=s*(W/2-0.2))
    box(v, -4.4, -4.3, 1.1, 1.3, W, 'Yellow')
    rear_lights(v, -4.35, 2.0, W)
    for s in (-1, 1): boxx(v, s*(W/2) if s > 0 else -(W/2+0.01), (W/2+0.01) if s > 0 else -(W/2), -3.0, 1.9, 1.2, 1.45, 'Accent')
    ax = [axle(3.2, R, W, 0.32, 1, 0), axle(-1.6, R, W, 0.32, 0, 1), axle(-3.0, R, W, 0.32, 0, 1)]
    arches(v, ax, W)
    return dict(L=8.9, W=W, H=3.55, axles=ax, hull=[[-4.4, 4.3, 0.55, 1.1, W], [2.3, 4.3, 1.1, 3.0, W], [-4.4, 2.2, 1.1, 3.55, W]], mass=1500, power=0.5, vmax=20)

def b_fire(v):
    W, R = 2.5, 0.5
    cab(v, 4.2, 1.9, 0.7, 1.75, 3.0, W, 'Paint')
    boxx(v, -W/2-0.012, W/2+0.012, 1.9, 2.0, 0.6, 1.0, 'Accent')
    lightbar(v, 3.2, 3.0, 1.6)
    chassis(v, -4.0, 2.3, 0.6, 1.1)
    box(v, -4.2, 1.8, 1.1, 3.3, W, 'Paint')
    for s in (-1, 1):
        sx = s*(W/2)
        for i in range(3):
            y0 = -3.7+i*1.75
            boxx(v, sx if s > 0 else sx-0.012, sx+0.012 if s > 0 else sx, y0, y0+1.6, 1.45, 2.95, 'Grey')
        boxx(v, sx if s > 0 else sx-0.012, sx+0.012 if s > 0 else sx, -3.7, 1.7, 1.2, 1.4, 'Accent')
    for s in (-1, 1):
        box(v, -4.0, 1.0, 3.3, 3.4, 0.06, 'Grey', x=s*0.45)
    for i in range(10): box(v, -4.0+i*0.5, -3.95+i*0.5, 3.3, 3.4, 0.9, 'Grey')
    batten(v, -W/2+0.0, W/2, 1.15, 0.0001, 'Accent', 'Yellow', 0)
    for i in range(6):
        for r in range(2):
            m = 'Accent' if (i+r) % 2 == 0 else 'Yellow'
            box(v, -4.212, -4.2, 1.2+r*0.25, 1.45+r*0.25, 0.4, m, x=-1.0+i*0.4)
    rear_lights(v, -4.2, 1.5, W)
    ax = [axle(3.0, R, W, 0.32, 1, 0), axle(-1.2, R, W, 0.32, 0, 1), axle(-2.7, R, W, 0.32, 0, 1)]
    arches(v, ax, W)
    return dict(L=8.4, W=W, H=3.4, axles=ax, hull=[[-4.2, 4.2, 0.55, 1.1, W], [1.9, 4.2, 1.1, 3.0, W], [-4.2, 1.8, 1.1, 3.4, W]], mass=1300, power=0.75, vmax=26)

def b_gritter(v):
    W, R = 2.5, 0.5
    cab(v, 4.2, 2.2, 0.7, 1.75, 3.0, W, 'Paint')
    box(v, 3.0, 3.35, 3.0, 3.22, 0.35, 'Amber')
    chassis(v, -4.0, 2.3, 0.6, 1.1)
    prof(v, [(-3.9, 1.1), (2.0, 1.1), (2.0, 2.9), (-3.9, 2.9)], -W/2, W/2, 'Paint')
    prof(v, [(-3.9, 2.9), (2.0, 2.9), (2.0, 3.1), (-3.9, 3.1)], -W/2+0.2, W/2-0.2, 'Trim')
    cyl(v, (0, -4.15, 1.4), 0.6, 0.08, 'Grey', 'z', 14)
    box(v, -4.1, -3.9, 1.2, 1.5, 0.5, 'Grey')
    box(v, 4.3, 4.55, 0.45, 1.25, W+0.2, 'Grey'); box(v, 4.4, 4.56, 1.1, 1.3, W+0.2, 'Yellow')
    for i in range(8): box(v, -4.0, -3.95, 1.55, 2.0, 0.3, 'Yellow' if i % 2 == 0 else 'Trim', x=-1.05+i*0.3)
    rear_lights(v, -3.9, 1.3, W)
    ax = [axle(3.0, R, W, 0.32, 1, 0), axle(-1.4, R, W, 0.32, 0, 1), axle(-2.8, R, W, 0.32, 0, 1)]
    arches(v, ax, W)
    return dict(L=8.6, W=W, H=3.2, axles=ax, hull=[[-4.0, 4.5, 0.55, 1.1, W], [2.2, 4.2, 1.1, 3.0, W], [-3.9, 2.0, 1.1, 3.1, W]], mass=1200, power=0.6, vmax=22)

def b_tipper(v):
    W, R = 2.5, 0.5
    cab(v, 4.0, 2.0, 0.7, 1.75, 3.0, W, 'Accent')
    chassis(v, -4.0, 2.3, 0.6, 1.1)
    box(v, -4.0, 1.8, 1.1, 1.22, W, 'Trim')
    box(v, 1.7, 1.9, 1.22, 3.4, W, 'Paint')
    for s in (-1, 1): box(v, -4.0, 1.8, 1.22, 2.35, 0.12, 'Paint', x=s*(W/2-0.06))
    box(v, -4.0, -3.88, 1.22, 2.35, W, 'Paint')
    prof(v, [(-3.7, 1.22), (1.6, 1.22), (1.2, 2.2), (-3.2, 2.35)], -W/2+0.12, W/2-0.12, 'Tan')
    rear_lights(v, -4.0, 1.3, W)
    ax = [axle(2.9, R, W, 0.32, 1, 0), axle(-1.4, R, W, 0.32, 0, 1), axle(-2.8, R, W, 0.32, 0, 1)]
    arches(v, ax, W)
    return dict(L=8.1, W=W, H=3.4, axles=ax, hull=[[-4.0, 4.0, 0.55, 1.1, W], [2.0, 4.0, 1.1, 3.0, W], [-4.0, 1.9, 1.1, 2.4, W]], mass=1400, power=0.6, vmax=22)

def b_mixer(v):
    W, R = 2.5, 0.5
    cab(v, 4.1, 2.1, 0.7, 1.75, 3.0, W, 'Accent')
    chassis(v, -4.0, 2.3, 0.6, 1.1)
    box(v, -4.0, 1.9, 1.1, 1.3, W-0.4, 'Trim')
    th = 0.22; d = (0, math.cos(th), math.sin(th)); a = th-math.pi/2
    base = (0, -0.9, 2.55)
    def at(t): return (0, base[1]+d[1]*t, base[2]+d[2]*t)
    cyl(v, at(-1.9), 0.34, 1.4, 'Paint', rot=(a, 0, 0), seg=14, r2=1.3)
    cyl(v, at(0.0), 1.3, 2.4, 'Paint', rot=(a, 0, 0), seg=14)
    cyl(v, at(1.9), 1.3, 1.4, 'Paint', rot=(a, 0, 0), seg=14, r2=0.7)
    for t in (-0.9, 0.0, 0.9):
        cyl(v, at(t), 1.33, 0.14, 'Accent', rot=(a, 0, 0), seg=14)
    box(v, -4.1, -3.9, 1.3, 1.9, 0.6, 'Grey')
    rear_lights(v, -4.0, 1.3, W)
    ax = [axle(3.0, R, W, 0.32, 1, 0), axle(-1.4, R, W, 0.32, 0, 1), axle(-2.8, R, W, 0.32, 0, 1)]
    arches(v, ax, W)
    return dict(L=8.2, W=W, H=3.9, axles=ax, hull=[[-4.0, 4.1, 0.55, 1.1, W], [2.1, 4.1, 1.1, 3.0, W], [-3.3, 2.0, 1.1, 3.8, 2.6]], mass=1500, power=0.5, vmax=20)

def b_tow(v):
    W, R = 2.3, 0.45
    cab(v, 3.2, 1.2, 0.65, 1.6, 2.7, W, 'Paint', rake=0.2)
    box(v, 2.2, 2.5, 2.7, 2.92, 0.5, 'Amber', x=0)
    chassis(v, -3.4, 1.4, 0.55, 1.0)
    deck = V(v.id, v.paint, v.accent)
    deck.m = v.m
    box(deck, -3.4, 1.0, 1.0, 1.15, W, 'Accent')
    for s in (-1, 1): box(deck, -3.4, 1.0, 1.15, 1.3, 0.08, 'Trim', x=s*(W/2-0.04))
    box(deck, 0.9, 1.0, 1.15, 1.7, W, 'Paint')
    box(deck, 0.7, 0.97, 1.15, 1.43, 0.5, 'Trim')
    for i in range(8): box(deck, -3.4+i*0.5, -3.35+i*0.5, 1.15, 1.17, W, 'Yellow' if i % 2 == 0 else 'Trim')
    finish(deck, 'v_tow_deck')
    rear_lights(v, -3.4, 1.15, W)
    ax = [axle(2.1, R, W, 0.3, 1, 0), axle(-1.9, R, W, 0.3, 0, 1)]
    arches(v, ax, W)
    return dict(L=6.6, W=W, deck=dict(front=1.0, rear=-3.4, height=1.17, load=-2.19, travel=0.95), H=2.9, axles=ax, hull=[[-3.4, 3.2, 0.5, 1.15, W], [1.2, 3.2, 1.15, 2.7, W]], mass=900, power=0.7, vmax=24)

def b_tractor(v):
    R1, R2 = 0.82, 0.52
    box(v, 0.3, 2.4, 0.95, 1.65, 0.85, 'Paint'); box(v, 2.38, 2.45, 1.0, 1.55, 0.7, 'Trim')
    box(v, 0.3, 1.5, 0.75, 0.95, 0.5, 'Trim')
    for s in (-1, 1): box(v, 2.38, 2.46, 1.1, 1.3, 0.2, 'Head', x=s*0.28)
    box(v, -1.5, 0.3, 0.95, 1.2, 1.5, 'Paint'); box(v, -1.6, 0.25, 1.2, 3.1, 1.4, 'Glass')
    for xa, xb in ((-0.7, -0.62), (0.62, 0.7)):
        pass
    for s in (-1, 1):
        for yy in (-1.55, 0.15): box(v, yy, yy+0.1, 1.2, 3.1, 0.1, 'Paint', x=s*0.67)
    box(v, -1.65, 0.3, 3.1, 3.2, 1.6, 'Accent')
    cyl(v, (0.25, 1.9, 2.1), 0.05, 0.9, 'Trim', 'z', 6); v.o[-1].location.x = 0.3
    box(v, -0.9, -0.4, 3.2, 3.4, 0.3, 'Amber')
    for s in (-1, 1):
        box(v, -1.2, 0.8, 1.75, 1.85, 0.6, 'Paint', x=s*1.05)
        box(v, 0.8, 1.0, 1.0, 1.5, 0.4, 'Paint', x=s*0.7)
    box(v, -2.1, -1.4, 0.6, 0.75, 0.9, 'Trim')
    ax = [dict(y=1.9, R=R2, x=0.85, w=0.34, steer=1, drive=0), dict(y=-0.6, R=R1, x=1.1, w=0.55, steer=0, drive=1)]
    return dict(L=4.6, W=2.4, H=3.2, axles=ax, hull=[[0.3, 2.45, 0.7, 1.7, 1.0], [-1.7, 0.3, 0.9, 3.2, 1.5], [-0.9, 0.3, 0.5, 1.2, 2.2]], mass=700, power=0.5, vmax=12)

def b_bus(v):
    L, W, R = 9.6, 2.5, 0.5
    prof(v, [(-L/2, 0.45), (L/2, 0.45), (L/2, 4.35), (-L/2, 4.35)], -W/2, W/2, 'Paint')
    box(v, -L/2, L/2, 2.45, 2.75, W+0.012, 'Accent')
    box(v, -L/2, L/2, 4.3, 4.42, W-0.1, 'Accent')
    boxx(v, -W/2-0.012, W/2+0.012, -4.5, 4.0, 1.2, 2.3, 'Glass')
    boxx(v, -W/2-0.012, W/2+0.012, -4.6, 4.5, 3.1, 4.1, 'Glass')
    box(v, L/2+0.0, L/2+0.02, 1.0, 2.3, W-0.3, 'Glass'); box(v, L/2+0.0, L/2+0.02, 3.1, 4.1, W-0.3, 'Glass')
    box(v, L/2-0.01, L/2+0.03, 4.15, 4.3, 1.2, 'Amber')
    for s in (-1, 1):
        box(v, L/2-0.03, L/2+0.04, 0.6, 0.85, 0.4, 'Head', x=s*(W/2-0.35))
        box(v, -L/2-0.03, -L/2+0.04, 0.8, 1.2, 0.25, 'Tail', x=s*(W/2-0.25))
    box(v, L/2-0.05, L/2+0.12, 0.35, 0.65, W+0.04, 'Trim'); box(v, -L/2-0.12, -L/2+0.05, 0.35, 0.65, W+0.04, 'Trim')
    boxx(v, W/2, W/2+0.015, 3.0, 4.2, 0.55, 2.3, 'Trim')
    box(v, L/2+0.05, L/2+0.1, 0.4, 0.52, 0.5, 'White'); box(v, -L/2-0.1, -L/2-0.05, 0.45, 0.57, 0.5, 'Yellow')
    yf, wb = 3.6, 5.4
    ax = [axle(yf, R, W, 0.32, 1, 0), axle(yf-wb, R, W, 0.32, 0, 1)]
    arches(v, ax, W)
    return dict(L=L, W=W, H=4.4, axles=ax, hull=[[-L/2, L/2, 0.4, 2.7, W], [-L/2, L/2, 2.7, 4.4, W]], mass=1700, power=0.5, vmax=20)

def b_box(v):
    W, R = 2.5, 0.5
    cab(v, 4.0, 2.0, 0.7, 1.75, 3.0, W, 'Accent')
    chassis(v, -4.0, 2.3, 0.6, 1.1)
    box(v, -4.0, 1.9, 1.1, 3.6, W, 'Paint')
    box(v, -4.0, 1.9, 1.1, 1.3, W+0.02, 'Trim')
    box(v, -4.01, -3.99, 1.3, 3.5, 0.03, 'Trim')
    box(v, -4.03, -4.0, 1.4, 3.4, W-0.2, 'Grey')
    box(v, -4.0, 1.9, 2.3, 2.6, W+0.02, 'Accent')
    rear_lights(v, -4.0, 1.3, W)
    ax = [axle(2.9, R, W, 0.32, 1, 0), axle(-2.4, R, W, 0.32, 0, 1)]
    arches(v, ax, W)
    return dict(L=8.0, W=W, H=3.6, axles=ax, hull=[[-4.0, 4.0, 0.55, 1.1, W], [2.0, 4.0, 1.1, 3.0, W], [-4.0, 1.9, 1.1, 3.6, W]], mass=1100, power=0.6, vmax=22)

# ======================= fleet table =======================
FLEET = [
 ('mini', 'Classic Mini', 'Cars', b_mini, [('British Racing Green', '#1f5a2e', '#f2f2f0'), ('Cherry Red', '#c0262b', '#f2f2f0'), ('Union Jack', '#1d3b8f', '#c8102e'), ('Sunshine Yellow', '#f2c230', '#1b1c20')]),
 ('hatch', 'Hatchback', 'Cars', b_hatch, [('Silver', '#b8bec6', '#f2f2f0'), ('Pillar Box Red', '#c8102e', '#f2f2f0'), ('Metallic Blue', '#2a52be', '#f2f2f0'), ('Lime Green', '#7cb518', '#f2f2f0')]),
 ('saloon', 'Saloon', 'Cars', b_saloon, [('Dark Green', '#14452f', '#f2f2f0'), ('Silver Birch', '#aab0b8', '#f2f2f0'), ('Claret', '#6d1a2b', '#f2f2f0'), ('Cream', '#e8dfc2', '#f2f2f0')]),
 ('estate', 'Estate', 'Cars', b_estate, [('Navy', '#1b2a5a', '#f2f2f0'), ('White', '#eeeeea', '#f2f2f0'), ('Sage', '#8aa68a', '#f2f2f0'), ('Gold', '#b8963e', '#f2f2f0')]),
 ('sports', 'Sports Car', 'Cars', b_sports, [('Racing Green', '#0f4d2a', '#f2f2f0'), ('Silver', '#c4c9cf', '#f2f2f0'), ('Signal Red', '#c8102e', '#f2f2f0'), ('Midnight', '#14204d', '#f2f2f0')]),
 ('fourby', 'Land Rover 4x4', 'Cars', b_4x4, [('Green', '#3a5f3a', '#f2f2f0'), ('Arctic White', '#eeeeea', '#f2f2f0'), ('Mid Grey', '#6c737b', '#f2f2f0'), ('Orange', '#d9731a', '#f2f2f0')]),
 ('taxi', 'London Black Cab', 'Cars', b_taxi, [('Black', '#15161a', '#f2f2f0'), ('Maroon', '#5a1020', '#f2f2f0'), ('White', '#ecebe6', '#f2f2f0'), ('Racing Blue', '#1c3a7a', '#f2f2f0')]),
 ('camper', 'Camper Van', 'Vans', b_camper, [('Cream & Orange', '#e6a23c', '#f0ead6'), ('Mint & White', '#7fc8a9', '#f2f2f0'), ('Sky Blue', '#6fb1e0', '#f2f2f0'), ('Sunset Pink', '#e57f9a', '#f0ead6')]),
 ('police', 'Police Car', 'Emergency', b_police, [('Metropolitan', '#f2f2f0', '#1c4fd8'), ('Traffic', '#d9dde2', '#1c4fd8'), ('Armed Response', '#1b1c20', '#1c4fd8'), ('Rural', '#f2f2f0', '#2f8f46')]),
 ('transit', 'Transit Van', 'Vans', b_transit, [('White', '#eeeeea', '#f2f2f0'), ('Blue', '#2f5aa8', '#f2f2f0'), ('Red', '#c8102e', '#f2f2f0'), ('Grey', '#7a828a', '#f2f2f0')]),
 ('post', 'Post Van', 'Vans', b_post, [('Post Red', '#c8102e', '#f5c518'), ('Red & White', '#c8102e', '#ffffff'), ('Parcel Blue', '#2457a6', '#f5c518'), ('Special Delivery', '#b0121f', '#1b1c20')]),
 ('ambulance', 'Ambulance', 'Emergency', b_ambulance, [('Yellow & Green', '#f2d21b', '#2f9e4f'), ('Yellow & Blue', '#f2d21b', '#1c4fd8'), ('White & Green', '#f2f2f0', '#2f9e4f'), ('White & Blue', '#f2f2f0', '#1c4fd8')]),
 ('icecream', 'Ice Cream Van', 'Vans', b_icecream, [('Strawberry', '#f4a7c0', '#f2f2f0'), ('Mint', '#a7e3c4', '#f2f2f0'), ('Vanilla', '#f6edd0', '#e8618c'), ('Blueberry', '#8fb4f2', '#f2f2f0')]),
 ('riotvan', 'Police Van', 'Emergency', b_riot, [('Police', '#f2f2f0', '#1c4fd8'), ('Prison Grey', '#6b747d', '#f5c518'), ('Dark', '#2a2d33', '#1c4fd8'), ('Border Force', '#ffffff', '#2f8f46')]),
 ('milk', 'Milk Float', 'Vans', b_milk, [('Cream', '#f2ecd6', '#c8102e'), ('Blue', '#3b6fd1', '#ffffff'), ('Green', '#4a9a52', '#ffffff'), ('Red', '#c8102e', '#ffffff')]),
 ('pickup', 'Pickup', 'Trucks', b_pickup, [('Red', '#c8102e', '#1b1c20'), ('Blue', '#2457a6', '#1b1c20'), ('White', '#eeeeea', '#1b1c20'), ('Forest Green', '#2f5d3a', '#1b1c20')]),
 ('bin', 'Bin Lorry', 'Trucks', b_bin, [('Council Green', '#2e7d32', '#f2f2f0'), ('Slate Grey', '#56626e', '#f2f2f0'), ('Recycling Blue', '#1e63c4', '#f2f2f0'), ('Orange', '#e8710a', '#f2f2f0')]),
 ('fire', 'Fire Engine', 'Emergency', b_fire, [('Red', '#d4121a', '#f5c518'), ('Red & White', '#d4121a', '#f2f2f0'), ('Rescue Yellow', '#f2c500', '#d4121a'), ('White', '#f2f2f0', '#d4121a')]),
 ('gritter', 'Gritter', 'Trucks', b_gritter, [('Orange', '#f26b0a', '#1b1c20'), ('Yellow', '#f2c500', '#1b1c20'), ('Green', '#2e7d32', '#f2c500'), ('Blue', '#1e63c4', '#f2c500')]),
 ('tipper', 'Tipper Truck', 'Trucks', b_tipper, [('Yellow', '#f2c500', '#2a2d33'), ('Orange', '#e8710a', '#2a2d33'), ('Blue', '#1e63c4', '#f2f2f0'), ('Red', '#c8102e', '#f2f2f0')]),
 ('mixer', 'Cement Mixer', 'Trucks', b_mixer, [('Orange Drum', '#f08a1c', '#f2f2f0'), ('Yellow Drum', '#f2c500', '#2a2d33'), ('White Drum', '#eeeeea', '#c8102e'), ('Blue Drum', '#2a62c8', '#f2f2f0')]),
 ('tow', 'Recovery Truck', 'Trucks', b_tow, [('Yellow', '#f2c500', '#1b1c20'), ('White', '#eeeeea', '#c8102e'), ('Red', '#c8102e', '#f2f2f0'), ('Blue', '#1e63c4', '#f5c518')]),
 ('tractor', 'Farm Tractor', 'Farm & Bus', b_tractor, [('Green', '#2f8f3a', '#f2c500'), ('Red', '#c8102e', '#1b1c20'), ('Blue', '#2457a6', '#f2f2f0'), ('Orange', '#e8710a', '#1b1c20')]),
 ('bus', 'Double-Decker Bus', 'Farm & Bus', b_bus, [('London Red', '#d4121a', '#f2f2f0'), ('Country Green', '#2f7d3a', '#f0e6b8'), ('Seaside Blue', '#2a6bc8', '#f2f2f0'), ('Heritage Cream', '#efe3b4', '#c8102e')]),
 ('boxlorry', 'Delivery Lorry', 'Trucks', b_box, [('White', '#eeeeea', '#c8102e'), ('Blue', '#2457a6', '#f2f2f0'), ('Green', '#2e7d32', '#f2f2f0'), ('Red', '#c8102e', '#f2f2f0')]),
 ('kestrel', 'Kestrel RS', 'Imports', b_kestrel, [
     ('Jade', '#28a888', '#212e3b'), ('Chalk White', '#f1eee6', '#a92c45'),
     ('Sunset Coral', '#ef6545', '#52323c'), ('Deep Violet', '#6551a6', '#d7a345')]),
 ('tsukimi', 'Tsukimi GT', 'Imports', b_tsukimi, [
     ('Mango Pearl', '#f4a23e', '#253043'), ('Wine Red', '#9e294c', '#301e30'),
     ('Glacier Blue', '#85c5d6', '#2b4c72'), ('Carbon', '#33383e', '#b64539')]),
 ('aokaze', 'Aokaze R', 'Imports', b_aokaze, [
     ('Cobalt Blue', '#3663d8', '#2a303c'), ('Gunmetal', '#656a76', '#b8c2cb'),
     ('Pearl White', '#ebedeb', '#416cc0'), ('Bronze', '#9e7047', '#2c2d34')]),
 ('fellrunner', 'Fellrunner Rally', 'Cars', b_fellrunner, [
     ('Forest Stage', '#287a54', '#f4dc83'), ('Snow Stage', '#ecefea', '#2f62c4'),
     ('Gravel Stage', '#e37b32', '#252d3b'), ('Night Stage', '#454d69', '#f0f0ef')]),
 ('komame', 'Komame Kei Pickup', 'Trucks', b_komame, [
     ('Mint', '#8bc5a5', '#32474f'), ('Cream', '#e9d7ad', '#636c70'),
     ('Harbour Blue', '#4e8eb6', '#e5e0ca'), ('Persimmon', '#cc694a', '#28303f')]),
 ('ironwood', 'Ironwood V8', 'Cars', b_ironwood, [
     ('Burnt Orange', '#cf591e', '#24242c'), ('Oxide Red', '#a52939', '#24242c'),
     ('Lake Blue', '#2e6598', '#e1dbbd'), ('Plum', '#70517d', '#282433')]),
 ('peregrine', 'Peregrine S', 'Cars', b_peregrine, [
     ('Rosso', '#cb2938', '#23252d'), ('Solar Yellow', '#eec042', '#25263a'),
     ('Cyan', '#35a7b9', '#222634'), ('Silver', '#c2cad0', '#a33846')]),
 ('qashqai', 'Nissan Qashqai', 'Cars', b_qashqai, [
     ('Arctic White', '#ecece8', '#3b4148'), ('Magnetic Blue', '#315778', '#202a34'),
     ('Sunset Copper', '#b56140', '#2b2929'), ('Storm Grey', '#636c73', '#252b30')]),
 ('xc90', 'Volvo XC90', 'Cars', b_xc90, [
     ('Crystal White', '#ecebe5', '#29323a'), ('Denim Blue', '#405978', '#252b33'),
     ('Pine Green', '#345147', '#c5c4b9'), ('Osmium Grey', '#737a81', '#242b30')]),
 ('picasso', 'Citroën Xsara Picasso', 'Cars', b_picasso, [
     ('Almond Green', '#9ba88b', '#ddd5c2'), ('Bordeaux', '#743c4c', '#d3c9b8'),
     ('Sky Blue', '#92bed0', '#3d464c'), ('Slate Silver', '#a8adb0', '#393f45')]),
 ('auditt', '2000 Audi TT quattro Coupé', 'Cars', b_auditt, [
     ('Brilliant Silver', '#b9c1c6', '#252a30'), ('Imola Yellow', '#f3cf1f', '#252a30'),
     ('Misano Red', '#b52631', '#252a30'), ('Nogaro Blue', '#1f4e9e', '#c7cbd0')]),
]

out = []
for id, name, cat, fn, variants in FLEET:
    v = V(id, variants[0][1], variants[0][2])
    spec = fn(v)
    finish(v, 'v_'+id)
    spec.update(id=id, name=name, cat=cat, variants=[dict(name=n, paint=p, accent=a) for n, p, a in variants])
    out.append(spec)

output_dir = Path(__file__).resolve().parent
with (output_dir / 'fleet.json').open('w', encoding='utf-8') as output:
    json.dump(out, output, indent=1)
bpy.ops.export_scene.gltf(filepath=str(output_dir / 'fleet.glb'), export_format='GLB', export_apply=True)
print('EXPORTED', len(out), 'types', sum(len(s['variants']) for s in out), 'vehicles')
