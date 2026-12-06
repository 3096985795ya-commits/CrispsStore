/**
 * 白天 / 黑夜的 3D 主题（灯光 / 地面 / 夜雾 / 星空）
 *
 * 由 DayNightToggle 的开关驱动，Home 在 onMounted 里创建、每帧 update、卸载时 dispose：
 *   主题 = createDayNightTheme({ scene, lights, ground })
 *   主题.apply(0 | 1)   // 直接切到白天 / 黑夜
 *   主题.update(0 | 1)  // 每帧调用，向目标缓动（0 = 白天，1 = 黑夜）
 *   主题.dispose()      // 卸载时释放星星的几何体 / 材质 / 贴图
 */
import * as THREE from 'three'

/* ------------------------------------------------------------ 颜色常量 */
const C_WHITE = new THREE.Color(0xffffff)
const C_SUN_DAY = new THREE.Color(0xffffff) // 太阳光纯白
const C_MOON = new THREE.Color(0x8090ff) // 月光偏蓝
const C_FILL_DAY = new THREE.Color(0xfff0d0)
const C_FILL_NIGHT = new THREE.Color(0x53608f)
const C_AMBIENT_DAY = new THREE.Color(0xffffff)
const C_AMBIENT_NIGHT = new THREE.Color(0x8ea6ff)
const C_SKY_DAY = new THREE.Color(0xdfe9ff)
const C_SKY_NIGHT = new THREE.Color(0x1b2a5c)
const C_HEMI_GROUND_DAY = new THREE.Color(0x6d7280)
const C_HEMI_GROUND_NIGHT = new THREE.Color(0x14161f)
const C_GROUND_DAY = new THREE.Color(0x59666e) // 地面：白天中灰（受光后不刺眼）
const C_GROUND_NIGHT = new THREE.Color(0x111118) // 地面：夜里极深的灰蓝
const C_FOG_NIGHT = new THREE.Color(0x0a0a1a) // 夜雾颜色 = 夜间天空底部色

/* ------------------------------------------------------------ 星星贴图 */
// Canvas 画一个圆形径向渐变（中间亮、边缘透明），作为星星的光晕贴图
function createStarTexture() {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const half = size / 2
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.22, 'rgba(255,255,255,0.85)')
  gradient.addColorStop(0.5, 'rgba(206,226,255,0.32)')
  gradient.addColorStop(1, 'rgba(150,185,255,0)')
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(half, half, half, 0, Math.PI * 2)
  ctx.fill()

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/* ------------------------------------------------------------ 星空粒子 */
// 上半天球随机撒点：每颗星有自己的大小 / 亮度 / 闪烁相位
function createStars() {
  const count = 1400
  const positions = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const alphas = new Float32Array(count)
  const phases = new Float32Array(count)

  for (let i = 0; i < count; i += 1) {
    const r = 140 + Math.random() * 160
    const theta = Math.random() * Math.PI * 2
    const phi = Math.acos(Math.random() * 0.94 + 0.02) // 上半天球
    const s = Math.sin(phi)
    positions[i * 3] = Math.cos(theta) * s * r
    positions[i * 3 + 1] = Math.cos(phi) * r
    positions[i * 3 + 2] = Math.sin(theta) * s * r

    // 小的星星多、大的星星少，才有远近深浅的层次
    sizes[i] = 1.1 + Math.random() ** 1.8 * 3.6
    alphas[i] = 0.45 + Math.random() * 0.55
    phases[i] = Math.random() * Math.PI * 2
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1))
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: createStarTexture() },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uColor: { value: new THREE.Color(0xe8f0ff) },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aPhase;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uPixelRatio;
      varying float vAlpha;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        // 每颗星用自己的相位做轻微闪烁
        float twinkle = 0.72 + 0.28 * sin(uTime * 1.8 + aPhase);
        vAlpha = aAlpha * twinkle * uOpacity;
        gl_PointSize = aSize * uPixelRatio * (340.0 / max(-mvPosition.z, 1.0));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      varying float vAlpha;

      void main() {
        float alpha = texture2D(uMap, gl_PointCoord).a * vAlpha;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })

  const points = new THREE.Points(geometry, material)
  points.name = 'stars'
  points.visible = false
  points.frustumCulled = false
  return points
}

/**
 * 创建白天/黑夜主题控制器（挂到 scene 上，管灯光 / 地面 / 夜雾 / 星空）
 */
export function createDayNightTheme({ scene, lights, ground }) {
  const { ambientLight, hemiLight, keyLight, rimLight, fillLight } = lights
  const stars = createStars()
  scene.add(stars)

  // 夜雾：白天推得极远（等于不开），夜里拉近，让地面在远处融进夜空
  const fog = new THREE.Fog(C_FOG_NIGHT.clone(), 240, 600)
  scene.fog = fog

  let level = 0 // 0 = 白天，1 = 黑夜（当前插值进度）

  // 按进度 k 同步光照、地面、雾和星星
  function apply(k) {
    // 环境光：抬一点暗部，避免背光面和树干直接死黑
    ambientLight.intensity = THREE.MathUtils.lerp(0.35, 0.12, k)
    ambientLight.color.copy(C_AMBIENT_DAY).lerp(C_AMBIENT_NIGHT, k)

    // 半球光：天空色 → 地面色的漫反射；白天补暗部，夜里提供冷色氛围
    hemiLight.intensity = THREE.MathUtils.lerp(0.9, 0.35, k)
    hemiLight.color.copy(C_SKY_DAY).lerp(C_SKY_NIGHT, k)
    hemiLight.groundColor.copy(C_HEMI_GROUND_DAY).lerp(C_HEMI_GROUND_NIGHT, k)

    // 主光：白天是大太阳，夜里是微弱的冷色月光
    keyLight.intensity = THREE.MathUtils.lerp(1.5, 0.35, k)
    keyLight.color.copy(C_SUN_DAY).lerp(C_MOON, k)

    if (rimLight) {
      rimLight.intensity = THREE.MathUtils.lerp(0.9, 0.22, k)
      rimLight.color.copy(C_WHITE).lerp(C_MOON, k)
    }
    if (fillLight) {
      fillLight.intensity = THREE.MathUtils.lerp(0.45, 0.12, k)
      fillLight.color.copy(C_FILL_DAY).lerp(C_FILL_NIGHT, k)
    }

    // 环境贴图（基础反光）：白天正常，夜里压得很低，只留一点质感
    scene.environmentIntensity = THREE.MathUtils.lerp(1, 0.25, k)

    if (ground?.material?.color) {
      ground.material.color.copy(C_GROUND_DAY).lerp(C_GROUND_NIGHT, k)
    }

    // 雾跟着夜晚靠近：地平线处的硬边被抹平成深蓝色夜空
    fog.near = THREE.MathUtils.lerp(240, 45, k)
    fog.far = THREE.MathUtils.lerp(600, 140, k)

    stars.material.uniforms.uOpacity.value = k
    stars.visible = k > 0.01
  }

  // 每帧调用：向目标（0 / 1）缓动，并推进星星的闪烁与自转
  function update(target) {
    if (level !== target) {
      level += (target - level) * 0.1
      if (Math.abs(target - level) < 0.002) level = target
      apply(level)
    }
    if (level > 0) {
      stars.material.uniforms.uTime.value = performance.now() * 0.001
      stars.rotation.y += 0.00005 // 极慢自转，像星空在缓缓移动
    }
  }

  function dispose() {
    if (scene.fog === fog) scene.fog = null
    scene.remove(stars)
    stars.geometry.dispose()
    stars.material.uniforms.uMap.value?.dispose()
    stars.material.dispose()
  }

  return { apply, update, dispose }
}
