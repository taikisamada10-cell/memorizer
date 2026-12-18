import {
  BONE_BY_ID,
  BONE_ITEMS,
  BONE_LESSONS,
  BONE_REGIONS,
  getBoneLessonsForRegion,
} from "../data/bones";
import type { MascotGuide } from "../mascot";
import { getBonesLearn, getBonesStats, saveBonesLearn, saveBonesStats } from "../storage";
import type { Lang } from "../types";
import { AnatomyCourseController } from "./anatomyModeBase";

export class BonesController extends AnatomyCourseController {
  constructor(root: HTMLElement, getLang: () => Lang, mascot: MascotGuide) {
    super(root, getLang, mascot, {
      kind: "bones",
      items: BONE_ITEMS,
      itemById: BONE_BY_ID,
      regions: BONE_REGIONS,
      lessons: BONE_LESSONS,
      getLessonsForRegion: getBoneLessonsForRegion,
      titleKey: "bonesTitle",
      selectedKey: "bonesSelected",
      inputPhKey: "anatInputPhBones",
      getLearn: getBonesLearn,
      saveLearn: saveBonesLearn,
      getStats: getBonesStats,
      saveStats: saveBonesStats,
    });
  }
}
