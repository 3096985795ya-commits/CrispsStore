import * as THREE from 'three'

/**
 * house2 —— 二层快餐店外观（只有建筑本体：无室内家具、无户外陈设、无人物图案和字母）
 *
 * 参照 src/models/44b075ba-4753-42db-9e46-ebdce8fefc69.png：
 *   · 左前方一段红色转角塔楼（只占正面一小段 + 左侧一小段，背面没有），塔顶高出屋面
 *   · 塔楼正面挂一块白色招牌板（无图案无文字）
 *   · 中间两层通高玻璃幕墙，一层入口红色雨棚，二层上方红色横带
 *   · 右侧米白色转角墙板
 *   · 屋顶女儿墙 + 三台空调机组
 *
 * 1 单位 = 1 米；台基 10 × 10（和 house1 一样占满 App 里的 10 m 底面网格），
 * 主体 9.3 × 9.3，檐高 6.6；底面在 y = 0，水平居中。
 */

const S = {
  width: 9.3,
  depth: 9.3,
  height: 6.6,
  floorH: 3.0,
  wall: 0.16,
  towerW: 1.9,   // 正面那一段的宽度
  towerD: 1.4,   // 左侧那一段的长度
  towerRise: 0.8, // 超出屋面的高度
  towerT: 0.30,   // 装饰板的厚度（薄板，不伸进店里）
}

const MAT = {
  red: new THREE.MeshStandardMaterial({ color: 0xb8231f, roughness: 0.5, metalness: 0.05 }),
  redDark: new THREE.MeshStandardMaterial({ color: 0x8d1a17, roughness: 0.55, metalness: 0.05 }),
  panel: new THREE.MeshStandardMaterial({ color: 0xe7e4dd, roughness: 0.75, metalness: 0.02 }),
  panelDim: new THREE.MeshStandardMaterial({ color: 0xd6d2c9, roughness: 0.8, metalness: 0.02 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0xbdb9b0, roughness: 0.9, metalness: 0 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x9d9a94, roughness: 0.95, metalness: 0 }),
  frame: new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.45, metalness: 0.7 }),
  darkFrame: new THREE.MeshStandardMaterial({ color: 0x232629, roughness: 0.5, metalness: 0.6 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0xbcd6e2,
    roughness: 0.04,
    metalness: 0.06,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  metal: new THREE.MeshStandardMaterial({ color: 0xb4b8bc, roughness: 0.4, metalness: 0.65 }),
  acDark: new THREE.MeshStandardMaterial({ color: 0x6f7377, roughness: 0.55, metalness: 0.5 }),
  acBody: new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.7, metalness: 0.1 }),
  acBase: new THREE.MeshStandardMaterial({ color: 0xb7b0a2, roughness: 0.8, metalness: 0.05 }),
  acLouver: new THREE.MeshStandardMaterial({ color: 0x8d8579, roughness: 0.7, metalness: 0.15 }),
  acFan: new THREE.MeshStandardMaterial({ color: 0x46443f, roughness: 0.6, metalness: 0.3 }),
  interiorFloor: new THREE.MeshStandardMaterial({ color: 0xbdb2a0, roughness: 0.9, metalness: 0 }),
  interiorCeil: new THREE.MeshStandardMaterial({ color: 0xa79f92, roughness: 0.95, metalness: 0 }),
}

function box(w, h, d, x, y, z, material, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  if (name) mesh.name = name
  return mesh
}

/* 玻璃幕墙：玻璃 + 竖梃 + 横梃 */
function glazing(group, w, h, x, y, z, rotY, cols, rowSplit = []) {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), MAT.glass))
  const step = w / cols
  for (let i = 0; i <= cols; i += 1) {
    g.add(box(0.07, h, 0.09, -w / 2 + step * i, 0, 0, MAT.darkFrame))
  }
  for (const ry of [-h / 2, h / 2, ...rowSplit]) {
    g.add(box(w, 0.08, 0.1, 0, ry, 0, MAT.darkFrame))
  }
  g.position.set(x, y, z)
  g.rotation.y = rotY
  group.add(g)
}

export function createHouse2() {
  const g = new THREE.Group()
  g.name = 'house2'
  g.userData.modern = true

  const halfW = S.width / 2
  const halfD = S.depth / 2
  const baseY = 0.28
  const bodyH = S.height
  const roofY = baseY + bodyH
  const l2y = baseY + S.floorH

  /* 台基：统一命名为 base_layer，App 里按这个名字找「底面层」 */
  g.add(box(S.width + 0.7, baseY, S.depth + 0.7, 0, baseY / 2, 0, MAT.concrete, 'base_layer'))

  /* 室内：一层地面 + 二层楼板（两块都叫 plane_layer）
     App 按这个名字取「室内地板」：网格 / 落点高度 / 楼层都按 plane_layer 算，
     所以二层楼板单独一块 plane_layer，第二步也能往二层摆家具。
     二层楼面就是下面那块实心「band」（0.3 厚、顶面 = l2y + 0.16），
     平面层只往上冒 5mm，家具刚好摆在这块面上 */
  g.add(box(S.width - 0.5, 0.06, S.depth - 0.5, 0, baseY + 0.04, 0, MAT.interiorFloor, 'plane_layer'))
  const l2Top = l2y + 0.16 // 二层楼板顶面（band 实心块的顶面）
  g.add(box(S.width - 0.5, 0.06, S.depth - 0.5, 0, l2Top + 0.005 - 0.03, 0, MAT.interiorFloor, 'plane_layer'))
  g.add(box(S.width - 0.5, 0.06, S.depth - 0.5, 0, l2y - 0.22, 0, MAT.interiorCeil, 'interior_ceiling_1f'))

  /* ---------- 主体：白色墙板 + 正面/侧面玻璃 ---------- */
  // 背墙、左山墙（塔楼之后那段）、右墙
  // 注意：背墙宽度收到左右墙内侧，右墙不让它顶到正面，避免共面导致闪烁
  g.add(box(S.width - S.wall * 2, bodyH, S.wall - 0.01, 0, baseY + bodyH / 2, halfD - S.wall / 2, MAT.panel, 'wall_back'))
  g.add(box(S.wall, bodyH, S.depth - S.towerD - 0.01, -halfW + S.wall / 2 + 0.01, baseY + bodyH / 2,
    (-halfD + S.towerD + halfD) / 2, MAT.panel, 'wall_left'))
  g.add(box(S.wall - 0.01, bodyH, S.depth - 0.24 +0.05, halfW - S.wall / 2, baseY + bodyH / 2, 0.12, MAT.panel, 'wall_right'))

  // 正面：左侧白色墙垛（塔楼右边一点点）+ 一层橱窗 + 右侧转角墙板
  const glassX0 = -halfW + S.towerW + 0.2   // 玻璃起点
  const glassX1 = halfW - 1.2               // 玻璃终点（留右侧转角墙板）
  const glassW = glassX1 - glassX0
  const glassCx = (glassX0 + glassX1) / 2

  g.add(box(glassX0 - (-halfW + S.towerW), S.floorH, 0.2,
    (-halfW + S.towerW + glassX0) / 2, baseY + S.floorH / 2, -halfD + 0.1, MAT.panel, 'wall_front_stub'))
  g.add(box(halfW - glassX1 - 0.01, bodyH, 0.2, (glassX1 + halfW) / 2, baseY + bodyH / 2, -halfD + 0.12, MAT.panel, 'corner_panel'))

  // 正面左侧（屏幕左侧 / 塔楼红皮后面）的白墙：堵上塔楼与玻璃之间那条竖向缺口，
  // 室内也有墙，不会从正面漏出去；外面只露出玻璃左边一小条白墙
  g.add(box(glassX0 - (-halfW), bodyH, 0.2, (-halfW + glassX0) / 2, baseY + bodyH / 2, -halfD + 0.12, MAT.panel, 'wall_front_left'))

  // 二层红色横条上方的白墙：原来这里空着一条，从缝里能看到室内
  const bandTopY = l2y + 2.6 + 0.5 // 红色横条（sign_band）的顶面
  g.add(box(glassW, roofY - bandTopY, 0.2, glassCx, (bandTopY + roofY) / 2, -halfD + 0.12, MAT.panel, 'wall_front_top'))

  /* 入口：三扇可单独拉开的玻璃门（各自一个 Group，原点在铰链边） */
  const doorW = 0.92
  const doorH = 2.42 + 0.25
  const doorGap = 0.02
  const doorsW = doorW * 3 + doorGap * 2
  // 雨棚和门都在玻璃最左边（靠塔楼一侧）
  const awningW = 3.5
  const awningCx = glassX0 + awningW / 2
  const doorsCx = awningCx
  const doorZ = -halfD + 0.06 // 和一层玻璃幕墙同一个 z 平面（门口不再比幕墙凸出 8cm）
  // 门洞范围：这一段不放玻璃幕墙（不然门后面还隔着两层玻璃）
  const doorLeft = doorsCx - doorsW / 2
  const doorRight = doorsCx + doorsW / 2

  // 一层橱窗：只铺门洞两侧，门洞留空
  const winL0 = glassX0
  const winL1 = doorLeft - 0.06
  if (winL1 - winL0 > 0.2) {
    glazing(g, winL1 - winL0, 2.67, (winL0 + winL1) / 2, baseY + 1.41, -halfD + 0.06, Math.PI, 1)
  }
  const winR0 = doorRight + 0.06
  const winR1 = glassX1
  if (winR1 - winR0 > 0.2) {
    glazing(g, winR1 - winR0, 2.67, (winR0 + winR1) / 2, baseY + 1.41, -halfD + 0.06, Math.PI, 4)
  }

  function glassDoor(index, hingeLeft) {
    const leaf = new THREE.Group()
    leaf.name = `interactive_house2_door${index}`
    const dir = hingeLeft ? 1 : -1
    const cx = (dir * doorW) / 2          // 门扇中心相对铰链
    const ft = 0.06                        // 框料宽度
    const fd = 0.1                         // 框料厚度

    // 四边框
    leaf.add(box(doorW, ft, fd, cx, doorH - ft / 2, 0, MAT.darkFrame))
    leaf.add(box(doorW, ft, fd, cx, ft / 2, 0, MAT.darkFrame))
    leaf.add(box(ft, doorH, fd, cx - (doorW / 2 - ft / 2), doorH / 2, 0, MAT.darkFrame))
    leaf.add(box(ft, doorH, fd, cx + (doorW / 2 - ft / 2), doorH / 2, 0, MAT.darkFrame))

    // 玻璃
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(doorW - ft * 2, doorH - ft * 2),
      MAT.glass,
    )
    pane.position.set(cx, doorH / 2, 0)
    leaf.add(pane)

    // 竖向把手（在自由边内侧、朝外一侧）
    const hx = cx + dir * (doorW / 2 - 0.14)
    const hz = -(fd / 2 + 0.035)     // 负 z = 朝外（面向观察者）
    leaf.add(box(0.05, 0.52, 0.05, hx, doorH * 0.45, hz, MAT.metal))
    leaf.add(box(0.05, 0.06, 0.1, hx, doorH * 0.45 + 0.24, -(fd / 2 + 0.02), MAT.metal))
    leaf.add(box(0.05, 0.06, 0.1, hx, doorH * 0.45 - 0.24, -(fd / 2 + 0.02), MAT.metal))

    // 铰链框（固定在门洞上的那根立梃）
    leaf.add(box(ft, doorH + 0.04, fd + 0.02, 0, doorH / 2, 0, MAT.frame))

    leaf.position.set(0, 0, 0)
    // 绕铰链竖轴转开：门扇向 dir 侧延伸，dir * 90° 就是往屋外（-z）推开
    leaf.userData.rotateAxis = 'y'
    leaf.userData.rotateAngle = (dir * Math.PI) / 2
    leaf.userData.state = 'start'
    return leaf
  }

  const doorsGroup = new THREE.Group()
  doorsGroup.name = 'entrance_doors'
  for (let i = 0; i < 3; i += 1) {
    // 左、中、右：左扇铰左边，右扇铰右边，中间铰左边（可各自拉开）
    const hingeLeft = i !== 2
    const leaf = glassDoor(i + 1, hingeLeft)
    const hingeX = doorsCx - doorsW / 2 + (i + 1) * doorW + i * doorGap
    leaf.position.set(hingeLeft ? hingeX - doorW : hingeX, baseY, doorZ)
    doorsGroup.add(leaf)
  }
  // 门洞上方横框
  doorsGroup.add(box(doorsW + 0.3, 0.12, 0.14, doorsCx, baseY + doorH + 0.06, doorZ, MAT.frame, 'door_head'))
  g.add(doorsGroup)

  // 一层雨棚（在玻璃最左边，盖住三扇门）
  const awning = box(awningW, 0.1, 1.05, awningCx, baseY + 2.78, -halfD - 0.42, MAT.red, 'awning')
  awning.rotation.x = -0.2
  g.add(awning)
  g.add(box(awningW, 0.16, 0.08, awningCx, baseY + 2.64, -halfD - 0.9, MAT.redDark, 'awning_edge'))

  // 二层腰线 + 横向玻璃带 + 红色横带
  // band 是一块实心楼板（顶面 3.44 就是二层地面）；往下多伸出 6cm，
  // 堵住它与一层吊顶之间那条横向细缝（否则从正面能看进去）
  g.add(box(S.width, 0.36, S.depth + 0.06, 0, l2y - 0.02, 0, MAT.panel, 'band'))
  glazing(g, glassW, 1.95, glassCx, l2y + 1.15, -halfD + 0.05, Math.PI, 5)
  g.add(box(glassW, 1.0, 0.14, glassCx, l2y + 2.6, -halfD + 0.02, MAT.red, 'sign_band'))

  // 右侧面一层橱窗 + 二层玻璃带 + 雨棚
  glazing(g, S.depth - 1.4, 2.3, halfW + 0.06, baseY + 1.3, 0, Math.PI / 2, 6)
  glazing(g, S.depth - 1.4, 1.85, halfW + 0.05, l2y + 1.15, 0, Math.PI / 2, 6)
  const awningR = box(1.0, 0.1, S.depth - 1.4, halfW + 0.42, baseY + 2.62, 0, MAT.red, 'awning_right')
  awningR.rotation.z = -0.2
  g.add(awningR)

  /* ---------- 左前方的 L 形红色装饰外皮（只是店铺外装饰，不进室内）---------- */
  // 俯视是 L：正面一段（贴前墙外侧）+ 左侧一段（贴左墙外侧），厚度 0.3
  const tT = S.towerT
  const finFrontW = S.towerW + tT              // 含转角那一点点
  const frontFinCx = -halfW - tT + finFrontW / 2
  const frontFinCz = -halfD - tT / 2           // 贴在前墙外
  const sideFinCz = -halfD + S.towerD / 2      // 贴在左墙外
  const sideFinCx = -halfW - tT / 2
  const towerH = bodyH + S.towerRise

  g.add(box(finFrontW, towerH, tT, frontFinCx, baseY + towerH / 2, frontFinCz, MAT.red, 'fin_front'))
  g.add(box(tT, towerH, S.towerD, sideFinCx, baseY + towerH / 2, sideFinCz, MAT.red, 'fin_side'))

  // 顶部：薄壁 + 内侧深色凹槽（参考图是开口箱体）
  const rimT = 0.10
  const rimH = 0.30
  const rimY = baseY + towerH + rimH / 2
  g.add(box(finFrontW, rimH, rimT, frontFinCx, rimY, frontFinCz - tT / 2 + rimT / 2, MAT.red, 'fin_rim_f'))
  g.add(box(finFrontW, 0.05, tT - rimT * 2, frontFinCx, baseY + towerH - 0.02, frontFinCz, MAT.redDark, 'fin_top_f'))
  g.add(box(tT - rimT * 2, 0.05, S.towerD, sideFinCx, baseY + towerH - 0.02, sideFinCz, MAT.redDark, 'fin_top_s'))
  g.add(box(rimT, rimH, S.towerD, sideFinCx - tT / 2 + rimT / 2, rimY, sideFinCz, MAT.red, 'fin_rim_l'))
  g.add(box(finFrontW - rimT, rimH, rimT, frontFinCx + rimT / 2, rimY, frontFinCz + tT / 2 - rimT / 2, MAT.red, 'fin_rim_b'))

  // 正面招牌：白色板 + 外圈红色厚边框（贴在正前那片装饰板上）
  const signW = 1.42
  const signH = 1.9
  const signY = 5.85
  const fz = frontFinCz - tT / 2
  const signCx = frontFinCx
  g.add(box(signW, signH, 0.10, signCx, signY, fz - 0.02, MAT.panel, 'tower_sign_panel'))
  const frameT = 0.17
  const frameD = 0.12
  const frameZ = fz - 0.09
  g.add(box(signW + frameT * 2, frameT, frameD, signCx, signY + signH / 2 + frameT / 2, frameZ, MAT.red, 'sign_frame_t'))
  g.add(box(signW + frameT * 2, frameT, frameD, signCx, signY - signH / 2 - frameT / 2, frameZ, MAT.red, 'sign_frame_b'))
  g.add(box(frameT, signH, frameD, signCx - signW / 2 - frameT / 2, signY, frameZ, MAT.red, 'sign_frame_l'))
  g.add(box(frameT, signH, frameD, signCx + signW / 2 + frameT / 2, signY, frameZ, MAT.red, 'sign_frame_r'))

  /* ---------- 屋顶 ---------- */
  g.add(box(S.width, 0.16, S.depth, 0, roofY - 0.08, 0, MAT.roof, 'roof_deck'))
  const ph = 0.55
  const py = roofY + ph / 2
  g.add(box(S.width, ph, 0.18, 0, py, -halfD + 0.09, MAT.panelDim, 'parapet_front'))
  g.add(box(S.width, ph, 0.18, 0, py, halfD - 0.09, MAT.panelDim, 'parapet_back'))
  g.add(box(0.18, ph, S.depth, -halfW + 0.09, py, 0, MAT.panelDim, 'parapet_left'))
  g.add(box(0.18, ph, S.depth, halfW - 0.09, py, 0, MAT.panelDim, 'parapet_right'))

  // 屋顶空调外机：底座 + 米白机箱 + 侧面百叶 + 顶部风扇格栅
  function acUnit(x, z, w, d, h, name) {
    const u = new THREE.Group()
    u.name = name
    const baseH = 0.12
    u.add(box(w + 0.18, baseH, d + 0.18, 0, baseH / 2, 0, MAT.acBase, name + '_base'))

    const bodyY = baseH + h / 2
    u.add(box(w, h, d, 0, bodyY, 0, MAT.acBody, name + '_body'))

    // 侧面百叶（前后两面）
    const slats = 7
    for (let i = 0; i < slats; i += 1) {
      const y = baseH + 0.10 + (h - 0.24) * (i / (slats - 1))
      u.add(box(w * 0.88, 0.028, 0.03, 0, y, -d / 2 - 0.012, MAT.acLouver))
      u.add(box(w * 0.88, 0.028, 0.03, 0, y, d / 2 + 0.012, MAT.acLouver))
    }
    // 四周包边
    u.add(box(w + 0.04, 0.06, d + 0.04, 0, baseH + h - 0.03, 0, MAT.acBase))

    // 顶盖
    const topY = baseH + h
    u.add(box(w * 0.98, 0.07, d * 0.98, 0, topY + 0.035, 0, MAT.acBase))

    // 风扇：外圈 + 叶轮 + 四片叶片 + 中心轴
    const fanR = Math.min(w, d) * 0.30
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(fanR * 1.16, fanR * 1.16, 0.07, 22), MAT.acDark)
    ring.position.set(0, topY + 0.10, 0)
    u.add(ring)
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(fanR, fanR, 0.05, 22), MAT.acFan)
    disc.position.set(0, topY + 0.11, 0)
    u.add(disc)
    for (let i = 0; i < 4; i += 1) {
      const arm = new THREE.Group()
      arm.add(box(fanR * 0.88, 0.02, 0.085, fanR * 0.46, 0, 0, MAT.acLouver))
      arm.position.set(0, topY + 0.14, 0)
      arm.rotation.y = (Math.PI / 4) * (i * 2)
      u.add(arm)
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(fanR * 0.16, fanR * 0.16, 0.06, 14), MAT.acDark)
    hub.position.set(0, topY + 0.15, 0)
    u.add(hub)

    u.position.set(x, roofY, z)
    return u
  }

  g.add(acUnit(-2.6, -1.9, 1.8, 1.4, 0.62, 'ac_0'))
  g.add(acUnit(0.1, 1.0, 2.0, 1.5, 0.70, 'ac_1'))
  g.add(acUnit(2.5, -2.6, 1.6, 1.2, 0.55, 'ac_2'))
  g.add(acUnit(-1.0, 3.0, 1.4, 1.1, 0.48, 'ac_3'))
  g.add(acUnit(2.3, 2.7, 1.2, 1.0, 0.42, 'ac_4'))

  /* 收尾 */
  g.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.receiveShadow = true
  })

  // 室内一盏暖光，透过玻璃能看到内部有亮度
  const innerLight = new THREE.PointLight(0xffd9a8, 4, 12, 2)
  innerLight.position.set(0, baseY + 2.0, 0.6)
  g.add(innerLight)

  // Home 的相机在 -Z，屏幕右边对应世界 -X，镜像后塔楼落在画面左侧
  const mirrored = new THREE.Group()
  mirrored.name = 'house2_mirror'
  mirrored.scale.x = -1
  while (g.children.length) mirrored.add(g.children[0])
  mirrored.traverse((o) => {
    if (!o.isMesh) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of mats) if (m) m.side = THREE.DoubleSide
  })
  g.add(mirrored)

  return g
}

export default createHouse2
