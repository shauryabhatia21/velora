import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { DRACOLoader } from './vendor/loaders/DRACOLoader.js';

/**
 * Reusable zero-bundler GLB/Texture/LOD asset manager with caching,
 * progress reporting, shallow hierarchy cloning, and complete GPU disposal.
 */
export class AssetManager {
  constructor(options = {}) {
    this.dracoPath = options.dracoPath || './vendor/draco/gltf/';
    this.onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
    this._gltfLoader = null;
    this._dracoLoader = null;
    this._texLoader = null;
    this._gltfCache = new Map();
    this._texCache = new Map();
    this._lodCache = new Map();
    this._progress = new Map();
  }

  _ensureLoaders() {
    if (!this._gltfLoader) {
      this._dracoLoader = new DRACOLoader();
      this._dracoLoader.setDecoderPath(this.dracoPath);
      this._gltfLoader = new GLTFLoader();
      this._gltfLoader.setDRACOLoader(this._dracoLoader);
    }
    if (!this._texLoader) this._texLoader = new THREE.TextureLoader();
  }

  _reportProgress(url, loaded, total) {
    this._progress.set(url, { loaded, total: total > 0 ? total : loaded });
    if (!this.onProgress) return;
    this.onProgress(this.getProgress());
  }

  getProgress() {
    let loaded = 0, total = 0, done = 0;
    for (const item of this._progress.values()) {
      loaded += item.loaded || 0;
      total += item.total || 0;
      if (item.total > 0 && item.loaded >= item.total) done++;
    }
    const items = this._progress.size;
    return {
      items,
      completed: done,
      loadedBytes: loaded,
      totalBytes: total,
      ratio: total > 0 ? Math.min(1, loaded / total) : (items > 0 ? done / items : 1),
    };
  }

  async loadGLB(url, options = {}) {
    this._ensureLoaders();
    let pending = this._gltfCache.get(url);
    if (!pending) {
      this._reportProgress(url, 0, 1);
      pending = new Promise((resolve, reject) => {
        this._gltfLoader.load(
          url,
          gltf => {
            gltf.scene.traverse(obj => {
              if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
              }
            });
            this._reportProgress(url, 1, 1);
            resolve(gltf);
          },
          evt => {
            if (evt && evt.total > 0) this._reportProgress(url, evt.loaded, evt.total);
          },
          err => {
            this._gltfCache.delete(url);
            reject(err);
          }
        );
      });
      this._gltfCache.set(url, pending);
    }
    const gltf = await pending;
    if (options.clone) return this.cloneScene(gltf.scene, options);
    return gltf;
  }

  /**
   * Deep-clone the Object3D hierarchy while sharing immutable BufferGeometries
   * and (by default) materials to minimize VRAM and draw-state overhead.
   */
  cloneScene(source, { cloneMaterials = false } = {}) {
    const cloned = source.clone(true);
    if (cloneMaterials) {
      const matMap = new Map();
      cloned.traverse(obj => {
        if (!obj.isMesh || !obj.material) return;
        const mapOne = m => {
          if (!matMap.has(m)) matMap.set(m, m.clone());
          return matMap.get(m);
        };
        obj.material = Array.isArray(obj.material) ? obj.material.map(mapOne) : mapOne(obj.material);
      });
    }
    return cloned;
  }

  async loadTexture(url, options = {}) {
    this._ensureLoaders();
    let pending = this._texCache.get(url);
    if (!pending) {
      pending = new Promise((resolve, reject) => {
        this._texLoader.load(
          url,
          tex => {
            tex.colorSpace = options.colorSpace || THREE.SRGBColorSpace;
            tex.flipY = options.flipY ?? false;
            tex.wrapS = tex.wrapT = options.wrap || THREE.RepeatWrapping;
            if (options.repeat) tex.repeat.set(options.repeat[0], options.repeat[1]);
            tex.needsUpdate = true;
            resolve(tex);
          },
          undefined,
          err => {
            this._texCache.delete(url);
            reject(err);
          }
        );
      });
      this._texCache.set(url, pending);
    }
    return pending;
  }

  /**
   * Load progressive LOD levels into a THREE.LOD node:
   * levels = [{ url, distance }, ...]
   */
  async loadLOD(levels = [], options = {}) {
    const lod = new THREE.LOD();
    const sorted = [...levels].sort((a, b) => a.distance - b.distance);
    const gltfs = await Promise.all(sorted.map(lvl => this.loadGLB(lvl.url, { clone: true, cloneMaterials: options.cloneMaterials })));
    for (let i = 0; i < sorted.length; i++) {
      lod.addLevel(gltfs[i], sorted[i].distance);
    }
    return lod;
  }

  async preload(urls = [], onEach = null) {
    const tasks = urls.map(async url => {
      const res = url.endsWith('.glb') || url.endsWith('.gltf') ? await this.loadGLB(url) : await this.loadTexture(url);
      onEach?.(url, res, this.getProgress());
      return res;
    });
    return Promise.all(tasks);
  }

  _disposeObject3D(root) {
    const geos = new Set();
    const mats = new Set();
    const texs = new Set();
    root.traverse(obj => {
      if (obj.geometry) geos.add(obj.geometry);
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of list) {
          mats.add(m);
          for (const v of Object.values(m)) {
            if (v && v.isTexture) texs.add(v);
          }
        }
      }
    });
    for (const t of texs) {
      t.image?.close?.();
      t.dispose();
    }
    for (const m of mats) m.dispose();
    for (const g of geos) g.dispose();
  }

  async disposeAsset(url) {
    const gltfPromise = this._gltfCache.get(url);
    if (gltfPromise) {
      this._gltfCache.delete(url);
      try {
        const gltf = await gltfPromise;
        this._disposeObject3D(gltf.scene);
      } catch {}
    }
    const texPromise = this._texCache.get(url);
    if (texPromise) {
      this._texCache.delete(url);
      try {
        const tex = await texPromise;
        tex.image?.close?.();
        tex.dispose();
      } catch {}
    }
  }

  disposeAll() {
    for (const url of [...this._gltfCache.keys()]) this.disposeAsset(url);
    for (const url of [...this._texCache.keys()]) this.disposeAsset(url);
    this._lodCache.clear();
    this._progress.clear();
    this._dracoLoader?.dispose();
    this._dracoLoader = null;
    this._gltfLoader = null;
    this._texLoader = null;
  }
}
