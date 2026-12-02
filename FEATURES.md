# FEATURES — 機能一覧と実装状況

凡例: ✅ 実装済み ・ 🟡 一部 ・ ⬜ 未実装（予定 Phase）

## SCREEN 01: STUDIO
| 機能 | 状態 | 備考 |
|---|---|---|
| Claude 画面 + 映像の 16:9 合成プレビュー | ✅ | 左は配置ガイド（実キャプチャは OBS 側） |
| 映像プレビュー | ✅ | 実際の `output.html` を iframe 表示 |
| シーン切替（ワンクリック / キー 1〜0, Q, W） | ✅ | EPISODE 001 の 12 シーン |
| テロップ編集・表示/非表示（キー H） | ✅ | |
| 情報分類バッジ（VERIFIED〜SPECULATION） | ✅ | §11 |
| シーン情報（NOW ON AIR）・出典必要の警告 | ✅ | 出典登録自体は PHASE 7 |
| 接続状態表示（RELAY / OUTPUT 数） | ✅ | |
| 接続状態表示（OBS / Claude API） | 🟡 | 表示枠のみ（PHASE 2 / 5） |
| 録画操作 | ⬜ PHASE 2 | ボタンは無効表示 |
| セーフエリア表示 | ✅ | |

## SCREEN 02: VISUAL LIBRARY
| 機能 | 状態 |
|---|---|
| カテゴリー体系（§7-3）表示 | ✅ |
| 素材検索・タグ・プレビュー・お気に入り・追加・ライセンス | ⬜ PHASE 3 |

## SCREEN 03: DIRECTOR
| 機能 | 状態 | 備考 |
|---|---|---|
| MANUAL モード | ✅ | |
| ASSIST モード | 🟡 | 選択可・既定。AI 提案は PHASE 5 |
| AUTO モード | ⬜ PHASE 5 | 選択不可表示 |
| 映像制御 JSON コンソール（検証・正規化・TAKE） | ✅ | |
| キーワード・年表・図解 | ⬜ PHASE 4 | |

## SCREEN 04: EDITOR
| 機能 | 状態 |
|---|---|
| 書き出しプリセット表示（YouTube / Shorts） | ✅（表示のみ） |
| タイムライン・カット・字幕・音声・FFmpeg 書き出し | ⬜ PHASE 6 |

## SCREEN 05: ARCHIVE
| 機能 | 状態 |
|---|---|
| シリーズ構成表示・探究マップ例 | ✅（静的） |
| 会話/録画/出典/プロジェクト管理・SQLite | ⬜ PHASE 7 |

## SETTINGS
| 機能 | 状態 |
|---|---|
| 出力解像度・左右比率 | ✅ |
| リレー URL・OBS ホスト/ポート | ✅（OBS 接続自体は PHASE 2） |
| OBS 設定手順（数値は設定に連動） | ✅ |
| 設定の初期化（確認あり） | ✅ |

## ORIGIN VISUAL（出力）
| 機能 | 状態 |
|---|---|
| `output.html`（操作 UI なし、OBS 用） | ✅ |
| プロシージャル宇宙（星雲・星・中心光・粒子・時空グリッド・軌道リング） | ✅ |
| 6 モード × 6 ライティングの見た目 | ✅（プロシージャル。素材は PHASE 3） |
| カメラ: STATIC / SLOW_ZOOM_IN / SLOW_ZOOM_OUT / ORBIT / DRIFT / PAN | ✅ |
| トランジション: FADE / CROSSFADE / CUT / ZOOM / BLUR | ✅ |
| 「VISUALIZATION · CG表現」ラベル（`?label=0` で非表示） | ✅ |
| 実写・3D 素材 | ⬜ PHASE 3 |

## インフラ
| 機能 | 状態 |
|---|---|
| ORIGIN RELAY（localhost 限定・Origin 検査・状態永続化・再起動復元） | ✅ |
| リレー不在時の LOCAL モード（同一ブラウザ内同期）・自動再接続 | ✅ |
| 環境チェック `npm run check-env` | ✅ |
