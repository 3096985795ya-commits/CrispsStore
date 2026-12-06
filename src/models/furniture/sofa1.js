import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

/** 模型名称（Home 的面板直接用它显示） */
export const name = '皮沙发'

/**
 * sofa1 —— 复古棕色皮沙发（双人位，参考 src/models/ebe4b430-…-1f8a079299c1.png）
 *
 * 结构：
 *   · 6 根细金属脚（金属色圆柱）+ 一圈深色木质/皮革底座
 *   · 两块饱满的坐垫（中间有缝）
 *   · 一块大靠背垫（略后仰，中间一道竖缝）
 *   · 两侧是「扶手卷」：侧板 + 顶上一根鼓鼓的圆枕，形成卷边扶手
 *   · 扶手前缘各有一根细金属立杆 + 顶端横杆（图里的金属装饰）
 *
 * 1 单位 = 1 米；坐垫/靠背都用 RoundedBoxGeometry 做软包效果；
 * 底部在 y = 0，正面朝 -Z（和其它家具/建筑一致）。
 *
 * 用法：
 *   import { createSofa1 } from '../models/furniture/sofa1.js'
 *   scene.add(createSofa1())
 */

/* ------------------------------------------------------------------ 尺寸 */
const S = {
  width: 2.414, // 总宽（X）：扶手卷边比座身宽一点，最终占地正好 2.5
  depth: 1.04, // 总深（Z）：最终占地正好 1.0
  legH: 0.2, // 金属脚高
  plinthH: 0.1, // 底座厚
  seatH: 0.28, // 坐垫厚
  armW: 0.3, // 扶手在 X 方向的厚度
  backH: 0.54, // 靠背垫高
  backT: 0.28, // 靠背垫厚
  backLean: 0.14, // 靠背后仰（弧度）
}

/* ------------------------------------------------------------------ 材质 */

let leatherBump = null

/** 皮革纹理（细密褶皱 + 微小颗粒），只当 bump 用 */
function makeLeatherBump() {
  if (leatherBump) return leatherBump
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  let seed = 20260213
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }

  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, size, size)

  // 大块软褶皱
  for (let i = 0; i < 220; i += 1) {
    const r = 8 + rnd() * 46
    const g = ctx.createRadialGradient(rnd() * size, rnd() * size, 0, rnd() * size, rnd() * size, r)
    const dark = rnd() > 0.5
    g.addColorStop(0, dark ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.10)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2)
    ctx.fill()
  }

  // 细纹理
  for (let i = 0; i < 12000; i += 1) {
    const a = 0.05 + rnd() * 0.16
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`
    ctx.beginPath()
    ctx.arc(rnd() * size, rnd() * size, 0.5 + rnd() * 1.8, 0, Math.PI * 2)
    ctx.fill()
  }

  // 几道褶皱线
  ctx.globalAlpha = 0.14
  for (let i = 0; i < 90; i += 1) {
    ctx.strokeStyle = rnd() > 0.5 ? '#ffffff' : '#000000'
    ctx.lineWidth = 0.8 + rnd() * 2
    const x = rnd() * size
    const y = rnd() * size
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.bezierCurveTo(
      x + (rnd() - 0.5) * 90, y + (rnd() - 0.5) * 90,
      x + (rnd() - 0.5) * 120, y + (rnd() - 0.5) * 120,
      x + (rnd() - 0.5) * 150, y + (rnd() - 0.5) * 150,
    )
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  leatherBump = new THREE.CanvasTexture(canvas)
  leatherBump.wrapS = THREE.RepeatWrapping
  leatherBump.wrapT = THREE.RepeatWrapping
  leatherBump.repeat.set(2, 2)
  leatherBump.anisotropy = 4
  return leatherBump
}

function leather(color, rough = 0.52) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: rough,
    metalness: 0.04,
    bumpMap: makeLeatherBump(),
    bumpScale: 0.012,
  })
}

const MAT = {
  leather: leather(0x9c4a2a), // 干邑棕
  leatherDark: leather(0x5f2b1a, 0.6), // 底座
  leatherSeam: leather(0x87401f, 0.55), // 缝线（比面料暗一点点）
  chrome: new THREE.MeshStandardMaterial({
    color: 0xcfd3d8,
    roughness: 0.22,
    metalness: 0.92,
  }),
}

/* ------------------------------------------------------------------ 工具 */

function rounded(w, h, d, r, material, name) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  if (name) mesh.name = name
  return mesh
}

function box(w, h, d, material, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  if (name) mesh.name = name
  return mesh
}

function cyl(r, h, material, name, segs = 16) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, segs), material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  if (name) mesh.name = name
  return mesh
}

/* ------------------------------------------------------------------ 组装 */

export function createSofa1() {
  const g = new THREE.Group()
  g.name = 'sofa1'
  g.userData.type = 'sofa'
  g.userData.seats = 2

  const halfW = S.width / 2
  const halfD = S.depth / 2
  const plinthTop = S.legH + S.plinthH // 0.33
  const innerSpan = S.width - S.armW * 2 // 扶手之间

  /* ---------- 金属脚 ---------- */
  const legXs = [-(halfW - 0.13), 0, halfW - 0.13]
  for (const x of legXs) {
    for (const z of [-(S.depth / 2 - 0.115), S.depth / 2 - 0.115]) {
      const leg = cyl(0.021, S.legH, MAT.chrome, `leg_${x}_${z}`)
      leg.position.set(x, S.legH / 2, z)
      g.add(leg)
      // 脚顶端的小托片
      const cap = cyl(0.034, 0.014, MAT.chrome)
      cap.position.set(x, S.legH + 0.006, z)
      g.add(cap)
    }
  }

  /* ---------- 底座 ---------- */
  const plinth = rounded(S.width - 0.08, S.plinthH, S.depth - 0.14, 0.03, MAT.leatherDark, 'plinth')
  plinth.position.set(0, S.legH + S.plinthH / 2, 0.03)
  g.add(plinth)

  /* ---------- 坐垫（两块，饱满、往前探出来一点） ---------- */
  const seatW = innerSpan / 2 - 0.02
  const seatD = S.depth - 0.14
  const seatY = plinthTop + S.seatH / 2 - 0.02 // 略压进底座，防止缝里透光

  // 两块坐垫之间的填缝皮条（也当作分割缝的阴影）
  const seatSpine = rounded(0.06, S.seatH + 0.02, seatD - 0.1, 0.03, MAT.leatherSeam, 'seat_spine')
  seatSpine.position.set(0, seatY, -0.04)
  g.add(seatSpine)

  for (const [i, sx] of [-1, 1].entries()) {
    const cx = sx * (seatW / 2 + 0.01)
    const seat = rounded(seatW, S.seatH, seatD, 0.1, MAT.leather, `seat_${i + 1}`)
    seat.position.set(cx, seatY, -0.04)
    g.add(seat)

    // 坐垫上的一道前后方向缝线（细细的）
    const seam = rounded(0.014, 0.008, seatD - 0.28, 0.005, MAT.leatherSeam, `seat_seam_${i + 1}`)
    seam.position.set(cx, seatY + S.seatH / 2 + 0.001, -0.04)
    g.add(seam)
  }

  /* ---------- 靠背（两块饱饱的靠背垫） ---------- */
  const backW = innerSpan / 2 - 0.01
  const backZ = halfD - S.backT / 2 - 0.1
  const backY = plinthTop + S.backH / 2 + 0.02
  // 中间一条皮脊，避免两块靠背垫之间的缝透光（埋在后面一点，不漏头）
  const spine = rounded(0.09, S.backH - 0.08, 0.18, 0.045, MAT.leatherDark, 'back_spine')
  spine.position.set(0, backY - 0.02, backZ + 0.09)
  spine.rotation.x = S.backLean
  g.add(spine)
  for (const [i, sx] of [-1, 1].entries()) {
    const back = rounded(backW, S.backH, S.backT, 0.12, MAT.leather, `back_${i + 1}`)
    back.position.set(sx * (backW / 2 + 0.005), backY, backZ)
    back.rotation.x = S.backLean
    back.rotation.z = sx * 0.008
    g.add(back)
  }

  /* ---------- 两侧扶手 ---------- */
  for (const [i, sx] of [-1, 1].entries()) {
    const ax = sx * (halfW - S.armW / 2)

    // 扶手侧板（下段）
    const panel = rounded(S.armW - 0.02, 0.3, S.depth - 0.16, 0.07, MAT.leather, `arm_panel_${i + 1}`)
    panel.position.set(ax, plinthTop + 0.15, 0)
    g.add(panel)

    // 顶上的圆枕（卷边，前端略微下垂）
    const roll = rounded(S.armW + 0.08, 0.28, S.depth - 0.08, 0.14, MAT.leather, `arm_roll_${i + 1}`)
    roll.position.set(ax, plinthTop + 0.4, -0.02)
    roll.rotation.x = -0.07
    roll.rotation.z = sx * 0.02
    g.add(roll)

    // 扶手前缘的细金属框：一根立杆 + 底下一小段横杆
    const barX = sx * (halfW - 0.05)
    const barZ = -halfD + 0.045
    const barH = 0.46
    const bar = box(0.024, barH, 0.024, MAT.chrome, `arm_bar_${i + 1}`)
    bar.position.set(barX, plinthTop + barH / 2 - 0.02, barZ)
    g.add(bar)

    const barFoot = box(0.024, 0.024, 0.22, MAT.chrome, `arm_bar_foot_${i + 1}`)
    barFoot.position.set(barX, plinthTop - 0.02, barZ + 0.11)
    g.add(barFoot)
  }

  /* ---------- 收尾 ---------- */
  g.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.receiveShadow = true
  })

  // 占地对齐 0.5 米网格：三人沙发 2.5 × 1.0（高 0.88）
  return g
}

export default createSofa1
