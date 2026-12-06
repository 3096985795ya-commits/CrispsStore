<script setup>
/**
 * Home —— 场景 + 建筑 合成页（默认首页）
 *
 * 约定：three 里 1 个单位 = 1 米。
 *   · 场景（models/scenes/*.glb）：把「平面层（plane_layer）」的占地固定到 20×20 m，
 *     平面层顶面就是可放置的「平面层」
 *   · 建筑（models/house/*.glb）：模型是多大就显示多大（1 单位 = 1 米，不缩放到 10×10），
 *     居中放到平面层上；建筑只保留「平面层 plane_layer」（室内地板）用于布局，墙 / 屋顶 / 门窗全部隐藏
 *   · 相机固定用「看整体」的视角，只能绕平台旋转，不能平移/缩放
 *   · 第二步摆放家具：室内铺在建筑的 plane_layer 上、室外铺在场景 plane_layer 上；
 *     建筑可以有多块 / 多层 plane_layer（楼层按高度分组，摆家具时分层算占地），
 *     拖动时显示 0.5×0.5 m 网格，按格子占用判断能不能放（格子尺寸统一在 utils/grid.js 的 GRID_CELL 里）
 *   · 第二步新增家具时看光标最后停在哪块 plane_layer 上，就放到那一层（多层建筑用）
 *   · 第三步商品上货架：produce_layer 按 0.05×0.05 切格
 *   · 第四步效果展示不出网格（只有室内 / 室外两个视角，干净成品画面）
 */
import * as THREE from 'three'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import DayNightToggle from '../components/DayNightToggle.vue'
import FloorSwitcher from '../components/FloorSwitcher.vue'
import { createDayNightTheme } from '../utils/dayNightTheme.js'
import Step12 from '../components/Step12.vue'
import Step3 from '../components/Step3.vue'
import Step4 from '../components/Step4.vue'
import { createPerspectiveControls } from '../utils/perspectiveControls.js'
import { createInteractions } from '../utils/interactive.js'
import { createProducePlacement } from '../utils/producePlacement.js'
import { createFurniturePlacement, ITEM_TINT, TINT_INTENSITY } from '../utils/furniturePlacement.js'
import { loadModelLibrary, createStoreComposition } from '../utils/modelLoad.js'
import { makeGridLines, areaOf, GRID_CELL, settle } from '../utils/grid.js'
import { useThemeStore } from '../stores/theme.js'
import { useShopStore } from '../stores/store.js'

// 场景不缩放（模型里的 plane_layer 本来就是接近 20×20）；
// 建筑底面层缩放到 buildingSize，居中贴到平台中心。
const BUILDING_SIZE = 10      // 建筑底面层 10×10 米（只在 FIT_BUILDING 为 true 时用来缩放）
const FIT_BUILDING = false    // 建筑是否缩放到 BUILDING_SIZE：false = 模型是多大就显示多大
const PLATFORM_SIZE = 20      // 平面层尺寸的兑底值（实际以平面层包围盒为准）

// 左侧固定面板的宽度（px）兑底值；实际用 panelReserve() 量面板
const PANEL_RESERVE = 258

const el = ref(null)
const panelEl = ref(null)
// 皮肤（白天 / 黑夜）放 Pinia：可读可写，模板里 v-model:night 也能直接用
const themeStore = useThemeStore()
const night = computed({
  get: () => themeStore.night,
  set: (value) => themeStore.setNight(value),
})
// 店铺数据（店铺列表 + 临时记录）也放 Pinia，内部自动存 localStorage
const shopStore = useShopStore()
const loading = ref(true)
const sceneList = ref([])      // [{ key, label }]（缩略图由面板自己拍）
const buildingList = ref([])
const pickedScene = ref('')
const pickedBuilding = ref('')

/* ---------------- 第二步：店铺布局与装饰 ---------------- */
const step = ref(1)                // 1 = 选择场景和建筑，2 = 店铺布局与装饰
const previewMode = ref(false)      // 第三步点「确认」之后：成品展示
const previewView = ref('outdoor')  // 展示模式里的视角：'outdoor' 店外 | 'indoor' 店内

const floors = ref([])              // 楼层（从下到上）：[{ level, label }]
const activeFloor = ref(0)           // 第二步起正在操作的那一层（新家具放这一层）
const pickedProduceId = ref(null)    // 展示模式：点中的商品 id（高亮用）

const currentShop = ref(null)       // 当前正在编辑的店铺记录（null = 新建）
const furnitureList = ref([])       // [{ key, label }]
const decorationList = ref([])
const products = ref([])            // 第三步：已上架商品 [{ id, key, label, price, where, area }]
const productList = ref([])         // 第三步：可选商品 [{ key, label }]
        // 当前选中的已放置物件 id

function confirmSelection() {
  if (!pickedScene.value || !pickedBuilding.value) return
  step.value = 2
  // 第二步起：建筑只留平面层（只显示当前层及以下）
  composition.setLayoutMode(true)
  applyFloorVisibility()
  if (grid) grid.visible = false // 平面层网格不再显示（只是隐藏，对象还在）
  syncShopData()
  // 进入第二步重新取景
  perspective?.frameAll()
}

/** 第二步底部「下一步」：进入第三步（摆放商品） */
function confirmLayout() {
  // 进第三步前把第二步选中的家具取消选中
  furniture?.select(null)
  step.value = 3
  applyFloorVisibility()
  syncShopData()
  // 第三步只保留相机旋转：光标默认是箭头，悬停到 produce_layer 才变手型
  if (renderer) renderer.domElement.style.cursor = 'default'
}

/** 第二步点缩略图：把一个家具 / 装饰放进场景 */
function addFurniture(key) {
  furniture?.add(key)
}

/** 第三步「上一步」：回到店铺布局与装饰 */
function prevStep() {
  if (step.value <= 2) return
  step.value = 2
  applyFloorVisibility()
  syncShopData()
}

/** 第三步「效果展示」：店铺信息先用默认值，落库（临时记录 → 持久化）后进展示 */
function confirmProducts() {
  syncShopData()
  const info = {
    username: currentShop.value?.username || '店主',
    name: currentShop.value?.name || '我的店铺',
    lng: currentShop.value?.lng ?? 0,
    lat: currentShop.value?.lat ?? 0,
  }
  currentShop.value = shopStore.commitDraft(info)
  enterPreview()
}

/** 收集当前的三维模型（场景 / 建筑 / 家具 / 装饰 / 商品） */
function collectModel() {
  const itemList = [...(furniture?.placedById.values() ?? [])]
  const items = itemList.map((item) => ({
    key: item.key,
    label: item.label,
    kind: decorationList.value.some((d) => d.key === item.key) ? 'decoration' : 'furniture',
    x: +item.holder.position.x.toFixed(4),
    y: +item.holder.position.y.toFixed(4),
    z: +item.holder.position.z.toFixed(4),
    ry: +item.holder.rotation.y.toFixed(4),
  }))

  // 商品记到具体哪件家具的第几块层板（刷新后才能摆回去）
  const indexOfItem = new Map(itemList.map((item, index) => [item.id, index]))
  const produceList = products.value.map((p) => {
    const layer = produce.value?.layerOfProduct(p.id) ?? null
    const item = layer ? itemOfLayer(layer) : null
    const layers = item ? layersOfItem(item.holder) : []
    return {
      itemIndex: item ? indexOfItem.get(item.id) : -1,
      layerIndex: layer ? layers.indexOf(layer) : -1,
      key: p.key,
      label: p.label,
      price: p.price,
    }
  })

  return {
    version: 2,
    scene: pickedScene.value,
    building: pickedBuilding.value,
    items,
    furniture: items.filter((item) => item.kind === 'furniture'),
    decoration: items.filter((item) => item.kind === 'decoration'),
    products: produceList,
    savedAt: Date.now(),
  }
}

/**
 * 刷新后把店铺模型恢复回场景（家具 / 装饰按保存的坐标摆回，商品按层板索引摆回）
 */
async function restoreShopModel(model) {
  if (!model) return

  // 1) 家具 / 装饰（顺序要与保存时一致，商品靠下标定位）
  const savedItems = model.items || [...(model.furniture || []), ...(model.decoration || [])]
  for (const item of savedItems) {
    furniture?.add(item.key, { x: item.x, y: item.y, z: item.z, ry: item.ry })
  }

  // 2) 商品：层板按下标解析好，交给 Step3 的 produce 实例去摆
  const itemList = [...(furniture?.placedById.values() ?? [])]
  const layerList = []
  for (const p of model.products || []) {
    const item = itemList[p.itemIndex]
    const layer = item ? layersOfItem(item.holder)[p.layerIndex] : null
    if (layer) layerList.push({ layer, key: p.key, label: p.label, price: p.price })
  }
  produce.value?.restore(layerList)

  furniture?.rebuild()
  applyFloorVisibility()
}

/** 展示模式：建筑完整显示，白天 / 夜晚切换照常可用 */
async function enterPreview() {
  if (previewMode.value) return
  previewMode.value = true
  previewView.value = 'outdoor'
  pickedProduceId.value = null
  // 互动件（冰柜玻璃门等）先复位成闭合状态
  interactions?.reset()

  // 建筑完整显示（店外视角，所有楼层都显示）
  composition.setLayoutMode(false)
  applyFloorVisibility()
  if (controls) {
    controls.enabled = true
    // 效果展示允许滚轮缩放（平时只允许绕平台旋转）
    controls.enableZoom = true
    controls.zoomSpeed = 0.9
    controls.minDistance = 1.5
    controls.maxDistance = 90
  }

  await nextTick()
  // 店外视角直接跟第 1 步一样：整体取景
  perspective?.frameAll()
  if (renderer) renderer.domElement.style.cursor = 'default'
}

/** 退出展示，回到第三步面板 */
async function exitPreview() {
  if (!previewMode.value) return
  previewMode.value = false
  previewView.value = 'outdoor'
  if (controls) controls.enableZoom = false // 退出展示：恢复「只能旋转」
  perspective?.setView('outdoor') // 停掉漫游（顺手按当前状态取一次景）
  clearProducePick()
  // 回到「只留平面层」的布局状态（只看当前层及以下）
  composition.setLayoutMode(true)
  applyFloorVisibility()
  await nextTick()
  // 面板切回第三步，宽度可能变了，再取一次景
  perspective?.frameAll()
}

let renderer = null
let scene = null
let camera = null
let controls = null
let perspective = null   // 取景 + 店内 / 店外视角（utils/perspectiveControls.js）
let interactions = null  // 效果展示里的模型互动（utils/interactive.js）
let composition = null   // 场景 + 建筑合成（utils/modelLoad.js）
let furniture = null     // 家具 / 装饰摆放（utils/furniturePlacement.js）
const produce = shallowRef(null)  // 商品上架（utils/producePlacement.js）
let world = null
let theme = null
let frameId = 0
let lastFrameTime = 0

const templates = new Map()
let buildingHolder = null   // 建筑（拖动 / 染色用，合成时从 composition 同步过来）
let buildingMats = []
let platform = { x: 0, z: 0, y: 0 }
let grid = null

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const dragPoint = new THREE.Vector3()
const _offset = new THREE.Vector3()
const _lastValid = new THREE.Vector3()

/* 第二步：已放置的家具 / 装饰（three 对象放 Map 里，不进 Vue 响应式） */
const itemTemplates = new Map()   // key -> 模板 Object3D
const productTemplates = new Map() // 商品模板（选商品缩略图用）
let dragging = false          // 第一步：正在拖建筑
const EMPTY_OCCUPIED = new Map() // 拖建筑时的空占位表（建筑不跟家具抢格子）
const BUILDING_ID = 'building'

/* ------------------------------------------------------------ 缩略图模板 */
// 面板自己拍缩略图，这里只负责把 key 对应的模板对象给它（模板不能进响应式数据）
function templateOf(key) {
  return templates.get(key) || itemTemplates.get(key) || productTemplates.get(key) || null
}

/* ------------------------------------------------------------ 渲染器 / 场景 */
onMounted(() => {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  el.value.appendChild(renderer.domElement)

  scene = new THREE.Scene()
  world = new THREE.Group()
  scene.add(world)

  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500)

  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 1
  pmrem.dispose()

  // 不额外加地面：背景完全交给 CSS 渐变，场景 + 建筑直接浮在上面
  const lights = {
    ambientLight: new THREE.AmbientLight(0xffffff, 0.35),
    hemiLight: new THREE.HemisphereLight(0xdfe9ff, 0x6d7280, 0.9),
    rimLight: new THREE.DirectionalLight(0xffffff, 0.9),
    keyLight: new THREE.DirectionalLight(0xffffff, 1.5),
    fillLight: new THREE.DirectionalLight(0xfff0d0, 0.45),
  }
  lights.hemiLight.position.set(0, 20, 0)
  lights.rimLight.position.set(12, 14, -16)
  lights.keyLight.position.set(-10, 20, 14)
  lights.keyLight.castShadow = true
  lights.keyLight.shadow.mapSize.set(2048, 2048)
  lights.keyLight.shadow.bias = -0.0005
  lights.keyLight.shadow.normalBias = 0.02
  Object.assign(lights.keyLight.shadow.camera, {
    near: 0.5, far: 80, left: -22, right: 22, top: 22, bottom: -22,
  })
  lights.keyLight.shadow.camera.updateProjectionMatrix()
  lights.fillLight.position.set(14, 8, -12)
  for (const light of Object.values(lights)) scene.add(light)

  theme = createDayNightTheme({ scene, lights, ground: null })
  theme.apply(0)

  // 相机：只能绕平台旋转（不能平移、不能缩放）
  controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.enableZoom = false
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.rotateSpeed = 0.7
  controls.minPolarAngle = 0.3
  controls.maxPolarAngle = Math.PI / 2.15
  controls.target.set(0, 3, 0)

  camera.position.set(0, 10, -28)
  controls.update()

  // 场景 + 建筑合成：具体逻辑在 utils/modelLoad.js
  composition = createStoreComposition({
    getWorld: () => world,
    templates,
    buildingSize: BUILDING_SIZE,
    fitBuilding: FIT_BUILDING,
  })

  // 家具 / 装饰摆放：具体逻辑在 utils/furniturePlacement.js
  furniture = createFurniturePlacement({
    getWorld: () => world,
    templates: itemTemplates,
    platformSize: PLATFORM_SIZE,
    getPlatform: () => platform,
    areaAt,
    floorYAt,
    levelAt: (x, z, hintY) => composition.levelAt(x, z, hintY),
    floorRect: () => composition.floorRect(),
    limitRect: () => composition.limitRect(),
    getFloorGrid: (level) => composition.grid('indoor', GRID_CELL.furniture, level),
    floorPlacement: placementFloor, // 新家具放在“当前楼层”的哪里
    activeLevel: () => (floors.value.length ? activeFloor.value : -1), // 选定楼层后，摆件只能在这一层移动
    getGrid: () => grid,
    getOutdoorGrid: () => composition.grid('outdoor', GRID_CELL.furniture),
    getControls: () => controls,
    toPointer,
    getRaycaster: () => raycaster,
    setCursor: (cursor) => {
      if (renderer) renderer.domElement.style.cursor = cursor
    },
    onChange: syncShopData,
    onBeforeRemove: (holder) => {
      holder.traverse((o) => {
        if (o.name === LAYER_NAME) produce.value?.clearLayerFill(o)
      })
    },
    hasBuilding: () => !!pickedBuilding.value,
  })

  // 取景 + 店内 / 店外视角：具体逻辑在 utils/perspectiveControls.js
  perspective = createPerspectiveControls({
    camera,
    controls,
    getSize: () => ({
      width: el.value?.clientWidth || 1,
      height: el.value?.clientHeight || 1,
    }),
    getReserve: (w) => panelReserve(w),
    getFrameRoots: () => [composition.sceneHolder, composition.buildingHolder],
    getRoom: () => {
      // 展示模式 + 店内：相机只看当前选中的楼层（站在那一层、只在那一层活动）
      const level = previewMode.value && previewView.value === 'indoor' && floors.value.length
        ? activeFloor.value
        : -1
      const list = composition.levels?.() || []
      return {
        rect: level >= 0 ? composition.levelRect(level) : (composition.limitRect() || composition.floorRect()),
        floorY: level >= 0 && list[level] ? list[level].y : composition.floorY(),
        // 平面层形状判断：圆形 / 不规则室内，相机按真实形状夹，不会穿到墙外
        contains: (x, z) => composition.roomContains(x, z, level),
      }
    },
  })

  // 模型自带的互动（冰柜门 / 建筑门开合等）：命名约定 + 点击行为在 utils/interactive.js
  // 只在「效果展示」里生效，第 1/2/3 步完全不受影响
  interactions = createInteractions({
    getRoot: () => world,
    toPointer,
    getRaycaster: () => raycaster,
  })

  // 商品上架：具体逻辑在 utils/producePlacement.js
  produce.value = createProducePlacement({
    products,
    layerAt: produceLayerAt,
    itemLabelOf: (layer) => itemOfLayer(layer)?.label || '',
    areaAt,
    templateOf,
    productLabel,
    getCanvas: () => renderer?.domElement ?? null,
    setCursor: (cursor) => {
      if (renderer) renderer.domElement.style.cursor = cursor
    },
    onChange: syncShopData,
    layerName: LAYER_NAME,
    layerCell: GRID_CELL.produce, // 货架层板按 0.05 × 0.05 切格铺商品
    tint: ITEM_TINT,
    tintIntensity: TINT_INTENSITY,
  })

  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', onKeyDown)
  onResize()
  loadCatalog()
  render()

  renderer.domElement.addEventListener('pointerdown', onPointerDown)
  renderer.domElement.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  renderer.domElement.style.cursor = 'grab'
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frameId)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', onKeyDown)
  const dom = renderer?.domElement
  dom?.removeEventListener('pointerdown', onPointerDown)
  dom?.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  perspective?.dispose()
  interactions?.dispose()
  controls?.dispose()
  theme?.dispose()
  renderer?.dispose()
  dom?.remove()
  renderer = null
})

function onResize() {
  const w = el.value?.clientWidth || 1
  const h = el.value?.clientHeight || 1
  camera.aspect = w / h
  renderer.setSize(w, h)
}

function render(now = 0) {
  const dt = lastFrameTime ? (now - lastFrameTime) / 1000 : 0
  lastFrameTime = now

  // 相机缓动 / 漫游 / 店内夹取全在这里推进
  perspective?.update(dt)

  // 效果展示里的模型互动（冰柜门 / 建筑门开合等）：只在展示模式推进
  if (dt > 0 && previewMode.value) interactions?.update(dt)

  theme?.update(night.value ? 1 : 0)
  renderer.render(scene, camera)
  frameId = requestAnimationFrame(render)
}

/* ------------------------------------------------------------ 加载可选模型 */
/** 加载模型库 + 恢复上次的草稿（模型库的具体读法在 utils/modelLoad.js） */
async function loadCatalog() {
  await loadModelLibrary({
    templates,
    itemTemplates,
    productTemplates,
    sceneList,
    buildingList,
    furnitureList,
    decorationList,
    productList,
    loading,
  })
  await restoreDraft()
  // TEMP-SCREENSHOT
  if (location.search.includes('autopreview')) {
    await nextTick()
    enterPreview()
  }
}


/* ------------------------------------------------------------ 数据同步 */
/**
 * 把当前工作状态同步出去：
 *   · 新数据（还没落库）→ 只写临时记录，点「效果展示」才持久化
 *   · 老数据（已经有店铺 id）→ 每次修改直接持久化
 */
function syncShopData() {
  shopStore.syncShop({
    shopId: currentShop.value?.id ?? null,
    scene: pickedScene.value,
    building: pickedBuilding.value,
    step: step.value,
    model: collectModel(),
  })
}

/** 开页时把临时记录恢复回场景 */
async function restoreDraft() {
  const draft = shopStore.draft
  if (!draft.scene) return

  if (templates.has(draft.scene)) pickedScene.value = draft.scene
  if (templates.has(draft.building)) pickedBuilding.value = draft.building

  // 先把 step 定下来：buildComposition 要按步骤决定建筑显不显示
  step.value = draft.step >= 2 && pickedScene.value && pickedBuilding.value
    ? Math.min(draft.step, 3)
    : 1

  if (draft.shopId) currentShop.value = shopStore.getShop(draft.shopId)
  if (pickedScene.value) buildComposition()
  await restoreShopModel(draft.model)

  // 恢复到第三步时，光标也是第三步那套（悬停到 produce_layer 才变手型）
  if (step.value >= 3 && renderer) renderer.domElement.style.cursor = 'default'
}

/** 选好场景 / 建筑后合成 */
function buildComposition() {
  composition.build({
    sceneKey: pickedScene.value,
    buildingKey: pickedBuilding.value,
    layoutMode: step.value >= 2,
    relayout: () => furniture?.relayout(),
  })
  // 合成结果存在 Home 这边：面板会卸载，场景得一直在
  buildingHolder = composition.buildingHolder
  buildingMats = composition.buildingMats
  platform = composition.platform
  if (buildingHolder) _lastValid.copy(buildingHolder.position)

  // 换了建筑：楼层从头算，默认地面层
  activeFloor.value = 0
  syncFloors()

  // 平面层网格（第一步拖建筑时显示）：范围 / 形状都跟平面层走
  updatePlatformGrid()

  // 取景放在同步完之后：这时候场景 / 建筑都齐了，才能真正「装得下」
  perspective?.frameAll()

}

/**
 * 平台网格
 * 默认不显示：画布干净，方便看建筑底面层 base_layer 的真实尺寸；
 * 第一步拖建筑时临时显示，松手又收起来。
 */
function updatePlatformGrid() {
  if (grid) {
    scene.remove(grid)
    grid.geometry.dispose()
    grid.material.dispose()
    grid = null
  }

  const g = composition?.grid('outdoor', GRID_CELL.step1) // 第一版 / 拖建筑用 1 米一格
  if (!g) return

  // depthTest 用默认的 true：网格就是画面上的地面，会被建筑 / 台面正常遮挡，
  // 不能为了看得见而关掉深度测试（那样线会画在建筑上面，像悬浮在空中）
  grid = makeGridLines(g, { color: 0x7fc4ff, opacity: 0.75 })
  // 默认不显示，拖建筑时临时显示（见 onPointerDown / onPointerUp）
  grid.visible = false
  scene.add(grid)
}

/** 家具 / 装饰该坐在哪个高度：店内在平面层顶面，店外在场景平面层上 */

/** 室内 / 室外：中心落在任意一块平面层的范围内就是室内 */
function areaAt(x, z) {
  return areaOf(composition.floorRect(), x, z)
}

/** 该位置的地面高度（+5mm 避开和地面共面）；hintY = 当前高度，多层建筑时用来“留在这一层” */
function floorYAt(x, z, hintY = null) {
  return composition.floorYAt(x, z, hintY) + 0.005
}

/**
 * 新摆件放到“当前楼层”的哪里：只认显示中的平面层（该层建筑的 plane_layer +
 * 1 层时还有场景的 plane_layer）。光标在显示中的平面层上就用命中点，否则放到该层中间。
 */
function placementFloor() {
  if (!composition) return null
  const levels = composition.levels?.() || []
  if (!levels.length) return null
  const level = Math.min(Math.max(activeFloor.value, 0), levels.length - 1)
  const planes = composition.planesAt?.(level) || []

  if (lastPointer && planes.length) {
    toPointer(lastPointer.x, lastPointer.y)
    const hit = raycaster.intersectObjects(planes, true)[0]
    if (hit) {
      // 命中的可能是平面层的子网格：往上找到那块 plane_layer，取它的顶面高度
      let node = hit.object
      while (node && !planes.includes(node)) node = node.parent
      const top = composition.planeTopOf?.(node)
      if (top != null) return { level, x: hit.point.x, y: top + 0.005, z: hit.point.z }
    }
  }

  const info = levels[level]
  return { level, x: (info.minX + info.maxX) / 2, y: info.y + 0.005, z: (info.minZ + info.maxZ) / 2 }
}

/** 楼层切换按钮的数据：从下到上 1 层、2 层…（没有平面层时不显示按钮） */
function syncFloors() {
  const levels = composition?.levels?.() || []
  floors.value = levels.map((level, index) => ({ level: index, label: `${index + 1}层` }))
  if (activeFloor.value > floors.value.length - 1) {
    activeFloor.value = Math.max(floors.value.length - 1, 0)
  }
  applyFloorVisibility()
}

/**
 * 楼层可见性：
 *   · 第 2/3 步：只显示当前选中那一层的平面层 + 摆件（场景平面层算 1 层）
 *   · 效果展示的店内视角：同样只显示当前选中层（看不到别的楼层）
 *   · 第 1 步 / 店外展示：不按楼层处理，全部显示
 */
function applyFloorVisibility() {
  const byFloor = (!previewMode.value && step.value >= 2)
    || (previewMode.value && previewView.value === 'indoor')
  const level = byFloor && floors.value.length ? activeFloor.value : -1
  composition?.setFloorView?.(level)
  furniture?.setVisibleLevel(level)
}

// 切楼层：取消选中（别的层的摆件不能动），更新可见性；店内展示时相机直接切到该层
watch(activeFloor, () => {
  furniture?.select(null)
  applyFloorVisibility()
  if (previewMode.value && previewView.value === 'indoor') perspective?.setView('indoor')
})

/* ------------------------------------------------------------ 第三步：商品上架相关的小工具 */
// 商品上架的完整逻辑在 components/Step3.vue（createProducePlacement），
// 这里只留场景侧要用的几个查询 / 常量。
const LAYER_NAME = 'produce_layer'   // 家具模板里按这个名字标记可放商品的层
let previewClickFrom = null          // 展示模式下的按下位置（区分点击和旋转）
let lastPointer = null               // 光标最后在画布上的位置（新家具放到光标所在楼层用）

/** 收集场景里所有 produce_layer（隐藏掉的楼层上的层板不算） */
function collectProduceLayers() {
  const list = []
  for (const item of furniture?.placedById.values() ?? []) {
    if (!item.holder.visible) continue
    item.holder.traverse((o) => {
      if (o.name === LAYER_NAME) list.push(o)
    })
  }
  return list
}

/** 光标下的层板（第三步点层板 / 悬停都用它） */
function produceLayerAt(clientX, clientY) {
  const layers = collectProduceLayers()
  if (!layers.length) return null
  toPointer(clientX, clientY)
  const hit = raycaster.intersectObjects(layers, true)[0]
  if (!hit) return null
  let node = hit.object
  while (node) {
    if (node.name === LAYER_NAME) return node
    node = node.parent
  }
  return null
}

/** 层板所属的家具 / 装饰（往上找 holder 上的 placedId） */
function itemOfLayer(layer) {
  let node = layer
  while (node) {
    const id = node.userData?.placedId
    if (id !== undefined) return furniture?.placedById.get(id) || null
    node = node.parent
  }
  return null
}

/** 一件家具里所有 produce_layer（遍历顺序固定，存盘 / 恢复时按下标定位） */
function layersOfItem(holder) {
  const out = []
  if (!holder) return out
  holder.traverse((o) => {
    if (o.name === LAYER_NAME) out.push(o)
  })
  return out
}

/** 商品显示名（商品自带的 name） */
function productLabel(key) {
  return productList.value.find((item) => item.key === key)?.label || key
}

/* ------------------------------------------------------------ 展示模式：相机 / 剖切 / 点商品 */
function setPreviewView(kind) {
  if (!previewMode.value || previewView.value === kind) return
  previewView.value = kind
  composition.setLayoutMode(false)
  // 店内：按当前楼层显示平面层 / 摆件（看不到别的楼层）；店外：全部显示
  applyFloorVisibility()
  perspective?.setView(kind)
}

/** 展示模式：购物车、结账、增减数量都在 Step4 里，“返回”在这里处理 */

/** 这个网格现在真的看得见吗（three 的 raycaster 不看 visible，这里自己往上查到根） */
function isVisibleInScene(node) {
  let n = node
  while (n) {
    if (n.visible === false) return false
    n = n.parent
  }
  return true
}

/** 收集所有已上架商品的网格（隐藏楼层上的不算） */
function produceMeshes() {
  const out = []
  for (const group of produce.value?.groups() ?? []) {
    group.traverse((o) => {
      if (o.isMesh && isVisibleInScene(o)) out.push(o)
    })
  }
  return out
}

/** 从命中网格往上找商品 id（同一件商品的模型挂在一个 group 下） */
function produceIdOf(object) {
  let node = object
  while (node) {
    if (node.userData?.productId !== undefined) return node.userData.productId
    node = node.parent
  }
  return null
}

/** 鼠标位置下的已上架商品：带上射线距离，用来和交互件比“谁在前面” */
function pickProduceHit(clientX, clientY) {
  const meshes = produceMeshes()
  if (!meshes.length) return null
  toPointer(clientX, clientY)
  const hit = raycaster.intersectObjects(meshes, false)[0]
  if (!hit) return null
  const id = produceIdOf(hit.object)
  const entry = id === null ? null : products.value.find((p) => p.id === id) || null
  return entry ? { entry, distance: hit.distance } : null
}

/** 鼠标位置下的已上架商品 */
function pickProduceAt(clientX, clientY) {
  return pickProduceHit(clientX, clientY)?.entry ?? null
}

/** 高亮 / 取消高亮一件已上架商品 */
function tintProduce(id, hex, intensity = 0.45) {
  const group = produce.value?.findGroup(id)
  if (!group) return
  group.traverse((o) => {
    if (!o.isMesh) return
    const list = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of list) {
      if (!m?.emissive) continue
      m.emissive.setHex(hex === null ? 0x000000 : hex)
      m.emissiveIntensity = hex === null ? 0 : intensity
    }
  })
}

/** 把某件已上架商品移到列表第一位（点商品时用） */
function moveProduceToFront(id) {
  const list = products.value
  const at = list.findIndex((p) => p.id === id)
  if (at <= 0) return
  const entry = list[at]
  products.value = [entry, ...list.filter((p) => p.id !== id)]
}

/** 点中一件商品：高亮 + 在左侧列表里置顶（信息在左侧面板里，不弹卡片） */
function selectProduce(entry, reorder = true) {
  if (pickedProduceId.value !== null) tintProduce(pickedProduceId.value, null)
  pickedProduceId.value = entry ? entry.id : null
  if (entry) {
    tintProduce(entry.id, ITEM_TINT)
    if (reorder) moveProduceToFront(entry.id)
  }
}

function clearProducePick() {
  if (pickedProduceId.value === null) return
  tintProduce(pickedProduceId.value, null)
  pickedProduceId.value = null
}

/** 展示模式下鼠标悬浮：商品上变小手 */
/** 展示模式：光标悬在商品 / 交互件上就变手型；悬停在可交互部件上直接点就能用 */
function updatePreviewHover(e) {
  const overProduce = !!pickProduceAt(e.clientX, e.clientY)
  const overInteractive = !overProduce && !!interactions?.hover(e.clientX, e.clientY)
  if (renderer) renderer.domElement.style.cursor = overProduce || overInteractive ? 'pointer' : 'default'
}

function onKeyDown(e) {
  // 展示模式：Esc 退出回面板
  if (previewMode.value) {
    if (e.key === 'Escape') exitPreview()
    return
  }
  if (step.value !== 2) return
  const tag = (e.target?.tagName || '').toLowerCase()
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return
  if (e.key === 'Delete' || e.key === 'Backspace') {
    const id = furniture?.selectedId.value
    if (id !== null && id !== undefined) {
      e.preventDefault()
      furniture.remove(id)
    }
  } else if (e.key === 'r' || e.key === 'R') {
    furniture?.rotateSelected()
  }
}

/* ------------------------------------------------------------ 拖动建筑 */
function toPointer(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect()
  pointer.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  )
  raycaster.setFromCamera(pointer, camera)
}

function insidePlatform(position) {
  // 建筑底面层中线限制在平面层范围内（往里收半个建筑），拖出平面层就变红并弹回去
  const rect = composition?.platformRect()
  if (!rect) return true
  const half = buildingHalf()
  return (
    position.x >= rect.minX + half.hx &&
    position.x <= rect.maxX - half.hx &&
    position.z >= rect.minZ + half.hz &&
    position.z <= rect.maxZ - half.hz
  )
}

/** 建筑底面层的半宽 / 半深（相对 holder 原点） */
function buildingHalf() {
  return composition?.buildingHalf?.() || { hx: BUILDING_SIZE / 2, hz: BUILDING_SIZE / 2 }
}

function tintBuilding(hex) {
  for (const m of buildingMats) {
    if (!m.emissive) continue
    if (hex === null) {
      m.emissive.setHex(0x000000)
      m.emissiveIntensity = 0
    } else {
      m.emissive.setHex(hex)
      m.emissiveIntensity = 0.4
    }
  }
}

/**
 * 指针按下（效果展示）：只记位置，点击在松开时判定（拖动了就是旋转视角）
 * 模型自带的互动（冰柜门、建筑门等）只在效果展示里生效，第 1/2/3 步不受影响
 */
function onPointerDown(e) {
  if (e.button !== 0) return
  if (previewMode.value) {
    previewClickFrom = { x: e.clientX, y: e.clientY }
    return
  }
  // 第三步：层板拾取由 Step3 组件自己接管画布事件，这里不管
  if (step.value >= 3) return
  // 第二步：拖的是家具 / 装饰，建筑不动
  if (step.value >= 2) {
    furniture?.pointerDown(e)
    return
  }
  if (!buildingHolder) return
  toPointer(e.clientX, e.clientY)
  const hit = raycaster.intersectObject(buildingHolder, true)[0]
  if (!hit) return

  // 底面层和平面层一样大时才不需要拖（现在 10 / 20，可以拖）
  dragging = true
  if (controls) controls.enabled = false      // 拖建筑时别同时转视角
  dragPlane.set(new THREE.Vector3(0, 1, 0), -platform.y)
  if (raycaster.ray.intersectPlane(dragPlane, dragPoint)) {
    _offset.set(
      buildingHolder.position.x - dragPoint.x,
      0,
      buildingHolder.position.z - dragPoint.z,
    )
  } else {
    _offset.set(0, 0, 0)
  }
  _lastValid.copy(buildingHolder.position)
  grid.visible = true // 平时不显示平面层网格，拖建筑时临时显示（方便对格子 / 看底面层多大）
  tintBuilding(0x35d38f)
  renderer.domElement.style.cursor = 'grabbing'
}

function onPointerMove(e) {
  lastPointer = { x: e.clientX, y: e.clientY }
  if (previewMode.value) {
    updatePreviewHover(e)
    return
  }
  if (step.value >= 3) return
  if (step.value >= 2) {
    furniture?.pointerMove(e)
    return
  }
  if (!dragging || !buildingHolder) return
  toPointer(e.clientX, e.clientY)
  if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return

  buildingHolder.position.x = dragPoint.x + _offset.x
  buildingHolder.position.z = dragPoint.z + _offset.z

  const valid = insidePlatform(buildingHolder.position)
  tintBuilding(valid ? 0x35d38f : 0xff4d4d)
  if (valid) _lastValid.copy(buildingHolder.position)
}

function onPointerUp(e) {
  if (previewMode.value) {
    const from = previewClickFrom
    previewClickFrom = null
    if (!from) return
    const x = e?.clientX ?? from.x
    const y = e?.clientY ?? from.y
    // 拖了就当旋转视角，不算点击
    if (Math.hypot(x - from.x, y - from.y) >= 6) return
    // 点中交互件（冰柜玻璃门等）：状态切换一次，动画自己跑完就停，与松开鼠标无关
    // 谁离相机更近就打谁：零食挡在交互件前面时选零食，交互件在前面才开合
    const produceHit = pickProduceHit(x, y)
    if (interactions?.click(x, y, produceHit ? produceHit.distance : null)) return
    selectProduce(produceHit ? produceHit.entry : null)
    return
  }
  if (step.value >= 3) return   // 层板点击由 Step3 处理
  if (step.value >= 2) {
    furniture?.pointerUp()
    return
  }
  if (!dragging || !buildingHolder) return
  dragging = false
  if (controls) controls.enabled = true
  if (grid) grid.visible = false // 拖完收起来（默认不显示）

  // 松手吸附到网格：和第 2 步放家具用的是同一个 settle（底层层对齐到格子线）
  const half = buildingHalf()
  const footprint = { minX: -half.hx, maxX: half.hx, minZ: -half.hz, maxZ: half.hz }
  const snapGrid = composition?.grid('outdoor', GRID_CELL.step1)
  const raw = { x: buildingHolder.position.x, z: buildingHolder.position.z }
  const snapped = snapGrid
    ? settle(snapGrid, EMPTY_OCCUPIED, BUILDING_ID, footprint, raw.x, raw.z)
    : null
  // 先试吸附后的位置，再试原来的位置（吸后出界就当没吸），都不行就退回上一个合法位置
  const target = [snapped, raw].filter(Boolean).find((pos) => insidePlatform(pos))

  if (!target) {
    buildingHolder.position.copy(_lastValid)
  } else {
    buildingHolder.position.x = target.x
    buildingHolder.position.z = target.z
  }
  buildingHolder.position.y = platform.y + 0.01
  tintBuilding(null)
  renderer.domElement.style.cursor = 'grab'
}

/* ------------------------------------------------------------ 选择 */
function pickModel(key,type) {
  type=='building' ? pickedBuilding.value = key : pickedScene.value = key
  syncShopData()
  buildComposition()
}

// 左侧面板实际占的宽度（px）：面板是子组件，取它的根元素
function panelReserve(w) {
  const host = el.value
  const panel = panelEl.value?.$el || panelEl.value
  if (!host || !panel) return Math.min(PANEL_RESERVE, w * 0.5)
  const right = panel.getBoundingClientRect().right - host.getBoundingClientRect().left
  return Math.min(Math.max(right + 12, 80), w * 0.5)
}
</script>

<template>
  <div ref="el" class="look">
    <!-- 第四步：效果展示（店铺名称 / 店内店外 / 搜索 / 商品列表） -->
    <Step4
      v-if="previewMode"
      ref="panelEl"
      :products="products"
      :template-of="templateOf"
      :shop="currentShop"
      @view-change="setPreviewView"
      @back="exitPreview"
    />

    <!-- 第一步 / 第二步：选场景建筑、选家具装饰 -->
    <Step12
      v-else-if="step <= 2"
      ref="panelEl"
      :step="step"
      :loading="loading"
      :scene-list="sceneList"
      :building-list="buildingList"
      :furniture-list="furnitureList"
      :decoration-list="decorationList"
      :template-of="templateOf"
      :picked-scene="pickedScene"
      :picked-building="pickedBuilding"
      @pick-scene="key=>pickModel(key,'scene')"
      @pick-building="key=>pickModel(key,'building')"
      @add-item="addFurniture"
      @next="confirmSelection"
      @next-layout="confirmLayout"
    />

    <!-- 第三步：摆放商品 -->
    <Step3
      v-else
      ref="panelEl"
      :produce="produce"
      :product-list="productList"
      :template-of="templateOf"
      @prev="prevStep"
      @confirm="confirmProducts"
    />

    <div class="tools">
      <DayNightToggle v-model:night="night" />
    </div>

    <!-- 第二步起：右下角楼层切换（从下到上依次 1 层、2 层…）；效果展示只在店内出现 -->
    <FloorSwitcher
      v-if="previewMode ? previewView === 'indoor' : step >= 2"
      v-model:active="activeFloor"
      :floors="floors"
      :night="night"
    />
  </div>
</template>

<style scoped lang="scss">
.look {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: $c-sky-day;
}

.look::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: $c-sky-night;
  opacity: $c-sky-night-opacity;
  transition: opacity 0.6s ease;
}

.look :deep(canvas) {
  position: relative;
  z-index: 1;
  display: block;
}

.tools {
  position: absolute;
  top: 14px;
  right: 14px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 8px;
}

</style>

