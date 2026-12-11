// 地圖的整體「質感」：色調、飽和度、飄過的雲影、樹的擺動、下雨的濕地。全部算在材質裡，
// 不用另外跑後處理（後處理在手機上要多花一倍時間）。天氣只要改 U 裡的數字。
import * as THREE from "three";

/** 校園放在一塊橢圓形的島上（中心在校園中央，半徑單位公尺） */
export const ISLE = { rx: 172, rz: 182, bottom: -36 };
export const isleK = (x, z) => Math.hypot(x / ISLE.rx, z / ISLE.rz); // 1＝剛好在島的邊緣

/** 太陽方向：午後從西邊照過來，影子往畫面右邊落下 */
export const SUN_DIR = [-210, 230, 70];

/** 12 月欖仁轉紅、欒樹結果、楓香轉橘：跟著現在的月份 */
export const MONTH = new Date().getMonth() + 1;

export const U = {
  uTime: { value: 0 }, uNoise: { value: null },
  uCloud: { value: 0 },                          // 雲影多深
  uWind: { value: 1 },                           // 樹擺動的幅度（偏好減少動態時是 0）
  uSat: { value: 1 }, uCon: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, // 調色
  uWet: { value: 0 }, uWetSky: { value: new THREE.Color(0xc2cacf) },                    // 濕地反光
};

/** 替材質加上共用質感。wind：會擺動的樹；wet：下雨會反光的地面；extra：再多改一點的函式 */
export function look(mat, { wind = false, wet = false, clouds = true, extra = null } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace("void main() {", `uniform float uTime, uWind; varying vec2 vGround;\n${wind ? "attribute float aLeaf;\n" : ""}void main() {`)
      .replace("#include <fog_vertex>", `#include <fog_vertex>
  { vec4 wq = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
    wq = instanceMatrix * wq;
    #endif
    vGround = (modelMatrix * wq).xz; }`);
    if (wind) s.vertexShader = s.vertexShader.replace("#include <color_vertex>", `#include <color_vertex>
  #ifdef USE_INSTANCING_COLOR
  vColor.xyz = color.xyz * mix(vec3(1.0), instanceColor.xyz, aLeaf);   // 樹種顏色只染葉子，不染樹幹
  #endif`).replace("#include <begin_vertex>", `#include <begin_vertex>
  #ifdef USE_INSTANCING
  { vec3 ip = instanceMatrix[3].xyz; float k = max(position.y - 0.6, 0.0) * 0.016 * uWind;
    transformed.x += sin(uTime * 1.5 + ip.x * 0.21 + ip.z * 0.13) * k; transformed.z += cos(uTime * 1.2 + ip.z * 0.19) * k * 0.6; }
  #endif`);
    s.fragmentShader = s.fragmentShader.replace("void main() {", `uniform float uTime, uCloud, uSat, uCon, uWet; uniform vec3 uTint, uWetSky; uniform sampler2D uNoise; varying vec2 vGround;\nvoid main() {`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
  ${clouds ? `{ float cs = 1.0 - uCloud * smoothstep(0.5, 0.64, texture2D(uNoise, vGround * 0.0021 + vec2(uTime * 0.0034, uTime * 0.0013)).r);
    reflectedLight.directDiffuse *= cs; reflectedLight.directSpecular *= cs; }   // 雲影只擋陽光` : ""}`)
      .replace("#include <colorspace_fragment>", `#include <colorspace_fragment>
  { vec3 q = gl_FragColor.rgb; ${wet ? "q *= 1.0 - uWet * 0.14; { float fr = pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 2.5); q = mix(q, uWetSky, uWet * (0.08 + fr * 0.5)); }" : ""}
    q = mix(vec3(dot(q, vec3(0.2126, 0.7152, 0.0722))), q, uSat); gl_FragColor.rgb = ((q - 0.5) * uCon + 0.5) * uTint; }`);
    extra?.(s);
  };
  mat.customProgramCacheKey = () => `look${+wind}${+wet}${+clouds}${extra ? 1 : 0}`;
  return mat;
}