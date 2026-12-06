/**
 * 商品上架（第三步，纯 three.js 逻辑，不进组件）
 *
 * Home 启动时调 createProducePlacement({...}) 拿到实例（存活整个页面），
 * Step3 面板挂载时 activate() 接管画布指针事件、卸载时 deactivate()；
 * 这样进第 4 步（panel 卸载）时场景里的商品和选中状态都还在。
 *
 * 外部（Home）用到：
 *   products            Ref  已上架商品 [{ id, key, label, price, where, area }]
 *   layerOfProduct(id)  商品所在的层板（存盘时算下标用）
 *   clearLayerFill(layer)  删家具时顺手清掉层板上的商品
 *   groups() / findGroup(id) 展示模式里给商品染色的模型组
 *   restore(list)       恢复草稿：[{ layer, key, label, price }]
 */
import * as THREE from "three";
import { computed, ref } from "vue";
import { ElMessageBox } from "element-plus";
import { fillPlane, GRID_CELL } from "./grid.js";

export function createProducePlacement({
  products, // Ref：已上架商品（Home 保管，第 4 步也要用）
  layerAt, // (clientX, clientY) => layer | null：光标下的层板
  itemLabelOf, // (layer) => string：层板所属家具名
  areaAt, // (x, z) => 'indoor' | 'outdoor'
  templateOf, // (key) => Object3D | null：商品模板
  productLabel, // (key) => string：商品自带名
  getCanvas, // () => HTMLCanvasElement | null
  setCursor, // (cursor) => void
  onChange, // () => void：数据变了（存盘）
  layerName = "produce_layer",
  layerCell = GRID_CELL.produce, // 层板按 0.01×0.01 的网格铺商品
  itemGap = 0.02, // 摆开一点，商品之间留 2cm 间隙，别铺得满满的
  tint = 0x35d38f, // 层板高亮色
  tintIntensity = 0.35,
}) {
  /* ------------------------------------------------------------ 面板状态 */
  const selectedProductId = ref(null); // 当前选中的已上架商品 id
  const pickedLayerLabel = ref(""); // 当前选中的层板名
  const produceKey = ref(""); // 待上架商品 key
  const produceName = ref(""); // 自定义商品名
  const producePrice = ref(""); // 定价
  // 商品 / 层板 / 定价都齐了才允许确认
  const canConfirm = computed(
    () =>
      !!produceKey.value &&
      !!pickedLayerLabel.value &&
      String(producePrice.value ?? "").trim() !== "",
  );

  /* ------------------------------------------------------------ 3D 状态 */
  let hoverLayer = null; // 鼠标悬停的层板
  let pickedLayers = []; // 已选中的层板（Ctrl / Cmd 点击可多选）
  let layerClickFrom = null; // 按下位置，用来区分点击和拖拽旋转
  let productSeq = 0; // 已上架商品的自增 id
  const fillByLayer = new Map(); // layer -> { group, entryId }

  /* ------------------------------------------------------------ 层板 */
  /**
   * 高亮面：隐形层板 / 铁丝网只染材质看不出来，额外盖一层半透明色面
   * （宽度/厚度都在层板自己的局部坐标里，斜层板也跟着走）
   */
  function highlightOf(layer) {
    if (layer.userData.__highlight) return layer.userData.__highlight
    layer.geometry?.computeBoundingBox?.()
    const bb = layer.geometry?.boundingBox
    if (!bb) return null
    const w = bb.max.x - bb.min.x
    const d = bb.max.z - bb.min.z
    if (!(w > 1e-3 && d > 1e-3)) return null

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: tint,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    plane.name = '__layer_highlight'
    plane.position.set((bb.min.x + bb.max.x) / 2, bb.max.y + 0.002, (bb.min.z + bb.max.z) / 2)
    plane.userData.noTint = true
    plane.renderOrder = 3
    plane.visible = false
    layer.add(plane)
    layer.userData.__highlight = plane
    return plane
  }

  /**
   * 给一块层板染色（每层材质独立，不影响别的层；层板上摆的商品不染）
   * produce_layer 有时只是一块隐形平面（冰柜格子、网篮里），这种情况：
   *   1) 把外面那层可见的板 / 笼子一起染上；
   *   2) 再盖一层半透明色面，选中的范围一目了然。
   */
  function tintLayer(layer, hex, intensity = 0.3) {
    if (!layer) return;
    const targets = [];
    layer.traverse((o) => {
      if (o.isMesh && o.name !== '__layer_highlight') targets.push(o);
    });
    const visible = targets.filter((o) => o.material?.visible !== false);
    const listToTint = visible.length ? targets : [...targets, ...standInMeshes(layer)];

    for (const o of listToTint) {
      if (!o.isMesh || o.userData.noTint) continue;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m?.emissive) continue;
        if (hex === null) {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        } else {
          m.emissive.setHex(hex);
          m.emissiveIntensity = intensity;
        }
      }
    }

    // 半透明高亮面：悬停淡一点，选中浓一点
    const hl = highlightOf(layer);
    if (hl) {
      hl.visible = hex !== null;
      hl.material.opacity = intensity >= 0.3 ? 0.34 : 0.2;
    }
  }

  /** 隐形层板的高亮替身：往上找最近的、带可见网格的那一层（笼子 / 网篮 / 板） */
  function standInMeshes(layer) {
    const out = [];
    let node = layer.parent;
    for (let i = 0; i < 3 && node; i += 1) {
      node.traverse((o) => {
        if (o.isMesh && o.material?.visible !== false && !o.userData.noTint) out.push(o);
      });
      if (out.length) break;
      node = node.parent;
    }
    return out;
  }

  /** 层板的显示名：「家具名 · 位置」（模型里的 label 只写位置，家具名自动拼上去） */
  function layerTitle(layer) {
    if (!layer) return "";
    const own = String(layer.userData?.label || "").trim();
    const item = String(itemLabelOf(layer) || "").trim();
    if (own && item && !own.includes(item)) return `${item} · ${own}`;
    return own || item || layerName;
  }

  /** 鼠标移动：悬停效果（手型 + 淡绿色） */
  function updateHover(e) {
    const layer = layerAt(e.clientX, e.clientY);
    if (layer === hoverLayer) return;
    if (hoverLayer && !pickedLayers.includes(hoverLayer)) tintLayer(hoverLayer, null);
    hoverLayer = layer;
    if (layer && !pickedLayers.includes(layer)) tintLayer(layer, tint, 0.2);
    setCursor?.(layer ? "pointer" : "default");
  }

  /* ------------------------------------------------------------ 摆商品 */
  /** 只把场景里的那组商品模型摘掉（不动列表记录） */
  function clearFillGroup(layer) {
    const fill = fillByLayer.get(layer);
    if (!fill) return;
    fillByLayer.delete(layer);

    const group = fill.group;
    if (!group) return;
    group.parent?.remove(group);
    // 几何体是模板共享的，不能 dispose；材质是克隆的，可以释放
    group.traverse((o) => {
      if (!o.isMesh) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) m?.dispose?.();
    });
  }

  /** 清掉某块层板上已经摆好的商品 + 列表里那条记录 */
  function clearLayerFill(layer) {
    const fill = fillByLayer.get(layer);
    if (!fill) return;
    const entryId = fill.entryId;
    clearFillGroup(layer);
    products.value = products.value.filter((p) => p.id !== entryId);
  }

  /**
   * 这块层板属于哪件家具：furniturePlacement 会给家具的 holder 打上 userData.placedId，
   * 往上找到它就行。找不到（脱离场景的孤立模型）才退回最顶层节点。
   */
  function itemRootOf(node) {
    for (let n = node; n; n = n.parent) {
      if (n.userData?.placedId !== undefined) return n;
    }
    let root = node;
    while (root.parent) root = root.parent;
    return root;
  }

  /**
   * 这块层板上下能留多高：「同一件家具里」相邻层板的间距（只是算净空用）
   *
   * 两个坑（都踩过，商品会莫名变小）：
   *   1) 不能把根节点往上追到场景（Scene）—— 那会把**所有家具**的层板混在一起算，
   *      最小间距变成别件家具的高度差，商品被缩到几成；
   *   2) 不能用 Box3.setFromObject(layer) —— 那会把已经摆在上面的商品也算进去，
   *      层板“变高”后间距变小，再摆一次又被缩一次。所以只量层板自己的几何体。
   */
  function layerHeadroom(layer) {
    const root = itemRootOf(layer);

    const tops = [];
    root.traverse((o) => {
      if (o.name !== layerName) return;
      o.geometry?.computeBoundingBox?.();
      const bb = o.geometry?.boundingBox;
      if (!bb) return;
      o.updateWorldMatrix(true, false);
      tops.push(bb.clone().applyMatrix4(o.matrixWorld).max.y);
    });
    // 同一高度上的多块层板（冰柜格 / 多列货架）要去重，不然最小间距会被算成 0
    tops.sort((a, b) => a - b);

    let gap = Infinity;
    for (let i = 1; i < tops.length; i += 1) {
      const d = tops[i] - tops[i - 1];
      if (d > 0.05) gap = Math.min(gap, d);
    }
    return Number.isFinite(gap) && gap > 0.05 ? gap : 0.5;
  }

  /**
   * 把商品铺到这块层板上：层板当成网格，能放几个 / 分别放哪由 fillPlane 算。
   * 这层已经有商品记录时是「编辑」：更新同一条记录，不会新增。
   */
  function fillLayer(layer, key, price = "", name = "", reuseEntry = null) {
    const fill = fillByLayer.get(layer);
    const existing =
      reuseEntry || (fill ? products.value.find((p) => p.id === fill.entryId) : null);

    // 先把场景里旧的那组商品摘掉（不动列表记录）
    clearFillGroup(layer);

    const tpl = templateOf(key);
    layer.geometry?.computeBoundingBox?.();
    const board = layer.geometry?.boundingBox;
    if (!tpl || !board) return null;

    // 层板可用范围 + 单个商品占地（precise：按真实顶点量，模型转了任意角度也不会把包围盒撑大）
    const plane = { width: board.max.x - board.min.x, depth: board.max.z - board.min.z };
    const box = new THREE.Box3().setFromObject(tpl, true);
    const raw = {
      width: box.max.x - box.min.x,
      depth: box.max.z - box.min.z,
      height: box.max.y - box.min.y,
    };
    if (raw.width <= 0 || raw.depth <= 0 || raw.height <= 0) return null;

    // 商品模型比层板间距大很多，先缩到能坐进这一层（也保证至少一个能放进层板里）
    const headroom = layerHeadroom(layer);
    const scale = Math.min(
      1,
      (headroom * 0.92) / raw.height,
      (plane.width * 0.92) / raw.width,
      (plane.depth * 0.92) / raw.depth,
    );

    const spots = fillPlane(
      plane,
      { width: raw.width * scale, depth: raw.depth * scale },
      { cell: layerCell, gap: itemGap },
    );
    if (!spots.length) return null;

    const group = new THREE.Group();
    group.name = "produce_fill";
    for (const spot of spots) {
      const clone = tpl.clone(true);
      clone.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.userData.noTint = true; // 层板高亮时别把商品也染绿
        o.material = Array.isArray(o.material)
          ? o.material.map((m) => m.clone())
          : o.material.clone();
      });
      clone.scale.multiplyScalar(scale);
      // 水平居中、底部坐在层板顶面上
      const b = new THREE.Box3().setFromObject(clone, true);
      const c = b.getCenter(new THREE.Vector3());
      clone.position.x += -c.x + spot.x;
      clone.position.z += -c.z + spot.z;
      clone.position.y += board.max.y - b.min.y;
      group.add(clone);
    }
    layer.add(group);

    const worldPos = layer.getWorldPosition(new THREE.Vector3());
    // 已有记录就改它（编辑），否则新建一条
    const entry = existing || { id: (productSeq += 1) };
    entry.key = key;
    entry.label = name || productLabel(key);
    entry.where = layerTitle(layer);
    entry.price = String(price ?? "").trim();
    // 在室内还是室外（展示模式定位时先看这个再切视角）
    entry.area = areaAt(worldPos.x, worldPos.z);

    // 给这组商品打个 id，展示模式里射线命中后能反查到这条记录
    group.userData.productId = entry.id;
    layer.userData.produceId = entry.id;

    if (!existing) products.value.push(entry);
    fillByLayer.set(layer, { group, entryId: entry.id });
    return entry;
  }

  /** 层板上已放的商品名（自定义名优先） */
  function layerProduceName(layer) {
    const key = layer?.userData?.produceKey;
    if (!key) return "";
    return layer.userData.produceName || productLabel(key);
  }

  /** 上架 / 修改完成：层板选中、商品选中、面板上的商品信息全部清空 */
  function resetProducePick() {
    for (const layer of pickedLayers) tintLayer(layer, null);
    pickedLayers = [];
    pickedLayerLabel.value = "";
    selectedProductId.value = null;
    produceKey.value = "";
    produceName.value = "";
    producePrice.value = "";
  }

  /** 真正把商品摆上去（不弹框）；能改就改、能移就移，不重复新增 */
  function applyFill(layer, key) {
    const price = String(producePrice.value ?? "").trim();
    const name = produceName.value;

    // 1) 这块层板本来就有商品 → 改那一条
    const fill = fillByLayer.get(layer);
    let target = fill ? products.value.find((p) => p.id === fill.entryId) : null;

    // 2) 层板是空的，但面板上选中的是另一条已上架记录 → 把那条移过来
    if (!target && selectedProductId.value !== null) {
      const moving = products.value.find((p) => p.id === selectedProductId.value);
      const fromLayer = moving ? layerOfProduct(moving.id) : null;
      if (moving && fromLayer && fromLayer !== layer) {
        clearFillGroup(fromLayer); // 旧位置的模型摘掉，记录留着
        fromLayer.userData.produceKey = "";
        fromLayer.userData.produceName = "";
        fromLayer.userData.producePrice = "";
        fromLayer.userData.produceId = undefined;
        target = moving;
      }
    }

    layer.userData.produceKey = key;
    layer.userData.produceName = name;
    layer.userData.producePrice = price;
    fillLayer(layer, key, price, name, target);

    // 上架 / 修改成功 → 清空选中（层板、商品、位置、名称、定价）
    resetProducePick();
    onChange?.();
  }

  /**
   * 把商品放到层板上：
   *   · 编辑已上架商品（选中了一条记录）→ 直接生效，不弹窗
   *   · 新增且这个位置已经被占了 → 弹窗问一句要不要替换
   */
  async function placeProduce(layer, key) {
    if (!layer || !key) return;

    // 编辑已有记录：直接改，不打扰
    if (selectedProductId.value !== null) {
      applyFill(layer, key);
      return;
    }

    // 新增：位置被占才提示
    const occupied = !!layer.userData.produceKey && fillByLayer.has(layer);
    if (occupied) {
      try {
        await ElMessageBox.confirm(
          `这个位置已经放置了“${layerProduceName(layer)}”，确认替换成“${productLabel(key)}”吗？`,
          "提示",
          {
            confirmButtonText: "替换",
            cancelButtonText: "取消",
            customClass: "crisps-confirm",
            closeOnClickModal: false,
          },
        );
      } catch (error) {
        // 取消：面板上的选择不动，等用户重新选位置
        return;
      }
    }
    applyFill(layer, key);
  }

  /** 从已上架商品 id 反查它所在的层板 */
  function layerOfProduct(id) {
    for (const [layer, fill] of fillByLayer) {
      if (fill.entryId === id) return layer;
    }
    return null;
  }

  /** 点列表里的已上架商品：选中它所在的层板；已经选中的再点一次就取消选中 */
  function pickProduct(id) {
    if (selectedProductId.value === id) {
      resetProducePick();
      return;
    }
    const layer = layerOfProduct(id);
    if (!layer) return;
    selectedProductId.value = id;
    selectLayer(layer);
  }

  /** 删掉一件已上架商品：先确认，再把层板上的模型和列表记录一起清掉 */
  async function removeProduct(id) {
    const layer = layerOfProduct(id);
    if (!layer) return;

    try {
      await ElMessageBox.confirm(
        `确认把“${layerProduceName(layer)}”从货架上删掉吗？`,
        "提示",
        {
          confirmButtonText: "删除",
          cancelButtonText: "取消",
          customClass: "crisps-confirm",
          closeOnClickModal: false,
        },
      );
    } catch (error) {
      return;
    }

    layer.userData.produceKey = "";
    layer.userData.produceName = "";
    layer.userData.producePrice = "";
    layer.userData.produceId = undefined;
    clearLayerFill(layer);
    // 选中的位置里有它：从多选里去掉并取消高亮
    if (pickedLayers.includes(layer)) {
      tintLayer(layer, null);
      pickedLayers = pickedLayers.filter((l) => l !== layer);
      pickedLayerLabel.value = pickedLayers.map((l) => layerTitle(l)).join("，");
    }
    if (selectedProductId.value === id) {
      selectedProductId.value = null;
      produceKey.value = "";
      produceName.value = "";
    }
    onChange?.();
  }

  /**
   * 点击：选中这块层板。
   *   · 普通点击：只选这一块（之前的取消）
   *   · Ctrl / Cmd + 点击：多选，把这一块加进来 / 再点取消
   * 面板上的「放在」逐块用「，」隔开；下面的已上架商品仍然一块位置一条记录。
   */
  function selectLayer(layer, additive = false) {
    if (!layer) {
      resetProducePick();
      return;
    }

    if (additive) {
      if (pickedLayers.includes(layer)) {
        tintLayer(layer, null);
        pickedLayers = pickedLayers.filter((l) => l !== layer);
      } else {
        pickedLayers.push(layer);
        tintLayer(layer, tint, tintIntensity);
      }
    } else {
      for (const l of pickedLayers) if (l !== layer) tintLayer(l, null);
      pickedLayers = [layer];
      tintLayer(layer, tint, tintIntensity);
    }

    pickedLayerLabel.value = pickedLayers.map((l) => layerTitle(l)).join("，");

    // 只选了一块时，和原来一样回显这块上的商品（编辑）；多选时不动面板上的商品
    if (pickedLayers.length === 1) {
      const only = pickedLayers[0];
      const key = only.userData?.produceKey || "";
      if (key) {
        const fill = fillByLayer.get(only);
        selectedProductId.value = fill ? fill.entryId : null;
        produceKey.value = key;
        produceName.value = only.userData.produceName || "";
        producePrice.value = only.userData.producePrice || "";
      }
    } else if (pickedLayers.length === 0) {
      selectedProductId.value = null;
    }
  }

  /** 选商品：只记录到面板上，点「确认」才真的上架 */
  function chooseProduce(key) {
    produceKey.value = key || "";
    // 编辑已上架商品时换商品：名称 / 定价保留，不要跟着清空
    if (selectedProductId.value === null) {
      produceName.value = "";
      producePrice.value = "";
    }
  }

  /** 商品定价 */
  function priceProduce(value) {
    producePrice.value = value ?? "";
  }

  /** 点「确认」：把选好的商品（连同定价）摆到当前层板上；多选时一次摆到所有选中的位置 */
  async function confirmProduce() {
    if (!pickedLayers.length || !produceKey.value) return;
    const layers = [...pickedLayers];

    // 只选了一块：走原来的逻辑（位置被占会弹窗确认替换）
    if (layers.length === 1) {
      await placeProduce(layers[0], produceKey.value);
      return;
    }

    // 多块位置：同一个商品 / 名称 / 定价一次铺过去
    const occupied = layers.filter((l) => l.userData?.produceKey && fillByLayer.has(l));
    if (occupied.length) {
      try {
        await ElMessageBox.confirm(
          `其中 ${occupied.length} 个位置已经放了商品，确认全部替换成“${productLabel(produceKey.value)}”吗？`,
          "提示",
          {
            confirmButtonText: "替换",
            cancelButtonText: "取消",
            customClass: "crisps-confirm",
            closeOnClickModal: false,
          },
        );
      } catch (error) {
        return;
      }
    }

    const key = produceKey.value;
    const name = produceName.value;
    const price = String(producePrice.value ?? "").trim();
    for (const layer of layers) {
      layer.userData.produceKey = key;
      layer.userData.produceName = name;
      layer.userData.producePrice = price;
      // 这一块本来有商品就改它自己的记录，没有就新建一条（列表仍然一块位置一条）
      const fill = fillByLayer.get(layer);
      const existing = fill ? products.value.find((p) => p.id === fill.entryId) : null;
      fillLayer(layer, key, price, name, existing);
    }
    resetProducePick();
    onChange?.();
  }

  /** 重命名：先只记在面板上，点「确认」才写进记录 */
  function renameProduce(name) {
    produceName.value = name || "";
  }

  /** 退出第三步：清掉悬停 / 选中的颜色，光标恢复成可旋转的抓手 */
  function clearLayerPick() {
    if (hoverLayer && !pickedLayers.includes(hoverLayer)) tintLayer(hoverLayer, null);
    for (const layer of pickedLayers) tintLayer(layer, null);
    hoverLayer = null;
    pickedLayers = [];
    pickedLayerLabel.value = "";
    produceKey.value = "";
    produceName.value = "";
    producePrice.value = "";
    layerClickFrom = null;
    setCursor?.("grab");
  }

  /* ------------------------------------------------------ 画布指针接管 */
  function onPointerDown(e) {
    if (e.button !== 0) return;
    layerClickFrom = { x: e.clientX, y: e.clientY };
  }

  function onPointerMove(e) {
    updateHover(e);
  }

  function onPointerUp(e) {
    const from = layerClickFrom;
    layerClickFrom = null;
    if (!from) return;
    const x = e?.clientX ?? from.x;
    const y = e?.clientY ?? from.y;
    // 拖了就当旋转视角，不算点击；Ctrl / Cmd 按住是多选位置
    if (Math.hypot(x - from.x, y - from.y) < 6) {
      selectLayer(layerAt(x, y), !!(e?.ctrlKey || e?.metaKey));
    }
  }

  function activate() {
    const canvas = getCanvas();
    if (!canvas) return;
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }

  function deactivate() {
    const canvas = getCanvas();
    canvas?.removeEventListener("pointerdown", onPointerDown);
    canvas?.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    clearLayerPick();
  }

  /* ------------------------------------------------------------ 存盘 / 恢复 */
  /** 恢复草稿：[{ layer, key, label, price }]（层板由 Home 按下标解析好） */
  function restore(list = []) {
    for (const p of list) {
      const { layer, key } = p;
      if (!layer || !key) continue;
      layer.userData.produceKey = key;
      layer.userData.produceName = p.label && p.label !== productLabel(key) ? p.label : "";
      layer.userData.producePrice = p.price || "";
      fillLayer(layer, key, p.price || "", p.label || "");
    }
  }

  /** 所有已上架商品的模型组（展示模式染色 / 拾取用） */
  function groups() {
    return [...fillByLayer.values()].map((f) => f.group).filter(Boolean);
  }

  /** 按商品 id 找它那组模型 */
  function findGroup(id) {
    for (const fill of fillByLayer.values()) {
      if (fill.entryId === id) return fill.group;
    }
    return null;
  }

  return {
    // 面板状态
    products,
    selectedProductId,
    pickedLayerLabel,
    produceKey,
    produceName,
    producePrice,
    canConfirm,
    // 面板操作
    choose: chooseProduce,
    setPrice: priceProduce,
    rename: renameProduce,
    confirm: confirmProduce,
    pickProduct,
    removeProduct,
    // 3D / 数据
    activate,
    deactivate,
    restore,
    layerOfProduct,
    clearLayerFill,
    groups,
    findGroup,
  };
}
