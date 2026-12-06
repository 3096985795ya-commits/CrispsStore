import * as THREE from 'three'

/**
 * house5 —— 蘑菇屋（three.js 程序生成）
 *
 * 参照 src/models/bbafd676-0232-4db0-937e-166bdb38e9d5.png：
 *   · 只做蘑菇本体：伞盖（橙棕 + 奶白圆斑 + 深色伞褶内侧）、圆润的蘑菇柄、
 *     伞盖上长出来的那一小朵蘑菇。栅栏 / 台阶 / 草地 / 桌椅 / 小花 都不做。
 *   · 蘑菇柄是空心的：外壁 + 内壁（壁厚 0.26 m），正面开拱形门洞，两侧各开一个圆窗，
 *     屋里有地板 —— 以后可以直接往里面摆东西。
 *   · 最下面是一块 10 × 10 的地台（模型外接盒正好 10 × 10）。
 *   · 门是饼干门，可以点击开合（交互件 interactive_house5_door，绕铰链竖轴旋转）；
 *     窗户是饼干框 + 田字格窗棂。
 *
 * 1 单位 = 1 米，底面 y = 0（地台在 y < 0），正面（门）朝 -Z。
 */

/* ------------------------------------------------------------------ 尺寸 */
const BASE_W = 10            // 底板 10 × 10
const BASE_H = 0.26
const BASE_TOP_Y = 0.08      // 蘑菇从白底板顶面开始长
const STEM_H = 4.6           // 蘑菇柄高度
const STEM_T = 0.26          // 壁厚
const RIM = 0.085            // 门 / 窗洞口外凸的饼干边框厚度

/* 蘑菇柄半径曲线（v = 0 底部 → 1 顶部） */
const stemProfile = new THREE.SplineCurve([
  new THREE.Vector2(0.0, 2.52),
  new THREE.Vector2(0.08, 2.62),
  new THREE.Vector2(0.2, 2.58),
  new THREE.Vector2(0.36, 2.32),
  new THREE.Vector2(0.55, 1.96),
  new THREE.Vector2(0.72, 1.66),
  new THREE.Vector2(0.86, 1.6),
  new THREE.Vector2(0.95, 1.76),
  new THREE.Vector2(1.0, 1.94),
])

function stemRadius(v) {
  return stemProfile.getPoint(THREE.MathUtils.clamp(v, 0, 1)).y
}

/* 伞盖外轮廓（半径, 高度）：从伞顶一直到伞沿（点给密一点，旋出来的面才顺） */
const CAP_OUTER = [
  [0.0, 7.42],
  [0.35, 7.38],
  [0.85, 7.24],
  [1.35, 7.0],
  [1.75, 6.74],
  [2.15, 6.42],
  [2.5, 6.1],
  [2.85, 5.7],
  [3.2, 5.28],
  [3.55, 4.95],
  [3.82, 4.66],
  [4.05, 4.42],
  [4.22, 4.28],
  [4.32, 4.18],
]

/* 伞盖内侧（伞褶）：从伞沿折回、往里往上收，最后落在蘑菇柄顶口上 */
const CAP_INNER = [
  [4.32, 4.18],
  [4.14, 4.0],
  [3.6, 4.5],
  [2.85, 5.02],
  [2.1, 5.28],
  [1.62, 4.82],
  [1.52, 4.6],
]

/* 门洞 / 圆窗在 (u, v) 参数空间里的形状 */
const DOOR = { halfU: 0.064, top: 0.6, arch: 0.17 }
const WINDOWS = [
  { u: 0.126, v: 0.46, ru: 0.029, rv: 0.08 },
  { u: -0.126, v: 0.46, ru: 0.029, rv: 0.08 },
]

function angDist(u, center) {
  let d = (u - center) % 1
  if (d < -0.5) d += 1
  if (d > 0.5) d -= 1
  return d
}

function doorTopAt(u) {
  // 注意：u 是环形坐标（0/1 是接缝，也是门正中），
  // 必须用带符号的角距算，否则门左半边会被当成平顶（上面就会留一块墙）
  const t = Math.abs(angDist(u, 0)) / DOOR.halfU
  const straight = DOOR.top - DOOR.arch
  if (t >= 1) return straight
  return straight + DOOR.arch * Math.sqrt(Math.max(0, 1 - t * t))
}

function isDoorHole(u, v) {
  if (Math.abs(angDist(u, 0)) > DOOR.halfU) return false
  return v <= doorTopAt(u)
}

function isWindowHole(u, v) {
  for (const w of WINDOWS) {
    const du = angDist(u, w.u) / w.ru
    const dv = (v - w.v) / w.rv
    if (du * du + dv * dv <= 1) return true
  }
  return false
}

/*
 * 把“洞口边界上的顶点”吸到解析边界上（门拱 / 圆窗）
 * —— 不吸的话，洞边是按网格格子走的，会呈阶梯状（门右上角那种不协调感）
 */
function nearestHoleBoundary(u, v) {
  let best = null
  let bestD = Infinity

  // 门的中心在 u = 0（也是接缝），所以用“带符号角距”来算，接缝两侧才对得上
  const d = angDist(u, 0)
  const ad = Math.abs(d)
  const vTop = doorTopAt(Math.min(ad, DOOR.halfU))

  if (ad <= DOOR.halfU && v > vTop) {
    bestD = v - vTop
    best = { u, v: vTop }
  } else if (ad > DOOR.halfU && v <= vTop) {
    const dd = ad - DOOR.halfU
    if (dd < bestD) {
      bestD = dd
      best = { u: Math.sign(d || 1) * DOOR.halfU, v }
    }
  } else if (ad > DOOR.halfU && v > vTop) {
    const dd = (ad - DOOR.halfU) + (v - vTop)
    if (dd < bestD) {
      bestD = dd
      best = { u: Math.sign(d || 1) * DOOR.halfU, v: vTop }
    }
  }

  for (const w of WINDOWS) {
    const pu = angDist(u, w.u) / w.ru
    const pv = (v - w.v) / w.rv
    const rho = Math.hypot(pu, pv)
    if (rho < 1e-6) continue
    const dd = Math.abs(rho - 1) * Math.min(w.ru * 0.5, w.rv)
    if (dd < bestD) {
      bestD = dd
      best = { u: w.u + (pu / rho) * w.ru, v: w.v + (pv / rho) * w.rv }
    }
  }

  if (!best) return null
  let nu = best.u % 1
  if (nu < 0) nu += 1
  return { u: nu, v: best.v }
}

/* ------------------------------------------------------------------ 采样轴（洞口附近加密，洞口边缘才不会像锯齿） */
const snap = (v) => Math.round(v * 1e5) / 1e5

const US = (() => {
  const set = new Set()
  const add = (u) => {
    let w = u % 1
    if (w < 0) w += 1
    w = snap(w)
    if (w < 1) set.add(w)
  }
  const BASE = 64
  for (let i = 0; i < BASE; i += 1) add(i / BASE)
  for (let k = -30; k <= 30; k += 1) add(k * 0.003)            // 门洞两侧（外面多铺一点，洞边网格才够细）
  for (const w of WINDOWS) {
    for (let k = -9; k <= 9; k += 1) add(w.u + k * 0.004)     // 圆窗
  }
  const list = [...set].sort((a, b) => a - b)
  list.push(1)
  return list
})()

const VS = (() => {
  const set = new Set()
  const add = (v) => {
    if (v >= 0 && v <= 1) set.add(snap(v))
  }
  const BASE = 26
  for (let j = 0; j <= BASE; j += 1) add(j / BASE)
  for (let k = -30; k <= 56; k += 1) {                        // 门拱顶（加密，拱边才不会是锉齿）
    add(DOOR.top - DOOR.arch + ((DOOR.arch + 0.008) * k) / 56)
  }
  for (const w of WINDOWS) {
    for (let k = -11; k <= 11; k += 1) add(w.v + (w.rv * k) / 11)  // 圆窗上下
  }
  return [...set].sort((a, b) => a - b)
})()

/* ------------------------------------------------------------------ 材质 */
const MAT = {
  cap: new THREE.MeshStandardMaterial({ color: 0xbf6a2b, roughness: 0.58, metalness: 0.02, side: THREE.DoubleSide }),
  capDark: new THREE.MeshStandardMaterial({ color: 0x8b4a30, roughness: 0.75, metalness: 0.02, side: THREE.DoubleSide }),
  spot: new THREE.MeshStandardMaterial({ color: 0xf7f0e1, roughness: 0.72, metalness: 0 }),
  stem: new THREE.MeshStandardMaterial({ color: 0xf1e5cd, roughness: 0.78, metalness: 0, side: THREE.DoubleSide }),
  stemInner: new THREE.MeshStandardMaterial({ color: 0xe4d6ba, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }),
  cookie: new THREE.MeshStandardMaterial({ color: 0xd8a465, roughness: 0.86, metalness: 0, side: THREE.DoubleSide }),
  cookieDark: new THREE.MeshStandardMaterial({ color: 0xa9702f, roughness: 0.8, metalness: 0 }),
  base: new THREE.MeshStandardMaterial({ color: 0xf7f4ee, roughness: 0.82, metalness: 0 }),
  baseTop: new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.86, metalness: 0 }),
  floor: new THREE.MeshStandardMaterial({ color: 0x6f4a2c, roughness: 0.85, metalness: 0 }),
  babyCap: new THREE.MeshStandardMaterial({ color: 0xa8542a, roughness: 0.6, metalness: 0.02, side: THREE.DoubleSide }),
}

/* ------------------------------------------------------------------ 小工具 */
function pushQuad(arr, a, b, c, d) {
  arr.push(a, b, c, a, c, d)
}

function profileY(points, r) {
  for (let i = 0; i < points.length - 1; i += 1) {
    const [r0, y0] = points[i]
    const [r1, y1] = points[i + 1]
    if (r >= r0 && r <= r1) {
      const t = r1 === r0 ? 0 : (r - r0) / (r1 - r0)
      return y0 + (y1 - y0) * t
    }
  }
  return points[points.length - 1][1]
}

function profileSlope(points, r) {
  for (let i = 0; i < points.length - 1; i += 1) {
    const [r0, y0] = points[i]
    const [r1, y1] = points[i + 1]
    if (r >= r0 && r <= r1) return (y1 - y0) / Math.max(r1 - r0, 1e-4)
  }
  return 0
}

/* 蘑菇柄表面上的一个点 */
function stemPoint(u, v, lift = 0) {
  const r = stemRadius(v) + lift
  const a = u * Math.PI * 2
  return new THREE.Vector3(Math.sin(a) * r, v * STEM_H, -Math.cos(a) * r)
}

/*
 * 贴在蘑菇柄曲面上的片（门扇、窗棂都用它）
 * uvAt(s, t) 返回 { u, v }；沿法线方向抬 lift，厚度 thickness
 */
function surfacePanel({ uvAt, thickness = 0.08, lift = 0, nu = 14, nv = 12 }) {
  const pos = []
  const idx = []
  const seg1 = nu + 1

  for (let layer = 0; layer < 2; layer += 1) {
    for (let j = 0; j <= nv; j += 1) {
      for (let i = 0; i <= nu; i += 1) {
        const { u, v } = uvAt(i / nu, j / nv)
        const r = Math.max(stemRadius(v) + lift - layer * thickness, 0.15)
        const a = u * Math.PI * 2
        pos.push(Math.sin(a) * r, v * STEM_H, -Math.cos(a) * r)
      }
    }
  }

  const O = (i, j) => j * seg1 + i
  const I = (i, j) => (nv + 1) * seg1 + j * seg1 + i

  for (let j = 0; j < nv; j += 1) {
    for (let i = 0; i < nu; i += 1) {
      pushQuad(idx, O(i, j), O(i, j + 1), O(i + 1, j + 1), O(i + 1, j))       // 外面
      pushQuad(idx, I(i, j), I(i + 1, j), I(i + 1, j + 1), I(i, j + 1))       // 里面
    }
  }
  for (let i = 0; i < nu; i += 1) {
    pushQuad(idx, O(i, 0), O(i + 1, 0), I(i + 1, 0), I(i, 0))                 // 下沿
    pushQuad(idx, O(i, nv), I(i, nv), I(i + 1, nv), O(i + 1, nv))             // 上沿
  }
  for (let j = 0; j < nv; j += 1) {
    pushQuad(idx, O(0, j), I(0, j), I(0, j + 1), O(0, j + 1))                 // 左沿
    pushQuad(idx, O(nu, j), O(nu, j + 1), I(nu, j + 1), I(nu, j))             // 右沿
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

/*
 * 伞盖上的奶白斑点：直接画进伞盖的贴图里（uv 就是 LatheGeometry 自己的 uv），
 * 所以是干干净净的平面白斑，没有圆心、也没有一圈圈包起来的感觉。
 */
function makeSpottedTexture(profile, spots, baseHex, spotHex, opts = {}) {
  const W = opts.W ?? 1024
  const H = opts.H ?? 512
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = baseHex
  ctx.fillRect(0, 0, W, H)

  // 轮廓总弧长（用于把斑点尺寸换算成 v 方向的宽度）
  let total = 0
  for (let i = 0; i < profile.length - 1; i += 1) {
    total += Math.hypot(profile[i + 1][0] - profile[i][0], profile[i + 1][1] - profile[i][1])
  }

  const vOfRadius = (r) => {
    for (let i = 0; i < profile.length - 1; i += 1) {
      const r0 = profile[i][0]
      const r1 = profile[i + 1][0]
      if (Math.abs(r1 - r0) > 1e-6 && r >= Math.min(r0, r1) && r <= Math.max(r0, r1)) {
        return (i + (r - r0) / (r1 - r0)) / (profile.length - 1)
      }
    }
    return 0
  }

  const paint = (cx, cy, rx, ry, fill) => {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  for (const spot of spots) {
    const x = Math.cos(spot.angle) * spot.r
    const z = Math.sin(spot.angle) * spot.r
    const phi = Math.atan2(x, z)
    const u = ((phi / (Math.PI * 2)) % 1 + 1) % 1
    const v = vOfRadius(spot.r)
    const du = Math.min(spot.size / (Math.PI * 2 * Math.max(spot.r, 0.35)), 0.5)
    const dv = Math.min(spot.size / Math.max(total, 0.001), 0.45)

    const cx = u * W
    const cy = (1 - v) * H
    const rx = du * W
    const ry = dv * H

    // 同一个斑点可能在 u 方向接缝处，左右各多画一份
    for (const dx of [-W, 0, W]) {
      // 朝伞沿（v 变小 → 画布 y 变大）那边加一圈很淡的暗边，看着有点起伏
      paint(cx + dx, cy + ry * 0.16, rx * 1.1, ry * 1.12, opts.shadowHex || '#8e4a1e')
      paint(cx + dx, cy, rx, ry, spotHex)
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}


/* ------------------------------------------------------------------ 白色底板（底面层，占满 10 × 10） */
function buildBase() {
  const g = new THREE.Group()
  g.name = 'base_layer'

  const R = BASE_W / 2
  const slab = new THREE.Mesh(new THREE.CylinderGeometry(R, R, BASE_H, 72), MAT.base)
  slab.position.y = -BASE_H / 2
  slab.name = 'base_layer_slab'
  g.add(slab)

  // 顶上收一圈，像个托盘：只做一圈开口的斜面（不封顶）——
  // 封成实心圆盘会把整个室内地板（plane_layer）盖住，网格线也看不见了
  const top = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.32, R - 0.26, 0.08, 72, 1, true), MAT.baseTop)
  top.position.y = 0.04
  top.name = 'base_layer_top'
  g.add(top)

  return g
}

/* ------------------------------------------------------------------ 蘑菇柄（空心，带门洞 / 圆窗） */
function buildStem() {
  const g = new THREE.Group()
  g.name = 'mushroom_stem'

  const nu = US.length - 1
  const nv = VS.length - 1
  const seg1 = US.length

  const pos = []
  const wallIdx = []
  const revealIdx = []
  const frameIdx = []
  const rimMap = new Map()

  for (let layer = 0; layer < 2; layer += 1) {
    for (let j = 0; j <= nv; j += 1) {
      const v = VS[j]
      const rOut = stemRadius(v)
      const r = layer === 0 ? rOut : Math.max(rOut - STEM_T, 0.42)
      for (let i = 0; i <= nu; i += 1) {
        const a = US[i] * Math.PI * 2
        pos.push(Math.sin(a) * r, v * STEM_H, -Math.cos(a) * r)
      }
    }
  }

  const O = (i, j) => j * seg1 + i
  const I = (i, j) => (nv + 1) * seg1 + j * seg1 + i

  const uCenter = (i) => {
    const k = ((i % nu) + nu) % nu
    return (US[k] + US[k + 1]) / 2
  }
  const vCenter = (j) => (VS[j] + VS[j + 1]) / 2

  // 先标记“碰着洞口”的格子（四角 / 边中点 / 中心，共 9 点）
  const touchesHole = (i, j) => {
    const k = ((i % nu) + nu) % nu
    const u0 = US[k]
    const u1 = k === nu - 1 ? 1 : US[k + 1]
    const v0 = VS[j]
    const v1 = VS[j + 1]
    const um = (u0 + u1) / 2
    const vm = (v0 + v1) / 2
    const pts = [
      [u0, v0], [um, v0], [u1, v0],
      [u0, vm], [um, vm], [u1, vm],
      [u0, v1], [um, v1], [u1, v1],
    ]
    return pts.some(([u, v]) => isDoorHole(u, v) || isWindowHole(u, v))
  }
  const cut0 = []
  for (let j = 0; j < nv; j += 1) {
    const row = []
    for (let i = 0; i < nu; i += 1) row.push(touchesHole(i, j))
    cut0.push(row)
  }
  // 往外膨胀一圈：这样就不会有“只压了一点在洞口里”的格子（开门后会看到白墙小碎片）
  const cut = []
  for (let j = 0; j < nv; j += 1) {
    const row = []
    for (let i = 0; i < nu; i += 1) {
      let v = false
      for (let dj = -1; dj <= 1 && !v; dj += 1) {
        for (let di = -1; di <= 1 && !v; di += 1) {
          const jj = j + dj
          if (jj < 0 || jj >= nv) continue
          if (cut0[jj][((i + di) % nu + nu) % nu]) v = true
        }
      }
      row.push(v)
    }
    cut.push(row)
  }
  const holeAt = (i, j) => {
    if (j < 0 || j >= nv) return false
    return cut[j][((i % nu) + nu) % nu]
  }

  /* 注：不再把洞边顶点“吸附”到解析拱线上（会把实心格子的顶点拖进门洞，
     形成一小条白色飞边）。现在靠「多挖一圈 + 门框/门洞内壁盖住」来解决。 */
  /* ---------- 不再吸附网格顶点（会拉出破面），改用“盖住”的办法：
     门扇比洞口大一圈、窗户加一圈平滑的饼干圆环，阶梯边都藏在下面 ---------- */

  // 洞口外凸的饼干边框顶点
  const rimVertex = (index) => {
    if (rimMap.has(index)) return rimMap.get(index)
    const x = pos[index * 3]
    const y = pos[index * 3 + 1]
    const z = pos[index * 3 + 2]
    const len = Math.hypot(x, z) || 1
    const k = (len + RIM) / len
    const next = pos.length / 3
    pos.push(x * k, y, z * k)
    rimMap.set(index, next)
    return next
  }

  for (let j = 0; j < nv; j += 1) {
    for (let i = 0; i < nu; i += 1) {
      const o0 = O(i, j)
      const o1 = O(i + 1, j)
      const o2 = O(i + 1, j + 1)
      const o3 = O(i, j + 1)
      const n0 = I(i, j)
      const n1 = I(i + 1, j)
      const n2 = I(i + 1, j + 1)
      const n3 = I(i, j + 1)

      if (!holeAt(i, j)) {
        pushQuad(wallIdx, o0, o3, o2, o1)
        pushQuad(wallIdx, n0, n1, n2, n3)
        continue
      }

      const edge = (oa, ob, na, nb) => {
        pushQuad(revealIdx, oa, ob, nb, na)
      }
      if (!holeAt(i - 1, j)) edge(o0, o3, n0, n3)
      if (!holeAt(i + 1, j)) edge(o1, o2, n1, n2)
      if (j > 0 && !holeAt(i, j - 1)) edge(o0, o1, n0, n1)
      if (j + 1 < nv && !holeAt(i, j + 1)) edge(o3, o2, n3, n2)
    }
  }

  // 顶沿封口
  for (let i = 0; i < nu; i += 1) {
    pushQuad(revealIdx, O(i, nv), O(i + 1, nv), I(i + 1, nv), I(i, nv))
  }
  // 底沿封口（门洞那几段断开，别把门堵上）
  for (let i = 0; i < nu; i += 1) {
    if (holeAt(i, 0)) continue
    pushQuad(revealIdx, O(i, 0), I(i, 0), I(i + 1, 0), O(i + 1, 0))
  }

  const makeGeo = (index) => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setIndex(index)
    geo.computeVertexNormals()
    return geo
  }

  const wall = new THREE.Mesh(makeGeo(wallIdx), MAT.stem)
  wall.name = 'stem_wall'
  g.add(wall)

  // 洞口的侧壁不再单独建（它的边界是阶梯状的，会在门框里露出一条锯齿）——
  // 现在改由平滑的门洞内壁 buildDoorJamb() 包住墙的厚度。

  // 室内地板（就是 App 的「平面层 plane_layer」：铺在底面层顶面、蘑菇柄墙以内）：
  // App 按它的范围限制家具摆放、按它的顶面确定室内地面高度。
  const floorR = Math.max(stemRadius(0.03) - STEM_T - 0.03, 0.4)
  const floor = new THREE.Mesh(new THREE.CircleGeometry(floorR, 56), MAT.floor)
  floor.name = 'plane_layer'
  floor.rotation.x = -Math.PI / 2
  floor.position.y = 0.02
  g.add(floor)

  return g
}

/* ------------------------------------------------------------------ 饼干田字窗 */
function buildWindows() {
  const g = new THREE.Group()
  g.name = 'mushroom_windows'

  for (const w of WINDOWS) {
    const barU = 0.0085
    const barV = 0.016

    // 外面一圈平滑的饼干圆环（把洞口阶梯边盖住）
    const collar = new THREE.Mesh(surfacePanel({
      uvAt: (s, t) => {
        const a = s * Math.PI * 2
        const rho = 0.8 + t * 0.58
        return { u: w.u + Math.cos(a) * w.ru * rho, v: w.v + Math.sin(a) * w.rv * rho }
      },
      thickness: 0.05,
      lift: 0.018,
      nu: 44,
      nv: 2,
    }), MAT.cookie)
    collar.name = 'window_collar'
    g.add(collar)

    // 竖窗棂（两端按圆的轮廓收窄，正好卡在窗洞里）
    const vBar = new THREE.Mesh(surfacePanel({
      uvAt: (s, t) => {
        const v = w.v - w.rv * 0.87 + t * w.rv * 1.74
        const k = Math.sqrt(Math.max(0, 1 - ((v - w.v) / w.rv) ** 2))
        return { u: w.u + (s - 0.5) * 2 * barU * k, v }
      },
      thickness: 0.055,
      lift: 0.034,
      nu: 3,
      nv: 14,
    }), MAT.cookie)
    vBar.name = 'window_bar_v'
    g.add(vBar)

    // 横窗棂
    const hBar = new THREE.Mesh(surfacePanel({
      uvAt: (s, t) => {
        const u = w.u + (s - 0.5) * w.ru * 1.74
        const k = Math.sqrt(Math.max(0, 1 - ((u - w.u) / w.ru) ** 2))
        return { u, v: w.v + (t - 0.5) * 2 * barV * k }
      },
      thickness: 0.055,
      lift: 0.034,
      nu: 14,
      nv: 3,
    }), MAT.cookie)
    hBar.name = 'window_bar_h'
    g.add(hBar)
  }

  return g
}

/* ------------------------------------------------------------------ 饼干门（可点击开合） */
function buildDoor() {
  const hinge = new THREE.Group()
  hinge.name = 'interactive_house5_door'
  // 绕铰链竖轴转开：门扇在铰链右侧（+x）延伸，+90° 往屋外（-z）推开
  hinge.userData.rotateAxis = 'y'
  hinge.userData.rotateAngle = Math.PI / 2
  hinge.userData.state = 'start'

  const u0 = -DOOR.halfU * 0.984 - 0.012
  const u1 = DOOR.halfU * 0.984 + 0.012

  const geo = surfacePanel({
    uvAt: (s, t) => {
      const u = u0 + (u1 - u0) * s
      // 门扇比解析洞口大一圈，把“挖洞时多刨掉的那条”盖住
      return { u, v: Math.min(doorTopAt(u) * 0.994 + 0.026, 1) * t }
    },
    thickness: 0.085,
    lift: 0.015,
    nu: 16,
    nv: 14,
  })

  const panel = new THREE.Mesh(geo, MAT.cookie)
  panel.name = 'door_panel'

  // 铰链放在 u0 那一侧（世界 -X 侧），门扇绕着它转
  const hingeV = 0.22
  const hingePoint = stemPoint(u0, hingeV, 0.015)
  hinge.position.set(hingePoint.x, 0, hingePoint.z)
  panel.position.set(-hingePoint.x, 0, -hingePoint.z)
  hinge.add(panel)

  // 把手（靠门缝那一侧）
  const handleU = u1 - 0.008
  const handleV = 0.3
  const handleBase = stemPoint(handleU, handleV, 0.02)
  const outDir = stemPoint(handleU, handleV, 1).sub(stemPoint(handleU, handleV, 0)).normalize()

  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 20), MAT.cookieDark)
  plate.name = 'door_plate'
  plate.position.copy(handleBase).sub(new THREE.Vector3(hingePoint.x, 0, hingePoint.z))
  plate.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), outDir)
  hinge.add(plate)

  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 18, 14), MAT.cookieDark)
  knob.name = 'door_knob'
  knob.position
    .copy(handleBase)
    .addScaledVector(outDir, 0.07)
    .sub(new THREE.Vector3(hingePoint.x, 0, hingePoint.z))
  hinge.add(knob)

  return hinge
}

/* ------------------------------------------------------------------ 门洞内壁：沿门框外沿拉出的一圈平滑门套，把墙的阶梯边完全埋在里面 */
function buildDoorJamb() {
  const g = new THREE.Group()
  g.name = 'door_jamb'

  const hU = DOOR.halfU * 0.984
  const straight = DOOR.top - DOOR.arch
  const wU = 0.0095
  const wV = 0.026
  const hUo = hU + wU                 // 门框外沿（u）
  const topOuter = (u) => (Math.abs(u) <= hU ? doorTopAt(u) : straight) + wV
  const N = 140
  const OUT = 0.03                    // 和门框表面齐平
  const DEPTH = STEM_T + 0.06

  const pos = []
  const idx = []

  const pointAt = (s, layer) => {
    // layer 1（墙内侧）把轮廓往门洞里收一圈，形成一个喇叭口，
    // 这样墙内表面的洞边也被盖在里面
    const shrinkU = layer * 0.013
    const shrinkV = layer * 0.026
    const hu = hUo - shrinkU
    const vTop = (u) => topOuter(u) - shrinkV
    let u
    let v
    if (s < 0.24) {
      u = -hu
      v = (straight + wV - shrinkV) * (s / 0.24)
    } else if (s < 0.76) {
      const f = (s - 0.24) / 0.52
      u = -hu + 2 * hu * f
      v = vTop(u)
    } else {
      const f = (s - 0.76) / 0.24
      u = hu
      v = (straight + wV - shrinkV) * (1 - f)
    }
    const r = stemRadius(v) + OUT - layer * DEPTH
    const a = u * Math.PI * 2
    pos.push(Math.sin(a) * r, v * STEM_H, -Math.cos(a) * r)
  }

  for (let layer = 0; layer < 2; layer += 1) {
    for (let i = 0; i <= N; i += 1) pointAt(i / N, layer)
  }
  const seg = N + 1
  for (let i = 0; i < N; i += 1) {
    pushQuad(idx, i, i + seg, i + 1 + seg, i + 1)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()

  const mesh = new THREE.Mesh(geo, MAT.cookie)
  mesh.material.side = THREE.DoubleSide
  mesh.name = 'door_jamb_mesh'
  g.add(mesh)
  return g
}

/* ------------------------------------------------------------------ 门套：平滑的饼干框，盖住挖洞留下的阶梯边 */
function buildDoorFrame() {
  const g = new THREE.Group()
  g.name = 'door_frame'

  const hU = DOOR.halfU * 0.984
  const straight = DOOR.top - DOOR.arch
  const wU = 0.0095        // u 方向往外扩
  const wV = 0.026         // v 方向往外扩
  const inU = 0.0035       // 往门洞里多盖一点，把残留的阶梯边压住
  const inV = 0.007
  const lift = 0.03        // 门框比门扇更靠外，开门时门扇不会遮住它
  const thickness = 0.05

  const topIn = (u) => (Math.abs(u) <= hU ? doorTopAt(u) : straight) - inV

  // 上方：跟着拱顶走的一条带
  const arch = new THREE.Mesh(surfacePanel({
    uvAt: (s, t) => {
      const u = -(hU + wU) + (hU + wU) * 2 * s
      return { u, v: topIn(u) + (wV + inV) * t }
    },
    thickness,
    lift,
    nu: 44,
    nv: 3,
  }), MAT.cookie)
  arch.name = 'door_frame_arch'
  g.add(arch)

  // 左右两条竖框
  for (const [i, u0, u1] of [[0, -hU - wU, -hU + inU], [1, hU - inU, hU + wU]]) {
    const side = new THREE.Mesh(surfacePanel({
      uvAt: (s, t) => ({ u: u0 + (u1 - u0) * s, v: (straight - inV + (wV + inV)) * t }),
      thickness,
      lift,
      nu: 2,
      nv: 22,
    }), MAT.cookie)
    side.name = `door_frame_side_${i}`
    g.add(side)
  }

  return g
}

/* ------------------------------------------------------------------ 伞盖 */
/*
 * 伞盖上的白斑：随机撒（固定种子，每次生成一样），但彼此不重叠、也不碰伞顶/伞沿，
 * 所以分布是零散的，不是一圈圈排队。
 */
const CAP_SPOTS = (() => {
  let seed = 20240607
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  // 伞面上两点的近似距离（径向差 + 弧长）
  const gap = (a, b) => {
    let da = Math.abs(a.angle - b.angle) % (Math.PI * 2)
    if (da > Math.PI) da = Math.PI * 2 - da
    return Math.hypot(a.r - b.r, da * ((a.r + b.r) / 2))
  }

  const spots = []
  // 小蘑菇站在那儿，那块不放斑点
  const taken = [{ angle: -0.62, r: 1.85, size: 0.85 }]

  for (let tries = 0; tries < 6000 && spots.length < 15; tries += 1) {
    const size = 0.32 + rand() * 0.56
    const rMin = 0.6 + size
    const rMax = 4.05 - size
    if (rMax <= rMin) continue
    const spot = { angle: rand() * Math.PI * 2, r: rMin + rand() * (rMax - rMin), size }
    if (taken.some((t) => gap(spot, t) < spot.size + t.size + 0.12)) continue
    spots.push(spot)
    taken.push(spot)
  }
  return spots
})()

function buildCap() {
  const g = new THREE.Group()
  g.name = 'mushroom_cap'

  const capMat = new THREE.MeshStandardMaterial({
    map: makeSpottedTexture(CAP_OUTER, CAP_SPOTS, '#bf6a2b', '#f7f0e1', { shadowHex: '#8f4a1e' }),
    roughness: 0.58,
    metalness: 0.02,
    side: THREE.DoubleSide,
  })

  const outer = new THREE.Mesh(
    new THREE.LatheGeometry(CAP_OUTER.map(([r, y]) => new THREE.Vector2(r, y)), 96),
    capMat,
  )
  outer.name = 'cap_outer'
  g.add(outer)

  const inner = new THREE.Mesh(
    new THREE.LatheGeometry(CAP_INNER.map(([r, y]) => new THREE.Vector2(r, y)), 96),
    MAT.capDark,
  )
  inner.name = 'cap_inner'
  g.add(inner)

  return g
}

/* ------------------------------------------------------------------ 伞盖上长出来的小蘑菇 */
const BABY_CAP = [
  [0, 0.5],
  [0.34, 0.42],
  [0.62, 0.28],
  [0.82, 0.06],
  [0.86, -0.04],
  [0.78, -0.06],
  [0.5, 0.06],
  [0.3, 0.1],
]

const BABY_SPOTS = (() => {
  let seed = 77
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const gap = (a, b) => {
    let da = Math.abs(a.angle - b.angle) % (Math.PI * 2)
    if (da > Math.PI) da = Math.PI * 2 - da
    return Math.hypot(a.r - b.r, da * ((a.r + b.r) / 2))
  }
  const spots = []
  for (let tries = 0; tries < 800 && spots.length < 4; tries += 1) {
    const size = 0.09 + rand() * 0.06
    const spot = { angle: rand() * Math.PI * 2, r: 0.12 + rand() * 0.5, size }
    if (spots.some((t) => gap(spot, t) < spot.size + t.size + 0.03)) continue
    spots.push(spot)
  }
  return spots
})()

function buildBabyMushroom() {
  const g = new THREE.Group()
  g.name = 'mushroom_baby'

  const r = 1.85
  const angle = -0.62
  const y = profileY(CAP_OUTER, r)

  g.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r)
  g.rotation.set(0.12, 0, -0.18)

  // 柄往下多埋 0.42（伞面在这里是斜的，柄口径 0.34，不埋深一点就会悬空）
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.45, 20), MAT.stem)
  stem.position.y = 0.305
  stem.name = 'baby_stem'
  g.add(stem)

  const babyMat = new THREE.MeshStandardMaterial({
    map: makeSpottedTexture(BABY_CAP, BABY_SPOTS, '#a8542a', '#f7f0e1', {
      shadowHex: '#7b3518', W: 512, H: 256,
    }),
    roughness: 0.6,
    metalness: 0.02,
    side: THREE.DoubleSide,
  })

  const cap = new THREE.Mesh(
    new THREE.LatheGeometry(BABY_CAP.map(([rr, yy]) => new THREE.Vector2(rr, yy)), 48),
    babyMat,
  )
  cap.position.y = 0.8
  cap.name = 'baby_cap'
  g.add(cap)

  return g
}

/* ------------------------------------------------------------------ 组装 */
export function createHouse5() {
  const g = new THREE.Group()
  g.name = 'house5'
  g.userData.cartoon = true

  g.add(buildBase())

  // 蘑菇本体：整体放大一点，撑在白色底板上
  const mush = new THREE.Group()
  mush.name = 'mushroom'
  mush.scale.setScalar(2)
  mush.position.y = BASE_TOP_Y - 0.1
  mush.add(buildStem())
  mush.add(buildWindows())
  mush.add(buildDoorJamb())
  mush.add(buildDoorFrame())
  mush.add(buildDoor())
  mush.add(buildCap())
  mush.add(buildBabyMushroom())
  g.add(mush)

  // 给以后往屋里摆东西用：内腔半径 / 地板高度 / 顶棚高度
  g.userData.interior = {
    floorY: BASE_TOP_Y + 0.02 * 1.1,
    radius: Math.max(stemRadius(0.06) - STEM_T - 0.06, 0.4) * 1.1,
    ceilingY: BASE_TOP_Y + 4.7 * 1.1,
    center: { x: 0, y: BASE_TOP_Y + 0.02 * 1.1, z: 0 },
  }

  g.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.receiveShadow = true
  })

  return g
}

export default createHouse5
