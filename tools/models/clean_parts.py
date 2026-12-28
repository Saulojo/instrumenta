"""Limpa a bomba, a válvula e o transmissor (CAD em sources/prototipo) e põe materiais; mostra o resultado num estúdio.

blender -b --factory-startup --disable-autoexec --python clean_parts.py -- estudio.png '{"p":[0,0,0],"v":[0,0,0],"t":[0,0,0]}'

O .blend sai ao lado da imagem e é a entrada do render_view.py, como sources/work/pecas.blend. Os créditos dos modelos
estão em docs/modelos-3d.md.
"""
# Limpa as tres pecas CAD (malha soldada, planos simplificados, normais ponderadas), poe materiais e renderiza num estudio
import bpy, math, sys, bmesh
from pathlib import Path
from mathutils import Vector, Euler
M=str(Path(__file__).resolve().parent/'sources/prototipo')+'/'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
def srgb(h): return [((int(h[i:i+2],16)/255+.055)/1.055)**2.4 if int(h[i:i+2],16)>10 else int(h[i:i+2],16)/255/12.92 for i in(1,3,5)]
def mat(name,color,metal,rough,bump=0.0,scale=400,wear=None,dirt=.35):
    m=bpy.data.materials.new(name); m.use_nodes=True; N=m.node_tree.nodes; L=m.node_tree.links
    b=next(n for n in N if n.type=='BSDF_PRINCIPLED'); b.inputs['Metallic'].default_value=metal
    tc=N.new('ShaderNodeTexCoord')
    big=N.new('ShaderNodeTexNoise'); big.inputs['Scale'].default_value=9; big.inputs['Detail'].default_value=8; L.new(tc.outputs['Object'],big.inputs['Vector'])
    base=N.new('ShaderNodeMix'); base.data_type='RGBA'; base.inputs[6].default_value=(*srgb(color),1); base.inputs[7].default_value=(*[c*(1-dirt) for c in srgb(color)],1)
    r=N.new('ShaderNodeMapRange'); r.inputs[1].default_value=.42; r.inputs[2].default_value=.72; L.new(big.outputs[0],r.inputs[0]); L.new(r.outputs[0],base.inputs[0])
    out=base.outputs[2]
    # sujeira nos cantos
    ao=N.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value=.02; ao.samples=8
    d=N.new('ShaderNodeMix'); d.data_type='RGBA'; d.inputs[6].default_value=(.02,.018,.015,1); L.new(out,d.inputs[7])
    ar=N.new('ShaderNodeMapRange'); ar.inputs[1].default_value=.25; ar.inputs[2].default_value=.8; ar.inputs[3].default_value=.35; L.new(ao.outputs['AO'],ar.inputs[0]); L.new(ar.outputs[0],d.inputs[0]); out=d.outputs[2]
    if wear:
        bev=N.new('ShaderNodeBevel'); bev.inputs['Radius'].default_value=.0016; geo=N.new('ShaderNodeNewGeometry')
        dot=N.new('ShaderNodeVectorMath'); dot.operation='DOT_PRODUCT'; L.new(bev.outputs[0],dot.inputs[0]); L.new(geo.outputs['Normal'],dot.inputs[1])
        fine=N.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value=60; fine.inputs['Detail'].default_value=6; L.new(tc.outputs['Object'],fine.inputs['Vector'])
        e=N.new('ShaderNodeMath'); e.operation='MULTIPLY_ADD'; e.inputs[1].default_value=-1; e.inputs[2].default_value=1; L.new(dot.outputs['Value'],e.inputs[0])
        s=N.new('ShaderNodeMath'); s.operation='MULTIPLY'; L.new(e.outputs[0],s.inputs[0]); L.new(fine.outputs[0],s.inputs[1])
        w=N.new('ShaderNodeMapRange'); w.inputs[1].default_value=.03; w.inputs[2].default_value=.07; L.new(s.outputs[0],w.inputs[0])
        x=N.new('ShaderNodeMix'); x.data_type='RGBA'; L.new(w.outputs[0],x.inputs[0]); L.new(out,x.inputs[6]); x.inputs[7].default_value=(*srgb(wear),1); out=x.outputs[2]
    L.new(out,b.inputs['Base Color'])
    rr=N.new('ShaderNodeMapRange'); rr.inputs[3].default_value=max(.05,rough-.1); rr.inputs[4].default_value=min(1,rough+.15); L.new(big.outputs[0],rr.inputs[0]); L.new(rr.outputs[0],b.inputs['Roughness'])
    if bump:
        n=N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=3; L.new(tc.outputs['Object'],n.inputs['Vector'])
        bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.0006; L.new(n.outputs[0],bp.inputs['Height']); L.new(bp.outputs[0],b.inputs['Normal'])
    return m
IRON=mat('ferro_pintado','#2E3437',.1,.5,.55,260,wear='#6E6A64')
BLUE=mat('motor_azul','#23507A',.05,.42,.3,420,wear='#8A8F92')
CAST=mat('aluminio_fundido','#9EA3A6',.85,.45,.35,500)
ZINC=mat('zincado','#A9ABA8',1,.33,.05,200)
STEEL=mat('inox','#B9BCBD',1,.26,.03,300)
EPOXY=mat('epoxi_azul','#1F4E8C',.0,.38,.25,600,wear='#A7ABAD')
BLACK=mat('plastico_preto','#15171A',0,.45,.1,500)
GLASSY=mat('tela','#0C1413',0,.08)
LABEL=mat('plaqueta','#C9CBCB',.9,.35)
def load(path,ratio,weld=1e-5):
    with bpy.data.libraries.load(path) as (a,b): b.objects=a.objects
    o=next(x for x in b.objects if x and x.type=='MESH'); sc.collection.objects.link(o)
    for x in b.objects:
        if x and x is not o: bpy.data.objects.remove(x)
    o.modifiers.clear(); bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    k=max(o.dimensions); 
    if k>5: o.scale=(.01,)*3; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=weld)
    bmesh.ops.dissolve_limit(bm,angle_limit=math.radians(1.2),verts=bm.verts,edges=bm.edges,delimit={'MATERIAL'}); bm.to_mesh(o.data); bm.free()
    m=o.modifiers.new('d','DECIMATE'); m.ratio=ratio; m2=o.modifiers.new('t','TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier='d'); 
    o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(32)); w=o.modifiers.new('w','WEIGHTED_NORMAL'); w.keep_sharp=True
    o.select_set(False); return o
def remap(o,f):
    for i,s in enumerate(o.material_slots):
        c=[float(x) for x in s.material.name.split('.0')[0].split('_')[:0]] if 0 else s.material.name
        s.material=f(c)
def rgb(n):
    try: return [float(v) for v in n.split('_')[:3]]
    except ValueError: return [.5,.5,.5]
def fpump(n):
    r,g,b=rgb(n); return BLUE if r>.9 and b<.1 else IRON if r<.2 else ZINC
def fvalve(n):
    r,g,b=rgb(n); return ZINC if (r>.9 and b<.1) else IRON if (abs(r-.776)<.01) else BLACK if r<.32 else STEEL if r>.99 else CAST
def fsens(n):
    r,g,b=rgb(n); return EPOXY if b>.9 and r<.1 else BLACK if .2<r<.3 else GLASSY if r<.05 else LABEL if r>.99 else CAST
P=load(M+'WaterPump.blend',1.0); remap(P,fpump)
V=load(M+'ButterflyValve.blend',.35); remap(V,fvalve)
T=load(M+'FlowSensor.blend',.35); remap(T,fsens)
def put(o,x,rot):
    o.rotation_euler=Euler([math.radians(a) for a in rot]); bpy.context.view_layer.update()
    bb=[o.matrix_world@Vector(c) for c in o.bound_box]; lo=[min(v[i] for v in bb) for i in range(3)]; hi=[max(v[i] for v in bb) for i in range(3)]
    o.location=o.location+Vector((x-(lo[0]+hi[0])/2,-(lo[1]+hi[1])/2,-lo[2])); bpy.context.view_layer.update()
    print('PECA',o.name,'dim',[round(hi[i]-lo[i],3) for i in range(3)],'poly',len(o.data.polygons),'tris',sum(len(p.vertices)-2 for p in o.data.polygons))
import json; R=json.loads(sys.argv[sys.argv.index('--')+2])
put(P,-.62,R['p']); put(V,.12,R['v']); put(T,.5,R['t'])
# estudio
bpy.ops.mesh.primitive_plane_add(size=30); f=bpy.context.object; f.data.materials.append(mat('piso','#7C7B77',0,.6,.4,60))
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.5,.56,.62,1); bg.inputs[1].default_value=.35
for loc,e,s,c in(((-1.6,-1.8,2.4),70,1.1,(1,.95,.88)),((2.0,-1.2,1.6),32,.8,(.8,.9,1)),((.2,1.8,2.2),60,1.6,(1,1,1))):
    l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=s; l.color=c; o=bpy.data.objects.new('a',l); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector((0,0,.2))-Vector(loc)).to_track_quat('-Z','Y').to_euler()
cam=bpy.data.cameras.new('c'); cam.lens=58; co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); co.location=(.0,-2.5,.95); co.rotation_euler=(Vector((-.08,0,.24))-co.location).to_track_quat('-Z','Y').to_euler(); sc.camera=co
sc.render.engine='CYCLES'; sc.cycles.samples=160; sc.cycles.use_denoising=True
pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='OPTIX'; pr.get_devices()
for d in pr.devices: d.use=d.type=='OPTIX'
sc.cycles.device='GPU'; sc.view_settings.view_transform='AgX'
sc.render.resolution_x=1500; sc.render.resolution_y=820; sc.render.filepath=sys.argv[sys.argv.index('--')+1]; bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[sys.argv.index('--')+1].replace('.png','.blend'),compress=True)
