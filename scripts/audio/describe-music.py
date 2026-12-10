#!/usr/bin/env python3
"""用 MiniMax 音频理解接口给配乐写一句描述，方便在两批候选里挑。

用法：
  python3 scripts/audio/describe-music.py audio-src/music/ch1.mp3 audio-src/music/ch1b.mp3
"""

import json
import subprocess
import sys
from pathlib import Path

TOOL = "connector__matrix__audios_understand"
PROMPT = (
    "Describe this music track in two or three sentences: genre, mood, main instruments, "
    "and whether there are any vocals, singing or spoken words. "
    "Finish with one line: 'LOOP:' followed by yes or no, saying whether it would loop well "
    "as quiet ambient background music for a slow puzzle game."
)


def run(cmd, timeout=600):
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if result.returncode != 0:
        raise RuntimeError(f"命令失败 {' '.join(cmd[:4])}…: {result.stderr.strip()[:400]}")
    return result.stdout


def main():
    files = [Path(p) for p in sys.argv[1:]]
    if not files:
        raise SystemExit("给出至少一个音频文件")
    entries = []
    for path in files:
        upload = json.loads(run(["mcode-tools", "upload_temp_url", str(path)], timeout=300))
        entries.append((path, upload["temp_url"]))
    for start in range(0, len(entries), 4):
        chunk = entries[start:start + 4]
        payload = {
            "audio_info": [{"url": url, "mime_type": "audio/mpeg", "prompt": PROMPT} for _, url in chunk]
        }
        arg_file = Path("/tmp/describe-music.json")
        arg_file.write_text(json.dumps(payload, ensure_ascii=False))
        out = json.loads(run(["mcode-tools", "connector", "call", TOOL, "--args-file", str(arg_file)]))
        for (path, _), result in zip(chunk, out.get("results", [])):
            heard = (result.get("description") or "").strip()
            print(f"== {path.name}  {'✓' if result.get('success') else '✗'}\n{heard}\n", flush=True)


if __name__ == "__main__":
    main()
