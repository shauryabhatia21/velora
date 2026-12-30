"""
CLI entry point to build all 5 VELORA Phase 1 vehicles in Blender 5.3.1 with LODs & Draco GLB export.
Run: blender --background --factory-startup --offline-mode --python tools/blender/build_vehicles.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from export_utils import reset_scene
from vehicle_builder import VEHICLE_SPECS, build_vehicle_asset


def main():
    out_dir = os.path.abspath(os.path.join(HERE, "..", "..", "dist", "assets", "models", "vehicles"))
    os.makedirs(out_dir, exist_ok=True)
    reports = []
    for key in VEHICLE_SPECS:
        reset_scene()
        reports.append(build_vehicle_asset(key, out_dir))
    manifest_path = os.path.join(out_dir, "vehicles.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(reports, f, indent=2)
    print("BLENDER_VEHICLE_BUILD_JSON:" + json.dumps(reports))


if __name__ == "__main__":
    main()
