#!/usr/bin/env python3
"""用 MiniMax 音频理解接口逐条听写旁白，核对是否读错、漏读。

用法：
  python3 scripts/audio/qa-narration.py --chapter ch1
  python3 scripts/audio/qa-narration.py --chapter ch1 --lang zh

每条会上传到临时地址再送检（本地路径不能直接传）。输出「预期台词 / 实际听写」对照，
由人工判断；脚本只负责把差异摊开。
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

TOOL = "connector__matrix__audios_understand"
BATCH = 10


def run(cmd, timeout=600):
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if result.returncode != 0:
        raise RuntimeError(f"命令失败: {result.stderr.strip()[:400]}")
    return result.stdout


def load_lines(path: Path, chapter: str):
    data = json.loads(path.read_text())
    sample = next(iter(data.values()), None)
    grouped = isinstance(sample, dict) and not {"zh", "en"} & set(sample or {})
    if grouped:
        entry = data[chapter]
        # 章节命名空间：{ "milestones": {...}, "lines": { "line": { "zh": ..., "en": ... } } }
        return entry["lines"] if "lines" in entry else entry
    return data


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chapter", required=True)
    parser.add_argument("--lines", default="src/narration-lines.json")
    parser.add_argument("--dir", default="audio-src/narration")
    parser.add_argument("--lang", choices=["zh", "en"], action="append")
    args = parser.parse_args()

    lines = load_lines(Path(args.lines), args.chapter)
    prompt = {
        "zh": "请逐字转写这段中文语音，只输出转写文本本身，不要任何解释。",
        "en": "Transcribe this English speech verbatim. Output only the transcription, no commentary.",
    }
    problems = 0
    for lang in args.lang or ["zh", "en"]:
        entries = []
        for name, text in lines.items():
            clip = Path(args.dir) / lang / args.chapter / f"{name}.mp3"
            if not clip.exists() or not (text or {}).get(lang):
                continue
            upload = json.loads(run(["mcode-tools", "upload_temp_url", str(clip)], timeout=300))
            entries.append((name, text[lang], upload["temp_url"]))

        for start in range(0, len(entries), BATCH):
            chunk = entries[start:start + BATCH]
            payload = {"audio_info": [{"url": url, "mime_type": "audio/mpeg", "prompt": prompt[lang]}
                                      for _, _, url in chunk]}
            arg_file = Path("/tmp/qa-narration.json")
            arg_file.write_text(json.dumps(payload, ensure_ascii=False))
            out = json.loads(run(["mcode-tools", "connector", "call", TOOL, "--args-file", str(arg_file)]))
            results = out.get("results", [])
            for (name, expected, _), result in zip(chunk, results):
                heard = (result.get("description") or "").strip().replace("\n", " ")
                ok = result.get("success")
                flag = "✓" if ok else "✗"
                if not ok:
                    problems += 1
                print(f"[{lang}/{name}] {flag}\n  预期: {expected}\n  听写: {heard}")
    print(f"\n接口失败 {problems} 条")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
