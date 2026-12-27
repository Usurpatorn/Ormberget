"""Bygger alla low poly-modeller till spelet och exporterar models/models.glb.

Kör:  pip install bpy && python3 blender/make_models.py
  eller:  blender -b -P blender/make_models.py

Blender +Y är framåt (blir -Z i Three.js). Varje modell är ett eget objekt med
origo i sin fästpunkt. Material vars namn börjar med "glow" lyser i spelet.
"""
import math
import os
import random

import bpy
from mathutils import Matrix, Vector

random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = {}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "models", "models.glb")


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def mat(name, hexcol):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        rgb = [lin(int(hexcol[i:i + 2], 16) / 255) for i in (0, 2, 4)]
        bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (*rgb, 1)
        bsdf.inputs["Roughness"].default_value = 0.9
        MATS[name] = m
    return MATS[name]


SNOW = mat("snow", "dfe8f4")
GREEN = mat("spruce", "1d3a31")
GREEN2 = mat("spruce2", "264539")
BARK = mat("bark", "4a3527")
STEEL = mat("steel", "77818d")
DARK = mat("dark", "20283a")
RED = mat("falured", "7a2e24")
WHITE = mat("white", "d9d5ca")
WOOD = mat("wood", "7d5c3e")
STONE = mat("stone", "6d7480")
JACKET = mat("jacket", "b8502c")
JACKET2 = mat("jacket2", "c9a04a")
PANTS = mat("pants", "2b3b4d")
SKIN = mat("skin", "cfa283")
SKI = mat("ski", "c9d2d6")
BLUE = mat("blue", "35506f")
PINK = mat("pink", "8f4a58")
YELLOW = mat("yellow", "b8974a")
WINDOW = mat("glow_window", "ffc56b")
LAMPGLOW = mat("glow_lamp", "fff0cf")
VISOR = mat("visor", "6f93a3")


def mesh(verts, faces, m, name="part"):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(m)
    return ob


def xf(ob, loc=(0, 0, 0), rot=(0, 0, 0)):
    M = Matrix.Translation(loc)
    for a, ax in zip(rot, "XYZ"):
        M = M @ Matrix.Rotation(a, 4, ax)
    ob.data.transform(M)
    return ob


def box(size, loc, m, rot=(0, 0, 0), top=(1, 1)):
    """Låda centrerad i loc. top skalar överytan (avsmalning)."""
    x, y, z = (v / 2 for v in size)
    a, b = top
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z),
         (-x * a, -y * b, z), (x * a, -y * b, z), (x * a, y * b, z), (-x * a, y * b, z)]
    f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return xf(mesh(v, f, m), loc, rot)


def tube(p0, p1, r0, r1, m, n=6, caps=True):
    """Avsmalnande cylinder mellan två punkter."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).normalized()
    u = d.cross(Vector((1, 0, 0)) if abs(d.x) < .9 else Vector((0, 1, 0))).normalized()
    w = d.cross(u)
    v = []
    for p, r in ((p0, r0), (p1, r1)):
        for i in range(n):
            a = 2 * math.pi * i / n
            v.append(p + (u * math.cos(a) + w * math.sin(a)) * r)
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    if caps:
        f += [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    return mesh(v, f, m)


def ball(r, loc, m, scale=(1, 1, 1), sub=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r)
    ob = bpy.context.object
    ob.data.materials.append(m)
    ob.data.transform(Matrix.Translation(loc) @ Matrix.Diagonal((*scale, 1)))
    return ob


def text(s, size, loc, m, depth=.03, rotz=0):
    bpy.ops.object.text_add()
    ob = bpy.context.object
    ob.data.body = s
    ob.data.size = size
    ob.data.align_x = "CENTER"
    ob.data.align_y = "CENTER"
    ob.data.resolution_u = 2
    ob.data.extrude = depth
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.object
    ob.data.materials.clear()
    ob.data.materials.append(m)
    # Text läsbar från -Y, alltså för åkaren som kommer uppifrån
    return xf(ob, loc, (math.pi / 2, 0, 0))


def join(name, obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.object
    ob.name = name
    ob.data.name = name
    return ob


# ---------- Granar ----------
def spruce(name, height, radius, tiers, green):
    obs = [tube((0, 0, -.6), (0, 0, height * .25), .17, .13, BARK, 5, False)]
    n = 10
    for t in range(tiers):
        k = t / tiers
        z0 = height * (.10 + .80 * k)
        z1 = z0 + height * (.36 - .12 * k)
        r = radius * (1 - k) ** .85 + .12
        off = random.random() * 6
        for snow in (False, True):
            top = (0, 0, z1 + (.05 if snow else 0))
            ring = []
            for i in range(n):
                a = off + 2 * math.pi * i / n
                rr = r * (1.08 if i % 2 else .72) * random.uniform(.92, 1.08)
                z = z0 - (.16 * r if i % 2 else 0)
                if snow:   # snön ligger på övre delen av grenvarvet
                    q = random.uniform(.5, .74)
                    rr = rr * q + .03
                    z = z1 + (z - z1) * q + .07
                ring.append((rr * math.cos(a), rr * math.sin(a), z))
            obs.append(mesh([top] + ring, [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)],
                            SNOW if snow else green))
    return join(name, obs)


spruce("SpruceA", 8.5, 2.1, 5, GREEN)
spruce("SpruceB", 11.5, 2.2, 6, GREEN2)
spruce("SpruceC", 5.0, 1.6, 4, GREEN2)


# ---------- Åkaren: lösa delar som sätts ihop och animeras i JS ----------
join("Hip", [box((.34, .25, .2), (0, 0, .02), PANTS, top=(1.02, 1))])
join("Torso", [
    box((.34, .25, .26), (0, 0, .17), JACKET, top=(1.2, 1.1)),
    box((.42, .28, .22), (0, 0, .40), JACKET, top=(.78, .8)),
    box((.425, .285, .07), (0, 0, .30), JACKET2),
    box((.24, .1, .28), (0, -.165, .33), STONE, top=(.8, .7)),
    tube((0, 0, .48), (0, .01, .60), .085, .075, DARK, 6),
])
join("Head", [
    ball(.132, (0, 0, .15), DARK, (1, 1.14, 1.05), 2),
    box((.15, .1, .12), (0, .075, .07), SKIN),
    box((.2, .08, .085), (0, .118, .15), VISOR, top=(.95, .8)),
    box((.262, .29, .025), (0, 0, .15), JACKET2),
])
join("UpperArm", [tube((0, 0, .03), (0, 0, -.28), .085, .065, JACKET, 6)])
join("Forearm", [tube((0, 0, .02), (0, 0, -.22), .068, .055, JACKET, 6),
                 ball(.075, (0, .01, -.27), DARK, (1, 1.1, 1.1))])
join("Thigh", [tube((0, 0, .04), (0, 0, -.42), .115, .085, PANTS, 6)])
join("Shin", [tube((0, 0, .03), (0, 0, -.30), .088, .078, PANTS, 6),
              box((.14, .2, .2), (0, .01, -.33), DARK, top=(.95, .8))])


def ski():
    prof = [(-.82, .15), (-.72, .025), (-.3, .012), (.3, .012), (.72, .025), (.86, .09), (.97, .19)]
    wid = [.045, .058, .046, .046, .06, .058, .03]
    v, f = [], []
    for (y, z), w in zip(prof, wid):
        v += [(-w, y, z), (w, y, z), (w, y, z + .022), (-w, y, z + .022)]
    for i in range(len(prof) - 1):
        a, b = i * 4, i * 4 + 4
        for j in range(4):
            f.append((a + j, a + (j + 1) % 4, b + (j + 1) % 4, b + j))
    f += [(3, 2, 1, 0), tuple(len(v) - 4 + j for j in range(4))]
    return [mesh(v, f, SKI), box((.075, .34, .035), (0, 0, .05), DARK),
            box((.12, .31, .1), (0, .05, .11), JACKET2, top=(.95, .8))]


join("Ski", ski())
join("Pole", [tube((0, 0, .1), (0, 0, -.95), .013, .01, STEEL, 5),
              tube((0, 0, -.86), (0, 0, -.88), .05, .05, DARK, 6)])


# ---------- Knapplift ----------
join("LiftTower", [
    tube((0, 0, -1), (0, 0, 7), .2, .14, STEEL, 8),
    box((3, .16, .18), (0, 0, 6.8), STEEL),
    *[box((.16, 1.5, .12), (x, 0, 6.65), DARK) for x in (-1.3, 1.3)],
    *[tube((x - .06, y, 6.6), (x + .06, y, 6.6), .16, .16, YELLOW, 8) for x in (-1.3, 1.3) for y in (-.5, .5)],
    box((3.1, .3, .1), (0, 0, 6.94), SNOW),
])
# Origo i vajern; knappen hänger och släpar (uppåt backen är -Y)
join("LiftButton", [
    tube((0, 0, 0), (0, .5, -3.0), .02, .02, STEEL, 4),
    tube((0, .5, -3.0), (0, 1.1, -5.3), .022, .022, DARK, 4),
    tube((0, 1.08, -5.3), (0, 1.13, -5.36), .17, .17, YELLOW, 8),
])
join("LiftStation", [
    box((3, 2.6, 2.4), (-3.2, 0, 1.2), RED), box((3.5, 3.2, .3), (-3.2, 0, 2.55), SNOW, (0, .12, 0), (.95, .92)),
    box((1.2, .06, .8), (-3.2, -1.32, 1.5), WINDOW),
    box((.06, 1.2, .8), (-1.68, 0, 1.5), WINDOW),
    tube((0, 0, -.5), (0, 0, 6.6), .28, .22, STEEL, 8),
    tube((0, 0, 6.5), (0, 0, 6.72), 1.35, 1.35, YELLOW, 14),
    tube((0, 0, 6.44), (0, 0, 6.8), .4, .4, DARK, 8),
])

# ---------- Pistlampa ----------
join("Lamp", [
    tube((0, 0, -1), (0, 0, 9), .13, .08, WOOD, 6),
    box((1.5, .09, .09), (.65, 0, 8.9), STEEL),
    box((.62, .4, .16), (1.35, 0, 8.84), DARK),
    box((.54, .32, .05), (1.35, 0, 8.74), LAMPGLOW),
    box((.6, .4, .07), (1.35, 0, 8.95), SNOW),
])


# ---------- Värmestuga ----------
def gable(w, d, h, z, m):
    x, y = w / 2, d / 2
    return mesh([(-x, -y, z), (x, -y, z), (0, -y, z + h), (-x, y, z), (x, y, z), (0, y, z + h)],
                [(0, 1, 2), (5, 4, 3)], m)


W, D, H = 9, 6, 2.7
lodge = [box((W, D, H + 1), (0, 0, H / 2 - .5), RED), gable(W, D, 2.4, H, RED)]
for sx in (-1, 1):
    ang = math.atan2(2.4, W / 2)
    ln = math.hypot(2.4, W / 2) + .8
    cx, cz = sx * (W / 4 + .22), H + 1.2 - .08
    lodge += [box((ln, D + 1.4, .16), (cx, 0, cz), DARK, (0, sx * ang, 0)),
              box((ln * .98, D + 1.3, .34), (cx + sx * .1, 0, cz + .26), SNOW, (0, sx * ang, 0), (.97, .97))]
    for sy in (-1, 1):
        lodge.append(box((.24, .24, H + .6), (sx * W / 2, sy * D / 2, H / 2 - .2), WHITE))
for x in (-3, 2.6):
    lodge += [box((1.9, .1, 1.3), (x, -D / 2 - .02, 1.55), WHITE),
              box((1.62, .12, 1.04), (x, -D / 2 - .04, 1.55), WINDOW),
              box((.07, .16, 1.1), (x, -D / 2 - .05, 1.55), WHITE),
              box((1.66, .16, .07), (x, -D / 2 - .05, 1.55), WHITE)]
for sx in (-1, 1):
    lodge += [box((.1, 1.9, 1.3), (sx * (W / 2 + .02), 0, 1.55), WHITE),
              box((.12, 1.62, 1.04), (sx * (W / 2 + .04), 0, 1.55), WINDOW)]
lodge += [box((1.3, .12, 2.2), (-.3, -D / 2 - .03, 1.1), WHITE), box((1.05, .14, 2), (-.3, -D / 2 - .05, 1), DARK),
          box((.5, .16, .5), (-.3, -D / 2 - .06, 1.55), WINDOW),
          box((W + .4, 2, .22), (0, -D / 2 - 1, .02), WOOD),
          box((.8, .8, 2.2), (2.2, 1, 5), STONE), box((.95, .95, .2), (2.2, 1, 6.2), SNOW),
          text("VÄRMESTUGA", .62, (0, -D / 2 - .06, 3.25), WHITE)]
join("Lodge", lodge)

# ---------- Grillplats ----------
fire = []
for i in range(11):
    a = 2 * math.pi * i / 11
    fire.append(ball(.26, (math.cos(a) * .95, math.sin(a) * .95, .1), STONE, (1, 1, random.uniform(.7, 1.1))))
for i in range(5):
    a = 2 * math.pi * i / 5
    fire.append(tube((math.cos(a) * .6, math.sin(a) * .6, .05), (0, 0, .6), .09, .07, BARK, 5))
for i in range(4):
    a = 2 * math.pi * i / 4 + .4
    c, s = math.cos(a), math.sin(a)
    x, y = c * 2.9, s * 2.9
    fire += [tube((x - s * 1.1, y + c * 1.1, .42), (x + s * 1.1, y - c * 1.1, .42), .22, .22, WOOD, 7),
             tube((x - s * .7, y + c * .7, -.2), (x - s * .7, y + c * .7, .4), .15, .15, BARK, 5),
             tube((x + s * .7, y - c * .7, -.2), (x + s * .7, y - c * .7, .4), .15, .15, BARK, 5)]
join("FirePit", fire)


# ---------- Folk och pulka ----------
def person(name, coat, hat, sit=False):
    z = -.32 if sit else 0
    obs = [box((.4, .27, .62), (0, 0, 1.08 + z), coat, top=(.85, .8)), ball(.16, (0, 0, 1.55 + z), SKIN),
           tube((0, 0, 1.58 + z), (0, 0, 1.78 + z), .175, .09, hat, 7), ball(.06, (0, 0, 1.8 + z), WHITE)]
    for s in (-1, 1):
        obs.append(tube((s * .23, 0, 1.32 + z), (s * .25, .3, 1.05 + z), .075, .06, coat, 5))
        if sit:
            obs += [tube((s * .11, 0, .5), (s * .12, .45, .5), .095, .085, DARK, 5),
                    tube((s * .12, .45, .5), (s * .12, .5, .02), .085, .08, DARK, 5)]
        else:
            obs.append(tube((s * .11, 0, .8), (s * .12, 0, 0), .1, .09, DARK, 5))
    return join(name, obs)


person("PersonA", BLUE, YELLOW)
person("PersonB", PINK, WHITE, True)
join("Pulka", [
    box((.6, 1.15, .1), (0, 0, .08), YELLOW), box((.07, 1.15, .22), (-.3, 0, .17), YELLOW),
    box((.07, 1.15, .22), (.3, 0, .17), YELLOW), box((.62, .1, .3), (0, .58, .2), YELLOW, (.4, 0, 0)),
    box((.34, .24, .42), (0, -.2, .36), PINK, top=(.85, .8)), ball(.16, (0, -.2, .7), SKIN),
    tube((0, -.2, .73), (0, -.2, .9), .17, .08, BLUE, 7),
    tube((-.1, -.15, .2), (-.12, .4, .2), .08, .07, DARK, 5), tube((.1, -.15, .2), (.12, .4, .2), .08, .07, DARK, 5),
    tube((-.2, -.15, .5), (-.26, .15, .35), .06, .05, PINK, 5), tube((.2, -.15, .5), (.26, .15, .35), .06, .05, PINK, 5),
])

# ---------- Park: ovansidan ligger i z=0, startar i y=0 och går mot +Y ----------
RL, BL = 20, 16
join("Rail", [tube((0, 0, -.05), (0, RL, -.05), .055, .055, YELLOW, 8),
              tube((0, 0, -.05), (0, -.35, -.5), .055, .05, YELLOW, 8),
              tube((0, RL, -.05), (0, RL + .3, -.5), .055, .05, YELLOW, 8),
              *[box((.09, .09, 1.6), (0, y, -.88), DARK) for y in (.6, 5.2, 10, 14.8, RL - .6)],
              *[box((.5, .16, .06), (0, y, -.62), DARK) for y in (.6, 5.2, 10, 14.8, RL - .6)]])
join("Box", [box((1.1, BL, .07), (0, BL / 2, -.035), WHITE),
             box((1.0, BL - .1, 1.2), (0, BL / 2, -.67), BLUE),
             *[box((.07, BL + .04, .09), (s * .55, BL / 2, -.035), STEEL) for s in (-1, 1)],
             *[box((1.02, .5, .3), (0, y, -.3), PINK) for y in (2, 5, 8, 11, 14)]])


# ---------- Portaler ----------
def gate(name, label, w, h, col, size):
    x = w / 2
    return join(name, [
        *[box((.5, .5, h + 1.5), (s * x, 0, h / 2 - .75), col) for s in (-1, 1)],
        *[box((.53, .53, .5), (s * x, 0, h * k), WHITE) for s in (-1, 1) for k in (.3, .6)],
        box((w + .5, .4, 1.5), (0, 0, h + .5), col), box((w + .6, .55, .16), (0, 0, h + 1.32), SNOW),
        text(label, size, (0, -.24, h + .45), mat("glow_text", "fff6dd"))])


gate("GateStart", "ORMBERGET", 13, 4.6, BLUE, 1.3)
gate("GateBig", "MEGA JUMP", 24, 5.8, PINK, 1.5)
gate("GateL", "ÖVER STUGAN", 20, 5.2, BLUE, 1.35)
gate("GateXL", "ÖVER PISTMASKINEN", 22, 5.4, YELLOW, 1.3)
gate("GateL2", "NORRSKENET", 20, 5.2, BLUE, 1.35)

# ---------- Pistmaskin (nosen mot -Y, uppför backen) ----------
gro = [box((3.4, 5.4, .7), (0, 0, 1.0), RED), box((2.7, 2.1, 1.5), (0, -1.1, 2.1), RED, top=(.88, .8)),
       box((2.35, .12, .8), (0, -2.0, 2.25), WINDOW, (-.14, 0, 0)), box((2.6, 1.6, .75), (0, 1.4, 1.7), DARK),
       box((5.4, .35, 1.25), (0, -4.0, .65), YELLOW, (.18, 0, 0)), box((4.8, 1.3, .5), (0, 3.8, .35), DARK),
       box((2.8, 2.2, .12), (0, -1.1, 2.93), SNOW), tube((.9, 1.4, 2), (.9, 1.4, 3.1), .09, .09, STEEL, 6),
       ball(.17, (0, -.6, 3.12), mat("glow_beacon", "ff9a2e"))]
for sx in (-1, 1):
    gro += [box((.95, 5.8, .95), (sx * 1.95, 0, .5), DARK, top=(1, .86)), box((.3, .14, .22), (sx * 1.0, -2.2, 3.05), LAMPGLOW),
            tube((sx * 1.0, -2.6, 1.0), (sx * 1.2, -3.9, .7), .1, .1, STEEL, 5), tube((sx, 2.6, 1), (sx, 3.6, .5), .1, .1, STEEL, 5)]
join("Groomer", gro)
join("Torch", [tube((0, 0, -.3), (0, 0, 1.05), .035, .035, WOOD, 5), tube((0, 0, 1.0), (0, 0, 1.2), .09, .12, DARK, 6),
               tube((0, 0, 1.2), (0, 0, 1.55), .09, .01, mat("glow_flame", "ffa040"), 5)])
gate("GateFinish", "MÅL", 24, 5.4, RED, 1.4)
join("SlalomPole", [tube((0, 0, -.3), (0, 0, 1.5), .035, .03, PINK, 6), box((.02, .5, .3), (0, .26, 1.3), PINK)])

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_texcoords=False,
                          export_animations=False, export_yup=True)
tri = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects}
print("Trianglar:", tri)
