import * as THREE from 'three'

/**
 * scene4 —— 蘑菇屋那张图的「底座场景」（去掉房屋、栅栏、蘑菇、花草、桌椅等装饰）
 *
 * 结构：
 *   · 圆盘地台（草地 + 外圈土边）：外圈土边放大到半径 ≈ 11.1，草地顶面正好到半径 10
 *   · 木栅栏压在草地边缘（半径 10.15），栅栏里面就是可摆放的区域
 *   · 'plane_layer' 不再是整块地台，而是「栅栏里那一圈」：半径 ≈ 10 的圆，
 *     直径刚好 20 米 —— App 按它算平台尺寸 / 高度，并按这个圆的形状裁摆放网格
 *   · 正面（-Z）一组三级石阶 + 几块铺路石（图里的入口台阶，属于地面本身）
 *
 * 命名沿用项目约定：
 *   - 'island_mesh'   地台本体（草地 + 土边，纯展示）
 *   - 'plane_layer'   栅栏里的圆形平面层（不可见，只提供尺寸 / 高度 / 形状）
 *   - 'entrance'      台阶 + 铺石
 *   - 'fence'         木栅栏
 *
 * 1 单位 = 1 米；草地顶面在 y = 0，水平居中，正面朝 -Z。
 *
 * 用法：
 *   import { createScene4 } from './scene4.js'
 *   scene.add(createScene4())
 *   scene.add(createScene4({ lights: false })) // 灯光用场景自己的
 */

const FLAT_RATIO = 0.9          // 草地顶面占半径的比例（剩下的是土边）
const INNER_R = 10              // 栅栏内（可摆放）半径：网格直径 20 米
// 平面层比 10 米略大 2cm：让最中间一排格子正好 20 个（全格覆盖规则会从边上收一点）
const PLANE_R = INNER_R + 0.02

export const ISLAND = {
  innerRadius: INNER_R,
  planeRadius: PLANE_R,
  rx: INNER_R / FLAT_RATIO, // ≈ 11.11：草地顶面正好到半径 10，外圈土边再往外
  rz: INNER_R / FLAT_RATIO,
  rings: 96,         // 径向分段（土边过渡够细）
  sectors: 160,      // 环向分段
  flatRatio: FLAT_RATIO, // 草地顶面到半径的 90%（土边是剩下的 10%）
  rimBulge: 0.1,     // 土边向外鼓出量
  rimDepth: 2.4,     // 土边下沉深度
  fenceRadius: INNER_R + 0.15, // 栅栏所在半径（压在草地边缘，平面层在它里面）
  fenceGap: 0.95,    // 正面台阶处的缺口（弧度）
  fenceColor: 0x8b5a30, // 木栅栏
  grassColor: 0x8cae52, // 草地绿
  grassDark: 0x6f8f3f,
  soilColor: 0xa87c48,  // 泥土
  soilDark: 0x74512c,
  seed: 20260212,
}

/** 正面台阶 */
export const STAIRS = {
  width: 6.4,
  depth: 1.15,
  rise: 0.34,
  count: 3,
  stoneColor: 0xc8b79c,
}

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

/* ----------------------------------------------------- 手绘噪点贴图（Canvas） */

let speckleCanvas = null

/** 有机杂点：草地 / 泥土 / 石头共用（偏亮，主要靠顶点色上色） */
function getSpeckleCanvas() {
  if (speckleCanvas) return speckleCanvas
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const rnd = mulberry32(ISLAND.seed)

  // 底色偏白，保证不会把顶点色整体压暗
  ctx.fillStyle = '#f4f4f2'
  ctx.fillRect(0, 0, size, size)

  // 大块明暗
  for (let i = 0; i < 140; i += 1) {
    const r = 12 + rnd() * 46
    const dark = rnd() > 0.45
    const grad = ctx.createRadialGradient(rnd() * size, rnd() * size, 0, rnd() * size, rnd() * size, r)
    grad.addColorStop(0, dark ? 'rgba(90,80,60,0.10)' : 'rgba(255,255,255,0.12)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 细碎颗粒
  for (let i = 0; i < 22000; i += 1) {
    const r = 0.5 + rnd() * 1.6
    const a = 0.06 + rnd() * 0.22
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(70,60,45,${a})`
    ctx.beginPath()
    ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2)
    ctx.fill()
  }

  speckleCanvas = canvas
  return canvas
}

function makeSpeckleTexture(repeatX, repeatY) {
  const t = new THREE.CanvasTexture(getSpeckleCanvas())
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeatX, repeatY)
  t.anisotropy = 8
  return t
}

/* -------------------------------------------------------------- 地台几何 */

export function createIslandGeometry(options = {}) {
  const rx = options.rx ?? ISLAND.rx
  const rz = options.rz ?? ISLAND.rz
  const rings = options.rings ?? ISLAND.rings
  const sectors = options.sectors ?? ISLAND.sectors
  const flatRatio = options.flatRatio ?? ISLAND.flatRatio
  const rimBulge = options.rimBulge ?? ISLAND.rimBulge
  const rimDepth = options.rimDepth ?? ISLAND.rimDepth

  const rnd = mulberry32(ISLAND.seed)
  const wobble = new SimplexWobble(rnd)
  const tint = mulberry32(ISLAND.seed + 17)

  // 外轮廓：圆 + 两层圆滑起伏，边不是死板的圆；夹在 10 m 内，整体刚好 20 × 20
  const maxR = Math.min(rx, rz)
  const outlineAt = (theta) => {
    const c = Math.cos(theta)
    const s = Math.sin(theta)
    const oval = 1 / Math.sqrt((c / rx) ** 2 + (s / rz) ** 2)
    const w =
      1 +
      0.035 * wobble.at(c * 1.6 + 3.1, s * 1.6 - 2.2) +
      0.018 * wobble.at(c * 4.3 - 1.7, s * 4.3 + 4.5)
    return Math.min(oval * w, maxR)
  }

  const grass = new THREE.Color(ISLAND.grassColor)
  const grassDark = new THREE.Color(ISLAND.grassDark)
  const soil = new THREE.Color(ISLAND.soilColor)
  const soilDark = new THREE.Color(ISLAND.soilDark)
  const tmp = new THREE.Color()

  const pos = []
  const col = []
  const uv = []
  const idx = []

  for (let i = 0; i <= rings; i += 1) {
    const t = i / rings
    const onTop = t <= flatRatio
    const s = onTop ? 0 : (t - flatRatio) / (1 - flatRatio)

    for (let j = 0; j < sectors; j += 1) {
      const theta = (j / sectors) * Math.PI * 2
      const R = outlineAt(theta)

      let r
      let y
      if (onTop) {
        r = (t / flatRatio) * R * flatRatio
        y = 0
      } else {
        // 土边：先向外鼓出到 10 m（正好卡在 20 × 20 里），再往里收、同时沉下去
        r = R * (flatRatio + rimBulge * Math.sin(Math.PI * s))
        y = -rimDepth * Math.pow(s, 1.3)
      }

      const x = Math.cos(theta) * r
      const z = Math.sin(theta) * r
      pos.push(x, y, z)
      uv.push(x / (2 * rx) + 0.5, z / (2 * rz) + 0.5)

      // 顶点色：顶面草地（带明暗斑），土边草→土→深土
      const patch = tint() * 0.6 + 0.2
      if (onTop) {
        tmp.copy(grass).lerp(grassDark, patch * 0.7)
      } else {
        const grassBlend = (1 - smoothstep(0.02, 0.38, s)) * 0.6
        tmp.copy(soil).lerp(soilDark, smoothstep(0.18, 1, s) * 0.85)
        tmp.lerp(grass, grassBlend)
      }
      col.push(tmp.r, tmp.g, tmp.b)
    }
  }

  // 环与环之间连面（法线朝上的绕序）
  for (let i = 0; i < rings; i += 1) {
    for (let j = 0; j < sectors; j += 1) {
      const j2 = (j + 1) % sectors
      const a = i * sectors + j
      const b = i * sectors + j2
      const c = (i + 1) * sectors + j
      const d = (i + 1) * sectors + j2
      idx.push(a, b, c, b, d, c)
    }
  }

  // 底面：最外圈扇到一个中心点，把土底封上
  const last = rings * sectors
  const center = pos.length / 3
  pos.push(0, -rimDepth, 0)
  col.push(soilDark.r, soilDark.g, soilDark.b)
  uv.push(0.5, 0.5)
  for (let j = 0; j < sectors; j += 1) {
    const j2 = (j + 1) % sectors
    idx.push(center, last + j, last + j2)
  }

  const geo = new THREE.BufferGeometry()

  // 把占地精确裁到 20 × 20（圆盘）+ 水平居中
  let miX = Infinity, maX = -Infinity, miZ = Infinity, maZ = -Infinity
  for (let i = 0; i < pos.length; i += 3) {
    miX = Math.min(miX, pos[i]); maX = Math.max(maX, pos[i])
    miZ = Math.min(miZ, pos[i + 2]); maZ = Math.max(maZ, pos[i + 2])
  }
  const sx = (2 * rx) / Math.max(maX - miX, 1e-6)
  const sz = (2 * rz) / Math.max(maZ - miZ, 1e-6)
  const cx = (miX + maX) / 2
  const cz = (miZ + maZ) / 2
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (pos[i] - cx) * sx
    pos[i + 2] = (pos[i + 2] - cz) * sz
    uv[i / 3 * 2] = pos[i] / (2 * rx) + 0.5
    uv[i / 3 * 2 + 1] = pos[i + 2] / (2 * rz) + 0.5
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map(() => 0), 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  geo.computeBoundingBox()
  return geo
}

/** 确定性的二维起伏噪声（够用即可，不引 SimplexNoise） */
function SimplexWobble(rnd) {
  const table = new Float32Array(256)
  for (let i = 0; i < 256; i += 1) table[i] = rnd() * 2 - 1
  const hash = (x, y) => {
    const h = Math.imul(x * 374761393 + y * 668265263, 1274126177)
    return table[(h >>> 24) & 255]
  }
  const lerp = (a, b, t) => a + (b - a) * t
  const smooth = (t) => t * t * (3 - 2 * t)
  return {
    at(x, y) {
      const xi = Math.floor(x)
      const yi = Math.floor(y)
      const xf = smooth(x - xi)
      const yf = smooth(y - yi)
      const a = hash(xi, yi)
      const b = hash(xi + 1, yi)
      const c = hash(xi, yi + 1)
      const d = hash(xi + 1, yi + 1)
      return lerp(lerp(a, b, xf), lerp(c, d, xf), yf)
    },
  }
}

/* -------------------------------------------------------------- 地台材质 */

export function createIslandMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,       // 颜色全交给顶点色
    map: makeSpeckleTexture(14, 11),
    bumpMap: makeSpeckleTexture(14, 11),
    bumpScale: 0.08,
    roughness: 0.95,
    metalness: 0,
    vertexColors: true,
    side: THREE.DoubleSide,
  })
}

export function createIsland(options = {}) {
  const g = new THREE.Group()
  g.name = 'island'

  // 地台本体（草地 + 土边）：纯展示，不参与 App 的平台计算
  const mesh = new THREE.Mesh(createIslandGeometry(options), createIslandMaterial())
  mesh.name = 'island_mesh'
  mesh.receiveShadow = true
  mesh.castShadow = true
  g.add(mesh)

  // 平面层：栅栏里那一圈（半径 ≈ 10 的圆）。不可见，只提供尺寸 / 高度 / 形状：
  // App 按它的包围盒算平台中心与高度，按它的几何裁摆放网格。
  const radius = options.planeRadius ?? ISLAND.planeRadius
  const plane = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 72).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial(),
  )
  plane.name = 'plane_layer'
  plane.position.y = 0.001 // 贴在草地顶面上（不可见，不会打架）
  plane.visible = false
  plane.castShadow = false
  plane.receiveShadow = false
  plane.userData.isPlaneLayer = true
  g.add(plane)

  return g
}

/* -------------------------------------------------------------- 木栅栏 */

/**
 * 四周的木栅栏：宽一点的圆头栅栏片 + 两道扁木条（参考图那种矮胖围栏），
 * 正面台阶处留一个缺口。整组单独一个名字，不参与 App 的平台尺寸计算。
 */
export function createFence(options = {}) {
  const g = new THREE.Group()
  g.name = 'fence'

  const R = options.fenceRadius ?? ISLAND.fenceRadius
  const gap = options.fenceGap ?? ISLAND.fenceGap
  const color = options.fenceColor ?? ISLAND.fenceColor

  const picketW = 0.6 // 片宽（宽一点，不密）
  const picketD = 0.2 // 厚度
  const picketH = 1 // 直段高（圆头再加 picketW / 2）
  const spacing = 1.3 // 间距
  const arcSegs = 10
  const count = Math.max(8, Math.round((Math.PI * 2 * R) / spacing))

  const pos = []
  const idx = []
  const addQuad = (a, b, c, d) => idx.push(a, b, c, a, c, d)

  // 一根栅栏片：侧面轮廓 = 底边 → 直边 → 半圆头，沿厚度方向挤出
  const addPicket = (theta) => {
    const c = Math.cos(theta)
    const s = Math.sin(theta)
    // 局部 x 沿切线、局部 z 沿半径向外
    const put = (lx, ly, lz) =>
      pos.push(c * R - s * lx + c * lz, ly, s * R + c * lx + s * lz)

    const hw = picketW / 2
    const outline = [
      [-hw, 0],
      [hw, 0],
      [hw, picketH],
    ]
    for (let i = 1; i < arcSegs; i += 1) {
      const a = (i / arcSegs) * Math.PI
      outline.push([Math.cos(a) * hw, picketH + Math.sin(a) * hw])
    }
    outline.push([-hw, picketH])

    const hd = picketD / 2
    const n = outline.length
    const base = pos.length / 3
    for (const z of [-hd, hd]) {
      for (const [x, y] of outline) put(x, y, z)
    }
    // 前后面的中心点（扇形封盖）
    put(0, picketH * 0.45, -hd)
    put(0, picketH * 0.45, hd)
    const frontC = base + n * 2
    const backC = base + n * 2 + 1

    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n
      const f0 = base + i
      const f1 = base + j
      const b0 = base + n + i
      const b1 = base + n + j
      idx.push(frontC, f1, f0)
      idx.push(backC, b0, b1)
      addQuad(f0, f1, b1, b0)
    }
  }

  const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  for (let i = 0; i < count; i += 1) {
    const theta = (i / count) * Math.PI * 2
    if (Math.abs(norm(theta + Math.PI / 2)) < gap / 2) continue // 正面（-Z）留缺口
    addPicket(theta)
  }

  // 两道横向木条：圆截面长条，两头做成圆头收口（不尖、不伤人）
  const bandW = 0.13
  const bandH = 0.14
  const railSegs = 120
  const phiN = 10 // 截面点数（椭圆）
  for (const y of [0.26, 0.66]) {
    const a0 = -Math.PI / 2 + gap / 2
    const a1 = a0 + (Math.PI * 2 - gap)
    const capLen = 0.1 // 圆头伸出长度（弧长）
    const capAng = capLen / R
    const a = bandW / 2
    const b = bandH / 2

    // 截面序列：起点圆头 → 弧身 → 终点圆头
    const sections = []
    const capSteps = 4
    for (let k = capSteps; k >= 1; k -= 1) {
      const t = k / (capSteps + 1)
      sections.push({ ang: a0 - capAng * Math.sin((t * Math.PI) / 2), sc: Math.cos((t * Math.PI) / 2) })
    }
    for (let i = 0; i <= railSegs; i += 1) {
      sections.push({ ang: a0 + ((a1 - a0) * i) / railSegs, sc: 1 })
    }
    for (let k = 1; k <= capSteps; k += 1) {
      const t = k / (capSteps + 1)
      sections.push({ ang: a1 + capAng * Math.sin((t * Math.PI) / 2), sc: Math.cos((t * Math.PI) / 2) })
    }

    const rings = sections.map(({ ang, sc }) => {
      const ring = []
      for (let i = 0; i < phiN; i += 1) {
        const phi = (i / phiN) * Math.PI * 2
        const rr = R + a * sc * Math.cos(phi)
        const yy = y + b * sc * Math.sin(phi)
        pos.push(Math.cos(ang) * rr, yy, Math.sin(ang) * rr)
        ring.push(pos.length / 3 - 1)
      }
      return ring
    })

    for (let s = 0; s < rings.length - 1; s += 1) {
      const A = rings[s]
      const B = rings[s + 1]
      for (let i = 0; i < phiN; i += 1) {
        const i2 = (i + 1) % phiN
        addQuad(A[i], A[i2], B[i2], B[i])
      }
    }

    // 两头晕圆：从最后一圈扇到一个顶点
    const tipR = R
    for (const [ring, tipAng] of [
      [rings[0], a0 - capAng],
      [rings[rings.length - 1], a1 + capAng],
    ]) {
      pos.push(Math.cos(tipAng) * tipR, y, Math.sin(tipAng) * tipR)
      const tip = pos.length / 3 - 1
      for (let i = 0; i < phiN; i += 1) {
        idx.push(ring[i], ring[(i + 1) % phiN], tip)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()

  const wood = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.8,
    metalness: 0,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geo, wood)
  mesh.name = 'fence_pickets'
  mesh.castShadow = true
  mesh.receiveShadow = true
  g.add(mesh)

  return g
}

/* ------------------------------------------------------------ 正面台阶 */

/** 石头贴图：暖米色底 + 斑驳 + 细小石粒，当作 map / bump 都能用 */
let stoneCanvas = null

function getStoneCanvas() {
  if (stoneCanvas) return stoneCanvas
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const rnd = mulberry32(ISLAND.seed + 99)

  ctx.fillStyle = '#ece2d0'
  ctx.fillRect(0, 0, size, size)

  // 大块斑驳
  for (let i = 0; i < 90; i += 1) {
    const r = 14 + rnd() * 60
    const g = ctx.createRadialGradient(rnd() * size, rnd() * size, 0, rnd() * size, rnd() * size, r)
    const dark = rnd() > 0.45
    g.addColorStop(0, dark ? 'rgba(150,132,108,0.16)' : 'rgba(255,255,250,0.2)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 细石粒
  for (let i = 0; i < 9000; i += 1) {
    const r = 0.6 + rnd() * 2.2
    const a = 0.08 + rnd() * 0.3
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(120,102,80,${a})`
    ctx.beginPath()
    ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 几道浅浅的石缝
  ctx.globalAlpha = 0.12
  for (let i = 0; i < 16; i += 1) {
    ctx.strokeStyle = '#6f6250'
    ctx.lineWidth = 1 + rnd() * 2
    const x = rnd() * size
    const y = rnd() * size
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.bezierCurveTo(x + (rnd() - 0.5) * 160, y + (rnd() - 0.5) * 160, x + (rnd() - 0.5) * 200, y + (rnd() - 0.5) * 200, x + (rnd() - 0.5) * 260, y + (rnd() - 0.5) * 260)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  stoneCanvas = canvas
  return canvas
}

function makeStoneTexture(repeat) {
  const t = new THREE.CanvasTexture(getStoneCanvas())
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  return t
}

/**
 * 正面台阶：圆润的扁石头叠三级 + 最下面一块大落脚石。
 * 每块用 32 边的圆柱压成椭圆薄片（上小下大）→ 边缘是圆的，有软软的倒角感。
 */
export function createEntrance(options = {}) {
  const g = new THREE.Group()
  g.name = 'entrance'

  const rnd = mulberry32(ISLAND.seed + 5)
  const stoneMats = STONE_TONES.map((hex, i) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      map: makeStoneTexture(1.4 + i * 0.3),
      bumpMap: makeStoneTexture(2.6 + i * 0.4),
      bumpScale: 0.14,
      roughness: 0.86,
      metalness: 0,
    }),
  )

  // 圆润薄石：圆柱压成椭圆，上口略小 → 有圆角感
  const slab = (w, h, d, x, topY, z, rotY, matIdx) => {
    const geo = new THREE.CylinderGeometry(1, 1.07, 1, 32, 1)
    const mesh = new THREE.Mesh(geo, stoneMats[matIdx % stoneMats.length])
    mesh.scale.set(w / 2, h, d / 2)
    mesh.position.set(x, topY - h / 2, z)
    mesh.rotation.y = rotY
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  const w0 = STAIRS.width
  const d0 = STAIRS.depth
  const rise = STAIRS.rise
  // 草地边缘大约在 z ≈ -(rz * flatRatio)，台阶从这里往外排
  const frontZ = -(ISLAND.rz * ISLAND.flatRatio) + 0.45

  for (let i = 0; i < STAIRS.count; i += 1) {
    const top = -rise * i + 0.01
    const h = rise + 0.6
    const w = w0 - i * 0.22
    g.add(slab(
      w,
      h,
      d0,
      (rnd() - 0.5) * 0.14,
      top,
      frontZ - d0 * (i + 0.5),
      (rnd() - 0.5) * 0.07,
      i,
    ))
  }

  // 最下面一块大一点的落脚石
  const lastTop = -rise * STAIRS.count
  g.add(slab(w0 + 1.1, 0.55, d0 * 1.5, 0, lastTop, frontZ - d0 * (STAIRS.count + 0.8), 0.02, 1))

  // 边上两颗小石头，添点可爱感
  g.add(slab(0.9, 0.42, 0.8, w0 / 2 + 0.85, -0.05, frontZ - d0 * 0.4, 0.4, 2))
  g.add(slab(0.7, 0.34, 0.66, -w0 / 2 - 0.75, -0.16, frontZ - d0 * 1.1, -0.3, 0))

  return g
}

/** 石阶的三种暖灰调 */
const STONE_TONES = [0xd8c6a8, 0xcdb99a, 0xe2d2b6]

/* ---------------------------------------------------------------- 灯光 */

export function createScene4Lights() {
  const g = new THREE.Group()
  g.name = 'scene4_lights'

  const sun = new THREE.DirectionalLight(0xfff0d8, 2.5)
  sun.name = 'sun'
  sun.position.set(-20, 26, 16)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const cam = sun.shadow.camera
  cam.left = -28
  cam.right = 28
  cam.top = 28
  cam.bottom = -28
  cam.near = 0.5
  cam.far = 90
  cam.updateProjectionMatrix()
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  sun.target.position.set(0, 0, 0)
  g.add(sun)
  g.add(sun.target)

  const ambient = new THREE.AmbientLight(0xcfe0ee, 0.6)
  ambient.name = 'ambient'
  g.add(ambient)

  return g
}

/* ---------------------------------------------------------------- 组装 */

export function createScene4(options = {}) {
  const { lights = true } = options
  const g = new THREE.Group()
  g.name = 'scene4'
  g.userData.realistic = true

  g.add(createIsland(options))
  g.add(createFence(options))
  g.add(createEntrance(options))
  if (lights) g.add(createScene4Lights())

  return g
}

export default createScene4
