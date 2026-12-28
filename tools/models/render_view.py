"""Render de aprovação da casa de caldeira: abre o galpão (caldeira/hall.py), põe os equipamentos e fotografa.

blender -b galpao.blend --python render_view.py -- saida.png "x,y,z,alvo x,alvo y,alvo z,lente mm" amostras exposicao
"""
import bpy,sys,math,numpy as np
from pathlib import Path
from mathutils import Vector,Matrix
a=sys.argv[sys.argv.index('--')+1:]; S=str(Path(__file__).resolve().parent/'sources/work'); out=a[0]; cam=[float(x) for x in a[1].split(',')]; samples=int(a[2]); exp=float(a[3])
sc=bpy.context.scene
def grab(path,names):
    with bpy.data.libraries.load(path) as (s,d): d.objects=[n for n in s.objects if n in names]
    r={o.name.split('.0')[0] if False else o.name:o for o in d.objects}
    for o in d.objects: sc.collection.objects.link(o)
    return d.objects
def world(o): 
    bpy.context.view_layer.update(); n=len(o.data.vertices); c=np.empty(n*3); o.data.vertices.foreach_get('co',c); c=c.reshape(-1,3); m=np.array(o.matrix_world); return c@m[:3,:3].T+m[:3,3]
P,V,T=[grab(S+'/pecas.blend',[n])[0] for n in('101.012','9000162780','Surface 844')]
for o in(P,V,T): o.data.transform(o.matrix_basis); o.matrix_basis=Matrix()
# bomba: flange de descarga em (-8.3,2.7), topo na altura do tubo
c=world(P); top=c[c[:,2]>c[:,2].max()-.012]; ctr=(top.min(0)+top.max(0))/2; f=1.12
P.data.transform(Matrix.Translation(-Vector(ctr))); P.scale=(f,)*3; P.location=(-8.3,2.7,1.1); c=world(P); P.location.z+=0; print('bomba base z',c[:,2].min().round(3),'x',c[:,0].min().round(2),c[:,0].max().round(2),'flange',(top.max(0)-top.min(0)).round(3))
base=c[:,2].min(); P.location.z+=0.28-base; print('descarga z',round(P.location.z,3))
def place(o,ref,rot,loc,s=1):
    o.data.transform(Matrix.Translation(-Vector(ref))); o.scale=(s,)*3; o.rotation_euler=(0,0,math.radians(rot)); o.location=loc
c=world(V); place(V,((c[:,0].min()+c[:,0].max())/2,(c[:,1].min()+c[:,1].max())/2,c[:,2].min()+.059),90,(-5.995,2.7,1.45),1.05)
c=world(T); r=((c[:,0].min()+c[:,0].max())/2,(c[:,1].min()+c[:,1].max())/2,c[:,2].min()+.05); place(T,r,0,(-4.8,2.42,1.2))
for loc,rot in(((7.2,-.42,1.15),0),((3.0,.35,4.75),0),((3.0,.95,4.75),0)):
    n=T.copy(); sc.collection.objects.link(n); n.location=loc; n.rotation_euler[2]=math.radians(rot)
sys.path.insert(0,str(Path(__file__).resolve().parent)); from kit import Part
G=bpy.data.materials['zincado']; F=bpy.data.materials['estrutura_cinza']
p=Part('pedestais')
for x,y,z,h in((-4.8,2.42,0,1.18),(7.2,-.42,0,1.13),(3.0,.35,3.7,4.73),(3.0,.95,3.7,4.73)): p.rod((x,y+.07,z),(x,y+.07,h+.12),.03,G,20); p.box((x,y+.07,z+.006),(.2,.2,.012),F)
p.build()
def boxuv(o,tile):
    me=o.data; nl=len(me.loops); lv=np.empty(nl,np.int32); me.loops.foreach_get('vertex_index',lv); c=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',c); c=c.reshape(-1,3)[lv]
    nf=len(me.polygons); nr=np.empty(nf*3); me.polygons.foreach_get('normal',nr); nr=np.abs(nr.reshape(-1,3)); lt=np.empty(nf,np.int32); me.polygons.foreach_get('loop_total',lt); ax=np.repeat(nr.argmax(1),lt)
    uv=np.where((ax==2)[:,None],c[:,[0,1]],np.where((ax==1)[:,None],c[:,[0,2]],c[:,[1,2]]))/tile
    l=me.uv_layers.new(name='UVMap'); l.uv.foreach_set('vector',uv.astype(np.float32).ravel())
VS,TB=[grab(S+'/caldeira.blend',[n])[0] for n in('TB-101_vasos','Q-101_tubos')]
for o,m in((VS,'estrutura_cinza'),(TB,'aco_escuro')): o.data.materials.clear(); o.data.materials.append(bpy.data.materials[m]); boxuv(o,1.0)
for o in(VS,TB): c=world(o); print('caldeira',o.name,c.min(0).round(2),c.max(0).round(2))
sk=Part('Q-101_apoios'); H=bpy.data.materials['estrutura_cinza']
for x in(-1.55,1.55): sk.beam('HEA240',(x,-1.0,.36),(x,2.2,.36),H,up=(0,0,1))
sk.build()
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
sc.render.resolution_x=1600; sc.render.resolution_y=900; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
