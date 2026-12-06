/**
 * 瓶装可乐（程序化模型）—— 大瓶 1.25 L
 * 真实规格：高 30~33 cm、⌀9~10 cm，占地 0.09 × 0.09 米（0.01 网格）
 *
 * 几何按「设计单位」画（瓶高 ≈ 2.38、瓶身半径 ≈ 0.34），最后按实测的设计包围盒
 * 等比缩到 DIAMETER：高度由同一比例带出来（≈ 31 cm），落在上面的真实区间里。
 * 层板网格是 0.01 米，所以占地直径必须精确到 0.01。
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** 模型名称（Home 的面板直接用它显示） */
export const name = '瓶装可乐'

/** 占地直径（米，0.01 的倍数） */
const DIAMETER = 0.09

const LABEL = {
  radius: 0.312,
  height: 0.48,
  centerY: 1.39,
}

const PROFILE = [
  [0.0, 0.12], [0.06, 0.115], [0.12, 0.09], [0.18, 0.05], [0.24, 0.015], [0.28, 0.0], [0.3, 0.0],
  [0.315, 0.03], [0.325, 0.08], [0.332, 0.14], [0.334, 0.22], [0.332, 0.3], [0.33, 0.34], [0.338, 0.36],
  [0.33, 0.38], [0.328, 0.44], [0.312, 0.55], [0.288, 0.72], [0.272, 0.88], [0.278, 1.02], [0.295, 1.12],
  [0.305, 1.2], [0.308, 1.4], [0.305, 1.63], [0.29, 1.75], [0.25, 1.88], [0.19, 1.99], [0.145, 2.07],
  [0.135, 2.12], [0.135, 2.2], [0.142, 2.22], [0.135, 2.23],
]

function radiusAt(y) {
  for (let i = 1; i < PROFILE.length; i++) {
    const [x1, y1] = PROFILE[i - 1]
    const [x2, y2] = PROFILE[i]
    if (y2 > y1 && y >= y1 && y <= y2) {
      const t = (y - y1) / (y2 - y1)
      return x1 + (x2 - x1) * t
    }
  }
  return PROFILE[PROFILE.length - 1][0]
}

/** 瓶身细节：底部四个握瓶凹瓣 + 中段细微竖纹（都按设计单位） */
function addBottleDetails(geometry) {
  const position = geometry.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i)
    const r = Math.hypot(v.x, v.z)
    if (r < 1e-5) continue
    const theta = Math.atan2(v.x, v.z)

    let scale = 1
    if (v.y < 0.4) {
      const c = Math.cos(theta * 4) // 四个瓣：上下左右对称，包围盒在 X / Z 上一致
      const lobe = Math.pow(0.5 + 0.5 * c, 0.6)
      const valley = Math.pow(0.5 - 0.5 * c, 3)
      const fall = 0.5 + 0.5 * Math.cos(Math.PI * Math.min(v.y / 0.4, 1))
      const radial = THREE.MathUtils.smoothstep(r, 0.1, 0.26)
      scale += (0.045 * lobe - 0.09 * valley) * fall * radial
      v.y += 0.16 * valley * fall * radial
    }
    if (v.y > 0.55 && v.y < 1.08) {
      const band = Math.sin(((v.y - 0.55) / 0.53) * Math.PI)
      scale += 0.004 * Math.sin(theta * 18) * Math.sin(v.y * 28) * band
    }
    position.setXYZ(i, v.x * scale, v.y, v.z * scale)
  }
  geometry.computeVertexNormals()
}

function loadLabelTexture() {
  const url = new URL('../../assets/img/coca.webp', import.meta.url).href
  const texture = new THREE.TextureLoader().load(url)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  texture.wrapS = THREE.RepeatWrapping
  texture.repeat.set(2, 1)
  return texture
}

export function createCocaBottle() {
  const group = new THREE.Group()
  group.name = 'coca_bottle'

  const WALL = 0.018
  const bottleGeometry = new THREE.LatheGeometry(
    PROFILE.map(([x, y]) => new THREE.Vector2(x, y)),
    128,
  )
  addBottleDetails(bottleGeometry)

  // 💡 外壳：百分百物理纯透射，不掺杂任何颜色
  const bottleMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.05,
    ior: 1.5,
    transmission: 1.0, // 满透射，像纯水一样
    thickness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 1,
    side: THREE.FrontSide,
    depthWrite: false,
  })

  const bottle = new THREE.Mesh(bottleGeometry, bottleMaterial)
  bottle.name = 'coca_bottle_body'
  bottle.castShadow = false
  group.add(bottle)

  const innerGeometry = bottleGeometry.clone()
  {
    const pos = innerGeometry.attributes.position
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const r = Math.hypot(v.x, v.z)
      if (r > 1e-5) {
        const k = Math.max(r - WALL, 0.001) / r
        v.x *= k
        v.z *= k
      }
      if (v.y < 0.2 && r < 0.26) v.y += WALL * (1 - r / 0.26)
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    innerGeometry.computeVertexNormals()
  }
  const innerMaterial = bottleMaterial.clone()
  innerMaterial.side = THREE.BackSide
  const inner = new THREE.Mesh(innerGeometry, innerMaterial)
  inner.name = 'coca_bottle_inner'
  inner.castShadow = false
  group.add(inner)

  // 液体
  const GAP = WALL + 0.006
  const liquidPoints = [
    new THREE.Vector2(0, 0.145),
    new THREE.Vector2(0.06, 0.14),
    new THREE.Vector2(0.12, 0.115),
    new THREE.Vector2(0.18, 0.075),
    new THREE.Vector2(0.24, 0.04),
    new THREE.Vector2(0.275, 0.028),
  ]

  for (let y = 0.05; y <= 1.95; y += 0.05) {
    liquidPoints.push(new THREE.Vector2(Math.max(radiusAt(y) - GAP, 0.02), y))
  }
  liquidPoints.push(new THREE.Vector2(radiusAt(2.0) - GAP, 2.0))
  liquidPoints.push(new THREE.Vector2(0, 2.0))

  const liquidGeometry = new THREE.LatheGeometry(liquidPoints, 128)
  addBottleDetails(liquidGeometry)

  // 💡 液体材质：深红褐色，柔和高光
  const liquid = new THREE.Mesh(
    liquidGeometry,
    new THREE.MeshPhysicalMaterial({
      color: 0x2e0a03, // 深红褐色，暗光下呈现质感，亮光下透红
      roughness: 0.2,
      metalness: 0.0,
      clearcoat: 0.8,
      clearcoatRoughness: 0.1,
      transparent: false,
    }),
  )
  liquid.name = 'coca_bottle_liquid'
  liquid.castShadow = true
  group.add(liquid)

  // 标签
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(LABEL.radius, LABEL.radius, LABEL.height, 96, 1, true),
    new THREE.MeshStandardMaterial({
      map: loadLabelTexture(),
      roughness: 0.6,
      metalness: 0.1,
    }),
  )
  label.name = 'coca_bottle_label'
  label.position.y = LABEL.centerY
  label.castShadow = true
  group.add(label)

  // 瓶盖
  const capMaterial = new THREE.MeshStandardMaterial({
    color: 0xd0021b,
    roughness: 0.4,
    metalness: 0.1,
  })

  const cap = new THREE.Group()
  cap.name = 'coca_bottle_cap'

  const capBody = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.152, 0.16, 64), capMaterial)
  capBody.position.y = 2.3
  capBody.castShadow = true
  cap.add(capBody)

  const ridgeGeometry = new THREE.CylinderGeometry(0.006, 0.006, 0.13, 8)
  const ridgeCount = 60
  // 60 根竖棱合成一个网格：层板上会铺很多瓶，这里省下 59 个 draw call
  const ridgeParts = []
  for (let i = 0; i < ridgeCount; i++) {
    const a = (i / ridgeCount) * Math.PI * 2
    const g = ridgeGeometry.clone()
    g.translate(Math.sin(a) * 0.152, 2.3, Math.cos(a) * 0.152)
    ridgeParts.push(g)
  }
  const ridges = new THREE.Mesh(mergeGeometries(ridgeParts), capMaterial)
  ridges.name = 'coca_bottle_cap_ridges'
  ridgeParts.forEach((g) => g.dispose())
  ridgeGeometry.dispose()
  cap.add(ridges)

  const tamper = new THREE.Mesh(new THREE.CylinderGeometry(0.154, 0.15, 0.03, 64), capMaterial)
  tamper.position.y = 2.205
  cap.add(tamper)

  group.add(cap)

  // 设计单位 → 米：按实测的设计包围盒等比缩放，占地直径正好 = DIAMETER
  // （转 90° 而不是任意角度：任意的 rotateY 会把 AABB 撑大 40%，占地就不准了）
  group.updateMatrixWorld(true)
  const design = new THREE.Box3().setFromObject(group)
  const designDia = Math.max(design.max.x - design.min.x, design.max.z - design.min.z)
  const k = designDia > 1e-6 ? DIAMETER / designDia : 1
  group.scale.setScalar(k)
  group.rotateY(-Math.PI / 3)
  return group
}

export default createCocaBottle
