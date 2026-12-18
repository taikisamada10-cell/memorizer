import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BONE_BY_ID } from "../data/bones";
import { MUSCLE_BY_ID } from "../data/muscles";
import { t } from "../i18n";
import type { AnatomyKind, Lang } from "../types";
import {
  preferredSideForIds,
  resolveNodeName,
  type AnatomyPartRole,
} from "./anatomy3dMapping";

export interface Anatomy3dOptions {
  litIds: Set<string>;
  selectedId?: string | null;
  lang: Lang;
  clickable?: boolean;
  dimNonLit?: boolean;
  hideLabelsInQuiz?: boolean;
  onClick?: (id: string) => void;
  onSwitchTo2d?: () => void;
}

export interface Anatomy3dHandle {
  el: HTMLElement;
  updateState: (patch: Partial<Anatomy3dOptions>) => void;
  destroy: () => void;
}

interface TaggedMeshEntry {
  mesh: THREE.Mesh;
  anatomyId: string | null;
  role: AnatomyPartRole;
  isInnerSkeleton: boolean;
}

const TARGET_HEIGHT = 2.04;
const DEFAULT_TARGET = new THREE.Vector3(0, 1.03, 0);
const DEFAULT_DISTANCE = 2.68;

let cachedSoftwareGl: boolean | null = null;
function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === "undefined") {
    cachedSoftwareGl = false;
    return false;
  }
  let canvas: HTMLCanvasElement | null = document.createElement("canvas");
  try {
    const gl =
      (canvas.getContext("webgl2") as WebGL2RenderingContext | null) ||
      (canvas.getContext("webgl") as WebGLRenderingContext | null);
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
      const vendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || "");
      const info = `${vendor} ${renderer}`;
      cachedSoftwareGl = /swiftshader|llvmpipe|softpipe|warp|software|microsoft basic/i.test(info);
    } else {
      cachedSoftwareGl = false;
    }
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = false;
    return false;
  } finally {
    canvas = null;
  }
}

function flushSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  const gl2 = gl as WebGL2RenderingContext;
  if (typeof gl2.fenceSync === "function" && typeof gl2.clientWaitSync === "function") {
    const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) {
      gl2.flush();
      gl2.clientWaitSync(sync, gl2.SYNC_FLUSH_COMMANDS_BIT, 0);
      gl2.deleteSync(sync);
      return;
    }
  }
  gl.finish();
}

function splitGeometryByRule(
  srcGeom: THREE.BufferGeometry,
  splitMode: "hip" | "sacrum"
): { id: string; geometry: THREE.BufferGeometry }[] {
  const geom = srcGeom.index ? srcGeom.toNonIndexed() : srcGeom;
  const posAttr = geom.getAttribute("position") as THREE.BufferAttribute;
  const normAttr = geom.getAttribute("normal") as THREE.BufferAttribute | undefined;
  if (!posAttr) return [];

  geom.computeBoundingBox();
  const box = geom.boundingBox!;
  const sizeY = Math.max(box.max.y - box.min.y, 1e-4);
  const sizeZ = Math.max(box.max.z - box.min.z, 1e-4);

  const buckets = new Map<string, { pos: number[]; norm: number[] }>();
  const addTri = (bucketId: string, i0: number, i1: number, i2: number) => {
    let b = buckets.get(bucketId);
    if (!b) {
      b = { pos: [], norm: [] };
      buckets.set(bucketId, b);
    }
    for (const idx of [i0, i1, i2]) {
      b.pos.push(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
      if (normAttr) {
        b.norm.push(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx));
      }
    }
  };

  const count = posAttr.count;
  const hipYSplit = box.min.y + sizeY * 0.44;
  const hipZSplit = box.min.z + sizeZ * 0.56;
  const sacrumYSplit = box.min.y + sizeY * 0.24;

  for (let i = 0; i + 2 < count; i += 3) {
    const cy = (posAttr.getY(i) + posAttr.getY(i + 1) + posAttr.getY(i + 2)) / 3;
    const cz = (posAttr.getZ(i) + posAttr.getZ(i + 1) + posAttr.getZ(i + 2)) / 3;
    let id: string;
    if (splitMode === "hip") {
      if (cy >= hipYSplit) id = "ilium";
      else if (cz >= hipZSplit) id = "pubis";
      else id = "ischium";
    } else {
      id = cy < sacrumYSplit ? "coccyx" : "sacrum";
    }
    addTri(id, i, i + 1, i + 2);
  }

  const results: { id: string; geometry: THREE.BufferGeometry }[] = [];
  for (const [id, data] of buckets.entries()) {
    if (data.pos.length < 9) continue;
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(data.pos, 3));
    if (data.norm.length === data.pos.length) {
      out.setAttribute("normal", new THREE.Float32BufferAttribute(data.norm, 3));
    } else {
      out.computeVertexNormals();
    }
    out.computeBoundingBox();
    out.computeBoundingSphere();
    results.push({ id, geometry: out });
  }
  return results;
}

interface PreparedTemplate {
  parts: {
    geometry: THREE.BufferGeometry;
    anatomyId: string | null;
    role: AnatomyPartRole;
    matrixWorld: THREE.Matrix4;
  }[];
}

const templateCache = new Map<AnatomyKind, Promise<PreparedTemplate>>();

function loadPreparedTemplate(kind: AnatomyKind): Promise<PreparedTemplate> {
  const existing = templateCache.get(kind);
  if (existing) return existing;

  const url = kind === "bones" ? "/assets/models/skeleton.glb" : "/assets/models/muscles.glb";
  const loader = new GLTFLoader();

  const promise = new Promise<PreparedTemplate>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const scale = TARGET_HEIGHT / Math.max(size.y, 1e-4);

        const normMatrix = new THREE.Matrix4().compose(
          new THREE.Vector3(-center.x * scale, -box.min.y * scale, -center.z * scale),
          new THREE.Quaternion(),
          new THREE.Vector3(scale, scale, scale)
        );

        const parts: PreparedTemplate["parts"] = [];
        root.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
          const resolved = resolveNodeName(kind, obj.name || "");
          const worldMat = new THREE.Matrix4().multiplyMatrices(normMatrix, obj.matrixWorld);

          if (resolved.splitMode) {
            const splits = splitGeometryByRule(obj.geometry, resolved.splitMode);
            for (const sp of splits) {
              parts.push({
                geometry: sp.geometry,
                anatomyId: sp.id,
                role: resolved.role,
                matrixWorld: worldMat,
              });
            }
            obj.geometry.dispose();
          } else {
            const g = obj.geometry;
            if (!g.getAttribute("normal")) g.computeVertexNormals();
            parts.push({
              geometry: g,
              anatomyId: resolved.id,
              role: resolved.role,
              matrixWorld: worldMat,
            });
          }
          if (obj.material) {
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        });

        resolve({ parts });
      },
      undefined,
      (err) => {
        templateCache.delete(kind);
        reject(err);
      }
    );
  });

  templateCache.set(kind, promise);
  return promise;
}

function createBoneBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#c8c8c8";
  ctx.fillRect(0, 0, 256, 256);

  // Subtle osteon/trabecular surface variation
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 1600; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 0.6 + rand() * 1.9;
    const v = Math.floor(155 + rand() * 80);
    ctx.fillStyle = `rgba(${v},${v},${v},0.25)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createMuscleTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const albedoC = document.createElement("canvas");
  albedoC.width = 256;
  albedoC.height = 256;
  const actx = albedoC.getContext("2d")!;
  actx.fillStyle = "#b7463e";
  actx.fillRect(0, 0, 256, 256);

  const bumpC = document.createElement("canvas");
  bumpC.width = 256;
  bumpC.height = 256;
  const bctx = bumpC.getContext("2d")!;
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, 256, 256);

  // Striated muscle myofibril striations
  for (let x = 0; x < 256; x += 4) {
    const wave = Math.sin((x / 256) * Math.PI * 12) * 0.5 + 0.5;
    const r = Math.floor(156 + wave * 38);
    const g = Math.floor(54 + wave * 20);
    const b = Math.floor(48 + wave * 16);
    actx.fillStyle = `rgb(${r},${g},${b})`;
    actx.fillRect(x, 0, 2, 256);

    const shade = Math.floor(96 + wave * 110);
    bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bctx.fillRect(x, 0, 2, 256);
  }

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const h = 14 + rand() * 34;
    actx.fillStyle = rand() > 0.5 ? "rgba(255,212,202,0.14)" : "rgba(88,20,18,0.14)";
    actx.fillRect(x, y, 1.5, h);
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 4);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 4);
  bumpMap.colorSpace = THREE.LinearSRGBColorSpace;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createPedestalShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, "rgba(6, 12, 22, 0.72)");
  grad.addColorStop(0.45, "rgba(10, 20, 34, 0.34)");
  grad.addColorStop(1, "rgba(10, 20, 34, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAnatomy3dViewport(
  kind: AnatomyKind,
  initialOpts: Anatomy3dOptions
): Anatomy3dHandle | null {
  const softwareGl = detectSoftwareGl();
  let opts: Anatomy3dOptions = { ...initialOpts };
  let hoveredId: string | null = null;
  let innerSkeletonVisible = kind === "muscles";
  let destroyed = false;

  const rootEl = document.createElement("div");
  rootEl.className = "anatomy3d-shell";

  // Top bar: view mode + camera presets
  const topBar = document.createElement("div");
  topBar.className = "anatomy3d-topbar";

  const camBar = document.createElement("div");
  camBar.className = "anatomy3d-cam-bar";

  type CamPreset = "anterior" | "posterior" | "side" | "reset";
  const initialSide = preferredSideForIds(kind, opts.litIds);
  let activePreset: CamPreset = initialSide;

  const camDefs: { id: CamPreset; labelKey: string }[] = [
    { id: "anterior", labelKey: "anat3dAnterior" },
    { id: "posterior", labelKey: "anat3dPosterior" },
    { id: "side", labelKey: "anat3dSide" },
    { id: "reset", labelKey: "anat3dReset" },
  ];

  const camButtons: { id: CamPreset; btn: HTMLButtonElement }[] = [];
  for (const def of camDefs) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `anatomy3d-chip-btn${def.id === activePreset ? " is-active" : ""}`;
    btn.textContent = t(def.labelKey, opts.lang);
    btn.addEventListener("click", () => {
      activePreset = def.id;
      syncPresetButtons();
      moveCameraToPreset(def.id);
    });
    camButtons.push({ id: def.id, btn });
    camBar.appendChild(btn);
  }

  let innerSkelBtn: HTMLButtonElement | null = null;
  if (kind === "muscles") {
    innerSkelBtn = document.createElement("button");
    innerSkelBtn.type = "button";
    innerSkelBtn.className = `anatomy3d-chip-btn${innerSkeletonVisible ? " is-active" : ""}`;
    innerSkelBtn.setAttribute("aria-pressed", String(innerSkeletonVisible));
    innerSkelBtn.textContent = t("anat3dInnerBones", opts.lang);
    innerSkelBtn.addEventListener("click", () => {
      innerSkeletonVisible = !innerSkeletonVisible;
      if (innerSkelBtn) {
        innerSkelBtn.classList.toggle("is-active", innerSkeletonVisible);
        innerSkelBtn.setAttribute("aria-pressed", String(innerSkeletonVisible));
      }
      if (innerSkeletonGroup) {
        innerSkeletonGroup.visible = innerSkeletonVisible;
      }
      requestRender();
    });
    camBar.appendChild(innerSkelBtn);
  }

  const rightBar = document.createElement("div");
  rightBar.className = "anatomy3d-cam-bar";
  if (opts.onSwitchTo2d) {
    const btn2d = document.createElement("button");
    btn2d.type = "button";
    btn2d.className = "anatomy3d-chip-btn anatomy3d-mode-btn";
    btn2d.textContent = t("anat2dMode", opts.lang);
    btn2d.addEventListener("click", () => opts.onSwitchTo2d?.());
    rightBar.appendChild(btn2d);
  }

  topBar.append(camBar, rightBar);
  rootEl.appendChild(topBar);

  // Stage container
  const stage = document.createElement("div");
  stage.className = "anatomy3d-stage";

  // HUD pill overlay (NO backdrop-filter over active WebGL canvas)
  const hudPill = document.createElement("div");
  hudPill.className = "anatomy3d-hud-pill";
  stage.appendChild(hudPill);

  const loadingBadge = document.createElement("div");
  loadingBadge.className = "anatomy3d-loading";
  loadingBadge.textContent = t("anat3dLoading", opts.lang);
  stage.appendChild(loadingBadge);

  rootEl.appendChild(stage);

  // Bottom bar: hint + BodyParts3D attribution
  const footBar = document.createElement("div");
  footBar.className = "anatomy3d-footbar";
  const hintSpan = document.createElement("span");
  hintSpan.textContent = t("anat3dHint", opts.lang);
  const attribSpan = document.createElement("span");
  attribSpan.className = "anatomy3d-attrib";
  attribSpan.textContent = t("anat3dAttribution", opts.lang);
  footBar.append(hintSpan, attribSpan);
  rootEl.appendChild(footBar);

  // Initialize Three.js renderer
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !softwareGl,
      alpha: true,
      powerPreference: softwareGl ? "low-power" : "high-performance",
    });
  } catch {
    return null;
  }

  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy() || 1, 4);
  renderer.setPixelRatio(softwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.domElement.className = "anatomy3d-canvas";
  stage.insertBefore(renderer.domElement, hudPill);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.72;
  roomEnv.dispose();
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(38, 16 / 10, 0.08, 40);
  const getPresetVector = (preset: CamPreset): THREE.Vector3 => {
    const baseSide = preferredSideForIds(kind, opts.litIds);
    const resolvedPreset = preset === "reset" ? baseSide : preset;
    if (resolvedPreset === "posterior") {
      return new THREE.Vector3(0.24, DEFAULT_TARGET.y + 0.06, -DEFAULT_DISTANCE);
    }
    if (resolvedPreset === "side") {
      return new THREE.Vector3(DEFAULT_DISTANCE, DEFAULT_TARGET.y + 0.06, 0.35);
    }
    return new THREE.Vector3(0.24, DEFAULT_TARGET.y + 0.06, DEFAULT_DISTANCE);
  };
  camera.position.copy(getPresetVector(activePreset));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(DEFAULT_TARGET);
  controls.enableDamping = !softwareGl;
  controls.dampingFactor = 0.08;
  controls.enablePan = true;
  controls.minDistance = 0.75;
  controls.maxDistance = 4.6;
  controls.maxPolarAngle = Math.PI * 0.94;
  controls.minPolarAngle = Math.PI * 0.06;
  controls.update();

  // Studio 3-point lighting
  const hemi = new THREE.HemisphereLight(0xd9e8fa, 0x6b5d4f, 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.85);
  keyLight.position.set(2.4, 3.6, 3.2);
  scene.add(keyLight);

  const backKey = new THREE.DirectionalLight(0xfff1dc, 1.35);
  backKey.position.set(-2.0, 3.0, -3.4);
  scene.add(backKey);

  const rimLight = new THREE.DirectionalLight(0x9ee8dd, 0.88);
  rimLight.position.set(-3.2, 2.1, 1.2);
  scene.add(rimLight);

  // Subtle architectural pedestal under the feet
  const pedestalShadowTex = createPedestalShadowTexture();
  const pedestalDiscGeom = new THREE.PlaneGeometry(1.55, 1.55);
  const pedestalDiscMat = new THREE.MeshBasicMaterial({
    map: pedestalShadowTex,
    transparent: true,
    depthWrite: false,
  });
  const pedestalDisc = new THREE.Mesh(pedestalDiscGeom, pedestalDiscMat);
  pedestalDisc.rotation.x = -Math.PI / 2;
  pedestalDisc.position.y = 0.002;
  scene.add(pedestalDisc);

  const ringGeom = new THREE.RingGeometry(0.46, 0.478, 72);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x64748b,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(ringGeom, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.004;
  scene.add(ring);

  // Procedural surface textures
  const boneBumpTex = createBoneBumpTexture(maxAniso);
  const muscleTexPair = kind === "muscles" ? createMuscleTextures(maxAniso) : null;

  const entries: TaggedMeshEntry[] = [];
  const pickableMeshes: THREE.Mesh[] = [];
  const disposableMaterials: THREE.Material[] = [];
  let mainGroup: THREE.Group | null = null;
  let innerSkeletonGroup: THREE.Group | null = null;

  // Material factory keyed cleanly by visual state
  const createMaterialForEntry = (entry: TaggedMeshEntry): THREE.MeshPhysicalMaterial => {
    const isBone = entry.role === "bone" || entry.isInnerSkeleton;
    const mat = new THREE.MeshPhysicalMaterial(
      isBone
        ? {
            color: 0xebe1ca,
            roughness: 0.56,
            metalness: 0.02,
            bumpMap: boneBumpTex,
            bumpScale: 0.0035,
            clearcoat: 0.08,
            clearcoatRoughness: 0.48,
          }
        : entry.role === "cartilage"
          ? {
              color: 0xd3e0e4,
              roughness: 0.42,
              metalness: 0.0,
              clearcoat: 0.22,
              clearcoatRoughness: 0.35,
            }
          : entry.role === "tendon"
            ? {
                color: 0xe6e2d8,
                roughness: 0.38,
                metalness: 0.02,
                clearcoat: 0.26,
                clearcoatRoughness: 0.32,
              }
            : {
                color: entry.role === "context_muscle" ? 0x9b4642 : 0xb8463d,
                map: muscleTexPair?.map || null,
                bumpMap: muscleTexPair?.bumpMap || null,
                bumpScale: 0.007,
                roughness: 0.44,
                metalness: 0.02,
                clearcoat: 0.22,
                clearcoatRoughness: 0.36,
                sheen: 0.32,
                sheenRoughness: 0.5,
                sheenColor: new THREE.Color(0xffbdb0),
              }
    );
    disposableMaterials.push(mat);
    return mat;
  };

  const applyMaterialStates = () => {
    const dict = kind === "bones" ? BONE_BY_ID : MUSCLE_BY_ID;
    const hoverSelectable =
      hoveredId && (!opts.dimNonLit || opts.litIds.has(hoveredId) || opts.clickable) ? hoveredId : null;

    for (const entry of entries) {
      const mat = entry.mesh.material as THREE.MeshPhysicalMaterial;
      if (entry.isInnerSkeleton) {
        const anyDimmed = Boolean(opts.dimNonLit);
        mat.color.setHex(0xe5dbc4);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.transparent = true;
        mat.opacity = anyDimmed ? 0.24 : 0.88;
        mat.depthWrite = !anyDimmed;
        mat.needsUpdate = true;
        continue;
      }

      const id = entry.anatomyId;
      const isLit = Boolean(id && opts.litIds.has(id));
      const isSelected = Boolean(id && opts.selectedId === id);
      const isHovered = Boolean(id && hoverSelectable === id);
      const isDimmed = Boolean(opts.dimNonLit && !isLit && !isSelected && !isHovered);

      if (isSelected) {
        mat.color.setHex(kind === "bones" ? 0xf59138 : 0xff8243);
        mat.emissive.setHex(kind === "bones" ? 0x9c3d08 : 0xa62a0d);
        mat.emissiveIntensity = isHovered ? 0.62 : 0.48;
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
      } else if (isLit) {
        mat.color.setHex(kind === "bones" ? 0xf2b544 : 0xf46049);
        mat.emissive.setHex(kind === "bones" ? 0x8a4c0a : 0x912214);
        mat.emissiveIntensity = isHovered ? 0.56 : 0.36;
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
      } else if (isDimmed) {
        mat.color.setHex(
          entry.role === "bone" || entry.role === "cartilage" || entry.role === "tendon"
            ? 0x7b8899
            : 0x6b565a
        );
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.transparent = true;
        mat.opacity = 0.2;
        mat.depthWrite = false;
      } else {
        if (entry.role === "bone") mat.color.setHex(0xebe1ca);
        else if (entry.role === "cartilage") mat.color.setHex(0xd3e0e4);
        else if (entry.role === "tendon") mat.color.setHex(0xe6e2d8);
        else if (entry.role === "context_muscle") mat.color.setHex(0x9b4642);
        else mat.color.setHex(0xb8463d);

        if (isHovered && id && dict[id]) {
          mat.emissive.setHex(kind === "bones" ? 0x6e4710 : 0x7a1e18);
          mat.emissiveIntensity = 0.38;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
      }
      mat.needsUpdate = true;
    }
  };

  const updateHudText = () => {
    const dict = kind === "bones" ? BONE_BY_ID : MUSCLE_BY_ID;
    if (opts.hideLabelsInQuiz) {
      hudPill.textContent = hoveredId
        ? opts.lang === "ja"
          ? "クリックして回答"
          : "Click to pick this structure"
        : opts.lang === "ja"
          ? "回転・拡大して部位をクリック"
          : "Orbit and click a structure";
      return;
    }
    const activeId = hoveredId || opts.selectedId || null;
    if (activeId && dict[activeId]) {
      const it = dict[activeId];
      hudPill.textContent =
        opts.lang === "ja"
          ? `${it.ja}（${it.name}）— ${it.commonJa}`
          : `${it.name} (${it.ja}) — ${it.commonEn}`;
    } else {
      hudPill.textContent =
        opts.lang === "ja"
          ? "部位にカーソルを合わせるかクリックで検査"
          : "Hover or click any structure to inspect";
    }
  };
  updateHudText();

  // Render scheduler + smooth camera ease
  let rafId = 0;
  let camAnimGoal: THREE.Vector3 | null = null;
  let needsRender = false;

  const requestRender = () => {
    if (destroyed || needsRender) return;
    needsRender = true;
    rafId = window.requestAnimationFrame(drawFrame);
  };

  const drawFrame = () => {
    needsRender = false;
    if (destroyed) return;

    if (camAnimGoal) {
      if (softwareGl) {
        camera.position.copy(camAnimGoal);
        controls.target.copy(DEFAULT_TARGET);
        camAnimGoal = null;
      } else {
        camera.position.lerp(camAnimGoal, 0.2);
        controls.target.lerp(DEFAULT_TARGET, 0.2);
        if (camera.position.distanceTo(camAnimGoal) < 0.015) {
          camera.position.copy(camAnimGoal);
          controls.target.copy(DEFAULT_TARGET);
          camAnimGoal = null;
        }
      }
      controls.update();
    } else if (controls.enableDamping) {
      const changed = controls.update();
      if (changed) {
        requestRender();
      }
    }

    renderer.render(scene, camera);
    if (softwareGl) {
      flushSoftwareGl(renderer.getContext());
    }
    if (camAnimGoal) {
      requestRender();
    }
  };

  const moveCameraToPreset = (preset: CamPreset) => {
    const goal = getPresetVector(preset);
    if (softwareGl) {
      camera.position.copy(goal);
      controls.target.copy(DEFAULT_TARGET);
      controls.update();
      camAnimGoal = null;
      requestRender();
    } else {
      camAnimGoal = goal;
      requestRender();
    }
  };

  const syncPresetButtons = () => {
    for (const item of camButtons) {
      const active = item.id === activePreset;
      item.btn.classList.toggle("is-active", active);
      item.btn.setAttribute("aria-pressed", String(active));
    }
  };

  controls.addEventListener("change", () => {
    requestRender();
  });

  // Resize observer
  const syncSize = () => {
    if (destroyed) return;
    const w = Math.max(stage.clientWidth, 260);
    const h = Math.max(stage.clientHeight, 320);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    requestRender();
  };
  const ro = new ResizeObserver(syncSize);
  ro.observe(stage);

  // Raycaster interaction
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let downPos: { x: number; y: number } | null = null;
  let lastRayTs = 0;

  const pickAt = (clientX: number, clientY: number): string | null => {
    if (pickableMeshes.length === 0) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(pickableMeshes, false);
    for (const h of hits) {
      const id = (h.object.userData as { anatomyId?: string | null }).anatomyId;
      if (!id) continue;
      if (opts.dimNonLit && !opts.litIds.has(id) && !opts.clickable) continue;
      return id;
    }
    return null;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.buttons !== 0) return;
    const now = performance.now();
    if (now - lastRayTs < 28) return;
    lastRayTs = now;
    const nextHover = pickAt(e.clientX, e.clientY);
    if (nextHover !== hoveredId) {
      hoveredId = nextHover;
      renderer.domElement.style.cursor = nextHover && opts.clickable ? "pointer" : "grab";
      applyMaterialStates();
      updateHudText();
      requestRender();
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    downPos = { x: e.clientX, y: e.clientY };
    camAnimGoal = null;
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!downPos || !opts.clickable) {
      downPos = null;
      return;
    }
    const dx = e.clientX - downPos.x;
    const dy = e.clientY - downPos.y;
    downPos = null;
    if (dx * dx + dy * dy > 36) return; // dragged to orbit
    const picked = pickAt(e.clientX, e.clientY);
    if (picked) {
      opts.onClick?.(picked);
    }
  };

  const onPointerLeave = () => {
    if (hoveredId !== null) {
      hoveredId = null;
      renderer.domElement.style.cursor = "grab";
      applyMaterialStates();
      updateHudText();
      requestRender();
    }
  };

  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointerleave", onPointerLeave);

  // Load GLB model(s)
  const loadTasks: Promise<void>[] = [];

  loadTasks.push(
    loadPreparedTemplate(kind).then((tpl) => {
      if (destroyed) return;
      const group = new THREE.Group();
      for (const part of tpl.parts) {
        const entry: TaggedMeshEntry = {
          mesh: null as unknown as THREE.Mesh,
          anatomyId: part.anatomyId,
          role: part.role,
          isInnerSkeleton: false,
        };
        const mat = createMaterialForEntry(entry);
        const mesh = new THREE.Mesh(part.geometry, mat);
        mesh.applyMatrix4(part.matrixWorld);
        mesh.userData = { anatomyId: part.anatomyId };
        entry.mesh = mesh;
        entries.push(entry);
        if (part.anatomyId) {
          pickableMeshes.push(mesh);
        }
        group.add(mesh);
      }
      mainGroup = group;
      scene.add(group);
    })
  );

  if (kind === "muscles") {
    loadTasks.push(
      loadPreparedTemplate("bones").then((skelTpl) => {
        if (destroyed) return;
        const group = new THREE.Group();
        group.scale.set(0.985, 0.985, 0.985);
        group.position.set(0, 0.014, -0.004);
        group.visible = innerSkeletonVisible;
        for (const part of skelTpl.parts) {
          const entry: TaggedMeshEntry = {
            mesh: null as unknown as THREE.Mesh,
            anatomyId: null,
            role: part.role,
            isInnerSkeleton: true,
          };
          const mat = createMaterialForEntry(entry);
          const mesh = new THREE.Mesh(part.geometry, mat);
          mesh.applyMatrix4(part.matrixWorld);
          entry.mesh = mesh;
          entries.push(entry);
          group.add(mesh);
        }
        innerSkeletonGroup = group;
        scene.add(group);
      })
    );
  }

  Promise.all(loadTasks)
    .then(() => {
      if (destroyed) return;
      loadingBadge.remove();
      applyMaterialStates();
      syncSize();
      requestRender();
    })
    .catch(() => {
      if (destroyed) return;
      loadingBadge.textContent =
        opts.lang === "ja"
          ? "3Dモデルの読み込みに失敗したため、2D図解に切り替えます"
          : "Could not load 3D mesh; switching to 2D diagram";
      opts.onSwitchTo2d?.();
    });

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    ro.disconnect();
    domObserver.disconnect();
    renderer.domElement.removeEventListener("pointermove", onPointerMove);
    renderer.domElement.removeEventListener("pointerdown", onPointerDown);
    renderer.domElement.removeEventListener("pointerup", onPointerUp);
    renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
    controls.dispose();

    if (mainGroup) scene.remove(mainGroup);
    if (innerSkeletonGroup) scene.remove(innerSkeletonGroup);

    pedestalDiscGeom.dispose();
    pedestalDiscMat.dispose();
    pedestalShadowTex.dispose();
    ringGeom.dispose();
    ringMat.dispose();
    boneBumpTex.dispose();
    muscleTexPair?.map.dispose();
    muscleTexPair?.bumpMap.dispose();
    envTarget.dispose();
    for (const m of disposableMaterials) m.dispose();
    disposableMaterials.length = 0;

    renderer.dispose();
    renderer.forceContextLoss?.();
    renderer.domElement.remove();
  };

  // Auto-cleanup if a screen transition removes rootEl via replaceChildren()
  const domObserver = new MutationObserver(() => {
    if (!rootEl.isConnected && !destroyed) {
      // Wait a microtask in case element is temporarily reparented
      queueMicrotask(() => {
        if (!rootEl.isConnected && !destroyed) {
          destroy();
        }
      });
    }
  });
  if (typeof document !== "undefined") {
    domObserver.observe(document.body, { childList: true, subtree: true });
  }

  return {
    el: rootEl,
    updateState(patch) {
      if (destroyed) return;
      const prevLitKey = [...opts.litIds].sort().join(",");
      opts = { ...opts, ...patch };
      const nextLitKey = [...opts.litIds].sort().join(",");
      applyMaterialStates();
      updateHudText();
      if (prevLitKey !== nextLitKey) {
        const nextSide = preferredSideForIds(kind, opts.litIds);
        activePreset = nextSide;
        syncPresetButtons();
        moveCameraToPreset(nextSide);
      } else {
        requestRender();
      }
    },
    destroy,
  };
}
