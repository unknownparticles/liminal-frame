/**
 * LIMINAL FRAME v6 — 7-Level Registry (36–44 min first-time play)
 * Every level has a distinct spatial structure, bespoke landmark, and real mechanic interplay.
 */
import { buildLevel1 } from './level1.js';
import { buildLevel2, buildLevel3, buildLevel4 } from './levels234.js';
import { buildLevel5, buildLevel6, buildLevel7 } from './levels567.js';

export const LEVELS = [
  {
    id: 1,
    num: '01',
    titleEn: 'FIRST LIGHT',
    titleZh: '初光',
    subtitleEn: 'Postcards, Real Photos & Carving the Sky',
    estMinutes: '4–5 min',
    build: buildLevel1,
    hints: [
      { tier: 1, en: 'No camera yet? Look for the postcard resting on the wooden crate near the gap.', zh: '还没相机？看看缺口旁木箱上的石桥明信片。' },
      { tier: 2, en: 'Photograph the real stairs on the right islet, then look straight up at empty sky to create a wall-cutter.', zh: '拍下右侧小岛的真实石梯上高台，再抬头拍纯天空切开米色石墙。' },
      { tier: 3, en: 'Stand at the gap, hold RMB to align your photo, and LMB to develop. On Island C, grab the bonus paper to cut the left secret wall for the Relic, then use the bench postcard!', zh: '站在缺口按住右键对准照片、左键生成。到 C 岛后可先拿额外相纸切开左侧暗墙拿星辉，再用长椅明信片跨过最后缺口！' },
    ],
    narratorLines: {
      start: [{ en: "Oh wonderful, another tourist with zero depth perception. Grab the postcard on the crate.", zh: "太好了，又来一个毫无空间感的游客。去木箱上拿那张明信片吧。", mood: "snark" }],
    },
    objectiveFn(s) {
      if (!s.flags.bridge1) {
        return s.heldPhoto
          ? ['Walk to the gap · Hold RMB to align photo · LMB to develop', '走到缺口边 · 按住右键举起照片对准 · 左键生成石桥']
          : ['Pick up the stone-bridge postcard on the wooden crate', '去前方木箱上拿起石桥明信片'];
      }
      if (!s.hasCamera) return ['Cross your stone bridge and pick up the Camera', '走过石桥，拿起广场中央的相机与相纸'];
      if (!s.flags.stairs && s.playerPos.y < 2.5) {
        return s.heldPhoto
          ? ['Hold RMB to aim the stairs photo at the high terrace · LMB to develop', '按住右键将楼梯照片对准高台缺口 · 左键生成楼梯']
          : ['Hold RMB to photograph the real stone stairs on the right islet', '按住右键瞄准右侧小岛的真实石梯，左键拍下它'];
      }
      if (!s.flags.gateWall && s.playerPos.z > -32) {
        return s.heldPhoto
          ? ['Hold RMB to align sky photo on the cream stone wall · LMB to cut', '按住右键将天空照片对准米色石墙 · 左键切出门洞']
          : ['Look up & photograph empty sky (RMB + LMB) to create a wall cutter', '抬头拍一张纯天空照片（右键瞄准+左键），用来切开石墙'];
      }
      if (!s.flags.bridge2) {
        if (s.heldPhoto?.isSkyCutter) return ['Align sky photo on the left secret cream wall · LMB to cut', '将天空照片对准左侧米色暗墙 · 左键切开找星辉'];
        if (s.heldPhoto) return ['Hold RMB to aim the postcard at the final gap · LMB to develop', '按住右键把明信片对准最后缺口 · 左键生成石桥'];
        return ['Grab the bench postcard for the final gap (or cut the left secret wall!)', '去长椅拿最后一张明信片跨过缺口（也可先切开左侧暗墙拿星辉）'];
      }
      return ['Cross the final bridge and claim the Golden Crown!', '走过最后一座石桥，触碰金色王冠通关！'];
    },
  },
  {
    id: 2,
    num: '02',
    titleEn: 'THE ENDLESS ARCADE',
    titleZh: '无尽拱廊',
    subtitleEn: 'Cut a Window to Frame What Lies Behind',
    estMinutes: '5–6 min',
    build: buildLevel2,
    hints: [
      { tier: 1, en: 'You only have 2 paper! Notice the cream partition wall on the right side of the arcade — something is hiding behind it.', zh: '你只有 2 张相纸！注意拱廊右侧的米色隔墙，后面藏着东西。' },
      { tier: 2, en: 'Shoot empty sky (Paper 1) to cut a peephole through the East cream wall. Then photograph the real stone staircase THROUGH the hole you just carved (Paper 2)!', zh: '先抬头拍天空（第 1 张）切开东侧米色墙开窗，再透过洞口拍下外面小岛的石梯（第 2 张）！' },
      { tier: 3, en: 'Carry the stair photo into the Sunken Rotunda and develop it facing North to climb to the Upper Arcade. Grab the left bench postcard for the Crown, or use the East paper refill to photograph the East bridge for Relic #2!', zh: '把石梯照片带到下沉圆厅朝北显影登上上层拱廊。左侧长椅明信片通向王冠，东侧补充相纸可拍东侧石桥拿 2 号星辉！' },
    ],
    narratorLines: {
      start: [{ en: "An endless sunlit arcade and only TWO sheets of paper. Don't waste one on a selfie.", zh: "一条无尽阳光拱廊，只有两张相纸。千万别浪费来自拍。", mood: "snark" }],
      cut_wall: [{ en: "A skylight window! Now frame the staircase hiding behind that wall.", zh: "好一扇窥视窗！现在透过洞口把后面藏着的石梯拍下来。", mood: "impressed" }],
    },
    objectiveFn(s) {
      if (!s.hasCamera) return ['Walk down the Endless Arcade and pick up the Camera (2 Paper)', '沿着无尽拱廊向前，拿起相机与 2 张相纸'];
      if (!s.flags.l2_peep_wall) {
        return s.heldPhoto?.isSkyCutter
          ? ['Align sky photo on the East cream partition wall · LMB to carve a window', '将天空照片对准东侧米色隔墙 · 左键切出窥视窗']
          : ['Look up & photograph empty sky (Paper 1) to cut a window in the East wall', '抬头拍纯天空（第 1 张相纸），切开东侧米色墙'];
      }
      if (!s.flags.l2_stairs && s.playerPos.y < 2.4) {
        return s.heldPhoto
          ? ['Carry your stair photo to the Sunken Rotunda (North) and develop it!', '把石梯照片带到北方下沉圆厅，朝北显影登上上层拱廊！']
          : ['Look THROUGH your cut window and photograph the stone staircase (Paper 2)', '透过刚切开的窗口，拍下外面小岛的真实石梯（第 2 张相纸）'];
      }
      if (!s.flags.l2_bridge2) {
        return s.heldPhoto
          ? ['Hold RMB to aim your bridge photo at the final gap · LMB to develop', '按住右键将石桥照片对准缺口 · 左键显影']
          : ['Grab the left bench postcard for the final gap (or East paper + bridge for Relic #2)', '去左侧长椅拿明信片跨过最后缺口（东侧可拍石桥拿 2 号星辉）'];
      }
      return ['Cross into the Pavilion and claim the Golden Crown!', '走入凉亭，触碰金色王冠通关！'];
    },
  },
  {
    id: 3,
    num: '03',
    titleEn: 'THE TURNING ARCH',
    titleZh: '旋转之拱',
    subtitleEn: 'Crank-Rotated Photography & Jammed Counterweights',
    estMinutes: '5–6 min',
    build: buildLevel3,
    hints: [
      { tier: 1, en: 'Turn Crank #1 [E] to align the entry bridge. (Tip: before turning it, the bridge already connects the East spur to Relic #3 on the West!)', zh: '按 [E] 摇动 1 号转柄对齐入口石桥。（提示：未摇动时，石桥正好连接东侧栈道与西侧 3 号星辉！）' },
      { tier: 2, en: 'Inside the Escher Double-Arch Courtyard, turn Crank #2 [E] ONCE so the staircase on the East turntable faces away from you, THEN photograph it (Paper 1)!', zh: '进入埃舍尔双拱庭院后，先按 [E] 摇动 2 号转柄一次让石梯转正，再拍下它（第 1 张相纸）！' },
      { tier: 3, en: 'Climb to the Upper Escher Summit. Crank #3 is jammed by a cream counterweight — shoot empty sky (Paper 2) to slice the counterweight, pull Crank #3 [E], and cross to the Crown!', zh: '登上埃舍尔高台后，3 号转柄被米色配重石卡死——拍天空（第 2 张相纸）切掉配重石，摇动 3 号转柄即可通向王冠！' },
    ],
    narratorLines: {
      start: [{ en: "Welcome to the Turning Arch. Remember: rotate FIRST, photograph SECOND. I know, order of operations is scary.", zh: "欢迎来到旋转之拱。记住：先转柄、再拍照。我知道，顺序思考有点吓人。", mood: "snark" }],
      crank: [{ en: "Stone gears grinding on cue. Escher would be proud, or litigious.", zh: "石齿轮准时转动。埃舍尔会很欣慰，或者寄来律师函。", mood: "impressed" }],
    },
    objectiveFn(s) {
      if (!s.hasCamera) return ['Pick up the Camera (2 Paper) in the Entry Plaza', '拿起入口广场的相机与 2 张相纸'];
      if (s.playerPos.z > -12.5) return ['Pull Crank #1 [E] to swing the entry bridge North, then cross (East spur reaches Relic #3 when E-W!)', '按 [E] 摇动 1 号转柄对齐石桥并走过去（东西向时可经东侧栈道拿 3 号星辉）'];
      if (!s.flags.l3_stairs && s.playerPos.y < 2.4) {
        return s.heldPhoto
          ? ['Develop your rotated staircase photo facing North to climb the Escher Summit', '朝北显影你拍下的转向石梯，登上埃舍尔高台']
          : ['Turn Crank #2 [E] on the East edge to rotate the turntable stair, then photograph it (Paper 1)', '先按 [E] 摇动 2 号转柄转正东侧石梯，再拍下它（第 1 张相纸）'];
      }
      if (!s.flags.l3_counterweight) {
        return s.heldPhoto?.isSkyCutter
          ? ['Aim your sky photo at the jammed cream counterweight left of Crank #3 · LMB to slice!', '将天空照片对准 3 号转柄左侧的米色配重石 · 左键切掉！']
          : ['Shoot empty sky (Paper 2) to slice the cream counterweight jamming Crank #3', '抬头拍纯天空（第 2 张相纸），切掉卡住 3 号转柄的米色配重石'];
      }
      return ['Pull Crank #3 [E] to swing the final drawbridge and claim the Crown!', '按 [E] 摇动 3 号转柄放下终局石桥，触碰金色王冠！'];
    },
  },
  {
    id: 4,
    num: '04',
    titleEn: 'THE DRAINED POOL',
    titleZh: '干涸泳池',
    subtitleEn: 'Forced-Perspective Scaling & Crank-Aligned Mirages',
    estMinutes: '5–6 min',
    build: buildLevel4,
    hints: [
      { tier: 1, en: 'See the tiny 1:2.5 miniature stone ramp on the East pool plinth? Photograph it up close — forced perspective enlarges it 2.5x!', zh: '看到东侧底座上的 1:2.5 迷你石坡模型了吗？近距离拍下它——强制透视会把它放大 2.5 倍！' },
      { tier: 2, en: 'Develop your Giant Ramp across the pool chasm to reach the Upper Pool Gallery. Up top, turn Crank #1 [E] BEFORE standing on the Eye Tile!', zh: '把巨型坡道显影到泳池缺口爬上上层回廊。到楼上后，必须先摇动 1 号转柄 [E]，再站到眼睛石砖上！' },
      { tier: 3, en: 'With Crank #1 turned once, stand on the Eye Tile so the Mirage Bridge shimmers solid, photograph it (Paper 2), and develop it right there! Grab the West bench postcard for Relic #4.', zh: '摇动 1 号转柄一次后站上眼睛石砖，拍下浮现的虚幻石桥（第 2 张）并原地显影固化！西侧长椅明信片可拿 4 号星辉。' },
    ],
    narratorLines: {
      start: [{ en: "A drained liminal pool hall. No lifeguards, no water, just one suspiciously cute tabletop ramp.", zh: "一座干涸的阈限泳池大厅。没救生员也没水，只有桌上一个可疑的迷你小坡道。", mood: "snark" }],
    },
    objectiveFn(s) {
      if (!s.hasCamera) return ['Pick up the Camera (2 Paper) on the drained pool deck', '在干涸泳池甲板拿起相机与 2 张相纸'];
      if (!s.flags.l4_stairs && s.playerPos.y < 2.4) {
        return s.heldPhoto
          ? ['Walk to the North pool edge and develop your 2.5x Giant Ramp!', '走到泳池北沿，显影你的 2.5 倍巨型石坡爬出泳池！']
          : ['Photograph the 1:2.5 Miniature Ramp on the East plinth (Paper 1) to scale it 2.5x!', '近距离拍下东侧底座的 1:2.5 迷你石坡模型（第 1 张相纸）！'];
      }
      if (!s.flags.l4_bridge1 && s.playerPos.z > -35) {
        return s.heldPhoto
          ? ['Develop your Mirage Bridge photo from the Eye Tile to bake it solid!', '站在眼睛石砖原地显影幻象石桥照片，将它固化为实体！']
          : ['Turn Crank #1 [E] to align the Mirage Bridge, then stand on the Eye Tile & photograph it (Paper 2)', '先按 [E] 摇动 1 号转柄对准幻象石桥，再站上眼睛石砖拍下它（第 2 张）'];
      }
      return ['Cross the baked Mirage Bridge to the Crown Deck! (West bench postcard unlocks Relic #4)', '走过固化的幻象石桥领取王冠！（西侧长椅明信片可拿 4 号星辉）'];
    },
  },
  {
    id: 5,
    num: '05',
    titleEn: 'THE RECURSIVE BELLTOWER',
    titleZh: '递归钟楼',
    subtitleEn: 'Photograph Your Own Placed Terrain to Climb the Sky',
    estMinutes: '5–7 min',
    build: buildLevel5,
    hints: [
      { tier: 1, en: 'There is NO tall staircase in this level! Place Postcard #1 to reach Tier 2, then turn around and photograph YOUR OWN newly-placed staircase!', zh: '这一关没有任何高楼梯！先用明信片搭好 1 层楼梯，再回头拍下你自己刚生成的楼梯！' },
      { tier: 2, en: 'Repeat the recursion: climb to Tier 2, develop Stair #2 to reach Tier 3, then photograph Stair #2 (Paper 2) and develop Stair #3 to reach the Belfry Summit! Turn Crank #1 on Tier 3 for Relic #5.', zh: '继续套娃：在 2 层显影第 2 段楼梯，再拍下第 2 段楼梯（第 2 张相纸）带到 3 层显影登上钟楼顶层！3 层 1 号转柄通向 5 号星辉。' },
      { tier: 3, en: 'At the Belfry Summit (Tier 4), shoot empty sky (Paper 3) to slice the cream keystone jamming Crank #2, then pull Crank #2 [E] to swing the final bridge!', zh: '到 4 层钟楼顶后，拍天空（第 3 张相纸）切掉卡住 2 号转柄的米色锁石，摇动 2 号转柄即可过桥领王冠！' },
    ],
    narratorLines: {
      start: [{ en: "Four tiers high and one measly stair postcard. Hope you understand recursion better than my therapist.", zh: "四层高塔，只有一张寒酸的短梯明信片。希望你比我的心理医生更懂递归。", mood: "snark" }],
    },
    objectiveFn(s) {
      if (!s.flags.l5_bridge1) {
        return s.heldPhoto
          ? ['Develop Postcard #1 facing North to build the Tier-1 Stair', '朝北显影明信片，搭出 1 层石梯']
          : ['Grab Postcard #1 on the crate & the Camera (3 Paper) on the right', '拿起木箱上的楼梯明信片与右侧的相机（3 张相纸）'];
      }
      if (!s.hasCamera) return ['Pick up the Camera (3 Paper) before climbing!', '先拿起右侧的相机与 3 张相纸！'];
      if (s.playerPos.y < 4.5) {
        return s.heldPhoto
          ? ['Climb to Tier 2 and develop your recursive stair photo to reach Tier 3!', '走上 2 层，朝北显影递归楼梯照片登上 3 层钟楼！']
          : ['Step back & photograph YOUR OWN Tier-1 Stair (Paper 1)!', '退一步拍下你自己刚生成的 1 层楼梯（第 1 张相纸）！'];
      }
      if (s.playerPos.y < 7.0) {
        return s.heldPhoto
          ? ['Climb to Tier 3 and develop Stair #3 to reach the Belfry Summit! (Crank #1 opens Relic #5)', '上到 3 层显影第 3 段楼梯登上顶层！（3 层 1 号转柄通向 5 号星辉）']
          : ['Photograph your Tier-2 Stair (Paper 2) to climb from Tier 3 to the Belfry Summit!', '拍下 2 层楼梯（第 2 张相纸），用来从 3 层爬上钟楼顶层！'];
      }
      if (!s.flags.l5_keystone) {
        return s.heldPhoto?.isSkyCutter
          ? ['Aim sky photo at the cream keystone left of Crank #2 · LMB to slice!', '将天空照片对准 2 号转柄左侧的米色锁石 · 左键切掉！']
          : ['Shoot empty sky (Paper 3) to slice the cream keystone jamming Crank #2', '抬头拍纯天空（第 3 张相纸），切掉卡住 2 号转柄的米色锁石'];
      }
      return ['Pull Crank #2 [E] to swing the Bell-Rope Bridge and claim the Crown!', '按 [E] 摇动 2 号转柄放下钟索桥，触碰金色王冠！'];
    },
  },
  {
    id: 6,
    num: '06',
    titleEn: 'THE FLOATING DOORWAY',
    titleZh: '浮空之门',
    subtitleEn: 'Temporal Film Rewind Paradox & Portal Doorways',
    estMinutes: '6–7 min',
    build: buildLevel6,
    hints: [
      { tier: 1, en: 'Notice the Gold Temporal Film (+1 ⏳)! Photos taken on Gold Film STAY IN YOUR HAND even when you hold [R] to rewind the world!', zh: '注意金箔时序相纸（+1 ⏳）！用它拍的照片在你按住 [R] 倒带世界时依然会留在手里！' },
      { tier: 2, en: 'Use your Regular Paper to sky-cut a window in the Curtain Wall (breaking the top walkway). Look THROUGH the hole and photograph the distant Floating Doorway onto your Gold Temporal Film!', zh: '先用普通相纸拍天空切开幕墙（顶部步道会断开），再透过洞口用金箔相纸拍下远方的浮空之门！' },
      { tier: 3, en: 'Now HOLD [R] to rewind and HEAL the Curtain Wall while keeping your Portal Photo! Climb the West steps across the healed wall to the East Terrace, develop the Portal Doorway, and STEP THROUGH IT!', zh: '接着按住 [R] 倒带复原幕墙（传送门照片会留在手中）！走西侧台阶跨过复原的墙顶到东侧露台，显影浮空之门并直接走进去！' },
    ],
    narratorLines: {
      start: [{ en: "Thirty meters of empty clouds and a glowing doorway on the far spire. Good luck bridging THAT.", zh: "三十米云海和对面孤峰上的一扇发光石门。祝你好运，这可搭不了桥。", mood: "snark" }],
    },
    objectiveFn(s) {
      if (!s.hasCamera || (s.temporalPaper === 0 && !s.heldPhoto?.temporal && !s.flags.l6_portal_placed)) {
        return ['Pick up the Camera (1 Regular Paper) AND the Gold Temporal Film (+1 ⏳)', '拿起左侧相机（1 张普通相纸）和右侧的金箔时序相纸（+1 ⏳）'];
      }
      if (!s.flags.l6_portal_placed && !s.heldPhoto?.portalDest) {
        if (!s.flags.l6_curtain_wall) {
          return s.heldPhoto?.isSkyCutter
            ? ['Aim sky photo at the Curtain Gallery Wall · LMB to carve a peephole', '将天空照片对准幕墙 · 左键切出窥视窗']
            : ['Shoot empty sky (Regular Paper) to cut a window through the Curtain Wall', '抬头拍纯天空（普通相纸），切开幕墙露出远方的门'];
        }
        return ['Look THROUGH the cut hole & photograph the distant Floating Doorway (Gold Temporal Film!)', '透过切开的洞口，用金箔时序相纸拍下远方的浮空之门！'];
      }
      if (s.heldPhoto?.portalDest && s.flags.l6_curtain_wall) {
        return ['HOLD [R] to Rewind & HEAL the Curtain Wall — your Gold Temporal Photo stays in hand!', '按住 [R] 倒带复原幕墙顶部步道——金箔传送门照片会留在你手里！'];
      }
      if (s.heldPhoto?.portalDest) {
        return ['Climb the West steps across the healed wall to the East Terrace & develop the Portal Doorway!', '走西侧台阶跨过复原的幕墙到东侧露台，显影浮空传送门！'];
      }
      if (!s.flags.l6_portal_used) {
        return ['STEP STRAIGHT THROUGH your glowing Portal Doorway to cross the cloud sea!', '直接走进你显影出的发光传送门，横穿云海！'];
      }
      if (!s.flags.l6_bridge2) {
        return s.heldPhoto
          ? ['Develop the Spire Postcard across the final gap to the Crown!', '将尖塔明信片显影到最后缺口通向王冠！']
          : ['Grab the left bench postcard for the Crown (or East crate postcard for Relic #6!)', '拿左侧长椅明信片通向王冠（东侧木箱明信片可拿 6 号星辉！）'];
      }
      return ['Cross the final bridge and claim the Golden Crown!', '走过最后一座石桥，触碰金色王冠通关！'];
    },
  },
  {
    id: 7,
    num: '07',
    titleEn: 'THE HORIZON SANCTUARY',
    titleZh: '地平线圣殿',
    subtitleEn: 'Grand Synthesis: Cut, Scale, Crank, Mirage & Portal',
    estMinutes: '6–7 min',
    build: buildLevel7,
    hints: [
      { tier: 1, en: 'Cross with Postcard #1 and grab the Camera (3 Paper + 1 Gold Film). In the Forecourt, sky-cut the East Veil Wall (Paper 1) to reveal a 1:2.5 Miniature Horizon Ramp!', zh: '用明信片过桥拿相机（3 常规 + 1 金箔）。在前庭先拍天空（第 1 张）切开东侧幕墙，露出 1:2.5 迷你地平线石坡！' },
      { tier: 2, en: 'Photograph the Miniature Ramp (Paper 2 -> 2.5x Giant Ramp) to climb to the Turntable Terrace. Pull Crank #1 [E] to align BOTH the Mirage Skyway AND Relic #7 catwalk, then shoot the Mirage from the Eye Tile (Paper 3)!', zh: '拍下迷你石坡（第 2 张→放大 2.5 倍）登上转盘露台。摇动 1 号转柄 [E] 同时对齐幻象天桥和 7 号星辉栈道，站眼睛石砖拍下幻象固化（第 3 张）！' },
      { tier: 3, en: 'On the Threshold Balcony, frame the distant Horizon Portal Doorway onto your Gold Film, develop the Portal right on the balcony, and STEP THROUGH IT to the Horizon Summit Crown!', zh: '到边界露台后，用金箔相纸拍下远方的地平线传送门，在露台显影并直接走进去，直达地平线圣殿领终极王冠！' },
    ],
    narratorLines: {
      start: [{ en: "The Horizon Sanctuary. Every trick you've learned in one grand finale. Try not to embarrass both of us.", zh: "地平线圣殿。你学过的所有本事一次大考。尽量别让咱俩一起丢脸。", mood: "snark" }],
      complete_fast: [{ en: "Cut, scaled, cranked, baked, and teleported to the horizon. Okay fine — I'm genuinely impressed.", zh: "切墙、透视放大、转柄、固化幻象、传送门一气呵成。好吧，我真的服了。", mood: "impressed" }],
    },
    objectiveFn(s) {
      if (!s.flags.l7_bridge1) {
        return s.heldPhoto
          ? ['Develop Postcard #1 over Gap 1 to reach the Sanctuary Forecourt', '将明信片显影到缺口 1 进入圣殿前庭']
          : ['Pick up Postcard #1 on the wooden crate', '去木箱上拿起入口明信片'];
      }
      if (!s.hasCamera) return ['Pick up the Camera (3 Paper + 1 Gold Film) in the Forecourt', '拿起前庭中央的相机（3 常规相纸 + 1 金箔相纸）'];
      if (!s.flags.l7_veil_wall) {
        return s.heldPhoto?.isSkyCutter
          ? ['Aim sky photo at the East cream Veil Wall · LMB to reveal the Miniature Ramp!', '将天空照片对准东侧米色幕墙 · 左键切开露出迷你石坡！']
          : ['Shoot empty sky (Paper 1) to cut the East Veil Wall hiding the Miniature Ramp', '抬头拍纯天空（第 1 张相纸），切开东侧幕墙'];
      }
      if (!s.flags.l7_stairs && s.playerPos.y < 2.5) {
        return s.heldPhoto
          ? ['Develop your 2.5x Giant Horizon Ramp facing North to climb to the Turntable Terrace!', '朝北显影 2.5 倍巨型地平线石坡，登上转盘露台！']
          : ['Photograph the 1:2.5 Miniature Horizon Ramp (Paper 2) to enlarge it 2.5x!', '拍下东侧 1:2.5 迷你石坡（第 2 张相纸）触发 2.5 倍强制透视！'];
      }
      if (!s.flags.l7_bridge1_mirage && s.playerPos.z > -45) {
        return s.heldPhoto
          ? ['Develop the Mirage Skyway photo from the Eye Tile to bake it solid!', '站在眼睛石砖原地显影幻象天桥固化它！']
          : ['Pull Crank #1 [E] (also unlocks Relic #7 West!), then photograph the Mirage from the Eye Tile (Paper 3)', '摇动 1 号转柄 [E]（同时解锁西侧 7 号星辉！），站眼睛石砖拍下幻象天桥（第 3 张）'];
      }
      if (!s.flags.l7_portal_used) {
        if (s.flags.l7_portal_placed) return ['STEP THROUGH your glowing Portal Doorway to the Horizon Summit!', '直接走进你显影的发光传送门，直达地平线圣殿！'];
        return s.heldPhoto?.portalDest
          ? ['Step back onto the Threshold Balcony & develop the Horizon Portal Doorway!', '在边界露台上显影地平线传送门！']
          : ['Frame & photograph the distant Horizon Portal Doorway across the clouds (Gold Film!)', '隔着云海拍下远方的地平线传送门（金箔相纸！）'];
      }
      return ['Walk beneath the Horizon Sanctuary Arch and claim the Final Crown!', '步入地平线圣殿拱门，触碰终极王冠通关！'];
    },
  },
];
