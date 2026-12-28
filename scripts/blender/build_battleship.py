"""Run with Blender --background --python scripts/blender/build_battleship.py.

Original modular, WWII-inspired artwork; not a replica of an individual ship.
Blender is the authoring source. Export evaluated bevels and split normals to a
small indexed runtime mesh kit, so synchronous designer/combat builds agree.
"""
import sys
import bpy
import json
import math
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'src/game/rendering/assets'
SOURCE = ROOT / 'assets/blender'
OUT.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
# Author the modular pieces in a common coordinate system. Blender displays
# actual metres, and the game scales each assembled kit by its overall length.
kind = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'battleship'
spec = json.loads((ROOT / 'src/game/data/historical-dimensions.json').read_text())[kind]
dd = kind == 'destroyer'
bb = kind == 'battleship'
FREEBOARD = spec['freeboard']
L = 12.825
unit = spec['length'] / L
W = spec['beam'] / unit
draft = spec['draft'] / unit
D = L * FREEBOARD
H = D / .44
bpy.context.scene.unit_settings.system = 'METRIC'
bpy.context.scene.unit_settings.scale_length = unit
materials = {}
for name, color, rough, metal in [
    ('paint', (.29, .34, .35, 1), .64, .35),
    ('edge', (.42, .46, .46, 1), .48, .55),
    ('dark', (.065, .08, .082, 1), .60, .35),
    ('red', (.25, .065, .05, 1), .82, .1),
    ('deck', (.18, .20, .21, 1), .82, .14),
    ('timber', (.47, .36, .22, 1), .9, 0),
    ('glass', (.07, .16, .19, 1), .2, .6),
]:
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    materials[name] = mat

collections = {}
for name in ['hull', 'bridge', 'turret', 'funnel', 'barrel']:
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    collections[name] = col
active = 'hull'

def register(obj, name, mat, bevel=0, smooth=False):
    obj.name = name
    for col in list(obj.users_collection):
        col.objects.unlink(obj)
    collections[active].objects.link(obj)
    obj.data.materials.clear()
    obj.data.materials.append(materials[mat])
    if smooth:
        for poly in obj.data.polygons:
            poly.use_smooth = True
    if bevel:
        mod = obj.modifiers.new('Manufactured edge bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod = obj.modifiers.new('Weighted corner normals', 'WEIGHTED_NORMAL')
        mod.keep_sharp = True
    return obj

def box(name, pos, dims, mat='paint', bevel=.008):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    obj = bpy.context.object
    obj.scale = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return register(obj, name, mat, bevel)

def rod(name, a, b, radius=.008, mat='edge', vertices=8):
    a, b = Vector(a), Vector(b)
    direction = b-a
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=direction.length, location=(a+b)/2)
    obj = bpy.context.object
    obj.rotation_euler = direction.to_track_quat('Z','Y').to_euler()
    return register(obj, name, mat, smooth=True)

def mesh(name, vertices, faces, mat, smooth=False, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    collections[active].objects.link(obj)
    register(obj, name, mat, bevel, smooth)
    # Recalculate outward normals before exporting evaluated geometry.
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    obj.select_set(False)
    return obj

def half(u):
    stern = math.sqrt(max(0, 1-(1-min(1,u/(.30 if dd else .22)))**2))
    bow = math.sin(min(1,(1-u)/(.42 if dd else .36))*math.pi/2)**.85
    return W*.5*stern*bow

def sheer(u):
    t = min(1,max(0,(u-.60)/.28))
    return H*.14*t*t*(3-2*t)

# Smooth longitudinal loft, with flared shoulders and rounded underwater bilges.
stations = 96
sections = [(-.48,.13),(-.46,.40),(-.40,.66),(-.29,.82),(-.12,.91),
            (0,.945),(.20,.976),(.36,.995),(.44,1)]
vertices=[]
ring = len(sections)*2
for i in range(stations+1):
    u = .001 + .998*i/stations
    for side, levels in [(-1, sections), (1,list(reversed(sections)))]:
        for z, width in levels:
            # Rake the stem aft below the forecastle instead of a vertical cut.
            rake = max(0, (u-.78)/.22)**3 * max(0, .44-z) * .52
            # Continuous sheer avoids a kink between adjacent shell strakes.
            raised = sheer(u) * max(0, min(1, (z+.12)/.56))
            # Lift the run aft of the machinery spaces to clear the screws.
            # Smoothstep leaves the waterline and midships draft unchanged.
            t = min(1, u/.19)
            immersion = .12 + .88*t*t*(3-2*t)
            keel_z = z*draft/.48*immersion
            vertices.append(((u-.5)*L-rake,side*half(u)*width,(z*H if z >= 0 else keel_z)+raised))
faces=[]
for i in range(stations):
    for j in range(ring):
        if j == len(sections)-1:
            continue  # open weather deck, separate surface
        a=i*ring+j
        b=i*ring+(j+1)%ring
        faces.append((a,b,b+ring,a+ring))
faces.extend([tuple(reversed(range(ring))),tuple(stations*ring+j for j in range(ring))])
obj=mesh('Lofted shell plating',vertices,faces,'paint',True)
obj.data.materials.append(materials['red'])
obj.data.materials.append(materials['dark'])
for p in obj.data.polygons:
    z=sum(obj.data.vertices[n].co.z for n in p.vertices)/len(p.vertices)
    p.material_index=1 if z < -.12*H else 2 if z < 0 else 0

v=[]
f=[]
for i in range(stations+1):
    u=i/stations
    for side in [-1,1]:
        v.append(((u-.5)*L,side*half(u)*.992,D+sheer(u)+.005))
    if i<stations:
        a=i*2
        f.append((a,a+2,a+3,a+1))
mesh('Weather deck',v,f,'deck' if dd else 'timber')

# Low submerged bow bulb, smoothly joined under the raked stem.
if bb:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=10,location=(L*.459,0,-H*.34))
    bulb=bpy.context.object
    bulb.scale=(.48,.135,.16)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    register(bulb,'Submerged bow bulb','red',smooth=True)

def ground_tackle(side):
    # Tangent chain run. Both the pipe and the outboard edge of the
    # windlass must clear the rails on the narrow destroyer forecastle.
    pipe = L * .442
    drum = L * .384
    deck = D + sheer(.884) + .005
    feed = half(.942) * .61
    radius = min(feed * .39, .073)
    centre = side * (feed - radius)
    y = side * feed
    pitch = .030 if dd else .027 if not bb else .026
    run = pipe - drum
    count = round(run / pitch)
    pitch = run / count
    level = deck + pitch * 1.16

    def bearing(name, x, y, r, low, high, mat):
        rod(name, (x, y, deck + low), (x, y, deck + high), r, mat, 16)

    # Vertical wildcat with a recessed chain seat and flanged warping head.
    bearing('Windlass foundation', drum, centre, radius * 1.38, -.004, .012, 'paint')
    bearing('Cable lifter flange', drum, centre, radius * 1.22, .012, .019, 'edge')
    bearing('Cable lifter', drum, centre, radius * .90, .019, .052, 'dark')
    bearing('Cable lifter flange', drum, centre, radius * 1.22, .052, .06, 'edge')
    bearing('Warping head', drum, centre, radius * .78, .06, .10, 'paint')
    bearing('Capstan crown', drum, centre, radius, .10, .111, 'edge')
    bearing('Clutch', drum, centre, radius * .44, .111, .12, 'dark')
    bearing('Chain pipe lip', pipe, y, .043, -.002, .015, 'edge')
    bearing('Chain pipe', pipe, y, .034, .015, .017, 'dark')
    box('Cable rubbing plate', (drum + run * .5, y, deck + .003),
        (run - .07, .052, .006), 'paint', 0)
    stop = drum + run * .32
    box('Chain stopper bed', (stop, y, deck + .01), (.102, .083, .018), 'edge', 0)
    for sign in [-1, 1]:
        box('Chain stopper cheek', (stop, y + sign * .027, deck + .036),
            (.082, .012, .052), 'paint', 0)
    rod('Stopper pin', (stop, y - .04, deck + .057),
        (stop, y + .04, deck + .057), .009, 'dark')

    # Alternating links enter the hawse pipe forward and wrap the wildcat aft.
    turns = round(math.pi * radius * .5 / pitch)
    for i in range(-turns, count + 1):
        angle = min(i, 0) * math.pi * .5 / turns
        x = drum + max(i, 0) * pitch + radius * math.sin(angle)
        fy = centre + side * radius * math.cos(angle)
        z = level - (.014 if i == count else 0)
        bpy.ops.mesh.primitive_torus_add(major_segments=8, minor_segments=4,
            location=(x, fy, z), major_radius=pitch * .48, minor_radius=pitch * .12)
        link = bpy.context.object
        link.scale.x = 1.40
        link.rotation_euler.z = -side * angle
        if i % 2:
            link.rotation_euler.x = math.pi / 2
        register(link, 'Anchor chain link', 'dark')
    bearing('Spurling pipe', drum - radius, centre, .029, -.002, .018, 'dark')

    # Stockless anchor. Set the two palms against the flared shell at their
    # own stations so the forward fluke does not hang clear of the plating.
    x = L * .425
    z = deck - .129
    def skin(dx, dz, lift):
        width = half(.925 + dx / L) * (1 + (dz - .129) * .13)
        return x + dx, side * (width + lift), z + dz

    rod('Hawse collar', skin(0, 0, -.032), skin(0, 0, .021), .061, 'edge', 16)
    rod('Hawse throat', skin(0, 0, .021), skin(0, 0, .026), .045, 'dark', 16)
    rod('Anchor shank', skin(0, 0, .028), skin(-.072, -.176, .030), .018, 'dark')
    rod('Anchor crown', skin(-.16, -.149, .03), skin(.016, -.199, .03), .022, 'dark')
    for sign in [-1, 1]:
        dx, dz = -.072 + sign * .073, -.174 - sign * .021
        shape = [(dx - .018, dz - .012), (dx + .018, dz - .012),
                 (dx + .038, dz + .028), (dx + .023, dz + .113), (dx - .033, dz + .025)]
        points = [skin(a, b, .019) for a, b in shape] + [skin(dx, dz + .027, .056)]
        mesh('Anchor fluke', points, [(4, 3, 2, 1, 0)] +
             [(j, (j + 1) % 5, 5) for j in range(5)], 'dark')


for side in [-1,1]:
    rail_height = 1.05 / unit
    for tier in [rail_height*.5, rail_height]:
        for i in range(62):
            u=.025+.95*i/62
            t=.025+.95*(i+1)/62
            rod('Safety rail',((u-.5)*L,side*half(u)*.975,D+sheer(u)+tier),((t-.5)*L,side*half(t)*.975,D+sheer(t)+tier),.035/unit,'edge',5)
    for i in range(63):
        u=.025+.95*i/62
        x=(u-.5)*L
        y=side*half(u)*.975
        z=D+sheer(u)
        rod('Rail stanchion',(x,y,z),(x,y,z+rail_height),.05/unit,'edge',5)
    # Thin longitudinal strake outlines and subtle scupper apertures.
    for i in range(34):
        u=.12+i*.022
        x=(u-.5)*L
        box('Scupper',(x,side*(half(u)-.0045),H*.395+sheer(u)),(.042,.009,.012),'dark',0)
    # Recessed scuttles, projected on the same flared sections as the shell.
    for i in range(48):
        u = .07 + .018*i
        if i % 8 == 7 or .38 < u < .56:
            continue
        x = (u-.5)*L - max(0, (u-.78)/.22)**3*.104
        z = H*.24 + sheer(u)*.36/.56
        y = side*half(u)*.981
        rod('Side light', (x,y-side*.009,z), (x,y+side*.006,z), .19/unit, 'dark', 8)
    for level in [.16, .347]:
        strip = []
        for i in range(69):
            u = .16+i*.01
            x = (u-.5)*L - max(0,(u-.78)/.22)**3*(.44-level)*.52
            y = side*half(u)*(.974 if level < .2 else .996)
            z = H*level + sheer(u)*(level+.12)/.56
            ridge = side*min(W*.5,abs(y)+.006)
            strip.extend([(x,y,z-.004),(x,ridge,z),(x,y,z+.004)])
        mesh('Shell strake',strip,[(j,j+1,j+4,j+3) for j in range(204) if j%3!=2],'edge')
    for u in [.12,.25,.76,.87]:
        x=(u-.5)*L
        y=side*half(u)*.77
        z=D+sheer(u)
        box('Bollard foot',(x,y,z+.008),(.14,.09,.017),'dark',.005)
        for dx in [-.044,.044]:
            rod('Mooring bollard',(x+dx,y,z),(x+dx,y,z+.065),.021,'paint',12)
            rod('Bollard rim',(x+dx,y,z+.06),(x+dx,y,z+.074),.029,'edge',12)
    ground_tackle(side)
    # Stern propeller shafts and rudders are visible when orbiting below deck.
    for station, offset in ([(.45,.21)] if dd else [(.455,.125),(.425,.30)]):
        x, y, z = -L*station, side*W*offset, -draft*.706
        rod('Propeller shaft',(-L*.32,y*.75,-draft*.55),(x,y,z),.016,'edge',10)
        rod('Screw hub',(x-.04,y,z),(x+.05,y,z),.027,'edge',12)
        rod('Shaft bracket',(x+.12,y,z),(x+.14,y*.58,-draft*.15),.013,'red')
        for i in range(3):
            blade = []
            for r, sweep, chord in [(.04,0,.036),(.18,.035,.087),(.255,.09,.064),(.28,.125,.01)]:
                for sign in [-1,1]:
                    angle = i*math.tau/3 + side*(sweep+sign*chord)/r
                    blade.append((x+sign*chord*draft*.66,y+r*draft*math.cos(angle),z+r*draft*math.sin(angle)))
            screw = mesh('Swept screw',blade,[(j,j+1,j+3,j+2) for j in (0,2,4)],'edge',True)
            screw.modifiers.new('Blade thickness','SOLIDIFY').thickness = .005
for station in ([.477,.435] if bb else [.475]):
    rod('Rudder stock',(-L*station,0,-draft*.03),(-L*station,0,-draft*.42),.024,'red')
    box('Rudder',(-L*station,0,-draft*.61),(.18,.022,draft*.56),'red',.016)

# A modular pagoda bridge: all coordinates relative to its deck seat.
active='bridge'
def deckhouse(name, x, z, length, beam, height, cut, taper=1, mat="paint"):
    """Chamfer the forward shoulders and rake the walls about the deck centre."""
    a, b = length / 2, beam / 2
    aft = cut * .55
    outline = [
        (-a, -b + aft), (-a + aft, -b), (a - cut, -b), (a, -b + cut),
        (a, b - cut), (a - cut, b), (-a + aft, b), (-a, b - aft),
    ]
    vertices = [(x + u * scale, v * scale, z + dz)
                for dz, scale in [(-height / 2, 1), (height / 2, taper)]
                for u, v in outline]
    faces = [tuple(reversed(range(8))), tuple(range(8, 16))]
    faces.extend((i, (i+1)%8, (i+1)%8+8, i+8) for i in range(8))
    return mesh(name, vertices, faces, mat, bevel=min(.007, height / 5))


if not bb:
    # Compact destroyer wheelhouse vs a tall, broad cruiser command tower.
    levels = ([(.00,.29,.84,.66), (.29,.52,.63,.56)] if dd else
              [(.00,.32,1.08,.85), (.32,.62,.86,.79), (.62,.87,.71,.65), (.87,1.12,.58,.58)])
    for i, (base, top, length, beam) in enumerate(levels):
        x = -.085 + i*.045
        deckhouse('Command deck', x, (base+top)/2, length, beam, top-base, .13, .96)
        deckhouse('Gallery', x, top, length+.086, beam+.144, .033, .135, mat='edge')
        for side in [-1,1]:
            for j in range(4):
                box('Scuttle', (x-.16+j*.088, side*beam*.488, top-.091), (.054,.014,.045), 'glass', 0)
            for j in range(5):
                px = x-.21+j*.096
                py = side*(beam*.5+.059)
                rod('Gallery post', (px,py,top), (px,py,top+.072), .005, 'edge', 5)
            rod('Gallery rail', (x-.21,py,top+.072), (x+.174,py,top+.072), .006)
            rod('Knee brace', (x,side*.17,base+.05), (x,py,top-.019), .018)
    z = levels[-1][1]
    deckhouse('Pilot house', .065,z+.078,.54,.51,.14,.087)
    deckhouse('Wraparound wheelhouse windows', .065,z+.174,.54,.51,.064,.087,mat='glass')
    deckhouse('Visor', .065,z+.23,.59,.57,.046,.103,mat='edge')
    for j in range(6):
        y = -.17+j*.068
        rod('Window mullion', (.336,y,z+.14), (.336,y,z+.21), .007, 'edge', 6)
    rod('Director', (0,0,z+.25), (0,0,z+.365), .105, 'paint', 16)
    span = .32 if dd else .48
    rod('Rangefinder', (0,-span,z+.37), (0,span,z+.37), .038, 'edge', 12)
    peak = 1.68 if dd else 2.14
    rod('Mast', (-.344,0,.1), (-.40,0,peak), .016, 'paint')
    for side in [-1,1]:
        box('Optical hood', (0,side*span,z+.37),(.10,.09,.095),'paint',.009)
        rod('Lens', (.05,side*span,z+.37), (.062,side*span,z+.37), .028, 'glass')
        rod('Tripod', (-.43,side*.26,.21), (-.40,0,peak-.21), .014)
        rod('Signal yard', (-.40,0,peak-.25), (-.40,side*.54,peak-.25), .012)
        rod('Stay', (-.40,0,peak), (-.40,side*.54,peak-.25), .004, 'dark', 5)
        for j in range(3):
            rod('Halyard', (-.40,side*(.36+j*.07),peak-.25),
                (-.18,side*(.24+j*.04),z+.012), .003, 'edge', 5)
        for j in range(4):
            x = -.106+j*.094
            rod('Side mullion', (x,side*.255,z+.14), (x,side*.255,z+.21), .007, 'edge', 6)
        rod('Lookout wing', (.035,side*.342,z-.034), (.035,side*.342,z+.083), .101, 'paint', 16)
        rod('Lookout well', (.035,side*.342,z+.083), (.035,side*.342,z+.086), .087, 'dark', 16)
        if not dd:
            rod('Searchlight mount', (-.17,side*.40,.635), (-.17,side*.40,.756), .018)
            rod('Searchlight', (-.216,side*.40,.756), (-.114,side*.40,.756), .055, 'paint', 16)
            rod('Searchlight glass', (-.114,side*.40,.756), (-.11,side*.40,.756), .049, 'glass', 16)
    if not dd:
        rod('Aft yard', (-.39,-.38,peak-.46), (-.39,.38,peak-.46), .011)
        for i in range(9):
            y = -.19+i*.0475
            rod('Aerial', (-.4,y,peak-.158), (-.4,y,peak-.027), .005, 'edge', 5)
        for h in [.158,.027]:
            rod('Aerial frame', (-.40,-.20,peak-h), (-.40,.20,peak-h), .008)
else:
    deckhouse("Armored conning base", 0, .20, .76, .68, .40, .17, .94)
    deckhouse("Tower core", -.07, .76, .39, .39, .98, .09, .85)
    deckhouse("Lower chart house", .045, .51, .67, .62, .23, .12)
    deckhouse("Signal and operations deck", -.025, .79, .57, .57, .30, .095)
    deckhouse("Aft communications room", -.35, .20, .48, .58, .38, .075)
    # Enclosed fore lookout with a wraparound slit and an overhanging splinter roof.
    for z, radius, height, material in [(.19, .174, .37, 'paint'), (.377, .165, .04, 'dark'),
                                         (.408, .18, .026, 'edge')]:
        rod('Conning station', (.30, 0, z-height/2), (.30, 0, z+height/2), radius, material, 24)
    for i in range(7):
        angle = (i-3)*.46
        x, y = .30+.166*math.cos(angle), .166*math.sin(angle)
        rod('Slit mullion', (x, y, .35), (x, y, .40), .006, 'edge', 6)
    for side in [-1,1]:
        # Enclosed wings, supporting brackets and ventilators replace empty terraces.
        box('Bridge wing',(.04,side*.349,.423),(.31,.21,.065),'paint',.012)
        for x in [-.10,.14]:
            rod('Wing brace',(x,side*.21,.21),(x,side*.46,.40),.013,'paint',8)
        for x in [-.22,-.09,.04,.17]:
            box('Signal deck glazing',(x,side*.288,.84),(.077,.009,.056),'glass',.002)
            box('Chart room glazing',(x,side*.314,.55),(.077,.009,.052),'glass',.002)
        for z in [.13,.17,.21,.25]:
            box('Conning ventilation',(-.36,side*.296,z),(.21,.009,.014),'dark',.001)
        box('Watertight door',(.02,side*.328,.19),(.093,.016,.18),'edge',.014)
        rod('Door handle',(.02,side*.344,.18),(.052,side*.344,.18),.005,'dark',6)
    for z,a,b in [(.39,.82,.76),(.66,.67,.72),(.96,.73,.85),(1.25,.61,.65)]:
        deckhouse('Observation platform', 0, z, a, b, .038, .11, mat='edge')
        deckhouse('Platform coaming', 0, z-.025, a-.035, b-.035, .018, .10, mat='dark')
        for side in [-1,1]:
            for i in range(7):
                x=-a*.39+i*(a*.89-.10)/6
                rod('Platform guard post',(x,side*b*.46,z),(x,side*b*.46,z+.075),.004)
            rod('Platform guard rail',(-a*.39,side*b*.46,z+.075),(a*.5-.10,side*b*.46,z+.075),.004)
    # The window band follows all three faces of the pilot house.
    deckhouse('Navigation bridge', .06, 1.032, .55, .58, .11, .10)
    deckhouse('Wheelhouse glazing', .06, 1.12, .55, .58, .072, .10, mat='glass')
    deckhouse('Armored visor', .06, 1.19, .59, .62, .073, .11, mat='paint')
    for side in [-1, 1]:
        for i in range(6):
            x = -.166 + i*.08
            rod('Window frame', (x, side*.29, 1.076), (x, side*.29, 1.16), .009, 'edge', 6)
        for i in range(2):
            rod('Corner frame', (.235+i*.05, side*(.29-i*.05), 1.076),
                (.235+i*.05, side*(.29-i*.05), 1.16), .009, 'edge', 6)
        for z, x in [(.54, .38), (.84, .26)]:
            for i in range(3):
                box('Forward port', (x+.003, side*(.035+i*.058), z), (.009,.045,.048), 'glass', 0)
        for i in range(3):
            x = -.14+i*.133
            rod('Exposed steam line', (x, side*.344, .035), (x, side*.344, .345), .009, 'edge')
        # Rounded wing shields and gussets outside the binocular stations.
        rod('Wing shield', (.04,side*.39,.45), (.04,side*.39,.55), .13, 'paint', 20)
        rod('Wing lip', (.04,side*.39,.55), (.04,side*.39,.565), .132, 'edge', 20)
        rod('Lookout well', (.04,side*.39,.565), (.04,side*.39,.568), .115, 'dark', 20)
    for i in range(6):
        y = -.19 + i*.076
        rod('Windshield frame', (.335,y,1.076), (.335,y,1.16), .009, 'edge', 6)
    rod('Director pedestal',(0,0,1.27),(0,0,1.43),.14,'paint',20)
    rod('Optical rangefinder',(0,-.57,1.46),(0,.57,1.46),.054,'edge',16)
    for side in [-1,1]:
        box('Rangefinder hood',(0,side*.56,1.47),(.15,.13,.14),'paint',.02)
        rod('Tripod mast foot',(-.3,side*.26,.50),(-.34,0,1.93),.016,'edge')
    deckhouse('Director cupola', 0, 1.455, .32, .36, .175, .075, .8)
    rod('Director crown', (0,0,1.54), (0,0,1.572), .106, 'edge', 16)
    for side in [-1, 1]:
        for y in [.22, .42, .49]:
            rod('Optical collar', (0,side*y,1.46), (0,side*(y+.019),1.46), .062, 'dark', 12)
        rod('Objective rim', (.07,side*.56,1.47), (.09,side*.56,1.47), .052, 'edge', 12)
        rod('Objective glass', (.09,side*.56,1.47), (.093,side*.56,1.47), .04, 'glass', 12)
        rod('Mast rear leg', (-.545,side*.205,.39), (-.34,0,1.97), .018, 'paint')
        for i in range(5):
            t, u = i/5, (i+1)/5
            rod('Lattice brace', (-.545+.205*t,side*.205*(1-t),.39+1.58*t),
                (-.30-.04*u,side*.26*(1-u),.50+1.43*u), .009, 'edge', 6)
        rod('Signal yard support', (-.34,0,1.61), (-.34,side*.52,1.84), .009, 'edge', 6)
        for i in range(3):
            rod('Signal halyard', (-.34,side*(.46+i*.082),1.84),
                (-.30,side*(.29+i*.038),.98), .0028, 'edge', 5)
    # Open grid aerial with a trussed, rotating director mount.
    rod('Aerial spindle', (-.34,0,1.85), (-.34,0,2.08), .032, 'paint', 12)
    for i in range(11):
        y = -.28+i*.056
        rod('Aerial element', (-.302,y,1.94), (-.302,y,2.105), .004, 'edge', 5)
    for z in [1.94, 2.02, 2.105]:
        rod('Aerial frame', (-.302,-.285,z), (-.302,.285,z), .007, 'paint', 6)
        for side in [-1, 1]:
            rod('Aerial brace', (-.37,0,z), (-.302,side*.26,z), .005, 'dark', 5)
    rod('Mast',(-.34,0,.4),(-.34,0,2.11),.014,'edge')
    rod('Yardarm',(-.34,-.67,1.84),(-.34,.67,1.84),.01,'dark')
    for side in [-1,1]:
        rod('Aerial rigging',(-.34,side*.66,1.84),(-.34,0,2.11),.002,'dark',4)
    for i in range(16):
        z=.4+i*.052
        rod('Ladder rung',(-.277,-.048,z),(-.277,.048,z),.004,'edge',6)

    # Optical instruments, shielded lookout tubs and structural supports make the
    # bridge read as working naval architecture rather than a stack of boxes.
    for side in [-1,1]:
        rod('Lookout pedestal',(.03,side*.40,.52),(.03,side*.40,.65),.021,'paint',10)
        rod('Binocular crossbar',(.03,side*.36,.66),(.03,side*.44,.66),.018,'dark',10)
        for dy in [-.033,.033]:
            rod('Binocular tube',(.015,side*.40+dy,.66),(.105,side*.40+dy,.66),.017,'edge',10)
        # A recessed searchlight behind a protective hood, no emissive night beam.
        rod('Searchlight yoke',(-.23,side*.35,.97),(-.23,side*.35,1.075),.018,'paint',10)
        rod('Searchlight casing',(-.26,side*.35,1.085),(-.15,side*.35,1.085),.057,'paint',20)
        rod('Searchlight lens',(-.147,side*.35,1.085),(-.144,side*.35,1.085),.047,'glass',20)
        for z in [.40,.67,.97]:
            for x in [-.22,.22]:
                rod('Observation deck diagonal',(x,side*.19,z-.13),(x,side*.35,z-.01),.009,'paint',6)
    # Access stairs land at the aft edge of the signal deck.
    for y in [-.345, -.221]:
        rod('Stair stringer', (-.549,y,.38), (-.314,y,.68), .011, 'paint', 6)
        rod('Stair rail', (-.549,y,.47), (-.314,y,.77), .006, 'edge', 6)
        for x,z in [(-.549,.38), (-.314,.68)]:
            rod('Stair post', (x,y,z), (x,y,z+.09), .006, 'edge', 6)
    for i in range(7):
        box('External stair tread', (-.54+i*.037,-.283,.40+i*.046), (.05,.13,.012), 'edge', 0)

# Gun housing only. Gameplay creates the requested number of barrels separately.
# Blender +Y front becomes Three.js -Z front.
# An open signal deck with sheltered instruments and braced cantilevers.
wing_z = .96 if bb else levels[-1][1]
wing_x = -.19 if bb else -.145
wing_y = .445 if bb else (.373 if dd else .43)
for side in [-1,1]:
    y = side*wing_y
    box('Signal deck extension',(wing_x,y*.78,wing_z),(.23,.26,.032),'edge')
    for dx in [-.085,.085]:
        rod('Wing gusset',(wing_x+dx,y*.49,wing_z-.235),(wing_x+dx,y,wing_z),.014,'paint')
    for height, radius, mat in [(0,.106,'paint'),(.082,.109,'edge'),(.094,.095,'dark')]:
        rod('Signal shield',(wing_x,y,wing_z+height),(wing_x,y,wing_z+height+(.084 if not height else .012)),radius,mat,20)
    rod('Optical pedestal',(wing_x,y,wing_z+.10),(wing_x,y,wing_z+.18),.024,'edge')
    for dx, radius, mat in [(-.059,.059,'paint'),(.035,.064,'edge'),(.05,.052,'glass')]:
        rod('Signal lamp',(wing_x+dx,y,wing_z+.199),(wing_x+dx+(.095 if dx<0 else .016),y,wing_z+.199),radius,mat,16)
    for dy in [-.067,.067]:
        rod('Lamp yoke',(wing_x,y,wing_z+.134),(wing_x,y+dy,wing_z+.195),.009)
    # Slit louvers and access doors break up the exposed lower storeys.
    if not bb:
        for i,(base,top,length,beam) in enumerate(levels[:-1]):
            x = -.085+i*.045
            for j in range(4):
                box('Air register',(x-.025,side*beam*.498,base+.055+j*.026),(.233,.01,.014),'dark',0)
            box('Dogged door',(x+.212,side*beam*.488,base+.114),(.088,.022,.21),'edge',.009)
            rod('Door port',(x+.212,side*beam*.49,base+.159),(x+.212,side*(beam*.49+.014),base+.159),.023,'glass',10)
            for dx in [-.26,.16]:
                rod('Deck knee',(x+dx,side*beam*.479,base+.03),(x+dx,side*(beam*.50+.06),top-.012),.012,'edge')
    else:
        for x in [.134,.23]:
            rod('Bearing stand',(x,side*.348,.96),(x,side*.348,1.075),.014)
            for dy in [-.014,.014]:
                rod('Binocular',(x-.028,side*.348+dy,1.075),(x+.035,side*.348+dy,1.09),.012,'dark')

# Trussed masthead platform, lookout cage and radio whips.
mast_x, mast_z = (-.34,1.64) if bb else (-.4,peak-.33)
box('Masthead platform',(mast_x,0,mast_z),(.19,.355,.025),'paint')
for side in [-1,1]:
    rod('Platform brace',(mast_x,0,mast_z-.17),(mast_x,side*.161,mast_z),.011)
    rod('Yard truss',(mast_x,side*.165,mast_z),(mast_x,side*(.56 if bb else .54),mast_z+(.20 if bb else .08)),.006)
    rod('Whip aerial',(mast_x,side*.16,mast_z),(mast_x-.026,side*.16,mast_z+(.24 if dd else .32)),.004,'dark',5)
    for x in [mast_x-.084,mast_x+.084]:
        rod('Cage stanchion',(x,side*.162,mast_z),(x,side*.162,mast_z+.075),.005)
        rod('Cage rail',(x,0,mast_z+.075),(x,side*.162,mast_z+.075),.005)
    rod('Return rail',(mast_x-.084,side*.162,mast_z+.075),(mast_x+.084,side*.162,mast_z+.075),.005)

active='turret'
outline=[(-.35,-.29),(.35,-.29),(.40,.10),(.28,.35),(-.28,.35),(-.40,.10)]
if dd:
    outline = [(-.34,-.29),(.34,-.29),(.36,.18),(.23,.35),(-.23,.35),(-.36,.18)]
elif not bb:
    outline = [(-.31,-.32),(.31,-.32),(.37,.08),(.26,.35),(-.26,.35),(-.37,.08)]
v=[(x,y,.07) for x,y in outline]+[(x*.84,y*.83,.35) for x,y in outline]
f=[tuple(reversed(range(6))),tuple(range(6,12))]+[(i,(i+1)%6,(i+1)%6+6,i+6) for i in range(6)]
mesh('Sloped armored gunhouse',v,f,'paint',False,.016)
rod('Turret race',(0,0,-.05),(0,0,.075),.365,'dark',32)
box('Roof access hatch',(0,-.08,.36),(.20,.15,.025),'edge',.012)
for side in [-1,1]:
    box('Sighting hood',(side*.31,-.08,.31),(.11,.19,.10),'paint',.012)
    box('Optical aperture',(side*.31,.02,.31),(.067,.008,.038),'glass',.001)
    for i in range(4):
        box('Rear ventilation slit',(side*(.14+i*.04),-.286,.17),(.017,.009,.074),'dark',.002)

# A stepped rotating skirt, roof plating, side periscopes and maintenance rails.
rod('Race skirt', (0,0,-.024), (0,0,.057), .372, 'paint', 32)
rod('Seal rim', (0,0,.052), (0,0,.066), .376, 'edge', 32)
for side in [-1, 1]:
    rod('Roof seam', (side*.177,-.224,.352), (side*.177,.282,.352), .004, 'edge', 5)
    rod('Sight hood', (side*.218,.072,.345), (side*.218,.072,.386), .049, 'paint', 12)
    box('Sight slit', (side*.218,.12,.37), (.052,.009,.016), 'glass', 0)
    for i in range(4):
        x = side*(.395-i*.013)
        rod('Service rail foot', (x-.035*side,-.20,.12+i*.056), (x,-.20,.12+i*.056), .005, 'edge', 6)
        rod('Service rail', (x,-.20,.12+i*.056), (x,-.095,.12+i*.056), .005, 'edge', 6)
    for y in [-.16, .16]:
        rod('Roof stanchion', (side*.28,y,.33), (side*.28,y,.394), .005, 'edge', 6)
    rod('Roof grab rail', (side*.28,-.16,.394), (side*.28,.16,.394), .006, 'edge', 6)

active='barrel'
# A separate, hollow stepped gun tube. One instance per *actual* game barrel.
# Rings run along Blender +Y (Three -Z); the muzzle has real inner geometry.
rings=[(.19,.061),(.28,.059),(.42,.052),(.43,.044),(.74,.037),(.75,.033),(1.22,.026),(1.25,.027),(1.25,.019),(1.16,.018)]
v=[]
f=[]
for y,r in rings:
    for i in range(24):
        a=i*math.tau/24
        v.append((math.cos(a)*r,y,.23+math.sin(a)*r))
for j in range(len(rings)-1):
    for i in range(24):
        a=j*24+i
        b=j*24+(i+1)%24
        f.append((a,b,b+24,a+24))
tube=mesh('Built-up rifled gun tube',v,f,'paint',True)
tube.data.materials.append(materials['dark'])
for poly in tube.data.polygons:
    if poly.index>=8*24:
        poly.material_index=1
rod('Recessed bore shadow',(0,1.153,.23),(0,1.156,.23),.018,'dark',24)
bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=10,location=(0,.335,.23))
bag=bpy.context.object
bag.scale=(.076,.106,.074)
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
# Soft irregular canvas folds, distinct from the metal gun tube.
for vertex in bag.data.vertices:
    angle=math.atan2(vertex.co.z,vertex.co.x)
    factor=1+.065*math.sin(angle*10+vertex.co.y*30)
    vertex.co.x*=factor
    vertex.co.z*=factor
register(bag,'Canvas blast bag','dark',smooth=True)

active='funnel'
# Raked oval uptake with an open soot-dark mouth, reinforcing bands and pipes.
for level, radius, z in [('body',1,0),('lip',1.03,.89)]:
    verts=[]
    faces=[]
    for h,r in ([(0,1),(.88,.87),(.94,.90)] if level=='body' else [(0,1),(.065,1)]):
        for i in range(40):
            angle=i*math.tau/40
            verts.append((math.cos(angle)*.42*r*radius-(h+z)*.16,math.sin(angle)*.255*r*radius,h+z))
    rings=len(verts)//40
    for j in range(rings-1):
        for i in range(40):
            a=j*40+i
            b=j*40+(i+1)%40
            faces.append((a,b,b+40,a+40))
    mesh('Raked funnel '+level,verts,faces,'paint' if level=='body' else 'dark',True)
box('Uptake casing',(0,0,.07),(.88,.61,.14),'paint',.04)
box('Exhaust darkness',(-.12,0,.84),(.57,.32,.008),'dark',.07)
for z in [.24,.53,.76]:
    for i in range(40):
        a=i*math.tau/40
        b=(i+1)*math.tau/40
        r=1-z*.14
        rod('Funnel reinforcing band',(math.cos(a)*.425*r-z*.16,math.sin(a)*.26*r,z),(math.cos(b)*.425*r-z*.16,math.sin(b)*.26*r,z),.006,'edge',6)
for side in [-1,1]:
    rod('Steam pipe',(.29,side*.22,.05),(.20,side*.22,.77),.018,'edge',10)
    for i in range(9):
        box('Uptake louvre',(-.28+i*.062,side*.308,.085),(.034,.008,.061),'dark',.002)

# Recessed uptake, arched spark screen and external access ladder.
rod('Uptake shadow', (-.14,0,.87), (-.14,0,.88), .35, 'dark', 32).scale.y = .62
for i in range(-4, 5):
    x = i*.075
    span = .228 * math.sqrt(1-(x/.378)**2)
    for side in [-1, 1]:
        rod('Spark screen', (x-.15,side*span,.95), (x-.15,0,1.012), .007, 'dark', 6)
rod('Screen ridge', (-.523,0,1.012), (.225,0,1.012), .009, 'dark')
for side in [-1, 1]:
    rod('Ladder upright', (.45,side*.051,.14), (.245,side*.051,.919), .008, 'edge')
for i in range(15):
    x, z = .45-i*.0145, .14+i*.055
    rod('Ladder step', (x,-.051,z), (x,.051,z), .005, 'edge', 6)

# Paired steam lines and a service gallery below the soot-black cap.
gallery_z = .71 if bb else (.45 if dd else .59)
for side in [-1,1]:
    for x in ([-.21,-.145,.13] if bb else [-.165,.135]):
        rod('Relief pipe',(x,side*.26,.14),(x-.137,side*.237,.866),.021,'paint',10)
        rod('Pipe collar',(x-.132,side*.238,.84),(x-.138,side*.237,.868),.027,'edge',10)
        rod('Pipe bore',(x-.138,side*.237,.868),(x-.138,side*.237,.872),.016,'dark')
    mid = -.16*gallery_z
    box('Maintenance walk',(mid,side*.26,gallery_z),(.59,.124,.019),'edge',.004)
    for j in range(5):
        x = mid-.272+j*.136
        rod('Catwalk support',(x+.021,side*.15,gallery_z-.134),(x,side*.31,gallery_z),.01,'paint')
        rod('Safety post',(x,side*.312,gallery_z),(x,side*.312,gallery_z+.078),.005)
    for dz in [.04,.078]:
        rod('Guard wire',(mid-.272,side*.312,gallery_z+dz),(mid+.272,side*.312,gallery_z+dz),.005)
    if bb:
        continue
    # Suspended cutters taper to a raised stem. Keep davits above the casing.
    y = side*(.544 if dd else .608)
    height = .19 if dd else .247
    for x in [-.315,.265]:
        rod('Davit foot',(x,side*.242,.102),(x,side*.36,height+.215),.022,'paint')
        rod('Davit arm',(x,side*.36,height+.215),(x,y,height+.235),.02,'edge')
        rod('Boat fall',(x,y,height+.235),(x,y,height+.04),.005,'dark')
        rod('Davit stay',(x,side*.29,height+.009),(x,y,height+.235),.006)
    stations_boat = [(-.46,.075,.019),(-.29,.121,0),(.11,.127,0),(.322,.083,.017),(.47,.005,.049)]
    planks = []
    for x,b,rise in stations_boat:
        for width,up in [(-1,.096),(-.75,.022),(0,0),(.75,.022),(1,.096)]:
            planks.append((x,y+width*b,height+rise+up))
    mesh('Cutter hull',planks,[(i,i+1,i+6,i+5) for i in range(20) if i%5!=4]+[(4,3,2,1,0),(20,21,22,23,24)],'paint')
    mesh('Open cockpit',[planks[i] for i in [0,5,10,15,20,24,19,14,9,4]], [tuple(range(10))],'dark')
    for x in [-.29,-.14,.01,.16,.29]:
        box('Thwart',(x,y,height+.101),(.043,.185,.012),'edge',0)
    for sign in [-1,1]:
        for a,b in zip(stations_boat,stations_boat[1:]):
            rod('Gunwale',(a[0],y+sign*a[1],height+.096+a[2]),(b[0],y+sign*b[1],height+.096+b[2]),.009)

# Export evaluated Blender meshes, grouped by material to bound runtime draw calls.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from mesh_export import export_parts  # noqa: E402

kit={'dimensions':spec,'version':3,'generator':'Blender '+bpy.app.version_string,'referenceLength':L,'freeboardRatio':FREEBOARD,'parts':export_parts(collections)}
(OUT/f'{kind}-kit.json').write_text(json.dumps(kit,separators=(',',':')),encoding='utf8')
print('EXPORTED', {k:sum(len(g['indices'])//3 for g in v) for k,v in kit['parts'].items()})

# Show an assembled reference ship on opening the .blend, with reusable source
# collections linked by instances. The game's actual loadout remains authoritative.
for col in collections.values():
    bpy.context.scene.collection.children.unlink(col)
def instance(name, part, pos, angle=0):
    obj=bpy.data.objects.new(name,None)
    obj.instance_type='COLLECTION'
    obj.instance_collection=collections[part]
    if not bb and part in ("turret", "barrel"):
        scale = .49 if dd else .69
        obj.scale = (scale, scale, scale)
    obj.location=pos
    obj.rotation_euler.z=angle
    bpy.context.scene.collection.objects.link(obj)
instance('Reference hull','hull',(0,0,0))
instance('Reference bridge','bridge',(.95,0,D))
for x in ([-1.6] if bb else [-.38,-1.94]):
    instance('Reference funnel','funnel',(x,0,D))
for x in [-4.7,2.4,4.8]:
    angle=math.pi/2 if x<0 else -math.pi/2
    seat=D+sheer(x/L+.5)
    instance('Reference gunhouse','turret',(x,0,seat),angle)
    for offset in [-.18,0,.18] if bb else ([-.054,.054] if dd else [-.076,.076]):
        instance('Reference gun barrel','barrel',(x+math.cos(angle)*offset,math.sin(angle)*offset,seat),angle)
bpy.context.scene.world.color=(.18,.18,.18)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_distance=17
            area.spaces.active.region_3d.view_location=(0,0,.6)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/f'{kind}-kit.blend'))
