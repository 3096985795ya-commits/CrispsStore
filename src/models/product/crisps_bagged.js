import * as THREE from 'three'

/* ------------------------------ 尺寸 ------------------------------ */
// 真实尺寸：宽 24cm × 高 31.6cm × 厚 10cm（大包装薯片），
// 占地 0.24 × 0.10（0.01 米网格）
// 贴图 441 x 581（宽高比 ≈ 0.759），袋身宽高按贴图比例取值，保证正面不拉伸
const BAG = {
  width: 0.24,
  height: 0.24 / (441 / 581), // ≈ 0.316
  depth: 0.1, // 充气后中间最大厚度
}

const SEAL_START = 0.86 // |y| 超过 86% 进入封口区
const SEAL_FULL = 0.97 // 97% 处完全压平
const SERRATION_TEETH = 26 // 封口锯齿数量（直接做在袋身几何体上）
const SERRATION_AMP = 0.003
const WRINKLE_AMP = 0.003 // 塑料膜褶皱深度（只往袋内凹，不撑大厚度）
const CRIMP_AMP = 0.001 // 封口压纹深度
const ROUNDNESS = 2.6 // 横截面超椭圆指数：2=椭圆，越大越接近圆角矩形
const SEGS = { w: 48, h: 72, d: 24 } // 细分段数

/* ------------------------------ 贴图 ------------------------------ */

function loadTexture(file) {
  const url = new URL(`../../assets/img/${file}`, import.meta.url).href
  const texture = new THREE.TextureLoader().load(url)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/* ------------------------------ 侧边过渡贴图 ------------------------------ */

/**
 * 抽取正面贴图右边缘、背面贴图左边缘的真实像素列，
 * 拼成一张小贴图：左端 = 正面边缘色、右端 = 背面边缘色，中间平滑渐变。
 * 侧面用它做 map，与正/反面交界处颜色完全连续，没有硬线。
 */
function buildEdgeCanvas(frontImg, backImg) {
  const w = 64
  const h = 581
  const blend0 = 20
  const blend1 = 44

  // 用 1px 宽画布采样两张图的边缘列
  const probe = document.createElement('canvas')
  probe.width = 1
  probe.height = h
  const pctx = probe.getContext('2d', { willReadFrequently: true })
  pctx.drawImage(frontImg, frontImg.width - 1, 0, 1, frontImg.height, 0, 0, 1, h)
  const f = pctx.getImageData(0, 0, 1, h).data
  pctx.clearRect(0, 0, 1, h)
  pctx.drawImage(backImg, 0, 0, 1, backImg.height, 0, 0, 1, h)
  const b = pctx.getImageData(0, 0, 1, h).data

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const out = ctx.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    const row = y * 4
    for (let x = 0; x < w; x++) {
      const k = smoothstep(blend0, blend1, x)
      const o = (y * w + x) * 4
      out.data[o] = f[row] * (1 - k) + b[row] * k
      out.data[o + 1] = f[row + 1] * (1 - k) + b[row + 1] * k
      out.data[o + 2] = f[row + 2] * (1 - k) + b[row + 2] * k
      out.data[o + 3] = 255
    }
  }
  ctx.putImageData(out, 0, 0)
  return canvas
}

// 两张图都加载完成后生成边缘过渡贴图
function createEdgeTexture(onReady) {
  const front = new Image()
  const back = new Image()
  let loaded = 0
  const tryBuild = () => {
    if (++loaded < 2) return
    const texture = new THREE.CanvasTexture(buildEdgeCanvas(front, back))
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    onReady(texture)
  }
  front.onload = tryBuild
  back.onload = tryBuild
  front.src = new URL('../../assets/img/crisp_bag_front.png', import.meta.url).href
  back.src = new URL('../../assets/img/crisp_bag_end.png', import.meta.url).href
}

/* ------------------------------ 几何体 ------------------------------ */

function smoothstep(a, b, x) {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

// 三角波 0..1，用于封口锯齿
function triangleWave(t) {
  return 1 - Math.abs((((t % 1) + 1) % 1) * 2 - 1)
}

/**
 * 充气枕头袋几何体。
 * 1) 横截面（x-z 平面）从矩形径向扭曲成超椭圆 —— 侧边是饱满的自然圆弧，
 *    正反面向边缘圆滑过渡，不再是硬直的“弯纸板”感；
 * 2) 厚度沿 y 按 cos 曲线鼓起，封口区平滑压扁，带 crimp 压纹和锯齿裁边，
 *    封口完全包含在袋身几何体内，无任何独立悬浮部件；
 * 3) 只变形顶点、不动 UV：正面贴图恰好覆盖正面鼓起区域，
 *    侧面由材质数组分配统一的黄色塑料材质，形成自然过渡。
 */
function buildPillowGeometry() {
  const { width, height, depth } = BAG
  const geometry = new THREE.BoxGeometry(width, height, depth, SEGS.w, SEGS.h, SEGS.d)

  const position = geometry.attributes.position
  const uv = geometry.attributes.uv
  // BoxGeometry 顶点顺序：+x 面，-x 面在最前，共 (d+1)*(h+1) 个
  const sideVerts = (SEGS.d + 1) * (SEGS.h + 1)
  const halfW = width / 2
  const halfH = height / 2
  const halfD = depth / 2
  const v = new THREE.Vector3()

  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i)

    const ny = THREE.MathUtils.clamp(v.y / halfH, -1, 1)
    let X = v.x / halfW
    let Z = v.z / halfD

    // 侧面 UV：u 沿圆弧从正面接缝(0)到背面接缝(1)，v 与正/背面高度对齐。
    // 配合边缘过渡贴图，接缝处颜色与图案高度完全连续。
    if (i < sideVerts * 2) {
      uv.setXY(i, (halfD - v.z) / (2 * halfD), (ny + 1) / 2)
    }

    // --- 1) 矩形截面 -> 超椭圆截面（径向扭曲，内部点同步缩放不产生褶皱） ---
    if (Math.abs(X) > 1e-6 || Math.abs(Z) > 1e-6) {
      const phi = Math.atan2(Z, X)
      const c = Math.abs(Math.cos(phi))
      const s = Math.abs(Math.sin(phi))
      const rRect = 1 / Math.max(c, s) // 矩形边界半径
      const rSuper = Math.pow(Math.pow(c, ROUNDNESS) + Math.pow(s, ROUNDNESS), -1 / ROUNDNESS)
      const k = rSuper / rRect
      X *= k
      Z *= k
    }

    // --- 2) 纵向鼓起 + 封口压扁 ---
    const seal = smoothstep(SEAL_START, SEAL_FULL, Math.abs(ny))
    const profile = Math.pow(Math.cos((ny * Math.PI) / 2), 0.6) * (1 - seal)
    Z *= 0.05 + 0.95 * profile
    X *= 1 - 0.05 * seal // 封口略微收窄

    // 塑料膜细微褶皱 + 封口竖向压纹
    const wrinkle =
      Math.sin(v.y * 7.1 + v.x * 3.2) * 0.6 + Math.sin(v.y * 13.7 - v.x * 5.3) * 0.4
    const crimp = Math.abs(Math.sin(v.x * 55)) * CRIMP_AMP * seal
    const dent = (0.5 + 0.5 * wrinkle) * WRINKLE_AMP * profile + crimp

    v.x = X * halfW
    v.z = Z * halfD - Math.sign(Z) * dent

    // --- 3) 最顶 / 最底一行顶点做锯齿裁边（属于袋身本体） ---
    const u = (THREE.MathUtils.clamp(v.x / halfW, -1, 1) + 1) / 2
    const tooth = triangleWave(u * SERRATION_TEETH) * SERRATION_AMP
    if (v.y > halfH - 1e-4) v.y += tooth
    else if (v.y < -halfH + 1e-4) v.y -= tooth

    position.setXYZ(i, v.x, v.y, v.z)
  }

  geometry.computeVertexNormals()
  smoothSeamNormals(geometry)

  // 褶皱只往里凹，厚度会略小于 BAG.depth：这里把 Z 归一，保证厚度正好 = BAG.depth
  // （占地要落在 0.01 米网格上，不能有“差不多”的误差）
  geometry.computeBoundingBox()
  const bb = geometry.boundingBox
  const halfDepth = Math.max(Math.abs(bb.min.z), Math.abs(bb.max.z))
  if (halfDepth > 1e-6) geometry.scale(1, 1, (BAG.depth / 2) / halfDepth)

  geometry.computeBoundingSphere()
  return geometry
}

/**
 * BoxGeometry 在面与面交界处有重复顶点（UV 需要），直接 computeVertexNormals
 * 会在正/侧面交界留下硬棱。按位置聚合平均法线，让整个充气表面圆滑无棱。
 */
function smoothSeamNormals(geometry) {
  const position = geometry.attributes.position
  const normal = geometry.attributes.normal
  const sums = new Map()
  const key = (i) =>
    `${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)},${position.getZ(i).toFixed(4)}`

  for (let i = 0; i < position.count; i++) {
    const k = key(i)
    let acc = sums.get(k)
    if (!acc) sums.set(k, (acc = [0, 0, 0]))
    acc[0] += normal.getX(i)
    acc[1] += normal.getY(i)
    acc[2] += normal.getZ(i)
  }

  const n = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    const acc = sums.get(key(i))
    n.set(acc[0], acc[1], acc[2]).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
  }
  normal.needsUpdate = true
}

/* ------------------------------ 组装 ------------------------------ */

/**
 * 创建一个袋装薯片（充气枕头包装）模型。
 * 返回 THREE.Group，name 为 'crisps_bagged'，底部贴地（y = 0）。
 *
 * 场景侧需配置：OrbitControls、AmbientLight / DirectionalLight、RoomEnvironment
 */
export function createCrispsBagged() {
  const group = new THREE.Group()
  group.name = 'crisps_bagged'

  const frontTexture = loadTexture('crisp_bag_front.png')
  const backTexture = loadTexture('crisp_bag_end.png')

  // 塑料包装：哑光底漆 + 清漆层高光
  const plastic = (map) =>
    new THREE.MeshPhysicalMaterial({
      map,
      roughness: 0.6,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.2,
    })

  // 侧边：采样正/背面贴图边缘像素生成的过渡贴图，接缝无硬线；
  // 贴图就绪前先用边缘黄色打底
  const edge = new THREE.MeshPhysicalMaterial({
    color: 0xfde308,
    roughness: 0.6,
    metalness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.2,
  })
  createEdgeTexture((texture) => {
    edge.map = texture
    edge.color.set(0xffffff) // 有贴图后不再叠色
    edge.needsUpdate = true
  })

  // 顶底封口内侧：银色铝箔
  const foil = new THREE.MeshStandardMaterial({
    color: 0xd6d9de,
    metalness: 0.9,
    roughness: 0.3,
  })

  // BoxGeometry 材质顺序：+x, -x, +y, -y, +z(正面), -z(背面)
  const body = new THREE.Mesh(buildPillowGeometry(), [
    edge, //                +x 侧边（圆弧过渡）
    edge, //                -x 侧边（圆弧过渡）
    foil, //                +y 顶部锯齿封口
    foil, //                -y 底部锯齿封口
    plastic(frontTexture), // +z 正面
    plastic(backTexture), //  -z 背面
  ])
  body.name = 'crisps_bagged_body'
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  // 底部贴地（留出锯齿余量）
  group.position.y = BAG.height / 2 + SERRATION_AMP + 0.001
  group.rotateY(Math.PI) 
  return group
}

export default createCrispsBagged

export const name = "袋装薯片"