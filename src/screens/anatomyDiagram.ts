import { BONE_BY_ID } from "../data/bones";
import { MUSCLE_BY_ID } from "../data/muscles";
import { t } from "../i18n";
import type { AnatomyKind, Lang } from "../types";
import { createAnatomy3dViewport, type Anatomy3dHandle } from "./anatomy3dViewer";

export interface AnatomyDiagramOptions {
  litIds: Set<string>;
  selectedId?: string | null;
  lang: Lang;
  clickable?: boolean;
  dimNonLit?: boolean;
  hideLabelsInQuiz?: boolean;
  mini?: boolean;
  onClick?: (id: string) => void;
}

export interface AnatomyViewportHandle {
  el: HTMLDivElement;
  updateState: (patch: Partial<AnatomyDiagramOptions>) => void;
  destroy: () => void;
}

let preferredAnatomyRenderMode: "3d" | "2d" = "3d";

const SVG_NS = "http://www.w3.org/2000/svg";

function el(tag: string, attrs: Record<string, string | number> = {}): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

interface PartSpec {
  id: string;
  shapes: SVGElement[];
}

function symPath(
  cx: number,
  build: (side: -1 | 1, x: (dx: number) => number) => string,
  extra: Record<string, string | number> = {}
): SVGElement[] {
  return ([-1, 1] as const).map((side) =>
    el("path", { d: build(side, (dx) => cx + side * dx), ...extra })
  );
}

function symDetail(
  cx: number,
  build: (side: -1 | 1, x: (dx: number) => number) => string,
  cls = "anatomy-bone-detail"
): SVGElement[] {
  return ([-1, 1] as const).map((side) =>
    el("path", {
      d: build(side, (dx) => cx + side * dx),
      class: cls,
      "pointer-events": "none",
    })
  );
}

function detailPath(d: string, cls = "anatomy-bone-detail"): SVGElement {
  return el("path", { d, class: cls, "pointer-events": "none" });
}

function symEllipse(
  cx: number,
  dx: number,
  cy: number,
  rx: number,
  ry: number,
  rotDeg = 0,
  extra: Record<string, string | number> = {}
): SVGElement[] {
  return ([-1, 1] as const).map((side) => {
    const x = cx + side * dx;
    const attrs: Record<string, string | number> = { cx: x, cy, rx, ry, ...extra };
    if (rotDeg !== 0) attrs.transform = `rotate(${side * rotDeg} ${x} ${cy})`;
    return el("ellipse", attrs);
  });
}

function buildSvgDefs(uid: string, mini: boolean): SVGDefsElement {
  const defs = document.createElementNS(SVG_NS, "defs");

  const mkLin = (id: string, x1: string, y1: string, x2: string, y2: string, stops: [string, string][]) => {
    const g = el("linearGradient", { id, x1, y1, x2, y2 });
    for (const [offset, color] of stops) {
      g.appendChild(el("stop", { offset, "stop-color": color }));
    }
    return g;
  };

  // Sculpted bone gradients
  defs.appendChild(
    mkLin(`boneBase_${uid}`, "0%", "0%", "100%", "100%", [
      ["0%", "#fcf8ec"],
      ["52%", "#eae0c8"],
      ["100%", "#cfc09f"],
    ])
  );
  defs.appendChild(
    mkLin(`boneLit_${uid}`, "0%", "0%", "100%", "100%", [
      ["0%", "#ffebaa"],
      ["48%", "#f4b448"],
      ["100%", "#c86c14"],
    ])
  );
  defs.appendChild(
    mkLin(`boneSel_${uid}`, "0%", "0%", "100%", "100%", [
      ["0%", "#ffaf70"],
      ["50%", "#ea7420"],
      ["100%", "#b4390c"],
    ])
  );

  // Sculpted muscle écorché gradients
  defs.appendChild(
    mkLin(`muscleBase_${uid}`, "0%", "0%", "100%", "100%", [
      ["0%", "#e5897f"],
      ["50%", "#ca574e"],
      ["100%", "#963029"],
    ])
  );
  defs.appendChild(
    mkLin(`muscleLit_${uid}`, "0%", "0%", "100%", "100%", [
      ["0%", "#ff7a6b"],
      ["50%", "#de2f22"],
      ["100%", "#98160e"],
    ])
  );
  defs.appendChild(
    mkLin(`muscleSel_${uid}`, "0%", "0%", "100%", "100%", [
      ["0%", "#ff5c4a"],
      ["50%", "#be1b12"],
      ["100%", "#720a05"],
    ])
  );

  // Architectural blueprint grid for full diagrams
  if (!mini) {
    const pat = el("pattern", {
      id: `anatGrid_${uid}`,
      width: 20,
      height: 20,
      patternUnits: "userSpaceOnUse",
    });
    pat.appendChild(
      el("path", {
        d: "M 20 0 L 0 0 0 20",
        fill: "none",
        stroke: "rgba(16, 48, 82, 0.055)",
        "stroke-width": 0.75,
      })
    );
    defs.appendChild(pat);

    const flt = el("filter", {
      id: `anatShadow_${uid}`,
      x: "-10%",
      y: "-10%",
      width: "120%",
      height: "120%",
    });
    flt.appendChild(
      el("feDropShadow", {
        dx: 0,
        dy: 1.8,
        stdDeviation: 1.8,
        "flood-color": "#091d36",
        "flood-opacity": 0.14,
      })
    );
    defs.appendChild(flt);
  }

  return defs;
}

function buildBodySilhouette(cx: number, isBack: boolean): SVGElement {
  const g = el("g", { class: "anatomy-body-outline", "pointer-events": "none" });
  g.appendChild(
    el("path", {
      d: [
        `M ${cx} 27`,
        `C ${cx + 17} 27, ${cx + 22} 39, ${cx + 21} 54`,
        `C ${cx + 21} 68, ${cx + 15} 78, ${cx + 10} 82`,
        `L ${cx + 10} 96`,
        `C ${cx + 29} 98, ${cx + 50} 102, ${cx + 54} 118`,
        `L ${cx + 67} 174`,
        `L ${cx + 77} 225`,
        `C ${cx + 81} 238, ${cx + 82} 254, ${cx + 75} 260`,
        `C ${cx + 68} 262, ${cx + 62} 250, ${cx + 60} 236`,
        `L ${cx + 52} 182`,
        `L ${cx + 42} 140`,
        `L ${cx + 35} 168`,
        `C ${cx + 31} 186, ${cx + 31} 198, ${cx + 37} 218`,
        `C ${cx + 41} 232, ${cx + 40} 250, ${cx + 36} 268`,
        `L ${cx + 33} 318`,
        `C ${cx + 34} 342, ${cx + 31} 366, ${cx + 27} 396`,
        `L ${cx + 35} 418`,
        `C ${cx + 37} 426, ${cx + 22} 428, ${cx + 13} 423`,
        `L ${cx + 10} 398`,
        `L ${cx + 9} 322`,
        `L ${cx + 4} 254`,
        `L ${cx} 252`,
        `L ${cx - 4} 254`,
        `L ${cx - 9} 322`,
        `L ${cx - 10} 398`,
        `L ${cx - 13} 423`,
        `C ${cx - 22} 428, ${cx - 37} 426, ${cx - 35} 418`,
        `L ${cx - 27} 396`,
        `C ${cx - 31} 366, ${cx - 34} 342, ${cx - 33} 318`,
        `L ${cx - 36} 268`,
        `C ${cx - 40} 250, ${cx - 41} 232, ${cx - 37} 218`,
        `C ${cx - 31} 198, ${cx - 31} 186, ${cx - 35} 168`,
        `L ${cx - 42} 140`,
        `L ${cx - 52} 182`,
        `L ${cx - 60} 236`,
        `C ${cx - 62} 250, ${cx - 68} 262, ${cx - 75} 260`,
        `C ${cx - 82} 254, ${cx - 81} 238, ${cx - 77} 225`,
        `L ${cx - 67} 174`,
        `L ${cx - 54} 118`,
        `C ${cx - 50} 102, ${cx - 29} 98, ${cx - 10} 96`,
        `L ${cx - 10} 82`,
        `C ${cx - 15} 78, ${cx - 21} 68, ${cx - 21} 54`,
        `C ${cx - 22} 39, ${cx - 17} 27, ${cx} 27 Z`,
      ].join(" "),
    })
  );

  // Midline axis & subtle facial/cranial orientation marks
  g.appendChild(el("line", { x1: cx, y1: 24, x2: cx, y2: 430, class: "anatomy-axis-line" }));
  if (!isBack) {
    g.appendChild(
      el("path", {
        d: `M ${cx - 9} 48 h 6 M ${cx + 3} 48 h 6 M ${cx - 4} 64 q 4 2 8 0`,
        class: "anatomy-body-detail",
      })
    );
  } else {
    g.appendChild(
      el("path", {
        d: `M ${cx - 14} 62 q 14 7 28 0`,
        class: "anatomy-body-detail",
      })
    );
  }
  return g;
}

function buildBoneParts(): PartSpec[] {
  const A = 140;
  const P = 420;
  const parts: Record<string, SVGElement[]> = {};
  const add = (id: string, ...nodes: SVGElement[]) => {
    if (!parts[id]) parts[id] = [];
    parts[id].push(...nodes);
  };

  // 1. Cranium (Ant + Post with cranial sutures, eye orbits, and nasal aperture)
  add(
    "cranium",
    el("path", {
      d: `M ${A} 29 C ${A + 15.5} 29 ${A + 19} 40 ${A + 17.5} 52.5 L ${A + 12} 55 C ${A + 6} 50 ${A - 6} 50 ${A - 12} 55 L ${A - 17.5} 52.5 C ${A - 19} 40 ${A - 15.5} 29 ${A} 29 Z`,
    }),
    // Brow arch + coronal suture + orbits + nasal cavity
    detailPath(`M ${A - 13} 40 C ${A - 5} 37 ${A + 5} 37 ${A + 13} 40`),
    detailPath(`M ${A} 29.5 L ${A} 38`),
    ...symEllipse(A, 6.6, 48, 4.1, 3.6, 0, {
      class: "anatomy-bone-cavity",
      "pointer-events": "none",
    }),
    detailPath(`M ${A} 50 L ${A + 2.4} 55.5 L ${A - 2.4} 55.5 Z`, "anatomy-bone-cavity"),
    // Posterior cranium + lambdoid suture
    el("path", {
      d: `M ${P} 29 C ${P + 16.5} 29 ${P + 19} 44 ${P + 16.5} 59.5 C ${P + 12.5} 69 ${P + 6} 73 ${P} 73 C ${P - 6} 73 ${P - 12.5} 69 ${P - 16.5} 59.5 C ${P - 19} 44 ${P - 16.5} 29 ${P} 29 Z`,
    }),
    detailPath(`M ${P} 29.5 L ${P} 49 M ${P - 13} 60 L ${P} 49 L ${P + 13} 60`)
  );

  // 2. Zygomatic (cheekbone arches with contour crease)
  add(
    "zygomatic",
    ...symPath(A, (_, x) => `M ${x(7)} 52 L ${x(15.5)} 50.5 L ${x(16)} 59 L ${x(8.5)} 60.5 Z`),
    ...symDetail(A, (_, x) => `M ${x(9)} 56 L ${x(14.5)} 55`)
  );

  // 3. Maxilla (upper jaw with subtle tooth line)
  add(
    "maxilla",
    el("path", {
      d: `M ${A - 8.5} 55.5 L ${A - 2.5} 55.5 L ${A} 57 L ${A + 2.5} 55.5 L ${A + 8.5} 55.5 L ${A + 7.5} 65.5 L ${A - 7.5} 65.5 Z`,
    }),
    detailPath(`M ${A - 6.5} 63.5 H ${A + 6.5} M ${A - 3} 61.5 V 65 M ${A} 61.5 V 65 M ${A + 3} 61.5 V 65`)
  );

  // 4. Mandible (sculpted lower jaw + mental ridge + lower teeth)
  add(
    "mandible",
    el("path", {
      d: `M ${A - 13.5} 58.5 L ${A - 11.5} 71 C ${A - 7.5} 79.5 ${A + 7.5} 79.5 ${A + 11.5} 71 L ${A + 13.5} 58.5 L ${A + 9} 60 L ${A + 8} 68 C ${A + 4.5} 73.5 ${A - 4.5} 73.5 ${A - 8} 68 L ${A - 9} 60 Z`,
    }),
    detailPath(`M ${A - 6} 69.5 H ${A + 6} M ${A - 3} 75.5 Q ${A} 77 ${A + 3} 75.5`),
    ...symPath(P, (_, x) => `M ${x(12)} 64 L ${x(14.5)} 70 L ${x(8.5)} 75 L ${x(6)} 71 Z`)
  );

  // 5-9. Vertebral column (winged transverse + spinous vertebral profiles!)
  const cervSegs: SVGElement[] = [];
  for (let i = 0; i < 5; i++) {
    const y = 74.5 + i * 5.6;
    cervSegs.push(
      el("path", {
        d: `M ${P - 6} ${y} L ${P + 6} ${y} L ${P + 4.5} ${y + 4.4} L ${P - 4.5} ${y + 4.4} Z`,
      }),
      detailPath(`M ${P} ${y + 0.8} V ${y + 3.6}`)
    );
  }
  add("cervical", ...cervSegs);

  const thorSegs: SVGElement[] = [];
  for (let i = 0; i < 8; i++) {
    const y = 104.5 + i * 8;
    thorSegs.push(
      el("path", {
        d: `M ${P - 7} ${y} Q ${P} ${y - 1.2} ${P + 7} ${y} L ${P + 6} ${y + 6.4} Q ${P} ${y + 7.4} ${P - 6} ${y + 6.4} Z`,
      }),
      detailPath(`M ${P} ${y + 1} V ${y + 5.6}`)
    );
  }
  add("thoracic", ...thorSegs);

  const lumbSegs: SVGElement[] = [];
  for (let i = 0; i < 5; i++) {
    const y = 170.5 + i * 7.8;
    lumbSegs.push(
      el("path", {
        d: `M ${P - 8.5} ${y} Q ${P} ${y - 1} ${P + 8.5} ${y} L ${P + 7.5} ${y + 6.2} Q ${P} ${y + 7} ${P - 7.5} ${y + 6.2} Z`,
      }),
      detailPath(`M ${P - 4} ${y + 3.1} H ${P + 4}`)
    );
  }
  add("lumbar", ...lumbSegs);

  // Sacrum with sacral foramina pairs
  add(
    "sacrum",
    el("path", {
      d: `M ${P - 12} 211 C ${P - 6} 213 ${P + 6} 213 ${P + 12} 211 L ${P + 7} 233 L ${P - 7} 233 Z`,
    }),
    detailPath(`M ${P} 213 V 231`),
    ...symEllipse(P, 4.2, 219, 1.3, 1.3, 0, { class: "anatomy-bone-cavity", "pointer-events": "none" }),
    ...symEllipse(P, 3.3, 226, 1.2, 1.2, 0, { class: "anatomy-bone-cavity", "pointer-events": "none" })
  );

  // Coccyx tailbone segments
  add(
    "coccyx",
    el("path", {
      d: `M ${P - 4.8} 235 L ${P + 4.8} 235 L ${P + 2} 245 L ${P} 249 L ${P - 2} 245 Z`,
    }),
    detailPath(`M ${P - 3.2} 239 H ${P + 3.2} M ${P - 2} 243 H ${P + 2}`)
  );

  // 10. Sternum (manubrium jugular notch + gladiolous + xiphoid tip)
  add(
    "sternum",
    el("path", {
      d: `M ${A - 7} 109 Q ${A} 112 ${A + 7} 109 L ${A + 5} 121 L ${A + 4.4} 152 L ${A} 164 L ${A - 4.4} 152 L ${A - 5} 121 Z`,
    }),
    detailPath(`M ${A - 4.8} 121 H ${A + 4.8} M ${A - 3.8} 152 H ${A + 3.8}`)
  );

  // 11. Ribs (Ant + Post curved rib arches with costal cartilage markings)
  const ribShapes: SVGElement[] = [];
  for (const cx of [A, P]) {
    for (let i = 0; i < 6; i++) {
      const y = 114.5 + i * 9.4;
      const w = 22.5 + (i < 4 ? i * 2.5 : (5 - i) * 3.1);
      const innerStart = cx === A ? 5 : 7.2;
      ribShapes.push(
        ...symPath(cx, (_, x) =>
          `M ${x(innerStart)} ${y} C ${x(w * 0.72)} ${y - 2.2} ${x(w)} ${y + 3.2} ${x(w - 2)} ${y + 7.2} C ${x(w * 0.65)} ${y + 5.2} ${x(innerStart + 2)} ${y + 5.2} ${x(innerStart)} ${y + 4.5} Z`
        )
      );
      if (cx === A) {
        ribShapes.push(
          ...symDetail(cx, (_, x) => `M ${x(11)} ${y + 0.8} L ${x(12.2)} ${y + 4.8}`)
        );
      }
    }
  }
  add("ribs", ...ribShapes);

  // 12. Clavicle (S-curved collarbones with sternal & acromial bulbs)
  add(
    "clavicle",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(5.5)} 108.5 C ${x(16)} 103.5 ${x(28)} 103.5 ${x(41.5)} 106.5 C ${x(43.5)} 107.5 ${x(43.5)} 112 ${x(40.5)} 112.5 C ${x(27)} 109 ${x(16)} 110 ${x(5.5)} 114.5 Z`
    )
  );

  // 13. Scapula (Posterior winged shoulder blades with scapular spine ridge!)
  add(
    "scapula",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(14.5)} 112.5 L ${x(39.5)} 112.5 L ${x(41)} 118 L ${x(34)} 142 L ${x(18.5)} 150 Z`
    ),
    ...symDetail(P, (_, x) => `M ${x(15.5)} 122 L ${x(38.5)} 115.5`)
  );

  // 14. Ilium (Ant + Post sculpted iliac wings with crest contour)
  for (const cx of [A, P]) {
    add(
      "ilium",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(9)} 214 C ${x(18.5)} 202 ${x(34.5)} 205 ${x(35)} 222 C ${x(33.5)} 234.5 ${x(23.5)} 239 ${x(13)} 234 Z`
      ),
      ...symDetail(cx, (_, x) => `M ${x(14)} 213 C ${x(22)} 208 ${x(30)} 212 ${x(30.5)} 223`)
    );
  }

  // 15. Ischium (Posterior sitting loop with obturator foramen window!)
  add(
    "ischium",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(11)} 234 L ${x(25)} 237 C ${x(27)} 249 ${x(19)} 254 ${x(8.5)} 250.5 L ${x(6)} 242 Z`
    ),
    ...symEllipse(P, 16, 244, 3.6, 3.1, -12, {
      class: "anatomy-bone-cavity",
      "pointer-events": "none",
    })
  );

  // 16. Pubis (Anterior arch + symphysis line + obturator recesses)
  add(
    "pubis",
    el("path", {
      d: `M ${A - 16.5} 233 L ${A - 6} 235 L ${A} 239 L ${A + 6} 235 L ${A + 16.5} 233 L ${A + 18.5} 244.5 L ${A + 5} 248.5 L ${A - 5} 248.5 L ${A - 18.5} 244.5 Z`,
    }),
    detailPath(`M ${A} 239 V 248`),
    ...symEllipse(A, 11.5, 242, 3.2, 2.3, 0, {
      class: "anatomy-bone-cavity",
      "pointer-events": "none",
    })
  );

  // 17. Humerus (ball head + shaft + elbow trochlea condyles)
  for (const cx of [A, P]) {
    add(
      "humerus",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(39.5)} 115.5 C ${x(45.5)} 112.5 ${x(50)} 117.5 ${x(48)} 124 L ${x(57.5)} 169 C ${x(59.5)} 172 ${x(58)} 175 ${x(54)} 175.5 C ${x(50)} 175.5 ${x(49)} 172 ${x(50.5)} 169 L ${x(40.5)} 125 Z`
      ),
      ...symDetail(cx, (_, x) => `M ${x(43.5)} 124 L ${x(53.5)} 168`)
    );
  }

  // 18. Radius (lateral thumb-side bone with widened distal styloid end)
  for (const cx of [A, P]) {
    add(
      "radius",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(56.5)} 176.5 C ${x(59.5)} 175.5 ${x(62)} 177.5 ${x(61.5)} 180 L ${x(71.5)} 221 C ${x(72.5)} 223.5 ${x(70)} 225 ${x(66.5)} 224.5 L ${x(56.5)} 180 Z`
      )
    );
  }

  // 19. Ulna (medial pinky-side bone with olecranon elbow hook!)
  for (const cx of [A, P]) {
    add(
      "ulna",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(49.5)} 174.5 C ${x(53)} 173.5 ${x(55.5)} 176 ${x(55)} 179.5 L ${x(64.5)} 223.5 C ${x(64.5)} 225.5 ${x(61.5)} 226 ${x(60)} 224 L ${x(49.5)} 178.5 Z`
      )
    );
  }

  // 20. Carpals (distinct pebble cluster)
  for (const cx of [A, P]) {
    add(
      "carpals",
      ...symPath(cx, (_, x) => `M ${x(60)} 225.5 L ${x(71.5)} 224.5 L ${x(72.5)} 233.5 L ${x(61)} 234.5 Z`),
      ...symDetail(cx, (_, x) => `M ${x(61.5)} 229.5 L ${x(71)} 229 M ${x(66)} 225.5 L ${x(66.8)} 233.5`)
    );
  }

  // 21. Metacarpals (distinct 4-ray palm rays + thumb ray)
  for (const cx of [A, P]) {
    add(
      "metacarpals",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(61.2)} 234.5 L ${x(73.2)} 233.5 L ${x(76.5)} 245.5 L ${x(62.2)} 246.5 Z`
      ),
      ...symDetail(
        cx,
        (_, x) =>
          `M ${x(64.5)} 235 L ${x(65.8)} 245.5 M ${x(67.8)} 234.8 L ${x(69.5)} 245.2 M ${x(70.8)} 234.2 L ${x(73)} 245`
      )
    );
  }

  // 22. Hand Phalanges (articulated finger rays!)
  for (const cx of [A, P]) {
    add(
      "hand_phalanges",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(62)} 246.5 L ${x(77)} 245.5 L ${x(78.5)} 257.5 L ${x(74)} 260 L ${x(69)} 260.5 L ${x(64)} 257.5 Z`
      ),
      ...symDetail(
        cx,
        (_, x) =>
          `M ${x(65.5)} 246.8 L ${x(66.5)} 258 M ${x(69)} 246.5 L ${x(70)} 259.5 M ${x(72.5)} 246 L ${x(74)} 258.5 M ${x(63.2)} 252.5 L ${x(76.8)} 251.5`
      )
    );
  }

  // 23. Femur (unmistakable femoral head ball, angled femoral neck, greater trochanter, shaft, and twin knee condyles!)
  for (const cx of [A, P]) {
    add(
      "femur",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(13.5)} 238 C ${x(13.5)} 232.5 ${x(19)} 231 ${x(22.5)} 234.5 L ${x(25)} 232.5 C ${x(28.5)} 233 ${x(30.5)} 239 ${x(28)} 246 L ${x(25.2)} 307 C ${x(26.8)} 310 ${x(25.5)} 314 ${x(21.5)} 314 C ${x(19.5)} 314 ${x(19.5)} 312.5 ${x(18.5)} 314 C ${x(15)} 314 ${x(14)} 310 ${x(15.5)} 307 L ${x(19)} 245.5 L ${x(14.5)} 241.5 Z`
      ),
      ...symDetail(cx, (_, x) => `M ${x(23.5)} 246 L ${x(20.5)} 305`)
    );
  }

  // 24. Patella (shield-shaped kneecap with ridge)
  add(
    "patella",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(15.5)} 314 C ${x(17.5)} 310.5 ${x(23.5)} 310.5 ${x(25)} 314.5 C ${x(25.5)} 319 ${x(22)} 323 ${x(20)} 323.5 C ${x(17.5)} 323 ${x(14.8)} 318.5 ${x(15.5)} 314 Z`
    ),
    ...symDetail(A, (_, x) => `M ${x(20)} 313 V 321`)
  );

  // 25. Tibia (flared tibial plateau + thick shin ridge + medial malleolus)
  for (const cx of [A, P]) {
    add(
      "tibia",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(12.5)} 324.5 C ${x(16)} 322.5 ${x(20.5)} 322.5 ${x(23)} 324.5 L ${x(21)} 330 L ${x(19.5)} 391 C ${x(20.5)} 394 ${x(18)} 396.5 ${x(14.5)} 396 C ${x(11.8)} 395.5 ${x(12)} 392.5 ${x(13)} 390 L ${x(14)} 330 Z`
      ),
      ...symDetail(cx, (_, x) => `M ${x(17)} 329 L ${x(16.2)} 389`)
    );
  }

  // 26. Fibula (slender lateral strut with malleolus tip)
  for (const cx of [A, P]) {
    add(
      "fibula",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(23.2)} 327.5 C ${x(26.5)} 326.5 ${x(28.2)} 329 ${x(27)} 332 L ${x(25)} 393 C ${x(26)} 396 ${x(23.5)} 397.5 ${x(21.5)} 396.5 C ${x(20.5)} 395 ${x(21.5)} 392.5 ${x(22)} 391 L ${x(23.8)} 331 Z`
      )
    );
  }

  // 27. Tarsals (ankle mosaic bones)
  for (const cx of [A, P]) {
    add(
      "tarsals",
      ...symPath(cx, (_, x) => `M ${x(12)} 396 L ${x(25.5)} 396 L ${x(27.5)} 406.5 L ${x(11)} 406.5 Z`),
      ...symDetail(cx, (_, x) => `M ${x(12.5)} 401.5 L ${x(26)} 401 M ${x(18.5)} 396.5 V 406`)
    );
  }

  // 28. Calcaneus (rounded posterior heel block)
  add(
    "calcaneus",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(11)} 402.5 L ${x(25.5)} 402.5 C ${x(27)} 410 ${x(26)} 417 ${x(19)} 418 C ${x(12.5)} 418 ${x(10.5)} 411 ${x(11)} 402.5 Z`
    )
  );

  // 29. Metatarsals (5 forefoot rays)
  for (const cx of [A, P]) {
    add(
      "metatarsals",
      ...symPath(cx, (_, x) => `M ${x(11)} 407 L ${x(28.5)} 407 L ${x(31.5)} 416 L ${x(11)} 416 Z`),
      ...symDetail(
        cx,
        (_, x) =>
          `M ${x(15)} 407.5 L ${x(15.8)} 415.5 M ${x(19.2)} 407.5 L ${x(20.5)} 415.5 M ${x(23.5)} 407.5 L ${x(25.5)} 415.5`
      )
    );
  }

  // 30. Foot Phalanges (toe rays)
  for (const cx of [A, P]) {
    add(
      "foot_phalanges",
      ...symPath(
        cx,
        (_, x) =>
          `M ${x(11)} 416 L ${x(32)} 416 L ${x(33.5)} 423 C ${x(26)} 425.5 ${x(15)} 425.5 ${x(12)} 423 Z`
      ),
      ...symDetail(
        cx,
        (_, x) =>
          `M ${x(16)} 416.5 L ${x(16.5)} 424 M ${x(21)} 416.5 L ${x(21.5)} 424 M ${x(26)} 416.5 L ${x(27)} 423.5`
      )
    );
  }

  return Object.entries(parts).map(([id, shapes]) => ({ id, shapes }));
}

function buildMuscleParts(): PartSpec[] {
  const A = 140;
  const P = 420;
  const ordered: PartSpec[] = [];
  const push = (id: string, ...shapes: SVGElement[]) => {
    ordered.push({ id, shapes });
  };

  // ── Head & Neck ──
  push(
    "frontalis",
    el("path", {
      d: `M ${A - 12.5} 33 C ${A - 6} 29.5 ${A + 6} 29.5 ${A + 12.5} 33 L ${A + 11.5} 45 C ${A + 4} 43 ${A - 4} 43 ${A - 11.5} 45 Z`,
    }),
    detailPath(
      `M ${A - 9} 36.5 Q ${A} 35 ${A + 9} 36.5 M ${A - 10} 40 Q ${A} 38.5 ${A + 10} 40 M ${A} 31 V 43`,
      "anatomy-striation"
    )
  );
  push(
    "temporalis",
    ...symEllipse(A, 15, 47, 3.8, 7.6, -10),
    ...symEllipse(P, 15, 47, 3.6, 7.2, 10),
    ...symDetail(A, (_, x) => `M ${x(14.5)} 41 L ${x(15.5)} 53`, "anatomy-striation")
  );
  push(
    "masseter",
    ...symPath(A, (_, x) => `M ${x(8.5)} 56 L ${x(15)} 56 L ${x(14)} 68.5 L ${x(7)} 69 Z`),
    ...symDetail(
      A,
      (_, x) => `M ${x(10)} 57 L ${x(9)} 67 M ${x(12.5)} 57 L ${x(11.8)} 67`,
      "anatomy-striation"
    )
  );
  push(
    "sternocleidomastoid",
    ...symPath(A, (_, x) => `M ${x(9.5)} 73 L ${x(12.5)} 75 L ${x(5)} 104 L ${x(1.5)} 103 Z`),
    ...symDetail(A, (_, x) => `M ${x(10.5)} 76 L ${x(3.5)} 101`, "anatomy-striation")
  );

  // ── Back broad layer -> scapular muscles ──
  push(
    "latissimus_dorsi",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(7)} 148 L ${x(34)} 137 L ${x(28.5)} 178 C ${x(22)} 195 ${x(12)} 201 ${x(7.5)} 203 Z`
    ),
    ...symDetail(
      P,
      (_, x) =>
        `M ${x(31)} 142 L ${x(12)} 174 M ${x(29)} 154 L ${x(11)} 186 M ${x(27)} 166 L ${x(10)} 196`,
      "anatomy-striation"
    ),
    // Thoracolumbar fascia tendon diamond
    detailPath(
      `M ${P} 170 L ${P + 9} 195 L ${P} 214 L ${P - 9} 195 Z`,
      "anatomy-tendon"
    )
  );
  push(
    "erector_spinae",
    ...symPath(P, (_, x) => `M ${x(2)} 153 L ${x(8.2)} 153 L ${x(9)} 209 L ${x(2)} 209 Z`),
    ...symDetail(P, (_, x) => `M ${x(5)} 156 V 206`, "anatomy-striation")
  );
  push(
    "trapezius",
    ...symPath(A, (_, x) => `M ${x(8)} 88 L ${x(31)} 101 L ${x(10)} 105 Z`),
    el("path", {
      d: `M ${P - 7} 75.5 L ${P + 7} 75.5 L ${P + 13} 98 L ${P + 33.5} 105 L ${P + 11.5} 118 L ${P + 4.5} 152 L ${P - 4.5} 152 L ${P - 11.5} 118 L ${P - 33.5} 105 L ${P - 13} 98 Z`,
    }),
    ...symDetail(
      P,
      (_, x) => `M ${x(2)} 82 L ${x(26)} 105 M ${x(2)} 98 L ${x(19)} 110 M ${x(2)} 116 L ${x(8)} 138`,
      "anatomy-striation"
    )
  );
  push(
    "rhomboids",
    ...symPath(P, (_, x) => `M ${x(5)} 115 L ${x(17.5)} 120 L ${x(17.5)} 141.5 L ${x(5)} 136 Z`),
    ...symDetail(
      P,
      (_, x) => `M ${x(6)} 121 L ${x(16.5)} 125 M ${x(6)} 129 L ${x(16.5)} 134`,
      "anatomy-striation"
    )
  );
  push(
    "infraspinatus",
    ...symPath(P, (_, x) => `M ${x(19)} 116.5 L ${x(35.5)} 116 L ${x(31.5)} 134 L ${x(19)} 132 Z`),
    ...symDetail(
      P,
      (_, x) => `M ${x(20)} 121 L ${x(33.5)} 120 M ${x(20)} 127 L ${x(31)} 127`,
      "anatomy-striation"
    )
  );
  push(
    "teres_major",
    ...symPath(P, (_, x) => `M ${x(20)} 134 L ${x(36.5)} 128 L ${x(37.5)} 138 L ${x(21)} 144.5 Z`),
    ...symDetail(P, (_, x) => `M ${x(22)} 139 L ${x(35)} 133`, "anatomy-striation")
  );

  // ── Anterior Chest, Ribs & Core ──
  push(
    "pectoralis_major",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(2)} 108 C ${x(14)} 106 ${x(29.5)} 110 ${x(37.5)} 120 L ${x(33.5)} 140 C ${x(20)} 144.5 ${x(8)} 142 ${x(2)} 136 Z`
    ),
    ...symDetail(
      A,
      (_, x) =>
        `M ${x(4)} 113 L ${x(35)} 121 M ${x(4)} 121 L ${x(34)} 124 M ${x(4)} 129 L ${x(32)} 128 M ${x(4)} 135 L ${x(31)} 134`,
      "anatomy-striation"
    )
  );
  push(
    "serratus_anterior",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(28)} 142 L ${x(37.5)} 138 L ${x(35)} 164 L ${x(24)} 160 L ${x(29)} 154 L ${x(24)} 150 Z`
    ),
    ...symDetail(
      A,
      (_, x) => `M ${x(27)} 146 L ${x(36)} 144 M ${x(26)} 154 L ${x(35)} 152`,
      "anatomy-striation"
    )
  );
  push(
    "rectus_abdominis",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(1.6)} 143 L ${x(12.2)} 143 L ${x(11.2)} 214 L ${x(1.6)} 218 Z`
    ),
    // Tendinous intersections (classic sculpted abs + linea alba center line!)
    ...symDetail(
      A,
      (_, x) =>
        `M ${x(2)} 160 H ${x(11.6)} M ${x(2)} 178 H ${x(11.4)} M ${x(2)} 196 H ${x(11)}`,
      "anatomy-tendon"
    ),
    detailPath(`M ${A} 142 V 218`, "anatomy-tendon")
  );
  push(
    "external_oblique",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(14)} 160 L ${x(29.5)} 164 C ${x(31.5)} 184 ${x(33.5)} 200 ${x(31.5)} 214 L ${x(14)} 208 Z`
    ),
    ...symDetail(
      A,
      (_, x) =>
        `M ${x(28)} 169 L ${x(16)} 177 M ${x(29)} 182 L ${x(16)} 190 M ${x(30)} 195 L ${x(16)} 202`,
      "anatomy-striation"
    )
  );

  // ── Shoulders & Arms ──
  push(
    "deltoid",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(32)} 103 C ${x(44.5)} 103 ${x(53.5)} 112 ${x(51.5)} 127 L ${x(42)} 138.5 L ${x(37)} 122 Z`
    ),
    ...symDetail(
      A,
      (_, x) => `M ${x(38)} 107 L ${x(42.5)} 134 M ${x(45)} 110 L ${x(44)} 134`,
      "anatomy-striation"
    ),
    ...symPath(
      P,
      (_, x) =>
        `M ${x(33)} 104 C ${x(45.5)} 104 ${x(53.5)} 113 ${x(51.5)} 127 L ${x(41)} 137.5 L ${x(36)} 122 Z`
    ),
    ...symDetail(
      P,
      (_, x) => `M ${x(39)} 108 L ${x(42)} 133 M ${x(46)} 111 L ${x(43)} 133`,
      "anatomy-striation"
    )
  );
  push(
    "brachialis",
    ...symEllipse(A, 50.5, 160, 4.4, 12.2, -12),
    ...symDetail(A, (_, x) => `M ${x(48.5)} 152 L ${x(52.5)} 168`, "anatomy-striation")
  );
  push(
    "biceps_brachii",
    ...symEllipse(A, 48, 150, 6, 18.2, -14),
    ...symDetail(A, (_, x) => `M ${x(45)} 136 L ${x(51)} 164 M ${x(47.5)} 136 L ${x(52.5)} 160`, "anatomy-striation")
  );
  push(
    "triceps_brachii",
    ...symEllipse(P, 49, 152, 6.4, 20.2, -14),
    ...symDetail(
      P,
      (_, x) => `M ${x(46)} 136 L ${x(51)} 166 M ${x(49)} 141 L ${x(53)} 164`,
      "anatomy-striation"
    )
  );

  push(
    "brachioradialis",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(55)} 169 L ${x(62.5)} 172 L ${x(67.5)} 205 L ${x(61)} 205 Z`
    ),
    ...symDetail(A, (_, x) => `M ${x(58.5)} 173 L ${x(64)} 202`, "anatomy-striation")
  );
  push(
    "wrist_flexors",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(51)} 174 L ${x(57.5)} 174 L ${x(63.5)} 222 L ${x(57)} 221 Z`
    ),
    ...symDetail(A, (_, x) => `M ${x(54)} 177 L ${x(60)} 218`, "anatomy-striation")
  );
  push(
    "wrist_extensors",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(51)} 174 L ${x(60.5)} 174 L ${x(69.5)} 222 L ${x(60)} 222 Z`
    ),
    ...symDetail(P, (_, x) => `M ${x(55)} 177 L ${x(64)} 218`, "anatomy-striation")
  );

  // ── Glutes & Legs ──
  push(
    "gluteus_medius",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(13)} 205.5 C ${x(26.5)} 203.5 ${x(36.5)} 210 ${x(37.5)} 222 L ${x(24)} 224 L ${x(11)} 216 Z`
    ),
    ...symDetail(P, (_, x) => `M ${x(18)} 208 L ${x(30)} 220`, "anatomy-striation")
  );
  push(
    "gluteus_maximus",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(2)} 216 C ${x(16)} 215 ${x(32.5)} 220 ${x(35.5)} 234 C ${x(35.5)} 250.5 ${x(20)} 256.5 ${x(3)} 250 Z`
    ),
    ...symDetail(
      P,
      (_, x) => `M ${x(6)} 222 L ${x(32)} 232 M ${x(6)} 232 L ${x(32)} 241 M ${x(6)} 241 L ${x(27)} 248`,
      "anatomy-striation"
    )
  );

  push(
    "adductors",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(4)} 244 L ${x(15.5)} 248 L ${x(13.5)} 296 L ${x(5)} 280 Z`
    ),
    ...symDetail(A, (_, x) => `M ${x(6)} 254 L ${x(13)} 274 M ${x(6)} 266 L ${x(12.5)} 286`, "anatomy-striation")
  );
  push(
    "quadriceps",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(16)} 240 C ${x(26.5)} 236 ${x(36.5)} 244 ${x(35.5)} 268 L ${x(30.5)} 310 L ${x(13)} 308 L ${x(15)} 264 Z`
    ),
    // Distinct rectus femoris feathering + vastus medialis/lateralis cleavage!
    ...symDetail(
      A,
      (_, x) =>
        `M ${x(25)} 243 L ${x(21)} 302 M ${x(29.5)} 249 L ${x(27)} 302 M ${x(19)} 262 L ${x(16.5)} 304`,
      "anatomy-striation"
    ),
    ...symDetail(A, (_, x) => `M ${x(20)} 304 L ${x(21)} 316`, "anatomy-tendon")
  );
  push(
    "sartorius",
    ...symPath(
      A,
      (_, x) =>
        `M ${x(30)} 232 L ${x(34.5)} 234 L ${x(15)} 312 L ${x(10)} 310 Z`
    ),
    ...symDetail(A, (_, x) => `M ${x(32)} 235 L ${x(12.5)} 310`, "anatomy-striation")
  );

  push(
    "hamstrings",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(10)} 254 L ${x(31.5)} 254 L ${x(28.5)} 314 L ${x(11)} 314 Z`
    ),
    ...symDetail(
      P,
      (_, x) => `M ${x(20)} 257 V 310 M ${x(15)} 260 L ${x(14.5)} 308 M ${x(26)} 260 L ${x(24.5)} 308`,
      "anatomy-striation"
    )
  );

  push(
    "tibialis_anterior",
    ...symEllipse(A, 22, 355, 5, 25.5, 3),
    ...symDetail(A, (_, x) => `M ${x(21.5)} 334 L ${x(22.5)} 376`, "anatomy-striation")
  );

  push(
    "soleus",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(12)} 348 L ${x(29.5)} 348 L ${x(24.5)} 392 L ${x(14)} 392 Z`
    ),
    ...symDetail(P, (_, x) => `M ${x(16)} 356 L ${x(17)} 386 M ${x(24)} 356 L ${x(22.5)} 386`, "anatomy-striation")
  );
  push(
    "gastrocnemius",
    ...symPath(
      P,
      (_, x) =>
        `M ${x(12)} 324 C ${x(21)} 322 ${x(30.5)} 330 ${x(29.5)} 348 C ${x(28)} 360 ${x(23)} 368 ${x(19)} 368 C ${x(15)} 368 ${x(11)} 358 ${x(11)} 344 Z`
    ),
    ...symDetail(P, (_, x) => `M ${x(20)} 328 V 363`, "anatomy-striation"),
    // Achilles tendon white band descending to heel!
    ...symDetail(P, (_, x) => `M ${x(18)} 365 L ${x(18.5)} 404 M ${x(21)} 365 L ${x(20.5)} 404`, "anatomy-tendon")
  );

  return ordered;
}

type FocusView = "both" | "ant" | "post";

export function buildAnatomySvgSlot(
  kind: AnatomyKind,
  opts: AnatomyDiagramOptions,
  onSwitchTo3d?: () => void
): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = `anatomy-diagram-wrap${opts.mini ? " is-mini" : ""}${
    opts.clickable ? " is-clickable" : ""
  }`;

  const uid = Math.random().toString(36).slice(2, 8);
  let focusView: FocusView = "both";

  const svg = document.createElementNS(SVG_NS, "svg") as SVGSVGElement;
  svg.setAttribute("viewBox", "0 0 560 440");
  svg.setAttribute(
    "class",
    `anatomy-svg anatomy-${kind}${opts.mini ? " is-mini" : ""}`
  );
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    kind === "bones"
      ? opts.lang === "ja"
        ? "人体骨格図（前面・後面）"
        : "Human skeletal system diagram (anterior and posterior)"
      : opts.lang === "ja"
        ? "人体筋肉図（前面・後面）"
        : "Human muscular system diagram (anterior and posterior)"
  );

  svg.appendChild(buildSvgDefs(uid, Boolean(opts.mini)));

  if (!opts.mini) {
    // Architectural grid plate backdrop
    svg.appendChild(
      el("rect", {
        x: 4,
        y: 4,
        width: 552,
        height: 432,
        rx: 12,
        fill: `url(#anatGrid_${uid})`,
        "pointer-events": "none",
      })
    );

    const divLine = el("line", {
      x1: 280,
      y1: 22,
      x2: 280,
      y2: 430,
      class: "anatomy-divider",
    });
    svg.appendChild(divLine);

    const lblAnt = el("text", { x: 140, y: 18, class: "anatomy-view-lbl" });
    lblAnt.textContent = opts.lang === "ja" ? "前面 · ANTERIOR" : "ANTERIOR · FRONT";
    const lblPost = el("text", { x: 420, y: 18, class: "anatomy-view-lbl" });
    lblPost.textContent = opts.lang === "ja" ? "後面 · POSTERIOR" : "POSTERIOR · BACK";
    svg.append(lblAnt, lblPost);

    // Optional clean focus view switcher (Both / Front / Back) + 3D switcher
    const ctrlBar = document.createElement("div");
    ctrlBar.className = "anatomy-view-ctrl";
    const seg = document.createElement("div");
    seg.className = "seg-bar seg-pill";

    const views: [FocusView, string][] = [
      ["both", opts.lang === "ja" ? "両面" : "Both Views"],
      ["ant", opts.lang === "ja" ? "前面拡大" : "Anterior"],
      ["post", opts.lang === "ja" ? "後面拡大" : "Posterior"],
    ];
    const btns: HTMLButtonElement[] = [];
    const applyFocus = (v: FocusView) => {
      focusView = v;
      if (v === "ant") svg.setAttribute("viewBox", "16 4 248 432");
      else if (v === "post") svg.setAttribute("viewBox", "296 4 248 432");
      else svg.setAttribute("viewBox", "0 0 560 440");
      svg.classList.toggle("is-zoomed", v !== "both");
      btns.forEach((b, idx) => {
        const active = views[idx][0] === focusView;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
    };

    for (const [v, lbl] of views) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${v === focusView ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(v === focusView));
      b.textContent = lbl;
      b.addEventListener("click", () => applyFocus(v));
      btns.push(b);
      seg.appendChild(b);
    }
    ctrlBar.appendChild(seg);
    if (onSwitchTo3d) {
      const btn3d = document.createElement("button");
      btn3d.type = "button";
      btn3d.className = "btn-secondary btn-sm";
      btn3d.textContent = t("anat3dMode", opts.lang);
      btn3d.addEventListener("click", onSwitchTo3d);
      ctrlBar.appendChild(btn3d);
    }
    wrap.appendChild(ctrlBar);
  }

  // Body silhouettes
  svg.appendChild(buildBodySilhouette(140, false));
  svg.appendChild(buildBodySilhouette(420, true));

  const dict = kind === "bones" ? BONE_BY_ID : MUSCLE_BY_ID;
  const specs = kind === "bones" ? buildBoneParts() : buildMuscleParts();
  const basePrefix = kind === "bones" ? "bone" : "muscle";

  let statusEl: HTMLDivElement | null = null;
  if (!opts.mini) {
    statusEl = document.createElement("div");
    statusEl.className = "anatomy-hover-bar";
  }

  const updateBarText = (hoverId: string | null) => {
    if (!statusEl) return;
    if (opts.hideLabelsInQuiz) {
      statusEl.textContent = hoverId
        ? opts.lang === "ja"
          ? "クリックして回答"
          : "Click to pick this structure"
        : opts.lang === "ja"
          ? "図の部位をクリックしてください"
          : "Click a structure on the diagram";
      return;
    }
    const activeId = hoverId || opts.selectedId || null;
    if (activeId && dict[activeId]) {
      const it = dict[activeId];
      statusEl.textContent =
        opts.lang === "ja"
          ? `${it.ja}（${it.name}）— ${it.commonJa}`
          : `${it.name} (${it.ja}) — ${it.commonEn}`;
    } else {
      statusEl.textContent =
        opts.lang === "ja"
          ? "部位にカーソルを合わせるかクリックすると名称が表示されます"
          : "Hover or click a structure to inspect";
    }
  };
  updateBarText(null);

  const partsLayer = el("g", opts.mini ? {} : { filter: `url(#anatShadow_${uid})` });

  for (const spec of specs) {
    const isLit = opts.litIds.has(spec.id);
    const isSelected = opts.selectedId === spec.id;
    const g = el("g", {
      "data-anatomy-id": spec.id,
      class: [
        "anatomy-part",
        isLit ? "is-lit" : "",
        !isLit && opts.dimNonLit ? "is-dim" : "",
        isSelected ? "is-selected" : "",
      ]
        .filter(Boolean)
        .join(" "),
      fill: `url(#${basePrefix}${isSelected ? "Sel" : isLit ? "Lit" : "Base"}_${uid})`,
    });

    if (opts.clickable) {
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      const item = dict[spec.id];
      if (!opts.hideLabelsInQuiz && item) {
        g.setAttribute("aria-label", opts.lang === "ja" ? item.ja : item.name);
      } else {
        g.setAttribute("aria-label", spec.id);
      }
      g.addEventListener("click", () => {
        opts.onClick?.(spec.id);
      });
      g.addEventListener("keydown", (e) => {
        if ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ") {
          e.preventDefault();
          opts.onClick?.(spec.id);
        }
      });
    }

    if (!opts.mini) {
      g.addEventListener("pointerenter", () => updateBarText(spec.id));
      g.addEventListener("pointerleave", () => updateBarText(null));
    }

    for (const sh of spec.shapes) g.appendChild(sh);
    partsLayer.appendChild(g);
  }

  svg.appendChild(partsLayer);
  wrap.appendChild(svg);
  if (statusEl) wrap.appendChild(statusEl);
  return wrap;
}

export function buildInteractiveAnatomyViewport(
  kind: AnatomyKind,
  initialOpts: AnatomyDiagramOptions
): AnatomyViewportHandle {
  const host = document.createElement("div");
  host.className = "anatomy-viewport-host";

  let curOpts: AnatomyDiagramOptions = { ...initialOpts };
  let active3d: Anatomy3dHandle | null = null;
  let webglAvailable = true;
  let destroyed = false;

  const renderMode = (mode: "3d" | "2d") => {
    if (destroyed) return;
    active3d?.destroy();
    active3d = null;
    host.replaceChildren();

    if (mode === "3d" && webglAvailable) {
      const handle = createAnatomy3dViewport(kind, {
        ...curOpts,
        onSwitchTo2d: () => {
          preferredAnatomyRenderMode = "2d";
          renderMode("2d");
        },
      });
      if (handle) {
        active3d = handle;
        host.appendChild(handle.el);
        return;
      }
      webglAvailable = false;
    }

    const svgSlot = buildAnatomySvgSlot(
      kind,
      curOpts,
      webglAvailable
        ? () => {
            preferredAnatomyRenderMode = "3d";
            renderMode("3d");
          }
        : undefined
    );
    host.appendChild(svgSlot);
  };

  renderMode(preferredAnatomyRenderMode);

  return {
    el: host,
    updateState(patch) {
      if (destroyed) return;
      curOpts = { ...curOpts, ...patch };
      if (active3d) {
        active3d.updateState(curOpts);
      } else {
        renderMode("2d");
      }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      active3d?.destroy();
      active3d = null;
      host.replaceChildren();
    },
  };
}

export function buildAnatomyDiagramSlot(
  kind: AnatomyKind,
  opts: AnatomyDiagramOptions
): HTMLDivElement {
  if (opts.mini) {
    return buildAnatomySvgSlot(kind, opts);
  }
  return buildInteractiveAnatomyViewport(kind, opts).el;
}
