"""Offline Blender Cycles product study. Run with the local Blender Python module."""
import sys, os, time, json, math
from pathlib import Path
root=Path(__file__).resolve().parents[3]/'.cache'/'studforge-render'
os.chdir(root)
os.environ['BLENDER_USER_RESOURCES']=str(root/'settings')
os.environ['BLENDER_USER_EXTENSIONS']=str(root/'settings'/'extensions')
sys.path.insert(0,str(root/'blender'))
import bpy
from mathutils import Vector, Matrix
import numpy as np
TRIAL_EXPOSURE={'21318-1':-.08,'10179-1':-.24,'76139-1':-.05}
# One look for every library card, with no per-kit tuning.
LIBRARY={'samples':32,'width':960,'exposure':-.35,'view':'Khronos PBR Neutral','clear':.74,'black':.036,'lens':.7}
def render_kit(name,library=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    samples=LIBRARY['samples'] if library else 32
    res=LIBRARY['width'] if library else 1600
    tag='card' if library else 'studio'
    start=time.time()
    meta=json.loads((root/(name+'.json')).read_text())
    raw=(root/(name+'.bin')).read_bytes()
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.device='CPU'
    scene.cycles.samples=samples
    scene.cycles.use_adaptive_sampling=True
    scene.cycles.adaptive_threshold=.029
    scene.cycles.adaptive_min_samples=min(samples,10)
    scene.cycles.max_bounces=5
    scene.cycles.diffuse_bounces=2
    scene.cycles.glossy_bounces=3
    scene.cycles.transmission_bounces=4
    scene.cycles.transparent_max_bounces=7
    scene.cycles.sample_clamp_indirect=2.0
    scene.cycles.caustics_reflective=False
    scene.cycles.caustics_refractive=False
    scene.cycles.use_denoising=True
    scene.cycles.denoiser='OPENIMAGEDENOISE'
    scene.render.threads_mode='FIXED'
    scene.render.threads=os.cpu_count() if library else 8
    scene.render.resolution_x=res
    scene.render.resolution_y=round(res*250/320)
    scene.render.resolution_percentage=100
    scene.render.film_transparent=True
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    scene.render.image_settings.color_depth='8'
    scene.render.filepath=str(root/(name+'-'+tag+'.png'))
    scene.view_settings.view_transform=LIBRARY['view'] if library else 'AgX'
    scene.view_settings.look='None' if library else 'AgX - Medium High Contrast'
    scene.view_settings.exposure=LIBRARY['exposure'] if library else TRIAL_EXPOSURE[name]
    scene.world=bpy.data.worlds.new('Pearl daylight')
    scene.world.use_nodes=True
    bg=scene.world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value=(.73,.82,1,1)
    bg.inputs['Strength'].default_value=.43
    C=meta['camera']
    def xyz(a):
        return Vector((a[0],-a[2],a[1]))
    center=xyz(C['center'])
    view=xyz(C['direction'])
    right=xyz(C['right'])
    up=xyz(C['up'])
    span=C['width']
    # Three.js Y-up to Blender Z-up. One camera field covers exactly 640 scene pixels.
    scale=9.0/span
    root_mat=Matrix.Scale(scale,4) @ Matrix.Translation(-center) @ Matrix.Rotation(math.pi/2,4,'X')
    target=up*(-9*4/640)
    def add(label,data):
        o=bpy.data.objects.new(label,data)
        scene.collection.objects.link(o)
        return o
    def point(o,to):
        o.rotation_euler=(to-o.location).to_track_quat('-Z','Y').to_euler()
    cam=add('Matched orthographic camera',bpy.data.cameras.new('Product 70'))
    cam.location=target+view*18
    point(cam,target)
    cam.data.type='ORTHO'
    cam.data.ortho_scale=9
    scene.camera=cam
    def area(label,x,y,z,w,h,power,tint):
        light=bpy.data.lights.new(label,'AREA')
        lamp=add(label,light)
        light.shape='RECTANGLE'
        light.size=w
        light.size_y=h
        light.energy=power
        light.color=tint
        lamp.location=right*x+Vector((view.x,view.y,0)).normalized()*y+Vector((0,0,z))
        point(lamp,Vector((0,0,0)))
    area('Main silk', -4.8,3.9,6.3, 5.5,4.4, 850,(1,.928,.82))
    area('Sky strip', 2.8,-4.9,5.4, 7,.95, 680 if name=='21318-1' else 940,(.68,.83,1))
    area('Side window',5.5,1.7,2.7,2.9,5,380,(.84,.90,1))
    area('Warm edge',-4.7,-2.8,2.2,1.5,4.8,350,(1,.81,.64))
    area('Broad overhead',.4,.3,7.6,4.3,3.2,260,(1,1,1))
    if name=='21318-1':
        area('Cabin fill',-.3,5.6,.1, 4.8,2.8,165,(1,.9,.80))
    def color_convert(x):
        # The software preview stores the LDraw color after two linearizations.
        return max(0.,min(1.,x*12.92 if x<=.0031308 else 1.055*x**(1/2.4)-.055))
    materials=[]
    for j,p in enumerate(meta['materials']):
        m=bpy.data.materials.new('ABS %02d'%j)
        m.use_nodes=True
        n=m.node_tree.nodes
        l=m.node_tree.links
        shader=n.get('Principled BSDF')
        rgb=[color_convert(v) for v in p['col']]
        isrubber=p['rough']>.82
        if isrubber:rgb=[v*.65 for v in rgb]
        if library:
            # Black parts still need to separate from the dark library cards.
            rgb=[v+LIBRARY['black']*max(0,1-max(rgb)/.12) for v in rgb]
        elif max(rgb)<.055 and not isrubber:
            rgb=[max(.008,v*.52) for v in rgb]
        shader.inputs['Base Color'].default_value=(*rgb,1)
        shader.inputs['IOR'].default_value=1.47
        shader.inputs['Roughness'].default_value=.65 if isrubber else .255 if max(rgb)<.08 else .30
        shader.inputs['Metallic'].default_value=p['metal']
        shader.inputs['Coat Weight'].default_value=0 if isrubber else .16
        shader.inputs['Coat Roughness'].default_value=.18
        if isrubber:shader.inputs['Specular IOR Level'].default_value=.20
        if p['glass']>.05:
            shader.inputs['Roughness'].default_value=.08
            shader.inputs['Transmission Weight'].default_value=.82
            shader.inputs['Coat Weight'].default_value=.26
            if library:
                # Coloured lenses glow a little instead of reading as black holes.
                shader.inputs['Emission Color'].default_value=(*rgb,1)
                shader.inputs['Emission Strength'].default_value=LIBRARY['lens']*(.25+.75*(max(rgb)-min(rgb)))
            transparent=n.new('ShaderNodeBsdfTransparent')
            transparent.inputs[0].default_value=(*[.63+.37*v for v in rgb],1)
            mix=n.new('ShaderNodeMixShader')
            mix.inputs[0].default_value=LIBRARY['clear'] if library else .46
            l.new(shader.outputs[0],mix.inputs[1])
            l.new(transparent.outputs[0],mix.inputs[2])
            l.new(mix.outputs[0],n['Material Output'].inputs[0])
        # Tiny radiused ABS edges, shaded without changing piece silhouettes.
        if not isrubber and samples>=5:
            bevel=n.new('ShaderNodeBevel')
            bevel.inputs['Radius'].default_value=.027*scale
            bevel.samples=4
            l.new(bevel.outputs[0],shader.inputs['Normal'])
            l.new(bevel.outputs[0],shader.inputs['Coat Normal'])
        materials.append(m)
    # Reuse each part mesh across hundreds of linked instances.
    meshes=[]
    for i,g in enumerate(meta['geometries']):
        a=np.frombuffer(raw,dtype='<f4',count=g['count']*3,offset=g['offset']).reshape(-1,3)
        verts,idx=np.unique(np.round(a,5),axis=0,return_inverse=True)
        tri=idx.reshape(-1,3)
        tri=tri[(tri[:,0]!=tri[:,1])&(tri[:,0]!=tri[:,2])&(tri[:,1]!=tri[:,2])]
        me=bpy.data.meshes.new('Part %04d'%i)
        me.from_pydata(verts.tolist(),[],tri.tolist())
        me.update()
        me.materials.append(materials[0])
        # Keep hard edges sharp while smoothing low-poly cylinders and tires.
        me.set_sharp_from_angle(angle=math.radians(42))
        me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),dtype=np.bool_))
        meshes.append(me)
    for i,(gi,mi,*values) in enumerate(meta['instances']):
        mat=Matrix([values[k:k+4] for k in range(0,16,4)]).transposed()
        o=add('Block %05d'%i,meshes[gi])
        o.matrix_world=root_mat @ mat
        o.material_slots[0].link='OBJECT'
        o.material_slots[0].material=materials[mi]
    print('Blender',bpy.app.version_string,name,len(scene.objects),'objects, setup',time.time()-start,flush=True)
    bpy.ops.render.render(write_still=True)
    print('Elapsed',round(time.time()-start,1),'seconds',flush=True)

if __name__=='__main__':
    args=sys.argv[1:]
    if args and args[0]=='--library':
        for number,kit in enumerate(args[1:],1):
            render_kit(kit,library=True)
            print('CARD',kit,number,'of',len(args)-1,flush=True)
    else:
        if len(args)!=1 or args[0] not in TRIAL_EXPOSURE:
            raise ValueError('Choose one trial set number including -1')
        render_kit(args[0])
