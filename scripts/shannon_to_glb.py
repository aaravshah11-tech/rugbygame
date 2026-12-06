# Shannon (Mixamo character FBX) -> public/models/shannon.glb
# Usage: pip install bpy && python scripts/shannon_to_glb.py Shannon.fbx Idle.fbx raw.glb
# then: npx @gltf-transform/cli resample raw.glb a.glb && npx @gltf-transform/cli prune a.glb b.glb &&
#       npx @gltf-transform/cli webp b.glb c.glb --quality 85 && npx @gltf-transform/cli meshopt c.glb public/models/shannon.glb
# Shannon (Mixamo, FBX with skin) -> game GLB: idle action, kit-ready material names, decimated, small textures.
import bpy, bmesh, sys, os, numpy as np
src, idle, out = sys.argv[-3], sys.argv[-2], sys.argv[-1]
RATIO = {'Ch38_Body': 0.42, 'Ch38_Hair': 0.28, 'Ch38_Shirt': 0.45, 'Ch38_Shorts': 0.4, 'Ch38_Shoes': 0.35, 'Ch38_Socks': 0.7}
NAME = {'Ch38_Body': 'Skin', 'Ch38_Hair': 'Hair', 'Ch38_Shirt': 'Shirt', 'Ch38_Shorts': 'Shorts', 'Ch38_Shoes': 'Shoes', 'Ch38_Socks': 'Socks'}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
before = set(bpy.data.objects)
bpy.ops.import_scene.fbx(filepath=idle)
act = next(a for a in bpy.data.actions)
for o in set(bpy.data.objects) - before:
    bpy.data.objects.remove(o, do_unlink=True)
act.name = 'Idle'
arm.animation_data_create(); arm.animation_data.action = act
if hasattr(arm.animation_data, 'action_slot') and act.slots: arm.animation_data.action_slot = act.slots[0]
act.use_fake_user = True

def base_image(mat):
    for n in mat.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            l = n.inputs['Base Color'].links
            if l and l[0].from_node.type == 'TEX_IMAGE': return l[0].from_node.image
    return None

body_img = hair_img = None
for o in list(bpy.data.objects):
    if o.type != 'MESH': continue
    if o.name not in NAME:
        bpy.data.objects.remove(o, do_unlink=True); continue
    img = base_image(o.data.materials[0])
    if o.name == 'Ch38_Body': body_img = img
    if o.name == 'Ch38_Hair': hair_img = img
    # decimate (first in the stack, then applied)
    d = o.modifiers.new('dec', 'DECIMATE'); d.ratio = RATIO[o.name]; d.use_collapse_triangulate = True
    while o.modifiers[0] != d: 
        with bpy.context.temp_override(object=o, active_object=o): bpy.ops.object.modifier_move_up(modifier='dec')
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]): bpy.ops.object.modifier_apply(modifier='dec')
    print(o.name, len(o.data.vertices))


# Far-away version ("Lite_*", same skeleton): much lighter body and clothes, and only the biggest hair cards.
LITE = {'Ch38_Body': 0.26, 'Ch38_Shirt': 0.3, 'Ch38_Shorts': 0.3, 'Ch38_Shoes': 0.3, 'Ch38_Socks': 0.45}
def apply_dec(o, ratio):
    d = o.modifiers.new('dec', 'DECIMATE'); d.ratio = ratio; d.use_collapse_triangulate = True
    while o.modifiers[0] != d:
        with bpy.context.temp_override(object=o, active_object=o): bpy.ops.object.modifier_move_up(modifier='dec')
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]): bpy.ops.object.modifier_apply(modifier='dec')
for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.name in NAME]:
    c = o.copy(); c.data = o.data.copy(); c.name = 'Lite_' + o.name
    for col in o.users_collection: col.objects.link(c)
    if o.name in LITE: apply_dec(c, LITE[o.name])
    else:
        # hair: keep the largest card islands (by area) up to ~35% of the faces
        bm = bmesh.new(); bm.from_mesh(c.data); bm.faces.ensure_lookup_table()
        seen = set(); islands = []
        for f in bm.faces:
            if f.index in seen: continue
            stack = [f]; isl = []; seen.add(f.index)
            while stack:
                g = stack.pop(); isl.append(g)
                for e in g.edges:
                    for h in e.link_faces:
                        if h.index not in seen: seen.add(h.index); stack.append(h)
            islands.append((sum(x.calc_area() for x in isl), isl))
        islands.sort(key=lambda t: -t[0])
        keep = set(); n = 0; total = len(bm.faces)
        for a, isl in islands:
            if n > total * 0.35: break
            keep.update(x.index for x in isl); n += len(isl)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context='FACES')
        bm.to_mesh(c.data); bm.free()
    print(c.name, len(c.data.vertices), len(c.data.polygons))

def png_to(img, size, path, fmt):
    img.scale(size, size)
    img.filepath_raw = path; img.file_format = fmt; img.save()

# hair: normalised grey + alpha so the game can tint it any colour
hair_img.scale(512, 512)
px = np.array(hair_img.pixels[:]).reshape(-1, 4)
lum = px[:, :3] @ np.array([0.2126, 0.7152, 0.0722])
a = px[:, 3]
ref = np.percentile(lum[a > 0.5], 95) if (a > 0.5).any() else 1
g = np.clip(lum / max(ref, 1e-3), 0, 1)
px[:, 0] = px[:, 1] = px[:, 2] = g
hair_img.pixels[:] = px.ravel()
body_img.scale(1024, 1024)

mats = {}
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    base = o.name.replace('Lite_', '')
    m = mats.get(base)
    if m is None:
        m = bpy.data.materials.new(NAME[base]); m.use_nodes = True; mats[base] = m
        nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        b.inputs['Roughness'].default_value = 0.8
        img = body_img if base == 'Ch38_Body' else hair_img if base == 'Ch38_Hair' else None
        if img:
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
            nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
            if img is hair_img:
                nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    o.data.materials.clear(); o.data.materials.append(m)
body_img.file_format = 'JPEG'
hair_img.file_format = 'PNG'

bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS',
    export_force_sampling=True, export_skins=True, export_morph=False, export_yup=True, export_apply=False,
    export_materials='EXPORT', export_image_format='AUTO', export_jpeg_quality=82, export_cameras=False, export_lights=False)
print('EXPORTED', out)
