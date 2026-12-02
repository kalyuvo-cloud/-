# Technology Radar

最終更新: 2026-12-02。A=すぐ導入 / B=今後の候補 / C=実験 / D=現時点で不要。
バージョンは調査日に npm で確認した最新。導入前に公式ドキュメントで再確認する。

| 技術 | 判定 | 版 (2026-12-02) | 理由 |
|---|---|---|---|
| Playwright | A | 1.65.2（スタジオ固定 1.63.0） | 視覚評価の基盤。MCP版でエージェントがブラウザ操作可 |
| Context7 MCP | A | latest | 最新ライブラリAPIの参照。古いAPI使用の防止 |
| GSAP (+ScrollTrigger, SplitText) | A | 3.15.1 | 全プラグイン無料化済。演出の標準 |
| Lenis | A | 1.3.30 | 軽量な慣性スクロール。scroll-jackingしない |
| Vite | A | 8.4.1 | Web/3D作品の標準ビルド |
| Three.js | A | 0.187.0 | 3D・シェーダーの標準。`three/webgpu` も同梱 |
| TypeScript | A | — | 全プロジェクト |
| React / Next.js | B | — | 多ページ・アプリ案件で導入 |
| React Three Fiber + drei | B | — | React UIと3Dの統合案件で |
| Remotion | B | — | 映像ベンチマークで導入。会社利用時はライセンス確認 |
| Tailwind CSS | B | — | アプリUIで。ブランドサイトでは不採用が既定 |
| Rive | B | — | インタラクティブなベクターアニメ |
| Lighthouse CLI | B | — | 性能監査（npx で都度実行） |
| Figma MCP | B | — | Figmaを使う場合。プラン要件を要確認 |
| Blender + Blender MCP | C | — | 3D資産制作。MCPはコミュニティ製のため権限とコードを確認してから |
| WebGPU + TSL | C | — | 計算シェーダー案件で。フォールバック前提 |
| ComfyUI（ローカル画像生成） | C | — | RTX 5060 Ti 16GB で実用。Blackwell対応のPyTorch(CUDA 12.8+)が必要。モデルごとのライセンス確認必須 |
| 有料 生成API（画像/動画/音声/3D） | C | — | 案件ごとに費用見積→ユーザー承認 |
| Theatre.js | C | — | 優秀だが保守ペースを要監視。GSAPで足りる場合が多い |
| Spline | C | — | 簡易3Dの素早い試作 |
| Lottie | D | — | Riveで代替可能 |
| Framer Motion (Motion) | D | — | Reactアプリ案件まで保留。GSAPと重複 |
