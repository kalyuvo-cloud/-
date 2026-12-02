# Visual Knowledge Entry Schema

`entries/<id>.json` 1ファイル = 1参考作品 or 1パターン。画像・動画ファイルは保存しない（URLのみ）。

```json
{
  "id": "kebab-case-unique",
  "title": "作品名 / パターン名",
  "category": "Web | 3D | Video | Game | Motion | Experimental",
  "style": ["Minimal","Cinematic","Futuristic","Luxury","Japanese","Organic","Brutalist","Editorial"],
  "quality": "Premium | Experimental | Realistic | Stylized",
  "tags": ["free tags", "technique names"],
  "source": { "type": "web | studio-project | studio-experiment | book | film", "url": "", "author": "", "accessed": "YYYY-MM-DD" },
  "analysis": {
    "layout": "", "color": "", "typography": "", "light": "", "material": "",
    "motion": "", "camera": "", "interaction": "", "eye_flow": "", "information_architecture": "", "technology": ""
  },
  "key_insight": "応用可能な原理を1文で（コピーではなく抽象化）",
  "techniques": ["実装手法・再現方法の要点"],
  "evaluation": null,
  "status": "active | deprecated",
  "added": "YYYY-MM-DD"
}
```
`analysis` の項目は該当しないものを省略してよい。
