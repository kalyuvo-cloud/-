---
name: adobe-bridge
description: Photoshop・After Effects・Premiere Pro をスクリプトで自動化する方法（UXP、ExtendScript、コマンドライン、テンプレート駆動）と、Adobe/Web技術(Remotion)/Blenderの使い分け。Adobe製品が関わる作業で使う。
user-invocable: false
---
# Adobe Bridge（ユーザーのWindows PC上で実行）

クラウドセッションからは Adobe を直接操作できない。スクリプトを生成し、ユーザーPCで実行する（Remote Control でPCに接続している場合はそこで実行可）。

| 製品 | 現行の自動化手段 | 備考 |
|---|---|---|
| Photoshop | **UXP**（プラグイン/スクリプト `.psjs`、batchPlay） | ExtendScript(.jsx) も動くが新規はUXP推奨 |
| Premiere Pro | **UXP**（v25.x 以降で正式提供） | 旧CEP/ExtendScript は段階的廃止。最新版のAPIを要確認 |
| After Effects | **ExtendScript (.jsx)** が依然主力 | `AfterFX.exe -r script.jsx` で外部実行。レンダは `aerender.exe` |

## 使い分け
- **Remotion/Web**: データ駆動・タイポ・反復・バリエーション量産・Gitで差分管理したい映像。
- **After Effects**: 実写合成、エクスプレッション資産、プラグイン（Element 3D等）、デザイナーとの共同作業。
- **Premiere**: 実写編集・音のミックス・納品フォーマット。
- **Blender**: モデリング、ベイク、物理、レンダ（Cycles/EEVEE）→ glTF で Web へ、EXR/PNG連番で AE へ。

## AEテンプレート駆動の例
テキスト・色をJSONで差し替えて `aerender` で量産:
```jsx
// apply.jsx — app.project を開いた状態で実行
var data = JSON.parse(readFile(File($.fileName).parent.fsName + "/data.json"));
var comp = findComp("MAIN"); comp.layer("TITLE").property("Source Text").setValue(data.title);
```
```powershell
& "C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\aerender.exe" -project main.aep -comp MAIN -output out.mov
```
（インストールパスとバージョン名はユーザー環境で確認すること）
