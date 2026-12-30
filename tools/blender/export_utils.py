"""Blender 5.3 export, UV, transform, origin, and LOD helpers for Three.js Y-up GLBs."""
import os
import json
import math
import bpy
import bmesh
from mathutils import Vector, Matrix


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def to_blender(x_three, y_three, z_three):
    """
    Convert VELORA Three.js coordinates (+X left/port, +Y up, +Z front)
    to Blender Z-up coordinates so glTF export_yup=True restores (+X, +Y, +Z).
    Empirically verified: glTF Y-up maps Blender (x, y, z) -> Three.js (x, z, -y).
    """
    return Vector((float(x_three), -float(z_three), float(y_three)))


def three_matrix_to_blender(cx, cy, cz, sx=1.0, sy=1.0, sz=1.0, rx=0.0, ry=0.0, rz=0.0):
    """Compose scale, rotation, translation in Three.js space (+Y up, +Z fwd), then transform into Blender Z-up."""
    t = Matrix.Translation((float(cx), float(cy), float(cz)))
    r = Matrix.Rotation(float(ry), 4, "Y") @ Matrix.Rotation(float(rx), 4, "X") @ Matrix.Rotation(float(rz), 4, "Z")
    s = Matrix.Diagonal((float(sx), float(sy), float(sz), 1.0))
    p = Matrix(((1.0, 0.0, 0.0, 0.0), (0.0, 0.0, -1.0, 0.0), (0.0, 1.0, 0.0, 0.0), (0.0, 0.0, 0.0, 1.0)))
    return p @ (t @ r @ s) @ p.inverted()


def make_collection(name, parent=None):
    col = bpy.data.collections.new(name)
    target = parent or bpy.context.scene.collection
    target.children.link(col)
    return col


def link_object(obj, collection=None):
    target = collection or bpy.context.scene.collection
    if obj.name not in target.objects:
        target.objects.link(obj)
    return obj


def create_empty(name, location_three=(0.0, 0.0, 0.0), rotation_euler=(0.0, 0.0, 0.0), parent=None, collection=None):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = 0.2
    if parent is not None:
        empty.parent = parent
    empty.location = to_blender(*location_three)
    empty.rotation_euler = rotation_euler
    link_object(empty, collection)
    return empty


def project_box_uv(mesh, scale=0.5):
    """Create deterministic seamless triplanar UV coordinates in UVMap."""
    uv_layer = mesh.uv_layers.get("UVMap") or mesh.uv_layers.new(name="UVMap")
    mesh.calc_loop_triangles()
    verts = mesh.vertices
    loops = mesh.loops
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = verts[loops[li].vertex_index].co
            if ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            elif ay >= ax and ay >= az:
                u, v = co.x * scale, co.z * scale
            else:
                u, v = co.x * scale, co.y * scale
            uv_layer.data[li].uv = (u, v)


def build_bmesh_object(name, bm, material=None, parent=None, collection=None, smooth=True, sharp_angle_deg=38.0, uv_scale=0.55, subsurf=0):
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    if material is not None:
        mesh.materials.append(material)

    for poly in mesh.polygons:
        poly.use_smooth = smooth

    project_box_uv(mesh, uv_scale)

    obj = bpy.data.objects.new(name, mesh)
    if parent is not None:
        obj.parent = parent
    link_object(obj, collection)

    if subsurf > 0:
        sub = obj.modifiers.new(name="SmoothSubsurf", type="SUBSURF")
        sub.levels = subsurf
        sub.render_levels = subsurf
        sub.boundary_smooth = "PRESERVE_CORNERS"

    if smooth and sharp_angle_deg is not None and sharp_angle_deg < 180.0:
        edge_split = obj.modifiers.new(name="SharpSplit", type="EDGE_SPLIT")
        edge_split.split_angle = math.radians(sharp_angle_deg)
        edge_split.use_edge_angle = True
    return obj


def set_origin_to_point(obj, world_point_blender):
    """Shift vertices in local mesh space so object origin rests at world_point_blender."""
    offset = obj.matrix_world.inverted() @ world_point_blender
    for v in obj.data.vertices:
        v.co -= offset
    obj.data.update()
    obj.location = obj.matrix_world @ offset


def add_decimate_for_lod(obj, ratio):
    if ratio >= 0.99 or obj.type != "MESH" or len(obj.data.polygons) < 24:
        return
    mod = obj.modifiers.new(name="LODDecimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.08, min(1.0, ratio))


def select_hierarchy(roots):
    bpy.ops.object.select_all(action="DESELECT")
    stack = list(roots)
    while stack:
        obj = stack.pop()
        obj.select_set(True)
        stack.extend(obj.children)


def count_scene_stats(roots):
    deps = bpy.context.evaluated_depsgraph_get()
    tris = 0
    meshes = 0
    stack = list(roots)
    seen = set()
    while stack:
        obj = stack.pop()
        if obj.name in seen:
            continue
        seen.add(obj.name)
        stack.extend(obj.children)
        if obj.type == "MESH":
            meshes += 1
            ev = obj.evaluated_get(deps)
            m = ev.to_mesh()
            m.calc_loop_triangles()
            tris += len(m.loop_triangles)
            ev.to_mesh_clear()
    return {"meshes": meshes, "triangles": tris}


def export_glb(filepath, roots=None, draco=True, compression_level=6):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    if roots is not None:
        select_hierarchy(roots)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=roots is not None,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_draco_mesh_compression_enable=draco,
        export_draco_mesh_compression_level=compression_level,
        export_draco_position_quantization=12,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=10,
    )
    return os.path.getsize(filepath)
