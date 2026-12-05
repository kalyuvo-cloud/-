#!/usr/bin/env node
/**
 * THE ORIGIN STUDIO — 環境チェック（§24 手順 1〜5）
 * Windows 11 の制作 PC で `npm run check-env` を実行してください。
 * 読み取りのみ。何もインストール・変更しません。
 */
import { execSync } from 'node:child_process'
import { existsSync, statfsSync } from 'node:fs'
import { createConnection } from 'node:net'
import os from 'node:os'
import { join } from 'node:path'

const ok = (m) => console.log(`  \x1b[32m✔\x1b[0m ${m}`)
const warn = (m) => console.log(`  \x1b[33m▲\x1b[0m ${m}`)
const ng = (m) => console.log(`  \x1b[31m✖\x1b[0m ${m}`)
const sh = (c) => {
  try {
    return execSync(c, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 }).toString().trim()
  } catch {
    return null
  }
}
const portOpen = (port) =>
  new Promise((res) => {
    const s = createConnection({ host: '127.0.0.1', port })
    s.setTimeout(800)
    s.on('connect', () => (s.destroy(), res(true)))
    s.on('error', () => res(false))
    s.on('timeout', () => (s.destroy(), res(false)))
  })

console.log('\nTHE ORIGIN STUDIO — environment check\n')

console.log('SYSTEM')
const isWin = process.platform === 'win32'
;(isWin ? ok : warn)(`OS: ${os.type()} ${os.release()} (${process.platform})${isWin ? '' : ' — 制作環境は Windows 11 を想定'}`)
ok(`CPU: ${os.cpus()[0]?.model ?? '?'} × ${os.cpus().length}`)
const ram = os.totalmem() / 1024 ** 3
;(ram >= 16 ? ok : warn)(`RAM: ${ram.toFixed(1)} GB`)
if (isWin) {
  const gpu = sh('powershell -NoProfile -Command "(Get-CimInstance Win32_VideoController).Name -join \', \'"')
  gpu ? ok(`GPU: ${gpu}`) : warn('GPU: 取得できませんでした')
} else {
  const gpu = sh('nvidia-smi --query-gpu=name,memory.total --format=csv,noheader')
  gpu ? ok(`GPU: ${gpu}`) : warn('GPU: nvidia-smi なし（このマシンでは GPU を確認できません）')
}
try {
  const st = statfsSync(process.cwd())
  const free = (st.bavail * st.bsize) / 1024 ** 3
  ;(free >= 100 ? ok : free >= 30 ? warn : ng)(`空き容量: ${free.toFixed(0)} GB（1080p 長時間録画は 1 時間あたり約 5〜20 GB）`)
} catch {
  warn('空き容量: 取得できませんでした')
}

console.log('\nTOOLS')
const [maj, min] = process.versions.node.split('.').map(Number)
;(maj > 22 || (maj === 22 && min >= 18) ? ok : ng)(`Node.js ${process.versions.node}（必要: 22.18 以上）`)
try {
  process.removeAllListeners('warning') // SQLite の ExperimentalWarning を表示しない
  const { DatabaseSync } = await import('node:sqlite')
  const v = new DatabaseSync(':memory:').prepare('select sqlite_version() v').get().v
  ok(`SQLite ${v}（Node 標準の node:sqlite / ARCHIVE で使用）`)
} catch {
  ng('node:sqlite が使えません（ARCHIVE に必要。Node.js 22.18 以上に更新してください）')
}
const npmV = sh('npm -v')
npmV ? ok(`npm ${npmV}`) : ng('npm が見つかりません')
const gitV = sh('git --version')
gitV ? ok(gitV) : warn('git が見つかりません')
const ff = sh('ffmpeg -version')
if (ff) {
  ok(ff.split('\n')[0])
  const enc = sh('ffmpeg -hide_banner -encoders') ?? ''
  enc.includes('h264_nvenc') ? ok('FFmpeg: NVENC (h264_nvenc) 利用可能') : warn('FFmpeg: h264_nvenc なし（CPU エンコードになります）')
} else {
  ng('FFmpeg が見つかりません → winget install Gyan.FFmpeg（PHASE 6 で必要）')
}

console.log('\nOBS STUDIO')
const obsPaths = isWin
  ? [
      join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'obs-studio', 'bin', '64bit', 'obs64.exe'),
      join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'obs-studio', 'bin', '64bit', 'obs64.exe'),
    ]
  : ['/usr/bin/obs', '/Applications/OBS.app']
const obs = obsPaths.find((p) => existsSync(p))
obs ? ok(`OBS Studio: ${obs}`) : ng('OBS Studio が見つかりません → https://obsproject.com/ または winget install OBSProject.OBSStudio')
;(await portOpen(4455))
  ? ok('OBS WebSocket: 127.0.0.1:4455 で応答あり')
  : warn('OBS WebSocket: 4455 に応答なし（OBS 起動後「ツール → WebSocket サーバー設定」で有効化。PHASE 2 で使用）')

console.log('\nTHE ORIGIN STUDIO')
existsSync('node_modules') ? ok('依存関係: インストール済み') : ng('依存関係: npm install を実行してください')
;(await portOpen(4317)) ? ok('ORIGIN RELAY: 起動中 (4317)') : warn('ORIGIN RELAY: 停止中（npm run dev で起動）')
existsSync('.env') ? ok('.env あり') : warn('.env なし（PHASE 2 以降で必要。.env.example をコピー）')
console.log('')
