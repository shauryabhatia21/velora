"""
CLI entry point to build all 14 regional architectural, foliage, tunnel, and coastal GLBs.
Run: blender --background --factory-startup --offline-mode --python tools/blender/build_world_assets.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from export_utils import reset_scene
from world_assets import WORLD_ASSET_BUILDERS, build_world_asset


def main():
    out_dir = os.path.abspath(os.path.join(HERE, "..", "..", "dist", "assets", "models", "world"))
    os.makedirs(out_dir, exist_ok=True)
    reports = []
    for key in WORLD_ASSET_BUILDERS:
        reset_scene()
        reports.append(build_world_asset(key, out_dir))
    with open(os.path.join(out_dir, "world_assets.json"), "w", encoding="utf-8") as f:
        json.dump(reports, f, indent=2)
    print("BLENDER_WORLD_ASSETS_JSON:" + json.dumps(reports))


if __name__ == "__main__":
    main()
