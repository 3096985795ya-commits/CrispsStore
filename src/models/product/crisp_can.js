import * as THREE from 'three'

/* ------------------------------ 尺寸 ------------------------------ */
// 真实尺寸：罐身直径 7.6cm（带盖 8cm）、总高 24cm —— 占地 0.08 × 0.08（0.01 米网格）
const CAN = {
  height: 0.24,
  radius: 0.038,
  lidOverhang: 0.002, // 盖子比罐身大 2mm：占地正好 0.08
}

/* ------------------------------ 贴图 ------------------------------ */

function loadWrapTexture() {
  const url = new URL('../../assets/img/crisps_box.png', import.meta.url).href
  const texture = new THREE.TextureLoader().load(url)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}

// 从贴图顶部裁一小块纯黄区域，给罐口顶面用
function loadPlainYellow() {
  const texture = loadWrapTexture()
  const h = 48 / 522
  texture.repeat.set(160 / 871, h)
  texture.offset.set(555 / 871, 1 - h)
  return texture
}

/* ------------------------------ 组装 ------------------------------ */

/**
 * 创建一个圆筒薯片盒模型（纸铝复合罐身 + 磨砂塑料盖 + 铝箔封口）
 * 返回 THREE.Group，name 为 'crisp_can'，底部贴地（y = 0）
 *
 * 场景侧需配置：环境光 / 平行光、RoomEnvironment 环境贴图、OrbitControls
 */
export function createCrispCan() {
  const group = new THREE.Group()
  group.name = 'crisp_can'

  const { radius: r, height: h } = CAN

  /* 1. 盒身：开口圆柱，长方形包装图环绕作为 map（底部内凹，单独做锡箔底） */
  const wrapMaterial = new THREE.MeshStandardMaterial({
    map: loadWrapTexture(),
    metalness: 0.4, // 纸铝复合的轻微金属覆膜感
    roughness: 0.4,
  })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 96, 1, true), wrapMaterial)
  body.name = 'crisp_can_body'
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  // 内壁：银色衬里（从底部往里看时可见）
  const liner = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.97, r * 0.97, h - 0.002, 96, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xc9ccd2,
      metalness: 0.9,
      roughness: 0.35,
      side: THREE.BackSide, // 只渲染朝内的面
    }),
  )
  liner.name = 'crisp_can_liner'
  group.add(liner)

  // 罐口顶面：纯黄圆片（封在锡纸下方）
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(r * 0.99, 96),
    new THREE.MeshStandardMaterial({
      map: loadPlainYellow(),
      metalness: 0.2,
      roughness: 0.5,
    }),
  )
  top.name = 'crisp_can_top'
  top.rotation.x = -Math.PI / 2
  top.position.y = h / 2 - 0.0002
  group.add(top)

  /* 1b. 罐底：银色锡箔圆片，向盒身内凹一点点 */
  const bottom = new THREE.Mesh(
    new THREE.CircleGeometry(r * 0.97, 96),
    new THREE.MeshStandardMaterial({
      color: 0xd8dade, // 银色锡箔
      metalness: 1.0,
      roughness: 0.18,
      side: THREE.DoubleSide,
    }),
  )
  bottom.name = 'crisp_can_bottom'
  bottom.rotation.x = Math.PI / 2 // 法线朝下
  bottom.position.y = -h / 2 + 0.009 // 往盒身里凹进约 9mm
  group.add(bottom)

  // 罐底卷边：一圈金属滚边，托出内凹的底
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(r - 0.0012, 0.0018, 24, 96),
    new THREE.MeshStandardMaterial({
      color: 0xb8bcc2,
      metalness: 0.95,
      roughness: 0.25,
    }),
  )
  rim.name = 'crisp_can_bottom_rim'
  rim.rotation.x = Math.PI / 2
  rim.position.y = -h / 2 + 0.0018
  rim.castShadow = true
  group.add(rim)

  /* 2. 封口锡纸：盖子和盒身之间的极薄圆柱，铝箔反光 */
  const foil = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.985, r * 0.985, 0.0012, 96),
    new THREE.MeshStandardMaterial({
      color: 0xf2f4f6,
      metalness: 1.0,
      roughness: 0.1,
    }),
  )
  foil.name = 'crisp_can_foil'
  foil.position.y = h / 2 + 0.0006
  foil.castShadow = true
  group.add(foil)

  /* 3. 盖子：稍大一点的矮圆柱，半透明磨砂塑料 */
  const lidHeight = 0.008
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(r + CAN.lidOverhang, r + CAN.lidOverhang, lidHeight, 96),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transmission: 0.8, // 半透明
      roughness: 0.3, //    磨砂
      clearcoat: 1, //      表面清漆高光
      clearcoatRoughness: 0.15,
      thickness: 0.006, //   折射体积厚度（随盖高同步减薄）
      ior: 1.45,
      metalness: 0,
    }),
  )
  lid.name = 'crisp_can_lid'
  // 盖子下沿压住罐口，锡纸透过磨砂盖隐约可见
  lid.position.y = h / 2 + lidHeight / 2 - 0.003 // 下沿压住罐口 3mm，避免矮盖被罐身吃掉一点
  lid.castShadow = true
  group.add(lid)

  // 底部贴地
  group.position.y = h / 2
  group.rotateY( Math.PI / 4.5 ) // 90° 的倍数：包围盒保持贴紧
  return group
}

export default createCrispCan

export const name = "罐装薯片"