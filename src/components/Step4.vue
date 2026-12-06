<script setup>
/**
 * Step4 —— 左侧面板的第四步：效果展示（购物）
 *
 * 店铺名称 + 店内/店外切换 + 搜索（右边图标和输入框等高，点它切换「购物车 / 全部商品」）
 * 全部商品：缩略图 + 名称 + 单价 + 右上角加购
 * 加购过的商品：卡片下方显示数量增减，底部出现合计 + 结账
 * 卡片本体不可点（不会选商品 / 定位），只有右上角加购钮能加购。
 *
 * 购物车是组件自己的状态（默认空数组，加购后才有），
 * 加购 / 移出、增减数量、结账弹二维码、付完清空都在这个组件里完成。
 * 视角（店内 / 店外）也是组件自己的状态，默认从店外开始；
 * 切换时通过 view-change 通知父级去动相机。
 *
 * props（* = 必传）
 *   * products    [{ id, key, label, price, area }]  上架商品（area：'indoor' | 'outdoor'）
 *   * templateOf  (key) => Object3D | null           拿模型模板去拍缩略图
 *     shop        { name } | null  默认 null         店铺记录（这里只用到 name）
 *
 * emits
 *   view-change  (view: 'outdoor' | 'indoor')   切了店内 / 店外（父级拿去动相机）
 *   back         ()                             返回（退出展示模式）
 */
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { Minus, Plus, Search, ShoppingCart } from "@element-plus/icons-vue";
import { useThumbnailCache } from "../utils/thumbnail.js";
import PayDialog from "./PayDialog.vue";

const props = defineProps({
  products: { type: Array, required: true },
  templateOf: { type: Function, required: true },
  shop: { type: Object, default: null },
});

const emit = defineEmits(["view-change", "back"]);

/* ------------------------------------------------------------ 视角 */
const view = ref("outdoor"); // 'outdoor' 店外 | 'indoor' 店内

function setView(kind) {
  if (view.value === kind) return;
  view.value = kind;
  emit("view-change", kind);
}

/**
 * 一个「商品」的键：名称 + 定价一致就算同一个商品（可能摆在多处）。
 * 列表去重按它分组。
 */
const productKeyOf = (item) => `${item.label}|${item.price}`;

/* ------------------------------------------------------------ 列表 / 购物车 */
const query = ref("");
const showCart = ref(false);

// 购物车：组件自己的状态，默认空；[{ id, qty }]
const cart = ref([]);
// 结账二维码弹窗
const payOpen = ref(false);
const payAmount = ref("0.00");

// 缩略图走公共缓存，商品列表变了就补拍
const { thumbs, enqueue } = useThumbnailCache(
  (key) => props.templateOf(key),
  240,
);
watch(
  () => props.products.map((item) => item.key).join(","),
  () => enqueue(props.products),
  { immediate: true },
);


const qtyOf = (id) => cart.value.find((entry) => entry.id === id)?.qty || 0;
const inCart = (id) => qtyOf(id) > 0;

/** 购物车：和商品表对上，带上数量（保持商品卡片展示方式） */
const cartItems = computed(() =>
  cart.value
    .map((entry) => {
      const product = props.products.find((p) => p.id === entry.id);
      return product ? { ...product, qty: entry.qty } : null;
    })
    .filter(Boolean),
);

const cartCount = computed(
  () => cart.value.reduce((sum, entry) => sum + (entry.qty || 0), 0),
);

/** 购物车合计金额 */
const totalAmount = computed(() =>
  cartItems.value
    .reduce((sum, item) => sum + (Number(item.price) || 0) * item.qty, 0)
    .toFixed(2),
);

/**
 * 商品列表去重：名称 + 定价都一样的只显示一条（同一个商品在多处上架也不重复）。
 * 代表项取该商品**最先摆放的那一件**（id 最小）。
 */
const uniqueProducts = computed(() => {
  const byKey = new Map();
  for (const item of props.products) {
    const key = productKeyOf(item);
    const prev = byKey.get(key);
    if (!prev || item.id < prev.id) byKey.set(key, item);
  }
  return [...byKey.values()];
});

/** 当前列表：购物车模式只看购物车里的商品，否则看全部（已去重）；两种模式都过搜索词 */
const shownItems = computed(() => {
  const q = query.value.trim().toLowerCase();
  const list = showCart.value ? cartItems.value : uniqueProducts.value;
  return q ? list.filter((item) => item.label.toLowerCase().includes(q)) : list;
});

/** 加购 / 移出购物车 */
function toggleCart(id) {
  cart.value = cart.value.some((entry) => entry.id === id)
    ? cart.value.filter((entry) => entry.id !== id)
    : [...cart.value, { id, qty: 1 }];
}

/** 购物车里增减数量（减到 0 就移出） */
function changeQty({ id, delta }) {
  cart.value = cart.value
    .map((entry) => (entry.id === id ? { ...entry, qty: entry.qty + delta } : entry))
    .filter((entry) => entry.qty > 0);
}

/** 结账：弹出支付宝 / 微信 二维码 */
function checkout() {
  if (!cart.value.length) return;
  payAmount.value = totalAmount.value;
  payOpen.value = true;
}

/** 付完了：清空购物车并关闭弹窗 */
function finishPay() {
  payOpen.value = false;
  cart.value = [];
  ElMessage.success("支付成功");
}
</script>

<template>
  <aside class="side-panel">
    <div class="side-panel__head">
      <h2 class="side-panel__title">
        <span>4.效果展示</span>
      </h2>
      <!-- 操作说明：从右下角挪到标题下面，用「，」分隔 -->
      <p class="side-panel__hint">
        {{ view === 'indoor' ? '可以通过方向键漫游，鼠标拖动转视角' : '点击商品可以在左侧查看详情，鼠标滚轮缩放' }}
      </p>

      <!-- 店内 / 店外 -->
      <div class="sp__switch">
        <button
          class="btn sp__switch-btn"
          :class="{ 'btn--primary': view === 'outdoor' }"
          type="button"
          @click="setView('outdoor')"
        >店外</button>
        <button
          class="btn sp__switch-btn"
          :class="{ 'btn--primary': view === 'indoor' }"
          type="button"
          @click="setView('indoor')"
        >店内</button>
      </div>

      <!-- 搜索 + 购物车 / 全部商品 切换（图标与输入框等高） -->
      <div class="sp__search">
        <el-input
          v-model="query"
          class="sp__search-input"
          placeholder="搜索商品"
          clearable
          :prefix-icon="Search"
        />
        <button
          class="btn sp__toggle"
          :class="{ 'btn--primary': showCart }"
          type="button"
          :title="showCart ? '查看全部商品' : '查看购物车'"
          @click="showCart = !showCart"
        >
          <el-icon><ShoppingCart /></el-icon>
          <span v-if="cartCount" class="sp__count">{{ cartCount }}</span>
        </button>
      </div>
    </div>

    <!-- 商品列表：购物车模式只是把加购过的筛出来，卡片样式不变；卡片本体不可点，只有右上角加购钮生效 -->
    <div class="side-panel__list">
      <div
        v-for="item in shownItems"
        :key="item.id"
        class="thumb-card sp__card"
      >
        <img
          v-if="thumbs[item.key]"
          class="thumb-card__img"
          :src="thumbs[item.key]"
          alt=""
          draggable="false"
        />
        <span v-else class="thumb-card__empty">商品缩略图</span>

        <span class="thumb-card__name sp__name">{{ item.label }}</span>
        <span class="thumb-card__price">¥{{ item.price || "—" }}</span>

        <!-- 已加购：卡片下方显示数量增减 -->
        <span v-if="inCart(item.id)" class="sp__qty" @click.stop>
          <span
            class="sp__qty-btn"
            role="button"
            title="减少"
            @click="changeQty({ id: item.id, delta: -1 })"
          >
            <el-icon><Minus /></el-icon>
          </span>
          <span class="sp__qty-num">{{ qtyOf(item.id) }}</span>
          <span
            class="sp__qty-btn"
            role="button"
            title="增加"
            @click="changeQty({ id: item.id, delta: 1 })"
          >
            <el-icon><Plus /></el-icon>
          </span>
        </span>

        <!-- 未加购：右上角加购 -->
        <span
          v-else
          class="sp__add"
          title="加购"
          role="button"
          @click.stop="toggleCart(item.id)"
        >
          <el-icon><Plus /></el-icon>
        </span>
      </div>

      <p v-if="!shownItems.length" class="side-panel__empty">
        {{ showCart ? "购物车还是空的" : (props.products.length ? "没有找到商品" : "还没有上架商品") }}
      </p>
    </div>

    <div class="side-panel__foot sp__foot">
      <!-- 看购物车时：合计 + 结账 -->
      <div v-if="showCart" class="sp__total">
        <span class="sp__total-label">合计</span>
        <span class="sp__total-num">¥{{ totalAmount }}</span>
        <button
          class="btn btn--primary sp__checkout"
          type="button"
          :disabled="!cartItems.length"
          @click="checkout"
        >结账</button>
      </div>

      <button class="btn sp__back" type="button" @click="emit('back')">
        返回
      </button>
    </div>

    <!-- 结账二维码（弹窗会 teleport 到 body，不影响面板布局） -->
    <PayDialog v-model="payOpen" :amount="payAmount" @paid="finishPay" />
  </aside>
</template>

<style scoped lang="scss">
/* 外壳 / 标题 / 列表 / 空态 / 底部区用全局的 .side-panel，商品卡片用 .thumb-card */

/* 店名可能很长，超出省略 */
.side-panel__title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 店名文本要能省略 */
.side-panel__title span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 店内 / 店外（外观用公共的 .btn / .btn--primary，这里只管平分宽度） */
.sp__switch {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}

.sp__switch-btn {
  flex: 1;
  font-size: 12.5px;
}

/* 搜索 + 切换图标（等高） */
.sp__search {
  display: flex;
  align-items: stretch;
  gap: 6px;
  margin-bottom: 10px;
}

.sp__search-input {
  flex: 1 1 auto;
  min-width: 0;
}

/* 购物车开关：正方形图标按钮（外观用公共的 .btn，这里只管尺寸 / 定位） */
.sp__toggle {
  position: relative;
  flex: 0 0 auto;
  width: 32px;
  padding: 0;
  border-radius: 9px;
  font-size: 16px;
}

.sp__count {
  position: absolute;
  top: -6px;
  right: -6px;
  min-width: 15px;
  height: 15px;
  padding: 0 3px;
  border-radius: 999px;
  background: $c-badge-bg;
  color: $c-white;
  font-size: 10px;
  line-height: 15px;
  text-align: center;
}

/* 卡片里的数量增减 */
.sp__qty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  margin-top: 4px;
}

.sp__qty-btn {
  width: 18px;
  height: 18px;
  border-radius: 6px;
  border: 1px solid $c-border-strong;
  background: $c-card-bg;
  color: $c-text;
  font-size: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: none;
}

.sp__qty-num {
  min-width: 14px;
  text-align: center;
  font-size: 11.5px;
  font-weight: 700;
}

/* 商品卡片：卡片本体不可点（只有右上角加购钮生效） */
.sp__card {
  padding-bottom: 6px;
  cursor: default;
}

/* 商品名可能很长，超出省略 */
.sp__name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 加购按钮（卡片右上角的小圆钮） */
.sp__add {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: $c-text-on-accent;
  background: $c-accent-grad-soft;
  border: 1px solid $c-border-bright;
  box-shadow: $c-badge-shadow;
  cursor: pointer;
  transition: none;
}

.sp__add.is-in {
  color: $c-white;
  background: $c-danger-grad;
  border-color: $c-border-bright;
  box-shadow: 0 3px 8px $c-danger-glow;
}

/* 底部：上下排开（合计一行、返回一行） */
.sp__foot {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sp__total {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sp__total-label {
  font-size: 12px;
  opacity: 0.7;
}

.sp__total-num {
  flex: 1 1 auto;
  font-size: 15px;
  font-weight: 700;
  color: $c-warm;
}

/* 结账：主按钮的小号版 */
.sp__checkout {
  flex: 0 0 auto;
  height: 30px;
  font-size: 12.5px;
}

/* 返回：整行次按钮 */
.sp__back {
  width: 100%;
  height: 34px;
  letter-spacing: 0.06em;
}
</style>
