import * as THREE from 'three'
import woodTextureUrl from '../../assets/img/wood.webp'

/** 模型名称（Home 的面板直接用它显示） */
export const name = '木质货架'

/* ------------------------------ 尺寸 ------------------------------ */
const S = {
  width: 1.5,          // 宽度 1.5m（0.5 米网格）
  depth: 0.5,          // 深度 0.5m（0.5 米网格）
  height: 2.0,         // 高度 2.0m
  postThickness: 0.04, // 立柱粗细
  boardThickness: 0.03, // 木板厚度
  levels: 5,           // 总层数
}

/* ------------------------------ 材质 ------------------------------ */
const woodTexture = new THREE.TextureLoader().load(woodTextureUrl)
woodTexture.colorSpace = THREE.SRGBColorSpace
// 💡 同步了你平层架里非常完美的平铺设置
woodTexture.wrapS = THREE.RepeatWrapping
woodTexture.wrapT = THREE.RepeatWrapping
woodTexture.repeat.set(2, 1)

const MAT = {
  wood: new THREE.MeshStandardMaterial({
    color: 0x8b6b4a,        // 💡 用更深的胡桃木色/深橡木色
    map: woodTexture,
    roughness: 0.9,         
    metalness: 0.0,
    envMapIntensity: 0.1,   // 保持极低
  }),
  // 💡 升级版白色金属烤漆材质
  metal: new THREE.MeshStandardMaterial({ 
    color: 0xdcdcdc,       // 💡 别用纯白，用浅灰白，这样高光才有对比空间
    roughness: 0.25,       // 💡 更光滑，高光更锐利
    metalness: 0.7,        // 💡 提高金属度，让它强烈反射环境
    envMapIntensity: 1.2,  // 💡 稍微增强一点环境反射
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

/* ------------------------------ 组装 ------------------------------ */
export function createWoodenShelf() {
  const group = new THREE.Group()
  group.name = 'wooden_shelf'

  const { width: W, depth: D, height: H, postThickness: PT, boardThickness: BT, levels } = S
  const innerW = W - PT * 2
  const innerD = D - PT * 2

  // 1. 四角立柱
  const postH = H
  const postY = H / 2
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(box(PT, postH, PT, MAT.metal, sx * (W - PT) / 2, postY, sz * (D - PT) / 2, 'shelf_post'))
    }
  }

  // 2. 顶部外框加强梁
  const railT = 0.03
  const railY = H - railT / 2
  group.add(box(W, railT, railT, MAT.metal, 0, railY, D / 2 - railT / 2, 'rail_front'))
  group.add(box(W, railT, railT, MAT.metal, 0, railY, -D / 2 + railT / 2, 'rail_back'))
  group.add(box(railT, railT, D - railT * 2, MAT.metal, W / 2 - railT / 2, railY, 0, 'rail_right'))
  group.add(box(railT, railT, D - railT * 2, MAT.metal, -W / 2 + railT / 2, railY, 0, 'rail_left'))

  // 3. 生成层板
  const boardW = innerW + PT * 1.8
  let boardD = innerD

  const startY = 0.05
  const gapY = (H - 0.15 - startY) / (levels - 1)
  const angle = 15 * (Math.PI / 180) // 倾斜角度：前低后高

  const boardMeshes = []

  for (let i = 0; i < levels; i++) {
    const isBottom = i === 0
    const isTop = i === levels - 1
    const isFlat = isBottom || isTop

    const boardGroup = new THREE.Group()

    let y
    if (isTop) {
      y = H 
      boardD += railT * 2
    } else {
      y = startY + i * gapY
    }

    boardGroup.position.set(0, y, 0)

    if (!isFlat) {
      boardGroup.rotation.x = angle
    }

    // 💡 克隆材质，保证单层高亮互不影响
    const layerWoodMat = MAT.wood.clone()

    const board = box(boardW, BT, boardD, layerWoodMat, 0, 0, 0, `shelf_board_${i}`)
    board.userData.isBoard = true
    board.userData.label = `置物板 - 第 ${i + 1} 层`
    boardMeshes.push(board)
    boardGroup.add(board)

    // 商品摆放面（App 的 produce_layer）：层板上面一点。
    // 斜层板上把它转回来保持水平，商品才能站直
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW - 0.03, boardD - 0.08).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    plate.name = 'produce_layer'
    plate.position.y = BT / 2 + 0.004
    plate.rotation.x = isFlat ? 0 : -angle
    plate.userData.label = `第 ${i + 1} 层`
    board.add(plate)

    // 中间倾斜层的前端挡边
    if (!isFlat) {
      const lip = box(boardW, 0.04, 0.02, layerWoodMat, 0, BT / 2 + 0.02, boardD / 2 - 0.01, `shelf_lip_${i}`)
      lip.userData.isBoard = true
      lip.userData.label = `置物板 - 第 ${i + 1} 层`
      boardMeshes.push(lip)
      boardGroup.add(lip)

      boardGroup.position.y += Math.sin(angle) * (boardD / 2)
    }

    group.add(boardGroup)
  }

  group.userData.boards = boardMeshes
  group.rotateY(Math.PI)
  return group
}

export default createWoodenShelf