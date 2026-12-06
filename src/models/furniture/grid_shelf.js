import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** 模型名称（Home 的面板直接用它显示） */
export const name = '网格货架'

/* ------------------------------ 尺寸 ------------------------------ */
const S = {
  width: 1.5, depth: 0.5, height: 1.4,   // 占地 1.5 × 0.5（0.5 米网格），高 1.4 米
  postThickness: 0.025, levels: 4,
}

/* ------------------------------ 材质 ------------------------------ */
const MAT = {
  metal: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.4 }),
  foot: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 })
}

function box(w, h, d, material, x, y, z, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  if (name) mesh.name = name
  return mesh
}

function buildGridLevel(width, depth, height) {
  const parts = []
  const add = (w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d)
    g.translate(x, y, z)
    parts.push(g)
  }

  const wireT = 0.004 
  const rodT = 0.008  
  
  add(width, rodT, rodT, 0, 0, depth / 2)
  add(width, rodT, rodT, 0, 0, -depth / 2)
  add(rodT, rodT, depth, -width / 2, 0, 0)
  add(rodT, rodT, depth, width / 2, 0, 0)
  
  add(width, rodT, rodT, 0, height, depth / 2) 
  add(rodT, height, rodT, -width / 2, height / 2, depth / 2) 
  add(rodT, height, rodT, width / 2, height / 2, depth / 2) 

  add(width, rodT, rodT, 0, height, -depth / 2) 
  add(rodT, height, rodT, -width / 2, height / 2, -depth / 2) 
  add(rodT, height, rodT, width / 2, height / 2, -depth / 2) 

  const numX = 18 
  for (let i = 1; i < numX; i++) {
    const x = -width / 2 + (i * width) / numX
    add(wireT, wireT, depth, x, 0, 0)
    add(wireT, height, wireT, x, height / 2, depth / 2)
    add(wireT, height, wireT, x, height / 2, -depth / 2)
  }

  const numZ = 5 
  for (let i = 1; i < numZ; i++) {
    const z = -depth / 2 + (i * depth) / numZ
    add(width, wireT, wireT, 0, 0.002, z) 
  }

  const merged = mergeGeometries(parts)
  parts.forEach(g => g.dispose())
  return merged
}

export function createGridShelf() {
  const group = new THREE.Group()
  group.name = 'grid_shelf'

  const { width: W, depth: D, height: H, postThickness: PT, levels } = S
  const innerW = W - PT * 2
  const innerD = D - PT * 2

  const postH = H + 0.01
  const postY = postH / 2
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(box(PT, postH, PT, MAT.metal, sx * (W - PT) / 2, postY, sz * (D - PT) / 2, 'shelf_post'))
      group.add(box(PT, 0.015, PT, MAT.foot, sx * (W - PT) / 2, 0.0075, sz * (D - PT) / 2, 'shelf_foot'))
    }
  }

  for (const sx of [-1, 1]) {
    const x = sx * (W - PT) / 2
    const archGeo = new THREE.CylinderGeometry(PT/2, PT/2, D - PT, 16)
    archGeo.rotateX(Math.PI / 2)
    const topBar = new THREE.Mesh(archGeo, MAT.metal)
    topBar.position.set(x, postH, 0)
    group.add(topBar)

    for (const sz of [-1, 1]) {
      // 四角圆球收在柱子截面以内：包围盒正好等于 W × D（占地不会多出几毫米）
      const corner = new THREE.Mesh(new THREE.SphereGeometry(PT/2, 16, 16), MAT.metal)
      corner.position.set(x, postH, sz * (D - PT) / 2)
      group.add(corner)
    }
  }

  const startY = 0.05
  const gapY = (H - 0.2 - startY) / (levels - 1)
  const boardMeshes = []
  // 网格层比立柱略窄一点：边上网线（rodT）不会把包围盒撑出 W × D
  const gridW = W - 0.012
  const gridD = D - 0.012

  for (let i = 0; i < levels; i++) {
    const y = startY + i * gapY

    const layerMetalMat = MAT.metal.clone()
    const gridGeo = buildGridLevel(gridW, gridD, 0.06)
    const gridMesh = new THREE.Mesh(gridGeo, layerMetalMat)
    gridMesh.userData.isGridShelfBoard = true
    gridMesh.userData.unselectedColor = layerMetalMat.color.getHex()
    
    const levelGroup = new THREE.Group()
    levelGroup.position.set(0, y, 0)
    levelGroup.add(gridMesh)

    // 💡 这片隐形网篮就是商品摆放面（App 的 produce_layer）：
    // 商品摆在网篮底上，和铁网同一套高亮逻辑
    const hitPlaneGeo = new THREE.PlaneGeometry(gridW, gridD)
    hitPlaneGeo.rotateX(-Math.PI / 2)
    hitPlaneGeo.translate(0, 0.012, 0)
    const hitPlaneMat = new THREE.MeshBasicMaterial({ visible: false })
    const hitPlane = new THREE.Mesh(hitPlaneGeo, hitPlaneMat)

    hitPlane.name = 'produce_layer'
    hitPlane.userData.selectable = true
    hitPlane.userData.cellRef = gridMesh // 类似冰柜的映射
    hitPlane.userData.label = `第 ${i + 1} 层`
    
    levelGroup.add(hitPlane)
    boardMeshes.push(levelGroup)
    group.add(levelGroup)
  }

  group.userData.boards = boardMeshes
  return group
}

export default createGridShelf