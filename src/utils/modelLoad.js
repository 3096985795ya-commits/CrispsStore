/**
 * 模型加载 + 场景合成
 *
 * 一、模型库：把 src/models/ 下的场景、建筑、家具、装饰、商品都读进来
 *   await loadModelLibrary({
 *     templates, itemTemplates, productTemplates,
 *     sceneList, buildingList, furnitureList, decorationList, productList,
 *     loading,
 *   })
 *   · .glb 文件读成 THREE.Scene；.js 文件取「默认导出 / 第一个函数导出」当工厂函数
 *   · 场景 / 建筑 → templates；家具 / 装饰 / 商品 → itemTemplates / productTemplates
 *   · 每个列表都是 [{ key, label }]，key 就是文件名
 *
 * 二、场景 + 建筑合成：createStoreComposition({...}) 拿到 composition，
 *   选好场景 / 建筑后 composition.build({...})，把两者缩放、对齐、拼起来
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { gridOverNodes, GRID_CELL } from './grid.js'
import { prepareGlbHouseDoors } from './glbHouseDoors.js'

// 文件表：.glb 取打包后的 URL，.js 取模块本身
const GLB_SCENES = import.meta.glob('../models/scenes/*.glb', {
  eager: true, query: '?url', import: 'default',
})
const GLB_BUILDINGS = import.meta.glob('../models/house/*.glb', {
  eager: true, query: '?url', import: 'default',
})
const GLB_FURNITURE = import.meta.glob('../models/furniture/*.glb', {
  eager: true, query: '?url', import: 'default',
})
const GLB_DECORATION = import.meta.glob('../models/decoration/*.glb', {
  eager: true, query: '?url', import: 'default',
})
const JS_SCENES = import.meta.glob('../models/scenes/*.js', { eager: true })
const JS_BUILDINGS = import.meta.glob('../models/house/*.js', { eager: true })
const JS_FURNITURE = import.meta.glob('../models/furniture/*.js', { eager: true })
const JS_DECORATION = import.meta.glob('../models/decoration/*.js', { eager: true })
const JS_PRODUCTS = import.meta.glob('../models/product/*.js', { eager: true })

/** 文件名当 key：../models/scenes/scene1.glb -> scene1 */
const keyOf = (path, ext) => path.split('/').pop().replace(ext, '')

/** 取模块里的工厂函数：默认导出，或第一个函数导出 */
function factoryOf(mod) {
  return (
    (typeof mod.default === 'function' && mod.default) ||
    Object.values(mod).find((v) => typeof v === 'function') ||
    null
  )
}

/** 程序生成的模型（.js）：工厂函数返回一个 Object3D */
function loadJsModels(mods, list, add, options, skip) {
  for (const [path, mod] of Object.entries(mods)) {
    const key = keyOf(path, /\.js$/i)
    if (skip?.(key)) continue
    const factory = factoryOf(mod)
    if (!factory) {
      console.warn('[models] 没有生成函数', path)
      continue
    }
    try {
      const obj = factory(options)
      add(key, obj, mod.name || key)
      list.value.push({ key, label: mod.name || key })
    } catch (error) {
      console.error('[models] 生成失败', path, error)
    }
  }
  list.value.sort((a, b) => a.key.localeCompare(b.key))
}

/** .glb 模型：名称优先用 glTF 里写的 userData.name（extras），其次场景名，最后文件名 */
async function loadGlbModels(files, list, add) {
  const loader = new GLTFLoader()
  // glb 里的几何体用 EXT_meshopt_compression 压过（几 MB 降到几百 KB），
  // 解码器是 three 自带的纯 JS 模块，不用另外放 .wasm 文件
  loader.setMeshoptDecoder(MeshoptDecoder)
  for (const [path, url] of Object.entries(files)) {
    const key = keyOf(path, /\.glb$/i)
    try {
      const gltf = await loader.loadAsync(url)
      const label = gltf.scene.userData?.name || gltf.scene.name || key
      gltf.scene.userData = { ...(gltf.scene.userData || {}), label }
      add(key, gltf.scene, label)
      list.value.push({ key, label })
    } catch (error) {
      console.error('[models] 加载失败', path, error)
    }
  }
  list.value.sort((a, b) => a.key.localeCompare(b.key))
}

/**
 * 读整个模型库（家具 / 装饰 / 商品只有模板和缩略图，不进场景）
 * @param {object} lib
 * @param {Map} lib.templates 场景 / 建筑模板
 * @param {Map} lib.itemTemplates 家具 / 装饰模板
 * @param {Map} lib.productTemplates 商品模板
 * @param {import('vue').Ref} lib.sceneList
 * @param {import('vue').Ref} lib.buildingList
 * @param {import('vue').Ref} lib.furnitureList
 * @param {import('vue').Ref} lib.decorationList
 * @param {import('vue').Ref} lib.productList
 * @param {import('vue').Ref<boolean>} lib.loading 读完后置为 false
 */
export async function loadModelLibrary(lib) {
  const { templates, itemTemplates, productTemplates } = lib
  const { sceneList, buildingList, furnitureList, decorationList, productList, loading } = lib

  // 场景：.glb 优先，其次 .js
  await loadGlbModels(GLB_SCENES, sceneList, (key, obj) => templates.set(key, obj))
  // .glb 建筑的门没有交互命名：读进来后补上（.js 建筑直接写在模型里）
  await loadGlbModels(GLB_BUILDINGS, buildingList, (key, obj) => {
    prepareGlbHouseDoors(key, obj)
    templates.set(key, obj)
  })

  loadJsModels(
    JS_SCENES,
    sceneList,
    (key, obj) => templates.set(key, obj),
    // 关掉模型自带的灯光：场景本身已经有一套灯 + 昼夜主题，叠在一起会过曝
    { lights: false },
    // 已经有同名 .glb 时以 .glb 为准
    (key) => templates.has(key),
  )
  loadJsModels(JS_BUILDINGS, buildingList, (key, obj) => templates.set(key, obj))

  // 家具 / 装饰 / 商品：模板进各自的 Map
  loadJsModels(JS_FURNITURE, furnitureList, (key, obj, label) => {
    obj.userData = { ...(obj.userData || {}), label }
    itemTemplates.set(key, obj)
  })
  loadJsModels(JS_DECORATION, decorationList, (key, obj, label) => {
    obj.userData = { ...(obj.userData || {}), label }
    itemTemplates.set(key, obj)
  })
  loadJsModels(JS_PRODUCTS, productList, (key, obj, label) => {
    obj.userData = { ...(obj.userData || {}), label }
    productTemplates.set(key, obj)
  })
  await loadGlbModels(GLB_FURNITURE, furnitureList, (key, obj) => itemTemplates.set(key, obj))
  await loadGlbModels(GLB_DECORATION, decorationList, (key, obj) => itemTemplates.set(key, obj))

  loading.value = false
}

/* ------------------------------------------------ 摆放网格：按 plane_layer 的形状裁格 */
/* 场景平台和建筑室内地板用的是同一套逻辑（utils/grid.js）：
   在平面层矩形里铺 1 米网格，再按平面层的几何把没整格盖到的格子剔掉。 */

/**
 * 场景 + 建筑合成（纯 three.js 逻辑，不进组件）
 *
 * 约定：
 *   · 场景的「平面层 plane_layer」按真实尺寸用（模型里就是按接近 20×20 做的，不再缩放）
 *   · 格子网格只铺在平面层的范围内，绝不越界
 *   · 建筑可以有**多块** plane_layer（多个房间 / 几块楼板 / 多层楼）：
 *     第二步把它们全部显示，按高度分成楼层；同一层多块合并算，上下层分开算占位
 *   · 建筑默认不缩放：用模型自带尺寸（1 单位 = 1 米），居中贴到平台中心
 *     （fitBuilding 为 true 时才把底面层缩到 buildingSize）
 *
 * Home 启动时调 createStoreComposition({...}) 拿到 composition，
 * 选好场景 / 建筑后调 composition.build({...})；
 * 合成结果（holder / 室内信息 / 平台）由 Home 保管 —— 面板会卸载，场景不能跟着走。
 *
 * 用法：
 *   const composition = createStoreComposition({ getWorld, templates, buildingSize })
 *   composition.build({ sceneKey, buildingKey, layoutMode, relayout, frame })
 *   composition.setLayoutMode(true)   // 第二步起只留所有 plane_layer
 *   composition.levels()              // 楼层（按高度分组的平面层）
 *   composition.floorRect() / limitRect()        // 室内地板 / 允许摆放的范围（并集）
 *   composition.floorYAt(x, z, hintY) / levelAt(x, z, hintY)   // 地面高度 / 第几层
 */

export function createStoreComposition({
  getWorld, // () => THREE.Group，模型都挂在它下面
  templates, // Map：场景 / 建筑模板
  buildingSize, // 建筑底面层边长（米）
  fitBuilding = true, // 是否把建筑底面层缩到 buildingSize；false = 模型是多大就显示多大
}) {
  let sceneHolder = null;
  let buildingHolder = null;
  let buildingMats = [];
  let roomInfo = null;
  let platform = { x: 0, z: 0, y: 0 };
  let platformRectValue = null; // 平面层在世界坐标里的矩形（网格就铺在它里面）
  let scenePlaneRef = null; // 场景的 plane_layer（室外网格按它的形状裁）
  let floorNodeRefs = []; // 建筑自己的所有 plane_layer（室内地板节点，可能有多块 / 多层）
  const gridCache = new Map(); // `${kind}|${cell}|${位置}|${层}` -> 算好的网格
  let levelCacheKey = ''; // 楼层分组的缓存 key（建筑位置变化时才重算）
  let levelCache = []; // [{ nodes, minX, maxX, minZ, maxZ, y }] 按高度分组的平面层
  let activeFloorLevel = -1; // 当前选中的楼层（-1 = 不按楼层处理，全部显示）
  const planeDefaults = new Map(); // plane_layer → 模型里原本的 visible（隐藏后要能恢复）
  let hiddenForLayout = []; // 第二步起被临时藏起来的建筑部件

  /** 只从场景里摘掉（几何体 / 材质和模板共享，不能 dispose） */
  function clearHolder(holder) {
    if (!holder) return;
    getWorld()?.remove(holder);
  }

  /** 只处理可见的网格（建筑只留平面层，其它都隐藏了），材质克隆一份方便单独染色 */
  function materialsOf(root) {
    const list = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (Array.isArray(o.material)) {
        o.material = o.material.map((m) => m.clone());
        list.push(...o.material);
      } else {
        o.material = o.material.clone();
        list.push(o.material);
      }
      o.castShadow = true;
      o.receiveShadow = true;
    });
    return list;
  }

  /** 模型里的所有「平面层」（统一命名为 plane_layer，一个建筑可能有多块） */
  function findPlaneLayers(root) {
    const list = [];
    root.traverse((o) => {
      if (o.name === "plane_layer") list.push(o);
    });
    return list;
  }

  /**
   * 建筑的平面层按高度分组 = 楼层：
   *   同一层的多块 plane_layer（多个房间 / 几块拼起来的楼板）归为一个楼层，
   *   不同高度的（上下楼）是不同楼层，家具占位表按楼层分开算。
   * 建筑位置可以先拖，所以每天层信息跟着位置缓存。
   */
  function levels() {
    if (!buildingHolder) return [];
    const p = buildingHolder.position;
    const key = `${p.x.toFixed(3)}|${p.y.toFixed(3)}|${p.z.toFixed(3)}`;
    if (key === levelCacheKey) return levelCache;

    const out = [];
    for (const node of floorNodeRefs) {
      const box = new THREE.Box3().setFromObject(node);
      if (box.isEmpty()) continue;
      const y = box.max.y;
      const same = out.find((lv) => Math.abs(lv.y - y) < 0.02);
      if (same) {
        same.nodes.push(node);
        same.minX = Math.min(same.minX, box.min.x);
        same.maxX = Math.max(same.maxX, box.max.x);
        same.minZ = Math.min(same.minZ, box.min.z);
        same.maxZ = Math.max(same.maxZ, box.max.z);
      } else {
        out.push({
          nodes: [node],
          minX: box.min.x,
          maxX: box.max.x,
          minZ: box.min.z,
          maxZ: box.max.z,
          y,
        });
      }
    }
    out.sort((a, b) => a.y - b.y);
    levelCacheKey = key;
    levelCache = out;
    return out;
  }

  /** 一组楼层的水平并集矩形 */
  function unionRect(list, y) {
    return {
      minX: Math.min(...list.map((lv) => lv.minX)),
      maxX: Math.max(...list.map((lv) => lv.maxX)),
      minZ: Math.min(...list.map((lv) => lv.minZ)),
      maxZ: Math.max(...list.map((lv) => lv.maxZ)),
      y,
    };
  }

  /**
   * 第 2/3 步切楼层（level = 当前楼层次；-1 = 不按楼层处理，第 1 步 / 效果展示）：
   *   · 建筑：**只显示当前选中层**的 plane_layer，其它层的平面层都隐藏
   *   · 场景的 plane_layer 算作 1 层（地面层）：只在选 1 层时显示
   */
  function setFloorView(level = -1) {
    activeFloorLevel = level;
    applyFloorView();
  }

  /** 把楼层可见性应用到平面层 */
  function applyFloorView() {
    const list = levels();
    // activeFloorLevel < 0 = 不按楼层处理（第 1 步 / 店外展示）：全部显示
    // 否则只显示这一层的平面层（第 2/3 步、店内的效果展示）
    for (let index = 0; index < list.length; index += 1) {
      const show = activeFloorLevel < 0 || index === activeFloorLevel;
      for (const node of list[index].nodes) {
        node.visible = show && planeDefaults.get(node) !== false;
      }
    }
    // 场景平面层：算 1 层，只在选 1 层（或全部显示）时出来
    if (scenePlaneRef) {
      const showScene = activeFloorLevel <= 0;
      scenePlaneRef.visible = showScene && planeDefaults.get(scenePlaneRef) !== false;
    }
  }

  /**
   * 第一步：整栋建筑都显示
   * 第二 / 第三步：只留所有 plane_layer（多块 / 多层都显示），没有 plane_layer 就什么都不显示
   * 其它（墙、屋顶、门窗…）全部隐藏
   */
  function setLayoutMode(onlyPlane) {
    if (!buildingHolder) return;

    if (!onlyPlane) {
      for (const o of hiddenForLayout) o.visible = true;
      hiddenForLayout = [];
      applyFloorView();
      return;
    }

    if (hiddenForLayout.length) {
      applyFloorView();
      return;
    }

    // 除了平面层（含它们的祖先、子孙），其余全部隐藏
    const keep = new Set();
    for (const plane of findPlaneLayers(buildingHolder)) {
      let node = plane;
      while (node && node !== buildingHolder) {
        keep.add(node);
        node = node.parent;
      }
      plane.traverse((o) => keep.add(o));
    }

    buildingHolder.traverse((o) => {
      if (o === buildingHolder || keep.has(o) || !o.visible) return;
      o.visible = false;
      hiddenForLayout.push(o);
    });

    // 楼层可见性（第 2/3 步：只显示当前层）
    applyFloorView();
  }

  /** 室内地板的世界高度（最低那层 = 地面；取景 / 室内相机用它） */
  function floorY() {
    const list = levels();
    if (list.length) return list[0].y;
    if (!roomInfo || !buildingHolder) return platform.y + 0.01;
    return buildingHolder.position.y + roomInfo.floorOffset;
  }

  /** 没有 plane_layer 时，退回旧逻辑的室内矩形（底面层 / 限位盒） */
  function fallbackRect() {
    if (!roomInfo || !buildingHolder) return null;
    const { x, z } = buildingHolder.position;
    return {
      minX: x + roomInfo.minX,
      maxX: x + roomInfo.maxX,
      minZ: z + roomInfo.minZ,
      maxZ: z + roomInfo.maxZ,
      y: floorY(),
    };
  }

  /** 所有平面层的水平并集矩形（室内地板范围）；没有建筑时返回 null */
  function floorRect() {
    const list = levels();
    if (!list.length) return fallbackRect();
    return unionRect(list, list[0].y);
  }

  /** 允许摆放的范围（所有 plane_layer 的并集，没有就用墙体 / 底面层）的世界矩形 */
  function limitRect() {
    const list = levels();
    if (list.length) return unionRect(list, list[0].y);
    if (!roomInfo || !buildingHolder) return null;
    const { x, z } = buildingHolder.position;
    return {
      minX: x + roomInfo.limitMinX,
      maxX: x + roomInfo.limitMaxX,
      minZ: z + roomInfo.limitMinZ,
      maxZ: z + roomInfo.limitMaxZ,
    };
  }

  /**
   * 这个位置属于第几层（levels() 的下标）：
   *   hintY 传物件当前坐标时，就留在“离它最近的那层”——上下楼层叠在一起也不会跑到另一层去；
   *   不传 hintY 就取最低那层（地面）。
   * 不在任何平面层的水平范围内返回 -1。
   */
  function levelAt(x, z, hintY = null) {
    const list = levels();
    if (!list.length) return -1;
    const hits = [];
    list.forEach((lv, index) => {
      if (x < lv.minX || x > lv.maxX || z < lv.minZ || z > lv.maxZ) return;
      hits.push(index);
    });
    if (!hits.length) return -1;
    if (hintY == null) return hits[0]; // levels 已按高度升序
    return hits.reduce((best, i) => (
      Math.abs(list[i].y - hintY) < Math.abs(list[best].y - hintY) ? i : best
    ), hits[0]);
  }

  /**
   * 某个位置的地面高度（家具 / 装饰落点用它）：
   *   多层建筑取 hintY 最近的那层；不传就取最低那层；不在任何平面层上就退回地面 / 室外平台
   */
  function floorYAt(x, z, hintY = null) {
    const list = levels();
    if (!list.length) return floorY();
    const index = levelAt(x, z, hintY);
    if (index >= 0) return list[index].y;
    // 不在任何平面层上：还在室内并集范围里就用地面层，跑到建筑外就用平台面
    const rect = floorRect();
    const indoor = rect && x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
    return indoor ? floorY() : platform.y;
  }

  /**
   * 取一份网格（唯一入口，尺寸共用一个方法）：
   *   kind = 'outdoor'（场景 plane_layer 上铺）| 'indoor'（建筑 plane_layer 上铺）
   *   cell = 格子边长（GRID_CELL.step1 / furniture / produce / preview）
   *   level = 楼层次（levels() 下标）；不传 / -1 = 所有平面层合起来（相台 / 室内相机夹位置用）
   * 形状按 plane_layer 的几何裁（圆形 / 不规则室面也能裁）；多块平面层取并集。
   * 同一份网格按需算一次就缓存；室内跟着建筑位置走，位置变了才重算。
   */
  function grid(kind, cell = GRID_CELL.furniture, level = -1) {
    const pos = kind === 'indoor' && buildingHolder ? buildingHolder.position : { x: 0, z: 0 };
    const key = `${kind}|${cell}|${pos.x.toFixed(3)}|${pos.z.toFixed(3)}|${level}`;
    if (gridCache.has(key)) return gridCache.get(key);

    let rect = null;
    let nodes = [];
    if (kind === 'indoor') {
      const list = levels();
      if (list.length) {
        const picked = level >= 0 && list[level] ? [list[level]] : list;
        rect = unionRect(picked, picked[0].y);
        nodes = picked.flatMap((lv) => lv.nodes);
      } else if (floorNodeRefs.length) {
        // 有平面层但取不到楼层（比如几何为空）：退回它的包围盒
        nodes = floorNodeRefs;
        const box = new THREE.Box3().setFromObject(nodes[0]);
        rect = box.isEmpty() ? null : {
          minX: box.min.x,
          maxX: box.max.x,
          minZ: box.min.z,
          maxZ: box.max.z,
          y: box.max.y,
        };
      }
    } else if (scenePlaneRef) {
      nodes = [scenePlaneRef];
      const box = new THREE.Box3().setFromObject(scenePlaneRef);
      rect = box.isEmpty() ? null : {
        minX: box.min.x,
        maxX: box.max.x,
        minZ: box.min.z,
        maxZ: box.max.z,
        y: box.max.y,
      };
    }

    const g = rect ? gridOverNodes(nodes, rect, cell) : null;
    gridCache.set(key, g);
    return g;
  }

  /**
   * 某一层“显示中”的平面层：建筑的该层平面层 + （1 层时的）场景平面层
   * （第 2/3 步新摆件就往这些显示中的平面层上放）
   */
  function planesAt(level = 0) {
    const list = levels();
    const info = list[level];
    const nodes = info ? [...info.nodes] : [];
    if (level <= 0 && scenePlaneRef) nodes.push(scenePlaneRef);
    return nodes;
  }

  /** 某块平面层的顶面高度（世界坐标） */
  function planeTopOf(node) {
    if (!node) return null;
    const box = new THREE.Box3().setFromObject(node);
    return box.isEmpty() ? null : box.max.y;
  }

  /**
   * 这个点是不是在建筑的平面层（室内地板）范围里：效果展示的室内相机用它夹位置
   * （圆形 / 不规则室内、多块 / 多层平面层也能正确判断，不是简单地看包围盒）
   * level >= 0 时只看那一层（效果展示里选楼层后，相机只在这一层里活动）
   */
  function roomContains(x, z, level = -1) {
    if (!floorNodeRefs.length) return true // 没 plane_layer 的模型不做额外限制
    const g = grid('indoor', 0.2, level)
    if (!g) return true
    const c = Math.floor((x - g.originX) / g.cell)
    const r = Math.floor((z - g.originZ) / g.cell)
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return false
    return !g.usable || g.usable.has(`${c},${r}`)
  }

  /** 某一层平面层的世界矩形（室内相机取景 / 夹位用） */
  function levelRect(level = 0) {
    const info = levels()[level]
    if (!info) return null
    return { minX: info.minX, maxX: info.maxX, minZ: info.minZ, maxZ: info.maxZ, y: info.y }
  }

  /**
   * 选好场景 / 建筑后合成：场景圆台缩放到 20×20，建筑底面层缩放到 10×10 并居中贴上去
   * @param {string} sceneKey 场景模板 key
   * @param {string} buildingKey 建筑模板 key（空 / 找不到就只摆场景）
   * @param {boolean} layoutMode 是否「只留平面层」（第二步起为 true）
   * @param {() => void} relayout 合成后重新擺放家具（取景由调用方在 build 之后自己做）
   */
  function build({ sceneKey, buildingKey, layoutMode, relayout }) {
    const world = getWorld();
    if (!world) return;

    clearHolder(buildingHolder);
    clearHolder(sceneHolder);
    buildingHolder = null;
    sceneHolder = null;
    buildingMats = [];
    roomInfo = null;
    scenePlaneRef = null;
    floorNodeRefs = [];
    levelCacheKey = "";
    levelCache = [];
    activeFloorLevel = -1;
    planeDefaults.clear();
    gridCache.clear();
    hiddenForLayout = [];

    const sceneTpl = templates.get(sceneKey);
    if (!sceneTpl) {
      // 还没选场景（只选了建筑）：建筑照样单独显示在原点，方便先看它多大
      platform = { x: 0, z: 0, y: 0 };
      platformRectValue = null;
    } else {
      /* ---------- 场景：直接用模型自带尺寸，圆台顶面 = 平面层 ---------- */
      sceneHolder = new THREE.Group();
      const sceneClone = sceneTpl.clone(true);
      sceneHolder.add(sceneClone);
      world.add(sceneHolder);
      sceneHolder.updateMatrixWorld(true);

      const planeLayer = findPlaneLayers(sceneClone)[0];

      // 不再缩放：平面层在模型里就是接近 20×20 的；只把整个场景在水平面上居中，
      // 让圆台（旋转轴）落在坐标原点附近。
      const sceneBox = new THREE.Box3().setFromObject(sceneClone);
      const sceneCenter = sceneBox.getCenter(new THREE.Vector3());
      sceneClone.position.x -= sceneCenter.x;
      sceneClone.position.z -= sceneCenter.z;
      sceneHolder.updateMatrixWorld(true);

      const deckBox = new THREE.Box3().setFromObject(planeLayer || sceneClone);
      // 平面层的中心 = 平台中心（平面层不一定在原点，比如沙滩靠左的位置），高度取平面层顶面
      platform = {
        x: (deckBox.min.x + deckBox.max.x) / 2,
        z: (deckBox.min.z + deckBox.max.z) / 2,
        y: deckBox.max.y,
      };
      platformRectValue = {
        minX: deckBox.min.x,
        maxX: deckBox.max.x,
        minZ: deckBox.min.z,
        maxZ: deckBox.max.z,
        y: deckBox.max.y,
      };

      // 室外网格：铺在平面层矩形里，再按平面层几何裁掉没盖到的格子（圆盘 → 圆形网格）
      scenePlaneRef = planeLayer || null;
      if (scenePlaneRef) planeDefaults.set(scenePlaneRef, scenePlaneRef.visible);
    }

    /* ---------- 建筑：底面层缩放到和平面层一样大，居中对接上去 ---------- */
    const buildingTpl = templates.get(buildingKey);
    if (!buildingTpl) {
      relayout?.();
      return;
    }

    buildingHolder = new THREE.Group();
    const buildingClone = buildingTpl.clone(true);
    buildingHolder.add(buildingClone);
    buildingHolder.updateMatrixWorld(true);

    const rawBuildingBox = new THREE.Box3().setFromObject(buildingClone);

    // 缩放参考用的是建筑的「底面层」，不是整个包围盒（伞盖、屋顶这些可以伸出去）
    // 底面层统一命名为 base_layer，优先按名字取它的包围盒；
    // 老模型没有这个名字时，退回「只统计最底部那一层的网格」的几何判断
    const rawHeight = rawBuildingBox.max.y - rawBuildingBox.min.y;
    const baseTopY = rawBuildingBox.min.y + Math.max(0.12, rawHeight * 0.03);
    const baseSlabH = Math.max(0.6, rawHeight * 0.18); // 底板不会很高，墙/柱子排除
    const baseBox = new THREE.Box3();
    const namedBase = buildingClone.getObjectByName("base_layer");
    if (namedBase) {
      baseBox.setFromObject(namedBase);
    } else {
      buildingClone.traverse((o) => {
        if (!o.isMesh) return;
        const b = new THREE.Box3().setFromObject(o);
        if (b.min.y > baseTopY + 1e-4) return; // 不在最底下那一层
        if (b.max.y - b.min.y > baseSlabH) return; // 是一整面墙/整根柱子，不是底板
        baseBox.union(b);
      });
    }
    const baseSource = baseBox.isEmpty() ? rawBuildingBox : baseBox;
    const rawFootprint = Math.max(
      baseSource.max.x - baseSource.min.x,
      baseSource.max.z - baseSource.min.z,
      buildingSize * 0.001,
    );
    const baseSpanX = baseSource.max.x - baseSource.min.x;
    const baseSpanZ = baseSource.max.z - baseSource.min.z;
    buildingClone.position.set(
      -(baseSource.min.x + baseSource.max.x) / 2,
      -rawBuildingBox.min.y,
      -(baseSource.min.z + baseSource.max.z) / 2,
    );
    // 是否把底面层缩到 buildingSize：false 时按模型原尺寸显示（1 单位 = 1 米）
    const scale = fitBuilding ? buildingSize / rawFootprint : 1;
    buildingHolder.scale.setScalar(scale);
    console.info(
      `[建筑] ${buildingKey || ""} 底面层 ${baseSpanX.toFixed(2)} × ${baseSpanZ.toFixed(2)} m，显示缩放 ×${scale.toFixed(3)}`,
    );
    // 抬高 1cm：底面和圆台顶面不共面，不会闪烁
    buildingHolder.position.set(platform.x, platform.y + 0.01, platform.z);
    world.add(buildingHolder);

    // 室内地板：模型里如果有名为 plane_layer 的节点（和场景的平面层同一套命名），
    // 它的范围（墙以内）就是允许摆放的范围，顶面就是室内地面高度；
    // 没有 plane_layer 才退回底面层（范围 / 高度都用底面层）。
    // 存的是「相对建筑 holder」的尺寸，因为建筑可以被拖走，用的时候再拼上当前位置。
    const baseHalfX = Math.max((baseSpanX * scale) / 2, 0.5);
    const baseHalfZ = Math.max((baseSpanZ * scale) / 2, 0.5);
    // 底面层识别失败时会退回整个包围盒，那种情况下把“地板”压到 35% 高度以内，
    // 不然家具会被搁到屋顶上
    const floorLocal = Math.min(baseSource.max.y - rawBuildingBox.min.y, rawHeight * 0.35);

    // 布局平面 = 底面层（视觉上就是那块板，不会悬空）；
    // 真正允许摆放的范围（limit）= plane_layer，没找到就用墙体范围，两者都没有才用底面层。
    buildingHolder.updateMatrixWorld(true);

    // 允许摆放的范围：所有 plane_layer 的并集 → 墙体（往里收一个墙厚）
    let limitBox = null;
    const floorNodes = findPlaneLayers(buildingClone).filter((node) => {
      const box = new THREE.Box3().setFromObject(node);
      return !box.isEmpty() && box.max.x - box.min.x > 0.1 && box.max.z - box.min.z > 0.1;
    });
    for (const node of floorNodes) limitBox = limitBox ? limitBox.union(new THREE.Box3().setFromObject(node)) : new THREE.Box3().setFromObject(node);
    // 有 plane_layer 时，室内网格就按它们的几何裁格（多块 / 多层都保留）
    floorNodeRefs = limitBox ? floorNodes : [];
    for (const node of floorNodeRefs) planeDefaults.set(node, node.visible);
    if (!limitBox) {
      let wallNode = null;
      buildingClone.traverse((o) => {
        if (wallNode || !o.name || !/wall|墙/i.test(o.name)) return;
        wallNode = o;
      });
      if (wallNode) {
        const box = new THREE.Box3().setFromObject(wallNode);
        if (!box.isEmpty() && box.max.x - box.min.x > 0.5 && box.max.z - box.min.z > 0.5) {
          limitBox = box.expandByScalar(-0.15); // 往里收一个墙厚
        }
      }
    }
    // 楼层分组缓存重新算（平面层节点 / 位置变了）
    levelCacheKey = "";
    levelCache = [];
    if (floorNodeRefs.length) {
      console.info(`[建筑] ${buildingKey || ""} 平面层 ${floorNodeRefs.length} 块，楼层 ${levels().length} 层`);
    }

    const holderPos = buildingHolder.position;
    // 室内地面高度：模型里有 plane_layer 就用它的顶面（家具就摆在这上面，和地板严丝合缝）；
    // 没有 plane_layer 才退回底面层顶面
    const floorOffsetValue = limitBox
      ? limitBox.max.y - holderPos.y
      : floorLocal * scale;
    roomInfo = {
      // 布局平面（底面层）矩形，相对 buildingHolder 的水平偏移
      minX: -baseHalfX,
      maxX: baseHalfX,
      minZ: -baseHalfZ,
      maxZ: baseHalfZ,
      floorOffset: floorOffsetValue,
      // 允许摆放的范围（plane_layer / 墙体），没有就用底面层
      limitMinX: limitBox ? limitBox.min.x - holderPos.x : -baseHalfX,
      limitMaxX: limitBox ? limitBox.max.x - holderPos.x : baseHalfX,
      limitMinZ: limitBox ? limitBox.min.z - holderPos.z : -baseHalfZ,
      limitMaxZ: limitBox ? limitBox.max.z - holderPos.z : baseHalfZ,
    };

    // 建筑只留平面层（第二步起），然后只给可见的材质做克隆
    setLayoutMode(layoutMode);
    buildingMats = materialsOf(buildingHolder);
    relayout?.();
  }

  return {
    build,
    setLayoutMode,
    floorY,
    /** 建筑底面层相对 holder 的半宽半深（拖拽限位用） */
    buildingHalf: () => ({
      hx: roomInfo ? roomInfo.maxX : buildingSize / 2,
      hz: roomInfo ? roomInfo.maxZ : buildingSize / 2,
    }),
    floorRect,
    limitRect,
    grid,
    roomContains,
    /** 某一层平面层的世界矩形（室内相机用） */
    levelRect,
    /** 某一层显示中的平面层（建筑的该层 + 1 层时的场景平面层） */
    planesAt,
    /** 某块平面层的顶面高度（世界坐标） */
    planeTopOf,
    /** 第 2/3 步切楼层：建筑平面层始终全部显示，场景平面层只在 1 层显示；level < 0 = 不按楼层处理 */
    setFloorView,
    /** 该位置属于第几层（多个 plane_layer / 多层建筑用）；不在任何平面层上返回 -1 */
    levelAt,
    /** 该位置的地面高度（hintY = 当前高度，多层建筑时用来“留在这一层”） */
    floorYAt,
    /** 楼层信息（按高度分组的平面层：nodes + 水平矩形 + 顶面高度） */
    levels,
    platformRect: () => platformRectValue,
    get sceneHolder() {
      return sceneHolder;
    },
    get buildingHolder() {
      return buildingHolder;
    },
    get buildingMats() {
      return buildingMats;
    },
    get platform() {
      return platform;
    },
  };
}
