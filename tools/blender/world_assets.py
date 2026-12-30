"""
AAA-detailed international 5-biome Blender 5.3.1 asset generator for VELORA – OPEN ROAD.
Produces architectural buildings with hillside foundation plinths (-6m), recessed glazed bays,
shutters, balconies, cantilevered canopies, lattice Autobahn gantries, winged tunnel portals,
multi-branch varied trees, desert strata/cacti, harbour docks, and sculpted yachts.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from export_utils import (
    to_blender,
    three_matrix_to_blender,
    build_bmesh_object,
    add_decimate_for_lod,
    export_glb,
    count_scene_stats,
)
from materials import trim_pbr, emissive_pbr, car_paint


def _box(bm, cx, cy, cz, sx, sy, sz, rx=0.0, ry=0.0, rz=0.0):
    m = three_matrix_to_blender(cx, cy, cz, sx, sy, sz, rx, ry, rz)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def _beam(bm, p0, p1, w, h):
    dx, dy, dz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
    length = math.sqrt(dx * dx + dy * dy + dz * dz)
    if length < 1e-4:
        return
    cx, cy, cz = (p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5
    yaw = math.atan2(dx, dz)
    pitch = -math.atan2(dy, math.hypot(dx, dz))
    m = three_matrix_to_blender(cx, cy, cz, w, h, length, rx=pitch, ry=yaw)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def _cyl(bm, cx, cy, cz, r1, r2, h, segs=12, axis="Y"):
    rx, ry = (math.pi / 2, 0.0) if axis == "Z" else (0.0, math.pi / 2) if axis == "X" else (0.0, 0.0)
    m = three_matrix_to_blender(cx, cy, cz, rx=rx, ry=ry)
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=h, matrix=m)


def _gable_roof(bm, cx, base_y, cz, w, h, d, overhang=1.2):
    hw = w * 0.5 + overhang
    hd = d * 0.5 + overhang
    pts_f = [(-hw, base_y, hd), (hw, base_y, hd), (0.0, base_y + h, hd - 0.1)]
    pts_b = [(-hw, base_y, -hd), (hw, base_y, -hd), (0.0, base_y + h, -hd + 0.1)]
    vf = [bm.verts.new(to_blender(x + cx, y, z + cz)) for (x, y, z) in pts_f]
    vb = [bm.verts.new(to_blender(x + cx, y, z + cz)) for (x, y, z) in pts_b]
    bm.faces.new([vf[0], vf[1], vf[2]])
    bm.faces.new([vb[2], vb[1], vb[0]])
    bm.faces.new([vf[0], vf[2], vb[2], vb[0]])
    bm.faces.new([vf[1], vb[1], vb[2], vf[2]])
    bm.faces.new([vf[0], vb[0], vb[1], vf[1]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def _add_part(name, bm, mat, root, col, smooth=False, sharp=42.0, subsurf=0, uv_scale=0.18):
    return build_bmesh_object(name, bm, mat, parent=root, collection=col, smooth=smooth, sharp_angle_deg=sharp, uv_scale=uv_scale, subsurf=subsurf)


def _shared_world_mats():
    return {
        "concrete": trim_pbr("W_Concrete", (0.64, 0.65, 0.63), metallic=0.04, roughness=0.88),
        "dark_steel": trim_pbr("W_DarkSteel", (0.14, 0.17, 0.21), metallic=0.68, roughness=0.42),
        "light_steel": trim_pbr("W_LightSteel", (0.58, 0.61, 0.64), metallic=0.72, roughness=0.38),
        "stone": trim_pbr("W_Stone", (0.68, 0.63, 0.55), metallic=0.02, roughness=0.92),
        "timber": trim_pbr("W_Timber", (0.38, 0.24, 0.15), metallic=0.02, roughness=0.88),
        "terracotta": trim_pbr("W_Terracotta", (0.66, 0.34, 0.21), metallic=0.02, roughness=0.84),
        "snow": trim_pbr("W_SnowCap", (0.93, 0.96, 0.99), metallic=0.0, roughness=0.74),
        "sandstone": trim_pbr("W_Sandstone", (0.58, 0.31, 0.19), metallic=0.02, roughness=0.94),
        "glass": car_paint("W_CurtainGlass", (0.12, 0.24, 0.31), metallic=0.64, roughness=0.14, coat=1.0, coat_rough=0.05),
        "pastel_ochre": trim_pbr("W_OchreWall", (0.85, 0.67, 0.41), metallic=0.02, roughness=0.84),
        "pastel_coral": trim_pbr("W_CoralWall", (0.81, 0.45, 0.38), metallic=0.02, roughness=0.84),
        "shutter_green": trim_pbr("W_ShutterGreen", (0.15, 0.29, 0.21), metallic=0.04, roughness=0.74),
        "red_trim": trim_pbr("W_RedTrim", (0.76, 0.18, 0.16), metallic=0.12, roughness=0.52),
        "neon_cyan": emissive_pbr("W_NeonCyan", (0.10, 0.85, 0.95), (0.12, 0.88, 1.0), strength=1.7),
        "neon_magenta": emissive_pbr("W_NeonMagenta", (0.95, 0.18, 0.65), (1.0, 0.20, 0.70), strength=1.7),
        "warm_glow": emissive_pbr("W_WarmGlow", (0.98, 0.85, 0.58), (1.0, 0.83, 0.46), strength=1.35),
        "sakura": trim_pbr("W_Sakura", (0.94, 0.65, 0.76), metallic=0.0, roughness=0.92),
        "foliage_deep": trim_pbr("W_DeepLeaf", (0.17, 0.32, 0.15), metallic=0.0, roughness=0.90),
        "foliage_olive": trim_pbr("W_OliveLeaf", (0.36, 0.46, 0.25), metallic=0.0, roughness=0.92),
        "cactus_green": trim_pbr("W_Cactus", (0.24, 0.40, 0.21), metallic=0.0, roughness=0.86),
        "blue_sign": trim_pbr("W_AutobahnBlue", (0.09, 0.33, 0.66), metallic=0.1, roughness=0.44),
        "hull_white": car_paint("W_BoatWhite", (0.93, 0.93, 0.91), metallic=0.12, roughness=0.22, coat=0.95),
    }


def _build_jp_neon_tower(root, col, m):
    # Stepped Tokyo commercial skyscraper (-6m foundation, podium canopy, mullion fins, rooftop spire, subtle vertical signage)
    steel = bmesh.new()
    _box(steel, 0, -2.5, 0, 25, 7.0, 25)  # hillside plinth + street lobby base
    _box(steel, 0, 3.8, 0, 23, 7.6, 23)
    # Recessed curtain core structural corner columns & slab floor bands
    for sx in (-10.0, 10.0):
        for sz in (-10.0, 10.0):
            _box(steel, sx, 28, sz, 2.2, 44, 2.2)
    for y in range(10, 52, 6):
        _box(steel, 0, y, 0, 21.4, 0.9, 21.4)
        for p in (-6.5, 0.0, 6.5):
            _box(steel, p, y + 3.0, 10.5, 0.45, 5.2, 0.55)
            _box(steel, p, y + 3.0, -10.5, 0.45, 5.2, 0.55)
            _box(steel, 10.5, y + 3.0, p, 0.55, 5.2, 0.45)
            _box(steel, -10.5, y + 3.0, p, 0.55, 5.2, 0.45)
    # Upper crown setback, rooftop mechanical housing & communications spire
    _box(steel, 0, 54.5, 0, 15.2, 7.0, 15.2)
    _box(steel, 0, 60.5, 0, 9.5, 4.5, 9.5)
    _cyl(steel, 0, 68.5, 0, 0.25, 0.08, 12.0, segs=8)
    _box(steel, 0, 1.2, 13.0, 14.0, 0.4, 3.5)  # cantilevered lobby entrance canopy
    _add_part("TowerSteel", steel, m["dark_steel"], root, col)

    gl = bmesh.new()
    _box(gl, 0, 4.0, 0, 22.0, 6.4, 22.0)
    _box(gl, 0, 29.5, 0, 20.2, 43.0, 20.2)
    _box(gl, 0, 54.5, 0, 14.4, 6.2, 14.4)
    _add_part("TowerGlass", gl, m["glass"], root, col)

    # Vertical Japanese blade billboards held out cleanly on steel sign brackets
    nc = bmesh.new()
    nm = bmesh.new()
    _box(nc, 12.1, 23, 6.5, 0.35, 19.0, 1.9)
    _box(nc, -12.1, 31, -6.5, 0.35, 16.0, 1.9)
    _box(nm, 6.5, 26, 12.1, 1.9, 20.0, 0.35)
    _box(nm, -6.5, 19, -12.1, 1.9, 15.0, 0.35)
    _box(nc, 0, 58.6, 0, 13.6, 0.35, 13.6)
    _add_part("NeonCyan", nc, m["neon_cyan"], root, col)
    _add_part("NeonMagenta", nm, m["neon_magenta"], root, col)


def _build_jp_street_shop(root, col, m):
    # Authentic 2-story Tokyo shopfront block: -5m plinth, tiled parapet, striped red awning, glowing interior, AC units & vending bays
    wall = bmesh.new()
    _box(wall, 0, -2.5, 0, 16.4, 5.0, 12.4)
    _box(wall, 0, 5.0, 0, 16.0, 10.0, 12.0)
    _box(wall, 0, 10.3, 0, 16.6, 0.8, 12.6)
    for sx in (-7.2, 0.0, 7.2):
        _box(wall, sx, 2.5, 6.0, 1.4, 5.0, 0.45)  # front facade pilasters
    _box(wall, 0, 5.2, 6.1, 16.0, 0.5, 0.4)  # 2nd floor balcony deck
    _add_part("ShopWalls", wall, m["concrete"], root, col)

    trim = bmesh.new()
    # Second floor railing bars, rooftop AC compressors & water tank
    for bx in range(-7, 8, 2):
        _box(trim, bx, 6.0, 6.55, 0.08, 1.0, 0.08)
    _box(trim, 0, 6.5, 6.55, 15.2, 0.10, 0.10)
    _box(trim, -4.5, 11.4, -2.0, 2.2, 1.4, 1.6)
    _box(trim, 4.0, 11.2, 2.2, 1.6, 1.1, 1.2)
    _cyl(trim, 4.2, 12.6, -2.8, 1.1, 1.1, 2.8, segs=10)
    # Recessed door frame & street-side vending machine cabinets
    _box(trim, 0, 1.7, 6.05, 3.0, 3.4, 0.2)
    for vx in (-6.0, -4.5):
        _box(trim, vx, 1.1, 6.45, 1.15, 2.2, 0.78)
    _add_part("ShopTrim", trim, m["dark_steel"], root, col)

    awning = bmesh.new()
    _box(awning, 0, 3.7, 6.75, 15.0, 0.45, 1.5, rx=-0.35)
    _box(awning, 8.3, 6.5, 2.5, 0.45, 5.0, 1.4)  # vertical Izakaya red lantern/sign box
    _add_part("ShopAwning", awning, m["red_trim"], root, col)

    gl = bmesh.new()
    _box(gl, 0, 1.8, 5.95, 13.0, 3.2, 0.15)
    for sx in (-4.4, 0.0, 4.4):
        _box(gl, sx, 7.6, 6.05, 2.6, 2.0, 0.12)
    _add_part("ShopGlass", gl, m["glass"], root, col)

    glow = bmesh.new()
    _box(glow, 0, 2.2, 5.5, 11.8, 2.4, 0.15)  # warm lit shop interior depth behind glass
    _box(glow, -6.0, 1.25, 6.86, 0.85, 1.35, 0.06)
    _box(glow, -4.5, 1.25, 6.86, 0.85, 1.35, 0.06)
    _add_part("ShopWarmGlow", glow, m["warm_glow"], root, col)

    neon = bmesh.new()
    _box(neon, 0, 4.15, 7.45, 14.6, 0.42, 0.25)
    _add_part("ShopNeonSign", neon, m["neon_cyan"], root, col)


def _build_ch_chalet(root, col, m):
    # Swiss Bernese chalet: -6m mortared river-stone base, timber walls, carved wrap balconies, deep snow gable roof & rafters
    base = bmesh.new()
    _box(base, 0, -3.0, 0, 14.8, 6.0, 12.8)
    _box(base, 0, 1.8, 0, 14.4, 3.6, 12.4)
    _box(base, -4.3, 8.8, -3.2, 1.25, 4.8, 1.25)  # stone chimney
    _add_part("ChaletStone", base, m["stone"], root, col)

    timb = bmesh.new()
    _box(timb, 0, 5.4, 0, 14.6, 3.6, 12.6)
    # Wrap-around front & side balcony deck + balusters
    _box(timb, 0, 3.7, 7.0, 15.6, 0.28, 1.9)
    _box(timb, 0, 4.5, 7.85, 15.6, 0.14, 0.16)
    for bx in range(-7, 8, 1):
        _box(timb, bx, 4.1, 7.85, 0.12, 0.78, 0.12)
    # Exposed roof purlin rafters under deep eaves
    for rz in (-5.6, -2.8, 0.0, 2.8, 5.6):
        _box(timb, 0, 7.1, rz, 17.2, 0.28, 0.28)
    # Window frames & woodpile beside stone base
    _box(timb, 5.6, 0.65, 6.45, 2.4, 1.1, 0.75)
    _add_part("ChaletTimber", timb, m["timber"], root, col)

    roof = bmesh.new()
    _gable_roof(roof, 0, 7.2, 0, 14.8, 4.2, 12.6, overhang=1.7)
    _add_part("ChaletRoofSnow", roof, m["snow"], root, col)

    win = bmesh.new()
    for sx in (-4.0, 0.0, 4.0):
        _box(win, sx, 2.0, 6.26, 1.6, 1.6, 0.10)
        _box(win, sx, 5.5, 6.35, 1.8, 1.6, 0.10)
        _box(win, sx, 5.5, -6.35, 1.8, 1.6, 0.10)
    _add_part("ChaletWarmWindows", win, m["warm_glow"], root, col)


def _build_it_villa(root, col, m, color_key="pastel_ochre"):
    # Italian Ligurian coastal townhouse: -6m harbour wall, 3 arched ground loggia bays, pastel facade, shuttered windows, balconies
    plinth = bmesh.new()
    _box(plinth, 0, -3.0, 0, 14.6, 6.0, 13.6)
    # Ground colonnade stone piers + arch spandrel lintel + horizontal belt courses
    for sx in (-5.6, -1.9, 1.9, 5.6):
        _box(plinth, sx, 2.1, 6.4, 1.35, 4.2, 1.0)
    _box(plinth, 0, 4.05, 6.4, 14.2, 0.75, 1.0)
    _box(plinth, 0, 8.2, 0, 14.1, 0.35, 13.1)  # middle floor stringcourse
    _box(plinth, 0, 12.5, 0, 14.3, 0.45, 13.3)  # eaves cornice
    _add_part("VillaPlinth", plinth, m["stone"], root, col)

    wall = bmesh.new()
    _box(wall, 0, 2.1, -0.3, 13.6, 4.2, 12.2)  # recessed arcade shadow wall
    _box(wall, 0, 8.4, 0, 13.6, 8.4, 12.6)
    _add_part("VillaPlaster", wall, m[color_key], root, col)

    shut = bmesh.new()
    for y in (6.4, 10.4):
        for sx in (-3.8, 0.0, 3.8):
            _box(shut, sx - 1.15, y, 6.38, 0.55, 2.0, 0.14)
            _box(shut, sx + 1.15, y, 6.38, 0.55, 2.0, 0.14)
            _box(shut, sx - 1.15, y, -6.38, 0.55, 2.0, 0.14)
            _box(shut, sx + 1.15, y, -6.38, 0.55, 2.0, 0.14)
    _add_part("VillaShutters", shut, m["shutter_green"], root, col)

    iron = bmesh.new()
    for sx in (-3.8, 0.0, 3.8):
        _box(iron, sx, 5.55, 6.65, 2.2, 0.14, 0.65)
        _box(iron, sx, 6.0, 6.95, 2.2, 0.78, 0.08)
    _add_part("VillaBalconies", iron, m["dark_steel"], root, col)

    roof = bmesh.new()
    _gable_roof(roof, 0, 12.7, 0, 13.8, 2.8, 12.8, overhang=1.0)
    _add_part("VillaRoof", roof, m["terracotta"], root, col)

    win = bmesh.new()
    for sx in (-3.7, 0.0, 3.7):
        _box(win, sx, 1.8, 5.85, 2.0, 3.1, 0.12)  # ground arch storefront glass
    for y in (6.4, 10.4):
        for sx in (-3.8, 0.0, 3.8):
            _box(win, sx, y, 6.34, 1.45, 2.0, 0.12)
            _box(win, sx, y, -6.34, 1.45, 2.0, 0.12)
    _add_part("VillaWindows", win, m["glass"], root, col)


def _build_de_euro_block(root, col, m):
    # Modern German stone-and-glass urban block with -6m granite cellar foundation (no hillside floating!)
    stone = bmesh.new()
    _box(stone, 0, -3.0, 0, 33.0, 6.0, 23.0)  # deep hillside anchor plinth
    _box(stone, 0, 2.6, 0, 32.4, 5.2, 22.4)
    for x in range(-14, 15, 7):
        _box(stone, x, 13.0, 11.2, 1.5, 21.0, 0.7)
        _box(stone, x, 13.0, -11.2, 1.5, 21.0, 0.7)
    for y in (5.4, 11.2, 17.0, 23.4):
        _box(stone, 0, y, 0, 32.8, 0.75, 22.8)
    _add_part("EuroStoneFrame", stone, m["stone"], root, col)

    gl = bmesh.new()
    _box(gl, 0, 14.0, 0, 31.2, 18.0, 21.2)
    _box(gl, 0, 2.6, 0, 31.4, 4.4, 21.4)
    _add_part("EuroGlassCore", gl, m["glass"], root, col)

    roof = bmesh.new()
    _box(roof, 0, 26.2, 0, 25.5, 4.2, 16.5)
    _box(roof, 0, 24.4, 11.1, 32.4, 1.0, 0.25)  # parapet glass/steel rail
    _box(roof, 0, 24.4, -11.1, 32.4, 1.0, 0.25)
    _add_part("EuroPenthouse", roof, m["dark_steel"], root, col)


def _build_us_diner_stop(root, col, m):
    # California / Route 66 retro diner & gas island (-6m desert foundation, cantilevered googie wing canopy, pylon sign)
    base = bmesh.new()
    _box(base, 0, -3.0, 0, 28.0, 6.0, 24.0)  # desert concrete pad skirt
    _box(base, 0, 0.12, 0, 28.0, 0.24, 24.0)
    _box(base, 0, 3.6, -7.2, 20.5, 7.2, 9.2)
    _box(base, 0, 5.4, 4.8, 22.5, 0.75, 10.2, rx=-0.04)  # cantilevered forecourt canopy
    _box(base, -6.5, 2.7, 4.8, 0.7, 5.2, 0.7)
    _box(base, 6.5, 2.7, 4.8, 0.7, 5.2, 0.7)
    _add_part("StationStructure", base, m["concrete"], root, col)

    trim = bmesh.new()
    for x in (-4.0, 0.0, 4.0):
        _box(trim, x, 1.15, 4.8, 0.9, 2.1, 0.75)
        _box(trim, x - 0.85, 0.55, 4.8, 0.22, 1.1, 0.22)  # safety bollards
        _box(trim, x + 0.85, 0.55, 4.8, 0.22, 1.1, 0.22)
    _box(trim, 12.2, 6.0, 7.8, 0.45, 12.0, 0.45)  # tall roadside diner totem pole
    _add_part("StationTrim", trim, m["dark_steel"], root, col)

    red = bmesh.new()
    _box(red, 0, 5.8, 9.9, 22.5, 0.45, 0.20)
    _box(red, 0, 7.25, -2.5, 20.8, 0.65, 9.6)
    _box(red, 12.2, 10.8, 7.8, 3.6, 2.4, 0.6)
    _add_part("StationRedBand", red, m["red_trim"], root, col)

    gl = bmesh.new()
    _box(gl, 0, 2.6, -2.55, 18.0, 3.6, 0.14)
    _add_part("StationGlass", gl, m["glass"], root, col)

    glow = bmesh.new()
    _box(glow, 0, 5.3, 9.92, 21.8, 0.32, 0.12)
    _box(glow, 0, 2.6, -3.0, 16.5, 2.6, 0.15)
    _box(glow, 12.2, 10.8, 8.12, 3.1, 1.7, 0.12)
    _add_part("StationLights", glow, m["warm_glow"], root, col)


def _build_tree_sakura(root, col, m):
    tr = bmesh.new()
    _cyl(tr, 0, 2.0, 0, 0.48, 0.28, 4.4, segs=8)
    _beam(tr, (0, 3.2, 0), (1.7, 5.2, 1.0), 0.26, 0.26)
    _beam(tr, (0, 3.4, 0), (-1.6, 5.4, -0.9), 0.26, 0.26)
    _beam(tr, (0, 3.6, 0), (0.3, 5.8, -1.3), 0.22, 0.22)
    _beam(tr, (0, 3.5, 0), (-0.5, 5.5, 1.4), 0.22, 0.22)
    _add_part("SakuraTrunk", tr, m["timber"], root, col, smooth=True)

    leaf = bmesh.new()
    for (lx, ly, lz, sx, sy, sz) in [
        (0, 6.4, 0, 3.4, 1.9, 3.3),
        (2.0, 5.5, 1.1, 2.5, 1.4, 2.4),
        (-1.9, 5.7, -1.0, 2.6, 1.5, 2.5),
        (0.4, 6.6, -1.4, 2.3, 1.4, 2.2),
        (-0.6, 5.8, 1.6, 2.1, 1.3, 2.2),
    ]:
        bmesh.ops.create_icosphere(leaf, subdivisions=2, radius=1.0, matrix=three_matrix_to_blender(lx, ly, lz, sx, sy, sz))
    _add_part("SakuraBlossoms", leaf, m["sakura"], root, col, smooth=True, sharp=180.0)


def _build_tree_alpine_spruce(root, col, m):
    tr = bmesh.new()
    _cyl(tr, 0, 4.8, 0, 0.42, 0.14, 9.8, segs=8)
    _add_part("SpruceTrunk", tr, m["timber"], root, col, smooth=True)

    leaf = bmesh.new()
    snow = bmesh.new()
    for i in range(5):
        y = 3.2 + i * 1.9
        rad = 3.4 - i * 0.56
        _cyl(leaf, 0, y, 0, rad, 0.08, 3.1, segs=9)
        if i >= 1:
            _cyl(snow, 0, y + 0.36, 0, rad * 0.80, 0.06, 2.4, segs=9)
    _add_part("SpruceNeedles", leaf, m["foliage_deep"], root, col, smooth=False)
    _add_part("SpruceSnow", snow, m["snow"], root, col, smooth=False)


def _build_tree_cypress(root, col, m):
    tr = bmesh.new()
    _cyl(tr, 0, 1.6, 0, 0.26, 0.18, 3.4, segs=8)
    _add_part("CypressTrunk", tr, m["timber"], root, col, smooth=True)

    leaf = bmesh.new()
    _cyl(leaf, 0, 7.2, 0, 1.25, 0.20, 10.6, segs=10)
    bmesh.ops.create_icosphere(leaf, subdivisions=2, radius=1.0, matrix=three_matrix_to_blender(0, 4.2, 0, 1.25, 2.4, 1.25))
    bmesh.ops.create_icosphere(leaf, subdivisions=2, radius=1.0, matrix=three_matrix_to_blender(0, 8.2, 0, 0.85, 2.2, 0.85))
    _add_part("CypressCrown", leaf, m["foliage_deep"], root, col, smooth=True, sharp=180.0)


def _build_tree_olive(root, col, m):
    # Gnarled Mediterranean olive/broadleaf hardwood with forked branches and silvery-olive clusters
    tr = bmesh.new()
    _cyl(tr, 0, 1.3, 0, 0.44, 0.30, 2.8, segs=8)
    _beam(tr, (0, 2.2, 0), (1.3, 4.0, 0.6), 0.24, 0.24)
    _beam(tr, (0, 2.2, 0), (-1.2, 4.1, -0.7), 0.24, 0.24)
    _beam(tr, (0, 2.4, 0), (0.1, 4.3, -1.2), 0.20, 0.20)
    _add_part("OliveTrunk", tr, m["timber"], root, col, smooth=True)

    leaf = bmesh.new()
    for (lx, ly, lz, sx, sy, sz) in [(0, 4.9, 0, 2.8, 1.5, 2.7), (1.6, 4.4, 0.8, 2.0, 1.2, 2.0), (-1.5, 4.5, -0.8, 2.1, 1.3, 2.0)]:
        bmesh.ops.create_icosphere(leaf, subdivisions=2, radius=1.0, matrix=three_matrix_to_blender(lx, ly, lz, sx, sy, sz))
    _add_part("OliveCrown", leaf, m["foliage_olive"], root, col, smooth=True, sharp=180.0)


def _build_mojave_boulder(root, col, m):
    # Organic sculpted faceted red sandstone crag & stratified desert outcrop (no boxy cubes!)
    rock = bmesh.new()
    for (rx, ry, rz, sx, sy, sz) in [
        (0.0, 1.4, 0.0, 4.4, 2.8, 3.8),
        (-1.4, 3.2, 0.4, 2.6, 2.4, 2.4),
        (2.4, 0.8, 1.2, 2.5, 1.8, 2.2),
        (-2.2, 0.6, -1.5, 2.2, 1.5, 2.0),
    ]:
        bmesh.ops.create_icosphere(rock, subdivisions=2, radius=1.0, matrix=three_matrix_to_blender(rx, ry, rz, sx, sy, sz))
    # Sculpt horizontal sedimentary strata terraces & sharp eroded cliff facets
    for v in rock.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        strata = math.sin(nz * 2.4) * 0.28 + math.cos(nx * 1.1 + ny * 0.9) * 0.22
        v.co.x *= 1.0 + strata * 0.22
        v.co.y *= 1.0 - strata * 0.18
        if nz < -0.5:
            v.co.z = -1.6
    bmesh.ops.recalc_face_normals(rock, faces=rock.faces)
    _add_part("DesertMesaRock", rock, m["sandstone"], root, col, smooth=False)


def _build_mojave_cactus(root, col, m):
    cac = bmesh.new()
    _cyl(cac, 0, 2.4, 0, 0.28, 0.24, 5.0, segs=8)
    _beam(cac, (0, 2.2, 0), (0.85, 2.6, 0.0), 0.28, 0.28)
    _cyl(cac, 0.85, 3.3, 0, 0.20, 0.17, 1.5, segs=8)
    _beam(cac, (0, 2.6, 0), (-0.75, 2.9, 0.15), 0.26, 0.26)
    _cyl(cac, -0.75, 3.5, 0.15, 0.19, 0.16, 1.3, segs=8)
    _add_part("SaguaroBody", cac, m["cactus_green"], root, col, smooth=True)


def _build_autobahn_gantry(root, col, m):
    # Space-frame steel Autobahn gantry with diagonal lattice truss & 4 overhead highway directional boards
    steel = bmesh.new()
    for sx in (-19.2, 19.2):
        _box(steel, sx, 4.9, -0.45, 0.55, 9.8, 0.55)
        _box(steel, sx, 4.9, 0.45, 0.55, 9.8, 0.55)
        for y in (1.5, 4.5, 7.5):
            _beam(steel, (sx, y, -0.45), (sx, y + 1.5, 0.45), 0.2, 0.2)
    # Top & bottom cross chords + diagonal bracing across 38.4m span
    for yc in (8.2, 9.6):
        for zc in (-0.45, 0.45):
            _box(steel, 0, yc, zc, 39.2, 0.28, 0.28)
    for x in range(-18, 18, 3):
        _beam(steel, (x, 8.2, 0.45), (x + 3, 9.6, 0.45), 0.16, 0.16)
        _beam(steel, (x, 8.2, -0.45), (x + 3, 9.6, -0.45), 0.16, 0.16)
        _box(steel, x, 8.2, 0, 0.16, 0.16, 1.1)
    _add_part("GantryTruss", steel, m["light_steel"], root, col)

    boards = bmesh.new()
    for bx in (-8.5, 8.5):
        _box(boards, bx, 8.9, 0.58, 11.4, 2.7, 0.14)
        _box(boards, bx, 8.9, -0.58, 11.4, 2.7, 0.14)
    _add_part("GantryBoards", boards, m["blue_sign"], root, col)


def _build_tunnel_portal(root, col, m):
    # Heavy vaulted stone/concrete tunnel portal with splayed mountain-retaining wingwalls + sodium portal lights
    arch = bmesh.new()
    for sx in (-16.0, 16.0):
        _box(arch, sx, 4.4, 0, 3.8, 9.0, 11.0)
        # Splayed retaining wingwalls extending outward to grip adjacent mountain slopes
        _box(arch, sx * 1.48, 3.4, -3.5, 2.6, 7.2, 13.0, ry=sx / 16.0 * -0.48)
    _box(arch, 0, 9.5, 0, 36.2, 3.6, 11.0)
    _box(arch, 0, 11.6, 0.4, 37.0, 0.9, 11.8)  # portal cap overhang
    _add_part("TunnelPortalStone", arch, m["stone"], root, col)

    glow = bmesh.new()
    _box(glow, 0, 7.65, 0, 22, 0.25, 10.2)
    _add_part("TunnelCeilingGlow", glow, m["warm_glow"], root, col)


def _build_boat_riviera(root, col, m):
    hull = bmesh.new()
    _box(hull, 0, 0.55, -0.2, 2.9, 1.15, 8.2)
    _box(hull, 0, 0.72, 4.6, 1.6, 0.95, 2.0, rx=-0.12)
    _add_part("BoatHull", hull, m["hull_white"], root, col, subsurf=1, sharp=35.0)

    deck = bmesh.new()
    _box(deck, 0, 1.18, -0.5, 2.45, 0.14, 7.4)
    _add_part("BoatDeckWood", deck, m["timber"], root, col)

    gl = bmesh.new()
    _box(gl, 0, 1.54, 0.9, 2.1, 0.55, 2.3)
    _add_part("BoatWindshield", gl, m["glass"], root, col)


def _build_it_harbour_pier(root, col, m):
    # Portofino stone promenade seawall pier with wooden mooring bollards
    quay = bmesh.new()
    _box(quay, 0, -1.2, 0, 12.0, 4.4, 28.0)
    _box(quay, 5.6, 1.2, 0, 0.8, 0.6, 28.0)  # seawall coping edge
    _add_part("HarbourQuay", quay, m["stone"], root, col)

    wood = bmesh.new()
    _box(wood, -3.5, 1.05, 0, 4.8, 0.12, 26.0)
    for bz in (-10.0, -3.5, 3.5, 10.0):
        _cyl(wood, 5.3, 1.75, bz, 0.24, 0.22, 0.85, segs=8)
    _add_part("HarbourTimbers", wood, m["timber"], root, col)


def _build_roadside_sign(root, col, m):
    post = bmesh.new()
    _cyl(post, 0, 1.7, 0, 0.08, 0.08, 3.4, segs=7)
    _add_part("SignPost", post, m["light_steel"], root, col)

    board = bmesh.new()
    _box(board, 0, 3.1, 0.06, 1.5, 1.1, 0.08)
    _add_part("SignBoard", board, m["blue_sign"], root, col)


WORLD_ASSET_BUILDERS = {
    "jp_neon_tower": _build_jp_neon_tower,
    "jp_street_shop": _build_jp_street_shop,
    "ch_chalet": _build_ch_chalet,
    "it_villa_ochre": lambda r, c, m: _build_it_villa(r, c, m, "pastel_ochre"),
    "it_villa_coral": lambda r, c, m: _build_it_villa(r, c, m, "pastel_coral"),
    "de_euro_block": _build_de_euro_block,
    "us_diner_stop": _build_us_diner_stop,
    "tree_sakura": _build_tree_sakura,
    "tree_alpine_spruce": _build_tree_alpine_spruce,
    "tree_cypress": _build_tree_cypress,
    "tree_olive": _build_tree_olive,
    "mojave_boulder": _build_mojave_boulder,
    "mojave_cactus": _build_mojave_cactus,
    "autobahn_gantry": _build_autobahn_gantry,
    "tunnel_portal": _build_tunnel_portal,
    "boat_riviera": _build_boat_riviera,
    "it_harbour_pier": _build_it_harbour_pier,
    "roadside_sign": _build_roadside_sign,
}


def build_world_asset(key, out_dir):
    col = bpy.data.collections.new(key)
    bpy.context.scene.collection.children.link(col)
    root = bpy.data.objects.new(key, None)
    col.objects.link(root)

    mats = _shared_world_mats()
    WORLD_ASSET_BUILDERS[key](root, col, mats)
    bpy.context.view_layer.update()

    report = {"id": key, "lods": {}}
    for lod_name, dec_ratio, draco_lvl in [("lod0", 1.0, 6), ("lod1", 0.45, 7)]:
        if lod_name == "lod1":
            for child in root.children:
                add_decimate_for_lod(child, dec_ratio)
            bpy.context.view_layer.update()
        out_path = f"{out_dir}/{key}_{lod_name}.glb"
        stats = count_scene_stats([root])
        size_bytes = export_glb(out_path, roots=[root], draco=True, compression_level=draco_lvl)
        report["lods"][lod_name] = {"path": out_path, "bytes": size_bytes, **stats}
    return report
