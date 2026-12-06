import * as THREE from 'three'

/**
 * house4 —— 卡通紫色城堡（three.js 程序生成）
 *
 * 参照 src/models/1f561fa5-94bc-41e2-9b2d-f3e987e082fc.png：
 *   · 底层（最下面那块基座）严格 10 × 10，底面 y = 0，水平居中，正面朝 -Z
 *   · 基座上面是紫色墙身 + 四周城垛（左右两段是粉色垛口）+ 拱门 + 五边形猫爪徽记 + 猫脸窗
 *   · 中间高塔：细长紫塔 + 顶部城垛，塔顶两座粉顶小塔（上大下小的倒锥形鼓身）
 *   · 左右各一座粉顶中塔，从城墙后面升起
 *   · 墙面/屋面上撒深紫浅紫砖块，窗户是「深色窗洞 + 浅蓝猫脸」
 *
 * 整个模型的外接盒正好 10 × 10（X/Z），放进 App 里不会被缩放。
 */

/* ------------------------------------------------------------------ 尺寸 */
const PLINTH = { w: 10, d: 10, h: 0.3 }        // 最下面的基座：10 × 10
const GROUND = { w: 9.6, d: 9.6, h: 4.1 }      // 底层墙身（坐在基座上）
const GY = PLINTH.h                            // 墙身底标高
const GROUND_TOP = GY + GROUND.h               // 4.4
const KEEP = { w: 5.4, d: 5.4, h: 8.4 }        // 中间高塔
const KEEP_Y = GROUND_TOP
const KEEP_TOP = KEEP_Y + KEEP.h               // 12.8

/* ------------------------------------------------------------------ 材质 */
const MAT = {
  body: new THREE.MeshStandardMaterial({ color: 0x9a63cf, roughness: 0.72, metalness: 0.02 }),
  bodyDark: new THREE.MeshStandardMaterial({ color: 0x7b46b8, roughness: 0.74, metalness: 0.02 }),
  bodyDeep: new THREE.MeshStandardMaterial({ color: 0x5d3396, roughness: 0.76, metalness: 0.02 }),
  bodyLight: new THREE.MeshStandardMaterial({ color: 0xb283e2, roughness: 0.7, metalness: 0.02 }),
  pink: new THREE.MeshStandardMaterial({ color: 0xf159ab, roughness: 0.62, metalness: 0.03 }),
  pinkLight: new THREE.MeshStandardMaterial({ color: 0xff86c9, roughness: 0.6, metalness: 0.03 }),
  pinkDark: new THREE.MeshStandardMaterial({ color: 0xb62f77, roughness: 0.62, metalness: 0.03 }),
  brickPink: new THREE.MeshStandardMaterial({ color: 0xd06fa8, roughness: 0.7, metalness: 0.02 }),
  window: new THREE.MeshStandardMaterial({ color: 0x2a1638, roughness: 0.9, metalness: 0 }),
  glow: new THREE.MeshStandardMaterial({
    color: 0xbde3f5, roughness: 0.45, metalness: 0, emissive: 0x4f89a8, emissiveIntensity: 0.5,
  }),
  door: new THREE.MeshStandardMaterial({ color: 0xa9a2e8, roughness: 0.66, metalness: 0.03 }),
  // 室内地板（App 的 plane_layer 用的颜色）
  floor: new THREE.MeshStandardMaterial({ color: 0xbdb2a0, roughness: 0.92, metalness: 0 }),
}

/* ------------------------------------------------------------------ 几何小工具 */
function box(w, h, d, x, y, z, material, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  if (name) mesh.name = name
  return mesh
}

function cyl(rTop, rBottom, h, x, y, z, material, name, seg = 22) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), material)
  mesh.position.set(x, y, z)
  if (name) mesh.name = name
  return mesh
}

function cone(r, h, x, y, z, material, name, seg = 18) {
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), material)
  mesh.position.set(x, y, z)
  if (name) mesh.name = name
  return mesh
}

function ball(r, x, y, z, material, name) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), material)
  mesh.position.set(x, y, z)
  if (name) mesh.name = name
  return mesh
}

/* 扁圆片：贴墙用的贴片，几乎不往外凸（轴朝 Z） */
function disc(r, x, y, z, material, name) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.02, 18), material)
  mesh.rotation.x = Math.PI / 2
  mesh.position.set(x, y, z)
  if (name) mesh.name = name
  return mesh
}

/* 墙面局部坐标系：原点在墙面上，局部 -Z 朝外 */
const FACING = { front: 0, back: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 }

function faceGroup(parent, side, dims, name, y = 0) {
  const g = new THREE.Group()
  if (name) g.name = name
  if (side === 'left') g.position.x = dims.w / 2
  else if (side === 'right') g.position.x = -dims.w / 2
  else if (side === 'front') g.position.z = -dims.d / 2
  else g.position.z = dims.d / 2
  g.position.y = y
  g.rotation.y = FACING[side]
  parent.add(g)
  return g
}

/* 拱形板：原点在底边中心，厚度沿 Z */
function archSlab(w, h, depth, z, material, name) {
  const g = new THREE.Group()
  if (name) g.name = name
  const r = w / 2
  const rectH = h - r
  g.add(box(w, rectH, depth, 0, rectH / 2, z, material))
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 22), material)
  cap.rotation.x = Math.PI / 2
  cap.position.set(0, rectH, z)
  g.add(cap)
  return g
}

/* 猫脸窗：深色拱形窗洞 + 底下浅蓝的「猫脸」（一条亮带 + 三个圆鼓包） */
function catWindow(w, h) {
  const g = new THREE.Group()
  const r = w / 2
  const rectH = h - r

  g.add(box(w, rectH, 0.1, 0, rectH / 2, -0.05, MAT.window))
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.1, 20), MAT.window)
  cap.rotation.x = Math.PI / 2
  cap.position.set(0, rectH, -0.05)
  g.add(cap)

  // 浅蓝亮面：上面一条 + 下面三个圆
  g.add(box(w * 0.8, rectH * 0.2, 0.02, 0, rectH * 0.42, -0.105, MAT.glow))
  for (const sx of [-1, 0, 1]) {
    g.add(disc(w * 0.17, sx * w * 0.26, rectH * 0.3, -0.105, MAT.glow))
  }

  return g
}

/* 猫爪印：大肉垫 + 四个脚趾（都是贴片） */
function paw(parent, x, y, r, material, z) {
  parent.add(disc(r, x, y - r * 0.45, z, material))
  const toes = [[-0.62, 0.55], [-0.21, 0.92], [0.21, 0.92], [0.62, 0.55]]
  for (const [dx, dy] of toes) {
    parent.add(disc(r * 0.3, x + dx * r * 1.6, y + dy * r * 1.7, z, material))
  }
}

/* 一排城垛：矮墙 + 上面的垛子；axis='x' 表示沿 X 方向 */
function crenelRow(parent, material, {
  axis = 'x', from, to, at, y, wallH = 0.55, merH = 0.5, t = 0.5, step = 1.32, fill = 0.56, name = 'crenel',
}) {
  const lo = Math.min(from, to)
  const len = Math.abs(to - from)
  const cy = y + wallH / 2
  const mid = (from + to) / 2

  if (axis === 'x') parent.add(box(len, wallH, t, mid, cy, at, material, `${name}_wall`))
  else parent.add(box(t, wallH, len, at, cy, mid, material, `${name}_wall`))

  const n = Math.max(2, Math.round(len / step))
  const s = len / n
  for (let i = 0; i < n; i += 1) {
    const p = lo + s * (i + 0.5)
    const w = s * fill
    if (axis === 'x') parent.add(box(w, merH, t, p, y + wallH + merH / 2, at, material, `${name}_mer`))
    else parent.add(box(t, merH, w, at, y + wallH + merH / 2, p, material, `${name}_mer`))
  }
}

/* 上大下小的塔身 + 粉色锥顶（参照图里的小塔都是这个形状） */
function turret({
  x, z, rBottom, rTop, drumH, y0, coneR, coneH, winY = null, winW = 0.5, winH = 0.7, name = 'turret',
}) {
  const g = new THREE.Group()
  g.name = name

  // 倒锥形鼓身（越往上越粗）
  g.add(cyl(rTop, rBottom, drumH, x, y0 + drumH / 2, z, MAT.body, `${name}_drum`))

  // 檐口 + 粉色锥顶 + 顶尖小球
  const coneBase = y0 + drumH
  g.add(cyl(coneR + 0.08, coneR + 0.16, 0.2, x, coneBase + 0.1, z, MAT.pinkDark, `${name}_brim`))
  g.add(cone(coneR, coneH, x, coneBase + 0.2 + coneH / 2 - 0.08, z, MAT.pink, `${name}_cone`))
  g.add(ball(0.1, x, coneBase + 0.16 + coneH, z, MAT.pinkLight, `${name}_finial`))

  // 锥面上的几块砖
  const bricks = [[0.35, 0.45, -1], [-0.3, 0.9, 1], [0.12, 1.45, -1]]
  for (const [bx, by, side] of bricks) {
    if (by > coneH - 0.2) continue
    const rr = coneR * (1 - by / coneH)
    if (rr < 0.22) continue
    const b = box(0.22, 0.12, 0.16, x + side * rr * 0.5, coneBase + 0.26 + by, z - rr * 0.62,
      MAT.brickPink, `${name}_conebrick`)
    b.rotation.y = side * 0.7
    g.add(b)
  }

  // 正面的猫脸窗（半径按高度插值，免得窗口浮在鼓身外面）
  if (winY) {
    const t = Math.min(1, Math.max(0, (winY - y0) / drumH))
    const rWin = rBottom + (rTop - rBottom) * t
    const win = catWindow(winW, winH)
    win.position.set(x, winY, z - rWin + 0.03)
    g.add(win)
  }

  return g
}

/* 墙面砖块装饰 */
function patches(parent, list) {
  for (const [u, y, w, h, mat] of list) {
    parent.add(box(w, h, 0.12, u, y, -0.06, mat))
  }
}

/* ------------------------------------------------------------------ 最下面的 10×10 基座（底面层） */
function buildPlinth() {
  const g = new THREE.Group()
  g.name = 'base_layer'
  const { w, d, h } = PLINTH

  g.add(box(w, h - 0.01, d, 0, h / 2, 0, MAT.bodyDeep, 'plinth_body'))
  g.add(box(w - 0.3, 0.1, d - 0.3, 0, h - 0.05, 0, MAT.bodyDark, 'plinth_cap'))
  return g
}

/*
 * 一扇门扇：铰链在组原点，dir = +1 时向 +X 展开、-1 时向 -X 展开
 * 交互：点一下绕铰链竖轴往屋外（-Z）推开，再点合上（rotateAngle 的符号跟着 dir 走）
 */
function doorLeaf(R, h, dir, name) {
  const g = new THREE.Group()
  g.name = name
  g.userData.rotateAxis = 'y'
  g.userData.rotateAngle = (dir * Math.PI) / 2
  g.userData.state = 'start'

  // 门扇轮廓：矩形 + 四分一圆顶（两扇合起来是完整拱门）
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.lineTo(dir * R, 0)
  shape.lineTo(dir * R, h)
  shape.absarc(dir * R, h - R, R, Math.PI / 2, dir > 0 ? Math.PI : 0, dir < 0)
  shape.lineTo(0, 0)

  const panel = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: false, curveSegments: 20 }),
    MAT.door,
  )
  panel.name = 'door_panel'
  g.add(panel)

  const inner = dir * R * 0.5
  const faceZ = -0.02

  // 门板上的细线框（内缩一圈，避开上面的拱形）
  const ix = R * 0.34
  const iy = h * 0.23
  const cy = h * 0.36
  const lt = 0.035
  g.add(box(ix * 2, lt, 0.02, inner, cy + iy, faceZ, MAT.bodyDark))
  g.add(box(ix * 2, lt, 0.02, inner, cy - iy, faceZ, MAT.bodyDark))
  g.add(box(lt, iy * 2, 0.02, inner - ix, cy, faceZ, MAT.bodyDark))
  g.add(box(lt, iy * 2, 0.02, inner + ix, cy, faceZ, MAT.bodyDark))

  // 线框里的猫爪印记
  paw(g, inner, h * 0.3, R * 0.17, MAT.bodyDeep, -0.035)

  // 中间门缝处的圆把手
  g.add(disc(0.068, dir * (R - 0.11), h * 0.5, -0.03, MAT.bodyDeep))
  g.add(disc(0.038, dir * (R - 0.11), h * 0.5, -0.05, MAT.pinkLight))

  // 中间门缝那条深色压边
  g.add(box(0.045, h * 0.94, 0.02, dir * (R - 0.028), h * 0.47, -0.025, MAT.bodyDark))

  return g
}

/* ------------------------------------------------------------------ 底层墙身 */
function buildGround() {
  const g = new THREE.Group()
  g.name = 'castle_ground'
  const { w, d, h } = GROUND
  const T = 0.5     // 墙厚（中空四壁，里面是室内空间，能摆家具）
  const SINK = 0.02 // 墙脚往底板里沉 2cm：底面层顶面和墙底不再共面，室内看不到闪烁
  const wallH = h + SINK
  const wallY = GY - SINK + wallH / 2

  /* 四面墙 + 楼板：从外面看还是原来那个 9.6 × 9.6 的方块，
     但里面是空的（店内视角 / 摆放家具都看得到），楼板当底层的房顶。 */
  g.add(box(w, wallH, T - 0.01, 0, wallY, -d / 2 + T / 2, MAT.body, 'ground_wall_front'))
  g.add(box(w, wallH, T - 0.01, 0, wallY, d / 2 - T / 2, MAT.body, 'ground_wall_back'))
  g.add(box(T - 0.01, wallH, d - T * 2, -w / 2 + T / 2, wallY, 0, MAT.body, 'ground_wall_left'))
  g.add(box(T - 0.01, wallH, d - T * 2, w / 2 - T / 2, wallY, 0, MAT.body, 'ground_wall_right'))
  // 房顶比墙顶低 2cm、四边各缩 2cm：跟墙顶 / 外墙面都不共面，不会闪
  g.add(box(w - 0.04, 0.3, d - 0.04, 0, GROUND_TOP - 0.02 - 0.15, 0, MAT.body, 'ground_roof'))

  /* 平面层（App 的「室内地板」）：底面层顶面、四周墙壁以内的范围。
     App 按它的范围限制家具摆放、按它的顶面确定室内地面高度；
     第二步起只留这一块（墙 / 塔 / 屋面全隐藏）。 */
  const floorPlane = new THREE.Mesh(new THREE.PlaneGeometry(w - T * 2 - 0.2, d - T * 2 - 0.2), MAT.floor)
  floorPlane.name = 'plane_layer'
  floorPlane.rotation.x = -Math.PI / 2
  floorPlane.position.set(0, GY + 0.004, 0)
  floorPlane.receiveShadow = true
  g.add(floorPlane)

  /* 四周城垛：中间紫色，左右两段粉色（参照图里底层两端的粉色垛口） */
  const y = GROUND_TOP
  const yPink = GROUND_TOP - 0.45
  const inset = 0.25 // 垛口正好压在 0.5 厚的墙顶上（不再往室内多出 5cm）
  for (const sgn of [-1, 1]) {
    const z = sgn * (d / 2 - inset)
    crenelRow(g, MAT.bodyDeep, { axis: 'x', from: -2.5, to: 2.5, at: z, y, name: 'mer_front' })
    crenelRow(g, MAT.pink, { axis: 'x', from: -w / 2 + inset, to: -2.5, at: z, y: yPink, wallH: 0.6, name: 'mer_pink' })
    crenelRow(g, MAT.pink, { axis: 'x', from: 2.5, to: w / 2 - inset, at: z, y: yPink, wallH: 0.6, name: 'mer_pink' })
  }
  for (const sgn of [-1, 1]) {
    const x = sgn * (w / 2 - inset) + 0.01 * sgn
    crenelRow(g, MAT.pink, {
      axis: 'z', from: -d / 2 + inset, to: d / 2 - inset, at: x, y: yPink, wallH: 0.6, name: 'mer_pink',
    })
  }

  /* ---------- 正门：深紫拱框 + 左右两扇可旋转的门扇 ---------- */
  const front = faceGroup(g, 'front', GROUND, 'ground_front', GY)
  const doorR = 0.83
  const doorH = 2.42
  const doorFaceZ = -0.05

  // 深紫拱形门洞底框（比两扇合起来略大一圈，留出门套）
  front.add(archSlab(1.82, 2.54, 0.06, -0.01, MAT.bodyDeep))

  const doorL = doorLeaf(doorR, doorH, 1, 'interactive_house4_doorl')
  doorL.position.set(-doorR, 0, doorFaceZ)
  front.add(doorL)

  const doorRf = doorLeaf(doorR, doorH, -1, 'interactive_house4_doorr')
  doorRf.position.set(doorR, 0, doorFaceZ)
  front.add(doorRf)

  /* ---------- 五边形猫爪徽记 ---------- */
  const pentagon = (sw, sh) => {
    const s = new THREE.Shape()
    s.moveTo(-sw / 2, sh / 2)
    s.lineTo(sw / 2, sh / 2)
    s.lineTo(sw / 2, -sh * 0.08)
    s.lineTo(0, -sh / 2)
    s.lineTo(-sw / 2, -sh * 0.08)
    s.closePath()
    return s
  }
  const shield = new THREE.Group()
  shield.name = 'castle_shield'
  const outer = new THREE.Mesh(
    new THREE.ExtrudeGeometry(pentagon(1.55, 1.6), { depth: 0.07, bevelEnabled: false }),
    MAT.bodyDeep,
  )
  outer.name = 'shield_outer'
  outer.position.z = -0.02
  shield.add(outer)
  const inner = new THREE.Mesh(
    new THREE.ExtrudeGeometry(pentagon(1.2, 1.24), { depth: 0.05, bevelEnabled: false }),
    MAT.door,
  )
  inner.name = 'shield_inner'
  inner.position.z = -0.055
  shield.add(inner)
  paw(shield, 0, -0.02, 0.21, MAT.pink, -0.06)
  shield.position.set(0, 3.35, 0)
  front.add(shield)

  /* ---------- 底层的窗 ---------- */
  for (const u of [-3.0, 3.0]) {
    const win = catWindow(1.05, 1.45)
    win.position.set(u, 1.5, 0)
    front.add(win)
  }
  for (const side of ['left', 'right', 'back']) {
    const fg = faceGroup(g, side, GROUND, `ground_${side}`, GY)
    const list = side === 'back' ? [0] : [-2.7, 2.7]
    for (const u of list) {
      const win = catWindow(1.0, 1.4)
      win.position.set(u, 1.65, 0)
      fg.add(win)
    }
  }

  /* ---------- 砖块 ---------- */
  patches(front, [
    [-3.95, 3.45, 0.7, 0.34, MAT.bodyDark],
    [-3.5, 3.05, 0.5, 0.3, MAT.pinkLight],
    [1.95, 3.5, 0.55, 0.32, MAT.bodyDark],
    [2.45, 3.15, 0.62, 0.3, MAT.bodyLight],
    [-2.15, 2.45, 0.48, 0.28, MAT.bodyLight],
    [3.55, 2.15, 0.52, 0.3, MAT.bodyDark],
    [-3.65, 1.3, 0.58, 0.32, MAT.bodyDark],
    [1.3, 1.95, 0.5, 0.28, MAT.bodyDeep],
    [-1.5, 0.75, 0.44, 0.26, MAT.bodyDark],
  ])
  for (const side of ['left', 'right']) {
    const fg = g.getObjectByName(`ground_${side}`)
    patches(fg, [
      [-3.35, 3.25, 0.6, 0.32, MAT.bodyDark],
      [1.25, 3.45, 0.54, 0.3, MAT.bodyLight],
      [3.25, 1.45, 0.5, 0.3, MAT.bodyDark],
      [-1.45, 1.15, 0.46, 0.28, MAT.bodyDeep],
    ])
  }

  return g
}

/* ------------------------------------------------------------------ 中间高塔 */
function buildKeep() {
  const g = new THREE.Group()
  g.name = 'castle_keep'
  const { w, d, h } = KEEP

  // 往下压一点，别和底层顶面共面
  g.add(box(w, h, d, 0, KEEP_Y + h / 2 - 0.06, 0, MAT.body, 'keep_body'))

  // 塔顶城垛
  const inset = 0.26
  const y = KEEP_TOP - 0.05
  crenelRow(g, MAT.body, { axis: 'x', from: -w / 2 + inset, to: w / 2 - inset, at: -d / 2 + inset, y, name: 'keep_mer' })
  crenelRow(g, MAT.body, { axis: 'x', from: -w / 2 + inset, to: w / 2 - inset, at: d / 2 - inset, y, name: 'keep_mer' })
  crenelRow(g, MAT.body, { axis: 'z', from: -d / 2 + inset, to: d / 2 - inset, at: -w / 2 + inset, y, name: 'keep_mer' })
  crenelRow(g, MAT.body, { axis: 'z', from: -d / 2 + inset, to: d / 2 - inset, at: w / 2 - inset, y, name: 'keep_mer' })

  /* 正面的猫脸窗（高矮错开，和参照图一样） */
  const front = faceGroup(g, 'front', KEEP, 'keep_front')
  const rows = [
    [-1.25, 10.4, 0.62, 0.9],
    [1.05, 9.3, 0.58, 0.86],
    [-0.85, 7.2, 0.66, 0.96],
    [1.35, 5.7, 0.6, 0.9],
  ]
  for (const [u, wy, ww, wh] of rows) {
    const win = catWindow(ww, wh)
    win.position.set(u, wy, 0)
    front.add(win)
  }
  for (const side of ['back', 'left', 'right']) {
    const fg = faceGroup(g, side, KEEP, `keep_${side}`)
    for (const [u, wy] of [[-1.0, 9.7], [0.9, 7.1]]) {
      const win = catWindow(0.6, 0.9)
      win.position.set(u, wy, 0)
      fg.add(win)
    }
  }

  /* 砖块 */
  patches(front, [
    [-0.5, 11.5, 0.5, 0.28, MAT.bodyLight],
    [0.6, 11.3, 0.46, 0.26, MAT.bodyDark],
    [-1.9, 11.0, 0.44, 0.26, MAT.bodyDark],
    [1.55, 10.25, 0.5, 0.28, MAT.bodyDeep],
    [-1.7, 8.65, 0.48, 0.28, MAT.bodyLight],
    [0.35, 8.4, 0.44, 0.26, MAT.bodyDark],
    [-1.35, 6.35, 0.46, 0.26, MAT.bodyDark],
    [1.25, 6.65, 0.5, 0.28, MAT.bodyLight],
    [-0.3, 5.45, 0.42, 0.24, MAT.bodyDeep],
  ])
  for (const side of ['left', 'right', 'back']) {
    const fg = g.getObjectByName(`keep_${side}`)
    patches(fg, [
      [-1.2, 11.2, 0.46, 0.26, MAT.bodyDark],
      [1.1, 10.0, 0.44, 0.26, MAT.bodyLight],
      [-0.8, 6.1, 0.42, 0.24, MAT.bodyDeep],
    ])
  }

  return g
}

/* ------------------------------------------------------------------ 塔顶两座小塔 + 左右两座中塔 */
function buildTurrets() {
  const g = new THREE.Group()
  g.name = 'castle_turrets'

  // 塔顶：一高一矮（+X 那侧更高）
  g.add(turret({
    x: 1.3, z: -0.85, rBottom: 0.5, rTop: 0.72, drumH: 2.9, y0: KEEP_TOP - 0.06,
    coneR: 1.05, coneH: 2.05, winY: KEEP_TOP + 1.55, winW: 0.46, winH: 0.66, name: 'top_turret_a',
  }))
  g.add(turret({
    x: -1.15, z: -0.85, rBottom: 0.46, rTop: 0.64, drumH: 2.1, y0: KEEP_TOP - 0.06,
    coneR: 0.93, coneH: 1.8, winY: KEEP_TOP + 1.2, winW: 0.42, winH: 0.6, name: 'top_turret_b',
  }))

  // 左右中塔：从城墙顶往上长（原来从 y0 = GY + 0.6 开始，会插进室内）
  for (const [i, sx] of [-1, 1].entries()) {
    g.add(turret({
      x: sx * 3.25, z: -2.3, rBottom: 0.77, rTop: 0.85, drumH: 1.7, y0: GROUND_TOP,
      coneR: 1.35, coneH: 1.75, winY: GROUND_TOP + 0.5, winW: 0.52, winH: 0.72,
      name: `side_turret_${i}`,
    }))
  }

  return g
}

/* ------------------------------------------------------------------ 组装 */
export function createHouse4() {
  const g = new THREE.Group()
  g.name = 'house4'
  g.userData.cartoon = true

  g.add(buildPlinth())
  g.add(buildGround())
  g.add(buildKeep())
  g.add(buildTurrets())

  g.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.receiveShadow = true
  })

  return g
}

export default createHouse4
