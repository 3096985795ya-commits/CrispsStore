/**
 * 家具 / 装饰摆放（第二步）
 *
 * 管三件事：
 *   · 占地网格：每个物件占哪几格、能不能放、松手吸附到格子、换场景后重新落位
 *   · 拖动：按住模型移动，实时判定能不能放（绿色 / 红色包裹），松手落位
 *   · 选中：点击选中、Delete 删除、R 旋转
 *
 * 纯 three 逻辑，和面板 / 页面解耦：
 *   const furniture = createFurniturePlacement({ getWorld, templates, ... })
 *   furniture.add(key) / remove(id) / rotateSelected() / select(id) / relayout() / rebuild()
 *   furniture.pointerDown(e) / pointerMove(e) / pointerUp()   // 第二步的指针事件
 *
 * 存盘放在外面（onChange 回调），商品层板上的内容也由调用方在 onBeforeRemove 里清。
 */
import * as THREE from 'three'
import { ref } from 'vue'
import {
  areaOf,
  fits,
  findFreeSpot,
  gridFromPlatform,
  gridInRect,
  markCells,
  rectAt,
  settle,
  makeGridLines,
  GRID_CELL,
} from './grid.js'

// 选中 / 拖动时的包裹色：正常绿色，放不下红色
export const ITEM_TINT = 0x35d38f
export const TINT_INTENSITY = 0.35
const ITEM_TINT_BAD = 0xff4d4d

// 室外网格里被平面层占住的格子（谁都不能往上摆）
const BUILDING_OWNER = -1

export function createFurniturePlacement({
  getWorld, // () => THREE.Group：家具都挂在它下面
  templates, // Map：家具 / 装饰模板
  platformSize, // 场景平面层边长（米）
  getPlatform, // () => { x, z, y }
  areaAt, // (x, z) => 'indoor' | 'outdoor'
  floorYAt, // (x, z, hintY?) => number：该位置的平面层顶面高度（多层建筑按 hintY 留在同一层）
  levelAt, // (x, z, hintY?) => number：该位置属于第几层（-1 = 室外 / 不在平面层上）
  floorPlacement, // () => { level, x, y, z } | null：新家具放到当前楼层的哪里
  activeLevel, // () => number：当前选中的楼层（-1 = 不限制），物体只能在这一层移动
  floorRect, // () => 室内地板矩形 | null
  limitRect, // () => 允许摆放范围矩形 | null
  getFloorGrid, // () => 室内网格：按建筑 plane_layer 几何裁好的（可能还没准备好）
  getGrid, // () => THREE.GridHelper：第一步拖建筑用的方网格
  getOutdoorGrid, // () => 室外网格：按 plane_layer 外轮廓裁好的（可能还没准备好）
  getControls, // () => OrbitControls | null：拖动时暂停视角旋转
  toPointer, // (clientX, clientY) => void：把屏幕坐标写进 raycaster
  getRaycaster, // () => THREE.Raycaster：做对象拾取 / 平面相交
  setCursor, // (cursor) => void
  onChange, // () => void：数据变了（存盘）
  onBeforeRemove, // (holder) => void：删家具前（清掉层板上的商品）
  hasBuilding, // () => boolean：没选建筑时不允许放家具
}) {
  /* ------------------------------------------------------------ 状态 */
  const placedById = new Map() // id -> { id, key, label, holder, mats, footprint }
  const selectedId = ref(null) // 当前选中的物件 id
  // 占位表：key = 'outdoor' 或 `indoor:楼层`（多层建筑的每层分开算，上下层同一格互不影响）
  const occupied = new Map() // key -> Map<"c,r", ownerId>
  let itemSeq = 0
  let roomGrid = null // 拖动时显示的网格线
  let shownGridKey = null // 当前显示的网格（kind + 楼层）

  // 拖动状态
  let draggingId = null
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const dragPoint = new THREE.Vector3()
  const dragOffset = new THREE.Vector3()
  const lastValid = new THREE.Vector3()

  /* ------------------------------------------------------------ 材质染色 */
  /**
   * 取一个物件里所有带 emissive 的材质（放置时已 clone，互不影响），
   * 顺手记下原本的自发光：取消选中时还原，带发光的模型（比如樱花树）不会变成死黑
   */
  function collectMats(root) {
    const seen = new Set()
    const list = []
    root.traverse((o) => {
      if (!o.isMesh) return
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of mats) {
        if (!m?.emissive || seen.has(m)) continue
        seen.add(m)
        list.push({ mat: m, emissive: m.emissive.clone(), intensity: m.emissiveIntensity })
      }
    })
    return list
  }

  function tintItem(item, hex, intensity = 0.3) {
    if (!item) return
    for (const entry of item.mats) {
      if (hex === null) {
        // 取消选中：回到模型本来的自发光（不是一律清零）
        entry.mat.emissive.copy(entry.emissive)
        entry.mat.emissiveIntensity = entry.intensity
      } else {
        entry.mat.emissive.setHex(hex)
        entry.mat.emissiveIntensity = intensity
      }
    }
  }

  /** 选中 / 取消选中（选中就和拖动时一样：绿色包裹，不画包围盒） */
  function select(id) {
    if (selectedId.value !== null && placedById.has(selectedId.value)) {
      tintItem(placedById.get(selectedId.value), null)
    }
    selectedId.value = id === undefined ? null : id
    const item = selectedId.value !== null ? placedById.get(selectedId.value) : null
    if (item) tintItem(item, ITEM_TINT, TINT_INTENSITY)
  }

  /* ------------------------------------------------------------ 占地网格 */
  /** 占位表的 key：室外一张，室内按楼层各一张 */
  const occKey = (kind, level = -1) => (kind === 'indoor' ? `indoor:${level}` : 'outdoor')
  function occupiedOf(key) {
    let map = occupied.get(key)
    if (!map) {
      map = new Map()
      occupied.set(key, map)
    }
    return map
  }

  /** 物件在 (x, z) 时属于第几层（室外 / 不在平面层上 = -1） */
  function levelOf(x, z, hintY = null) {
    if (areaAt(x, z) !== 'indoor') return -1
    return levelAt?.(x, z, hintY) ?? -1
  }

  /**
   * 某个区域（+ 楼层）对应的网格：
   *   室外 = 合成时按场景 plane_layer 外轮廓裁好的网格（没准备好就用整块方网格兜底）
   *   室内 = 按建筑平面层几何裁好的网格（圆形室内 / 多块平面层 / 多层各一份）
   */
  function areaGrid(kind, level = -1) {
    if (kind !== 'indoor') {
      return getOutdoorGrid?.() || gridFromPlatform(getPlatform(), platformSize, GRID_CELL.furniture)
    }
    const grid = getFloorGrid?.(level)
    if (grid) return grid
    const base = floorRect()
    const limit = limitRect() || base
    return gridInRect(base, limit, GRID_CELL.furniture)
  }

  /**
   * 量一下物件相对自身原点的水平包围盒（旋转后要重新量）。
   * 占格就是这么一大块：实例化网格（InstancedMesh，成片的叶子 / 花）也算在内，
   * Box3 对 InstancedMesh 用的是它自己的 boundingBox，不用逐实例扫。
   */
  function measureFootprint(item) {
    item.holder.updateWorldMatrix(true, true)
    const box = new THREE.Box3().setFromObject(item.holder)
    const { x, z } = item.holder.position
    return {
      minX: box.min.x - x,
      maxX: box.max.x - x,
      minZ: box.min.z - z,
      maxZ: box.max.z - z,
    }
  }

  /** 物件当前的占地矩形 */
  function itemRect(item, x = item.holder.position.x, z = item.holder.position.z) {
    return rectAt(item.footprint || measureFootprint(item), x, z)
  }

  /**
   * 把「谁占了哪几格」重新算一遍：
   * 室外一张占位表；室内按楼层各一张（多层建筑上下层同一格互不影响）。
   */
  function rebuild() {
    occupied.clear()

    // 室外：平面层的地盘锁住（不能摆到店里面）
    const floor = floorRect()
    if (floor) markCells(areaGrid('outdoor'), occupiedOf(occKey('outdoor')), BUILDING_OWNER, floor)

    for (const item of placedById.values()) {
      const { x, z } = item.holder.position
      const kind = areaAt(x, z)
      const level = levelOf(x, z, item.holder.position.y)
      markCells(areaGrid(kind, level), occupiedOf(occKey(kind, level)), item.id, itemRect(item))
    }
  }

  /** 物件属于第几层：室内按平面层；室外（场景平面层）算 1 层 */
  function itemLevelOf(item) {
    const { x, z, y } = item.holder.position
    if (areaAt(x, z) === 'indoor') {
      const level = levelOf(x, z, y)
      if (level >= 0) return level
    }
    return 0
  }

  /**
   * (x, z) 落在哪块“显示中的平面层”上：
   *   · 室内：必须是当前选中的那一层（其它层的平面层没显示，不能摆）
   *   · 室外：只有当 1 层（场景平面层显示中）才行
   * 都不是返回 null（代表这里不能摆）
   */
  function targetSurface(item, x, z) {
    const active = activeLevel?.() ?? -1
    const indoor = areaAt(x, z) === 'indoor'
    const level = indoor ? levelOf(x, z, item.holder.position.y) : -1
    if (active < 0) {
      // 没有楼层概念（比如没有任何 plane_layer 的模型）：室内 / 室外按矩形兜底
      return { kind: indoor ? 'indoor' : 'outdoor', level: -1 }
    }
    if (indoor) {
      if (level < 0 || level !== active) return null
      return { kind: 'indoor', level }
    }
    if (active > 0) return null
    return { kind: 'outdoor', level: -1 }
  }

  /** 某个平面层（室内某层 / 室外场景平面层）对应的网格 + 占位表 */
  function surfaceGrid(surface) {
    const level = surface.level ?? -1
    return { grid: areaGrid(surface.kind, level), occupied: occupiedOf(occKey(surface.kind, level)) }
  }

  /**
   * 物件放在 (x, z) 行不行：只能摆到显示中的平面层上，
   * 超出那块 plane_layer（室内跨到别的层 / 2 层时跑到室外）都算放不下。
   */
  function canPlace(item, x = item.holder.position.x, z = item.holder.position.z) {
    const surface = targetSurface(item, x, z)
    if (!surface) return false
    const { grid, occupied: occ } = surfaceGrid(surface)
    return fits(grid, occ, item.id, itemRect(item, x, z))
  }

  /**
   * 拖动 / 旋转后的落点高度：
   *   选了 2 层及以上：y 锁在当前层（上面只有这一块平面层）；
   *   1 层 / 未选楼层：跟着显示中的平面层走（室内一层 / 场景平面层）。
   */
  function itemY(item, x, z) {
    const active = activeLevel?.() ?? -1
    if (active > 0) return item.holder.position.y
    return floorYAt(x, z, item.holder.position.y)
  }

  /** 扫一遍找空位（自动落点用） */
  function findFree(item) {
    const surface = targetSurface(item, item.holder.position.x, item.holder.position.z)
    if (!surface) return null
    const { grid, occupied: occ } = surfaceGrid(surface)
    return findFreeSpot(grid, occ, item.id, item.footprint || measureFootprint(item))
  }

  /** 松手后的落点：先试吸附格子，再试原位；都不行返回 null（调用方退回上一个合法位置） */
  function settlePosition(item) {
    const surface = targetSurface(item, item.holder.position.x, item.holder.position.z)
    if (!surface) return null
    const { x, z } = item.holder.position
    const footprint = item.footprint || measureFootprint(item)
    const { grid, occupied: occ } = surfaceGrid(surface)
    return settle(grid, occ, item.id, footprint, x, z)
  }

  /**
   * 摆件可见性：只显示当前选中层的摆件（室外 / 场景平面层上的算 1 层），
   * 跟平面层的显示完全一致；level < 0 = 全部显示（第 1 步 / 展示模式）。
   */
  function setVisibleLevel(level = -1) {
    for (const item of placedById.values()) {
      item.holder.visible = level < 0 || itemLevelOf(item) === level
    }
  }

  /* ------------------------------------------------------------ 网格线 */
  function clearRoomGrid() {
    if (!roomGrid) return
    getWorld()?.remove(roomGrid)
    roomGrid.geometry.dispose()
    roomGrid.material.dispose()
    roomGrid = null
  }

  /** 拖家具时显示网格：室内铺当前楼层，室外就是场景平面层的外轮廓（按物件当前所在区域 / 楼层切） */
  function showAreaGrid(kind, level = -1) {
    const key = occKey(kind, level)
    if (shownGridKey === key) return
    shownGridKey = key
    clearRoomGrid()

    // 第一步拖建筑用的那个固定方网格，拖家具时不启用
    const grid = getGrid()
    if (grid) grid.visible = false

    if (kind === 'indoor' && !floorRect()) return
    const g = areaGrid(kind, level)
    if (!g) return
    roomGrid = makeGridLines(g, { color: ITEM_TINT, opacity: 0.6 })
    getWorld()?.add(roomGrid)
  }

  function hideAreaGrid() {
    shownGridKey = null
    const grid = getGrid()
    if (grid) grid.visible = false
    clearRoomGrid()
  }

  /** 换场景 / 建筑后：家具贴回各自的平面层，放不下的挪到空位 */
  function relayout() {
    for (const item of placedById.values()) {
      const { x, z } = item.holder.position
      item.holder.position.y = floorYAt(x, z, item.holder.position.y)
    }
    rebuild()
    for (const item of placedById.values()) {
      if (canPlace(item)) continue
      const spot = findFree(item)
      if (!spot) continue
      item.holder.position.x = spot.x
      item.holder.position.z = spot.z
      item.holder.position.y = floorYAt(spot.x, spot.z, item.holder.position.y)
      rebuild()
    }
  }

  /* ------------------------------------------------------------ 增 / 删 / 转 */
  /** 把一个家具 / 装饰放进场景（克隆模板，材质独立）；place 传了就按指定坐标摆（恢复用） */
  function add(key, place = null) {
    const tpl = templates.get(key)
    if (!tpl || !hasBuilding()) return

    const holder = new THREE.Group()
    const clone = tpl.clone(true)
    clone.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = true
      o.receiveShadow = true
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone()
    })

    // 让模型底部坐在 y = 0、水平居中
    clone.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(clone)
    const center = box.getCenter(new THREE.Vector3())
    clone.position.x -= center.x
    clone.position.z -= center.z
    clone.position.y -= box.min.y
    holder.add(clone)

    // 默认落点：楼层切换里选中的那一层（多层建筑）；
    // 光标在该层上就用命中点，否则放到该层中间。没有平面层就放室内正中间 / 用保存的坐标
    if (place) {
      holder.position.set(place.x, floorYAt(place.x, place.z, place.y), place.z)
      holder.rotation.y = place.ry || 0
    } else {
      const target = floorPlacement?.() || null
      const room = floorRect()
      const platform = getPlatform()
      const homeX = target?.x ?? (room ? (room.minX + room.maxX) / 2 : platform.x)
      const homeZ = target?.z ?? (room ? (room.minZ + room.maxZ) / 2 : platform.z)
      holder.position.set(homeX, target?.y ?? floorYAt(homeX, homeZ), homeZ)
    }

    itemSeq += 1
    holder.userData.placedId = itemSeq
    getWorld()?.add(holder)

    const item = {
      id: itemSeq,
      key,
      label: tpl.userData?.label || key,
      holder,
      mats: collectMats(holder),
      footprint: null,
    }
    item.footprint = measureFootprint(item)
    placedById.set(item.id, item)

    // 新加的时候中间被占了就扫一个空位；恢复时不折腾、也不选中它
    if (!place && !canPlace(item)) {
      const spot = findFree(item)
      if (spot) {
        holder.position.x = spot.x
        holder.position.z = spot.z
        holder.position.y = floorYAt(spot.x, spot.z, holder.position.y)
      }
    }
    rebuild()
    if (!place) select(item.id)
    onChange?.()
    return item
  }

  function remove(id) {
    const item = placedById.get(id)
    if (!item) return
    onBeforeRemove?.(item.holder) // 先清掉层板上的商品（不然列表里会留下死记录）
    getWorld()?.remove(item.holder)
    placedById.delete(id)
    if (selectedId.value === id) selectedId.value = null
    rebuild()
    onChange?.()
  }

  /** 选中物件绕 y 轴转 90°；转过去压到别人 / 出界就转回来 */
  function rotateSelected() {
    const item = selectedId.value !== null ? placedById.get(selectedId.value) : null
    if (!item) return
    const before = item.holder.rotation.y
    item.holder.rotation.y += Math.PI / 2
    item.footprint = measureFootprint(item)
    const settled = settlePosition(item)
    if (!settled) {
      item.holder.rotation.y = before
      item.footprint = measureFootprint(item)
      return
    }
    item.holder.position.x = settled.x
    item.holder.position.z = settled.z
    item.holder.position.y = itemY(item, settled.x, settled.z)
    rebuild()
    onChange?.()
  }

  /* ------------------------------------------------------------ 拖动 */
  function pointerDown(e) {
    toPointer(e.clientX, e.clientY)
    const raycaster = getRaycaster()
    const items = [...placedById.values()]
    if (!raycaster || !items.length) {
      select(null)
      return
    }
    const hits = raycaster.intersectObjects(items.map((it) => it.holder), true)
    if (!hits.length) {
      select(null)
      return
    }

    // 只拾取当前楼层上的摆件：室内看层，室外（场景平面层）算 1 层
    const active = activeLevel?.() ?? -1
    const hitItem = (() => {
      for (const hit of hits) {
        let node = hit.object
        while (node && node.userData?.placedId === undefined) node = node.parent
        const found = node ? placedById.get(node.userData.placedId) : null
        if (!found) continue
        if (active >= 0 && itemLevelOf(found) !== active) continue
        return found
      }
      return null
    })()
    if (!hitItem) {
      select(null)
      return
    }

    const item = hitItem
    const id = item.id

    select(id)
    draggingId = id
    const controls = getControls()
    if (controls) controls.enabled = false
    dragPlane.set(new THREE.Vector3(0, 1, 0), -floorYAt(item.holder.position.x, item.holder.position.z, item.holder.position.y))
    if (raycaster.ray.intersectPlane(dragPlane, dragPoint)) {
      dragOffset.set(
        item.holder.position.x - dragPoint.x,
        0,
        item.holder.position.z - dragPoint.z,
      )
    } else {
      dragOffset.set(0, 0, 0)
    }
    lastValid.copy(item.holder.position)
    const grabSurface = targetSurface(item, item.holder.position.x, item.holder.position.z)
    if (grabSurface) showAreaGrid(grabSurface.kind, grabSurface.level)
    tintItem(item, ITEM_TINT, TINT_INTENSITY)
    setCursor?.('grabbing')
  }

  function pointerMove(e) {
    const item = placedById.get(draggingId)
    if (!item) return
    toPointer(e.clientX, e.clientY)
    const raycaster = getRaycaster()
    if (!raycaster || !raycaster.ray.intersectPlane(dragPlane, dragPoint)) return

    const x = dragPoint.x + dragOffset.x
    const z = dragPoint.z + dragOffset.z
    item.holder.position.x = x
    item.holder.position.z = z

    // 跨到另一块平面层（网格变了）时，高度和拖动平面一起换，物件不会飘在半空；
    // 换完重算抓取偏移，物件不会因为平面升降而跳一下
    // （右下角选了楼层时高度锁死：拖到平面层外面也不会跑到下一层去）
    const y = itemY(item, x, z)
    if (Math.abs(item.holder.position.y - y) > 1e-6) {
      item.holder.position.y = y
      dragPlane.set(new THREE.Vector3(0, 1, 0), -y)
      if (raycaster.ray.intersectPlane(dragPlane, dragPoint)) {
        dragOffset.set(item.holder.position.x - dragPoint.x, 0, item.holder.position.z - dragPoint.z)
      }
    }

    // 网格跟着摆件当前所在的平面层切（只在显示中的平面层之间切）
    const active = activeLevel?.() ?? -1
    const surface = targetSurface(item, x, z)
      || { kind: active >= 0 ? 'indoor' : 'outdoor', level: active >= 0 ? active : -1 }
    showAreaGrid(surface.kind, surface.level)

    const ok = canPlace(item, x, z)
    tintItem(item, ok ? ITEM_TINT : ITEM_TINT_BAD, TINT_INTENSITY)
    if (ok) lastValid.copy(item.holder.position)
  }

  function pointerUp() {
    const item = placedById.get(draggingId)
    draggingId = null
    const controls = getControls()
    if (controls) controls.enabled = true
    hideAreaGrid()
    setCursor?.('grab')
    if (!item) return

    // 松手：能对齐格子就对齐，否则保持原位；两个都不行就退回上一个合法位置
    const settled = settlePosition(item)
    if (settled) {
      item.holder.position.x = settled.x
      item.holder.position.z = settled.z
    } else {
      item.holder.position.copy(lastValid)
    }
    item.holder.position.y = itemY(item, item.holder.position.x, item.holder.position.z)
    rebuild()
    tintItem(item, selectedId.value === item.id ? ITEM_TINT : null, TINT_INTENSITY)
    onChange?.()
  }

  return {
    placedById,
    selectedId,
    add,
    remove,
    rotateSelected,
    select,
    relayout,
    rebuild,
    setVisibleLevel,
    pointerDown,
    pointerMove,
    pointerUp,
  }
}
