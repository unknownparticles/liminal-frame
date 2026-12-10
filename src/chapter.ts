/**
 * 章节契约（Chapter Contract）
 * ---------------------------------------------------------------------------
 * 这是「引擎」与「章节」之间唯一的接口面。
 *
 * 引擎（game.ts / photos.ts / ui.ts）只认这里定义的类型，不认识任何具体章节。
 * 一个章节 = 一个 `ChapterDefinition`：
 *   - `create()` 造出这一章的世界（`ChapterWorld`）
 *   - 同时给出这一章的脚本（`ChapterScript`）
 *
 * 写新章节时只需要看 `docs/chapters.md` 与 `src/chapters/_template.ts`。
 */

import type * as THREE from 'three';
import type * as CANNON from 'cannon-es';
import type { Materials } from './materials';
import type { Player } from './player';
import type { AudioEngine } from './audio';
import type { PhotoItem, PhotoKind, PhotoSystem } from './photos';

export type { PhotoItem, PhotoKind };

/* ------------------------------------------------------------------ */
/* 基础数据                                                             */
/* ------------------------------------------------------------------ */

/** 可以被抓起来搬动的道具。 */
export interface Prop {
  id: string;
  mesh: THREE.Group;
  body: CANNON.Body;
  grabbable: boolean;
  mass: number;
  name: string;
}

/** 可以被「交互」的物体（门、相机、观测镜……）。 */
export interface Interactable {
  id: string;
  meshes: THREE.Object3D[];
  label: string;
  key: string;
  enabled: boolean;
  onInteract?: () => void;
}

/** 章节里的相机拾取物。 */
export interface CameraPickup {
  /** 相机在世界里的落点（指引 / 旁白用）。 */
  base: THREE.Vector3;
  mesh: THREE.Group;
  /** 拿走相机：隐藏模型并禁用交互物。 */
  take(): void;
}

/* ------------------------------------------------------------------ */
/* 照片                                                                 */
/* ------------------------------------------------------------------ */

/**
 * 一个「可拍摄主体」。取景器对准它时，按下快门会产出 `kind` 类的照片。
 * 一章可以有任意多个主体（第二章就有两个）。
 */
export interface PhotoSubject {
  id: string;
  /** 射线检测用的网格（一般是一面镜子 / 一扇窗）。 */
  mesh: THREE.Object3D;
  /** 拍到它时生成的照片种类。 */
  kind: PhotoKind;
  /** 照片下沿的手写标签，例如 'THE CORRIDOR'。 */
  label: string;
  /** 取景器里「已经对准」时显示的标题，例如 '发现异常走廊'。 */
  subjectText: string;
  /** 已经对准时，按钮提示文案。 */
  captureHint: string;
}

/** 轴对齐的区域判定。 */
export interface PortalRegion {
  min: [number, number, number];
  max: [number, number, number];
}

/** 照片被贴到传送面之后，展开成通道的落点。 */
export interface PortalLanding {
  /** 照片飞过去之后停留的位置。 */
  point: [number, number, number];
  /** 表面朝向（指向玩家那一侧）。 */
  normal: [number, number, number];
  /** 展开后的宽度。 */
  width: number;
  /** 展开后的高度。 */
  height: number;
  /** 展开后的朝向（yaw）。留空则由 normal 推导。 */
  rotation?: number;
  /** 光晕尺寸，默认 [width + 0.25, height + 0.37]。 */
  glowSize?: [number, number];
}

/**
 * 一个「传送面」：贴上特定种类的照片之后，墙面打开成通道。
 * 一章可以有任意多个传送面（第二章就有两个）。
 */
export interface PortalSurface {
  id: string;
  /** 接受哪些照片种类。 */
  accepts: PhotoKind[];
  /** 命中判定：网格（需要 userData.portalSurface = id）或区域。 */
  mesh?: THREE.Object3D;
  /** 区域命中判定。 */
  region?: PortalRegion;
  /** 通道展开参数。 */
  landing: PortalLanding;
  /** 通道是否已经打开。 */
  isOpen(): boolean;
  /** 打开通道。 */
  open(): void;
  /** 对准传送面且照片种类正确时的提示。 */
  prompt?: string;
  /** 对准传送面但照片种类不对时的提示。 */
  rejectPrompt?: string;
}

/* ------------------------------------------------------------------ */
/* 观测镜                                                               */
/* ------------------------------------------------------------------ */

/** 观测镜（两个标记对齐后生成桥）。第四章会复用。 */
export interface SightDefinition {
  /** 三脚架落脚点（y 是平台高度）。 */
  anchor: [number, number, number];
  /** 镜筒位置（进入观测模式时相机的位置）。 */
  pos: [number, number, number];
  /** 观测目标点。 */
  target: [number, number, number];
  /** 两个标记的尖端网格（顺序 = 近 / 远）。 */
  markerTips: THREE.Object3D[];
  /** 交互物 id（引擎靠它接上「使用观测镜」）。 */
  interactableId: string;
  /** 进入观测模式时推进到的阶段号。 */
  stage?: number;
  /** 对齐完成时推进到的阶段号。 */
  alignedStage?: number;
  /** 对齐完成时的提示。 */
  alignedToast?: string;
  /** 没站到观测位时的提示（交互栏）。 */
  lockedLabel?: string;
  /** 没站到观测位时的提示（toast）。 */
  lockedToast?: string;
  /** 桥已经形成时的提示。 */
  alreadyToast?: string;
  /** 桥是否已经形成。 */
  isComplete?: () => boolean;
  /**
   * 对齐进度变化时调用（每帧）。
   * `align` = 0..1 的对齐进度，`quality` = 0..1 的瞬时对准程度。
   * 章节用它让空间随对齐连续变化（例如桥板逐块显形），而不是等进度满了才突变。
   */
  onProgress?: (align: number, quality: number) => void;
  /** 对齐完成时调用（章节自己生成桥）。 */
  onAligned?: () => void;
}

/* ------------------------------------------------------------------ */
/* 结局                                                                 */
/* ------------------------------------------------------------------ */

/** 结局界面文案。 */
export interface EndingScreen {
  kicker: string;
  title: string;
  /** title 里用 <i> 包裹的部分会被斜体化。 */
  line: string;
  quote: string;
  button: string;
  buttonSub: string;
}

/** 终局演出的相机路径与漂浮照片。 */
export interface EndingCinematic {
  /** 相机最终位置（缺省为当前相机位置）。 */
  to?: [number, number, number];
  /** 相机最终看向的点。 */
  lookAt?: [number, number, number];
  fovStart?: number;
  fovEnd?: number;
  /** 整段演出时长（秒）。 */
  duration?: number;
  /** 漂浮照片的世界坐标槽位。 */
  photoSlots?: [number, number, number][];
  /** 空白相纸的数量。 */
  blankPhotos?: number;
}

/** 章节结局配置。 */
export interface ChapterEnding {
  /** 通关判定区域：玩家进入即触发。 */
  trigger?: { min: [number, number, number]; max: [number, number, number] };
  /** 额外的通关判定（与区域同时满足才触发）。 */
  condition?: (ctx: ChapterContext) => boolean;
  /** 终局演出。 */
  cinematic?: EndingCinematic;
  /** 结局界面文案（最后一章）。 */
  screen?: EndingScreen;
  /** 章节完成过渡的文案（不是最后一章时）。 */
  complete?: { line: string; button: string; buttonSub: string };
  /** 是否为全局终局（最后一章）。默认由章节顺序决定。 */
  finale?: boolean;
}

/* ------------------------------------------------------------------ */
/* 章节上下文（引擎提供给脚本的回调）                                    */
/* ------------------------------------------------------------------ */

/** 脚本每帧能拿到的上下文。 */
export interface ChapterContext {
  /** 玩家控制器。 */
  readonly player: Player;
  /** 本章世界。 */
  readonly world: ChapterWorld;
  /** 当前阶段号。 */
  readonly stage: number;
  /** 是否触屏设备。 */
  readonly isTouch: boolean;
  /** 玩家位置（实时引用）。 */
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  /** 当前抓在手里的道具。 */
  readonly grabbed: Prop | null;
  /** 音频引擎。 */
  readonly audio: AudioEngine;
  /** 照片系统（查看相册、当前选中的照片等）。 */
  readonly photos: PhotoSystem;
  /** 推进阶段（不会倒退）。 */
  setStage(stage: number): void;
  /** 屏幕提示。 */
  toast(text: string, duration?: number): void;
  /** 淡入淡出。 */
  fade(active: boolean, instant?: boolean): void;
  /** 传送玩家。 */
  teleport(x: number, y: number, z: number, yaw?: number): void;
  /** 拿起相机（引擎负责状态变化）。 */
  takeCamera(): void;
  /** 进入观测镜模式（引擎负责相机与 UI）。 */
  enterSight(): void;
  /** 循环门传送：淡出 → 传送到别处 → 淡入。 */
  loopTeleport(opts: {
    position: [number, number, number];
    yaw?: number;
    pitch?: number;
    /** 传送前淡出、传送后淡入的间隔（毫秒），默认 600。 */
    hold?: number;
    toast?: string;
    /** 整个流程结束时调用。 */
    onComplete?: () => void;
  }): void;
  /** 当前站位是否可以使用观测镜。 */
  canUseSight(): boolean;
}

/* ------------------------------------------------------------------ */
/* 章节世界接口                                                         */
/* ------------------------------------------------------------------ */

/**
 * 引擎对「世界」的全部要求。
 * 章节的世界通常继承 `WorldBase`（src/world-base.ts），但只要满足这个接口就行。
 */
export interface ChapterWorld {
  readonly scene: THREE.Scene;
  readonly world: CANNON.World;
  readonly group: THREE.Group;
  readonly mats: Materials;
  readonly matPlayer: CANNON.Material;
  readonly props: Prop[];
  readonly propMeshes: THREE.Object3D[];
  readonly interactables: Interactable[];
  readonly placeableMeshes: THREE.Object3D[];
  readonly cameraPickup?: CameraPickup;
  /** 按 id 找交互物。 */
  getInteractable(id: string): Interactable | undefined;
  /** 每帧更新（氛围、门、闪烁灯等）。 */
  update(dt: number, elapsed: number): void;
  /** 终局演出时对世界的额外处理（例如门后的白光房间展开）。 */
  updateEndingCinematic?(time: number, reducedMotion: boolean): void;
  /** 释放 Three 资源与物理体。切换章节时引擎会调用。 */
  dispose(): void;
}

/* ------------------------------------------------------------------ */
/* 章节脚本                                                             */
/* ------------------------------------------------------------------ */

/** 目标文案的取值来源：固定文案，或按上下文计算。 */
export type ObjectiveSource =
  | { title: string; sub?: string }
  | ((ctx: { stage: number; isTouch: boolean }) => { title: string; sub: string });

/** 指引点：返回一个世界坐标 + 屏幕上的标签。 */
export type GuideSource = (ctx: ChapterContext) => { point: THREE.Vector3; label: string };

/** 交互物接线：按 interactable 的 id 绑定行为。 */
export interface InteractionBinding {
  id: string;
  handle(ctx: ChapterContext): void;
}

/** 取景器文案。 */
export interface ViewfinderCopy {
  /** 没对准主体时取景器里的标题。 */
  idleSubject?: string | ((ctx: ChapterContext) => string);
  /** 没对准主体时的操作提示。 */
  idleHint?: string | ((ctx: ChapterContext) => string);
  /** 对准主体后的操作提示（不填则用主体自带的 captureHint）。 */
  foundHint?: string | ((ctx: ChapterContext) => string);
  /** 拍下之后的标题。 */
  capturedSubject?: string | ((ctx: ChapterContext, subject: PhotoSubject | null) => string);
  /** 显影中的提示。subject 为本次拍到的主体（没拍到就是 null）。 */
  developingHint?: string | ((ctx: ChapterContext, subject: PhotoSubject | null) => string);
}

/** 照片相关文案。 */
export interface PhotoCopy {
  /** 没拍到主体时照片上的标签（按玩家位置变化）。 */
  label?: (position: { readonly x: number; readonly y: number; readonly z: number }) => string;
  /** 相纸序列号前缀，例如 '043'。 */
  serialPrefix?: string;
  /** 相册容量。 */
  max?: number;
  /** 照片种类在相册里的短标签，例如 { corridor: '走廊' }。 */
  kindTags?: Record<string, string>;
  /** 显影界面上显示的种类名，例如 { corridor: '异常走廊' }。 */
  developLabels?: Record<string, string>;
}

/** 旁白文案。 */
export interface NarrationCopy {
  /** 空闲时按阶段挑选旁白行；返回的行必须存在于旁白资源里。 */
  idle?: (stage: number, sight: boolean) => string;
  /** 靠近 / 远离相机时的反应行。 */
  proximity?: { near: string; away: string };
}

/** 一章的全部脚本。 */
export interface ChapterScript {
  /** 出生点。 */
  spawn: { position: [number, number, number]; yaw: number; pitch?: number };
  /** 各阶段的目标文案，索引 = 阶段号。 */
  objectives: ObjectiveSource[];
  /** 指引点。 */
  guide?: GuideSource;
  /** 每帧触发器（阶段推进、机关等）。 */
  update?: (dt: number, ctx: ChapterContext) => void;
  /** 阶段变化。 */
  onStage?: (stage: number, ctx: ChapterContext) => void;
  /** 交互物接线。 */
  interactions?: InteractionBinding[];
  /** 可拍摄主体。 */
  photoSubjects?: PhotoSubject[];
  /** 传送面。 */
  portalSurfaces?: PortalSurface[];
  /** 观测镜。 */
  sight?: SightDefinition;
  /** 结局。 */
  ending?: ChapterEnding;
  /** 旁白文案。 */
  narration?: NarrationCopy;
  /** 取景器文案。 */
  viewfinder?: ViewfinderCopy;
  /** 照片文案。 */
  photo?: PhotoCopy;
  /** 配乐 id（public/music/{id}.mp3）。 */
  musicId?: string;
  /** 标题卡文案。 */
  titleCard?: { title: string; subtitle: string; /** 开场的一句故事。 */ story?: string };
  /** 照片显影完成时（章节自定义提示 / 推进阶段）。 */
  onPhotoDeveloped?: (item: PhotoItem, ctx: ChapterContext) => void;
  /** 拿到相机时。 */
  onCameraTaken?: (ctx: ChapterContext) => void;
  /** 普通照片贴到墙上时（surfaceId = 命中的传送面，没有则 undefined）。 */
  onPhotoPlaced?: (item: PhotoItem, ctx: ChapterContext, surfaceId?: string) => void;
  /**
   * 对准传送面但照片种类不对时的提示。
   * 返回 null 表示按普通贴放处理（不额外提示）。
   */
  placementReject?: (ctx: ChapterContext, surface: PortalSurface) => string | null;
  /** 标题画面里这一章的镜头（缺省用引擎默认值）。 */
  menuCamera?: { position: [number, number, number]; look: [number, number, number] };
  /** 引擎事件触发的阶段推进。 */
  stageEvents?: {
    /** 拿到相机后推进到的阶段号。 */
    cameraTaken?: number;
  };
  /** 贴到传送面、通道开始展开时。 */
  onPortalStarting?: (surface: PortalSurface, ctx: ChapterContext) => void;
  /** 通道完全打开时。 */
  onPortalOpened?: (surface: PortalSurface, ctx: ChapterContext) => void;
  /** 通道演出收尾时。 */
  onPortalComplete?: (surface: PortalSurface, ctx: ChapterContext) => void;
}

/* ------------------------------------------------------------------ */
/* 章节定义                                                             */
/* ------------------------------------------------------------------ */

/** 章节注册表里的一项。 */
export interface ChapterDefinition {
  /** 稳定的 id，用作旁白命名空间与配乐名，例如 'ch1'。 */
  id: string;
  /** 章节序号（从 0 开始）。 */
  index: number;
  /** 英文标题，例如 'THE MISSING EXIT'。 */
  title: string;
  /** 中文标题，例如 '失真的出口'。 */
  titleZh: string;
  /** 副标题（英文）。 */
  subtitle: string;
  /** 副标题（中文）。 */
  subtitleZh?: string;
  /** 配乐 id（public/music/{id}.mp3）。 */
  musicId?: string;
  /** 建造世界 + 脚本。 */
  create(): { world: ChapterWorld; script: ChapterScript };
}
