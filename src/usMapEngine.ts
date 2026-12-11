import { AC_STATE_BY_ID } from "./data/areaCodes";
import type { Lang } from "./types";

const SVG_NS = "http://www.w3.org/2000/svg";
const US_URLS = [
  "https://cdn.jsdelivr.net/npm/us-atlas@3/states-albers-10m.json",
  "https://unpkg.com/us-atlas@3/states-albers-10m.json",
];

const FIPS_TO_STATE: Record<string, string> = {
  "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT",
  "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL",
  "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD",
  "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE",
  "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND",
  "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD",
  "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV",
  "55": "WI", "56": "WY",
};

const TERRITORY_IDS = ["PR", "VI", "GU", "MP", "AS"];

export interface UsStateShape {
  id: string;
  d: string;
  cx: number;
  cy: number;
}

export const US_ATLAS: {
  loaded: boolean;
  failed: boolean;
  loading: boolean;
  shapes: Record<string, UsStateShape>;
} = {
  loaded: false,
  failed: false,
  loading: false,
  shapes: {},
};

let loadPromise: Promise<boolean> | null = null;

interface UsTopoJson {
  transform?: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  objects?: {
    states?: {
      geometries: { id?: string | number; type: string; arcs: unknown }[];
    };
  };
}

function decodeRing(topo: UsTopoJson, arcIndices: number[]): [number, number][] {
  const sx = topo.transform ? topo.transform.scale[0] : 1;
  const sy = topo.transform ? topo.transform.scale[1] : 1;
  const tx = topo.transform ? topo.transform.translate[0] : 0;
  const ty = topo.transform ? topo.transform.translate[1] : 0;
  const pts: [number, number][] = [];
  for (const idx of arcIndices) {
    const rev = idx < 0;
    const rawArc = topo.arcs[rev ? ~idx : idx];
    if (!rawArc) continue;
    let x = 0;
    let y = 0;
    const decoded: [number, number][] = [];
    for (let i = 0; i < rawArc.length; i++) {
      x += rawArc[i][0];
      y += rawArc[i][1];
      decoded.push([x * sx + tx, y * sy + ty]);
    }
    if (rev) decoded.reverse();
    for (let i = pts.length === 0 ? 0 : 1; i < decoded.length; i++) {
      pts.push(decoded[i]);
    }
  }
  return pts;
}

export function loadUsAtlas(): Promise<boolean> {
  if (US_ATLAS.loaded) return Promise.resolve(true);
  if (loadPromise) return loadPromise;

  US_ATLAS.failed = false;
  US_ATLAS.loading = true;
  loadPromise = (async () => {
    let topo: UsTopoJson | null = null;
    for (const url of US_URLS) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          topo = (await res.json()) as UsTopoJson;
          break;
        }
      } catch {
        // try next CDN
      }
    }
    if (!topo?.objects?.states?.geometries) {
      US_ATLAS.loading = false;
      US_ATLAS.failed = true;
      loadPromise = null;
      return false;
    }

    const shapes: Record<string, UsStateShape> = {};
    for (const geom of topo.objects.states.geometries) {
      if (geom.id == null) continue;
      const stateId = FIPS_TO_STATE[String(geom.id).padStart(2, "0")];
      if (!stateId) continue;
      const polyList: number[][][] =
        geom.type === "Polygon" ? [geom.arcs as number[][]] : (geom.arcs as number[][][]);
      const pathParts: string[] = [];
      let bestArea = -1;
      let bestCx = 487;
      let bestCy = 305;

      for (const poly of polyList) {
        if (!Array.isArray(poly) || poly.length === 0) continue;
        const ring = decodeRing(topo, poly[0]);
        if (ring.length < 3) continue;
        let minx = Infinity;
        let miny = Infinity;
        let maxx = -Infinity;
        let maxy = -Infinity;
        let area2 = 0;
        let d = `M${ring[0][0].toFixed(1)},${ring[0][1].toFixed(1)}`;
        for (let i = 0; i < ring.length; i++) {
          const [x1, y1] = ring[i];
          const [x2, y2] = ring[(i + 1) % ring.length];
          area2 += x1 * y2 - x2 * y1;
          if (x1 < minx) minx = x1;
          if (y1 < miny) miny = y1;
          if (x1 > maxx) maxx = x1;
          if (y1 > maxy) maxy = y1;
          if (i > 0) d += `L${x1.toFixed(1)},${y1.toFixed(1)}`;
        }
        d += "Z";
        for (let r = 1; r < poly.length; r++) {
          const hole = decodeRing(topo, poly[r]);
          if (hole.length < 3) continue;
          d += `M${hole[0][0].toFixed(1)},${hole[0][1].toFixed(1)}`;
          for (let i = 1; i < hole.length; i++) {
            d += `L${hole[i][0].toFixed(1)},${hole[i][1].toFixed(1)}`;
          }
          d += "Z";
        }
        pathParts.push(d);
        const area = Math.abs(area2) / 2;
        if (area > bestArea) {
          bestArea = area;
          bestCx = (minx + maxx) / 2;
          bestCy = (miny + maxy) / 2;
        }
      }
      if (pathParts.length > 0) {
        shapes[stateId] = {
          id: stateId,
          d: pathParts.join(" "),
          cx: bestCx,
          cy: bestCy,
        };
      }
    }

    US_ATLAS.shapes = shapes;
    US_ATLAS.loaded = Object.keys(shapes).length >= 50;
    US_ATLAS.loading = false;
    US_ATLAS.failed = !US_ATLAS.loaded;
    if (!US_ATLAS.loaded) loadPromise = null;
    return US_ATLAS.loaded;
  })();

  return loadPromise;
}

export interface UsMapOptions {
  litStates: Set<string>;
  lang: Lang;
  mini?: boolean;
  clickable?: boolean;
  dimNonLit?: boolean;
  hideLabelsInQuiz?: boolean;
  hideTerritories?: boolean;
  onClick?: (stateId: string) => void;
}

export function buildUsSvgMap(opts: UsMapOptions): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = `us-map-viewport ${opts.mini ? "mini" : ""} ${opts.clickable ? "is-clickable" : ""}`;

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "us-map-svg");
  svg.setAttribute("viewBox", "0 0 975 610");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "United States Map");

  const shapesGroup = document.createElementNS(SVG_NS, "g");
  const labelsGroup = document.createElementNS(SVG_NS, "g");
  const labelOffsets: Record<string, [number, number]> = {
    NJ: [14, 4],
    DE: [15, 6],
    MD: [10, 12],
    RI: [14, 6],
    CT: [4, 8],
    MA: [10, -2],
    NH: [4, -6],
    VT: [-4, -4],
    MI: [14, 22],
    HI: [-18, -14],
    FL: [16, 4],
    LA: [-10, 0],
  };

  for (const [id, shape] of Object.entries(US_ATLAS.shapes)) {
    const isOn = opts.litStates.has(id);
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", shape.d);
    p.setAttribute("class", `us-state ${isOn ? "on" : opts.dimNonLit ? "dim" : ""}`);
    p.dataset.state = id;
    const st = AC_STATE_BY_ID[id];
    if (!opts.hideLabelsInQuiz && st) {
      const title = document.createElementNS(SVG_NS, "title");
      title.textContent = opts.lang === "ja" ? `${st.ja} (${st.id})` : `${st.name} (${st.id})`;
      p.appendChild(title);
    }
    if (opts.clickable && opts.onClick) {
      const onClick = opts.onClick;
      p.addEventListener("click", () => onClick(id));
    }
    shapesGroup.appendChild(p);

    if (!opts.mini && !opts.hideLabelsInQuiz && id !== "DC") {
      const [ox, oy] = labelOffsets[id] || [0, 0];
      const txt = document.createElementNS(SVG_NS, "text");
      txt.setAttribute("x", (shape.cx + ox).toFixed(1));
      txt.setAttribute("y", (shape.cy + oy).toFixed(1));
      txt.setAttribute("class", `us-state-label ${isOn ? "on" : ""}`);
      txt.textContent = id;
      labelsGroup.appendChild(txt);
    }
  }
  svg.append(shapesGroup, labelsGroup);

  if (!opts.mini) {
    const dcShape = US_ATLAS.shapes["DC"];
    const dcLit = opts.litStates.has("DC");
    const dcLine = document.createElementNS(SVG_NS, "line");
    dcLine.setAttribute("x1", dcShape ? dcShape.cx.toFixed(1) : "803");
    dcLine.setAttribute("y1", dcShape ? dcShape.cy.toFixed(1) : "249");
    dcLine.setAttribute("x2", "868");
    dcLine.setAttribute("y2", "275");
    dcLine.setAttribute("class", "us-dc-line");

    const dcGroup = document.createElementNS(SVG_NS, "g");
    dcGroup.setAttribute("class", `us-dc-callout ${dcLit ? "on" : ""}`);
    if (opts.clickable && opts.onClick) {
      const onClick = opts.onClick;
      dcGroup.style.cursor = "pointer";
      dcGroup.addEventListener("click", () => onClick("DC"));
    }
    const dcRect = document.createElementNS(SVG_NS, "rect");
    dcRect.setAttribute("x", "868");
    dcRect.setAttribute("y", "261");
    dcRect.setAttribute("width", "34");
    dcRect.setAttribute("height", "26");
    dcRect.setAttribute("rx", "6");
    dcGroup.appendChild(dcRect);

    const dcTxt = document.createElementNS(SVG_NS, "text");
    dcTxt.setAttribute("x", "885");
    dcTxt.setAttribute("y", "278");
    dcTxt.textContent = "DC";
    dcGroup.appendChild(dcTxt);
    svg.append(dcLine, dcGroup);
  }
  wrap.appendChild(svg);

  if (!opts.mini && !opts.hideTerritories) {
    const terrBar = document.createElement("div");
    terrBar.className = "us-terr-strip";
    const lbl = document.createElement("span");
    lbl.className = "us-terr-lbl";
    lbl.textContent = opts.lang === "ja" ? "米国領土・DC:" : "Territories:";
    terrBar.appendChild(lbl);

    for (const id of TERRITORY_IDS) {
      const st = AC_STATE_BY_ID[id];
      if (!st) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `us-terr-btn ${opts.litStates.has(id) ? "on" : ""}`;
      btn.textContent = opts.hideLabelsInQuiz
        ? id
        : `${id}${opts.lang === "ja" ? ` ${st.ja}` : ""}`;
      if (!opts.hideLabelsInQuiz) btn.title = opts.lang === "ja" ? st.ja : st.name;
      if (opts.clickable && opts.onClick) {
        const onClick = opts.onClick;
        btn.addEventListener("click", () => onClick(id));
      } else {
        btn.tabIndex = -1;
        btn.style.cursor = "default";
      }
      terrBar.appendChild(btn);
    }
    wrap.appendChild(terrBar);
  }

  return wrap;
}
