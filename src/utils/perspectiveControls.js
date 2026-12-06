/**
 * 视角控制：整体取景 + 效果展示的店内 / 店外切换
 *
 * 对外只有 3 个方法：
 *   frameAll()      把整个组合（场景 + 建筑）尽可能放大到「左侧面板之外」的可视区
 *                   —— 第 1 步选好场景建筑后、第 2/3 步隐藏建筑部件后、第 4 步店外视角都调它
 *   setView(kind)   切到 'indoor'（相机缓动进屋、开启方向键漫游）
 *                   或 'outdoor'（停漫游、回到整体取景）
 *   update(dt)      每帧调一次：推进相机缓动 / 处理漫游 / 室内把相机夹回房间 / 跟进容器尺寸
 *
 * 用法：
 *   const perspective = createPerspectiveControls({
 *     camera,
 *     controls,                                  // OrbitControls
 *     getSize: () => ({ width, height }),        // 渲染容器尺寸（px）
 *     getReserve: (width) => 面板遮住的宽度,       // 取景时把这块让出来
 *     getFrameRoots: () => [sceneHolder, buildingHolder],
 *     getRoom: () => ({ rect, floorY }),         // 室内矩形 + 地板高度（没建筑时 rect 为 null）
 *   })
 *   perspective.frameAll()                       // 组装完 / 改完布局
 *   perspective.setView('indoor')                // 切店内 / 店外
 *   // render 循环里：perspective.update(dt)
 *   // 卸载时：perspective.dispose()
 */
import * as THREE from 'three'

// 看整体的方向：从 -Z 侧、略俯视（和进场景后看到的正面一致）
const VIEW_DIR = new THREE.Vector3(0, 0.36, -0.94).normalize()
// 取景时四周留的呼吸位（px）
const FRAME_PAD = 20
// 每个模型最多采样多少个顶点（取景用）
const FRAME_SAMPLES = 1400

// 复用的临时对象，避免每帧 new
const _sample = new THREE.Vector3()
const _proj = new THREE.Vector3()
const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

/* ---------------------------------------------------- 室内方向键漫游（内部用） */

// ↑/W 前进、↓/S 后退、←/A 左移、→/D 右移，方向按相机当前的水平朝向算
const KEYMAP = {
  ArrowUp: 'forward',
  ArrowDown: 'back',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'forward', W: 'forward',
  s: 'back', S: 'back',
  a: 'left', A: 'left',
  d: 'right', D: 'right',
}

const UP = new THREE.Vector3(0, 1, 0)

/** 方向键漫游：位移会被 getBounds() 的矩形夹住，走不出房间、也上不了屋顶 */
function createRoam({ camera, speed = 3.5, getBounds = null }) {
  const pressed = new Set()
  const forward = new THREE.Vector3()
  const right = new THREE.Vector3()
  const step = new THREE.Vector3()
  const before = new THREE.Vector3()
  const delta = new THREE.Vector3()
  let on = false

  const isTyping = (el) => /^(input|textarea|select)$/i.test(el?.tagName || '')

  function onKeyDown(e) {
    if (!on || isTyping(e.target)) return
    const dir = KEYMAP[e.key]
    if (!dir) return
    e.preventDefault() // 别让方向键滚页面
    pressed.add(dir)
  }

  function onKeyUp(e) {
    const dir = KEYMAP[e.key]
    if (dir) pressed.delete(dir)
  }

  function start() {
    if (on) return
    on = true
    pressed.clear()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
  }

  function stop() {
    on = false
    pressed.clear()
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
  }

  /** 每帧调一次；返回这一帧的实际位移（Vector3），没动返回 null */
  function update(dt) {
    if (!on || !pressed.size) return null

    camera.getWorldDirection(forward)
    forward.y = 0
    if (forward.lengthSq() < 1e-6) return null
    forward.normalize()
    right.crossVectors(forward, UP).normalize()

    step.set(0, 0, 0)
    if (pressed.has('forward')) step.add(forward)
    if (pressed.has('back')) step.sub(forward)
    if (pressed.has('right')) step.add(right)
    if (pressed.has('left')) step.sub(right)
    if (step.lengthSq() < 1e-6) return null

    step.normalize().multiplyScalar(speed * Math.min(dt, 0.1))

    before.copy(camera.position)
    camera.position.add(step)

    // 夹在房间里：不出墙、不上屋顶
    const b = getBounds ? getBounds() : null
    if (b) {
      camera.position.x = clamp(camera.position.x, b.minX, b.maxX)
      camera.position.z = clamp(camera.position.z, b.minZ, b.maxZ)
      camera.position.y = clamp(camera.position.y, b.minY, b.maxY)
    }

    delta.copy(camera.position).sub(before)
    return delta.lengthSq() > 1e-8 ? delta : null
  }

  return { start, stop, update }
}

/* -------------------------------------------------------------- 视角控制 */

export function createPerspectiveControls({
  camera,
  controls,
  getSize, // () => ({ width, height })
  getReserve, // (width) => number，左侧面板遮住的宽度
  getFrameRoots, // () => (Object3D | null)[]
  getRoom, // () => ({ rect, floorY })：rect = { minX, maxX, minZ, maxZ } | null
  roamSpeed = 3.5,
}) {
  let tween = null // 相机缓动 { fromPos, fromTarget, toPos, toTarget, t, dur }
  let view = 'outdoor' // 'outdoor' 店外 | 'indoor' 店内
  let viewOffsetX = 0 // 让画面居到「面板右边」的投影微调（px）
  let viewOffsetY = 0
  let size = { width: 0, height: 0 }
  // 店内用更广的视角：站得再往后退也比原来能装下更多布局
  const BASE_FOV = camera.fov
  const INDOOR_FOV = 62
  const INDOOR_EYE = 1.7 // 站立视高（米）
  const WALL_KEEP = 0.35 // 相机离平面层边缘至少留这么远，贴不着墙

  const roam = createRoam({ camera, speed: roamSpeed, getBounds: indoorBounds })
  // 店外的最小距离是 Home 配的（2 米）；店内要站在墙边，距离只有 1 米左右，得放宽
  const outdoorMinDistance = controls?.minDistance ?? 2

  // 左侧面板会遮住画面：用 view offset 把内容整体右移，让可用区域的中心落在面板右边
  function applyViewOffset() {
    camera.setViewOffset(size.width, size.height, viewOffsetX, viewOffsetY, size.width, size.height)
  }

  /** 采样真实顶点，比包围盒 8 个角贴合得多（细腰浮岛那种形状不会白留一大块） */
  function collectPoints(root, out) {
    if (!root) return
    root.updateWorldMatrix(true, true)

    const meshes = []
    let total = 0
    root.traverse((o) => {
      if (!o.isMesh || !o.visible) return
      const pos = o.geometry?.attributes?.position
      if (!pos || !pos.count) return
      meshes.push(o)
      total += pos.count
    })

    const step = Math.max(1, Math.ceil(total / FRAME_SAMPLES))
    for (const mesh of meshes) {
      const pos = mesh.geometry.attributes.position
      for (let i = 0; i < pos.count; i += step) {
        _sample.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
        out.push(_sample.x, _sample.y, _sample.z)
      }
    }
  }

  /** 把整个组合尽可能大地铺满「左侧面板之外」的可视范围 */
  function frameAll() {
    size = getSize()
    const { width: w, height: h } = size
    if (w <= 0 || h <= 0) return

    const reserve = getReserve(w)
    const dir = VIEW_DIR.clone()
    const roots = getFrameRoots()

    // 采样点
    const pts = []
    for (const root of roots) collectPoints(root, pts)

    const box = new THREE.Box3()
    if (pts.length) {
      for (let i = 0; i < pts.length; i += 3) {
        box.expandByPoint(_proj.set(pts[i], pts[i + 1], pts[i + 2]))
      }
    } else {
      // 兜底：没有可用几何时退回包围盒
      for (const root of roots) if (root) box.expandByObject(root)
      if (box.isEmpty()) return
      for (let i = 0; i < 8; i += 1) {
        pts.push(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z,
        )
      }
    }
    if (box.isEmpty()) return

    const center = box.getCenter(new THREE.Vector3())

    // 可用范围的 NDC：四周各留 FRAME_PAD 像素，水平中心对准空闲区中心
    const padX = Math.min(FRAME_PAD, w * 0.08)
    const padY = Math.min(FRAME_PAD, h * 0.08)
    const xc = reserve / w
    const halfW = (w - reserve - padX * 2) / w
    const halfH = (h - padY * 2) / h

    // 摆好相机并返回采样点的 NDC 包围框
    const measure = (d) => {
      camera.position.copy(center).addScaledVector(dir, d)
      camera.lookAt(center)
      camera.updateMatrixWorld(true)
      let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity
      for (let i = 0; i < pts.length; i += 3) {
        _proj.set(pts[i], pts[i + 1], pts[i + 2]).project(camera)
        if (_proj.x < xmin) xmin = _proj.x
        if (_proj.x > xmax) xmax = _proj.x
        if (_proj.y < ymin) ymin = _proj.y
        if (_proj.y > ymax) ymax = _proj.y
      }
      return { xmin, xmax, ymin, ymax }
    }

    viewOffsetX = -reserve / 2
    viewOffsetY = 0

    // 按当前 view offset 二分出「刚好装得下」的距离
    const fit = () => {
      applyViewOffset()
      let lo = 2
      let hi = 400
      for (let i = 0; i < 20; i += 1) {
        const mid = (lo + hi) / 2
        const b = measure(mid)
        const ok = b.xmin >= xc - halfW && b.xmax <= xc + halfW && b.ymin >= -halfH && b.ymax <= halfH
        if (ok) hi = mid
        else lo = mid
      }
      return hi
    }

    let dist = fit()

    // 反复：拟合 → 把投影包围框挪到空闲区正中（水平、竖直都居）
    for (let pass = 0; pass < 3; pass += 1) {
      const b = measure(dist)
      const dx = xc - (b.xmin + b.xmax) / 2
      const dy = -(b.ymin + b.ymax) / 2
      if (Math.abs(dx) < 0.002 && Math.abs(dy) < 0.002) break
      viewOffsetX -= (dx * w) / 2
      viewOffsetY += (dy * h) / 2
      dist = fit()
    }

    applyViewOffset()
    camera.position.copy(center).addScaledVector(dir, dist)
    controls.target.copy(center)
    controls.update()
  }

  /** 取室内信息：没建筑（或还没组装好）时返回 null */
  function room() {
    const info = getRoom()
    return info?.rect ? info : null
  }

  /**
   * 店内机位：站在**正面墙**（-Z 那边）靠里、视高 1.75 米，视线略往下看店中间。
   * 相机半径用「平面层形状」算（maxRadiusAlong）—— 圆形/不规则室内不会站到墙外去。
   */
  function indoorPose() {
    const info = room()
    const bounds = indoorBounds()
    if (!info || !bounds) return null
    const { floorY } = info

    const cx = (bounds.minX + bounds.maxX) / 2
    const cz = (bounds.minZ + bounds.maxZ) / 2
    const eyeY = clamp(floorY + INDOOR_EYE, bounds.minY, bounds.maxY)
    // 往 -Z 方向退到最远还能待住的位置（平面层里面、不贴墙）
    const back = maxRadiusAlong(cx, cz, 0, -1)

    return {
      pos: new THREE.Vector3(cx, eyeY, cz - back),
      // 目标点比眼睛低 0.4 米 → 视线略往下，能把地面布局也带进画面
      target: new THREE.Vector3(cx, Math.max(eyeY - 0.4, bounds.minY), cz),
    }
  }

  /**
   * 室内漫游 / 转视角的边界：
   *   · 水平：从平面层往里收 1.0（相机不会贴墙，近裁剪面到不了墙里）
   *   · 高度：1.35~2.5 米之间，不会飞到屋顶
   */
  function indoorBounds() {
    const info = room()
    if (!info) return null
    const { rect, floorY } = info
    const mx = Math.min(1.0, (rect.maxX - rect.minX) * 0.3)
    const mz = Math.min(1.0, (rect.maxZ - rect.minZ) * 0.3)
    return {
      minX: rect.minX + mx,
      maxX: rect.maxX - mx,
      minZ: rect.minZ + mz,
      maxZ: rect.maxZ - mz,
      minY: floorY + 1.35,
      maxY: floorY + 2.5,
    }
  }

  /**
   * 从房间中心沿 (ux, uz) 方向，最远能把相机放到哪儿：
   *   · 先受矩形（inboundRect）限制；
   *   · 有平面层形状（getRoom().contains）时再二分一次，然后往里收 WALL_KEEP。
   */
  function maxRadiusAlong(cx, cz, ux, uz) {
    const b = indoorBounds()
    if (!b) return 0.5

    let rectMax = Infinity
    if (ux > 1e-6) rectMax = Math.min(rectMax, (b.maxX - cx) / ux)
    else if (ux < -1e-6) rectMax = Math.min(rectMax, (b.minX - cx) / ux)
    if (uz > 1e-6) rectMax = Math.min(rectMax, (b.maxZ - cz) / uz)
    else if (uz < -1e-6) rectMax = Math.min(rectMax, (b.minZ - cz) / uz)
    rectMax = Math.max(0.4, rectMax)

    const contains = room()?.contains
    if (!contains) return rectMax

    let lo = 0
    let hi = rectMax
    for (let i = 0; i < 18; i += 1) {
      const mid = (lo + hi) / 2
      if (contains(cx + ux * mid, cz + uz * mid)) lo = mid
      else hi = mid
    }
    return Math.max(0.4, Math.min(rectMax, lo - WALL_KEEP))
  }

  /**
   * 店内夹取：
   *   · 相机水平位置夹在平面层矩形 / 形状里（走不出这一层、也出不了建筑）
   *   · 方向键是平移，所以**不再把视线中心拉回房间中间**
   *     （拉回去会让左右移动看起来像在旋转视角）
   */
  function clampIndoor() {
    const b = indoorBounds()
    if (!b) return
    const centerX = (b.minX + b.maxX) / 2
    const centerZ = (b.minZ + b.maxZ) / 2

    // 1) 视线中心只夹高度（水平方向跟着方向键平移走）
    controls.target.y = clamp(controls.target.y, b.minY, b.maxY)

    // 2) 相机高度夹在「站着看」的范围
    camera.position.y = clamp(camera.position.y, b.minY, b.maxY)

    // 3) 水平位置：先夹进平面层矩形，再按平面层形状收半径（不超出 plane_layer）
    camera.position.x = clamp(camera.position.x, b.minX, b.maxX)
    camera.position.z = clamp(camera.position.z, b.minZ, b.maxZ)

    const dx = camera.position.x - centerX
    const dz = camera.position.z - centerZ
    const dist = Math.hypot(dx, dz)
    if (dist > 1e-3) {
      const maxR = maxRadiusAlong(centerX, centerZ, dx / dist, dz / dist)
      if (dist > maxR) {
        camera.position.x = centerX + (dx / dist) * maxR
        camera.position.z = centerZ + (dz / dist) * maxR
      }
    }
  }

  /** 相机缓动到指定机位（位置 + 注视点） */
  function tweenTo(pos, target, dur = 0.6) {
    tween = {
      fromPos: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPos: pos.clone(),
      toTarget: target.clone(),
      t: 0,
      dur,
    }
  }

  /** 推进缓动（缓动结束后交还给 update 的常规流程） */
  function advanceTween(dt) {
    tween.t = Math.min(1, tween.t + dt / tween.dur)
    const k = tween.t < 0.5
      ? 2 * tween.t * tween.t
      : 1 - 2 * (1 - tween.t) * (1 - tween.t)
    camera.position.lerpVectors(tween.fromPos, tween.toPos, k)
    controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k)
    controls.update()
    if (tween.t >= 1) tween = null
  }

  /** 切店内 / 店外：店内缓动进屋 + 开启方向键漫游；店外停漫游 + 回到整体取景 */
  function setView(kind) {
    view = kind

    // 店内用广角（看到更多布局），店外恢复原视角
    camera.fov = kind === 'indoor' ? INDOOR_FOV : BASE_FOV
    camera.updateProjectionMatrix()

    // 店内：允许视线略往上（相机比 target 低一点），俯仰范围放宽；店外：原来的俯视范围
    controls.minPolarAngle = kind === 'indoor' ? 0.55 : 0.3
    controls.maxPolarAngle = kind === 'indoor' ? 1.9 : Math.PI / 2.15
    controls.minAzimuthAngle = -Infinity
    controls.maxAzimuthAngle = Infinity
    // 小店里相机到房间中心可能不到 2 米，放宽最小距离，免得被 OrbitControls 推着走
    controls.minDistance = kind === 'indoor' ? 0.6 : outdoorMinDistance

    if (kind === 'indoor') {
      const pose = indoorPose()
      if (!pose) return
      tweenTo(pose.pos, pose.target)
      roam.start()
      return
    }

    roam.stop()
    frameAll()
  }

  /** 每帧调一次：缓动 / 漫游 / 室内夹取，顺便跟进容器尺寸变化 */
  function update(dt) {
    const next = getSize()
    if (
      next.width > 0 &&
      next.height > 0 &&
      (next.width !== size.width || next.height !== size.height)
    ) {
      size = next
      applyViewOffset()
    }

    if (tween) {
      advanceTween(dt)
      return
    }

    const before = camera.position.clone()
    // 室内漫游：位移同步到 target，走路时视线朝向不变
    const move = roam.update(dt)
    if (move) controls.target.add(move)
    controls.update()

    // 店内：缓动结束后再把相机夹回房间（缓动中不能夹，不然会跟补间打架）
    if (view === 'indoor') {
      clampIndoor()
      // 相机被平面层边界夹回多少，target 也补多少：
      // 这样方向键始终是平移，不会因为走到边上而变成“旋转视角”
      if (move) controls.target.add(camera.position.clone().sub(before).sub(move))
    }
  }

  function dispose() {
    roam.stop()
    tween = null
  }

  return { frameAll, setView, update, dispose }
}
