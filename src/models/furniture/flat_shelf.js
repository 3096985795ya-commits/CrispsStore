import * as THREE from 'three'
import woodTextureUrl from '../../assets/img/wood.webp'

/** 模型名称（Home 的面板直接用它显示） */
export const name = '层板货架'

/* ------------------------------ 尺寸 ------------------------------ */
const S = {
  width: 1.5, depth: 0.5, height: 2.0,   // 占地 1.5 × 0.5（0.5 米网格），高 2 米
  postThickness: 0.04, boardThickness: 0.03, levels: 5, 
}

/* ------------------------------ 材质 ------------------------------ */
const woodTexture = new THREE.TextureLoader().load(woodTextureUrl)
woodTexture.colorSpace = THREE.SRGBColorSpace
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
export function createFlatShelf() {
  const group = new THREE.Group()
  group.name = 'flat_shelf'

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

  // 2. 顶部围栏
  const railH = PT 
  const railY = H - railH / 2
  const railT = PT 
  group.add(box(W, railH, railT, MAT.metal, 0, railY, D / 2 - railT / 2, 'top_rail_front'))
  group.add(box(W, railH, railT, MAT.metal, 0, railY, -D / 2 + railT / 2, 'top_rail_back'))
  group.add(box(railT, railH, D - railT * 2, MAT.metal, W / 2 - railT / 2, railY, 0, 'top_rail_right'))
  group.add(box(railT, railH, D - railT * 2, MAT.metal, -W / 2 + railT / 2, railY, 0, 'top_rail_left'))

  // 3. 层板
  const boardW = innerW + railT * 1.8
  const boardD = innerD
  const startY = 0.05 
  const endY = H - railH - BT 
  const gapY = (endY - startY) / (levels - 1)
  
  const boardMeshes = [] 

  for (let i = 0; i < levels; i++) {
    let y = startY + i * gapY
    if(i == levels - 1) y += railT * 2

    const boardGroup = new THREE.Group()
    boardGroup.position.set(0, y, 0)

    // 💡 每一层独立材质以便高亮
    const layerWoodMat = MAT.wood.clone()

    const board = box(boardW, BT, boardD, layerWoodMat, 0, 0, 0, 'produce_layer')
    board.userData.isBoard = true
    board.userData.label = `第 ${i + 1} 层`
    // 整组最后会 rotateY(π) 面朝 -Z；层板本身是方块，转 180° 看不出来，
    // 但摆在它上面的商品会跟着转 —— 转回来商品朝向才和缩略图一致
    board.rotation.y = Math.PI
    boardMeshes.push(board)
    boardGroup.add(board)

    const backPanelH = 0.15 
    const backPanel = box(boardW, backPanelH, 0.02, layerWoodMat, 0, BT / 2 + backPanelH / 2, -boardD / 2 + 0.01, `shelf_back_${i}`)
    backPanel.userData.isBoard = true
    backPanel.userData.label = `第 ${i + 1} 层`
    
    if(i != levels - 1){
        boardMeshes.push(backPanel)
        boardGroup.add(backPanel)
    }

    group.add(boardGroup)
  }

  group.userData.boards = boardMeshes
  group.rotateY(Math.PI)
  return group
}

export default createFlatShelf