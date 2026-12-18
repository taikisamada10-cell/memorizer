import {
  MUSCLE_BY_ID,
  MUSCLE_ITEMS,
  MUSCLE_LESSONS,
  MUSCLE_REGIONS,
  getMuscleLessonsForRegion,
} from "../data/muscles";
import type { MascotGuide } from "../mascot";
import {
  getMusclesLearn,
  getMusclesStats,
  saveMusclesLearn,
  saveMusclesStats,
} from "../storage";
import type { Lang } from "../types";
import { AnatomyCourseController } from "./anatomyModeBase";

export class MusclesController extends AnatomyCourseController {
  constructor(root: HTMLElement, getLang: () => Lang, mascot: MascotGuide) {
    super(root, getLang, mascot, {
      kind: "muscles",
      items: MUSCLE_ITEMS,
      itemById: MUSCLE_BY_ID,
      regions: MUSCLE_REGIONS,
      lessons: MUSCLE_LESSONS,
      getLessonsForRegion: getMuscleLessonsForRegion,
      titleKey: "musclesTitle",
      selectedKey: "musclesSelected",
      inputPhKey: "anatInputPhMuscles",
      getLearn: getMusclesLearn,
      saveLearn: saveMusclesLearn,
      getStats: getMusclesStats,
      saveStats: saveMusclesStats,
    });
  }
}
