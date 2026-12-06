import * as THREE from 'three'
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'

/**
 * scene3 —— 20 × 20 写实风格不规则沙地
 *
 * 结构（全部由代码生成，没有外部贴图文件）：
 *   · PlaneGeometry(20, 20, 128, 128) 躺平到 XZ 平面（法线朝 +Y）
 *   · 外轮廓：按角度做「不规则半径」函数 rEdge(θ)，整个网格按极坐标重映射到这条轮廓上
 *     —— 得到自然的波浪形边界，没有方形硬边
 *   · 沙丘：SimplexNoise 做 3 层 fbm + 一条低频沙脊，整体起伏 < 1 m，坡度平缓
 *   · 边缘：靠边时高度 smoothstep 平滑归零（和普通地面接得上），
 *     同时顶点色 alpha 渐隐、材质透明，边缘虚化
 *   · 材质：MeshStandardMaterial(#d4b07a, roughness .95, metalness 0)，
 *     CanvasTexture 生成的沙粒凹凸 + 粗糙度贴图，粗糙感细腻不反光
 *   · 光照：DirectionalLight（开阴影）+ AmbientLight，沙地 receiveShadow = true
 *
 * 命名沿用项目约定：整组叫 scene3，网格叫 plane_layer（App 里按它算「平面层」尺寸）。
 *
 * 用法：
 *   import { createScene3 } from './scene3.js'
 *   scene.add(createScene3())                  // 沙地 + 灯光
 *   scene.add(createScene3({ lights: false })) // 只要沙地，灯光用场景自己的
 */

export const SAND = {
  size: 40,          // 40 × 40 米（不规则轮廓收在里面，实际约 36.7）
  segments: 192,     // 192 × 192 段（约 0.21 m 一格）
  duneHeight: 1.0,   // 沙丘高度尺度（会按尺寸自动放大，40 m 版实际起伏 ≈ 1.8 m）
  rippleHeight: 0.03, // 风纹细小起伏
  edgeFade: 0.14,    // 边缘虚化宽度（占半径比例，约 2.7 m）
  color: 0xd4b07a,   // 温暖的沙漠黄
  grainRepeat: 26,   // 沙粒贴图每 20 m 的重复次数（会按尺寸自动换算）
  bumpScale: 0.05,   // 沙粒凹凸强度（想更粗可以调到 0.12）
  seed: 20260211,
}

/** 中间的平面层：20 × 20、y = 0 绝对平坦，用来和建筑对接（App 的网格范围就是它） */
export const PLAZA = {
  size: 20,
  blend: 4, // 平面层外 4 m 内平滑起沙
}

/** 相对 20 × 20 基准版的缩放（尺寸改大时，地形频率 / 高度 / 颗粒全部跟着变） */
const K = SAND.size / 20

/* ------------------------------------------------------------------ 工具 */

function mulberry32(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0 || 1e-6)))
  return t * t * (3 - 2 * t)
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

/** 沙丘高度场：低频 fbm 定大起伏，中频定沙丘包，风纹做最后一点细节 */
function makeHeightField(noise) {
  const fbm = (x, z, octaves) => {
    let amp = 1
    let freq = 1
    let sum = 0
    let norm = 0
    for (let i = 0; i < octaves; i += 1) {
      sum += amp * noise.noise(x * freq, z * freq)
      norm += amp
      amp *= 0.5
      freq *= 2.07
    }
    return sum / norm
  }

  return (x, z) => {
    const f = 1 / K // 尺寸变大 → 频率变小，地形按比例放大
    const big = fbm(x * 0.05 * f, z * 0.05 * f, 4)   // 大起伏（~20 m × K）
    const mid = fbm(x * 0.14 * f, z * 0.14 * f, 3)   // 沙丘包（~7 m × K）
    const soft = fbm(x * 0.33 * f, z * 0.33 * f, 2)  // 细碎起伏（~3 m × K）

    // 沙脊：沿着风向拉长、被低频噪声扭一下
    const wind = fbm(x * 0.045 * f, z * 0.045 * f, 2) * 3.4
    const ridge = Math.sin((x * 0.26 + z * 0.13) * f + wind) * 0.5 + 0.5

    // 风纹（很浅，仅制造一点方向感）
    const ripple = Math.sin((x * 1.8 + z * 0.7) * f + noise.noise(x * 0.1 * f, z * 0.1 * f) * 4)

    return (
      K * (SAND.duneHeight * (0.62 * big + 0.28 * mid + 0.10 * soft + 0.10 * (ridge - 0.5)) +
        SAND.rippleHeight * ripple)
    )
  }
}

/* ------------------------------------------------------- 沙粒 / 粗糙度贴图 */

let grainCanvas = null

/** 高频沙粒画布（只生成一次，不同尺寸的网格各自包一份 texture，保证颗粒物理大小一致） */
function getGrainCanvas() {
  if (grainCanvas) return grainCanvas
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const rnd = mulberry32(SAND.seed)

  // 底：中性灰（凹凸以 0.5 为零位）
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, size, size)

  // 大颗粒阴影斑块：让凹凸有层次，不是纯噪点
  for (let i = 0; i < 260; i += 1) {
    const r = 4 + rnd() * 14
    const g = ctx.createRadialGradient(rnd() * size, rnd() * size, 0, rnd() * size, rnd() * size, r)
    g.addColorStop(0, `rgba(0,0,0,${0.05 + rnd() * 0.06})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 细沙粒：亮暗小点交替
  for (let i = 0; i < 26000; i += 1) {
    const x = rnd() * size
    const y = rnd() * size
    const r = 0.45 + rnd() * 1.15
    const bright = rnd() > 0.5
    const a = 0.12 + rnd() * 0.5
    ctx.fillStyle = bright ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 0.85})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 几条风纹方向的长条亮痕
  ctx.globalAlpha = 0.08
  for (let i = 0; i < 40; i += 1) {
    ctx.strokeStyle = rnd() > 0.5 ? '#ffffff' : '#000000'
    ctx.lineWidth = 1 + rnd() * 2.5
    const y = rnd() * size
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(size * 0.3, y + (rnd() - 0.5) * 18, size * 0.7, y + (rnd() - 0.5) * 18, size, y)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  grainCanvas = canvas
  return canvas
}

/** 沙粒贴图：coverWidth 是这张贴图要铺的物理宽度，保证不同尺寸的网格颗粒一样大 */
function makeGrainTexture(coverWidth = SAND.size) {
  const t = new THREE.CanvasTexture(getGrainCanvas())
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  const repeat = SAND.grainRepeat * K * (coverWidth / SAND.size)
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  return t
}

/** 粗糙度贴图缓存的 key 也按覆盖宽度来 */
const roughTextures = new Map()

/** 粗糙度贴图：整体接近纯白（≈0.95），带一点斑驳，沙子毕竟不反光 */
function makeRoughTexture(coverWidth = SAND.size) {
  const key = Math.round(coverWidth * 100)
  if (roughTextures.has(key)) return roughTextures.get(key)
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const rnd = mulberry32(SAND.seed + 7)

  ctx.fillStyle = '#f2f2f2'
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 900; i += 1) {
    const r = 2 + rnd() * 9
    const v = 226 + Math.floor(rnd() * 29) // 0.89 ~ 1.0
    ctx.fillStyle = `rgba(${v},${v},${v},${0.25 + rnd() * 0.4})`
    ctx.beginPath()
    ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2)
    ctx.fill()
  }

  const t = new THREE.CanvasTexture(canvas)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  const repeat = (SAND.grainRepeat * K * (coverWidth / SAND.size)) / 3
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  roughTextures.set(key, t)
  return t
}

/* ------------------------------------------------------------ 轮廓 / 地形 */

/** 不规则外轮廓半径：几组不同频率的正弦叠加，得到自然的波浪边（按 size 自动缩放） */
export function edgeRadius(theta, half = SAND.size / 2) {
  const k = half / 10 // 以 20 × 20 版（半径 10）为基准
  const r =
    9.15 +
    0.46 * Math.sin(3 * theta + 1.1) +
    0.30 * Math.sin(5 * theta + 2.7) +
    0.16 * Math.sin(8 * theta + 4.3) +
    0.09 * Math.sin(13 * theta + 0.6)
  // 夹一下，保证不外溢给定尺寸
  return Math.min(r * k, half * 0.995)
}

/** 正方形边界在 θ 方向的半径；用 p-范数代替 max(|cos|,|sin|)，避免 45° 处出现折痕 */
function squareRadius(theta, half, p = 4) {
  const c = Math.abs(Math.cos(theta))
  const s = Math.abs(Math.sin(theta))
  return half / Math.pow(Math.pow(c, p) + Math.pow(s, p), 1 / p)
}

/* ---------------------------------------------------------------- 几何 */

export function createSandGeometry(options = {}) {
  const size = options.size ?? SAND.size
  const segments = options.segments ?? SAND.segments
  const half = size / 2

  const geo = new THREE.PlaneGeometry(size, size, segments, segments)
  geo.rotateX(-Math.PI / 2) // 躺平：法线朝 +Y，平面在 XZ

  const noise = new SimplexNoise({ random: mulberry32(SAND.seed) })
  const rawHeight = makeHeightField(noise)

  // 先把高度场在整块平面上采一遍，记下最低点：整体抬高到 y ≥ 0，避免沙谷扎进地面
  let minRaw = Infinity
  for (let i = 0; i <= 64; i += 1) {
    for (let j = 0; j <= 64; j += 1) {
      const sx = lerp(-half, half, i / 64)
      const sz = lerp(-half, half, j / 64)
      minRaw = Math.min(minRaw, rawHeight(sx, sz))
    }
  }

  const pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 4)
  const tintNoise = new SimplexNoise({ random: mulberry32(SAND.seed + 31) })

  for (let i = 0; i < pos.count; i += 1) {
    const x0 = pos.getX(i)
    const z0 = pos.getZ(i)
    const r = Math.hypot(x0, z0)
    const theta = Math.atan2(z0, x0)

    // 0 = 中心，1 = 正方形边界
    const u = Math.min(1, r / squareRadius(theta, half))

    // 极坐标重映射：整个网格按 u 缩放到不规则轮廓上（不是只拉外圈，避免起褶）
    const rEdge = edgeRadius(theta, half)
    const x = r > 1e-6 ? Math.cos(theta) * u * rEdge : x0
    const z = r > 1e-6 ? Math.sin(theta) * u * rEdge : z0

    // 高度：靠边平滑归零，和外面的地面接上；中间 20 × 20 压成绝对平坦
    const rim = 1 - smoothstep(0.82, 1, u)
    const flatIn = Math.max(Math.abs(x), Math.abs(z)) - PLAZA.size / 2
    const plaza = smoothstep(0, PLAZA.blend, flatIn)
    const y = Math.max(0, (rawHeight(x, z) - minRaw) * rim) * plaza

    pos.setX(i, x)
    pos.setY(i, y)
    pos.setZ(i, z)

    // 顶点色：沙脊亮一点、低洼略深，再加一点低频色斑；边缘 alpha 渐隐
    const patch = tintNoise.noise(x * 0.16 / K, z * 0.16 / K)
    const tint = 1 + (y / K) * 0.16 + patch * 0.06
    colors[i * 4 + 0] = Math.min(1.12, tint)
    colors[i * 4 + 1] = Math.min(1.1, tint * 0.985)
    colors[i * 4 + 2] = Math.min(1.08, tint * 0.955)
    colors[i * 4 + 3] = 1 - smoothstep(1 - SAND.edgeFade, 1, u)
  }

  pos.needsUpdate = true
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  geo.computeBoundingBox()

  return geo
}

export function createSandMaterial() {
  return new THREE.MeshStandardMaterial({
    color: SAND.color,
    roughness: 0.95,
    metalness: 0,
    bumpMap: makeGrainTexture(SAND.size),
    bumpScale: SAND.bumpScale,
    roughnessMap: makeRoughTexture(SAND.size),
    vertexColors: true,       // 顶点色（含 alpha）做色斑 + 边缘虚化
    transparent: true,
    alphaTest: 0.01,          // 很浅的 a 测试，避免透明边缘出现黑边
    depthWrite: true,         // 地形要写深度，否则沙丘会自己穿帮
    side: THREE.DoubleSide,
  })
}

export function createSand(options = {}) {
  const geo = createSandGeometry(options)
  const mesh = new THREE.Mesh(geo, createSandMaterial())
  mesh.name = 'sand_field'
  mesh.receiveShadow = true
  mesh.castShadow = false
  mesh.userData.isSand = true
  return mesh
}

/**
 * 中间的平面层：20 × 20 的干沙面（y = 0.004，避免和沙地共面）。
 * App 按这个名字算平台尺寸和高度 —— 所以网格是中间的 20 × 20，
 * 而沙地本身比它大一圈。
 */
export function createPlaneLayer(options = {}) {
  const geo = new THREE.PlaneGeometry(PLAZA.size, PLAZA.size, 1, 1)
  geo.rotateX(-Math.PI / 2)

  // 顶点色给中灰（沙滩那块的顶点色本来就接近 1）
  const colors = new Float32Array(geo.attributes.position.count * 3).fill(0.98)
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  const material = new THREE.MeshStandardMaterial({
    color: SAND.color,
    roughness: 0.95,
    metalness: 0,
    bumpMap: makeGrainTexture(PLAZA.size),
    bumpScale: SAND.bumpScale,
    vertexColors: true,
    side: THREE.DoubleSide,
  })

  const mesh = new THREE.Mesh(geo, material)
  mesh.name = 'plane_layer'
  mesh.position.y = 0.004
  mesh.receiveShadow = true
  mesh.userData.isPlaneLayer = true
  return mesh
}

/* ---------------------------------------------------------------- 灯光 */

export function createSandLights() {
  const g = new THREE.Group()
  g.name = 'sand_lights'

  const sun = new THREE.DirectionalLight(0xffe7c4, 2.6)
  sun.name = 'sun'
  sun.position.set(-9 * K, 13 * K, 7 * K)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const cam = sun.shadow.camera
  cam.left = -14 * K
  cam.right = 14 * K
  cam.top = 14 * K
  cam.bottom = -14 * K
  cam.near = 0.5
  cam.far = 48 * K
  cam.updateProjectionMatrix()
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  sun.target.position.set(0, 0, 0)
  g.add(sun)
  g.add(sun.target)

  const ambient = new THREE.AmbientLight(0xc9d9e8, 0.55)
  ambient.name = 'ambient'
  g.add(ambient)

  return g
}

/* ---------------------------------------------------------------- 组装 */

export function createScene3(options = {}) {
  const { lights = true } = options
  const g = new THREE.Group()
  g.name = 'scene3'
  g.userData.realistic = true

  const sand = createSand(options)
  g.add(sand)
  g.add(createPlaneLayer(options))
  if (lights) g.add(createSandLights())

  return g
}

export default createScene3
