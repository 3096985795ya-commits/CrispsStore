import * as THREE from 'three'

/** 模型名称（Home 的面板直接用它显示） */
export const name = '立式冰柜'

/* ------------------------------ 尺寸 ------------------------------ */
// 1 单位 = 1 米：三门立式冷冻展示柜，占地 2.0m × 0.5m（0.5 米网格）× 高 2.0m（含脚轮）
const V = {
  width: 2.0,
  depth: 0.5,
  height: 2.0,
  wall: 0.06,
  machineH: 0.35, //  底部机组舱高度
  casterH: 0.12, //   脚轮高度
}

/* ------------------------------ 材质 ------------------------------ */

const MAT = {
  steel: new THREE.MeshStandardMaterial({ color: 0xd8dadc, roughness: 0.35, metalness: 0.6 }),
  liner: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7 }),
  aluminum: new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.35, metalness: 0.8 }),
  grille: new THREE.MeshStandardMaterial({ color: 0x2e3134, roughness: 0.6 }),
  shelf: new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.4, metalness: 0.6 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.4 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xcfd4d8, roughness: 0.25, metalness: 0.95 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xd6ecf2,
    transparent: true,
    opacity: 0.22,
    roughness: 0.05,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
}

function box(w, h, d, material, x, y, z, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  if (name) mesh.name = name
  return mesh
}

/* ------------------------------ 部件 ------------------------------ */

// 嵌入式拉手：圆角矩形金属圈 + 内凹握槽（参考图样式），竖直安装
function buildHandle() {
  const handle = new THREE.Group()
  const roundedRect = (w, h, r) => {
    const s = new THREE.Shape()
    const x = -w / 2
    const y = -h / 2
    s.moveTo(x + r, y)
    s.lineTo(x + w - r, y)
    s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0)
    s.lineTo(x + w, y + h - r)
    s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2)
    s.lineTo(x + r, y + h)
    s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI)
    s.lineTo(x, y + r)
    s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5)
    return s
  }
  const outer = roundedRect(0.06, 0.34, 0.025)
  outer.holes.push(roundedRect(0.036, 0.3, 0.014))
  const rim = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outer, { depth: 0.015, bevelEnabled: false }),
    MAT.chrome,
  )
  rim.castShadow = true
  handle.add(rim)
  // 内凹握槽：凹进圈面之后的暗色金属杯
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.3, 0.02), MAT.dark)
  pocket.position.z = -0.012
  handle.add(pocket)
  return handle
}

// 玻璃门：一个玻璃底 + 四条铝边 + 左侧竖直拉手。
// 组原点放在右边那条边（铰链轴），点击后绕该边旋转开/关
function buildDoor(cx, dw, doorBottom, doorTop, frontZ) {
  const door = new THREE.Group()
  const dh = doorTop - doorBottom
  const cy = (doorTop + doorBottom) / 2
  const ft = 0.04
  const hingeX = cx + dw / 2 // 右边那条边 = 铰链轴

  // 子几何体相对铰链轴布置（门体向 -x 延伸）：玻璃底 + 四条铝边
  door.add(box(ft, dh, 0.03, MAT.aluminum, -dw + ft / 2, cy, 0)) // 左边
  door.add(box(ft, dh, 0.03, MAT.aluminum, -ft / 2, cy, 0)) // 右边（铰链侧）
  door.add(box(dw, ft, 0.03, MAT.aluminum, -dw / 2, cy - dh / 2 + ft / 2, 0)) // 下边
  door.add(box(dw, ft, 0.03, MAT.aluminum, -dw / 2, cy + dh / 2 - ft / 2, 0)) // 上边

  const glass = box(dw - ft * 2, dh - ft * 2, 0.01, MAT.glass, -dw / 2, cy, 0, 'freezer_vertical_glass')
  glass.castShadow = false
  door.add(glass)

  // 竖直嵌入式拉手（门左侧边）
  const handle = buildHandle()
  handle.position.set(-dw + 0.12, cy, -0.005)
  door.add(handle)

  door.position.set(hingeX, 0, frontZ - 0.015)
  return door
}

/* ------------------------------ 组装 ------------------------------ */

/**
 * 创建立式冰柜（三门玻璃展示冷冻柜）模型：
 * 不锈钢柜体 + 白色内胆 + 5 层网架 + 三扇玻璃门（右边铰链可点击开关）
 * + 底部机组百叶格栅 + 四脚轮
 * 返回 THREE.Group，name 为 'freezer_vertical'，底部贴地（y = 0）
 */
export function createVerticalFreezer() {
  const group = new THREE.Group()
  group.name = 'freezer_vertical'

  const { width: W, depth: D, height: H, wall: T, machineH, casterH } = V
  const bodyH = H - casterH - 0.02
  const bodyY = casterH + bodyH / 2
  const innerW = W - T * 2 - 0.04
  const linerD = D - T - 0.08 // 内胆（含侧 / 顶 / 底）的深度
  const cageD = linerD - 0.06 // 网架拾取盒的深度
  const cavityBottom = casterH + machineH
  const cavityTop = H - 0.05 //  内胆顶贴近柜体外壳顶（顶盖底 1.96）
  const doorWidth = (W - 0.08) / 3 // 三扇门平分正面
  const doorStep = doorWidth - 0.01 // 相邻门的中心距（门与门只重叠 1cm）
  const doorBottom = cavityBottom
  const doorTop = H - 0.04
  const cavityH = cavityTop - cavityBottom
  const cavityY = (cavityBottom + cavityTop) / 2

  /* 1. 柜体外壳：侧板 / 背板 / 顶盖 / 底部机组舱 */
  group.add(box(T, bodyH, D, MAT.steel, (W - T) / 2, bodyY, 0, 'freezer_v_side_right'))
  group.add(box(T, bodyH, D, MAT.steel, -(W - T) / 2, bodyY, 0, 'freezer_v_side_left'))
  group.add(box(W, bodyH, T, MAT.steel, 0, bodyY, -(D - T) / 2, 'freezer_v_back'))
  group.add(box(W, 0.04, D, MAT.steel, 0, H - 0.02, 0, 'freezer_v_top'))
  group.add(box(W - 0.04, machineH, D - 0.04, MAT.steel, 0, casterH + machineH / 2, 0, 'freezer_v_machine'))

  /* 2. 白色内胆：背 / 侧 / 顶 / 底 */
  group.add(box(innerW, cavityH, 0.02, MAT.liner, 0, cavityY, -D / 2 + T + 0.01))
  group.add(box(0.02, cavityH, linerD, MAT.liner, innerW / 2 - 0.01, cavityY, -0.02))
  group.add(box(0.02, cavityH, linerD, MAT.liner, -innerW / 2 + 0.01, cavityY, -0.02))
  group.add(box(innerW, 0.02, linerD, MAT.liner, 0, cavityTop - 0.01, -0.02))
  group.add(box(innerW, 0.02, linerD, MAT.liner, 0, cavityBottom + 0.01, -0.02, 'freezer_v_floor'))

  /* 3. 隔断：3 列 x 4 层 = 12 块银色金属横板，同排零间距、层间隔均等，
     最底部一块独立于内胆底（从下往上数 4 块），每块上方带隐形拾取盒 */
  const usableY0 = cavityBottom + 0.02 //  最底层隔断直接坐在白色内胆底面上
  const usableY1 = cavityTop - 0.02
  const tierH = (usableY1 - usableY0) / 4
  const boardH = 0.02
  const usableX = innerW / 2 - 0.03
  const cageW = (usableX * 2) / 3 // 同排三块零间距
  const cells = []
  const pickVolumes = []
  const pickMaterial = new THREE.MeshBasicMaterial({ visible: false })
  for (let col = 0; col < 3; col++) {
    for (let tier = 0; tier < 4; tier++) {
      const cx = -usableX + cageW / 2 + col * cageW
      const cy = usableY0 + tier * tierH
      const cellMaterial = new THREE.MeshStandardMaterial({
        color: 0xd8dadc, // 银色金属
        roughness: 0.25,
        metalness: 0.9,
      })
      const board = new THREE.Mesh(new THREE.BoxGeometry(cageW, boardH, cageD), cellMaterial)
      // 这块横板就是商品摆放面（App 的 produce_layer）：商品坐在板面上
      board.name = 'produce_layer'
      board.position.set(cx, cy + boardH / 2, -0.02)
      board.castShadow = true
      board.receiveShadow = true
      board.userData.selectable = true
      board.userData.label = `第${col + 1}列 第${4 - tier}层`
      group.add(board)
      cells.push(board)

      // 隐形拾取盒：横板上方整层空间（raycaster 不受 visible=false 影响）
      const pick = new THREE.Mesh(new THREE.BoxGeometry(cageW, tierH - boardH, cageD), pickMaterial)
      pick.position.set(cx, cy + boardH + (tierH - boardH) / 2, -0.02)
      pick.userData.cellRef = board
      group.add(pick)
      pickVolumes.push(pick)
    }
  }
  group.userData.cells = cells
  group.userData.pickVolumes = pickVolumes

  /* 4. 三扇玻璃门：右边铰链，点一下绕铰链轴转开 / 再点合上
     交互件统一命名 interactive_【家具名称】_【部件】，旋转数据：rotateAxis / rotateAngle / state */
  const doors = []
  const doorX = [-doorStep, 0, doorStep]
  for (const [index, cx] of doorX.entries()) {
    const door = buildDoor(cx, doorWidth, doorBottom, doorTop, D / 2)
    door.name = `interactive_freezer_vertical_door${index + 1}`
    door.userData.rotateAxis = 'y'
    door.userData.rotateAngle = Math.PI / 2 // 绕铰链轴向外转 90°
    door.userData.state = 'start'
    doors.push(door)
    group.add(door)
  }
  group.userData.doors = doors

  /* 6. 底部机组百叶格栅 */
  const slatGeometry = new THREE.BoxGeometry(W - 0.12, 0.012, 0.02)
  for (let i = 0; i < 12; i++) {
    const slat = new THREE.Mesh(slatGeometry, MAT.grille)
    slat.position.set(0, casterH + 0.05 + i * 0.024, D / 2 - 0.02)
    group.add(slat)
  }
  /* 7. 四脚轮：轮体 + 叉架 */
  const wheelGeometry = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 24)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wheel = new THREE.Mesh(wheelGeometry, MAT.dark)
      wheel.rotation.x = Math.PI / 2
      wheel.position.set(sx * (W / 2 - 0.1), 0.06, sz * (D / 2 - 0.08))
      wheel.castShadow = true
      group.add(wheel)
      group.add(box(0.05, 0.08, 0.05, MAT.steel, sx * (W / 2 - 0.1), 0.1, sz * (D / 2 - 0.08)))
    }
  }

  group.rotateY(Math.PI)
  return group
}

export default createVerticalFreezer