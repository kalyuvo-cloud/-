# Windows 11 セットアップ手順（ユーザーPC）

対象: Windows 11 Home / Ryzen 7 5700X / RTX 5060 Ti 16GB / RAM 32GB / SSD 1TB

## 方針: ネイティブWindowsを主、WSL2は必要時のみ
Adobe・Blender・GPU（CUDA/ComfyUI）・ブラウザがすべてWindows側にあるため、Claude Code もWindowsネイティブ（PowerShell + Git for Windows）で動かすのが最も摩擦が少ない。WSL2 は Linux 専用ツールが必要になった時だけ追加する（ファイルは Windows 側に置き、`/mnt/c` 越しの重いnpm操作は避ける）。

## 0. 現状確認（導入済みのものは再インストールしない）
```powershell
git clone <このリポジトリのURL> C:\Studio\ultimate-creative-studio
cd C:\Studio\ultimate-creative-studio
node tools/doctor.mjs   # Node が無ければ先に手順1
```

## 1. 優先度A（最初に必要・すべて無料）
```powershell
winget install --id OpenJS.NodeJS.LTS -e        # Node.js 22+ LTS
winget install --id Git.Git -e                  # Claude Code on Windows は Git Bash を利用
winget install --id Python.Python.3.13 -e
# Claude Code（公式ネイティブインストーラ。最新手順は https://code.claude.com/docs で確認）
irm https://claude.ai/install.ps1 | iex
# スタジオ依存（Playwright）とブラウザ
npm install
npx playwright install chromium
```

## 2. 優先度B（制作能力を大きく向上・無料）
```powershell
winget install --id Microsoft.VisualStudioCode -e
winget install --id GitHub.cli -e      ; gh auth login
winget install --id Gyan.FFmpeg -e     # 映像のコンタクトシート・変換
```
NVIDIA ドライバ: RTX 50 シリーズ（Blackwell）は最新の Game Ready / Studio ドライバを使用（Studio ドライバ推奨: Adobe/Blender の安定性）。

## 3. 優先度C（特定用途）
```powershell
winget install --id BlenderFoundation.Blender -e   # 3D資産・ベイク
```
- ComfyUI（ローカル画像生成）: 公式の Windows ポータブル版を使用。RTX 50 系は CUDA 12.8 以上対応の PyTorch 同梱版を選ぶ。VRAM 16GB で SDXL/Flux 系が実用範囲。**モデルごとの商用ライセンスを `assets/registry.json` に記録**。
- Adobe: 既存の Creative Cloud をそのまま使用（置き換えない）。After Effects のスクリプト実行を許可: 環境設定 → スクリプトとエクスプレッション → 「スクリプトによるファイルへの書き込みとネットワークへのアクセスを許可」。

## 4. MCP（.mcp.json に定義済み）
初回起動時に Claude Code がプロジェクトMCPの承認を求める。`playwright` と `context7` のみ承認。
Context7 はAPIキーなしでも動作。レート制限に当たったら無料キーを取得し、**環境変数**で渡す（.mcp.json に直書きしない）。

## 5. GPU 運用の目安（RTX 5060 Ti 16GB）
| 用途 | VRAM目安 | 注意 |
|---|---|---|
| ブラウザ3D開発 | 1–3GB | 開発中はブラウザのハードウェアアクセラレーションON |
| Blender Cycles | 4–12GB | OptiX を選択 |
| ComfyUI SDXL / Flux | 8–16GB | AE/Blenderと同時に重い処理をしない |
| After Effects / Premiere | 4–8GB | GPUアクセラレーション（CUDA）を有効 |
RAM 32GB: AE のマルチフレームレンダリング時はRAM割り当てを「他のアプリ用 8GB」程度に。

## 6. フォルダ配置
- リポジトリ: `C:\Studio\ultimate-creative-studio`（Gitで管理）
- 大容量素材（動画・.aep・.blend・.psd）: `D:\StudioAssets` 等リポジトリ外に置き、`assets/registry.json` で場所とライセンスを管理（.gitignore 済）
- バックアップ: Git（GitHubプライベート）+ 素材フォルダは外付け/クラウドに週1同期
