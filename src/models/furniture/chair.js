
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** 模型名称（Home 的面板直接用它显示） */
export const name = '椅子'

/* ------------------------------ 尺寸 ------------------------------ */
// 1 单位 = 1 米；占地 0.5 × 0.5（0.5 米网格），座高 0.44、总高 0.88
const S = {
  width: 0.44,
  depth: 0.505,
  seatH: 0.44,
  backH: 0.46,

  seatT: 0.045,
  legR: 0.022,
  railR: 0.016,
  backT: 0.035,
  splay: 0.008, // 腿向外擞出去的量（占地正好撑到 0.5）
  rearSplay: 0.055, // 后腿往后擞出去的量
}

/* ------------------------------ 材质 ------------------------------ */
const MAT = {
  wood: new THREE.MeshStandardMaterial({
    color: 0x92502b,
    roughness: 0.76,
    metalness: 0.01,
  }),

  woodLight: new THREE.MeshStandardMaterial({
    color: 0xa9673d,
    roughness: 0.8,
    metalness: 0.01,
  }),

  edge: new THREE.MeshStandardMaterial({
    color: 0x794022,
    roughness: 0.82,
  }),
}

/* ------------------------------ 工具函数 ------------------------------ */

// 普通方块
function box(w, h, d, material, x, y, z, name) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    material
  )

  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true

  if (name) mesh.name = name

  return mesh
}

// 圆角坐板
function roundedBox(w, h, d, radius, material) {
  const shape = new THREE.Shape()

  const x = -w / 2
  const y = -h / 2

  shape.moveTo(x + radius, y)
  shape.lineTo(x + w - radius, y)
  shape.quadraticCurveTo(x + w, y, x + w, y + radius)
  shape.lineTo(x + w, y + h - radius)
  shape.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  shape.lineTo(x + radius, y + h)
  shape.quadraticCurveTo(x, y + h, x, y + h - radius)
  shape.lineTo(x, y + radius)
  shape.quadraticCurveTo(x, y, x + radius, y)

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.004,
    bevelThickness: 0.003,
    curveSegments: 10,
  })

  geometry.translate(0, 0, -d / 2)

  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true

  return mesh
}

// 弯曲木条：用于椅腿、横梁和连接杆
function curvedBeam(points, radius, material, name) {
  const curve = new THREE.CatmullRomCurve3(
    points.map(p => new THREE.Vector3(p[0], p[1], p[2])),
    false,
    'centripetal'
  )

  const geometry = new THREE.TubeGeometry(
    curve,
    32,
    radius,
    12,
    false
  )

  const mesh = new THREE.Mesh(geometry, material)

  mesh.castShadow = true
  mesh.receiveShadow = true

  if (name) mesh.name = name

  return mesh
}

// 两点之间的直木条
function straightBeam(start, end, radius, material, name) {
  const a = new THREE.Vector3(...start)
  const b = new THREE.Vector3(...end)

  const direction = new THREE.Vector3().subVectors(b, a)
  const length = direction.length()

  const geometry = new THREE.CylinderGeometry(
    radius,
    radius,
    length,
    12
  )

  const mesh = new THREE.Mesh(geometry, material)

  mesh.position.copy(a).add(b).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  )

  mesh.castShadow = true
  mesh.receiveShadow = true

  if (name) mesh.name = name

  return mesh
}

// 椅背上部：一整块顶部呈圆拱形的实心木板
function createArchedBack(width, height, thickness, material) {
  const shape = new THREE.Shape()

  const halfW = width / 2

  // 左下角
  shape.moveTo(-halfW, 0)

  // 右下角
  shape.lineTo(halfW, 0)

  // 右侧边
  shape.lineTo(halfW, height - 0.075)

  // 顶部圆拱
  shape.bezierCurveTo(
    halfW * 0.92, height + 0.015,
    -halfW * 0.92, height + 0.015,
    -halfW, height - 0.075
  )

  shape.closePath()

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.003,
    bevelThickness: 0.002,
    curveSegments: 24,
  })

  const mesh = new THREE.Mesh(geometry, material)

  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.name = 'arched_back_panel'

  return mesh
}

/* ------------------------------ 组装 ------------------------------ */

export function createChair() {
  const group = new THREE.Group()
  group.name = 'wooden_chair'

  const {
    width: W,
    depth: D,
    seatH,
    backH,
    seatT,
    legR,
    railR,
    backT,
    splay,
    rearSplay,
  } = S

  const halfW = W / 2

  // 前后腿的中心位置
  const frontZ = -D / 2 + 0.075
  const backZ = D / 2 - 0.075

  const seatY = seatH - seatT / 2

  // 后腿中心位置
  const rearX = halfW - 0.055

  // 后腿顶部
  const backTopY = seatH + backH

  /* ------------------------------ 1. 坐板 ------------------------------ */

  const seat = roundedBox(
    W,
    seatT,
    D - 0.025,
    0.012,
    MAT.woodLight
  )

  seat.position.set(0, seatY, 0)
  seat.name = 'chair_seat'

  group.add(seat)

  /* ------------------------------ 2. 前腿 ------------------------------ */

  // 前腿从坐板底部向地面延伸
  // 底部向外撇，靠近坐板时向内收
  for (const side of [-1, 1]) {
    const x = side * halfW

    group.add(
      curvedBeam(
        [
          [side * (halfW + splay), 0.015, frontZ - splay],
          [side * (halfW + splay - 0.007), 0.12, frontZ - 0.015],
          [side * (halfW - 0.015), 0.27, frontZ + 0.005],
          [x - side * 0.025, seatH - 0.025, frontZ + 0.015],
        ],
        legR,
        MAT.wood,
        side < 0 ? 'front_leg_l' : 'front_leg_r'
      )
    )
  }

  /* ------------------------------ 3. 后腿及靠背支撑柱 ------------------------------ */

  // 后腿与椅背立柱采用连续曲线
  // 不再将椅背和后腿分成互不连接的零件
  for (const side of [-1, 1]) {
    const x = side * rearX

    group.add(
      curvedBeam(
        [
          // 落地位置：向后外撇
          [x + side * 0.018, 0.015, backZ + rearSplay],
          // 小腿段
          [x + side * 0.012, 0.13, backZ + 0.035],

          // 中间弯曲位置
          [x, 0.27, backZ + 0.005],

          // 坐板附近
          [x, seatH, backZ],

          // 椅背下方
          [x, seatH + 0.18, backZ + 0.015],

          // 椅背上方
        //   [x, seatH + 0.34, backZ + 0.045],

          // 顶端
          [x, backTopY - 0.22, backZ + 0.035],
        ],
        legR * 1.12,
        MAT.wood,
        side < 0 ? 'rear_post_l' : 'rear_post_r'
      )
    )
  }

  /* ------------------------------ 4. 椅背上部拱形实心板 ------------------------------ */

  // 椅背面板宽度严格控制在两根后立柱之间
  // 两侧留出一定嵌入量，避免面板超出立柱
  const panelW = W - 0.19 + 0.19

  // 面板底部高度
  const panelBottomY = seatH + 0.235

  // 面板高度
  const panelH = backH - 0.245

  const backPanel = createArchedBack(
    panelW,
    panelH,
    backT + 0.014,
    MAT.woodLight
  )

  // 椅背面板放置在两根后立柱之间
  backPanel.position.set(
    0,
    panelBottomY,
    backZ + 0.005
  )

  // 轻微后仰，与后腿支撑方向一致
  backPanel.rotation.x = -0.08

  group.add(backPanel)

  /* ------------------------------ 5. 椅背下部横向连接杆 ------------------------------ */

  // 面板下方保留矩形镂空
  // 横梁连接左右两根后立柱
  const lowerRailY = seatH + 0.115

  group.add(
    straightBeam(
      [-rearX + 0.008, lowerRailY, backZ + 0.025],
      [rearX - 0.008, lowerRailY, backZ + 0.025],
      railR * 1.15,
      MAT.woodLight,
      'back_lower_rail'
    )
  )

  // 面板下沿的连接支撑
  // 与拱形面板底部相接
  group.add(
    straightBeam(
      [-rearX + 0.008, panelBottomY + 0.005, backZ + 0.015],
      [rearX - 0.008, panelBottomY + 0.005, backZ + 0.015],
      railR,
      MAT.wood,
      'back_panel_support'
    )
  )

  /* ------------------------------ 6. 坐板底部框架 ------------------------------ */

  // 前横梁
  group.add(
    straightBeam(
      [-halfW + 0.025, seatH - 0.045, frontZ + 0.025],
      [halfW - 0.025, seatH - 0.045, frontZ + 0.025],
      railR,
      MAT.wood,
      'front_apron'
    )
  )

  // 后横梁
  group.add(
    straightBeam(
      [-rearX, seatH - 0.045, backZ],
      [rearX, seatH - 0.045, backZ],
      railR,
      MAT.wood,
      'rear_apron'
    )
  )

  // 左右侧横梁
  for (const side of [-1, 1]) {
    group.add(
      curvedBeam(
        [
          [side * (halfW - 0.015), seatH - 0.045, frontZ + 0.02],
          [side * (halfW - 0.025), seatH - 0.045, 0],
          [side * rearX, seatH - 0.045, backZ],
        ],
        railR,
        MAT.wood,
        side < 0 ? 'seat_side_l' : 'seat_side_r'
      )
    )
  }

  /* ------------------------------ 7. 腿部侧向连接 ------------------------------ */

  // 左右两侧的弧形连接杆
  // 两端分别嵌入前腿和后腿，避免悬空
  for (const side of [-1, 1]) {
    const x = side * (halfW - 0.015 + 0.015)

    group.add(
      curvedBeam(
        [
          [x, 0.19, frontZ + 0.025 - 0.03],
          [x, 0.175, frontZ + 0.12],
          [x, 0.17, 0],
          [x - ( 0.03 * side), 0.19, backZ - 0.015 + 0.015],
        ],
        railR,
        MAT.woodLight,
        side < 0 ? 'side_stretcher_l' : 'side_stretcher_r'
      )
    )
  }

  /* ------------------------------ 8. 前腿横向连接 ------------------------------ */

  group.add(
    straightBeam(
      [-halfW, 0.17, frontZ - 0.003],
      [halfW, 0.17, frontZ - 0.003],
      railR,
      MAT.wood,
      'front_stretcher'
    )
  )

  // 占地对齐 0.5 米网格：真椅子 0.5 × 0.5
  return group
}

export default createChair
