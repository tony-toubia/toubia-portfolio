"""Rebuild the KC prototype prints and verify the helmet's insertion path.
Run from the project root with Python, numpy and manifold3d 3.3.2.
The CAD frame is right handed, Z up, facing -Y. Work in studs until STL export.
"""
import json
from pathlib import Path
import struct
import subprocess
import numpy as np
from manifold3d import CrossSection, Manifold as M, OpType

out = Path('public/studforge/designs')
def capture(player):
    return json.loads(subprocess.check_output(['node', 'scripts/studforge/gridiron-sculpt.mjs', player]))

profile = capture('mahomes')
seat, peg, height, half, corner, rim, recess, gap = [profile['mount'][k] for k in ('y','radius','height','half','corner','rim','recess','gap')]
assert height < recess and gap < corner and half-gap > peg
# Starting dimensions for a slip fit. Printer compensation needs a physical coupon.
bore = peg + 0.01
depth = height + .04

def fuse(parts):
    return M.batch_boolean(parts, OpType.Add)

def box(x, y, z, w, d, h):
    return M.cube((w,d,h), True).translate((x,y,z))

def pin(radius, lo, hi):
    return M.cylinder(hi-lo, radius, circular_segments=64).translate((0,0,lo))

def lathe(rings):
    return M.revolve(CrossSection([rings]), 96)

def ball(p,r):
    return M.sphere(r, 16).translate(p)

def tube(points,r):
    nodes = [ball(p,r) for p in points]
    return fuse([M.batch_hull([a,b]) for a,b in zip(nodes,nodes[1:])])

def sculpt(profile):
    # Fuse the actual rendered ellipsoids and close the open contour ends.
    solids = []
    for g in profile['primitives']:
        points = np.array(g['points'])
        stride = g['stride']
        if g['type']=='LatheGeometry':
            rings = [(abs(y)/.87,z) for _,y,z in points[:stride]]
            solids.append(lathe([(0,rings[0][1]), *rings, (0,rings[-1][1])]).scale((1,.87,1)))
        elif g['type']=='TubeGeometry':
            # Small overlaps keep the stroke watertight at the curved lips.
            sections = points.reshape(-1,stride,3)
            centers = sections[:,:-1].mean(axis=1)
            solids.append(tube(centers, np.linalg.norm(centers[0]-sections[0,0])))
        elif g['type']=='SphereGeometry':
            solids.append(M.hull_points(points))
    return fuse(solids)

def rounded(half_width, rounding, bottom, top):
    c=half_width-rounding
    return M.batch_hull([pin(rounding,bottom,top).translate((x,y,0))
                         for x in [-c,c] for y in [-c,c]])

def recess_at(z,root):
    # Rounded square resists twisting. The peg tip is below the rim.
    outside = rounded(half+rim,corner+rim,root,z+recess)
    pocket = rounded(half,corner,z,z+recess+.02)
    return (outside-pocket) + pin(peg,z-.06,z+height)

def roof_key(z,top):
    return rounded(half-gap,corner-gap,z,top)-socket(bore,z)

def helmet():
    # Monotone inner profile clears the hair all the way down. The roof has
    # a broad bearing boss around a blind socket with a flared lead-in.
    outer = [(0,1.92),(4.63,1.92),(4.78,2.12),(4.87,3.9),(4.88,6.4),
             (4.83,7.52),(4.58,8.19),(4.19,8.75),(3.64,9.26),(3.10,9.59),
             (2.28,9.86),(1.21,10.01),(0,10.06)]
    inner = [(0,1.5),(4.50,1.5),(4.50,7.34),(4.32,7.98),(3.96,8.52),
             (3.46,9.01),(2.92,9.34),(2.19,9.56),(1.1,9.71),(0,9.75)]
    dome = (lathe(outer)-lathe(inner)).scale((1,.885,1))
    # Rake the cheek guards back and roll the lower rim up behind the neck.
    window = box(0,-5.48,3.03,12,7.2,5.82)
    dome -= window
    dome -= box(0,5.0,1,12,8.4,2.2).rotate((11,0,0))
    dome += roof_key(seat,9.86)
    cage=[]
    for s in [-1,1]:
        # Ear openings pass through the side wall.
        hole=pin(.48,-1,1).rotate((0,90,0)).translate((4.66*s,-.08,3.95))
        rim=pin(.70,-.08,.08).rotate((0,90,0)).translate((4.85*s,-.08,3.95))
        dome = (dome + rim) - hole
        cage.append(tube([(s*4.61,-1.28,3.39),(s*4.63,-1.78,3.35),
                          (s*4.24,-3.36,2.53),(s*3.31,-4.24,2.23)],.145))
        cage.append(tube([(s*4.65,-1.2,2.44),(s*4.43,-2.91,1.51),(s*3.32,-4.24,1.24),
                          (s*3.31,-4.24,2.25)],.125))
        cage.append(tube([(s*1.98,-4.63,1.09),(s*1.98,-4.72,2.16)],.11))
    for z in [1.07,2.07]:
        cage.append(tube([(-3.34,-4.23,z+.17),(-2,-4.68,z+.07),(0,-4.92,z),
                          (2,-4.68,z+.07),(3.34,-4.23,z+.17)],.135))
    rail=fuse(cage)
    rail = rail.as_original()
    return dome.as_original()+rail, rail.original_id()

def socket(r,z):
    return pin(r,z-.2,z+depth)+M.cylinder(.06,r+.05,r,64).translate((0,0,z-.005))

def print_stl(name,part,mask_id=None):
    assert len(part.decompose())==1 and part.volume()>0, (name,[(b.volume(),b.bounding_box()) for b in part.decompose()][:6])
    assert part.num_tri()>0 and str(part.status())=='Error.NoError'
    mesh = part.scale((8,8,8)).to_mesh()
    header=b'StudForge prototype - millimeters'
    if mask_id is not None:
        # Sort the accent triangles last. Keep a plain-text count in the STL
        # header so one watertight, standard file also drives the two finishes.
        mask = np.repeat(np.array(mesh.run_original_id)==mask_id,np.diff(mesh.run_index)//3)
        assert 0 < np.sum(mask) < len(mask)
        header += (' mask=%d' % np.sum(mask)).encode()
    faces = mesh.vert_properties[mesh.tri_verts,:3]
    if mask_id is not None:
        faces=faces[np.argsort(mask,kind='stable')]
    normals = np.cross(faces[:,1]-faces[:,0],faces[:,2]-faces[:,0])
    lengths = np.linalg.norm(normals,axis=1)
    # STL stores float32. Drop only collapsed edges and verify closed, paired
    # triangle edges again at the exported precision.
    keep=lengths>0
    assert mask_id is None or keep.all()
    faces,normals,lengths=faces[keep],normals[keep],lengths[keep]
    _,indices=np.unique(faces.reshape(-1,3),axis=0,return_inverse=True)
    tris=indices.reshape(-1,3)
    edges=np.column_stack([tris.ravel(),np.roll(tris,1,axis=1).ravel()])
    assert len(np.unique(edges,axis=0))==len(edges)
    assert np.all(np.unique(np.sort(edges,axis=1),axis=0,return_counts=True)[1]==2)
    data=np.empty(len(faces),dtype=[('normal','<f4',3),('v','<f4',(3,3)),('attr','<u2')])
    data['v']=faces
    data['normal']=normals/lengths[:,None]
    data['attr']=0
    print(name,len(faces),round(part.volume()*.512,1),'cm3',flush=True)
    with (out/('kc-'+name+'.stl')).open('wb') as f:
        f.write(struct.pack('<80sI',header,len(faces)))
        f.write(data.tobytes())

# All dimensions use the same (X, -Z, Y) transform as the viewer. The zero
# planes are the wrist and glove contacts, not the STL minima.
def glove(left):
    s = 1 if left else -1
    # Six studs engage the ordinary 2 x 3 wrist brick above the cuff.
    cuff = box(.5*s,0,-.28,2.98,1.98,.56)
    for x in [-.5,.5,1.5]:
        for y in [-.5,.5]:
            cuff += pin(peg,-.04,height).translate((x*s,y,0))
    palm = M.sphere(1,36).scale((1.61,1.11,1.36)).translate((.16*s,0,-1.45))
    fingers = []
    for i in range(4):
        y=(i-1.5)*.65
        z=-2.47+.1*abs(i-1.4)
        fingers.append(tube([(s*1.22,y,-1.63),(s*.91,y,z),(s*.08,y,z-.08),(-s*.48,y,z+.17)],.364))
    fingers.append(tube([(-s*.8,-.55,-.69),(-s*1.37,-.69,-1.32),
                         (-s*1.38,-.37,-1.83),(-s*.87,.1,-2.04)],.427))
    if not left:
        palm += box(-1.6,0,-1.7,.8,1.94,1.04)
        for y in [-.5,.5]:
            palm += pin(peg,-.035,height).rotate((0,-90,0)).translate((-2,y,-1.7))
    padding=fuse([palm,*fingers]).simplify(.002).as_original()
    band=cuff.as_original()
    return padding+band,band.original_id()

def football():
    # Small alternating bumps give the leather a tactile grain. One flat
    # landing pad and two sockets keep the long axis indexed to the palm.
    def radius(z):
        return 1.43*(1-(z/2.9)**2)**.73
    cx = -1.025
    def point(z,theta,relief=0):
        r=radius(z)+relief
        return (cx-r*np.cos(theta),r*np.sin(theta),z)
    body = lathe([(0,-2.9),*[(radius(z),z) for z in np.linspace(-2.875,2.875,53)],(0,2.9)]).translate((cx,0,0))
    grain=[]
    for i,z in enumerate(np.linspace(-2.4,2.4,21)):
        count=int(24*radius(z))
        for j in range(count):
            a=(j+.5*(i%2))*2*np.pi/count
            p=point(z,a,-.043)
            if p[0]<-.18 and not (abs(z)<1.25 and np.cos(a)>.9):
                grain.append(M.sphere(.067,8).translate(p))
    body = fuse([body,*grain])-box(1,0,0,2,5,7)
    for y in [-.5,.5]:
        body -= socket(bore,0).rotate((0,-90,0)).translate((0,y,0))
    laces=[tube([point(z,0,.015) for z in np.linspace(-1.22,1.22,13)],.083)]
    for z in np.linspace(-1.02,1.02,8):
        laces.append(tube([point(z,a,.037) for a in [-.24,0,.24]],.071))
    stitches=fuse(laces).simplify(.0015).as_original()
    return body.simplify(.002).as_original()+stitches,stitches.original_id()

right_glove, right_ink = glove(False)
left_glove, left_ink = glove(True)
pigskin, lace_ink = football()
seated=right_glove ^ pigskin.translate((-2,0,-1.7))
assert abs(seated.volume())<1e-7,(seated.volume(),seated.bounding_box())
assert (right_glove ^ pigskin.translate((-2,.4,-1.7))).volume() > .001
print_stl('glove-right',right_glove,right_ink)
print_stl('glove-left',left_glove,left_ink)
print_stl('football',pigskin,lace_ink)

# Nominal envelope of a studded neck. Use the same socket fit on all eight studs.
base=box(0,0,.31,3.98,1.98,.62)
for x in [-1.5,-.5,.5,1.5]:
    for y in [-.5,.5]:
        base -= socket(bore,0).translate((x,y,0))
shell, mask_id=helmet()
shell=shell.simplify(.0001)
for player in profile['players']:
    design = profile if player == 'mahomes' else capture(player)
    assert design['mount'] == profile['mount']
    skull = sculpt(design)
    head = fuse([base,skull,recess_at(seat,7.85)]).set_tolerance(.0015).simplify(.0015)
    # Fill microscopic enclosed voids between overlapping curls.
    head, *voids = sorted(head.decompose(),key=lambda b:-b.volume())
    assert all(-.001 < b.volume() < 0 for b in voids), [(b.volume(),b.bounding_box()) for b in voids][:4]
    # Sample the insertion sweep, including mask and ear rims.
    print('hair',skull.bounding_box(),'clearance mm',skull.min_gap(shell,.5)*8,flush=True)
    assert skull.min_gap(shell,.5)>.02
    for lift in [0,.03,.1,.21,.5,1,2,3,4,5,6,7,8]:
        collision = (head ^ shell.translate((0,0,lift))).volume()
        assert collision < 1e-7,(lift,collision)
    print_stl(design['file'],head)
assert abs(shell.bounding_box()[2]-.935) < .00001
print_stl('shell',shell.translate((0,0,-.935)),mask_id)
# A small breakaway coupon uses the actual engagement depth and profile.
coupon = recess_at(.28,0).translate((-1,0,0))
coupon += box(1,0,.14,1.46,1.46,.28)+roof_key(.02,.55).rotate((180,0,0)).translate((1,0,.75))
coupon += box(0,0,.06,.76,.22,.12)
# A rotated key must hit the rim, not spin freely on the peg.
assert (recess_at(seat,7.85) ^ roof_key(seat,9.86).rotate((0,0,15))).volume() > .001
print_stl('fit',coupon)
