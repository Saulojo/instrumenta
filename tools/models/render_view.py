"""Render de aprovação da casa de caldeira: fotografa a planta montada (caldeira/plant.py).

blender -b sources/work/planta.blend --python render_view.py -- saida.png "x,y,z,alvo x,alvo y,alvo z,lente mm" amostras exposicao
"""
import bpy,sys
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; out=a[0]; cam=[float(x) for x in a[1].split(',')]; samples=int(a[2]); exp=float(a[3])
sc=bpy.context.scene
# luz
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.55,.72,1,1); bg.inputs[1].default_value=2.2
s=bpy.data.lights.new('sol','SUN'); s.energy=9; s.angle=.02; s.color=(1,.93,.82); so=bpy.data.objects.new('sol',s); sc.collection.objects.link(so); so.rotation_euler=Vector((-.55,.75,-.62)).to_track_quat('-Z','Y').to_euler()
for X in(-7.5,-2.5,2.5,7.5):
    for Y in(-4.6,2.9):
        l=bpy.data.lights.new('l','AREA'); l.shape='DISK'; l.size=.3; l.energy=150; l.color=(1,.95,.87); o=bpy.data.objects.new('l',l); sc.collection.objects.link(o); o.location=(X,Y,6.73)
cd=bpy.data.cameras.new('c'); cd.lens=cam[6]; co_=bpy.data.objects.new('c',cd); sc.collection.objects.link(co_); co_.location=cam[:3]; co_.rotation_euler=(Vector(cam[3:6])-Vector(cam[:3])).to_track_quat('-Z','Y').to_euler(); sc.camera=co_
sc.render.engine='CYCLES'; sc.cycles.samples=samples; sc.cycles.use_denoising=True; sc.cycles.max_bounces=8
pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='OPTIX'; pr.get_devices()
for d in pr.devices: d.use=d.type=='OPTIX'
sc.cycles.device='GPU'; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=exp
sc.render.resolution_x=1600; sc.render.resolution_y=900; sc.render.image_settings.file_format='JPEG'; sc.render.image_settings.quality=90; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
