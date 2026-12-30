"""
Parametric sculpted Blender 5.3.1 vehicle generator for VELORA – OPEN ROAD.
Produces cleanly proportioned Y-up Z-forward automotive GLBs using exact
Three-to-Blender coordinate transforms, sculpted arches, recessed flush lights,
detailed cockpits, slotted discs, brake calipers, spinning wheels, and LODs.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from export_utils import (
    to_blender,
    three_matrix_to_blender,
    create_empty,
    build_bmesh_object,
    add_decimate_for_lod,
    export_glb,
    count_scene_stats,
)
from materials import car_paint, automotive_glass, trim_pbr, emissive_pbr


VEHICLE_SPECS = {
    "velora_gt": {
        "name": "VELORA VXR GT",
        "archetype": "gt",
        "paint": (0.77, 0.91, 0.36),
        "caliper": (0.88, 0.94, 0.30),
        "rim": (0.80, 0.84, 0.86),
        "wheel_r": 0.36,
        "wheel_w": 0.27,
        "wheel_x": 0.89,
        "front_z": 1.38,
        "rear_z": -1.35,
        "half_w": 0.98,
        "length": 4.58,
        "deck_y": 0.84,
        "roof_y": 1.22,
        "ground_y": 0.22,
        "wind_z": 0.72,
        "roof_f_z": 0.14,
        "roof_r_z": -0.86,
        "trunk_z": -1.84,
        "interior": True,
        "wing": "swan",
        "spokes": 5,
        "cockpit_cam": (0.34, 1.00, -0.14),
        "hood_cam": (0.0, 1.10, 0.78),
        "driver_side": 1.0,
    },
    "kurama_rs": {
        "name": "Kurama RS Coupe",
        "archetype": "jdm",
        "paint": (0.86, 0.20, 0.22),
        "caliper": (0.95, 0.56, 0.10),
        "rim": (0.76, 0.64, 0.38),
        "wheel_r": 0.35,
        "wheel_w": 0.25,
        "wheel_x": 0.86,
        "front_z": 1.36,
        "rear_z": -1.32,
        "half_w": 0.94,
        "length": 4.44,
        "deck_y": 0.85,
        "roof_y": 1.26,
        "ground_y": 0.21,
        "wind_z": 0.68,
        "roof_f_z": 0.10,
        "roof_r_z": -0.84,
        "trunk_z": -1.80,
        "interior": True,
        "wing": "gt_wing",
        "spokes": 6,
        "cockpit_cam": (-0.34, 1.02, -0.14),
        "hood_cam": (0.0, 1.10, 0.76),
        "driver_side": -1.0,
    },
    "kaiser_s8": {
        "name": "Kaiser S8 Autobahn",
        "archetype": "sedan",
        "paint": (0.20, 0.32, 0.44),
        "caliper": (0.14, 0.45, 0.86),
        "rim": (0.84, 0.87, 0.90),
        "wheel_r": 0.36,
        "wheel_w": 0.25,
        "wheel_x": 0.88,
        "front_z": 1.44,
        "rear_z": -1.40,
        "half_w": 0.96,
        "length": 4.78,
        "deck_y": 0.90,
        "roof_y": 1.38,
        "ground_y": 0.23,
        "wind_z": 0.86,
        "roof_f_z": 0.26,
        "roof_r_z": -0.94,
        "trunk_z": -1.72,
        "interior": True,
        "wing": "lip",
        "spokes": 7,
        "cockpit_cam": (0.35, 1.10, -0.12),
        "hood_cam": (0.0, 1.16, 0.90),
        "driver_side": 1.0,
    },
    "alpin_x7": {
        "name": "Alpin X7 Allroad",
        "archetype": "suv",
        "paint": (0.84, 0.86, 0.83),
        "caliper": (0.82, 0.16, 0.16),
        "rim": (0.64, 0.68, 0.72),
        "wheel_r": 0.41,
        "wheel_w": 0.26,
        "wheel_x": 0.91,
        "front_z": 1.46,
        "rear_z": -1.42,
        "half_w": 1.00,
        "length": 4.74,
        "deck_y": 1.04,
        "roof_y": 1.64,
        "ground_y": 0.31,
        "wind_z": 0.92,
        "roof_f_z": 0.40,
        "roof_r_z": -1.58,
        "trunk_z": -2.12,
        "interior": True,
        "wing": "rails",
        "spokes": 5,
        "cockpit_cam": (0.37, 1.32, -0.06),
        "hood_cam": (0.0, 1.34, 0.98),
        "driver_side": 1.0,
    },
    "monza_spider": {
        "name": "Monza Spider Riviera",
        "archetype": "roadster",
        "paint": (0.78, 0.14, 0.16),
        "caliper": (0.90, 0.74, 0.16),
        "rim": (0.86, 0.88, 0.90),
        "wheel_r": 0.35,
        "wheel_w": 0.26,
        "wheel_x": 0.88,
        "front_z": 1.32,
        "rear_z": -1.28,
        "half_w": 0.96,
        "length": 4.34,
        "deck_y": 0.81,
        "roof_y": 1.16,
        "ground_y": 0.20,
        "wind_z": 0.62,
        "roof_f_z": 0.16,
        "roof_r_z": -0.58,
        "trunk_z": -1.78,
        "interior": True,
        "wing": "hoops",
        "spokes": 5,
        "cockpit_cam": (0.34, 0.98, -0.15),
        "hood_cam": (0.0, 1.06, 0.74),
        "driver_side": 1.0,
    },
}


def _loft_closed_ring(bm, sections, flip_faces=False):
    """Loft a list of cross-section rings [(x, y, z)...] into a watertight closed bmesh shell."""
    rings = [[bm.verts.new(to_blender(x, y, z)) for (x, y, z) in sec] for sec in sections]
    n = len(sections[0])
    for s in range(len(rings) - 1):
        r0, r1 = rings[s], rings[s + 1]
        for i in range(n):
            j = (i + 1) % n
            verts = [r0[i], r0[j], r1[j], r1[i]]
            if flip_faces:
                verts.reverse()
            bm.faces.new(verts)
    front_cap = list(rings[0])
    if not flip_faces:
        front_cap.reverse()
    bm.faces.new(front_cap)
    back_cap = list(rings[-1])
    if flip_faces:
        back_cap.reverse()
    bm.faces.new(back_cap)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def _add_box(bm, cx, cy, cz, sx, sy, sz, rx=0.0, ry=0.0, rz=0.0):
    m = three_matrix_to_blender(cx, cy, cz, sx, sy, sz, rx, ry, rz)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def _add_strut(bm, p0, p1, w, h):
    """Place a watertight beam aligned cleanly between two 3D Three.js points."""
    x0, y0, z0 = p0
    x1, y1, z1 = p1
    dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
    length = math.sqrt(dx * dx + dy * dy + dz * dz)
    if length < 1e-4:
        return
    cx, cy, cz = (x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5
    # Align local Z of box along (dx, dy, dz) in Three.js space
    yaw = math.atan2(dx, dz)
    horiz = math.hypot(dx, dz)
    pitch = -math.atan2(dy, horiz)
    m = three_matrix_to_blender(cx, cy, cz, w, h, length, rx=pitch, ry=yaw, rz=0.0)
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def _build_body_shell(spec):
    """Sculpt streamlined multi-station automotive lower body shell with flush arches & cockpit tub."""
    L = spec["length"] * 0.5
    hw = spec["half_w"]
    gy = spec["ground_y"]
    dy = spec["deck_y"]
    arch = spec["archetype"]

    # Dense station table ensures smooth front/rear curve without chunky bumper shelves
    stations = [
        (L, gy + 0.04, dy * 0.54, dy * 0.58, 0.72, 0.14),
        (L * 0.89, gy + 0.01, dy * 0.75, dy * 0.81, 0.94, 0.05),
        (spec["front_z"], gy, dy * 0.89, dy * 0.94, 1.00, 0.03),
        ((spec["front_z"] + spec["wind_z"]) * 0.5, gy, dy * 0.95, dy * 0.99, 1.00, 0.03),
        (spec["wind_z"], gy, dy * 0.99, dy * 1.03, 0.99, 0.03),
        (0.0, gy, dy * 1.00, dy * 1.02, 0.97, 0.03),
        (spec["rear_z"] * 0.65, gy, dy * 1.03, dy * 1.06, 1.01, 0.03),
        (spec["rear_z"], gy + 0.02, dy * 1.04, dy * 1.07, 1.00, 0.04),
        (-L * 0.90, gy + 0.08, dy * 0.98, dy * 1.01, 0.92, 0.08),
        (-L, gy + 0.12, dy * 0.91, dy * 0.94, 0.78, 0.14),
    ]
    if arch == "suv":
        stations = [(z, sy, by * 1.02, cy * 1.02, ws * 1.02, si * 0.72) for (z, sy, by, cy, ws, si) in stations]
        stations[-1] = (-L, gy + 0.14, dy * 1.02, dy * 1.04, 0.90, 0.08)
        stations[-2] = (-L * 0.90, gy + 0.12, dy * 1.04, dy * 1.06, 0.96, 0.06)

    rings = []
    for z, sy, by, cy, ws, si in stations:
        w = hw * ws
        is_axle = abs(z - spec["front_z"]) < 0.36 or abs(z - spec["rear_z"]) < 0.36
        swell = 1.025 if is_axle else 0.99
        sw = w * swell
        mid_y = sy + (by - sy) * 0.58
        rings.append([
            (0.0, sy, z),
            (w * (0.88 - si), sy + 0.03, z),
            (sw, sy + 0.11, z),
            (sw * 1.01, mid_y, z),
            (sw * 0.92, by, z),
            (sw * 0.54, cy + 0.015, z),
            (0.0, cy + 0.024, z),
            (-sw * 0.54, cy + 0.015, z),
            (-sw * 0.92, by, z),
            (-sw * 1.01, mid_y, z),
            (-sw, sy + 0.11, z),
            (-w * (0.88 - si), sy + 0.03, z),
        ])

    bm = bmesh.new()
    # Loft solid front hood (0..4) and solid rear haunch/tail (6..9) cleanly across cockpit center
    _loft_closed_ring(bm, rings[0:5])
    _loft_closed_ring(bm, rings[6:10])

    # Left and right door sills/flanks framing open cockpit tub (4..6)
    for sx in (-1.0, 1.0):
        door_rings = []
        for idx in (4, 5, 6):
            z, sy, by, cy, ws, si = stations[idx]
            w = hw * ws
            iw = hw * 0.77
            door_rings.append([
                (sx * (w * (0.88 - si)), sy + 0.03, z),
                (sx * w, sy + 0.11, z),
                (sx * (w * 1.01), sy + (by - sy) * 0.58, z),
                (sx * (w * 0.92), by, z),
                (sx * iw, by + 0.01, z),
                (sx * iw, sy + 0.09, z),
            ])
        _loft_closed_ring(bm, door_rings, flip_faces=(sx < 0))

    # Chassis rocker floorpan connecting left & right sides seamlessly
    _add_box(bm, 0.0, gy + 0.02, (spec["wind_z"] + spec["rear_z"] * 0.65) * 0.5, hw * 1.72, 0.08, abs(spec["wind_z"] - spec["rear_z"] * 0.65) + 0.18)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def _build_cabin_and_glass(spec):
    """Build exact-endpoint A/B/C pillars, smooth curved roof skin & flush translucent glazing."""
    hw = spec["half_w"]
    dy = spec["deck_y"]
    ry = spec["roof_y"]
    fz = spec["wind_z"]
    rfz = spec["roof_f_z"]
    rrz = spec["roof_r_z"]
    tz = spec["trunk_z"]
    arch = spec["archetype"]

    if arch == "roadster":
        ws_w = hw * 0.78
        glass_bm = bmesh.new()
        _loft_closed_ring(glass_bm, [
            [(0.0, dy + 0.01, fz), (ws_w, dy + 0.01, fz - 0.06), (ws_w * 0.94, ry, rfz), (0.0, ry + 0.02, rfz + 0.03), (-ws_w * 0.94, ry, rfz), (-ws_w, dy + 0.01, fz - 0.06)],
            [(0.0, dy + 0.01, fz - 0.045), (ws_w * 0.96, dy + 0.01, fz - 0.10), (ws_w * 0.90, ry - 0.02, rfz - 0.04), (0.0, ry, rfz - 0.01), (-ws_w * 0.90, ry - 0.02, rfz - 0.04), (-ws_w * 0.96, dy + 0.01, fz - 0.10)],
        ])
        roof_bm = bmesh.new()
        _add_strut(roof_bm, (-ws_w * 0.94, ry, rfz), (ws_w * 0.94, ry, rfz), 0.055, 0.05)
        for sx in (-1.0, 1.0):
            _add_strut(roof_bm, (sx * ws_w * 0.96, dy + 0.01, fz - 0.06), (sx * ws_w * 0.92, ry, rfz), 0.055, 0.06)
            # Sculpted brushed-bar rollover hoop archbehind seat headrests
            _add_box(roof_bm, sx * 0.36, dy + 0.14, -0.82, 0.24, 0.20, 0.11)
        bmesh.ops.recalc_face_normals(roof_bm, faces=roof_bm.faces)
        return roof_bm, glass_bm

    roof_w = hw * (0.76 if arch == "suv" else 0.67)
    base_w = hw * 0.86
    rw = roof_w * 0.96

    # Smooth painted roof canopy skin
    roof_bm = bmesh.new()
    mid_z = (rfz + rrz) * 0.5
    roof_sections = [
        [(0, ry - 0.025, rfz), (rw * 0.88, ry - 0.032, rfz), (rw, ry - 0.045, rfz), (0, ry + 0.022, rfz), (-rw, ry - 0.045, rfz), (-rw * 0.88, ry - 0.032, rfz)],
        [(0, ry - 0.020, mid_z), (rw * 0.92, ry - 0.030, mid_z), (rw * 1.02, ry - 0.042, mid_z), (0, ry + 0.030, mid_z), (-rw * 1.02, ry - 0.042, mid_z), (-rw * 0.92, ry - 0.030, mid_z)],
        [(0, ry - 0.025, rrz), (rw * 0.88, ry - 0.032, rrz), (rw * 0.98, ry - 0.045, rrz), (0, ry + 0.018, rrz), (-rw * 0.98, ry - 0.045, rrz), (-rw * 0.88, ry - 0.032, rrz)],
    ]
    _loft_closed_ring(roof_bm, roof_sections)

    # Exact-anchored A-pillars, C-pillars & subtle B-pillars — zero protruding ears!
    for sx in (-1.0, 1.0):
        _add_strut(roof_bm, (sx * base_w * 0.89, dy + 0.01, fz - 0.04), (sx * rw * 0.95, ry - 0.02, rfz + 0.01), 0.055, 0.065)
        _add_strut(roof_bm, (sx * rw * 0.94, ry - 0.02, rrz), (sx * base_w * 0.85, dy + 0.01, tz + 0.04), 0.075, 0.085)
        _add_strut(roof_bm, (sx * base_w * 0.91, dy + 0.02, mid_z - 0.05), (sx * rw * 0.98, ry - 0.03, mid_z - 0.05), 0.045, 0.055)
    bmesh.ops.recalc_face_normals(roof_bm, faces=roof_bm.faces)

    # Flush curved front windshield & rear fastback glazing
    glass_bm = bmesh.new()
    _loft_closed_ring(glass_bm, [
        [(0, dy + 0.01, fz), (base_w * 0.85, dy + 0.01, fz - 0.04), (rw * 0.92, ry - 0.02, rfz), (0, ry + 0.01, rfz + 0.02), (-rw * 0.92, ry - 0.02, rfz), (-base_w * 0.85, dy + 0.01, fz - 0.04)],
        [(0, dy + 0.01, fz - 0.03), (base_w * 0.83, dy + 0.01, fz - 0.07), (rw * 0.90, ry - 0.03, rfz - 0.03), (0, ry - 0.004, rfz - 0.01), (-rw * 0.90, ry - 0.03, rfz - 0.03), (-base_w * 0.83, dy + 0.01, fz - 0.07)],
    ])
    _loft_closed_ring(glass_bm, [
        [(0, ry - 0.02, rrz), (rw * 0.90, ry - 0.03, rrz), (base_w * 0.82, dy + 0.01, tz + 0.04), (0, dy + 0.025, tz + 0.05), (-base_w * 0.82, dy + 0.01, tz + 0.04), (-rw * 0.90, ry - 0.03, rrz)],
        [(0, ry - 0.03, rrz - 0.03), (rw * 0.88, ry - 0.04, rrz - 0.03), (base_w * 0.80, dy + 0.01, tz + 0.01), (0, dy + 0.015, tz + 0.02), (-base_w * 0.80, dy + 0.01, tz + 0.01), (-rw * 0.88, ry - 0.04, rrz - 0.03)],
    ])
    bmesh.ops.recalc_face_normals(glass_bm, faces=glass_bm.faces)
    return roof_bm, glass_bm


def _build_wheel_assembly(spec, is_left_side):
    """Build detailed tire + concave Y-spoke metallic rim + vented disc + painted caliper."""
    R = spec["wheel_r"]
    W = spec["wheel_w"]
    sign = 1.0 if is_left_side else -1.0

    tire_bm = bmesh.new()
    seg_circ = 32
    prof = [
        (-W * 0.44, R * 0.72),
        (-W * 0.50, R * 0.86),
        (-W * 0.46, R * 0.98),
        (-W * 0.34, R * 1.00),
        (W * 0.34, R * 1.00),
        (W * 0.46, R * 0.98),
        (W * 0.50, R * 0.86),
        (W * 0.44, R * 0.72),
        (W * 0.36, R * 0.68),
        (-W * 0.36, R * 0.68),
    ]
    rings = []
    for a in range(seg_circ):
        ang = a * math.tau / seg_circ
        ca, sa = math.cos(ang), math.sin(ang)
        rings.append([tire_bm.verts.new(to_blender(px, ca * pr, sa * pr)) for (px, pr) in prof])
    np = len(prof)
    for a in range(seg_circ):
        b = (a + 1) % seg_circ
        for p in range(np):
            q = (p + 1) % np
            tire_bm.faces.new([rings[a][p], rings[b][p], rings[b][q], rings[a][q]])
    bmesh.ops.recalc_face_normals(tire_bm, faces=tire_bm.faces)

    rim_bm = bmesh.new()
    m_lip = three_matrix_to_blender(sign * W * 0.06, 0.0, 0.0, rx=0.0, ry=0.0, rz=-sign * math.pi / 2)
    bmesh.ops.create_cone(rim_bm, cap_ends=True, cap_tris=False, segments=24, radius1=R * 0.69, radius2=R * 0.66, depth=W * 0.56, matrix=m_lip)
    m_hub = three_matrix_to_blender(sign * W * 0.30, 0.0, 0.0, rx=0.0, ry=0.0, rz=-sign * math.pi / 2)
    bmesh.ops.create_cone(rim_bm, cap_ends=True, cap_tris=False, segments=16, radius1=R * 0.20, radius2=R * 0.16, depth=0.06, matrix=m_hub)

    spokes = spec["spokes"]
    for i in range(spokes):
        ang = i * math.tau / spokes
        for twin in (-0.11, 0.11):
            sa = math.sin(ang + twin)
            ca = math.cos(ang + twin)
            sy = ca * R * 0.43
            sz = sa * R * 0.43
            _add_strut(rim_bm, (sign * W * 0.27, 0.0, 0.0), (sign * W * 0.36, sy * 1.55, sz * 1.55), 0.024, 0.028)

    disc_bm = bmesh.new()
    m_disc = three_matrix_to_blender(sign * 0.02, 0.0, 0.0, rx=0.0, ry=0.0, rz=-sign * math.pi / 2)
    bmesh.ops.create_cone(disc_bm, cap_ends=True, cap_tris=False, segments=20, radius1=R * 0.54, radius2=R * 0.54, depth=0.032, matrix=m_disc)

    cal_bm = bmesh.new()
    _add_box(cal_bm, sign * 0.04, R * 0.34, -R * 0.26, 0.085, 0.18, 0.13)
    return tire_bm, rim_bm, disc_bm, cal_bm


def _build_cockpit_interior(spec, root, mats, collection):
    """Build sculpted interior dash, subtle instrument cluster, bolstered seats & 32-seg steering wheel."""
    dy = spec["deck_y"]
    gy = spec["ground_y"]
    ds = spec.get("driver_side", 1.0)
    driver_x = ds * 0.34

    int_bm = bmesh.new()
    _add_box(int_bm, 0.0, gy + 0.07, 0.0, spec["half_w"] * 1.48, 0.06, 2.0)
    _add_box(int_bm, 0.0, dy - 0.14, 0.60, spec["half_w"] * 1.44, 0.22, 0.42)
    _add_box(int_bm, driver_x, dy + 0.00, 0.55, 0.38, 0.09, 0.30)  # slim gauge binnacle hood
    _add_box(int_bm, 0.0, gy + 0.25, 0.08, 0.22, 0.26, 1.34)
    for sx in (-1.0, 1.0):
        _add_box(int_bm, sx * 0.35, gy + 0.22, -0.22, 0.44, 0.13, 0.50)
        _add_box(int_bm, sx * 0.35, gy + 0.52, -0.45, 0.42, 0.52, 0.12, rx=0.18)
        _add_box(int_bm, sx * 0.35, gy + 0.82, -0.49, 0.22, 0.16, 0.10)
        _add_box(int_bm, sx * (spec["half_w"] * 0.77), dy - 0.20, 0.06, 0.08, 0.36, 1.30)
    build_bmesh_object("CockpitInterior", int_bm, mats["interior"], parent=root, collection=collection, smooth=True)

    # Subtle matte-emissive crisp cluster dial panel (no blown-out white glare!)
    screen_bm = bmesh.new()
    _add_box(screen_bm, driver_x, dy - 0.04, 0.39, 0.28, 0.068, 0.018, rx=0.14)
    _add_box(screen_bm, 0.0, dy - 0.05, 0.39, 0.20, 0.09, 0.018, rx=0.10)
    build_bmesh_object("DashDisplays", screen_bm, mats["dash_glow"], parent=root, collection=collection, smooth=False)

    # Compact shifter, pedals & slim low-profile mirror cleanly tucked at windshield header
    detail_bm = bmesh.new()
    _add_box(detail_bm, 0.0, gy + 0.44, 0.02, 0.030, 0.11, 0.030, rx=-0.10)
    _add_box(detail_bm, driver_x + 0.07, gy + 0.18, 0.52, 0.055, 0.09, 0.018, rx=-0.35)
    _add_box(detail_bm, driver_x - 0.06, gy + 0.18, 0.52, 0.065, 0.085, 0.018, rx=-0.35)
    _add_box(detail_bm, 0.0, spec["roof_y"] - 0.045, spec["roof_f_z"] + 0.16, 0.095, 0.022, 0.014)
    build_bmesh_object("CockpitDetails", detail_bm, mats["alloy"], parent=root, collection=collection, smooth=False)

    # Smooth 32-segment motorsport steering wheel
    steer_pivot = create_empty("SteeringWheel", (driver_x, dy - 0.06, 0.28), parent=root, collection=collection)
    sw_bm = bmesh.new()
    n_seg = 32
    r_wheel = 0.155
    tube_r = 0.017
    rings = []
    for i in range(n_seg):
        a = i * math.tau / n_seg
        cx, cy = math.cos(a) * r_wheel, math.sin(a) * r_wheel
        nx, ny = math.cos(a), math.sin(a)
        rings.append([
            sw_bm.verts.new(to_blender(cx + nx * tube_r, cy + ny * tube_r, 0.0)),
            sw_bm.verts.new(to_blender(cx, cy, tube_r)),
            sw_bm.verts.new(to_blender(cx - nx * tube_r, cy - ny * tube_r, 0.0)),
            sw_bm.verts.new(to_blender(cx, cy, -tube_r)),
        ])
    for i in range(n_seg):
        j = (i + 1) % n_seg
        for p in range(4):
            q = (p + 1) % 4
            sw_bm.faces.new([rings[i][p], rings[j][p], rings[j][q], rings[i][q]])
    m_sw = three_matrix_to_blender(0.0, 0.0, 0.0, rx=math.pi / 2)
    bmesh.ops.create_cone(sw_bm, cap_ends=True, cap_tris=False, segments=16, radius1=0.05, radius2=0.046, depth=0.036, matrix=m_sw)
    _add_box(sw_bm, 0.0, 0.0, 0.0, r_wheel * 1.88, 0.024, 0.016)
    _add_box(sw_bm, 0.0, -r_wheel * 0.45, 0.0, 0.026, r_wheel * 0.88, 0.016)
    bmesh.ops.recalc_face_normals(sw_bm, faces=sw_bm.faces)
    build_bmesh_object("SteeringWheelMesh", sw_bm, mats["carbon"], parent=steer_pivot, collection=collection, smooth=True, sharp_angle_deg=180.0)
    steer_pivot.rotation_euler = (math.radians(-18), 0.0, 0.0)

    stripe_bm = bmesh.new()
    _add_box(stripe_bm, 0.0, r_wheel, 0.0, 0.020, 0.036, 0.038)
    build_bmesh_object("SteeringStripe", stripe_bm, mats["caliper"], parent=steer_pivot, collection=collection, smooth=False)

    if "cockpit_cam" in spec:
        create_empty("CockpitCamAnchor", spec["cockpit_cam"], parent=root, collection=collection)
    if "hood_cam" in spec:
        create_empty("HoodCamAnchor", spec["hood_cam"], parent=root, collection=collection)


def build_vehicle_asset(key, out_dir):
    spec = VEHICLE_SPECS[key]
    col = bpy.data.collections.new(spec["name"])
    bpy.context.scene.collection.children.link(col)

    mats = {
        "paint": car_paint(f"{key}_CarPaint", spec["paint"]),
        "glass": automotive_glass(f"{key}_WindowGlass", alpha=0.22 if spec["interior"] else 0.90),
        "carbon": trim_pbr(f"{key}_CarbonTrim", (0.06, 0.08, 0.10), metallic=0.28, roughness=0.42),
        "rubber": trim_pbr(f"{key}_TireRubber", (0.05, 0.06, 0.07), metallic=0.02, roughness=0.88),
        "alloy": trim_pbr(f"{key}_AlloyRim", spec["rim"], metallic=0.92, roughness=0.20),
        "rotor": trim_pbr(f"{key}_BrakeRotor", (0.36, 0.39, 0.42), metallic=0.88, roughness=0.42),
        "caliper": car_paint(f"{key}_BrakeCaliper", spec["caliper"], metallic=0.55, roughness=0.30, coat=0.6),
        "headlight": emissive_pbr(f"{key}_Headlights", (0.90, 0.96, 1.0), (0.85, 0.94, 1.0), strength=1.5),
        "taillight": emissive_pbr(f"{key}_Taillights", (0.95, 0.10, 0.18), (1.0, 0.12, 0.22), strength=1.4),
        "interior": trim_pbr(f"{key}_InteriorTrim", (0.10, 0.12, 0.14), metallic=0.06, roughness=0.72),
        "dash_glow": emissive_pbr(f"{key}_DashDisplay", (0.04, 0.11, 0.15), (0.08, 0.36, 0.38), strength=0.35),
    }

    root = bpy.data.objects.new(key, None)
    col.objects.link(root)

    body_bm = _build_body_shell(spec)
    roof_bm, glass_bm = _build_cabin_and_glass(spec)
    body_obj = build_bmesh_object("BodyShell", body_bm, mats["paint"], parent=root, collection=col, smooth=True, sharp_angle_deg=36.0, subsurf=1)
    roof_obj = build_bmesh_object("RoofAndPillars", roof_bm, mats["paint"], parent=root, collection=col, smooth=True, sharp_angle_deg=38.0)
    glass_obj = build_bmesh_object("CabinGlass", glass_bm, mats["glass"], parent=root, collection=col, smooth=True, sharp_angle_deg=42.0)

    # Flush integrated aero trim, grille, integrated diffuser, sculpted mirrors, clean wing & exhausts
    L = spec["length"] * 0.5
    hw = spec["half_w"]
    gy = spec["ground_y"]
    dy = spec["deck_y"]
    trim_bm = bmesh.new()
    _add_box(trim_bm, 0.0, gy - 0.01, L * 0.95, hw * 1.48, 0.04, 0.22)  # tucked front lip splitter
    _add_box(trim_bm, 0.0, gy + 0.14, L * 0.97, hw * 1.05, 0.16, 0.08)  # recessed front grille
    for gx in (-0.30, -0.15, 0.0, 0.15, 0.30):
        _add_box(trim_bm, gx, gy + 0.14, L * 0.99, 0.016, 0.14, 0.04)
    _add_box(trim_bm, 0.0, gy + 0.09, -L * 0.93, hw * 1.30, 0.14, 0.16)  # flush tucked rear diffuser
    for sx in (-1.0, 1.0):
        _add_box(trim_bm, sx * hw * 0.62, gy + 0.13, L * 0.94, 0.24, 0.14, 0.09)
        _add_box(trim_bm, sx * hw * 0.93, gy + 0.01, 0.0, 0.08, 0.05, spec["front_z"] - spec["rear_z"] - 0.92)
        # Compact tear-drop door mirror cleanly attached to door shoulder via neck stalk
        _add_strut(trim_bm, (sx * hw * 0.88, dy + 0.01, spec["wind_z"] - 0.14), (sx * (hw + 0.06), dy + 0.06, spec["wind_z"] - 0.18), 0.03, 0.03)
        _add_box(trim_bm, sx * (hw + 0.08), dy + 0.065, spec["wind_z"] - 0.19, 0.14, 0.075, 0.11, ry=-sx * 0.16)
        _add_box(trim_bm, sx * hw * 0.94, dy - 0.04, 0.04, 0.025, 0.025, 0.17)  # door handle
        for fx in (-0.09, 0.09):
            if fx == 0.09 and spec["archetype"] not in ("gt", "jdm", "sedan"):
                continue
            m_ex = three_matrix_to_blender(sx * (hw * 0.44) + fx, gy + 0.08, -L * 0.96, rx=math.pi / 2)
            bmesh.ops.create_cone(trim_bm, cap_ends=True, cap_tris=False, segments=12, radius1=0.044, radius2=0.044, depth=0.12, matrix=m_ex)
    for d in (-0.36, -0.18, 0.0, 0.18, 0.36):
        _add_box(trim_bm, d, gy + 0.09, -L * 0.94, 0.022, 0.13, 0.12)
    if spec["wing"] in ("swan", "gt_wing"):
        wy = spec["deck_y"] + 0.18
        wz = -L * 0.88
        _add_box(trim_bm, 0.0, wy, wz, hw * 1.54, 0.035, 0.21, rx=0.06)
        for sx in (-0.38, 0.38):
            _add_box(trim_bm, sx, wy - 0.09, wz + 0.02, 0.032, 0.17, 0.09)
        for sx in (-1.0, 1.0):
            _add_box(trim_bm, sx * hw * 0.78, wy + 0.005, wz, 0.026, 0.11, 0.24)
    elif spec["wing"] == "lip":
        _add_box(trim_bm, 0.0, dy + 0.025, -L * 0.90, hw * 1.38, 0.042, 0.09, rx=0.14)
    elif spec["wing"] == "rails":
        for sx in (-hw * 0.63, hw * 0.63):
            _add_box(trim_bm, sx, spec["roof_y"] + 0.04, (spec["roof_f_z"] + spec["roof_r_z"]) * 0.5, 0.05, 0.05, abs(spec["roof_f_z"] - spec["roof_r_z"]) * 0.88)
    build_bmesh_object("AeroTrim", trim_bm, mats["carbon"], parent=root, collection=col, smooth=False)

    # Flush recessed headlamps (sitting neatly inside tapered nose height dy*0.54, NOT hovering over hood!)
    head_bm = bmesh.new()
    tail_bm = bmesh.new()
    for sx in (-1.0, 1.0):
        _add_box(head_bm, sx * hw * 0.60, dy * 0.53, L * 0.90, 0.28, 0.058, 0.09, rx=0.18, ry=sx * 0.22)
        _add_box(head_bm, sx * hw * 0.69, dy * 0.45, L * 0.93, 0.04, 0.055, 0.06, ry=sx * 0.20)
        _add_box(tail_bm, sx * hw * 0.58, dy * 0.84, -L * 0.93, 0.36, 0.062, 0.06, ry=-sx * 0.14)
        _add_box(tail_bm, sx * hw * 0.62, dy * 0.78, -L * 0.94, 0.24, 0.022, 0.05, ry=-sx * 0.14)
    _add_box(tail_bm, 0.0, dy * 0.84, -L * 0.94, hw * 1.18, 0.030, 0.045)
    build_bmesh_object("Headlights", head_bm, mats["headlight"], parent=root, collection=col, smooth=False)
    build_bmesh_object("Taillights", tail_bm, mats["taillight"], parent=root, collection=col, smooth=False)

    if spec["interior"]:
        _build_cockpit_interior(spec, root, mats, col)

    wheels_meta = [
        ("FL", spec["wheel_x"], spec["wheel_r"], spec["front_z"], True, True),
        ("FR", -spec["wheel_x"], spec["wheel_r"], spec["front_z"], False, True),
        ("RL", spec["wheel_x"], spec["wheel_r"], spec["rear_z"], True, False),
        ("RR", -spec["wheel_x"], spec["wheel_r"], spec["rear_z"], False, False),
    ]
    wheel_objs = []
    for tag, wx, wr, wz, is_left, is_front in wheels_meta:
        pivot = create_empty(f"WheelPivot_{tag}", (wx, wr, wz), parent=root, collection=col) if is_front else root
        spin_node = create_empty(f"Wheel_{tag}", (0.0, 0.0, 0.0) if is_front else (wx, wr, wz), parent=pivot, collection=col)
        tire_bm, rim_bm, disc_bm, cal_bm = _build_wheel_assembly(spec, is_left)
        t_obj = build_bmesh_object(f"Tire_{tag}", tire_bm, mats["rubber"], parent=spin_node, collection=col, smooth=True, sharp_angle_deg=45.0)
        r_obj = build_bmesh_object(f"Rim_{tag}", rim_bm, mats["alloy"], parent=spin_node, collection=col, smooth=True, sharp_angle_deg=35.0)
        d_obj = build_bmesh_object(f"Disc_{tag}", disc_bm, mats["rotor"], parent=spin_node, collection=col, smooth=True)
        c_pos_parent = pivot if is_front else root
        cal_obj = build_bmesh_object(f"Caliper_{tag}", cal_bm, mats["caliper"], parent=c_pos_parent, collection=col, smooth=False)
        if not is_front:
            cal_obj.location = to_blender(wx, wr, wz)
        wheel_objs.append((t_obj, r_obj, d_obj, cal_obj))

    bpy.context.view_layer.update()

    report = {"id": key, "name": spec["name"], "lods": {}}
    lod_configs = [("lod0", 1.0, 6), ("lod1", 0.45, 7), ("lod2", 0.22, 8)]
    for lod_name, dec_ratio, draco_lvl in lod_configs:
        if lod_name != "lod0":
            for obj in (body_obj, roof_obj, glass_obj):
                add_decimate_for_lod(obj, dec_ratio)
            for t_obj, r_obj, d_obj, _ in wheel_objs:
                add_decimate_for_lod(t_obj, max(0.35, dec_ratio))
                add_decimate_for_lod(r_obj, max(0.30, dec_ratio))
                if lod_name == "lod2":
                    d_obj.hide_viewport = True
                    d_obj.hide_render = True
        bpy.context.view_layer.update()
        out_path = f"{out_dir}/{key}_{lod_name}.glb"
        stats = count_scene_stats([root])
        size_bytes = export_glb(out_path, roots=[root], draco=True, compression_level=draco_lvl)
        report["lods"][lod_name] = {"path": out_path, "bytes": size_bytes, **stats}
    return report
