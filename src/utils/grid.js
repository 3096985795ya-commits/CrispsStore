/**
 * 网格：摆放网格的「描述 / 判定 / 吸附 / 查找」「按几何裁格」「画成 three 线框」
 *
 * 一个文件管三件事（原来分散在 placementGrid / gridMask / gridMesh 里）：
 *   1. 纯数学：网格描述、室内外判定、出界与占位检查、自动吸附、空位查找、铺商品
 *   2. 按形状裁格：把 plane_layer 的三角形栅格化，算出哪些格子整格都在平面上
 *      （场景那块圆形平台、建筑圆形 / 不规则的室内地板都靠它）
 *   3. 画网格线：把网格描述画成 three 的 LineSegments（只画可用格子）
 *
 * 术语：
 *   g          网格描述   { originX, originZ, cell, cols, rows, y, usable? }
 *   rect       世界矩形   { minX, maxX, minZ, maxZ, y? }
 *   footprint  物件占地   { minX, maxX, minZ, maxZ }（相对物件原点，不随位置变）
 *   occupied   占位表     Map<"c,r", ownerId>，一格只能有一个 owner
 *   usable     可用格子   Set<"c,r">，按 plane_layer 几何裁出来的；null = 整块矩形都可
 *
 * 单测：node scripts/check-placement-grid.mjs / node scripts/check-floor-grid.mjs
 *
 * 应用里常用的那几个（其余导出是内部实现，单测为了好测才 export）：
 *   GRID_CELL                各处格子边长
 *   gridInRect / gridFromPlatform / gridOverNode / gridOverNodes   拿一份网格
 *   makeGridLines            把网格画成线框
 *   fits / settle / findFreeSpot / markCells       能不能放 / 落点吸附 / 找空位 / 标记占地
 *   areaOf / floorYOf        室内外判定 / 地面高度
 *   fillPlane                把一层板按格子铺满商品
 *   rectAt / cellUsable / cellsOf / cellKey / snapToGrid / gridLines / inRect / CELL  内部工具
 */
import * as THREE from 'three'

export const CELL = 1
const EDGE = 1e-4   // 刚好贴边不算多占一格

/**
 * 各处网格的格子边长（米）。画网格只有 makeGridLines 一个方法，尺寸全靠 g.cell：
 *   step1      第 1 步选场景 / 拖建筑时的平台网格（1 × 1）
 *   furniture  第 2 步摆家具 / 装饰（室内 + 室外，也是摆放判定用的网格，0.5 × 0.5）
 *   produce    第 3 步商品上货架（produce_layer 切格，0.01 × 0.01，只用来算位置/数量，不画出来）
 */
export const GRID_CELL = {
  step1: 1,
  furniture: 0.5,
  produce: 0.01,
}

/* ============================================================ 网格描述 */

/** 用一块矩形（室内平面层 / 平台）生成网格；只会在矩形内部，绝不超出（不够一格就不给格） */
export function gridFromRect(rect, cell = CELL) {
  const cols = Math.max(0, Math.floor((rect.maxX - rect.minX) / cell + 1e-6))
  const rows = Math.max(0, Math.floor((rect.maxZ - rect.minZ) / cell + 1e-6))
  return {
    originX: rect.minX + ((rect.maxX - rect.minX) - cols * cell) / 2,
    originZ: rect.minZ + ((rect.maxZ - rect.minZ) - rows * cell) / 2,
    cell,
    cols,
    rows,
    y: rect.y ?? 0,
    limit: null,
  }
}

/**
 * 在 base 矩形（底面层 / 平台）上铺 cell 网格（可能是 10×10、20×20），
 * 再用 limit 矩形（具体的 plane_layer）把「没完整落在范围内」的格子剔掉。
 * 不传 limit 就等价于 gridFromRect。
 */
export function gridInRect(base, limit = null, cell = CELL) {
  const g = gridFromRect(base, cell)
  if (limit) {
    g.limit = { minX: limit.minX, maxX: limit.maxX, minZ: limit.minZ, maxZ: limit.maxZ }
  }
  return g
}

/** 以平台中心为准生成网格（没平面层信息时的兑底方案，就是一块 size × size 的方网格） */
export function gridFromPlatform(platform, size, cell = CELL) {
  const half = (size * cell) / 2
  return gridFromRect({
    minX: platform.x - half,
    maxX: platform.x + half,
    minZ: platform.z - half,
    maxZ: platform.z + half,
    y: platform.y ?? 0,
  }, cell)
}

/** 这一格是否可用：在网格内；有 usable 掩码就看掩码，否则看 limit 矩形 */
export function cellUsable(g, c, r) {
  if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return false
  if (g.usable) return g.usable.has(cellKey(c, r))
  if (!g.limit) return true
  const e = 1e-6
  const x0 = g.originX + c * g.cell
  const z0 = g.originZ + r * g.cell
  return (
    x0 >= g.limit.minX - e
    && x0 + g.cell <= g.limit.maxX + e
    && z0 >= g.limit.minZ - e
    && z0 + g.cell <= g.limit.maxZ + e
  )
}

/* ============================================================ 按几何裁格 */

/** 点是否在三角形里（只看 XZ） */
function pointInTriangle(px, pz, x1, z1, x2, z2, x3, z3) {
  const d1 = (px - x2) * (z1 - z2) - (x1 - x2) * (pz - z2)
  const d2 = (px - x3) * (z2 - z3) - (x2 - x3) * (pz - z3)
  const d3 = (px - x1) * (z3 - z1) - (x3 - x1) * (pz - z1)
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0
  return !(hasNeg && hasPos)
}

/** 把节点下所有网格的三角形投影到 XZ（世界坐标），拍平成 [x1,z1,x2,z2,x3,z3, ...] */
function collectFootprintTriangles(root, out = []) {
  if (!root) return out

  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()

  root.updateWorldMatrix(true, true)
  root.traverse((o) => {
    if (!o.isMesh) return
    const geo = o.geometry
    const pos = geo?.attributes?.position
    if (!pos) return
    const index = geo.index
    const count = index ? index.count : pos.count
    for (let i = 0; i < count; i += 3) {
      const i0 = index ? index.getX(i) : i
      const i1 = index ? index.getX(i + 1) : i + 1
      const i2 = index ? index.getX(i + 2) : i + 2
      a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld)
      b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld)
      c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld)
      out.push(a.x, a.z, b.x, b.z, c.x, c.z)
    }
  })
  return out
}

/**
 * 算出哪些格子「整格」都在平面层上（按形状，不按包围盒）
 *
 * 做法：把平面层的三角形栅格化到「每格 SUB×SUB 个子像素」的缓冲区（纯 TypedArray，不用 canvas），
 * 一格的所有子像素都被盖住才算可用 —— 半格搭在平面层边上的直接不要。
 * 128×128 的沙地（3 万多个三角形）也就几毫秒。
 *
 * @returns {Set<string>} 可用格子（"c,r"）
 */
function maskCells(node, { originX, originZ, cols, rows, cell }) {
  const SUB = 6
  const W = cols * SUB
  const H = rows * SUB
  const filled = new Uint8Array(W * H)

  const tris = collectFootprintTriangles(node)
  if (!tris.length) return new Set()

  const scale = SUB / cell
  for (let i = 0; i < tris.length; i += 6) {
    const ax = (tris[i] - originX) * scale
    const az = (tris[i + 1] - originZ) * scale
    const bx = (tris[i + 2] - originX) * scale
    const bz = (tris[i + 3] - originZ) * scale
    const cx = (tris[i + 4] - originX) * scale
    const cz = (tris[i + 5] - originZ) * scale

    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)))
    const maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)))
    const minZ = Math.max(0, Math.floor(Math.min(az, bz, cz)))
    const maxZ = Math.min(H - 1, Math.ceil(Math.max(az, bz, cz)))
    if (minX > maxX || minZ > maxZ) continue

    for (let pz = minZ; pz <= maxZ; pz += 1) {
      const z = pz + 0.5
      const row = pz * W
      for (let px = minX; px <= maxX; px += 1) {
        if (filled[row + px]) continue
        if (pointInTriangle(px + 0.5, z, ax, az, bx, bz, cx, cz)) filled[row + px] = 1
      }
    }
  }

  const usable = new Set()
  const need = SUB * SUB // 所有子像素都要被盖住：只要有一部分落在平面层外面就不要这一格
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let count = 0
      for (let sz = 0; sz < SUB; sz += 1) {
        const row = (r * SUB + sz) * W + c * SUB
        for (let sx = 0; sx < SUB; sx += 1) count += filled[row + sx]
      }
      if (count >= need) usable.add(cellKey(c, r))
    }
  }
  return usable
}

/**
 * 按一块平面的几何裁格：在 rect 里铺 cell 网格（列/行向下取整、居中），
 * 再用节点（plane_layer）的几何把「没整格盖到」的格子剔除 ——
 * 圆盘形平面层就会近似成圆形网格。场景平台和建筑的室内地板都走这一个函数。
 * 找不到几何（或一个格都没盖到）时不裁，退回整块矩形。
 */
export function gridOverNode(node, rect, cell = CELL) {
  return gridOverNodes([node], rect, cell)
}

/**
 * 多块平面层合成一份网格（一个建筑可能有多个 plane_layer：多个房间 / 多层楼板）：
 * 在同一个 rect 里铺同一套格子，只要某个格子整格落在**任意一块**平面上就算可用。
 * 多个节点用同一个 rect → originX / cols / rows 完全一致，格子能互相对齐。
 */
export function gridOverNodes(nodes, rect, cell = CELL) {
  const list = (nodes || []).filter(Boolean)
  if (!list.length) return null

  const spanX = rect.maxX - rect.minX
  const spanZ = rect.maxZ - rect.minZ
  const cols = Math.floor(spanX / cell)
  const rows = Math.floor(spanZ / cell)
  if (cols < 1 || rows < 1) return null

  const originX = rect.minX + (spanX - cols * cell) / 2
  const originZ = rect.minZ + (spanZ - rows * cell) / 2
  const usable = new Set()
  for (const node of list) {
    for (const key of maskCells(node, { originX, originZ, cols, rows, cell })) usable.add(key)
  }

  return {
    originX,
    originZ,
    cols,
    rows,
    cell,
    y: rect.y,
    usable: usable.size ? usable : null,
  }
}

/* ============================================================ 画成线框 */

/** 网格线段顶点（相对网格原点，y = 0）：只画可用的格子，超出范围的不画 */
export function gridLines(g) {
  const pts = []
  for (let r = 0; r < g.rows; r += 1) {
    for (let c = 0; c < g.cols; c += 1) {
      if (!cellUsable(g, c, r)) continue
      const x0 = c * g.cell
      const x1 = x0 + g.cell
      const z0 = r * g.cell
      const z1 = z0 + g.cell
      pts.push(x0, 0, z0, x1, 0, z0)
      pts.push(x1, 0, z0, x1, 0, z1)
      pts.push(x1, 0, z1, x0, 0, z1)
      pts.push(x0, 0, z1, x0, 0, z0)
    }
  }
  return pts
}

/**
 * 把网格描述画成 three 的线框（只画可用格子）
 *
 * @param {object} g 网格描述
 * @param {object} [options]
 * @param {number} [options.color] 线颜色
 * @param {number} [options.opacity] 透明度
 * @param {number} [options.lift] 抬高多少（避免和地面共面闪烁）
 * @param {boolean} [options.depthTest] 是否参与深度测试；false 时线总盖在模型上面
 * @returns {THREE.LineSegments}
 */
export function makeGridLines(g, { color = 0x7fc4ff, opacity = 0.7, lift = 0.012, depthTest = true } = {}) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(gridLines(g), 3))

  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest })
  const lines = new THREE.LineSegments(geometry, material)
  lines.name = 'grid_lines'
  lines.position.set(g.originX, g.y + lift, g.originZ)
  return lines
}

/* ============================================================ 区域 / 地面 */

/** 点在不在 rect 里 */
export function inRect(rect, x, z) {
  return !!rect && x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ
}

/** 室内还是室外：中心落在平面层矩形里就是室内 */
export function areaOf(rect, x, z) {
  return inRect(rect, x, z) ? 'indoor' : 'outdoor'
}

/** 地面高度：室内踩平面层顶面（rect.y），室外踩平台面 */
export function floorYOf(rect, platformY, x, z) {
  return inRect(rect, x, z) ? (rect.y ?? platformY) : platformY
}

/* ============================================================ 占位 */

/** 一块矩形盖住了哪几格（往里收一点点，刚好贴边不算多占一格） */
export function cellsOf(g, rect) {
  const c0 = Math.floor((rect.minX - g.originX) / g.cell + EDGE)
  const c1 = Math.max(Math.ceil((rect.maxX - g.originX) / g.cell - EDGE) - 1, c0)
  const r0 = Math.floor((rect.minZ - g.originZ) / g.cell + EDGE)
  const r1 = Math.max(Math.ceil((rect.maxZ - g.originZ) / g.cell - EDGE) - 1, r0)
  return { c0, c1, r0, r1 }
}

/** 物件放到 (x, z) 时的世界矩形 */
export function rectAt(footprint, x, z) {
  return {
    minX: x + footprint.minX,
    maxX: x + footprint.maxX,
    minZ: z + footprint.minZ,
    maxZ: z + footprint.maxZ,
  }
}

/** 格子 key（占位表 / 可用格子集合都用它） */
export function cellKey(c, r) {
  return `${c},${r}`
}

/** 这个矩形能不能放：不出界（含 plane_layer 截格）+ 不压别人 */
export function fits(g, occupied, id, rect) {
  const { c0, c1, r0, r1 } = cellsOf(g, rect)
  if (c0 < 0 || r0 < 0 || c1 >= g.cols || r1 >= g.rows) return false
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) {
      if (!cellUsable(g, c, r)) return false
      const owner = occupied.get(cellKey(c, r))
      if (owner !== undefined && owner !== id) return false
    }
  }
  return true
}

/** 把一块矩形标记成 id 的占地 */
export function markCells(g, occupied, id, rect) {
  const { c0, c1, r0, r1 } = cellsOf(g, rect)
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) occupied.set(cellKey(c, r), id)
  }
}

/* ============================================================ 吸附 / 落点 */

/** 把物件的左前角吸到最近的格线上（拖动过程中不吸，松手时再对齐） */
export function snapToGrid(g, footprint, x, z) {
  return {
    x: g.originX + Math.round((x + footprint.minX - g.originX) / g.cell) * g.cell - footprint.minX,
    z: g.originZ + Math.round((z + footprint.minZ - g.originZ) / g.cell) * g.cell - footprint.minZ,
  }
}

/** 松手后的落点：先试吸附后的位置，再试原位；都不行返回 null（调用方退回上一个合法位置） */
export function settle(g, occupied, id, footprint, x, z) {
  const snapped = snapToGrid(g, footprint, x, z)
  if (fits(g, occupied, id, rectAt(footprint, snapped.x, snapped.z))) return snapped
  if (fits(g, occupied, id, rectAt(footprint, x, z))) return { x, z }
  return null
}

/** 从前往后扫，找第一个放得下的位置；放不下返回 null */
export function findFreeSpot(g, occupied, id, footprint) {
  for (let r = 0; r < g.rows; r += 1) {
    for (let c = 0; c < g.cols; c += 1) {
      // 左前角对准格子线：这样盖住的格子数是固定的（宽 1.8 就固定占 2 格）
      const x = g.originX + c * g.cell - footprint.minX
      const z = g.originZ + r * g.cell - footprint.minZ
      if (fits(g, occupied, id, rectAt(footprint, x, z))) return { x, z }
    }
  }
  return null
}

/* ============================================================ 铺满一块平面 */

/**
 * 把一块平面（比如货架层板 produce_layer）按 cell×cell 网格铺满商品：
 *   · 平面先切成 cell 大小的格子（比如 0.5 × 0.5）
 *   · 一个商品占 ceil(宽/cell) × ceil(深/cell) 格
 *   · 能放几个 = 格子数 ÷ 商品占格数（向下取整），至少给 1 个，
 *     免得小层板碰到大商品时一个都放不下
 *
 * 返回的坐标是相对平面中心的偏移，整体在平面上居中；数组长度就是能放的数量。
 *
 * @param {{width:number, depth:number}} plane 平面可用范围
 * @param {{width:number, depth:number}} item  单个商品占地
 * @param {{cell?:number, gap?:number}} [options] gap = 相邻商品之间留的空（米，默认 0 = 挨着摆）
 * @returns {{x:number, z:number, col:number, row:number}[]}
 */
export function fillPlane(plane, item, { cell = 0.5, gap = 0 } = {}) {
  const cols = Math.max(1, Math.floor(plane.width / cell + 1e-6))
  const rows = Math.max(1, Math.floor(plane.depth / cell + 1e-6))
  const needCols = Math.max(1, Math.ceil(item.width / cell - 1e-6))
  const needRows = Math.max(1, Math.ceil(item.depth / cell - 1e-6))

  // 间隙按格子取整，保证每个落点仍在网格上
  const gapCells = Math.max(0, Math.round(gap / cell))
  const stepCols = needCols + gapCells
  const stepRows = needRows + gapCells

  // n 个商品占 n*item + (n-1)*gap ≤ 平面 → n ≤ (平面 + gap) / (item + gap)
  const nx = Math.max(1, Math.floor((cols + gapCells) / stepCols + 1e-6))
  const ny = Math.max(1, Math.floor((rows + gapCells) / stepRows + 1e-6))

  const stepX = stepCols * cell
  const stepZ = stepRows * cell
  const startX = -((nx - 1) * stepX) / 2
  const startZ = -((ny - 1) * stepZ) / 2

  const out = []
  for (let r = 0; r < ny; r += 1) {
    for (let c = 0; c < nx; c += 1) {
      out.push({ x: startX + c * stepX, z: startZ + r * stepZ, col: c, row: r })
    }
  }
  return out
}
