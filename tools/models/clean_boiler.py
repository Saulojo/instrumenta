"""Caldeira (CAD em sources/prototipo): encurta o meio, onde os tubos se repetem, para o tubulão ter 1,2 m por 4 m como no
cenário, e reduz vasos e tubos em separado.

blender -b --factory-startup --disable-autoexec --python clean_boiler.py -- sources/prototipo/BoilerTank.blend sources/work/caldeira.blend
"""
# Caldeira: encurta o meio na malha original, solda, separa vasos de tubos e reduz cada grupo com cuidado
import bpy,bmesh,sys,math,time,numpy as np
t0=time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
with bpy.data.libraries.load(sys.argv[-2]) as (a,b): b.objects=a.objects
o=next(x for x in b.objects if x and x.type=='MESH'); sc.collection.objects.link(o); o.modifiers.clear(); me=o.data
n=len(me.vertices); co=np.empty(n*3,np.float32); me.vertices.foreach_get('co',co); co=co.reshape(-1,3).astype(np.float64)
me.calc_loop_triangles(); f=len(me.loop_triangles); tri=np.empty(f*3,np.int32); me.loop_triangles.foreach_get('vertices',tri); tri=tri.reshape(-1,3).astype(np.int64)
# solda por posicao (0,01 mm) e ilhas pelos triangulos
key=np.round(co*1e5).astype(np.int64); _,idx,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); co=co[idx]; tri=inv[tri]; tri=tri[(tri[:,0]!=tri[:,1])&(tri[:,1]!=tri[:,2])&(tri[:,0]!=tri[:,2])]
lab=np.arange(len(co))
while True:
    m=lab[tri].min(1); w=lab.copy()
    for c in range(3): np.minimum.at(w,tri[:,c],m)
    w=w[w]
    if (w==lab).all(): break
    lab=w
u,isl=np.unique(lab,return_inverse=True); lo=np.full((len(u),3),1e9); hi=-lo; np.minimum.at(lo,isl,co); np.maximum.at(hi,isl,co)
print('soldado',len(co),len(tri),'ilhas',len(u),round(time.time()-t0,1))
c0,c1=-1.25,2.70; cut=c1-c0; mid=(lo[:,0]+hi[:,0])/2; span=(lo[:,0]<c0)&(hi[:,0]>c1); gone=~span&(mid>c0)&(mid<c1); right=~span&(mid>=c1)
x=co[:,0].copy(); sp=span[isl]; x[sp]=np.where(x[sp]>c1,x[sp]-cut,np.minimum(x[sp],c0)); x[right[isl]]-=cut; co[:,0]=x
k=.811; co=(co-np.array([(.16-cut)/2,0,-.64]))*k; co[:,:2]*=-1; co[:,2]+=.36
s=hi-lo; vessel=(np.sort(s,axis=1)[:,1]>.6)&(s.prod(1)>1.2)&(s[:,0]>4) ; print('vasos',[(s[i].round(2).tolist()) for i in np.where(vessel)[0]],'atravessam',int(span.sum()))
ti=isl[tri[:,0]]
def make(name,mask,ratio):
    t=tri[mask]; vu,vi=np.unique(t,return_inverse=True); m=bpy.data.meshes.new(name); m.vertices.add(len(vu)); m.vertices.foreach_set('co',co[vu].ravel()); t=vi.reshape(-1,3)
    m.loops.add(t.size); m.loops.foreach_set('vertex_index',t.ravel().astype(np.int32)); m.polygons.add(len(t)); m.polygons.foreach_set('loop_start',np.arange(0,t.size,3,dtype=np.int32)); m.update(calc_edges=True); m.validate()
    q=bpy.data.objects.new(name,m); sc.collection.objects.link(q); bpy.context.view_layer.objects.active=q
    d=q.modifiers.new('d','DECIMATE'); d.ratio=min(1,ratio); bpy.ops.object.modifier_apply(modifier='d'); q.data.shade_smooth(); q.data.set_sharp_from_angle(angle=math.radians(40)); print(name,len(t),'->',len(q.data.polygons),round(time.time()-t0,1)); return q
keep=~gone[ti]; v=vessel[ti]
make('TB-101_vasos',keep&v,30000/max(1,(keep&v).sum())); make('Q-101_tubos',keep&~v,170000/(keep&~v).sum())
bpy.data.objects.remove(o)
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[-1],compress=True)
