import * as THREE from 'three'

/**
 * house3 —— 卡通木质小店（three.js 程序生成）
 *
 * 参照 src/models/9ea38a58-36e7-4d43-bc48-7bc8e4e34bdd.png（下面那张彩色的）：
 *   · 只做「房屋主体 + 底部那块黄色沙地底板」
 *     户外桌椅 / 挎包 / 灌木 / 小猫 都不做
 *   · 招牌上不写 "bar" 字样（拱形招牌板保留，只是空白的）
 *
 * 结构：
 *   黄色沙地底板 → 木平台（含正面三级台阶、右前角一级台阶）
 *   → 奶油色竖板墙店面（青色圆柱子在墙垛上、黄色腰线、黄色窗框 + 浅青玻璃）
 *   → 女儿墙（奶油板墙 + 黄线 + 青色压顶 + 四角青色短柱和方块）
 *   → 棕色平屋顶 + 前后两块拱形招牌板
 *   → 正面蓝色荷叶边雨棚 / 右侧红白条纹雨棚 + 两根木柱
 *
 * 1 单位 = 1 米；正面朝 -Z（和其它模型一致），底面在 y = 0，水平居中。
 */

/* ------------------------------------------------------------------ 尺寸 */
const W = 8.8        // 面宽 (X)
const D = 7.4        // 进深 (Z)
const WALL_T = 0.24  // 墙厚

const SAND_H = 0.16  // 沙地底板厚
const DECK_H = 0.36  // 木平台厚
const DECK_Y = SAND_H + DECK_H            // 木台面 = 0.52

const SH = 3.20      // 店面高度（比原来 2.55 高，给门上方的装饰留出空间，开门不会碰到雨棚）
const BAND_H = 0.20  // 店面上方黄色腰线
const FASCIA_H = 1.45 // 女儿墙奶油板墙
const TOP_BAND_H = 0.16 // 女儿墙顶部黄线
const CAP_H = 0.22   // 青色压顶

const EAVE_Y = DECK_Y + SH + BAND_H + FASCIA_H  // 屋面板 / 墙顶
const TOP_Y = EAVE_Y + TOP_BAND_H + CAP_H       // 女儿墙最高处
const BODY_H = EAVE_Y - DECK_Y

const DOOR_W = 1.5
const DOOR_H = 2.2

/* 木平台范围：右侧（世界 -X）留出 1.55 摆条纹雨棚 + 木柱，
   左侧和背面几乎贴到墙（0.2），正面留 0.75 做入口（台阶落在沙地上） */
const DECK = {
  x0: -W / 2 - 1.55,
  x1: W / 2 + 0.3,
  z0: -D / 2 - 0.75,
  z1: D / 2 + 0.3,
}

/* ------------------------------------------------------------------ 纹理工具 */
function rng(seed) {
  let s = (seed >>> 0) || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  return c
}

function texFrom(canvas, repeatX = 1, repeatY = 1) {
  const t = new THREE.CanvasTexture(canvas)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeatX, repeatY)
  t.anisotropy = 4
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/* 竖板墙：一块板 = 一个贴图 tile */
const sidingCanvas = makeCanvas(96, 256, (ctx, w, h) => {
  const rnd = rng(7)
  ctx.fillStyle = '#f6e8c8'
  ctx.fillRect(0, 0, w, h)
  // 板缝 + 高光
  ctx.fillStyle = '#dcc49a'
  ctx.fillRect(0, 0, 4, h)
  ctx.fillStyle = '#fdf5de'
  ctx.fillRect(4, 0, 3, h)
  // 木纹
  for (let i = 0; i < 24; i += 1) {
    ctx.strokeStyle = `rgba(188,158,108,${0.05 + rnd() * 0.1})`
    ctx.lineWidth = 1 + rnd() * 1.6
    const x = 10 + rnd() * (w - 22)
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.bezierCurveTo(x + (rnd() - 0.5) * 9, h / 3, x + (rnd() - 0.5) * 9, (2 * h) / 3, x, h)
    ctx.stroke()
  }
})

/* 木平台板：板条沿 V（世界 Z）方向铺 */
const deckCanvas = makeCanvas(256, 256, (ctx, w, h) => {
  const rnd = rng(23)
  ctx.fillStyle = '#b8763f'
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 90; i += 1) {
    ctx.strokeStyle = `rgba(118,68,30,${0.05 + rnd() * 0.13})`
    ctx.lineWidth = 1 + rnd() * 2
    const x = rnd() * w
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.bezierCurveTo(x + (rnd() - 0.5) * 10, h / 3, x + (rnd() - 0.5) * 10, (2 * h) / 3, x, h)
    ctx.stroke()
  }
  // 板缝
  ctx.fillStyle = 'rgba(88,50,22,0.55)'
  ctx.fillRect(0, 0, 5, h)
  ctx.fillStyle = 'rgba(255,214,164,0.18)'
  ctx.fillRect(5, 0, 3, h)
  // 几道横向接缝，看起来像短木板拼的
  for (let i = 0; i < 5; i += 1) {
    ctx.fillStyle = 'rgba(88,50,22,0.4)'
    ctx.fillRect(rnd() * w * 0.6, rnd() * h, w * 0.4, 4)
  }
})

/* 沙地 */
const sandCanvas = makeCanvas(256, 256, (ctx, w, h) => {
  const rnd = rng(41)
  ctx.fillStyle = '#f0d78f'
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 260; i += 1) {
    const r = 1 + rnd() * 3
    ctx.fillStyle = rnd() > 0.5
      ? `rgba(214,180,112,${0.15 + rnd() * 0.25})`
      : `rgba(255,238,186,${0.2 + rnd() * 0.3})`
    ctx.beginPath()
    ctx.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2)
    ctx.fill()
  }
})

/* 窗户玻璃：浅蓝渐变 + 斜向高光，看着就是一块玻璃 */
const glassCanvas = makeCanvas(128, 160, (ctx, w, h) => {
  const grd = ctx.createLinearGradient(0, 0, w * 0.35, h)
  grd.addColorStop(0, '#e6f4f6')
  grd.addColorStop(0.45, '#b6d9e2')
  grd.addColorStop(1, '#8db6c4')
  ctx.fillStyle = grd
  ctx.fillRect(0, 0, w, h)

  // 两道斜向高光
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.beginPath()
  ctx.moveTo(-0.1 * w, 0.68 * h)
  ctx.lineTo(0.34 * w, -0.05 * h)
  ctx.lineTo(0.5 * w, -0.05 * h)
  ctx.lineTo(0.06 * w, 0.68 * h)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.32)'
  ctx.beginPath()
  ctx.moveTo(0.34 * w, 0.9 * h)
  ctx.lineTo(0.78 * w, 0.06 * h)
  ctx.lineTo(0.88 * w, 0.06 * h)
  ctx.lineTo(0.44 * w, 0.9 * h)
  ctx.closePath()
  ctx.fill()

  // 顶上一抹亮色
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.fillRect(0, 0, w, h * 0.12)
})

/* ------------------------------------------------------------------ 材质 */
function siding(w, h) {
  return new THREE.MeshStandardMaterial({
    map: texFrom(sidingCanvas, w / 0.44, Math.max(1, Math.round(h / 4.2))),
    roughness: 0.84,
    metalness: 0,
  })
}

const MAT = {
  cream: new THREE.MeshStandardMaterial({ color: 0xf7ecd2, roughness: 0.8, metalness: 0 }),
  creamDeep: new THREE.MeshStandardMaterial({ color: 0xecdcb6, roughness: 0.82, metalness: 0 }),
  cyan: new THREE.MeshStandardMaterial({ color: 0x6cc6dc, roughness: 0.48, metalness: 0.06 }),
  cyanDeep: new THREE.MeshStandardMaterial({ color: 0x49a6c2, roughness: 0.5, metalness: 0.06 }),
  cyanLight: new THREE.MeshStandardMaterial({ color: 0x9bdef0, roughness: 0.44, metalness: 0.06 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xf3bd2c, roughness: 0.5, metalness: 0.08 }),
  goldDeep: new THREE.MeshStandardMaterial({ color: 0xd99a16, roughness: 0.55, metalness: 0.08 }),
  wood: new THREE.MeshStandardMaterial({ color: 0xa9683a, roughness: 0.82, metalness: 0 }),
  woodMid: new THREE.MeshStandardMaterial({ color: 0xc08355, roughness: 0.78, metalness: 0 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x7c4a28, roughness: 0.86, metalness: 0 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x8c5b40, roughness: 0.93, metalness: 0 }),
  red: new THREE.MeshStandardMaterial({ color: 0xe3503c, roughness: 0.68, metalness: 0 }),
  glass: new THREE.MeshStandardMaterial({
    map: texFrom(glassCanvas, 1, 1),
    color: 0xffffff,
    roughness: 0.1,
    metalness: 0.3,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
  }),
}

/* ------------------------------------------------------------------ 几何小工具 */
function box(w, h, d, x, y, z, material, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  if (name) mesh.name = name
  return mesh
}

function column(r, h, x, y, z, material, name) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), material)
  mesh.position.set(x, y, z)
  if (name) mesh.name = name
  return mesh
}

/* 矩形圈（四条边组成的中空环），y 是中心高度 */
function ring(w, d, h, y, t, material, name, parent) {
  parent.add(box(w, h, t, 0, y, -d / 2 + t / 2, material, `${name}_f`))
  parent.add(box(w, h, t, 0, y, d / 2 - t / 2, material, `${name}_b`))
  parent.add(box(t, h, d - t * 2, -w / 2 + t / 2, y, 0, material, `${name}_l`))
  parent.add(box(t, h, d - t * 2, w / 2 - t / 2, y, 0, material, `${name}_r`))
}

/* 拱形（下方矩形 + 上方半圆）轮廓 */
function archShape(w, shoulderY, archR) {
  const s = new THREE.Shape()
  s.moveTo(-w / 2, 0)
  s.lineTo(-w / 2, shoulderY)
  s.lineTo(-archR, shoulderY)
  s.absarc(0, shoulderY, archR, Math.PI, 0, true)
  s.lineTo(w / 2, shoulderY)
  s.lineTo(w / 2, 0)
  s.lineTo(-w / 2, 0)
  return s
}

/* ------------------------------------------------------------------ 沙地底板（底面层） */
function buildSandBase() {
  const g = new THREE.Group()
  g.name = 'base_layer'

  const seg = 96
  const pts = []
  for (let i = 0; i <= seg; i += 1) {
    const a = (i / seg) * Math.PI * 2
    const r = 1
      + 0.09 * Math.sin(3 * a + 0.8)
      + 0.055 * Math.sin(5 * a + 2.3)
      + 0.03 * Math.sin(7 * a + 4.1)
    // 注意：rotateX(-90°) 之后 shape 的 y 会变成世界的 -z，所以这里 +2 = 往正面(-Z)偏
    // 外接盒做成正方形（约 13.4 × 13.4），App 里缩到 10 × 10 时两个方向都够 10
    pts.push(new THREE.Vector2(Math.cos(a) * r * 6.6 - 0.45, Math.sin(a) * r * 6.56 + 2))
  }
  const shape = new THREE.Shape().setFromPoints(pts)

  const bev = 0.06
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: SAND_H - bev * 2,
    bevelEnabled: true,
    bevelSize: bev,
    bevelThickness: bev,
    bevelSegments: 2,
    curveSegments: 2,
  })
  geo.rotateX(-Math.PI / 2)
  geo.rotateY(Math.PI)
  geo.translate(-1.2, bev, -3)

  const mat = new THREE.MeshStandardMaterial({
    map: texFrom(sandCanvas, 0.5, 0.5),
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.name = 'base_layer_slab'
  g.add(mesh)
  return g
}

/* ------------------------------------------------------------------ 木平台 + 台阶 */
function buildDeck() {
  const g = new THREE.Group()
  g.name = 'porch_deck'

  const w = DECK.x1 - DECK.x0
  const d = DECK.z1 - DECK.z0
  const cx = (DECK.x0 + DECK.x1) / 2
  const cz = (DECK.z0 + DECK.z1) / 2

  // 台身（比台面矮一点，和台面互相压住，避免共面）
  g.add(box(w, DECK_H, d, cx, SAND_H - 0.02 + DECK_H / 2, cz, MAT.wood, 'deck_body'))

  // 台面木板
  const topMat = new THREE.MeshStandardMaterial({
    map: texFrom(deckCanvas, w / 0.44, 1),
    roughness: 0.8,
    metalness: 0,
  })
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), topMat)
  top.name = 'deck_top'
  top.position.set(cx, DECK_Y - 0.02, cz)
  g.add(top)

  /* 平面层（App 的「室内地板」）：木台面顶上、四面墙以内的范围（不算四周墙壁），
     家具的网格和落点高度都铺在它上面（见 Home / utils/grid.js）。
     平铺在台面上方 4mm，避开与台面共面闪烁；材质跟台面同一份，看不出接缝。 */
  const inner = new THREE.Mesh(
    new THREE.PlaneGeometry(W - WALL_T * 2, D - WALL_T * 2),
    topMat,
  )
  inner.name = 'plane_layer'
  inner.rotation.x = -Math.PI / 2
  inner.position.set(0, DECK_Y + 0.004, 0)
  inner.receiveShadow = true
  g.add(inner)

  // 正面三级台阶
  const steps = 2
  const stepW = 2.4
  const stepD = 0.32
  for (let i = 0; i < steps; i += 1) {
    const topY = DECK_Y - 0.12 * (i + 1)
    const hh = topY - SAND_H
    g.add(box(stepW, hh, stepD, 1.1, SAND_H + hh / 2,
      DECK.z0 - stepD * (i + 0.5) + 0.02, MAT.wood, `step_${i}`))
  }

  return g
}

/* ------------------------------------------------------------------ 店面主体 */
function buildStore() {
  const g = new THREE.Group()
  g.name = 'house3_body'

  /* ---------- 墙 ---------- */
  const segW = W / 2 - DOOR_W / 2      // 门洞两侧墙宽
  const frontZ = -D / 2 + WALL_T / 2

  // 正面（-Z）：两段 + 门洞上方过梁
  g.add(box(segW, BODY_H, WALL_T, DOOR_W / 2 + segW / 2, DECK_Y + BODY_H / 2, frontZ,
    siding(segW, BODY_H), 'wall_front_a'))
  g.add(box(segW, BODY_H, WALL_T, -(DOOR_W / 2 + segW / 2), DECK_Y + BODY_H / 2, frontZ,
    siding(segW, BODY_H), 'wall_front_b'))
  const headH = BODY_H - DOOR_H
  g.add(box(DOOR_W, headH, WALL_T, 0, DECK_Y + DOOR_H + headH / 2, frontZ,
    siding(DOOR_W, headH), 'wall_front_head'))

  // 背面（+Z）
  const backZ = D / 2 - WALL_T / 2
  g.add(box(W, BODY_H, WALL_T, 0, DECK_Y + BODY_H / 2, backZ, siding(W, BODY_H), 'wall_back'))

  // 左右山墙（缩进，避免和前后墙共面）
  const sideD = D - WALL_T * 2
  g.add(box(WALL_T, BODY_H, sideD, -W / 2 + WALL_T / 2, DECK_Y + BODY_H / 2, 0,
    siding(sideD, BODY_H), 'wall_left'))
  g.add(box(WALL_T, BODY_H, sideD, W / 2 - WALL_T / 2, DECK_Y + BODY_H / 2, 0,
    siding(sideD, BODY_H), 'wall_right'))

  /* ---------- 门洞：门套 + 室内（只做得到门洞后方一点点） ---------- */
  const jamb = MAT.creamDeep
  g.add(box(0.12, DOOR_H, WALL_T + 0.06, -DOOR_W / 2 + 0.06, DECK_Y + DOOR_H / 2, frontZ, jamb, 'door_jamb_l'))
  g.add(box(0.12, DOOR_H, WALL_T + 0.06, DOOR_W / 2 - 0.06, DECK_Y + DOOR_H / 2, frontZ, jamb, 'door_jamb_r'))
  const lintel = box(DOOR_W + 0.24, 0.16, WALL_T + 0.1, 0, DECK_Y + DOOR_H + 0.08, frontZ, jamb, 'door_head')
  g.add(lintel)

  // 室内不放东西：房子本身是空的（地板 = plane_layer），开门进去就是真室内，
  // 相机也能走到里面，不会被一块假内景盒子挡住。

  /* ---------- 窗 ---------- */
  const putWindow = (opts, x, y, z) => {
    const u = windowUnit(opts)
    u.position.set(x, y, z)
    g.add(u)
  }

  // 正面两扇（下横档）
  putWindow({ w: 1.2, h: 1.3, mullionY: -0.38, side: 'front' }, 2.7, DECK_Y + 1.22, -D / 2)
  putWindow({ w: 1.2, h: 1.3, mullionY: -0.38, side: 'front' }, -2.7, DECK_Y + 1.22, -D / 2)

  // 背面两扇
  putWindow({ w: 1.15, h: 1.35, mullionY: -0.4, side: 'back' }, 2.6, DECK_Y + 1.35, D / 2)
  putWindow({ w: 1.15, h: 1.35, mullionY: -0.4, side: 'back' }, -2.6, DECK_Y + 1.35, D / 2)

  // 右侧（-X）两扇大窗
  putWindow({ w: 1.3, h: 1.5, mullionX: true, mullionY: 0.08, side: 'right' }, -W / 2, DECK_Y + 1.4, -2.2)
  putWindow({ w: 1.3, h: 1.5, mullionX: true, mullionY: 0.08, side: 'right' }, -W / 2, DECK_Y + 1.4, 2.2)

  // 左侧（+X）两扇
  putWindow({ w: 1.3, h: 1.5, mullionX: true, mullionY: 0.08, side: 'left' }, W / 2, DECK_Y + 1.4, -2.2)
  putWindow({ w: 1.3, h: 1.5, mullionX: true, mullionY: 0.08, side: 'left' }, W / 2, DECK_Y + 1.4, 2.2)

  /* ---------- 青色圆柱（墙垛 / 转角） ---------- */
  const colH = SH + BAND_H - 0.02
  const colY = DECK_Y + colH / 2
  const colR = 0.13

  // 正面：门洞两边各一根
  g.add(column(colR, colH, 1.42, colY, -D / 2 + 0.02, MAT.cyan, 'pilaster_front_a'))
  g.add(column(colR, colH, -1.42, colY, -D / 2 + 0.02, MAT.cyan, 'pilaster_front_b'))
  // 右侧墙中间一根
  g.add(column(colR, colH, -W / 2 - 0.02, colY, 0, MAT.cyan, 'pilaster_right'))
  // 左侧墙中间一根
  g.add(column(colR, colH, W / 2 + 0.02, colY, 0, MAT.cyan, 'pilaster_left'))
  // 背面两段
  g.add(column(colR, colH, 1.42, colY, D / 2 - 0.02, MAT.cyan, 'pilaster_back_a'))
  g.add(column(colR, colH, -1.42, colY, D / 2 - 0.02, MAT.cyan, 'pilaster_back_b'))

  // 四个转角圆柱
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(column(0.15, colH, (sx * W) / 2, colY, (sz * D) / 2, MAT.cyan, `corner_col_${sx}_${sz}`))
    }
  }

  /* ---------- 黄色腰线（店面顶部） ---------- */
  ring(W + 0.1, D + 0.1, BAND_H, DECK_Y + SH + BAND_H / 2, 0.16, MAT.gold, 'band_low', g)
  ring(W + 0.2, D + 0.2, 0.055, DECK_Y + SH + BAND_H + 0.02, 0.18, MAT.goldDeep, 'band_low_lip', g)

  /* ---------- 女儿墙顶部：黄线 + 青色压顶 ---------- */
  ring(W + 0.06, D + 0.06, TOP_BAND_H + 0.04, EAVE_Y + TOP_BAND_H / 2 - 0.02, 0.2, MAT.gold, 'band_top', g)
  ring(W + 0.16, D + 0.16, CAP_H + 0.02, EAVE_Y + TOP_BAND_H - 0.02 + (CAP_H + 0.02) / 2, 0.2,
    MAT.cyanDeep, 'coping', g)
  ring(W + 0.2, D + 0.2, 0.05, TOP_Y + 0.02, 0.22, MAT.cyanLight, 'coping_top', g)

  // 女儿墙四角青色短柱 + 方块
  const postH = FASCIA_H + TOP_BAND_H - 0.16
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = (sx * W) / 2
      const pz = (sz * D) / 2
      g.add(box(0.2, postH, 0.2, px, DECK_Y + SH + BAND_H + postH / 2, pz, MAT.cyanDeep, `parapet_post_${sx}_${sz}`))
      g.add(box(0.3, 0.3, 0.3, px, TOP_Y + 0.1, pz, MAT.cyanLight, `parapet_cube_${sx}_${sz}`))
    }
  }

  /* ---------- 屋顶 ---------- */
  g.add(box(W - WALL_T * 2 + 0.03, 0.16, D - WALL_T * 2 + 0.03, 0, EAVE_Y - 0.08, 0, MAT.roof, 'roof_deck'))

  return g
}

/* 一扇窗：原点在墙面上，朝 -Z（外部），按 side 旋转 */
const FACING = { front: 0, back: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 }

function windowUnit({ w, h, mullionX = false, mullionY = null, side = 'front' }) {
  const g = new THREE.Group()
  const ft = 0.1     // 黄框宽
  const fd = 0.13    // 框料凸出墙面的厚度（玻璃就藏在里面）
  const gz = -0.035  // 玻璃位置：比墙面往外一点，夹在框里

  // 玻璃（带高光贴图）
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MAT.glass)
  glass.position.z = gz
  glass.name = 'window_glass'
  g.add(glass)

  // 黄色内框
  g.add(box(w + ft * 2, ft, fd, 0, h / 2 + ft / 2, -fd / 2, MAT.gold))
  g.add(box(w + ft * 2, ft, fd, 0, -h / 2 - ft / 2, -fd / 2, MAT.gold))
  g.add(box(ft, h + ft * 2, fd, -w / 2 - ft / 2, 0, -fd / 2, MAT.gold))
  g.add(box(ft, h + ft * 2, fd, w / 2 + ft / 2, 0, -fd / 2, MAT.gold))

  // 金色外圈（更细更暗，压在黄框外侧）
  const ot = 0.045
  const od = fd * 0.7
  const ox = w / 2 + ft + ot / 2
  const oy = h / 2 + ft + ot / 2
  g.add(box(w + ft * 2 + ot * 2, ot, od, 0, oy, -od / 2, MAT.goldDeep))
  g.add(box(w + ft * 2 + ot * 2, ot, od, 0, -oy, -od / 2, MAT.goldDeep))
  g.add(box(ot, h + ft * 2 + ot * 2, od, -ox, 0, -od / 2, MAT.goldDeep))
  g.add(box(ot, h + ft * 2 + ot * 2, od, ox, 0, -od / 2, MAT.goldDeep))

  // 窗棂：压在玻璃前面一点，玻璃就在框里了
  const mw = 0.08
  const mz = gz - 0.03
  if (mullionX) g.add(box(mw, h, 0.055, 0, 0, mz, MAT.gold))
  if (mullionY !== null) g.add(box(w, mw, 0.055, 0, mullionY, mz, MAT.gold))

  // 窗台（一道浅色木线）
  g.add(box(w + ft * 2 + ot * 2 + 0.14, 0.1, 0.22, 0, -oy - 0.07, -0.09, MAT.creamDeep))

  g.rotation.y = FACING[side] ?? 0
  g.userData.side = side
  return g
}

/* ------------------------------------------------------------------ 正面蓝色荷叶边雨棚 */
function buildBlueAwning() {
  const g = new THREE.Group()
  g.name = 'awning_front'

  const n = 13
  const span = W + 0.5
  const step = span / n
  const r = step * 0.55    // 比间距大一点，相邻花瓣叠在一起，形成连续的荷叶边
  const topY = DECK_Y + SH - 0.02
  const wallZ = -D / 2

  for (let i = 0; i < n; i += 1) {
    const x = -span / 2 + step * (i + 0.5)
    const lobe = new THREE.Mesh(new THREE.CapsuleGeometry(r, 0.16, 4, 16), MAT.cyan)
    lobe.name = `awning_lobe_${i}`
    lobe.position.set(x, topY - 0.36, wallZ - 0.22)
    lobe.scale.y = 0.94
    lobe.rotation.x = 0.2      // 下摆往外翘
    g.add(lobe)
  }

  // 压住荷叶上沿的青色横条
  g.add(box(span, 0.24, 0.34, 0, topY - 0.1, wallZ - 0.09, MAT.cyanDeep, 'awning_bar'))

  return g
}

/* ------------------------------------------------------------------ 右侧红白条纹雨棚 + 木柱 */
function buildStripedAwning() {
  const g = new THREE.Group()
  g.name = 'awning_side'

  const run = 1.45        // 外伸
  const drop = 0.78       // 下垂
  const attachX = -W / 2 + 0.02
  const attachY = DECK_Y + SH
  const z0 = -D / 2 - 0.1
  const z1 = D / 2 - 0.05

  const stripes = 12
  const sw = (z1 - z0) / stripes
  const L = Math.hypot(run, drop)
  const ang = Math.atan2(drop, run)

  for (let i = 0; i < stripes; i += 1) {
    const z = z0 + sw * (i + 0.5)
    const mat = i % 2 === 0 ? MAT.red : MAT.cream

    const plate = box(L, 0.08, sw, attachX - run / 2, attachY - drop / 2, z, mat, `stripe_${i}`)
    plate.rotation.z = ang
    g.add(plate)

    // 外沿的荷叶边（圆头布条）
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.16, 4, 10), mat)
    cap.scale.z = (sw * 0.9) / 0.11
    cap.position.set(attachX - run, attachY - drop - 0.11, z)
    g.add(cap)
  }

  // 三根木柱：两根竖着的（不变）+ 中间横着的一根
  const outerX = attachX - run + 0.14
  const postTop = attachY - drop - 0.02
  const postH = postTop - DECK_Y
  const postW = 0.17
  const postZ = [z0 + 0.4, z1 - 0.4]
  for (const [i, z] of postZ.entries()) {
    g.add(box(postW, postH, postW, outerX, DECK_Y + postH / 2, z, MAT.woodMid, `porch_post_${i}`))
    // g.add(box(0.13, 0.13, 0.42, outerX + 0.24, postTop - 0.22, z, MAT.woodMid, `post_brace_${i}`))
  }

  // 中间那根横的：架在两根竖柱之间，高度取两根柱子的中间
  const railZ0 = postZ[0] + postW / 2 - 0.05
  const railZ1 = postZ[1] - postW / 2 + 0.05
  g.add(box(0.15, 0.15, railZ1 - railZ0, outerX, postTop - 0.08, (railZ0 + railZ1) / 2,
    MAT.woodMid, 'porch_post_h'))

  return g
}

/* ------------------------------------------------------------------ 拱形招牌板（不写字、也不加方圆框） */
function pediment(width, height) {
  const g = new THREE.Group()

  const shoulderY = height * 0.6
  const archR = width * 0.3
  const t = 0.17      // 金色边框宽

  const inner = archShape(width, shoulderY, archR)
  // 外轮廓 = 内轮廓整体外扩 t（肩线也要跟着抬高 t，边框宽度才均匀）
  const outer = archShape(width + t * 2, shoulderY + t, archR + t)
  outer.holes.push(new THREE.Path(inner.getPoints(48)))

  // 奶油色板
  const panel = new THREE.Mesh(
    new THREE.ExtrudeGeometry(inner, { depth: 0.1, bevelEnabled: false, curveSegments: 24 }),
    MAT.cream,
  )
  panel.position.z = 0.05
  panel.name = 'sign_panel'
  g.add(panel)

  // 金色拱形边框
  const frame = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outer, { depth: 0.16, bevelEnabled: false, curveSegments: 24 }),
    MAT.gold,
  )
  frame.name = 'sign_frame'
  g.add(frame)

  return g
}

function buildFrontSign() {
  const g = pediment(1.75, 1.45)
  g.name = 'sign_front'
  g.position.set(1.5, EAVE_Y, -D / 2 + 0.34)
  return g
}

function buildBackSign() {
  const g = pediment(1.75, 1.45)
  g.name = 'sign_back'
  g.position.set(-1.5, EAVE_Y, D / 2 - 0.34)
  return g
}

/* ------------------------------------------------------------------ 可爱的小门 */
function buildDoor() {
  const root = new THREE.Group()
  const w = 1.12          // 门扇宽（加金色包边 1.24，门洞内沿 1.26，两侧各留 1cm）
  const h = 2.10          // 门扇高（加顶部包边 2.16，门洞 2.2）
  const t = 0.09
  const ft = 0.06         // 金色包边宽
  const fd = t + 0.06     // 金色包边厚
  const zc = -D / 2 + 0.13            // 门扇中心：在墙厚里稍稍往里退
  const y0 = DECK_Y + 0.02             // 门扇离台面 2cm，不挡门槛
  const faceZ = zc - t / 2            // 门扇朝外那一面
  const hingeX = -(w / 2 + ft)        // 铰链在门扇（含金色包边）左外沿

  // 可交互的门扇：铰链在左外沿，轴穿过门扇朝外那一面（往外开时不会刮到门套）
  const door = new THREE.Group()
  door.name = 'interactive_house3_door'
  door.position.set(hingeX, 0, zc - fd / 2)
  // 绕铰链竖轴往屋外（-z）推开：店面加高后，荷叶边雨棚在门上方，不会被扫到
  door.userData.rotateAxis = 'y'
  door.userData.rotateAngle = Math.PI / 2
  door.userData.state = 'start'
  const leaf = new THREE.Group()
  leaf.position.set(-hingeX, 0, -(zc - fd / 2))
  door.add(leaf)
  root.add(door)

  // 门扇
  leaf.add(box(w, h, t, 0, y0 + h / 2, zc, MAT.creamDeep, 'door_leaf'))

  // 金色包边（上下左右）：门扇整体比门洞内沿小一圈，关门时也能看到这圈金边
  leaf.add(box(w + ft * 2, ft, fd, 0, y0 + h + ft / 2, zc, MAT.gold, 'door_frame_t'))
  leaf.add(box(w + ft * 2, ft, fd, 0, y0 + ft / 2, zc, MAT.gold, 'door_frame_b'))
  leaf.add(box(ft, h, fd, -w / 2 - ft / 2, y0 + h / 2, zc, MAT.gold, 'door_frame_l'))
  leaf.add(box(ft, h, fd, w / 2 + ft / 2, y0 + h / 2, zc, MAT.gold, 'door_frame_r'))

  // 上半部的圆窗：金色外圈 + 玻璃
  const r = 0.26
  const cy = y0 + h - 0.52
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.07, r + 0.07, 0.06, 26), MAT.gold)
  ring.rotation.x = Math.PI / 2
  ring.position.set(0, cy, faceZ - 0.02)
  ring.name = 'door_ring'
  leaf.add(ring)

  const port = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.04, 26), MAT.glass)
  port.rotation.x = Math.PI / 2
  port.position.set(0, cy, faceZ - 0.06)
  port.name = 'door_port'
  leaf.add(port)

  // 圆球把手 + 底座（靠自由边，自由边在 x = +w/2）
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 14), MAT.gold)
  knob.position.set(w / 2 - 0.12, y0 + 1.06, faceZ - 0.045)
  knob.name = 'door_knob'
  leaf.add(knob)
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 18), MAT.goldDeep)
  plate.rotation.x = Math.PI / 2
  plate.position.set(w / 2 - 0.12, y0 + 1.06, faceZ - 0.005)
  leaf.add(plate)

  // 门槛：薄板贴在台面上（不再穿门扇，开门不会刮到）
  root.add(box(w + 0.28, 0.012, 0.34, 0, DECK_Y + 0.006, zc, MAT.woodMid, 'door_threshold'))

  return root
}

/* ------------------------------------------------------------------ 组装 */
export function createHouse3() {
  const g = new THREE.Group()
  g.name = 'house3'
  g.userData.cartoon = true

  g.add(buildSandBase())
  g.add(buildDeck())
  g.add(buildStore())
  g.add(buildDoor())
  g.add(buildBlueAwning())
  g.add(buildStripedAwning())
  g.add(buildFrontSign())
  g.add(buildBackSign())

  g.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.receiveShadow = true
  })

  // 门洞里透出一点暖光
  const light = new THREE.PointLight(0xffd39a, 2.6, 9, 2)
  light.position.set(0, DECK_Y + 1.9, -D / 2 + 1.0)
  g.add(light)

  return g
}

export default createHouse3
