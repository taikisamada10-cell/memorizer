import type { AnatomyKind } from "../types";

export type AnatomyPartRole = "bone" | "cartilage" | "muscle" | "tendon" | "context_muscle";

export interface AnatomyMeshResolution {
  id: string | null;
  role: AnatomyPartRole;
  splitMode?: "hip" | "sacrum";
}

const CRANIUM_NODES = new Set([
  "frontal-bone",
  "right-parietal-bone",
  "left-parietal-bone",
  "occipital-bone",
  "right-temporal-bone",
  "left-temporal-bone",
  "sphenoid-bone",
  "ethmoid-bone",
  "right-nasal-bone",
  "left-nasal-bone",
  "right-lacrimal-bone",
  "left-lacrimal-bone",
  "right-palatine-bone",
  "left-palatine-bone",
  "right-inferior-nasal-concha",
  "left-inferior-nasal-concha",
  "vomer",
  "hyoid-bone",
]);

const CARPAL_NAMES = new Set([
  "scaphoid",
  "lunate",
  "triquetral",
  "pisiform",
  "trapezium",
  "trapezoid",
  "capitate",
  "hamate",
]);

const TARSAL_NAMES = new Set([
  "talus",
  "navicular",
  "cuboid",
  "medial-cuneiform",
  "intermediate-cuneiform",
  "lateral-cuneiform",
]);

export function resolveSkeletonNodeName(rawName: string): AnatomyMeshResolution {
  const n = rawName.toLowerCase();

  if (n === "right-hip-bone" || n === "left-hip-bone") {
    return { id: "ilium", role: "bone", splitMode: "hip" };
  }
  if (n === "sacrum") {
    return { id: "sacrum", role: "bone", splitMode: "sacrum" };
  }
  if (CRANIUM_NODES.has(n)) {
    return { id: "cranium", role: "bone" };
  }
  if (n === "right-zygomatic-bone" || n === "left-zygomatic-bone") {
    return { id: "zygomatic", role: "bone" };
  }
  if (n === "right-maxilla" || n === "left-maxilla") {
    return { id: "maxilla", role: "bone" };
  }
  if (n === "mandible") {
    return { id: "mandible", role: "bone" };
  }
  if (
    n === "atlas-c1" ||
    n === "axis-c2" ||
    n.includes("cervical-vertebra") ||
    /^intervertebral-disc-c[2-7]-/.test(n)
  ) {
    return { id: "cervical", role: n.startsWith("intervertebral-disc") ? "cartilage" : "bone" };
  }
  if (n.includes("thoracic-vertebra") || /^intervertebral-disc-t\d+-/.test(n)) {
    return { id: "thoracic", role: n.startsWith("intervertebral-disc") ? "cartilage" : "bone" };
  }
  if (n.includes("lumbar-vertebra") || /^intervertebral-disc-l\d+-/.test(n)) {
    return { id: "lumbar", role: n.startsWith("intervertebral-disc") ? "cartilage" : "bone" };
  }
  if (n === "manubrium-of-sternum" || n === "body-of-sternum" || n === "xiphoid-process") {
    return { id: "sternum", role: "bone" };
  }
  if (n.endsWith("-rib")) {
    return { id: "ribs", role: "bone" };
  }
  if (n.includes("costal-cartilage")) {
    return { id: "ribs", role: "cartilage" };
  }
  if (n === "right-clavicle" || n === "left-clavicle") {
    return { id: "clavicle", role: "bone" };
  }
  if (n === "right-scapula" || n === "left-scapula") {
    return { id: "scapula", role: "bone" };
  }
  if (n === "right-humerus" || n === "left-humerus") {
    return { id: "humerus", role: "bone" };
  }
  if (n === "right-radius" || n === "left-radius") {
    return { id: "radius", role: "bone" };
  }
  if (n === "right-ulna" || n === "left-ulna") {
    return { id: "ulna", role: "bone" };
  }

  const strippedSide = n.replace(/^(right|left)-/, "");
  if (CARPAL_NAMES.has(strippedSide)) {
    return { id: "carpals", role: "bone" };
  }
  if (n.includes("metacarpal-bone")) {
    return { id: "metacarpals", role: "bone" };
  }
  if (n.includes("finger-") || n.includes("thumb-")) {
    return { id: "hand_phalanges", role: "bone" };
  }
  if (n === "right-femur" || n === "left-femur") {
    return { id: "femur", role: "bone" };
  }
  if (n === "right-patella" || n === "left-patella") {
    return { id: "patella", role: "bone" };
  }
  if (n === "right-tibia" || n === "left-tibia") {
    return { id: "tibia", role: "bone" };
  }
  if (n === "right-fibula" || n === "left-fibula") {
    return { id: "fibula", role: "bone" };
  }
  if (strippedSide === "calcaneus") {
    return { id: "calcaneus", role: "bone" };
  }
  if (TARSAL_NAMES.has(strippedSide)) {
    return { id: "tarsals", role: "bone" };
  }
  if (n.includes("metatarsal-bone")) {
    return { id: "metatarsals", role: "bone" };
  }
  if (n.includes("-toe-") || n.includes("sesamoid-bones-of-the-foot")) {
    return { id: "foot_phalanges", role: "bone" };
  }

  return { id: null, role: "bone" };
}

const MUSCLE_NODE_TO_ID: Record<string, string> = {
  frontalis: "frontalis",
  temporalis: "temporalis",
  temporoparietalis: "temporalis",
  masseter: "masseter",
  sternocleidomastoid: "sternocleidomastoid",
  "pectoralis-major": "pectoralis_major",
  "serratus-anterior": "serratus_anterior",
  "rectus-abdominis": "rectus_abdominis",
  "external-oblique": "external_oblique",
  trapezius: "trapezius",
  "latissimus-dorsi": "latissimus_dorsi",
  "rhomboid-major": "rhomboids",
  "rhomboid-minor": "rhomboids",
  iliocostalis: "erector_spinae",
  longissimus: "erector_spinae",
  spinalis: "erector_spinae",
  deltoid: "deltoid",
  infraspinatus: "infraspinatus",
  "teres-major": "teres_major",
  "biceps-brachii": "biceps_brachii",
  brachialis: "brachialis",
  "triceps-brachii": "triceps_brachii",
  brachioradialis: "brachioradialis",
  "flexor-carpi-radialis": "wrist_flexors",
  "palmaris-longus": "wrist_flexors",
  "flexor-carpi-ulnaris": "wrist_flexors",
  "flexor-digitorum-superficialis": "wrist_flexors",
  "flexor-digitorum-profundus": "wrist_flexors",
  "extensor-carpi-radialis-longus": "wrist_extensors",
  "extensor-carpi-radialis-brevis": "wrist_extensors",
  "extensor-digitorum": "wrist_extensors",
  "extensor-digiti-minimi": "wrist_extensors",
  "extensor-carpi-ulnaris": "wrist_extensors",
  "gluteus-maximus": "gluteus_maximus",
  "gluteus-medius": "gluteus_medius",
  "rectus-femoris": "quadriceps",
  "vastus-lateralis": "quadriceps",
  "vastus-medialis": "quadriceps",
  "vastus-intermedius": "quadriceps",
  sartorius: "sartorius",
  "adductor-longus": "adductors",
  "adductor-brevis": "adductors",
  "adductor-magnus": "adductors",
  "adductor-minimus": "adductors",
  pectineus: "adductors",
  gracilis: "adductors",
  "biceps-femoris": "hamstrings",
  semitendinosus: "hamstrings",
  semimembranosus: "hamstrings",
  "tibialis-anterior": "tibialis_anterior",
  gastrocnemius: "gastrocnemius",
  soleus: "soleus",
};

const TENDON_NODES = new Set([
  "epicranial-aponeurosis",
  "linea-alba",
  "calcaneal-tendon",
  "tensor-fasciae-latae",
]);

export function resolveMuscleNodeName(rawName: string): AnatomyMeshResolution {
  const n = rawName.toLowerCase();
  const mapped = MUSCLE_NODE_TO_ID[n];
  if (mapped) {
    return { id: mapped, role: "muscle" };
  }
  if (TENDON_NODES.has(n)) {
    return { id: null, role: "tendon" };
  }
  return { id: null, role: "context_muscle" };
}

export function resolveNodeName(kind: AnatomyKind, rawName: string): AnatomyMeshResolution {
  return kind === "bones" ? resolveSkeletonNodeName(rawName) : resolveMuscleNodeName(rawName);
}

/**
 * Determine optimal default camera facing side for focused structures so quiz targets
 * (e.g. scapula, trapezius, calves) always open facing the viewer.
 */
export function preferredSideForIds(kind: AnatomyKind, litIds: Set<string>): "anterior" | "posterior" {
  if (litIds.size === 0) return "anterior";
  const posteriorBones = new Set([
    "cervical",
    "thoracic",
    "lumbar",
    "sacrum",
    "coccyx",
    "scapula",
    "ischium",
    "calcaneus",
  ]);
  const posteriorMuscles = new Set([
    "trapezius",
    "latissimus_dorsi",
    "rhomboids",
    "erector_spinae",
    "infraspinatus",
    "teres_major",
    "triceps_brachii",
    "wrist_extensors",
    "gluteus_maximus",
    "gluteus_medius",
    "hamstrings",
    "gastrocnemius",
    "soleus",
  ]);
  const check = kind === "bones" ? posteriorBones : posteriorMuscles;
  let backCount = 0;
  for (const id of litIds) {
    if (check.has(id)) backCount++;
  }
  return backCount > litIds.size / 2 ? "posterior" : "anterior";
}
