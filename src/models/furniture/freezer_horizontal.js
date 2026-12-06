import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import advertisementUrl from '../../assets/img/freezer_horizontal_front.webp'

/** 模型名称（Home 的面板直接用它显示） */
export const name = '卧式冰柜'

/* ------------------------------ 尺寸 ------------------------------ */
const F = {
  length: 2.0,   // 占地 2.0 × 1.0（0.5 米网格）
  width: 1.0,
  height: 0.85,
  wall: 0.06, 
  floorY: 0.13, 
}

// 🎨 高级感配色方案
const COLOR_THEME = {
  cabinet: 0xffffff,  // 柜体外侧与底部统一为白色
  trim: 0xc9a868,      // 香槟金（用于顶部边框，提升轻奢感）
  liner: 0xffffff,     // 极光白内胆
  rail: 0x888888,      // 滑轨的中性灰
}

/* ------------------------------ 材质 ------------------------------ */
const MAT = {
  // 柜体外侧与底部使用白色
  cabinet: new THREE.MeshStandardMaterial({ 
    color: COLOR_THEME.cabinet, 
    roughness: 0.4, 
    metalness: 0.1 
  }),
  // 顶部翻边：香槟金/黄铜材质
  trim: new THREE.MeshStandardMaterial({ 
    color: COLOR_THEME.trim, 
    roughness: 0.3, 
    metalness: 0.8 
  }),
  liner: new THREE.MeshStandardMaterial({ color: COLOR_THEME.liner, roughness: 0.6 }),
  unit: new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.6 }),
  grille: new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.6 }),
  rail: new THREE.MeshStandardMaterial({ color: COLOR_THEME.rail, roughness: 0.4, metalness: 0.6 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0xd6ecf2,
    transparent: true,
    opacity: 0.2,
    roughness: 0.02,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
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
function buildLidPanel(pw = 0.84, pd = 0.68) {
  const panel = new THREE.Group()
  const frameT = 0.035
  const frameH = 0.02

  // 铝框四边
  panel.add(box(pw, frameH, frameT, MAT.rail, 0, 0, (pd - frameT) / 2))
  panel.add(box(pw, frameH, frameT, MAT.rail, 0, 0, -(pd - frameT) / 2))
  panel.add(box(frameT, frameH, pd - frameT * 2, MAT.rail, (pw - frameT) / 2, 0, 0))
  panel.add(box(frameT, frameH, pd - frameT * 2, MAT.rail, -(pw - frameT) / 2, 0, 0))

  // 弧形玻璃
  const sag = 0.01
  const chord = pd - frameT * 2
  const R = (chord * chord) / (8 * sag) + sag / 2
  const theta = 2 * Math.asin(chord / (2 * R))
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, pw - frameT * 2, 48, 1, true, Math.PI / 2 - theta / 2, theta),
    MAT.glass,
  )
  glass.rotation.z = Math.PI / 2
  glass.position.y = sag - R
  glass.name = 'freezer_glass'
  glass.castShadow = false
  panel.add(glass)
  return panel
}

export function buildCageCellGeometry(w, h, d, spacing = 0.04) {
  const parts = []
  const add = (sx, sy, sz, x, y, z) => {
    const g = new THREE.BoxGeometry(sx, sy, sz)
    g.translate(x, y, z)
    parts.push(g)
  }
  const t = 0.006
  const post = 0.022
  const rail = 0.016

  add(w, 0.012, d, 0, 0.02, 0)
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) add(0.03, 0.02, 0.03, (sx * (w - 0.03)) / 2, 0.01, (sz * (d - 0.03)) / 2)

  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) add(post, h + 0.03, post, (sx * (w - post)) / 2, (h + 0.03) / 2, (sz * (d - post)) / 2)

  const steps = (dim) => Math.max(2, Math.round(dim / spacing))
  const nx = steps(w)
  const nz = steps(d)
  const ny = steps(h)
  const y0 = 0.03

  for (const sz of [-1, 1]) {
    const z = (sz * (d - t)) / 2
    for (let i = 1; i < nx; i++) add(t, h - y0, t, -w / 2 + (i * w) / nx, (h + y0) / 2, z)
    for (let i = 1; i <= ny; i++) add(w - post * 2, t, t, 0, y0 + (i * (h - y0)) / ny, z)
    for (const ry of [h * 0.38, h * 0.72]) add(w - post, rail, rail, 0, ry, z)
  }
  for (const sx of [-1, 1]) {
    const x = (sx * (w - t)) / 2
    for (let i = 1; i < nz; i++) add(t, h - y0, t, x, (h + y0) / 2, -d / 2 + (i * d) / nz)
    for (let i = 1; i <= ny; i++) add(t, t, d - post * 2, x, y0 + (i * (h - y0)) / ny, 0)
    for (const ry of [h * 0.38, h * 0.72]) add(rail, rail, d - post, x, ry, 0)
  }

  const merged = mergeGeometries(parts)
  parts.forEach((g) => g.dispose())
  return merged
}

/* ------------------------------ 组装 ------------------------------ */
export function createHorizontalFreezer() {
  const group = new THREE.Group()
  group.name = 'freezer_horizontal'

  const { length: L, width: W, height: H, wall: T, floorY } = F
  const innerL = L - T * 2
  const innerW = W - T * 2
  // 外壳比占地内缩 1mm：前面那张广告贴图正好贴在占地边界上（包围盒 = L × W）
  const SKIN = 0.001
  const halfD = W / 2 - SKIN

  // 1. 柜体外壳
  const wallH = H - 0.04
  group.add(box(L, wallH, T, MAT.cabinet, 0, wallH / 2, halfD - T / 2, 'freezer_wall_front'))
  group.add(box(L, wallH, T, MAT.cabinet, 0, wallH / 2, -(halfD - T / 2), 'freezer_wall_back'))
  group.add(box(T, wallH, W - T * 2, MAT.cabinet, (L - T) / 2, wallH / 2, 0, 'freezer_wall_right'))
  group.add(box(T, wallH, W - T * 2, MAT.cabinet, -(L - T) / 2, wallH / 2, 0, 'freezer_wall_left'))
  group.add(box(L, 0.1, W, MAT.cabinet, 0, 0.05, 0, 'freezer_bottom'))

  // 2. 前后外侧整面广告贴图
  const advertisementTexture = new THREE.TextureLoader().load(advertisementUrl, (texture) => {
    const sourceAspect = texture.image.width / texture.image.height
    const sideAspect = L / wallH
    if (sourceAspect > sideAspect) {
      texture.repeat.x = sideAspect / sourceAspect
      texture.offset.x = (1 - texture.repeat.x) / 2
    } else {
      texture.repeat.y = sourceAspect / sideAspect
      texture.offset.y = (1 - texture.repeat.y) / 2
    }
  })
  advertisementTexture.colorSpace = THREE.SRGBColorSpace
  advertisementTexture.wrapS = THREE.ClampToEdgeWrapping
  advertisementTexture.wrapT = THREE.ClampToEdgeWrapping
  const advertisementMaterial = new THREE.MeshBasicMaterial({ map: advertisementTexture, toneMapped: false })

  for (const [side, name] of [
    [1, 'front'],
    [-1, 'back'],
  ]) {
    const advertisement = new THREE.Mesh(
      new THREE.PlaneGeometry(L, wallH),
      advertisementMaterial,
    )
    advertisement.name = `freezer_${name}_advertisement`
    advertisement.position.set(0, wallH / 2, side * (W / 2) + 0.01 * side)
    if (side < 0) advertisement.rotation.y = Math.PI
    advertisement.castShadow = false
    group.add(advertisement)
  }

  // 3. 顶部宽边框（香槟金）
  const rimY = H - 0.02
  group.add(box(L, 0.04, 0.06, MAT.trim, 0, rimY, (W - 0.06) / 2))
  group.add(box(L, 0.04, 0.06, MAT.trim, 0, rimY, -(W - 0.06) / 2))
  group.add(box(0.06, 0.04, W - 0.12, MAT.trim, (L - 0.06) / 2, rimY, 0))
  group.add(box(0.06, 0.04, W - 0.12, MAT.trim, -(L - 0.06) / 2, rimY, 0))

  // 滑轨
  const railZ = W / 2 - 0.065
  const railGeometry = new THREE.BoxGeometry(L - 0.12, 0.012, 0.02)
  for (const [trackY, z] of [
    [H - 0.046, railZ],
    [H - 0.046, -railZ],
    [H - 0.058, railZ],
    [H - 0.058, -railZ],
  ]) {
    const rail = new THREE.Mesh(railGeometry, MAT.rail)
    rail.position.set(0, trackY, z)
    group.add(rail)
  }

  // 4. 极光白内胆
  const linerH = H - floorY - 0.04
  const linerY = floorY + linerH / 2
  group.add(box(innerL, linerH, 0.02, MAT.liner, 0, linerY, innerW / 2 - 0.01))
  group.add(box(innerL, linerH, 0.02, MAT.liner, 0, linerY, -innerW / 2 + 0.01))
  group.add(box(0.02, linerH, innerW - 0.04, MAT.liner, innerL / 2 - 0.01, linerY, 0))
  group.add(box(0.02, linerH, innerW - 0.04, MAT.liner, -innerL / 2 + 0.01, linerY, 0))
  group.add(box(innerL - 0.04, 0.02, innerW - 0.04, MAT.liner, 0, floorY, 0, 'freezer_floor'))

  // 5. 压缩机舱
  const unitX = innerL / 2 - 0.13
  group.add(box(0.22, 0.6, innerW - 0.08, MAT.unit, unitX, floorY + 0.3, 0, 'freezer_unit'))
  const slatGeometry = new THREE.BoxGeometry(0.16, 0.012, 0.014)
  const slatSpan = innerW / 2 - 0.08
  for (let i = 0; i < 16; i++) {
    const slat = new THREE.Mesh(slatGeometry, MAT.grille)
    slat.position.set(unitX, floorY + 0.605, -slatSpan + i * ((slatSpan * 2) / 15))
    group.add(slat)
  }
  const ventGeometry = new THREE.BoxGeometry(0.012, 0.07, 0.014)
  const ventSpan = innerW / 2 - 0.1
  for (let i = 0; i < 14; i++) {
    const vent = new THREE.Mesh(ventGeometry, MAT.grille)
    vent.position.set(unitX - 0.115, floorY + 0.42, -ventSpan + i * ((ventSpan * 2) / 13))
    group.add(vent)
  }

  // 6. 网格隔断笼
  const cageH = 0.5
  const bx0 = -innerL / 2 + 0.04
  const bx1 = unitX - 0.14
  const gapX = 0.02
  const gapZ = 0.02
  const colL = (bx1 - bx0 - gapX * 2) / 3
  const rowW = (innerW - 0.08 - gapZ) / 2
  const cells = []

  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 2; row++) {
      const cx = bx0 + colL / 2 + col * (colL + gapX)
      const cz = -(rowW + gapZ) / 2 + row * (rowW + gapZ)
      const cellMaterial = new THREE.MeshStandardMaterial({
        color: 0xd4d7d9, // 亮银色，和酒红对比更干净
        roughness: 0.35,
        metalness: 0.6,
      })
      const cell = new THREE.Mesh(buildCageCellGeometry(colL, cageH, rowW), cellMaterial)
      cell.name = `freezer_cell_${col + 1}_${row + 1}`
      cell.position.set(cx, floorY + 0.01, cz)
      cell.castShadow = true
      cell.receiveShadow = true
      cell.userData.selectable = true
      cell.userData.label = `第${col + 1}列 第${row + 1}排`
      group.add(cell)
      cells.push(cell)

      // 商品摆放面（App 的 produce_layer）：笼子底板上面一点点，商品就摆在笼子里
      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(colL - 0.06, rowW - 0.06).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ visible: false }),
      )
      plate.name = 'produce_layer'
      plate.position.set(0, 0.026, 0)
      plate.userData.label = `第${col + 1}列 第${row + 1}排`
      cell.add(plate)
    }
  }
  group.userData.cells = cells

  // 7. 推拉弧形玻璃盖（两扇各占一半宽度，宽度和深度跟着柜体走）
  //    交互件统一命名 interactive_【家具名称】_【部件】，点击行为在 utils/interactive.js 里
  //    模型这边只给平移数据：startPosition / endPosition（局部坐标）+ state（'start' 起始、'end' 推开）
  const lidW = L / 2 - 0.06
  const lidD = W - 0.12
  const lidHalf = lidW / 2

  const lidL = buildLidPanel(lidW, lidD)
  lidL.name = 'interactive_freezer_horizontal_doorl'
  lidL.userData.startPosition = new THREE.Vector3(-lidHalf, H - 0.03, 0)
  lidL.userData.endPosition = new THREE.Vector3(lidHalf, H - 0.03, 0)
  lidL.userData.state = 'start'
  lidL.position.copy(lidL.userData.startPosition)
  group.add(lidL)

  const lidR = buildLidPanel(lidW, lidD)
  lidR.name = 'interactive_freezer_horizontal_doorr'
  lidR.userData.startPosition = new THREE.Vector3(lidHalf, H - 0.042, 0)
  lidR.userData.endPosition = new THREE.Vector3(-lidHalf, H - 0.042, 0)
  lidR.userData.state = 'start'
  lidR.position.copy(lidR.userData.startPosition)
  group.add(lidR)

  return group
}

export default createHorizontalFreezer