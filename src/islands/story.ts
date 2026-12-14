import type { AudioEngine } from '../audio'

const lines = [
  "风把桥吹到左边去了。幸好，你还带着相机。",
  "手里的方块看起来没变。可你把它放得越远，它就越大。",
  "那条楼梯，少了哪一级，照片里就会少哪一级。",
  "这一次，桥横了过来。对岸的灯塔，还在等你。",
  "听，木板响了。你可以走进照片了。",
  "压盘沉了下去。门开了。",
  "别急，云会把你送回岸上。",
  "从前，我们把风景装进相机。现在，风景里也有你了。"
]

export const postcard = (index: number) => `${import.meta.env.BASE_URL}islands/${index + 1}.jpg`

export function narrator(audio: AudioEngine) {
  const voice = document.querySelector<HTMLAudioElement>('#voice')!
  const caption = document.querySelector<HTMLElement>('#caption')!
  const panel = document.querySelector('dialog section')!
  const played = new Set<number>()
  let current = 0
  let paused = false
  let pending = 0
  let muted = false
  let unlocked = false

  function mix() {
    voice.muted = muted
    if (!audio.master || !audio.ctx) return
    const gain = audio.master.gain
    const level = muted ? 0 : current && !paused ? .22 : .56
    gain.setTargetAtTime(level, audio.ctx.currentTime, .045)
  }

  function play() {
    if (!current || !unlocked || paused) return
    caption.textContent = lines[current - 1]
    mix()
    const id = current
    voice.play().catch(() => {
      if (current === id && !paused) finish()
    })
  }

  function finish() {
    current = 0
    caption.textContent = ''
    mix()
    if (pending) {
      const id = pending
      pending = 0
      cue(id)
    }
  }

  function cue(id: number) {
    if (played.has(id)) return
    if (current) { pending = id; return }
    played.add(id)
    current = id
    voice.src = `${import.meta.env.BASE_URL}islands/voice/${id}.mp3`
    play()
  }

  function reset() {
    voice.pause()
    pending = 0
    paused = false
    played.clear()
    finish()
    document.body.append(caption)
  }

  voice.onended = finish
  return {
    cue,
    unlock() { if (!unlocked) { unlocked = true; play() } },
    mute(value: boolean) { muted = value; mix() },
    enter(index: number) { reset(); cue(index + 1) },
    pause() { paused = true; voice.pause(); caption.hidden = true; mix() },
    resume() { caption.hidden = false; paused = false; play() },
    complete(final: boolean) {
      reset()
      if (final) { panel.append(caption); cue(8) }
    }
  }
}
