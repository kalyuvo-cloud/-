---
name: shader-lab
description: GLSL/TSLシェーダーのスタジオ定番部品（ノイズ、FBM、ドメインワープ、グレイン、色収差、トーンマッピング、SDFレイマーチ）。シェーダー表現やジェネラティブアートを書くときに使う。
user-invocable: false
---
# Shader Lab

## 部品（GLSL ES 3.0）
```glsl
// hash & value noise
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; mat2 r=mat2(.8,-.6,.6,.8); for(int i=0;i<5;i++){ v+=a*noise(p); p=r*p*2.02; a*=.5; } return v; }
// domain warp: fbm(p + fbm(p + t))
// film grain
float grain(vec2 uv, float t){ return hash(uv*1000.+t)-.5; }
```
## 原則
- 色は線形空間で計算し最後に sRGB へ。ディザ（grain）でバンディングを消す。
- ループ回数は定数。モバイルでは FBM オクターブを減らす uniform を用意。
- WebGPU を使う場合は TSL（`three/tsl`）で書けば WebGL2 にもフォールバック可能。
