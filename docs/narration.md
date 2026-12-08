# 旁白音频

游戏从 `public/narration/{zh,en}/` 按需加载 MP3。台词和字幕共用 `src/narration-lines.json`。试玩音频使用 [Qwen3 TTS](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice) 的 Serena 音色离线生成，两种语言使用同一个发音人。

## 使用语音接口重新生成

在执行环境中设置 [语音接口](https://web2.alunapi.top/docs) 的 `OPENAI_API_KEY`。使用语音技能的 `text_to_speech.py`，两种语言统一选择接口文档支持的 `alloy` 音色。

```sh
voice_jobs=$(mktemp /tmp/liminal-narration.XXXXXX)
voice_output=$(mktemp -d /tmp/liminal-narration-audio.XXXXXX)
python3 - "$voice_jobs" <<'PY'
import json
from pathlib import Path
import sys

lines = json.loads(Path("src/narration-lines.json").read_text())
with Path(sys.argv[1]).open("w") as jobs:
    for name, translations in lines.items():
        for language, text in translations.items():
            job = {"input": text, "out": f"{language}/{name}.mp3"}
            print(json.dumps(job, ensure_ascii=False), file=jobs)
PY
OPENAI_BASE_URL=https://web2.alunapi.top/v1 uv run --with openai python \
  "$HOME/.codex/skills/speech/scripts/text_to_speech.py" speak-batch \
  --input "$voice_jobs" --out-dir "$voice_output" \
  --model gpt-tts --voice alloy --response-format mp3 --rpm 45
rm -f "$voice_jobs"
printf '%s\n' "$voice_output"
```

确认输出目录里的中英文音频均可播放后，把它们复制到 `public/narration/`，再运行 `npm run build`。
