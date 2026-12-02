import { NotYet, Panel } from '../components/ui.tsx'

const EXPORTS = [
  { name: 'YouTube', spec: '1920×1080 ・ 16:9 ・ 30fps ・ MP4 / H.264' },
  { name: 'YouTube Shorts', spec: '1080×1920 ・ 9:16 ・ 30fps ・ MP4 / H.264' },
]

const TRACKS = ['VIDEO ・ PROGRAM', 'TELOP', 'SUBTITLE', 'VOICE ・ HUMAN', 'VOICE ・ AI', 'BGM', 'SFX', 'AMBIENCE']

export function EditorScreen() {
  return (
    <div className="flex flex-col gap-5 p-5">
      <Panel title="TIMELINE">
        <div className="space-y-1.5">
          {TRACKS.map((t) => (
            <div key={t} className="grid grid-cols-[150px_1fr] items-center gap-3">
              <span className="font-mono text-[10.5px] tracking-[0.12em] text-faint">{t}</span>
              <div className="h-7 rounded-md border border-dashed border-line/70 bg-void/40" />
            </div>
          ))}
        </div>
        <div className="mt-4">
          <NotYet phase={6}>
            カット・字幕・音声トラック・FFmpeg 書き出し。高度な編集は Premiere Pro / After Effects へ素材を個別に渡して行います（§9-4）。
          </NotYet>
        </div>
      </Panel>
      <Panel title="EXPORT PRESETS">
        <div className="grid gap-3 md:grid-cols-2">
          {EXPORTS.map((e) => (
            <div key={e.name} className="rounded-lg border border-line bg-deep px-4 py-3">
              <div className="text-[14px]">{e.name}</div>
              <div className="mt-1 font-mono text-[12px] text-faint">{e.spec}</div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  )
}
