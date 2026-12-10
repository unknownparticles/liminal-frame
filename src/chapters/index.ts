import type { ChapterDefinition } from '../chapter';
import { chapter1 } from './ch1';
import { chapter2 } from './ch2';
import { chapter3 } from './ch3';
import { chapter4 } from './ch4';
import { templateChapter } from './_template';

/**
 * 章节注册表（顺序 = 章节顺序，索引即章节号）。
 *
 * 新增章节时：写一个 `src/chapters/chN.ts`，导出 `ChapterDefinition`，
 * 然后在这里按顺序追加即可。引擎会在标题画面自动生成章节选择列表。
 */
export const CHAPTERS: ChapterDefinition[] = [
  chapter1,
  chapter2,
  chapter3,
  chapter4,
];

/**
 * 全部已注册的章节（含不进入章节列表的模板）。
 * 仅供自动化验证使用（`window.__lf.gotoId('template')`）。
 */
export const ALL_CHAPTERS: ChapterDefinition[] = [
  ...CHAPTERS,
  templateChapter,
];

export { chapter1, chapter2, chapter3, chapter4, templateChapter };
