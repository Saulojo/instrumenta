"""Render de aprovação da casa de caldeira: fotografa a planta montada (caldeira/plant.py).

blender -b sources/work/planta.blend --python render_view.py -- saida.png "x,y,z,alvo x,alvo y,alvo z,lente mm" amostras exposicao
"""
import bpy,sys
from pathlib import Path
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).parent))
from lighting import light_plant, use_gpu
a=sys.argv[sys.argv.index('--')+1:]; out=a[0]; cam=[float(x) for x in a[1].split(',')]; samples=int(a[2]); exp=float(a[3])
sc=bpy.context.scene
light_plant(sc)
cd=bpy.data.cameras.new('c'); cd.lens=cam[6]; co_=bpy.data.objects.new('c',cd); sc.collection.objects.link(co_); co_.location=cam[:3]; co_.rotation_euler=(Vector(cam[3:6])-Vector(cam[:3])).to_track_quat('-Z','Y').to_euler(); sc.camera=co_
sc.render.engine='CYCLES'; sc.cycles.samples=samples; sc.cycles.use_denoising=True; sc.cycles.max_bounces=8
use_gpu(sc); sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=exp
sc.render.resolution_x=1600; sc.render.resolution_y=900; sc.render.image_settings.file_format='JPEG'; sc.render.image_settings.quality=90; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
