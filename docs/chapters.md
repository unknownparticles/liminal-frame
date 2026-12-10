# LIMINAL FRAME — 章节开发指南

> 写新章节只需要看这份文档 + `src/chapters/_template.ts`。
> 引擎代码（`src/game.ts` / `src/photos.ts` / `src/ui.ts`）**不需要读**，除非你确实要加引擎级能力。

---

## 0. 心智模型

游戏 = **引擎** + **章节**。

| | 是什么 | 在哪 |
|---|---|---|
| 引擎 | 负责渲染、物理、玩家控制、拍照/显影、贴放照片、传送面展开、观测镜相机、章节加载与释放、UI | `src/game.ts`、`src/photos.ts`、`src/ui.ts` |
| 契约 | 引擎认识、章节必须实现的接口面 | `src/chapter.ts` |
| 基类 | 章节世界的通用搭建能力 + 可复用预制件 | `src/world-base.ts` |
| 章节 | 一个关卡：几何 + 阶段 + 文案 + 钩子 | `src/chapters/chN.ts` |

引擎**不认识任何具体章节**。它只调用 `ChapterScript` 上声明的回调。

一章 = 一个 `ChapterDefinition`，它同时给出：

- `world`（`ChapterWorld`）：Three 场景 + 物理世界 + 道具 + 交互物。
- `script`（`ChapterScript`）：阶段、目标文案、指引、钩子、结局。

**关键设计**：`create()` 同时造出世界和脚本，脚本闭包捕获自己的世界实例。所以脚本里可以直接读 `world.portalOpen`、`world.bridgeFormed`、`world.props` 等章节私有状态——不需要引擎知道这些字段。

---

## 1. 五分钟上手

1. 复制 `src/chapters/_template.ts` → `src/chapters/ch2.ts`。
2. 改 `id`（章节命名空间，见 §9）、`index`（章节序号）、四个标题字段。
3. 改 `TemplateWorld.build()` 里的房间布局。
4. 改 `buildTemplateScript()` 里的阶段号、目标文案、钩子。
5. 在 `src/chapters/index.ts` 的 `CHAPTERS` 里按顺序追加：

```ts
import { chapter2 } from './ch2';

export const CHAPTERS: ChapterDefinition[] = [
  chapter1,
  chapter2,   // ← 加在这里，顺序 = 游戏顺序
];
```

6. 跑 `npm run typecheck && npm run build`。
7. 用 `window.__lf.gotoId('ch2')` 在浏览器里直接跳进去验证。

> **`index` 必须等于它在 `CHAPTERS` 数组里的下标。** 解锁规则、`CHAPTER N` 罗马数字标题、终局判定（最后一章 = `CHAPTERS` 的最后一个）全都依赖这个。

---

## 2. 章节注册与解锁

### 注册表

`src/chapters/index.ts`：

```ts
export const CHAPTERS: ChapterDefinition[] = [chapter1, chapter2, ...];  // 玩家可见、有解锁顺序
export const ALL_CHAPTERS: ChapterDefinition[] = [...CHAPTERS, templateChapter];  // 自动化验证用
```

`ALL_CHAPTERS` 里可以放**不进章节列表**的章节（比如模板），自动化脚本用 `__lf.gotoId(id)` 加载。

### 解锁规则

- 第 0 章永远解锁。
- 第 N 章在**第 N-1 章通关后**解锁。
- 已通关的章节永远解锁（可以重玩）。

### 进度存储

- localStorage key：`liminal-frame-progress`
- 内容：`{ "completed": [0, 1] }`（存的是章节 index）

引擎自动写入，章节代码不需要管。想清进度：`localStorage.removeItem('liminal-frame-progress')` 后刷新。

### 章节完成后会发生什么

- **不是最后一章** → 显示「章节完成」过渡界面（文案来自 `script.ending.complete`），点按钮进入下一章。
- **是最后一章** → 走终局演出 + 结局界面（文案来自 `script.ending.screen`）。
- 最后一章判定：`script.ending.finale ?? (chapterIndex >= CHAPTERS.length - 1)`。一般不用手动写。

---

## 3. `ChapterDefinition`

```ts
export const chapter2: ChapterDefinition = {
  id: 'ch2',                    // 稳定 id：旁白命名空间 + 配乐名，见 §9
  index: 1,                    // 章节序号（= 在 CHAPTERS 里的下标，从 0 开始）
  title: 'THE ARCHIVE',        // 英文标题（顶部 HUD 大字）
  titleZh: '档案室',            // 中文标题
  subtitle: 'TWO PHOTOS, ONE DOOR',  // 英文副标题（章节完成画面）
  subtitleZh: '两张照片，一扇门',      // 中文副标题（可选）
  musicId: 'ch2',              // 配乐 id → public/music/ch2.mp3（可选，缺失静默降级）

  create() {
    const world = new ArchiveWorld();
    const script = buildScript(world);
    return { world, script };
  },
};
```

---

## 4. 世界层：`ChapterWorld` + `WorldBase`

### 4.1 章节世界应该继承 `WorldBase`

```ts
import { WorldBase } from '../world-base';

class ArchiveWorld extends WorldBase {
  surfaceA!: PortalSurface;
  surfaceB!: PortalSurface;

  constructor() {
    super();               // 可选参数：{ background?: number, fog?: { color, density } }
    this.build();
  }

  private build() {
    /* 用 this.addBox / this.createPortalSurface / ... 搭建 */
    this.batchStaticBoxes();  // 最后调用：把静态盒体合并成少量 draw call
  }
}
```

`WorldBase` 已经实现了 `ChapterWorld` 接口要求的全部内容（`scene` / `world` / `group` / `mats` / `props` / `interactables` / `placeableMeshes` / `getInteractable` / `update` / `dispose`）。你只需要继承 + 搭场景。

如果你完全不继承 `WorldBase` 也可以——只要满足 `ChapterWorld` 接口。但强烈建议继承，否则材质、物理初始化、释放逻辑都要重写。

### 4.2 `WorldBase` 已有的搭建能力

| 成员 | 说明 |
|---|---|
| `mats` | 共享材质表（`wall` / `ceiling` / `carpet` / `wood` / `woodDark` / `brass` / `iron` / `black` / `cream` / `redPaint` / `greenPaint` / `wallCool` / `glass` / `lampWarm` / `lampCool` / `lampRed` …） |
| `addBox(w,h,d, x,y,z, material, opts)` | 加一个盒体。`opts`: `rotY` `tile`（贴图密度）`collider` `cast` `receive` `placeable` `group` `name` `movable` |
| `addColliderOnly(w,h,d, x,y,z)` | 只加物理碰撞体，不渲染 |
| `addPlane(w,h, x,y,z, rotX,rotY, material, tile)` | 平面 |
| `addSign(texture, w,h, x,y,z, rotY, opts)` | 挂一块牌（贴图用 `textTexture` 生成） |
| `addSconce(x,y,z, rotY, color, intensity)` | 壁灯（自带点光源） |
| `textTexture(text, opts)` | 生成文字贴图（`w` `h` `color` `bg` `size` `font`） |
| `registerInteractable(id, meshes, label, opts)` | 注册交互物（自动把 `userData.interactable` 打到所有子网格） |
| `addProp({mesh, body, id, grabbable, mass, name})` | 把一个组合体注册成可抓取道具 |
| `createCrate(size, opts)` | 木箱（可抓、可堆叠） |
| `createChair(opts)` | 木椅（可抓） |
| `addLights(specs)` | 批量加灯（见下） |
| `batchStaticBoxes()` | 合并静态几何体。**每章 build() 末尾调用一次** |
| `update(dt, elapsed)` | 每帧：门动画、灯闪烁、道具同步、预制件 tickers |
| `dispose()` | 释放 Three 几何体/材质/贴图 + 全部物理体。引擎切章时自动调用 |

**注意**：`addBox` 默认会加入 `placeableMeshes`（可贴照片的表面）。不想让玩家贴照片的墙要传 `placeable: false`。

### 4.3 灯光

```ts
this.addLights([
  { type: 'hemisphere', sky: 0xc2cbc4, ground: 0x4e4438, intensity: 0.5 },
  { type: 'ambient', color: 0x9a917f, intensity: 0.3 },
  { type: 'point', color: 0xffc98e, intensity: 9, distance: 9, decay: 1.8, position: [0, 2.9, 0] },
  { type: 'spot', color: 0xfff0d0, intensity: 30, distance: 18, angle: 0.6, penumbra: 0.4,
    position: [0, 3.2, 0], target: [4, 0, 0],
    shadow: true, shadowMapSize: 1024, shadowBias: -0.0012 },
]);
```

`point` / `spot` 可加 `flicker: { base, seed }` → 自动注册闪烁（幅度 ±2.8%）。

### 4.4 预制件清单

所有预制件都是 `protected` 方法，在 `WorldBase` 子类里直接 `this.xxx()` 调用。

#### `createCameraPickup(opts): CameraPickup`

桌上那台相机。**一章最多一个**（引擎的相机状态是单例）。

```ts
this.cameraPickup = this.createCameraPickup({
  id: 'camera',                 // 交互物 id，脚本里用 interactions 接
  position: [-2.2, 0.79, -2.4],
  rotationY: -0.4,
  label: '拿起相机',             // 交互提示文案
  key: 'LMB',                   // 可选，默认 'LMB'
  glowOffset: [0, 0.27, 0.11], // 提示灯相对相机的偏移
});
```

拿到相机：`ctx.takeCamera()`（引擎负责隐藏模型 + 置 `hasCamera`），或直接 `this.cameraPickup?.take()`。

#### `createMirrorSubject(opts): { group, glass, subject }`

可拍摄主体（铜框镜子）。**可以建多个**。

```ts
const mirror = this.createMirrorSubject({
  id: 'mirror-a',               // 主体 id
  center: [0, 1.6, -3.95],      // 镜面中心
  width: 1.6,
  height: 2.8,
  thickness: 0.11,              // 框条厚度（可选）
  depth: 0.09,                  // 框条进深（可选）
  plaque: { text: 'SERVICE MIRROR 001', y: 0.28 },  // 铭牌
  kind: 'corridor',             // 拍到它时生成的照片种类
  label: 'THE CORRIDOR',        // 照片下沿的手写标签
  subjectText: '发现异常走廊',    // 取景器里对准后的标题
  captureHint: '按 E 拍下',       // 对准后的按钮提示
  smudges: { count: 14 },       // 玻璃上的灰尘斑点（可选）
});
this.subject = mirror.subject;
```

`subject.mesh` 是玻璃网格——引擎的射线检测就是打这个网格。

#### `createPortalSurface(opts): PortalSurface`

照片贴上去之后打开成通道的墙面。**可以建多个**。

```ts
this.surface = this.createPortalSurface({
  id: 'taped-wall',             // 表面 id，脚本里用它区分是哪个传送面
  accepts: ['corridor'],        // 接受哪些照片种类（PhotoKind）
  center: [4.06, 1.45, 0],      // 墙面中心
  width: 2,                     // 洞口宽（沿 Z）
  height: 2.9,                  // 洞口高
  depth: 0.05,                  // 封堵条厚度（视觉）
  strips: 12,                   // 封堵条数量（撕开的碎片数）
  normal: [-1, 0, 0],           // 朝向玩家一侧的法线
  region: { min: [3.8, 0.1, -1.0], max: [4.2, 3.0, 1.0] },  // 命中判定区域
  landingPoint: [4.005, 1.45, 0],  // 通道展开后玩家停留的位置
  landingWidth: 1.75,
  landingHeight: 2.63,
  frameOffset: -0.05,           // 铜框相对墙面的偏移
  lightPosition: [5.6, 2.2, 0], // 通道打开后点亮的灯
  ringPosition: [3.97, 1.45, 0],// 展开光环位置
  bodyHalf: [0.1, 1.45, 1.0],   // 封堵物理体半尺寸
  prompt: '贴上走廊照片，打开通道',    // 对准且种类正确时的提示
  rejectPrompt: '请选中「走廊」照片',   // 对准但种类不对时的提示
});
```

表面自动带 `isOpen()` / `open()`。`open()` 会：移除封堵物理体 → 碎片逐块坠落 → 点亮灯 → 扩散光环。

> `region` 用 `region` 判定时不需要给 `mesh`；用网格判定时该网格需要 `userData.portalSurface = id`（`createPortalSurface` 已自动设置）。

#### `createSight(opts): { definition, group }`

观测镜（三脚架 + 镜筒）。第一章用它做「对齐两个标记生成桥」。

```ts
const sight = this.createSight({
  id: 'sight',                  // 交互物 id
  anchor: [14.8, 0, 6.8],       // 三脚架落脚点
  eye: [14.8, 2.9, 6.8],        // 镜筒位置（进入观测模式时相机在这）
  target: [18.83, 2.9, -1.57], // 观测目标
  label: '使用观测镜',
  plaque: { text: 'ALIGN THE MARKERS' },
  glowIntensity: 2.4,
});
```

返回的 `definition` 是 `SightDefinition`，你需要自己补上 `markerTips`、`interactableId`、以及可选的 `stage` / `alignedStage` / `alignedToast` / `lockedLabel` / `lockedToast` / `alreadyToast` / `isComplete` / `onAligned`。详见 §7.4。

#### `createSightMarkers(opts): { markerA, markerB, tips }`

两个观测标记 + 尖端脉冲球。

```ts
const markers = this.createSightMarkers({
  a: [16.2, 2.9, 4.6],
  b: [17.9, 2.9, 0.2],
  tipOffset: 0.18,
  tags: ['A', 'B'],              // 标记下方的挂牌
});
this.sightDefinition.markerTips = markers.tips;   // 必须把 tips 交给 definition
```

#### `createBridge(opts): { group, formed, form() }`

对齐成功后生成的桥。

```ts
this.bridge = this.createBridge({
  a: [16.2, 2.9, 4.6],
  b: [17.9, 2.9, 0.2],
  width: 1.25,
  bodyHalfWidth: 0.63,
});
// 对齐成功时：
this.bridge.form();     // 幂等，重复调用不会重建
this.bridge.formed;     // boolean getter
```

#### `createExitDoor(opts): { pivot, opened, open(), updateCinematic(), interactable }`

终局的红色门 + 门后的白色房间 + 终局演出。

```ts
this.exit = this.createExitDoor({
  center: [22.9, 5.1, -1.55],   // 门中心（y = 门槛高度）
  width: 1.1,
  voidCenter: [24.73, 6.575, -1.55],  // 白色房间中心
  voidSize: [3.4, 2.95, 3.8],
  interactableId: 'exit',
  label: '打开红门',
  exitSign: 'EXIT',
});
```

- 门初始 `interactable.enabled = false`，要章节自己开：`this.getInteractable('exit')!.enabled = true`。
- 终局演出：覆写世界的 `updateEndingCinematic(time, reducedMotion)`，在里面调 `this.exit.updateCinematic(time, reducedMotion)`。

#### `createLoopDoor(opts): { pivot, pivot2, open, open2, useDoor(), useDoor2(), closeDoor2() }`

一对对开门（绿门 + 红门）+ 可选门厅。**第四章的「循环门」直接用这个。**

```ts
this.loop = this.createLoopDoor({
  hinge: [1.27, 5.08],          // 外门铰链 [x, z]
  hinge2: [1.27, 6.78],         // 内门铰链 [x, z]
  width: 1.04,
  vestibule: { min: [0.66, 0, 5.15], max: [2.94, 3.35, 6.86] },  // 可选
  interactableId: 'loopdoor',
  interactableId2: 'loopdoor2',
  label: '打开门',
});
```

`useDoor()` / `useDoor2()` 开对应门，`closeDoor2()` 把内门关回去。

#### `createDust(opts): THREE.Points`

空气尘埃。

```ts
this.createDust({
  regions: [
    { min: [-3.8, 0.1, -3.8], max: [3.8, 3.0, 3.8], count: 260 },
  ],
  size: 0.022, opacity: 0.42, color: 0xffe3b8,
});
```

### 4.5 章节私有状态

在 `WorldBase` 子类里直接声明字段即可，脚本闭包能读到：

```ts
class ArchiveWorld extends WorldBase {
  surfaceA!: PortalSurface;
  private lit = false;
  get lightsOn() { return this.lit; }
}
```

**不要**把章节私有字段加到 `ChapterWorld` 接口里——那是引擎契约，引擎不认识章节的东西。

---

## 5. 脚本层：`ChapterScript`

```ts
function buildScript(world: ArchiveWorld): ChapterScript {
  return {
    /* ... */
  };
}
```

### 5.1 完整字段表

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `spawn` | `{ position: [x,y,z], yaw, pitch? }` | ✅ | 出生点与朝向。yaw 约定：`0` = 朝 −Z，`Math.PI` = 朝 +Z |
| `objectives` | `ObjectiveSource[]` | ✅ | 各阶段目标文案，**索引 = 阶段号** |
| `guide` | `(ctx) => { point, label }` | 建议 | 世界指引点（按 `ctx.stage` 返回不同点） |
| `update` | `(dt, ctx) => void` | 建议 | 每帧触发器：阶段推进、机关、计时 |
| `onStage` | `(stage, ctx) => void` | 可选 | 阶段变化时调用一次 |
| `interactions` | `{ id, handle(ctx) }[]` | 可选 | 交互物接线（按 id 绑定） |
| `photoSubjects` | `PhotoSubject[]` | 可选 | 可拍摄主体（多个） |
| `portalSurfaces` | `PortalSurface[]` | 可选 | 传送面（多个） |
| `sight` | `SightDefinition` | 可选 | 观测镜 |
| `ending` | `ChapterEnding` | 建议 | 结局 |
| `narration` | `NarrationCopy` | 可选 | 旁白选词 |
| `viewfinder` | `ViewfinderCopy` | 可选 | 取景器文案 |
| `photo` | `PhotoCopy` | 可选 | 照片文案 / 容量 / 标签 |
| `musicId` | `string` | 可选 | 配乐 id（覆盖 `ChapterDefinition.musicId`） |
| `titleCard` | `{ title, subtitle }` | 可选 | 标题卡 |
| `onPhotoDeveloped` | `(item, ctx) => void` | 可选 | 照片显影完成 |
| `onCameraTaken` | `(ctx) => void` | 可选 | 拿到相机 |
| `onPhotoPlaced` | `(item, ctx, surfaceId?) => void` | 可选 | 照片贴上（普通贴放 / 触发传送面） |
| `placementReject` | `(ctx, surface) => string \| null` | 可选 | 对准传送面但照片种类不对时的提示；返回 `null` 表示按普通贴放处理 |
| `menuCamera` | `{ position, look }` | 可选 | 标题画面里这一章的镜头 |
| `stageEvents` | `{ cameraTaken?: number }` | 可选 | 引擎事件触发的阶段推进 |
| `onPortalStarting` | `(surface, ctx) => void` | 可选 | 通道开始展开 |
| `onPortalOpened` | `(surface, ctx) => void` | 可选 | 通道完全打开 |
| `onPortalComplete` | `(surface, ctx) => void` | 可选 | 通道演出收尾 |

### 5.2 目标文案

```ts
objectives: [
  { title: '拿起相机', sub: '走到角落的小桌前…' },                    // 静态
  () => ({ title: '拍下镜子里的异常', sub: '按 E 举起相机…' }),        // 动态
]
```

- 索引 = 阶段号。数组长度必须覆盖你用到的最大阶段号。
- 阶段号超出数组范围时，引擎回落到**最后一项**。
- 动态形式收到的参数是 `{ stage, isTouch }`（注意不是 `ChapterContext`）。

### 5.3 指引点

```ts
const guide = (ctx: ChapterContext) => {
  const point = new THREE.Vector3();
  switch (ctx.stage) {
    case 0: point.copy(world.cameraPickup!.base); point.y += 0.26; return { point, label: '相机' };
    case 1: point.copy(world.subject.mesh.position); return { point, label: '镜子' };
    default: point.set(3.95, 1.5, 0); return { point, label: '胶带墙' };
  }
};
```

### 5.4 交互物接线

`interactions` 的 `id` 对应 `registerInteractable` / 预制件的 `interactableId`。

```ts
interactions: [
  { id: 'camera', handle: (ctx) => ctx.takeCamera() },
  { id: 'exit', handle: (ctx) => {
      if (!world.bridgeFormed) { ctx.audio.error(); ctx.toast('桥还没成形。', 2600); return; }
      world.exit.open();
      ctx.setStage(9);
  } },
]
```

---

## 6. `ChapterContext`（引擎给脚本的回调）

| 成员 | 说明 |
|---|---|
| `player` | 玩家控制器（`Player`）。可读 `body.position` / `yaw` / `pitch` |
| `world` | 本章世界（`ChapterWorld`） |
| `stage` | 当前阶段号（只读） |
| `isTouch` | 是否触屏设备（用来切换按钮文案） |
| `position` | 玩家实时位置 `{x,y,z}`（只读引用） |
| `grabbed` | 当前抓在手里的道具（`Prop \| null`） |
| `audio` | 音频引擎。可用：`ctx.audio.door()` / `.error()` / `.ui()` / `.pickup()` / `.shutter()` / `.develop()` |
| `photos` | 照片系统（`ctx.photos.items` / `.selected` / `.removeSelected()` …） |
| `setStage(n)` | 推进阶段。**只会前进，不会倒退**（`stage < current` 直接忽略） |
| `toast(text, duration?)` | 屏幕提示条 |
| `fade(active, instant?)` | 淡入淡出 |
| `teleport(x, y, z, yaw?)` | 传送玩家 |
| `takeCamera()` | 拿起相机（引擎负责状态变化） |
| `enterSight()` | 进入观测镜模式（引擎负责相机与 UI） |
| `loopTeleport(opts)` | 循环门传送：淡出 → 传送 → 淡入。`opts`: `position` `yaw` `pitch` `hold`（默认 600ms）`toast` `onComplete` |
| `canUseSight()` | 当前站位是否可以使用观测镜 |

---

## 7. 钩子（引擎事件 → 章节回调）

按发生顺序：

| 钩子 | 何时触发 | 典型用途 |
|---|---|---|
| `onCameraTaken(ctx)` | 拿到相机 | 提示「去拍那面镜子」 |
| `stageEvents.cameraTaken` | 拿到相机 | 引擎自动把阶段推进到指定值（比 `onCameraTaken` 早） |
| `onPhotoDeveloped(item, ctx)` | 照片显影完成 | 提示下一步 / 推进阶段 |
| `onPhotoPlaced(item, ctx, surfaceId?)` | 照片贴到墙上 | `surfaceId` 为命中的传送面 id（普通贴放时 `undefined`） |
| `onPortalStarting(surface, ctx)` | 通道开始展开（照片贴上瞬间） | 「墙面正在打开…」 |
| `onPortalOpened(surface, ctx)` | 通道完全打开 | 推进阶段 + 提示 |
| `onPortalComplete(surface, ctx)` | 展开演出收尾 | 最后的过场提示 |
| `placementReject(ctx, surface)` | 对准传送面但照片种类不对 | 返回提示文案；返回 `null` = 按普通贴放处理（不额外提示） |
| `onStage(stage, ctx)` | 阶段变化（每阶段一次） | 切灯光、开机关、放旁白 |
| `update(dt, ctx)` | 每帧 | 位置触发器、计时器、机关逻辑 |

**顺序注意**：`stageEvents.cameraTaken` 由引擎在 `takeCamera()` 时触发，会先于 `onCameraTaken`。

### 7.4 观测镜（`sight`）

```ts
sight: {
  ...sight.definition,          // 从 createSight 拿到的 definition
  stage: 6,                     // 进入观测模式时推进到的阶段号
  alignedStage: 7,              // 对齐完成时推进到的阶段号
  alignedToast: '桥成形了。',
  lockedLabel: '站到三脚架前',
  lockedToast: '位置不对。',
  alreadyToast: '桥已经在了。',
  isComplete: () => world.bridge.formed,
  onAligned: () => world.bridge.form(),
}
```

- `interactableId` 必须是 `createSight` 注册的 id（默认 `'sight'`）。
- `markerTips` 必须是 `createSightMarkers` 返回的 `tips`（引擎靠它判断两个标记是否对齐）。
- `onAligned` 由引擎在对齐成功时调用一次。

---

## 8. 照片系统

### 8.1 `PhotoKind`

```ts
export type PhotoKind = 'corridor' | 'plain' | (string & {});
```

- `'plain'` 是保留值：没拍到任何主体时的默认种类。
- `'corridor'` 是第一章用的，可继续用。
- 其他任意字符串都可以（`'archive'`、``'flood'`、``'loop'` …）。

### 8.2 主体 → 照片

```ts
photoSubjects: [world.subjectA, world.subjectB],
```

引擎用射线检测取景器中心命中的最近主体，然后按主体的 `kind` 生成照片。

### 8.3 照片 → 传送面

```ts
portalSurfaces: [world.surfaceA, world.surfaceB],
```

贴放时引擎会：
1. 找准星命中的表面 → 匹配 `surface.region` 或 `surface.mesh`。
2. 如果命中的表面接受当前选中照片的 `kind` → 触发传送面流程（照片飞过去 → 通道展开）。
3. 否则调用 `placementReject(ctx, surface)` 拿提示；返回 `null` 就按普通贴放处理。

### 8.4 `PhotoCopy`

```ts
photo: {
  label: (pos) => 'ARCHIVE ROOM',      // 没拍到主体时的标签
  serialPrefix: '002',                 // 相纸序列号前缀
  max: 6,                              // 相册容量（默认 9）
  kindTags: { corridor: '走廊', plain: '普通' },        // 相册里的短标签
  developLabels: { corridor: '异常走廊', plain: '普通照片' }, // 显影界面上的名字
},
```

`kindTags` / `developLabels` 的 key 必须覆盖你用到的所有 `PhotoKind`，否则 UI 会显示 `undefined`。

### 8.5 取景器文案

```ts
viewfinder: {
  idleSubject: (ctx) => (ctx.stage === 1 ? '对准镜子' : '普通取景'),
  idleHint:    (ctx) => (ctx.stage === 1 ? '把镜子移到准星中央' : '按 E 拍照'),
  foundHint:   (ctx) => (ctx.isTouch ? '点「拍照」' : '按 E 拍下'),
  capturedSubject: (_ctx, subject) => (subject ? '已拍下' : '已拍照'),
  developingHint: (_ctx, subject) => (subject ? '正在冲印照片' : '正在显影…'),
}
```

每项都可以是字符串或函数。`capturedSubject` / `developingHint` 的函数形式会额外收到
**本次拍到的主体**（没拍到任何主体时是 `null`）——用「有没有拍到主体」来决定文案，
比用阶段号判断更准确。

---

## 9. 旁白与配乐资源

### 9.1 旁白

**约定路径：`public/narration/{lang}/{chapterId}/{line}.mp3`**

```
public/narration/zh/ch1/idle-room.mp3
public/narration/en/ch1/idle-room.mp3
```

`lang` ∈ `zh` / `en`。**缺失时静默降级**（只显示字幕，无声音）。

**兼容路径**：`public/narration/{lang}/{line}.mp3`（不带章节目录）。第一章的旧资源仍可用。引擎先试新路径，再试旧路径，都没有就跳过。

旁白文案（字幕文本）放在 `src/narration-lines.json`，按章节命名空间分：

```json
{
  "ch1": {
    "milestones": { "0": "idle-room" },
    "lines": {
      "idle-room": { "zh": "……", "en": "..." }
    }
  },
  "ch2": {
    "milestones": {},
    "lines": {}
  }
}
```

章节脚本通过 `narration.idle(stage, sight)` 返回行 key：

```ts
narration: {
  idle: (stage) => (stage === 0 ? 'idle-room' : 'idle-late'),
  proximity: { near: 'camera-near', away: 'camera-away' },
}
```

- `idle` 返回的 key 必须存在于该章的 `lines` 里，否则不播。
- `milestones` 的 key 是**阶段号的字符串**，引擎在该阶段开始时播一次。
- `proximity` 只在 `stage === 0` 时生效（走近 / 走远相机的反应）。

### 9.2 配乐

**约定路径：`public/music/{chapterId}.mp3`**

```ts
musicId: 'ch2',   // → public/music/ch2.mp3
```

切换时交叉淡入淡出。**缺失时静默降级**（只有环境音）。

---

## 10. 结局

```ts
ending: {
  // 通关判定：玩家进入这个轴对齐区域
  trigger: { min: [9.2, -5, -5], max: [20, 20, 5] },
  // 额外条件（与区域同时满足）
  condition: (ctx) => world.bridge.formed,
  // 终局演出
  cinematic: {
    to: [9.6, 1.6, 0],            // 相机最终位置
    lookAt: [12, 1.5, 0],         // 相机最终看向
    fovStart: 55, fovEnd: 68,
    duration: 4.2,                // 整段演出时长（秒）
    blankPhotos: 3,               // 漂浮的空白相纸数量
    photoSlots: [[9.4,2.0,-0.4], [9.8,1.2,0.3]],
  },
  // 结局界面（最后一章）
  screen: {
    kicker: 'ARCHIVE — FOUND',
    title: 'TWO PHOTOS<br /><i>ONE DOOR</i>',   // <i> 包裹的部分斜体化
    line: '...',
    quote: '...',
    button: 'CONTINUE',
    buttonSub: 'chapter three',
  },
  // 章节完成过渡（不是最后一章时）
  complete: { line: 'The archive lets you go.', button: '继续', buttonSub: 'NEXT CHAPTER' },
  finale: false,   // 一般不用写，默认按顺序判定
}
```

---

## 11. 自动化验证接口：`window.__lf`

引擎在运行时把调试接口挂到 `window.__lf`（旧名 `window.__liminal` 保留为别名）。

| 方法 | 说明 |
|---|---|
| `chapters()` | 所有章节的 `{ id, index, title, titleZh, unlocked, completed }` |
| `current()` | 当前章节 index |
| `goto(index)` | 按 index 加载章节并开始游戏 |
| `gotoId(id)` | 按 id 加载章节并开始游戏（能找到 `ALL_CHAPTERS` 里的任意一章） |
| `start()` | 从标题画面进入游戏 |
| `select(i)` | 选中相册里第 i 张照片 |
| `info()` | 当前状态快照（`state` `chapter` `chapterId` `stage` `pos` `yaw` `pitch` `hasCamera` `cameraMode` `inventory` `selected` `portalOpen[]` `sightActive` `sightAlign` `exposures` `placed` `placement` `aim` `elapsed`） |
| `teleport(x, y, z, yaw?, pitch?)` | 传送玩家 |
| `look(yaw, pitch)` | 设置玩家视角 |
| `aimAt(x, y, z)` | **闭环求解**准星对准某世界坐标，返回 `Promise<{yaw, pitch}>` |
| `view(x,y,z, tx,ty,tz)` | 自由机位（`debugView`），用于截图 |
| `viewEnd()` | 退出自由机位 |
| `viewfinder(on)` | 开关取景器 |
| `shoot()` | 拍照 |
| `place()` | 放置选中的照片 |
| `interact()` | 触发一次主交互 |
| `takeCamera()` | 拿起相机 |
| `openPortal()` | 打开所有传送面（调试用） |
| `sight()` | 进入观测镜模式 |
| `formBridge()` | 强制对齐观测镜（触发 `onAligned` + `alignedStage`） |
| `openExit()` | 启用出口门交互 |
| `finish()` | 直接触发结局 |
| `skipDevelop()` | 跳过显影等待 |
| `setStage(n)` | 推进阶段 |
| `completeChapter()` | 直接结算 |
| `audio` | 音频引擎对象 |
| `camera` | Three 相机对象 |
| `world` / `player` / `photos` / `ui` | 引擎当前对象（getter） |

**`aimAt` 必须 await**——它每帧量一次相机实际朝向再修正，弹簧臂收缩会被自动补偿：

```js
await window.__lf.aimAt(x, y, z);
```

---

## 12. 后续章节的实现建议

以下全部**只需章节代码 + 基类预制件，不需要改引擎**。

### 第二章「档案室」——双照片接力

**目标**：拍两张照片（`kind: 'archive-a'` / `kind: 'archive-b'`），第一张打开 A 通道，第二张打开 B 通道，两个通道通向同一个终点。

1. **两个主体**：`createMirrorSubject` 建两面镜子，`kind` 不同（`'shelf'` / `'index'`）。引擎的射线检测会自动选**最近**的那个，所以两面镜子要离得够远（> 2m），或者角度不同，避免误判。
2. **两个传送面**：`createPortalSurface` 建两个，`accepts` 分别只接受一种 `kind`。第二个通道的 `landingPoint` 放在第一个通道的另一侧，形成接力。
3. **阶段设计**：
   - stage 0：拿相机 → stage 1
   - stage 1：拍第一张 → stage 2
   - stage 2：贴第一张，A 通道开 → stage 3
   - stage 3：穿过 A 通道 → 找到第二个主体 → 拍第二张 → stage 4
   - stage 4：贴第二张，B 通道开 → stage 5
   - stage 5：穿过 B 通道 → 终点
4. **`placementReject`**：返回 `surface.rejectPrompt`，让玩家知道该选哪张。提示要区分是哪一面墙——两个面的 `rejectPrompt` 写不同文案。
5. **相册容量**：`photo.max` 至少 3（普通照片 + 两张主体照片），否则玩家拍废了就卡死。
6. **`onPhotoDeveloped`** 里用 `item.kind` 分支，给不同提示。
7. **`update`** 里用 `ctx.position` 做通道穿越检测：
   ```ts
   if (world.surfaceA.isOpen() && ctx.position.x > 4.6 && ctx.stage < 3) ctx.setStage(3);
   ```

### 第二章附带「关灯显影」

**目标**：暗房里关灯才能让照片显影。

**不需要改引擎。** 做法：

- 在世界里建一个**灯开关**（普通 `addBox` + `registerInteractable('lightswitch')`）。
- 章节自己持有灯列表和开关状态：
  ```ts
  class ArchiveWorld extends WorldBase {
    private roomLights: THREE.PointLight[] = [];
    setRoomLightsOn(on: boolean) {
      this.roomLights.forEach((l) => { l.intensity = on ? l.userData.base : 0; });
    }
  }
  ```
  存原始强度到 `light.userData.base`。
- **显影条件的实现（关键）**：引擎的显影是**固定 3 秒的自动流程**，章节**无法拦截、无法延长**：
  引擎在 `beginDevelop()` 里冻结玩家 → 显示显影界面 → 3 秒后调用 `script.onPhotoDeveloped(item, ctx)`。
  照片一定会进相册。
  所以「关灯才能显影」要实现成**「这张照片算不算数」**，而不是「阻止显影」。推荐做法：
  1. 章节记录「按下快门时灯是开还是关」。
  2. 在 `onPhotoDeveloped` 里判断：如果当时灯是**开**的，这张照片就是废片（记进 `blankIds`），
     提示「太亮了。相纸上什么都没有。」；灯是**关**的才推进阶段。
  3. 用 `placementReject` 拦住废片，废片贴不到传送面上：
     ```ts
     placementReject: (ctx, surface) => {
       const item = ctx.photos.selectedItem;   // 当前选中的照片
       if (item && world.blankIds.has(item.id)) return '这张照片是废片。重新拍一张。';
       return surface.rejectPrompt ?? null;
     }
     ```
  4. 废片留在相册里（叙事上合理：玩家能看到那张过曝的白片），但用不了。

  > 也可以直接把废片从 `ctx.photos.items` 里 `splice` 掉，但**相册 UI 是事件驱动刷新**的
  > （只在拍照 / 贴放 / 取回 / 拿相机时重建缩略图），章节直接改 `items` 会留下过期的缩略图，
  > 直到下一次刷新才消失。所以更推荐上面的「标记 + 拒绝」方案。
- 灯光过渡：章节自己写一个 `lerp` 动画（在 `update` 里），让关灯/开灯是渐变而不是瞬变。
- 开关交互：
  ```ts
  { id: 'lightswitch', handle: (ctx) => {
      world.toggleLights();
      ctx.toast(world.lightsOn ? '灯亮了。' : '灯灭了。', 2200);
  } }
  ```

### 第三章「沉没大厅」——木箱堆叠 + 限时照片

**目标**：搬木箱堆成台阶/斜坡，登上高处拍一张照片；照片有时限，过期会褪色失效。

1. **木箱堆叠**：`createCrate(0.8)` 建若干木箱，它们是 `Prop`（可抓、 有物理），玩家可以推/拉/搬。堆叠需要箱体之间有摩擦——`WorldBase` 已经设了 `matProp` ↔ `matProp` 的 `friction: 0.5`，第一章的箱子能堆。
   - 注意：`createCrate` 的 `mass = size * 22`（0.8m 箱子 ≈ 17.6kg），够重不会自己滑走。
   - 堆好后检测：在 `update` 里检查 `world.props` 里每个箱子的 `body.position.y` 是否超过某个高度 → 推进阶段。
2. **限时照片**：
   - 章节自己在 `update` 里维护一个计时器（`ChapterContext` **没有** `elapsed`，自己累加 `dt`）：
     ```ts
     let remaining = 0;
     const update = (dt: number, ctx: ChapterContext) => {
       if (remaining > 0) {
         remaining -= dt;
         if (remaining <= 0) expirePhoto(ctx);
       }
     };
     ```
   - 拍完某张照片后开始倒计时（比如 45 秒），在 `update` 里递减，归零时让这张照片失效。
   - **照片失效怎么实现（不改引擎）**：`PhotoItem` 在 `ctx.photos.items` 里，章节可以直接操作：
     ```ts
     const idx = ctx.photos.items.findIndex((i) => i.id === expiredId);
     if (idx >= 0) {
       ctx.photos.items.splice(idx, 1);
       ctx.photos.select(Math.max(0, idx - 1));
       ctx.toast('照片褪色了。', 3000);
     }
     ```
     `PhotoSystem.items` / `select()` / `removeSelected()` 都是公开的。
   - **褪色视觉**：`PhotoItem` 的结构是 `{ id, kind, label, canvas, texture, url, index }`。
     `canvas` 正是 `texture`（`THREE.CanvasTexture`）的源画布，而且这张 `texture` 同时被
     手持预览、幽灵预览、以及贴到墙上的照片共用——所以在画布上重绘 + 刷新纹理，
     整条链路都会跟着褪色，**不需要碰引擎**：
     ```ts
     const ctx2 = item.canvas.getContext('2d')!;
     ctx2.fillStyle = 'rgba(232,225,208,0.65)';   // 往相纸色里褪
     ctx2.fillRect(0, 0, item.canvas.width, item.canvas.height);
     item.texture.needsUpdate = true;
     ```
     想要渐变褪色，就在章节的 `update` 里按剩余时间逐步叠一层透明相纸色。
   - 更稳的做法：让**倒计时只在你还没贴的照片上**生效（`ctx.photos.placedCount` 增长后就不算），避免玩家已经贴好的通道突然消失。
3. **登高后拍照**：在高处拍一个主体（`createMirrorSubject`），`kind: 'hall'`。

### 第四章「最后一帧」——循环门 + 观测镜 + 传送面，回到第一章房间

**目标**：用观测镜看到线索 → 循环门把玩家送到「第一章的房间」→ 完成闭环。

1. **回到第一章的房间**：最省事的做法是**复用第一章的 `Level` 类**：
   ```ts
   import { Level } from '../level';
   class FinaleWorld extends Level { /* 覆盖 / 追加内容 */ }
   ```
   `Level extends WorldBase`，所以它满足 `ChapterWorld`。第四章可以继承 `Level` 再加新内容，或者把第一章整体搬过来。
   - 如果继承 `Level`，注意 `Level` 的 `update()` 已经写了一堆第一章逻辑，需要覆写 `update` 时先 `super.update(dt, elapsed)`。
   - 更干净的做法：把 `Level` 的建造逻辑抽成一个可复用的 `buildCh1Room(world)` 函数，两章各自调用。目前 `Level` 还是一个类——如果想更干净，可以把 `Level` 的 build 拆成函数（**这属于改引擎侧的第一章代码，要非常小心**，第一章画面必须不变）。
2. **循环门传送**：`createLoopDoor` 建一对门，然后：
   ```ts
   { id: 'loopdoor2', handle: (ctx) => {
      world.loop.useDoor2();
      ctx.audio.door();
      ctx.loopTeleport({
        position: [1.8, 1.05, 3.55],   // 落点（第一章房间坐标）
        yaw: 0,
        pitch: -0.02,
        hold: 600,
        toast: '你回到了 ROOM 043。',
        onComplete: () => ctx.setStage(6),
      });
  } }
   ```
   `ctx.loopTeleport` 是引擎提供的（淡出 → 传送 → 淡入），不需要自己写。
3. **观测镜**：`createSight` + `createSightMarkers` + `createBridge`，与第一章完全一样。`onAligned` 里除了 `bridge.form()`，还可以 `ctx.setStage(...)`。
4. **传送面**：`createPortalSurface` 建一个，`accepts: ['final']`。终局演出用 `createExitDoor` + `updateEndingCinematic`。
5. **终局**：`ending.finale: true`（或放在 `CHAPTERS` 最后），`ending.screen` 写终局文案。

---

## 13. 常见的坑

1. **`index` 与数组下标不一致** → 解锁错乱、罗马数字标题错、终局判定错。注册时务必对齐。
2. **`objectives` 数组长度不够** → 阶段推进后目标文案停在最后一项。索引 = 阶段号，最保险是让数组长度 = 最大阶段号 + 1。
3. **`kindTags` 缺 key** → 相册里显示 `undefined`。`kind` 和 `kindTags` 要一一对应。
4. **`markerTips` 没赋值给 `sight.definition`** → 观测镜永远对不齐。
5. **`batchStaticBoxes()` 没调用** → draw call 暴增，帧率掉。
6. **墙忘了 `placeable: false`** → 玩家能把照片贴在不该贴的地方，抢走传送面的判定。
7. **`placementReject` 返回了非 null** → 该传送面变成「硬拒绝」，普通贴放也没了。只想加提示就返回提示字符串，只想按普通贴放就返回 `null`。
8. **主体挨得太近** → 射线总是命中最近的那面镜子，另一个主体永远拍不到。第二个主体要拉开距离或换朝向。
9. **`createCrate` 的箱子没有 `placeable`** → 它会被当成可贴照片的表面。要贴就别用 crate，或在 `addProp` 后从 `placeableMeshes` 里移除。
10. **`PhotoKind` 用了 `'plain'` 以外的自定义值但没在 `PhotoCopy` 里配标签** → 同第 3 条。
11. **旁白 key 不在 `narration-lines.json` 里** → 不播（静默）。JSON 里也要给这一章建命名空间，否则 `lines` 为空。
12. **`dispose()` 不调用** → 切章时 Three 几何体/贴图泄漏。继承 `WorldBase` 就自动有；自己实现 `ChapterWorld` 的话必须自己写。
13. **在 `shoot()` 之后立刻读 DOM** → 取景器的实时刷新每 0.09s 会覆盖一次文案，所以「拍摄瞬间」的文案只有一瞬间。要断言拍摄文案，必须在**同一个同步调用**里 `shoot()` + 读 DOM。
14. **以为第一拍之后还能直接拍第二张** → 引擎在拍摄后 0.5s 会**退出取景器**并进入 3 秒显影（还会冻结玩家）。要继续拍必须 `skipDevelop()` + 重新 `viewfinder(true)`。

---

## 14. 验证流程

```sh
npx tsc --noEmit        # 类型检查
npm run build           # 生产构建
node scripts/verify-ch1.mjs            # 第一章端到端通关（会覆盖 shots/）
node scripts/verify-ch1.mjs --template # 模板章节端到端通关（会覆盖 shots/）
node scripts/check-viewfinder-copy.mjs # 回归：拍照后的取景器文案
```

`verify-ch1.mjs` 用 Playwright 真实驱动第一章：点击拿相机 → 取景器对准镜子 → 按 E 拍照 → 按 G 贴照片 → 走进通道 → 上平台 → 用观测镜 → 生成桥 → 点红门 → 走进白光 → 结局界面出现。

`check-viewfinder-copy.mjs` 断言第一章的拍照文案没变：
拍到铜框镜子 → 「走廊已拍下」/「正在冲印走廊照片」；拍到空墙 → 「已拍照」/「正在显影…」。

**新章节的验证**：复制 `scripts/verify-ch1.mjs`，改里面的章节 id 与操作序列。

> 验证脚本需要 dev server 在 `http://127.0.0.1:5173/` 上。脚本会自行判断是否已有在跑的
> dev server：有就复用，没有就自己拉一个（结束时只关自己拉的那个）。

---

## 15. 文件位置速查

| 内容 | 路径 |
|---|---|
| 契约（类型定义） | `src/chapter.ts` |
| 世界基类 + 预制件 | `src/world-base.ts` |
| 章节注册表 | `src/chapters/index.ts` |
| 章节模板 | `src/chapters/_template.ts` |
| 第一章实现（参考范例） | `src/chapters/ch1.ts` |
| 第一章世界（旧 `level.ts`） | `src/level.ts` |
| 引擎 | `src/game.ts` |
| 照片系统 | `src/photos.ts` |
| UI | `src/ui.ts` |
| 旁白 | `src/narration.ts` + `src/narration-lines.json` |
| 配乐 | `src/audio.ts` |
| 本文档 | `docs/chapters.md` |
