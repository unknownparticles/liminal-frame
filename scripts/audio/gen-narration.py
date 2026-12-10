#!/usr/bin/env python3
"""用 MiniMax 语音接口批量生成游戏旁白。

用法：
  python3 scripts/audio/gen-narration.py --chapter ch1
  python3 scripts/audio/gen-narration.py --chapter ch2 --lang zh
  python3 scripts/audio/gen-narration.py --chapter ch1 --force

台词来源：src/narration-lines.json（兼容两种结构）
  扁平： { "line": { "zh": "...", "en": "..." } }
  分组： { "ch1": { "line": { "zh": "...", "en": "..." } } }

输出：audio-src/narration/{lang}/{chapter}/{line}.mp3
已存在的文件默认跳过；生成失败会汇总并以非零状态退出。
"""
import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

VOICES = {
    "zh": {"voice_id": "female-chengshu", "speed": 0.92, "emotion": "neutral"},
    "en": {"voice_id": "English_Graceful_Lady", "speed": 0.92, "emotion": "neutral"},
}
BATCH = 10
TOOL = "connector__matrix__batch_text_to_audio"


def run(cmd, timeout=600):
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if result.returncode != 0:
        raise RuntimeError(f"命令失败 {' '.join(cmd[:4])}…: {result.stderr.strip()[:400]}")
    return result.stdout


def load_lines(path: Path, chapter: str):
    data = json.loads(path.read_text())
    sample = next(iter(data.values()), None)
    grouped = isinstance(sample, dict) and not {"zh", "en"} & set(sample or {})
    if grouped:
        if chapter not in data:
            raise SystemExit(f"台词文件里没有章节 {chapter}，现有：{list(data)}")
        entry = data[chapter]
        # 章节命名空间：{ "milestones": {...}, "lines": { "line": { "zh": ..., "en": ... } } }
        return entry["lines"] if "lines" in entry else entry
    return data


def download(node_id: str, target: Path):
    info = json.loads(run(["mcode-tools", "get_asset_url", node_id], timeout=180))
    url = info["download_url"]
    target.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["curl", "-sSL", "--fail", url, "-o", str(target)], check=True, timeout=300)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", required=True)
    parser.add_argument("--lines", default="src/narration-lines.json")
    parser.add_argument("--out", default="audio-src/narration")
    parser.add_argument("--lang", choices=["zh", "en"], action="append")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    lines = load_lines(Path(args.lines), args.chapter)
    langs = args.lang or ["zh", "en"]
    out_root = Path(args.out)
    failures = []
    made = 0

    for lang in langs:
        todo = []
        for name, text in lines.items():
            sentence = (text or {}).get(lang)
            if not sentence:
                continue
            target = out_root / lang / args.chapter / f"{name}.mp3"
            if target.exists() and not args.force:
                continue
            todo.append((name, sentence, target))
        print(f"[{args.chapter}/{lang}] 待生成 {len(todo)} 条（已有 {len(lines) - len(todo)} 条）")

        for start in range(0, len(todo), BATCH):
            chunk = todo[start:start + BATCH]
            requests = [
                {
                    "text": sentence,
                    "voice_id": VOICES[lang]["voice_id"],
                    "speed": VOICES[lang]["speed"],
                    "emotion": VOICES[lang]["emotion"],
                    "output_file": f"{args.chapter}__{lang}__{name}.mp3",
                }
                for name, sentence, _ in chunk
            ]
            with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as fh:
                json.dump({"requests": requests}, fh, ensure_ascii=False)
                args_file = fh.name
            print(f"  调用接口：{len(requests)} 条 …", flush=True)
            payload = json.loads(run(["mcode-tools", "connector", "call", TOOL, "--args-file", args_file]))
            by_file = {item["file_name"]: item for item in payload.get("success_items", [])}
            for item in payload.get("failed_items", []):
                failures.append(f"{lang}: {item}")
            for name, _, target in chunk:
                key = f"{args.chapter}__{lang}__{name}.mp3"
                hit = by_file.get(key)
                if not hit:
                    failures.append(f"{lang}/{name}: 接口未返回该条")
                    continue
                try:
                    download(hit["node_id"], target)
                    made += 1
                    print(f"    ✓ {target}")
                except Exception as err:  # noqa: BLE001
                    failures.append(f"{lang}/{name}: 下载失败 {err}")

    print(f"\n完成：新生成 {made} 条，失败 {len(failures)} 条")
    for line in failures:
        print(f"  ✗ {line}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
