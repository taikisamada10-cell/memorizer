import { COUNTRIES, NATURAL_EARTH_ALIASES, NUM2CODE } from "./data/countries";
import { norm } from "./i18n";
import type { MapStyle } from "./types";

export const WORLD_W = 1000;
const LAT_MAX = 84;
const LAT_MIN = -58;

function merc(lat: number): number {
  return Math.log(
    Math.tan(Math.PI / 4 + (Math.max(LAT_MIN, Math.min(LAT_MAX, lat)) * Math.PI) / 360)
  );
}

const KS = WORLD_W / (2 * Math.PI);
const Y0 = merc(LAT_MAX);
export const WORLD_H = (Y0 - merc(LAT_MIN)) * KS;
const ASPECT = WORLD_H / WORLD_W;
const SAT_Y_OFFSET = (Y0 - Math.PI) * KS;

function projectLonLat(lon: number, lat: number): [number, number] {
  return [((lon + 180) / 360) * WORLD_W, (Y0 - merc(lat)) * KS];
}

function decimateRing(pts: [number, number][], minStep: number): [number, number][] {
  if (pts.length <= 4) return pts;
  let minx = Infinity;
  let miny = Infinity;
  let maxx = -Infinity;
  let maxy = -Infinity;
  for (const [x, y] of pts) {
    if (x < minx) minx = x;
    if (y < miny) miny = y;
    if (x > maxx) maxx = x;
    if (y > maxy) maxy = y;
  }
  if (Math.max(maxx - minx, maxy - miny) < 2.5) return pts;
  const out: [number, number][] = [pts[0]];
  let lx = pts[0][0];
  let ly = pts[0][1];
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const dx = x - lx;
    const dy = y - ly;
    if (dx * dx + dy * dy >= minStep * minStep) {
      out.push([x, y]);
      lx = x;
      ly = y;
    }
  }
  out.push(pts[pts.length - 1]);
  return out.length >= 3 ? out : pts;
}

function ringToSvgPath(pts: [number, number][]): string {
  if (pts.length < 3) return "";
  let s = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    s += `L${pts[i][0].toFixed(2)},${pts[i][1].toFixed(2)}`;
  }
  return s + "Z";
}

interface PolyStats {
  area: number;
  minx: number;
  miny: number;
  maxx: number;
  maxy: number;
  cx: number;
  cy: number;
}

function polygonStats(pts: [number, number][]): PolyStats {
  let minx = Infinity;
  let miny = Infinity;
  let maxx = -Infinity;
  let maxy = -Infinity;
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area2 += x1 * y2 - x2 * y1;
    if (x1 < minx) minx = x1;
    if (y1 < miny) miny = y1;
    if (x1 > maxx) maxx = x1;
    if (y1 > maxy) maxy = y1;
  }
  return {
    area: Math.abs(area2) * 0.5,
    minx,
    miny,
    maxx,
    maxy,
    cx: (minx + maxx) / 2,
    cy: (miny + maxy) / 2,
  };
}

interface CameraBox {
  x: number;
  y: number;
  w: number;
  tiny: boolean;
  scattered: boolean;
  dots: { x: number; y: number }[];
}

function computeCamera(polys: PolyStats[]): CameraBox {
  if (!polys.length) {
    return { x: 0, y: 0, w: WORLD_W, tiny: false, scattered: false, dots: [] };
  }
  const sorted = [...polys].sort((a, b) => b.area - a.area);
  const main = sorted[0];
  const mainSpan = Math.max(main.maxx - main.minx, main.maxy - main.miny, 1);
  let minx = main.minx;
  let miny = main.miny;
  let maxx = main.maxx;
  let maxy = main.maxy;
  for (let i = 1; i < sorted.length; i++) {
    const p = sorted[i];
    if (p.area < main.area * 0.04) continue;
    const dx = Math.max(0, p.minx - maxx, minx - p.maxx);
    const dy = Math.max(0, p.miny - maxy, miny - p.maxy);
    if (Math.hypot(dx, dy) <= mainSpan * 0.6) {
      minx = Math.min(minx, p.minx);
      miny = Math.min(miny, p.miny);
      maxx = Math.max(maxx, p.maxx);
      maxy = Math.max(maxy, p.maxy);
    }
  }
  let bw = maxx - minx;
  let bh = maxy - miny;
  const tiny = bw < 5 && bh < 5;
  let scattered = false;
  if (tiny) {
    let allMinx = Infinity;
    let allMiny = Infinity;
    let allMaxx = -Infinity;
    let allMaxy = -Infinity;
    let wrapMinx = Infinity;
    let wrapMaxx = -Infinity;
    for (const p of sorted) {
      if (p.minx < -20 || p.maxx > 1020) continue;
      allMinx = Math.min(allMinx, p.minx);
      allMiny = Math.min(allMiny, p.miny);
      allMaxx = Math.max(allMaxx, p.maxx);
      allMaxy = Math.max(allMaxy, p.maxy);
      const wxMin = p.cx < 200 ? p.minx + WORLD_W : p.minx;
      const wxMax = p.cx < 200 ? p.maxx + WORLD_W : p.maxx;
      wrapMinx = Math.min(wrapMinx, wxMin);
      wrapMaxx = Math.max(wrapMaxx, wxMax);
    }
    if (Number.isFinite(allMinx) && allMaxx - allMinx <= 160 && allMaxy - allMiny <= 150) {
      minx = allMinx;
      miny = allMiny;
      maxx = allMaxx;
      maxy = allMaxy;
      bw = maxx - minx;
      bh = maxy - miny;
    } else if (Number.isFinite(wrapMinx) && wrapMaxx - wrapMinx <= 160 && allMaxy - allMiny <= 150) {
      minx = wrapMinx;
      miny = allMiny;
      maxx = wrapMaxx;
      maxy = allMaxy;
      bw = maxx - minx;
      bh = maxy - miny;
    } else if (sorted.length > 1) {
      scattered = true;
    }
  }
  const dots = sorted
    .filter((p) => p.minx >= -10 && p.maxx <= 1010)
    .slice(0, 60)
    .map((p) => ({ x: p.cx, y: p.cy }));

  if (scattered) {
    return { x: 0, y: 0, w: WORLD_W, tiny: true, scattered: true, dots };
  }
  const w = Math.max(bw / 0.5, bh / 0.5 / ASPECT, 60);
  if (w >= 600) {
    return { x: 0, y: 0, w: WORLD_W, tiny, scattered: false, dots };
  }
  const h = w * ASPECT;
  const cx = (minx + maxx) / 2;
  const cy = (miny + maxy) / 2;
  return {
    x: cx - w / 2,
    y: Math.max(0, Math.min(WORLD_H - h, cy - h / 2)),
    w,
    tiny,
    scattered: false,
    dots,
  };
}

export interface WorldShape {
  code: string;
  d: string;
  decimatedD: string;
  polys: PolyStats[];
  cam: CameraBox;
}

export const WORLD: {
  loaded: boolean;
  failed: boolean;
  shapes: Record<string, WorldShape>;
  basePath: string;
  baseDecimatedPath: string;
  missingCodes: string[];
  graticulePath: string;
  equatorPath: string;
} = {
  loaded: false,
  failed: false,
  shapes: {},
  basePath: "",
  baseDecimatedPath: "",
  missingCodes: [],
  graticulePath: "",
  equatorPath: "",
};

function buildGraticule(): { graticule: string; equator: string } {
  let graticule = "";
  for (let lon = -150; lon <= 150; lon += 30) {
    const [x, yTop] = projectLonLat(lon, LAT_MAX);
    const [, yBot] = projectLonLat(lon, LAT_MIN);
    graticule += `M${x.toFixed(1)},${yTop.toFixed(1)}L${x.toFixed(1)},${yBot.toFixed(1)}`;
  }
  for (let lat = -30; lat <= 60; lat += 30) {
    if (lat === 0) continue;
    const [, y] = projectLonLat(0, lat);
    graticule += `M0,${y.toFixed(1)}L${WORLD_W},${y.toFixed(1)}`;
  }
  const [, eqY] = projectLonLat(0, 0);
  const equator = `M0,${eqY.toFixed(1)}L${WORLD_W},${eqY.toFixed(1)}`;
  return { graticule, equator };
}

let loadPromise: Promise<boolean> | null = null;

interface TopoGeometry {
  id?: string | number;
  type: string;
  arcs: unknown;
  properties?: { name?: string };
}

interface WorldTopoJson {
  transform?: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  objects?: { countries?: { geometries: TopoGeometry[] } };
}

export function loadWorldAtlas(): Promise<boolean> {
  if (WORLD.loaded) return Promise.resolve(true);
  if (loadPromise) return loadPromise;

  WORLD.failed = false;
  const { graticule, equator } = buildGraticule();
  WORLD.graticulePath = graticule;
  WORLD.equatorPath = equator;

  const fallbackNameMap: Record<string, string> = {};
  for (const c of COUNTRIES) {
    for (const n of [c.name, ...c.alts]) {
      const k = norm(n);
      if (k && !fallbackNameMap[k]) fallbackNameMap[k] = c.code;
    }
  }
  for (const [k, v] of Object.entries(NATURAL_EARTH_ALIASES)) {
    fallbackNameMap[norm(k)] = v;
  }

  const urls = [
    "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json",
    "https://unpkg.com/world-atlas@2/countries-50m.json",
  ];

  loadPromise = (async () => {
    let topo: WorldTopoJson | null = null;
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          topo = (await res.json()) as WorldTopoJson;
          break;
        }
      } catch {
        // try next CDN
      }
    }
    if (!topo || !topo.arcs || !topo.objects?.countries) {
      WORLD.failed = true;
      loadPromise = null;
      return false;
    }

    const scale = topo.transform?.scale ?? [1, 1];
    const translate = topo.transform?.translate ?? [0, 0];
    const decodedArcs = topo.arcs.map((arc) => {
      let x = 0;
      let y = 0;
      return arc.map(([dx, dy]): [number, number] => {
        x += dx;
        y += dy;
        return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
      });
    });

    const stitchRing = (indices: number[]): [number, number][] => {
      const ring: [number, number][] = [];
      for (const idx of indices) {
        const arc = idx < 0 ? [...decodedArcs[~idx]].reverse() : decodedArcs[idx];
        if (!arc) continue;
        for (let i = ring.length > 0 ? 1 : 0; i < arc.length; i++) {
          ring.push(arc[i]);
        }
      }
      return ring;
    };

    const rawRingsByCode: Record<string, [number, number][][]> = {};
    for (const geom of topo.objects.countries.geometries) {
      const numId = geom.id !== undefined ? parseInt(String(geom.id), 10) : NaN;
      const rawName = geom.properties?.name ?? "";
      if (numId === 10 || norm(rawName) === "antarctica") continue;
      let code = !Number.isNaN(numId) ? NUM2CODE[numId] : undefined;
      if (!code && rawName) code = fallbackNameMap[norm(rawName)];
      if (!code) continue;
      if (!rawRingsByCode[code]) rawRingsByCode[code] = [];
      const polyArcs: number[][][] =
        geom.type === "Polygon"
          ? [geom.arcs as number[][]]
          : geom.type === "MultiPolygon"
            ? (geom.arcs as number[][][])
            : [];
      for (const poly of polyArcs) {
        for (let r = 0; r < poly.length; r++) {
          const ring = stitchRing(poly[r]);
          if (ring.length >= 3) rawRingsByCode[code].push(ring);
        }
      }
    }

    const mkAtoll = (lon: number, lat: number, rLon = 0.09, rLat = 0.08): [number, number][] => [
      [lon - rLon, lat],
      [lon - rLon * 0.4, lat + rLat],
      [lon + rLon * 0.6, lat + rLat * 0.85],
      [lon + rLon, lat - rLat * 0.2],
      [lon + rLon * 0.3, lat - rLat],
      [lon - rLon * 0.6, lat - rLat * 0.75],
      [lon - rLon, lat],
    ];

    if (!rawRingsByCode["tv"] || rawRingsByCode["tv"].length === 0) {
      rawRingsByCode["tv"] = [
        mkAtoll(179.19, -8.52, 0.11, 0.1),
        mkAtoll(176.12, -5.68, 0.09, 0.08),
        mkAtoll(176.32, -6.29, 0.08, 0.08),
        mkAtoll(177.34, -6.11, 0.08, 0.07),
        mkAtoll(177.15, -7.24, 0.09, 0.08),
        mkAtoll(178.68, -7.48, 0.09, 0.08),
        mkAtoll(178.5, -8, 0.09, 0.08),
        mkAtoll(179.85, -9.38, 0.08, 0.08),
        mkAtoll(179.47, -10.79, 0.07, 0.07),
      ];
    }
    if (!rawRingsByCode["va"] || rawRingsByCode["va"].length === 0) {
      rawRingsByCode["va"] = [mkAtoll(12.4534, 41.9029, 0.03, 0.025)];
    }

    let basePath = "";
    let baseDecimatedPath = "";
    for (const c of COUNTRIES) {
      const rings = rawRingsByCode[c.code];
      if (!rings || rings.length === 0) {
        WORLD.missingCodes.push(c.code);
        continue;
      }
      let d = "";
      let decD = "";
      const polys: PolyStats[] = [];
      for (const ring of rings) {
        const projected: [number, number][] = [];
        let prevLon: number | null = null;
        let offset = 0;
        for (const [lon, lat] of ring) {
          const adjLon = lon;
          if (prevLon !== null) {
            const diff = adjLon - prevLon;
            if (diff > 180) offset -= 360;
            else if (diff < -180) offset += 360;
          }
          prevLon = lon;
          const [px, py] = projectLonLat(adjLon + offset, lat);
          if (projected.length === 0) projected.push([px, py]);
          else {
            const last = projected[projected.length - 1];
            if (ring.length <= 16 || Math.hypot(px - last[0], py - last[1]) >= 0.002) {
              projected.push([px, py]);
            }
          }
        }
        if (projected.length < 3) continue;
        const stats = polygonStats(projected);
        polys.push(stats);
        const seg = ringToSvgPath(projected);
        const segDec = ringToSvgPath(decimateRing(projected, 0.45));
        d += seg;
        decD += segDec;
        if (stats.minx < 0) {
          const shifted = projected.map(([x, y]): [number, number] => [x + WORLD_W, y]);
          d += ringToSvgPath(shifted);
          decD += ringToSvgPath(decimateRing(shifted, 0.45));
        } else if (stats.maxx > 1000) {
          const shifted = projected.map(([x, y]): [number, number] => [x - WORLD_W, y]);
          d += ringToSvgPath(shifted);
          decD += ringToSvgPath(decimateRing(shifted, 0.45));
        }
      }
      if (!d) {
        WORLD.missingCodes.push(c.code);
        continue;
      }
      WORLD.shapes[c.code] = {
        code: c.code,
        d,
        decimatedD: decD,
        polys,
        cam: computeCamera(polys),
      };
      basePath += d;
      baseDecimatedPath += decD;
    }

    WORLD.basePath = basePath;
    WORLD.baseDecimatedPath = baseDecimatedPath;
    WORLD.loaded = true;
    return true;
  })();

  return loadPromise;
}

const SVG_NS = "http://www.w3.org/2000/svg";

export interface MapViewOptions {
  container: HTMLElement;
  style?: MapStyle;
  onStyleChange?: (style: MapStyle) => void;
  onSatFail?: () => void;
  onCountryClick?: (code: string) => void;
  onToggleExpand?: (expanded: boolean) => void;
  expanded?: boolean;
  clickMode?: boolean;
  interactive?: boolean;
}

export class MapView {
  private container: HTMLElement;
  private style: MapStyle;
  private onStyleChange?: (style: MapStyle) => void;
  private onSatFail?: () => void;
  private onCountryClick?: (code: string) => void;
  private onToggleExpand?: (expanded: boolean) => void;
  private expanded = false;
  private clickMode: boolean;

  private wrapEl: HTMLDivElement;
  private satLayer: HTMLDivElement;
  private satBaseLayer: HTMLDivElement;
  private satDetailLayer: HTMLDivElement;
  private svg: SVGSVGElement;
  private landGradId: string;
  private worldGroup: SVGGElement;
  private cloneLeft: SVGUseElement;
  private cloneRight: SVGUseElement;
  private graticuleEl: SVGPathElement;
  private equatorEl: SVGPathElement;
  private baseLandEl: SVGPathElement;
  private baseMarkerGroup: SVGGElement;
  private dimGroup: SVGGElement;
  private learnGroup: SVGGElement;
  private hiGroup: SVGGElement;
  private zoneGroup: SVGGElement;
  private hitGroup: SVGGElement;
  private dotGroup: SVGGElement;
  private ringGroup: SVGGElement;
  private satAttrib: HTMLDivElement;
  private satBtn: HTMLButtonElement | null = null;
  private expandBtn: HTMLButtonElement | null = null;

  private baseMarkers: { el: SVGCircleElement; size: number }[] = [];
  private vx = 0;
  private vy = 0;
  private vw = WORLD_W;
  private homeView = { x: 0, y: 0, w: WORLD_W };
  private panOffsetPx = { x: 0, y: 0 };
  private moving = false;
  private movingTimer: number | null = null;
  private satMovingTimer: number | null = null;
  private idleRedrawTimer: number | null = null;
  private rafPending = false;
  private animToken = 0;
  private activePointers = new Map<number, { x: number; y: number }>();
  private panStart: { x: number; y: number; vx: number; vy: number } | null = null;
  private pinchStart: {
    dist: number;
    midX: number;
    midY: number;
    vx: number;
    vy: number;
    vw: number;
  } | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private pointerMovedDist = 0;
  private hadMultiTouch = false;
  private satLoadedCount = 0;
  private satErrorCount = 0;
  private satFailed = false;
  private tileCache = new Map<string, HTMLImageElement>();
  private clickDots: { code: string; x: number; y: number; size: number }[] = [];
  private hitPaths = new Map<string, SVGPathElement>();
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;
  private boxRect = { left: 0, top: 0, width: 700, height: 420 };
  private currentBaseKind: "full" | "decimated" | null = null;
  private lastCloneLeftVis: boolean | null = null;
  private lastCloneRightVis: boolean | null = null;
  private lastZoneVis: boolean | null = null;
  private lastScaledPpu = -1;
  private satCleared = false;

  constructor(opts: MapViewOptions) {
    this.container = opts.container;
    this.style = opts.style ?? "illustrated";
    this.onStyleChange = opts.onStyleChange;
    this.onSatFail = opts.onSatFail;
    this.onCountryClick = opts.onCountryClick;
    this.onToggleExpand = opts.onToggleExpand;
    this.expanded = Boolean(opts.expanded);
    this.clickMode = Boolean(opts.clickMode);

    this.container.innerHTML = "";
    this.wrapEl = document.createElement("div");
    this.wrapEl.className = `map-viewport ${this.style === "satellite" ? "is-sat" : ""}`;
    this.container.appendChild(this.wrapEl);

    this.satLayer = document.createElement("div");
    this.satLayer.className = "sat-layer";
    this.satBaseLayer = document.createElement("div");
    this.satBaseLayer.className = "sat-sub";
    this.satDetailLayer = document.createElement("div");
    this.satDetailLayer.className = "sat-sub";
    this.satLayer.appendChild(this.satBaseLayer);
    this.satLayer.appendChild(this.satDetailLayer);
    this.wrapEl.appendChild(this.satLayer);

    this.svg = document.createElementNS(SVG_NS, "svg");
    this.svg.setAttribute("class", "map-svg");
    this.svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
    this.wrapEl.appendChild(this.svg);

    const defs = document.createElementNS(SVG_NS, "defs");
    const grad = document.createElementNS(SVG_NS, "linearGradient");
    this.landGradId = `landGrad-${Math.random().toString(36).slice(2, 8)}`;
    grad.setAttribute("id", this.landGradId);
    grad.setAttribute("x1", "0");
    grad.setAttribute("y1", "0");
    grad.setAttribute("x2", "0");
    grad.setAttribute("y2", "1");

    const stops: [string, string][] = [
      ["0%", "#f8efd0"],
      ["55%", "#ecdcae"],
      ["100%", "#e0c78d"],
    ];
    for (const [offset, color] of stops) {
      const st = document.createElementNS(SVG_NS, "stop");
      st.setAttribute("offset", offset);
      st.setAttribute("stop-color", color);
      grad.appendChild(st);
    }
    defs.appendChild(grad);
    this.svg.appendChild(defs);

    const worldId = `wc-${Math.random().toString(36).slice(2, 8)}`;
    this.worldGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.setAttribute("id", worldId);
    this.worldGroup.setAttribute("class", "wc");
    this.svg.appendChild(this.worldGroup);

    this.cloneLeft = document.createElementNS(SVG_NS, "use");
    this.cloneLeft.setAttribute("href", `#${worldId}`);
    this.cloneLeft.setAttribute("x", String(-WORLD_W));
    this.cloneLeft.style.display = "none";
    this.svg.appendChild(this.cloneLeft);

    this.cloneRight = document.createElementNS(SVG_NS, "use");
    this.cloneRight.setAttribute("href", `#${worldId}`);
    this.cloneRight.setAttribute("x", String(WORLD_W));
    this.cloneRight.style.display = "none";
    this.svg.appendChild(this.cloneRight);

    this.graticuleEl = document.createElementNS(SVG_NS, "path");
    this.graticuleEl.setAttribute("class", "map-graticule");
    this.graticuleEl.setAttribute("d", WORLD.graticulePath);
    this.worldGroup.appendChild(this.graticuleEl);

    this.equatorEl = document.createElementNS(SVG_NS, "path");
    this.equatorEl.setAttribute("class", "map-equator");
    this.equatorEl.setAttribute("d", WORLD.equatorPath);
    this.worldGroup.appendChild(this.equatorEl);

    this.baseLandEl = document.createElementNS(SVG_NS, "path");
    this.baseLandEl.setAttribute("class", "map-land");
    this.baseLandEl.setAttribute(
      "fill",
      this.style === "satellite" ? "none" : `url(#${this.landGradId})`
    );
    this.setBasePathKind("full");
    this.worldGroup.appendChild(this.baseLandEl);

    this.baseMarkerGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.appendChild(this.baseMarkerGroup);
    this.dimGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.appendChild(this.dimGroup);
    this.learnGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.appendChild(this.learnGroup);
    this.hiGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.appendChild(this.hiGroup);
    this.zoneGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.appendChild(this.zoneGroup);
    this.hitGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.appendChild(this.hitGroup);
    this.dotGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.appendChild(this.dotGroup);
    this.ringGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.appendChild(this.ringGroup);

    this.satAttrib = document.createElement("div");
    this.satAttrib.className = "sat-attrib";
    this.satAttrib.textContent =
      "Imagery © Esri, Maxar, Earthstar Geographics & GIS User Community";
    this.wrapEl.appendChild(this.satAttrib);

    if (opts.interactive !== false) {
      this.buildControls();
      this.bindEvents();
    }
    if (this.clickMode) this.setupClickTargets();
    else this.setupBaseIslandMarkers();

    this.updateBoxRect();
    this.resizeObserver = new ResizeObserver(() => {
      this.updateBoxRect();
      this.scheduleDraw();
    });
    this.resizeObserver.observe(this.wrapEl);
    this.draw();
  }

  private updateBoxRect(): void {
    const rect = this.wrapEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.boxRect = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
    }
  }

  private setBasePathKind(kind: "full" | "decimated"): void {
    const target = kind === "decimated" && WORLD.baseDecimatedPath ? "decimated" : "full";
    if (this.currentBaseKind === target) return;
    this.currentBaseKind = target;
    this.baseLandEl.setAttribute(
      "d",
      target === "decimated" ? WORLD.baseDecimatedPath : WORLD.basePath
    );
  }

  destroy(): void {
    this.destroyed = true;
    this.animToken++;
    if (this.movingTimer) window.clearTimeout(this.movingTimer);
    if (this.satMovingTimer) window.clearTimeout(this.satMovingTimer);
    if (this.idleRedrawTimer) window.clearTimeout(this.idleRedrawTimer);
    this.resizeObserver?.disconnect();
  }

  private buildControls(): void {
    const ctrls = document.createElement("div");
    ctrls.className = "map-controls";
    const mkBtn = (label: string, title: string, onClick: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "map-ctrl-btn";
      b.textContent = label;
      b.title = title;
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        onClick();
      });
      return b;
    };

    ctrls.appendChild(mkBtn("+", "Zoom in", () => this.zoomBy(0.625)));
    ctrls.appendChild(mkBtn("−", "Zoom out", () => this.zoomBy(1.6)));
    ctrls.appendChild(mkBtn("⟲", "Reset view", () => this.resetView()));

    const sat = mkBtn("SAT", "Toggle satellite imagery", () => {
      const next: MapStyle = this.style === "satellite" ? "illustrated" : "satellite";
      this.setStyle(next);
      this.onStyleChange?.(next);
    });
    sat.classList.add("sat-toggle");
    if (this.style === "satellite") sat.classList.add("active");
    this.satBtn = sat;
    ctrls.appendChild(sat);

    if (this.onToggleExpand) {
      const exp = mkBtn(
        this.expanded ? "⤡" : "⤢",
        this.expanded ? "Shrink map" : "Expand map",
        () => {
          this.setExpanded(!this.expanded);
          this.onToggleExpand?.(this.expanded);
        }
      );
      this.expandBtn = exp;
      ctrls.appendChild(exp);
    }
    this.wrapEl.appendChild(ctrls);
  }

  setExpanded(expanded: boolean): void {
    this.expanded = expanded;
    if (this.expandBtn) {
      this.expandBtn.textContent = expanded ? "⤡" : "⤢";
      this.expandBtn.title = expanded ? "Shrink map" : "Expand map";
    }
  }

  setStyle(style: MapStyle): void {
    this.style = style;
    this.wrapEl.classList.toggle("is-sat", style === "satellite");
    this.baseLandEl.setAttribute(
      "fill",
      style === "satellite" ? "none" : `url(#${this.landGradId})`
    );
    if (this.satBtn) this.satBtn.classList.toggle("active", style === "satellite");
    if (style === "satellite") {
      this.satFailed = false;
      this.satLoadedCount = 0;
      this.satErrorCount = 0;
    }
    this.scheduleDraw();
  }

  private bindEvents(): void {
    const el = this.wrapEl;
    el.addEventListener("gesturestart", (e) => e.preventDefault());
    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.animToken++;
        this.updateBoxRect();
        const factor = e.ctrlKey ? Math.exp(e.deltaY * 0.008) : e.deltaY > 0 ? 1.25 : 0.8;
        const fx = (e.clientX - this.boxRect.left) / Math.max(1, this.boxRect.width);
        const fy = (e.clientY - this.boxRect.top) / Math.max(1, this.boxRect.height);
        this.zoomAt(factor, fx, fy);
      },
      { passive: false }
    );

    el.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement | null)?.closest(".map-controls")) return;
      this.animToken++;
      this.updateBoxRect();
      el.setPointerCapture(e.pointerId);
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 1) {
        this.hadMultiTouch = false;
        this.pointerDownPos = { x: e.clientX, y: e.clientY };
        this.pointerMovedDist = 0;
        this.panStart = { x: e.clientX, y: e.clientY, vx: this.vx, vy: this.vy };
        this.pinchStart = null;
      } else if (this.activePointers.size === 2) {
        this.hadMultiTouch = true;
        this.panStart = null;
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        this.pinchStart = {
          dist: Math.max(10, dist),
          midX,
          midY,
          vx: this.vx,
          vy: this.vy,
          vw: this.vw,
        };
      }
    });

    el.addEventListener("pointermove", (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const rect = this.boxRect;
      const boxW = Math.max(1, rect.width);
      const boxH = Math.max(1, rect.height);

      if (this.activePointers.size === 1 && this.panStart) {
        const dxPx = e.clientX - this.panStart.x;
        const dyPx = e.clientY - this.panStart.y;
        this.pointerMovedDist = Math.max(this.pointerMovedDist, Math.hypot(dxPx, dyPx));
        if (this.pointerMovedDist > 2) {
          this.setMoving(true);
          const ppu = boxW / this.vw;
          const nextVx = this.panStart.vx - dxPx / ppu;
          const nextVy = this.clampVy(this.panStart.vy - dyPx / ppu, this.vw, boxW, boxH);
          const clampedDyPx = (this.panStart.vy - nextVy) * ppu;
          this.panOffsetPx = {
            x: (this.vx - nextVx) * ppu,
            y: (this.vy - nextVy) * ppu,
          };
          const maxPadX = boxW * 0.2 * 0.85;
          const maxPadY = boxH * 0.2 * 0.85;
          if (Math.abs(this.panOffsetPx.x) > maxPadX || Math.abs(this.panOffsetPx.y) > maxPadY) {
            this.vx = nextVx;
            this.vy = nextVy;
            this.panStart = { x: e.clientX, y: e.clientY, vx: this.vx, vy: this.vy };
            this.panOffsetPx = { x: 0, y: 0 };
            this.scheduleDraw();
          } else {
            this.applyCssSlide(this.panOffsetPx.x, clampedDyPx === 0 ? 0 : this.panOffsetPx.y);
            if (this.idleRedrawTimer) window.clearTimeout(this.idleRedrawTimer);
            this.idleRedrawTimer = window.setTimeout(() => {
              this.vx = nextVx;
              this.vy = nextVy;
              this.panOffsetPx = { x: 0, y: 0 };
              this.scheduleDraw();
            }, 140);
          }
        }
      } else if (this.activePointers.size === 2 && this.pinchStart) {
        this.setMoving(true);
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const scale = this.pinchStart.dist / Math.max(10, dist);
        const newW = Math.max(10, Math.min(WORLD_W, this.pinchStart.vw * scale));
        const fx0 = (this.pinchStart.midX - rect.left) / boxW;
        const fy0 = (this.pinchStart.midY - rect.top) / boxH;
        const vh0 = this.pinchStart.vw * (boxH / boxW);
        const anchorMapX = this.pinchStart.vx + fx0 * this.pinchStart.vw;
        const anchorMapY = this.pinchStart.vy + fy0 * vh0;
        const fx1 = (midX - rect.left) / boxW;
        const fy1 = (midY - rect.top) / boxH;
        const newH = newW * (boxH / boxW);
        this.vw = newW;
        this.vx = anchorMapX - fx1 * newW;
        this.vy = this.clampVy(anchorMapY - fy1 * newH, newW, boxW, boxH);
        this.panOffsetPx = { x: 0, y: 0 };
        this.scheduleDraw();
      }
    });

    const endPointer = (e: PointerEvent) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size === 1) {
        const rem = Array.from(this.activePointers.values())[0];
        this.panStart = { x: rem.x, y: rem.y, vx: this.vx, vy: this.vy };
        this.pinchStart = null;
        return;
      }
      if (this.activePointers.size === 0) {
        if (this.panOffsetPx.x !== 0 || this.panOffsetPx.y !== 0) {
          const boxW = Math.max(1, this.boxRect.width);
          const boxH = Math.max(1, this.boxRect.height);
          const ppu = boxW / this.vw;
          this.vx -= this.panOffsetPx.x / ppu;
          this.vy = this.clampVy(this.vy - this.panOffsetPx.y / ppu, this.vw, boxW, boxH);
          this.panOffsetPx = { x: 0, y: 0 };
          this.scheduleDraw();
        }
        const isTap =
          !this.hadMultiTouch &&
          this.pointerDownPos &&
          this.pointerMovedDist < 5 &&
          e.type === "pointerup";
        this.panStart = null;
        this.pinchStart = null;
        this.pointerDownPos = null;
        this.setMoving(false);
        if (isTap && this.clickMode) this.handleMapTap(e.clientX, e.clientY);
      }
    };

    el.addEventListener("pointerup", endPointer);
    el.addEventListener("pointercancel", endPointer);
  }

  private setMoving(active: boolean): void {
    if (active) {
      if (!this.moving) {
        this.moving = true;
        this.wrapEl.classList.add("moving");
        if (this.style === "satellite") this.wrapEl.classList.add("sat-moving");
        this.setBasePathKind("decimated");
      }
      if (this.movingTimer) window.clearTimeout(this.movingTimer);
      this.movingTimer = window.setTimeout(() => {
        this.moving = false;
        this.wrapEl.classList.remove("moving");
        this.setBasePathKind(this.vw >= 500 ? "decimated" : "full");
      }, 150);
      if (this.satMovingTimer) window.clearTimeout(this.satMovingTimer);
      this.satMovingTimer = window.setTimeout(() => {
        this.wrapEl.classList.remove("sat-moving");
      }, 160);
    } else {
      if (this.movingTimer) window.clearTimeout(this.movingTimer);
      this.movingTimer = window.setTimeout(() => {
        this.moving = false;
        this.wrapEl.classList.remove("moving");
        this.setBasePathKind(this.vw >= 500 ? "decimated" : "full");
      }, 90);
      if (this.satMovingTimer) window.clearTimeout(this.satMovingTimer);
      this.satMovingTimer = window.setTimeout(() => {
        this.wrapEl.classList.remove("sat-moving");
      }, 160);
    }
  }

  private applyCssSlide(dxPx: number, dyPx: number): void {
    const tr = `translate3d(${dxPx.toFixed(1)}px, ${dyPx.toFixed(1)}px, 0)`;
    this.svg.style.transform = tr;
    if (this.style === "satellite") this.satLayer.style.transform = tr;
  }

  private clampVy(vy: number, vw: number, boxW: number, boxH: number): number {
    const vh = vw * (boxH / Math.max(1, boxW));
    if (vh >= WORLD_H) return (WORLD_H - vh) / 2;
    return Math.max(-vh * 0.08, Math.min(WORLD_H - vh * 0.92, vy));
  }

  zoomBy(factor: number): void {
    this.animToken++;
    this.zoomAt(factor, 0.5, 0.5);
  }

  private zoomAt(factor: number, fx: number, fy: number): void {
    const boxW = Math.max(1, this.boxRect.width);
    const boxH = Math.max(1, this.boxRect.height);
    const oldW = this.vw;
    const oldH = oldW * (boxH / boxW);
    const newW = Math.max(10, Math.min(WORLD_W, oldW * factor));
    const newH = newW * (boxH / boxW);
    const anchorX = this.vx + fx * oldW;
    const anchorY = this.vy + fy * oldH;
    this.vw = newW;
    this.vx = anchorX - fx * newW;
    this.vy = this.clampVy(anchorY - fy * newH, newW, boxW, boxH);
    this.panOffsetPx = { x: 0, y: 0 };
    this.setMoving(true);
    this.scheduleDraw();
  }

  resetView(): void {
    this.animateTo(this.homeView.x, this.homeView.y, this.homeView.w, 420);
  }

  private scheduleDraw(): void {
    if (this.rafPending || this.destroyed) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      if (!this.destroyed) this.draw();
    });
  }

  private draw(): void {
    const boxW = Math.max(300, this.boxRect.width || this.wrapEl.clientWidth || 700);
    const boxH = Math.max(180, this.boxRect.height || this.wrapEl.clientHeight || 420);
    if (this.vx < -500 || this.vx >= 500) {
      let wrapped = ((this.vx % WORLD_W) + WORLD_W) % WORLD_W;
      if (wrapped >= 500) wrapped -= WORLD_W;
      const delta = wrapped - this.vx;
      this.vx = wrapped;
      if (this.panStart) this.panStart.vx += delta;
      if (this.pinchStart) this.pinchStart.vx += delta;
    }

    const extW = this.vw * 1.4;
    const extH = extW * (boxH / boxW);
    const extX = this.vx - this.vw * 0.2;
    const extY = this.vy - this.vw * (boxH / boxW) * 0.2;
    this.svg.style.transform = "translate3d(0,0,0)";
    this.satLayer.style.transform = "translate3d(0,0,0)";
    this.svg.setAttribute(
      "viewBox",
      `${extX.toFixed(2)} ${extY.toFixed(2)} ${extW.toFixed(2)} ${extH.toFixed(2)}`
    );

    const leftVis = extX < 0;
    const rightVis = extX + extW > WORLD_W;
    if (this.lastCloneLeftVis !== leftVis) {
      this.lastCloneLeftVis = leftVis;
      this.cloneLeft.style.display = leftVis ? "" : "none";
    }
    if (this.lastCloneRightVis !== rightVis) {
      this.lastCloneRightVis = rightVis;
      this.cloneRight.style.display = rightVis ? "" : "none";
    }

    if (!this.moving) this.setBasePathKind(this.vw >= 500 ? "decimated" : "full");

    const ppu = boxW / this.vw;
    const ppuChanged =
      this.lastScaledPpu <= 0 || Math.abs(ppu - this.lastScaledPpu) > this.lastScaledPpu * 0.015;

    if (ppuChanged && !this.clickMode && this.baseMarkers.length > 0) {
      const mr = (2.4 / Math.max(0.1, ppu)).toFixed(2);
      const msw = (0.9 / Math.max(0.1, ppu)).toFixed(2);
      for (const m of this.baseMarkers) {
        m.el.setAttribute("r", mr);
        m.el.setAttribute("stroke-width", msw);
        m.el.style.display = m.size * ppu >= 5.5 ? "none" : "";
      }
    }

    if (this.clickMode) {
      if (ppuChanged) {
        const r = (5.5 / Math.max(0.1, ppu)).toFixed(2);
        const sw = (1.4 / Math.max(0.1, ppu)).toFixed(2);
        const children = this.dotGroup.children;
        for (let i = 0; i < children.length && i < this.clickDots.length; i++) {
          const dotEl = children[i] as SVGCircleElement;
          const info = this.clickDots[i];
          dotEl.setAttribute("r", r);
          dotEl.setAttribute("stroke-width", sw);
          dotEl.style.display = info.size * ppu >= 12 ? "none" : "";
        }
      }
      const zoneVis = this.vw < 450;
      if (this.lastZoneVis !== zoneVis) {
        this.lastZoneVis = zoneVis;
        this.zoneGroup.style.display = zoneVis ? "" : "none";
      }
    }

    if (ppuChanged && this.ringGroup.children.length > 0) {
      this.ringGroup.querySelectorAll<SVGCircleElement>("circle.tiny-ring").forEach((el) => {
        const baseR = parseFloat(el.dataset.baseR || "12");
        el.setAttribute("r", String(Math.max(baseR, 14 / Math.max(0.1, ppu))));
      });
      this.ringGroup.querySelectorAll<SVGCircleElement>("circle.tiny-dot").forEach((el) => {
        el.setAttribute("r", String(3.2 / Math.max(0.1, ppu)));
      });
    }

    if (ppuChanged) this.lastScaledPpu = ppu;
    if (this.style === "satellite" && !this.satFailed) {
      this.satCleared = false;
      this.drawSatelliteTiles(boxW, boxH);
    } else if (!this.satCleared) {
      this.satCleared = true;
      this.satBaseLayer.innerHTML = "";
      this.satDetailLayer.innerHTML = "";
    }
  }

  private drawSatelliteTiles(boxW: number, boxH: number): void {
    const ppu = boxW / this.vw;
    const z = Math.max(2, Math.min(7, Math.ceil(Math.log2((1000 * ppu) / 256) - 0.5)));

    const renderLevel = (layer: HTMLDivElement, level: number) => {
      const n = 1 << level;
      const tileMapW = WORLD_W / n;
      const vh = this.vw * (boxH / boxW);
      const padX = this.vw * 0.35;
      const padY = vh * 0.35;
      const minTx = Math.floor((this.vx - padX) / tileMapW);
      const maxTx = Math.floor((this.vx + this.vw + padX) / tileMapW);
      const minTy = Math.max(0, Math.floor((this.vy - padY - SAT_Y_OFFSET) / tileMapW));
      const maxTy = Math.min(n - 1, Math.floor((this.vy + vh + padY - SAT_Y_OFFSET) / tileMapW));
      const needed = new Set<string>();

      for (let ty = minTy; ty <= maxTy; ty++) {
        for (let tx = minTx; tx <= maxTx; tx++) {
          const wrapTx = ((tx % n) + n) % n;
          const key = `${level}/${ty}/${tx}`;
          needed.add(key);
          const leftPx = (tx * tileMapW - this.vx) * ppu;
          const topPx = (ty * tileMapW + SAT_Y_OFFSET - this.vy) * ppu;
          const sizePx = tileMapW * ppu + 1;
          let img = this.tileCache.get(key);
          if (!img) {
            img = document.createElement("img");
            img.alt = "";
            img.decoding = "async";
            img.referrerPolicy = "no-referrer";
            img.dataset.tileKey = key;
            img.style.position = "absolute";
            img.style.pointerEvents = "none";
            img.onload = () => {
              this.satLoadedCount++;
            };
            img.onerror = () => {
              this.satErrorCount++;
              if (this.satErrorCount >= 8 && this.satLoadedCount === 0 && !this.satFailed) {
                this.satFailed = true;
                this.setStyle("illustrated");
                this.onStyleChange?.("illustrated");
                this.onSatFail?.();
              }
            };
            img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${level}/${ty}/${wrapTx}`;
            this.tileCache.set(key, img);
          }
          img.style.left = `${leftPx.toFixed(1)}px`;
          img.style.top = `${topPx.toFixed(1)}px`;
          img.style.width = `${sizePx.toFixed(1)}px`;
          img.style.height = `${sizePx.toFixed(1)}px`;
          if (img.parentElement !== layer) layer.appendChild(img);
        }
      }

      const kids = layer.children;
      for (let i = kids.length - 1; i >= 0; i--) {
        const img = kids[i] as HTMLImageElement;
        if (!img.dataset.tileKey || !needed.has(img.dataset.tileKey)) {
          layer.removeChild(img);
        }
      }
    };

    renderLevel(this.satBaseLayer, 2);
    if (z > 2) renderLevel(this.satDetailLayer, z);
    else if (this.satDetailLayer.childElementCount > 0) this.satDetailLayer.innerHTML = "";
  }

  animateTo(tx: number, ty: number, tw: number, duration = 900): void {
    const token = ++this.animToken;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || duration <= 0) {
      this.vx = tx;
      this.vy = ty;
      this.vw = tw;
      this.scheduleDraw();
      return;
    }

    const sx = this.vx;
    const sy = this.vy;
    const sw = this.vw;
    let dx = tx - sx;
    if (dx > 500) dx -= WORLD_W;
    if (dx < -500) dx += WORLD_W;
    const logSw = Math.log(Math.max(10, sw));
    const logTw = Math.log(Math.max(10, tw));
    const start = performance.now();
    this.moving = true;
    this.wrapEl.classList.add("moving");
    this.setBasePathKind("decimated");

    const step = (now: number) => {
      if (this.destroyed || token !== this.animToken) return;
      const p = Math.min(1, (now - start) / duration);
      const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      this.vx = sx + dx * ease;
      this.vy = sy + (ty - sy) * ease;
      this.vw = Math.exp(logSw + (logTw - logSw) * ease);
      this.draw();
      if (p < 1) requestAnimationFrame(step);
      else {
        this.moving = false;
        this.wrapEl.classList.remove("moving");
        this.vx = ((tx % WORLD_W) + WORLD_W) % WORLD_W;
        this.vy = ty;
        this.vw = tw;
        this.draw();
      }
    };
    requestAnimationFrame(step);
  }

  clearHighlights(): void {
    this.hiGroup.innerHTML = "";
    this.ringGroup.innerHTML = "";
    this.dimGroup.innerHTML = "";
    this.learnGroup.innerHTML = "";
  }

  frameWorld(animate = true): void {
    this.homeView = { x: 0, y: 0, w: WORLD_W };
    if (animate) this.animateTo(0, 0, WORLD_W, 520);
    else {
      this.animToken++;
      this.moving = false;
      this.wrapEl.classList.remove("moving");
      this.vx = 0;
      this.vy = 0;
      this.vw = WORLD_W;
      this.draw();
    }
  }

  animateRegion(lonLatBox: [number, number, number, number]): void {
    const [lon1, lat1, lon2, lat2] = lonLatBox;
    const [x1, y2] = projectLonLat(lon1, lat1);
    const [x2, y1] = projectLonLat(lon2, lat2);
    const bw = Math.max(10, x2 - x1);
    const bh = Math.max(10, y2 - y1);
    const w = Math.max(bw * 1.18, (bh * 1.18) / ASPECT, 45);
    if (w >= 650) {
      this.frameWorld(true);
      return;
    }
    const h = w * ASPECT;
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const x = cx - w / 2;
    const y = Math.max(0, Math.min(WORLD_H - h, cy - h / 2));
    this.homeView = { x, y, w };
    this.animateTo(x, y, w, 580);
  }

  highlightCountry(code: string | null, focus = false): void {
    this.hiGroup.innerHTML = "";
    this.ringGroup.innerHTML = "";
    if (!code) {
      this.scheduleDraw();
      return;
    }
    const shape = WORLD.shapes[code];
    if (!shape) {
      this.scheduleDraw();
      return;
    }
    const hp = document.createElementNS(SVG_NS, "path");
    hp.setAttribute("class", "map-highlight");
    hp.setAttribute("d", shape.d);
    this.hiGroup.appendChild(hp);

    if (shape.cam.tiny) {
      for (const pt of shape.cam.dots) {
        const ring = document.createElementNS(SVG_NS, "circle");
        ring.setAttribute("class", "tiny-ring");
        ring.setAttribute("cx", pt.x.toFixed(2));
        ring.setAttribute("cy", pt.y.toFixed(2));
        ring.setAttribute("r", shape.cam.scattered ? "12" : "8");
        ring.dataset.baseR = shape.cam.scattered ? "12" : "8";
        this.ringGroup.appendChild(ring);
        const dot = document.createElementNS(SVG_NS, "circle");
        dot.setAttribute("class", "tiny-dot");
        dot.setAttribute("cx", pt.x.toFixed(2));
        dot.setAttribute("cy", pt.y.toFixed(2));
        dot.setAttribute("r", "2.5");
        this.ringGroup.appendChild(dot);
      }
    }

    if (focus) {
      const cam = shape.cam;
      this.homeView = { x: cam.x, y: cam.y, w: cam.w };
      this.animateTo(cam.x, cam.y, cam.w, 650);
    } else {
      this.lastScaledPpu = -1;
      this.draw();
    }
  }

  show(code: string, animate: boolean | "direct" = true, dimCodes?: string[]): void {
    this.clearHighlights();
    if (dimCodes && dimCodes.length) {
      for (const dc of dimCodes) {
        if (dc === code) continue;
        const ds = WORLD.shapes[dc];
        if (!ds) continue;
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("class", "map-dim");
        p.setAttribute("d", ds.d);
        this.dimGroup.appendChild(p);
      }
    }

    const shape = WORLD.shapes[code];
    if (!shape) {
      this.homeView = { x: 0, y: 0, w: WORLD_W };
      this.vx = 0;
      this.vy = 0;
      this.vw = WORLD_W;
      this.draw();
      return;
    }

    const hp = document.createElementNS(SVG_NS, "path");
    hp.setAttribute("class", "map-highlight");
    hp.setAttribute("d", shape.d);
    this.hiGroup.appendChild(hp);

    if (shape.cam.tiny) {
      for (const pt of shape.cam.dots) {
        const ring = document.createElementNS(SVG_NS, "circle");
        ring.setAttribute("class", "tiny-ring");
        ring.setAttribute("cx", pt.x.toFixed(2));
        ring.setAttribute("cy", pt.y.toFixed(2));
        ring.setAttribute("r", shape.cam.scattered ? "12" : "8");
        ring.dataset.baseR = shape.cam.scattered ? "12" : "8";
        this.ringGroup.appendChild(ring);
        const dot = document.createElementNS(SVG_NS, "circle");
        dot.setAttribute("class", "tiny-dot");
        dot.setAttribute("cx", pt.x.toFixed(2));
        dot.setAttribute("cy", pt.y.toFixed(2));
        dot.setAttribute("r", "2.5");
        this.ringGroup.appendChild(dot);
      }
    }

    const cam = shape.cam;
    this.homeView = { x: cam.x, y: cam.y, w: cam.w };
    if (animate === "direct") {
      this.animateTo(cam.x, cam.y, cam.w, 850);
    } else if (animate) {
      const token = ++this.animToken;
      this.vx = 0;
      this.vy = 0;
      this.vw = WORLD_W;
      this.lastScaledPpu = -1;
      this.draw();
      window.setTimeout(() => {
        if (!this.destroyed && token === this.animToken) {
          this.animateTo(cam.x, cam.y, cam.w, 900);
        }
      }, 450);
    } else {
      this.vx = cam.x;
      this.vy = cam.y;
      this.vw = cam.w;
      this.lastScaledPpu = -1;
      this.draw();
    }
  }

  showRegion(
    codes: string[],
    lonLatBox?: [number, number, number, number],
    highlightKind: "learn" | "dim" = "learn"
  ): void {
    this.clearHighlights();
    const targetGroup = highlightKind === "learn" ? this.learnGroup : this.dimGroup;
    const cls = highlightKind === "learn" ? "map-learn" : "map-dim";
    for (const code of codes) {
      const s = WORLD.shapes[code];
      if (!s) continue;
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("class", cls);
      p.setAttribute("d", s.d);
      targetGroup.appendChild(p);
    }
    if (lonLatBox) this.frame(lonLatBox);
    else this.frameCodes(codes);
  }

  frame(lonLatBox: [number, number, number, number]): void {
    const [lon1, lat1, lon2, lat2] = lonLatBox;
    const [x1, y2] = projectLonLat(lon1, lat1);
    const [x2, y1] = projectLonLat(lon2, lat2);
    this.frameUnits([x1, y1, x2, y2]);
  }

  frameCodes(codes: string[]): void {
    let minx = Infinity;
    let miny = Infinity;
    let maxx = -Infinity;
    let maxy = -Infinity;
    for (const c of codes) {
      const s = WORLD.shapes[c];
      if (!s) continue;
      for (const p of s.polys) {
        if (p.minx < -50 || p.maxx > 1050) continue;
        minx = Math.min(minx, p.minx);
        miny = Math.min(miny, p.miny);
        maxx = Math.max(maxx, p.maxx);
        maxy = Math.max(maxy, p.maxy);
      }
    }
    if (!Number.isFinite(minx)) {
      this.animToken++;
      this.moving = false;
      this.wrapEl.classList.remove("moving");
      this.homeView = { x: 0, y: 0, w: WORLD_W };
      this.vx = 0;
      this.vy = 0;
      this.vw = WORLD_W;
      this.draw();
      return;
    }
    this.frameUnits([minx, miny, maxx, maxy]);
  }

  private frameUnits([minx, miny, maxx, maxy]: [number, number, number, number]): void {
    this.animToken++;
    this.moving = false;
    this.wrapEl.classList.remove("moving");
    const bw = Math.max(10, maxx - minx);
    const bh = Math.max(10, maxy - miny);
    const w = Math.max(bw * 1.25, (bh * 1.25) / ASPECT, 45);
    if (w >= 600) {
      this.homeView = { x: 0, y: 0, w: WORLD_W };
      this.vx = 0;
      this.vy = 0;
      this.vw = WORLD_W;
      this.draw();
      return;
    }
    const h = w * ASPECT;
    const cx = (minx + maxx) / 2;
    const cy = (miny + maxy) / 2;
    const x = cx - w / 2;
    const y = Math.max(0, Math.min(WORLD_H - h, cy - h / 2));
    this.homeView = { x, y, w };
    this.vx = x;
    this.vy = y;
    this.vw = w;
    this.draw();
  }

  private pickRepresentativeIslands(polys: PolyStats[], maxCount = 6): PolyStats[] {
    const sorted = [...polys].sort((a, b) => b.area - a.area);
    const chosen: PolyStats[] = [];
    for (const p of sorted) {
      if (chosen.length >= maxCount) break;
      if (!chosen.some((c) => Math.hypot(c.cx - p.cx, c.cy - p.cy) < 4)) {
        chosen.push(p);
      }
    }
    return chosen.length > 0 ? chosen : sorted.slice(0, 1);
  }

  private setupBaseIslandMarkers(): void {
    this.baseMarkerGroup.innerHTML = "";
    this.baseMarkers = [];
    for (const c of COUNTRIES) {
      const shape = WORLD.shapes[c.code];
      if (!shape) continue;
      const validPolys = shape.polys.filter((poly) => poly.minx >= -10 && poly.maxx <= 1010);
      if (validPolys.length === 0) continue;
      if (
        validPolys.reduce((m, p) => Math.max(m, p.maxx - p.minx, p.maxy - p.miny), 0) < 1.8
      ) {
        const reps = this.pickRepresentativeIslands(validPolys, 5);
        for (const p of reps) {
          const span = Math.max(p.maxx - p.minx, p.maxy - p.miny);
          const dot = document.createElementNS(SVG_NS, "circle");
          dot.setAttribute("class", "tiny-island-marker");
          dot.setAttribute("cx", p.cx.toFixed(2));
          dot.setAttribute("cy", p.cy.toFixed(2));
          dot.setAttribute("r", "1.8");
          this.baseMarkerGroup.appendChild(dot);
          this.baseMarkers.push({ el: dot, size: span });
        }
      }
    }
  }

  private setupClickTargets(): void {
    this.hitGroup.innerHTML = "";
    this.dotGroup.innerHTML = "";
    this.zoneGroup.innerHTML = "";
    this.clickDots = [];
    this.hitPaths.clear();

    for (const c of COUNTRIES) {
      const shape = WORLD.shapes[c.code];
      if (!shape) continue;
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("class", "map-hit");
      p.setAttribute("d", shape.d);
      p.dataset.code = c.code;
      this.hitGroup.appendChild(p);
      this.hitPaths.set(c.code, p);

      let minx = Infinity;
      let miny = Infinity;
      let maxx = -Infinity;
      let maxy = -Infinity;
      let maxPolySpan = 0;
      const validPolys = shape.polys
        .filter((poly) => poly.minx >= -10 && poly.maxx <= 1010)
        .slice(0, 60);
      for (const poly of validPolys) {
        minx = Math.min(minx, poly.minx);
        miny = Math.min(miny, poly.miny);
        maxx = Math.max(maxx, poly.maxx);
        maxy = Math.max(maxy, poly.maxy);
        maxPolySpan = Math.max(maxPolySpan, poly.maxx - poly.minx, poly.maxy - poly.miny);
      }

      if ((Math.max(maxx - minx, maxy - miny) < 6 || maxPolySpan < 1.8) && validPolys.length > 0) {
        const reps = this.pickRepresentativeIslands(validPolys, 5);
        for (const rep of reps) {
          const repSpan = Math.max(rep.maxx - rep.minx, rep.maxy - rep.miny);
          this.clickDots.push({ code: c.code, x: rep.cx, y: rep.cy, size: repSpan });
          const dot = document.createElementNS(SVG_NS, "circle");
          dot.setAttribute("class", "click-dot");
          dot.setAttribute("cx", rep.cx.toFixed(2));
          dot.setAttribute("cy", rep.cy.toFixed(2));
          dot.setAttribute("r", "2");
          dot.dataset.code = c.code;
          this.dotGroup.appendChild(dot);
        }

        const clusters: { minx: number; miny: number; maxx: number; maxy: number }[] = [];
        for (const poly of validPolys) {
          let placed = false;
          for (const cl of clusters) {
            const cx = (cl.minx + cl.maxx) / 2;
            const cy = (cl.miny + cl.maxy) / 2;
            if (Math.hypot(poly.cx - cx, poly.cy - cy) <= 25) {
              cl.minx = Math.min(cl.minx, poly.minx);
              cl.miny = Math.min(cl.miny, poly.miny);
              cl.maxx = Math.max(cl.maxx, poly.maxx);
              cl.maxy = Math.max(cl.maxy, poly.maxy);
              placed = true;
              break;
            }
          }
          if (!placed) {
            clusters.push({ minx: poly.minx, miny: poly.miny, maxx: poly.maxx, maxy: poly.maxy });
          }
        }

        for (const cl of clusters) {
          const pad = 3.5;
          const x1 = cl.minx - pad;
          const y1 = cl.miny - pad;
          const x2 = cl.maxx + pad;
          const y2 = cl.maxy + pad;
          const cut = Math.min(2.2, (x2 - x1) * 0.22, (y2 - y1) * 0.22);
          const zd = `M${(x1 + cut).toFixed(2)},${y1.toFixed(2)}L${(x2 - cut).toFixed(2)},${y1.toFixed(2)}L${x2.toFixed(2)},${(y1 + cut).toFixed(2)}L${x2.toFixed(2)},${(y2 - cut).toFixed(2)}L${(x2 - cut).toFixed(2)},${y2.toFixed(2)}L${(x1 + cut).toFixed(2)},${y2.toFixed(2)}L${x1.toFixed(2)},${(y2 - cut).toFixed(2)}L${x1.toFixed(2)},${(y1 + cut).toFixed(2)}Z`;
          const zp = document.createElementNS(SVG_NS, "path");
          zp.setAttribute("class", "click-zone");
          zp.setAttribute("d", zd);
          this.zoneGroup.appendChild(zp);
        }
      }
    }
  }

  private handleMapTap(clientX: number, clientY: number): void {
    if (!this.onCountryClick) return;
    const el = document.elementFromPoint(clientX, clientY);
    if (el instanceof SVGElement && el.dataset.code) {
      this.onCountryClick(el.dataset.code);
      return;
    }
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return;
    const pt = this.svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const svgPt = pt.matrixTransform(ctm.inverse());
    const wrappedX = ((svgPt.x % WORLD_W) + WORLD_W) % WORLD_W;
    const testPt = this.svg.createSVGPoint();
    testPt.x = wrappedX;
    testPt.y = svgPt.y;

    const rect = this.wrapEl.getBoundingClientRect();
    const ppu = Math.max(1, rect.width) / this.vw;
    const hitR = 11 / Math.max(0.1, ppu);
    let bestCode: string | null = null;
    let bestDist = hitR;
    for (const d of this.clickDots) {
      const dist = Math.hypot(d.x - wrappedX, d.y - svgPt.y);
      if (dist <= bestDist) {
        bestDist = dist;
        bestCode = d.code;
      }
    }
    if (bestCode) {
      this.onCountryClick(bestCode);
      return;
    }
    for (const [code, pathEl] of this.hitPaths.entries()) {
      if (typeof pathEl.isPointInFill === "function" && pathEl.isPointInFill(testPt)) {
        this.onCountryClick(code);
        return;
      }
    }
  }
}
