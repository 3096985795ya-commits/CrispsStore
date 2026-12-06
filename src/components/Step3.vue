<script setup>
/**
 * Step3 —— 左侧面板的第三步：摆放商品
 *
 * 面板只做 UI：下拉选商品、重命名、缩略图、定价、已上架列表。
 * 「商品上架」的全部逻辑（层板拾取、按格子铺商品、增删改、存盘恢复）在
 * utils/producePlacement.js（createProducePlacement），实例由 Home 创建后传进来 ——
 * 因为面板会卸载（进第 4 步展示时），场景状态不能跟着面板走。
 *
 * props（* = 必传）
 *   * produce      object                     商品上架实例（createProducePlacement 的返回值）
 *   * productList  [{ key, label }]           可选商品
 *   * templateOf   (key) => Object3D | null   拿模型模板去拍缩略图
 *
 * emits
 *   prev     ()   第三步「上一步」（回第二步）
 *   confirm  ()   「效果展示」（进第四步）
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Delete } from "@element-plus/icons-vue";
import { BLANK_THUMB as BLANK, useThumbnailCache } from "../utils/thumbnail.js";

const props = defineProps({
  produce: { type: Object, required: true },
  productList: { type: Array, required: true },
  templateOf: { type: Function, required: true },
});

const emit = defineEmits(["prev", "confirm"]);

// 商品上架实例：状态都是 ref / 方法（面板直接绑）
const p = props.produce;
const products = p.products;
const selectedProductId = p.selectedProductId;
const pickedLayerLabel = p.pickedLayerLabel;
const produceKey = p.produceKey;
const produceName = p.produceName;
const producePrice = p.producePrice;
const canConfirm = p.canConfirm;

/* ------------------------------------------------------------ 缩略图 */
const { thumbs, enqueue } = useThumbnailCache((key) => props.templateOf(key));

const listSignature = () =>
  [products.value, props.productList]
    .map((list) => list.map((item) => item.key).join(","))
    .join(";");

watch(listSignature, () => {
  enqueue(products.value);
  enqueue(props.productList);
}, { immediate: true });

/* ------------------------------------------------------------ 重命名 */
// 输入框草稿 + 打开前的名字（Esc 时恢复）
const renaming = ref(false);
const draftName = ref("");
const nameBefore = ref("");

/** 商品自带的名字 */
const pickedLabel = computed(
  () => props.productList.find((item) => item.key === produceKey.value)?.label || "",
);

/** 最终显示的名字：改过就用改过的 */
const displayName = computed(() => produceName.value || pickedLabel.value);

// 已上架商品改过名（自定义名 ≠ 商品自带名）→ 自动展开输入框；
// 打字过程中不自动收起，避免输到和商品名一样时输入框闪掉
watch(
  [produceName, pickedLabel],
  ([name, label]) => {
    if (name && name !== label) {
      draftName.value = name;
      renaming.value = true;
    } else if (!name) {
      draftName.value = "";
      renaming.value = false;
    }
  },
  { immediate: true },
);

function startRename() {
  nameBefore.value = displayName.value;
  draftName.value = displayName.value;
  renaming.value = true;
}

/** 边输入边同步到面板，点「确认」时一起生效 */
function onNameInput(value) {
  draftName.value = value;
  p.rename(value);
}

function cancelRename() {
  p.rename(nameBefore.value);
  draftName.value = nameBefore.value;
  renaming.value = false;
}

/* ------------------------------------------------- 进入 / 离开第三步 */
// 面板挂载时接管画布的层板拾取，卸载时把监听和选中色都收回去
onMounted(() => p.activate());
onBeforeUnmount(() => p.deactivate());
</script>

<template>
  <aside class="side-panel">
    <div class="side-panel__head">
      <h2 class="side-panel__title">
        <span>3. 摆放商品</span>
      </h2>
      <p class="side-panel__hint">
        找到场景中能够放置商品的位置，点击后选择商品；按住 Ctrl 点击可以多选位置，快速上架同一商品
      </p>
    </div>

    <!-- 选商品：常驻，没选中 produce_layer 时只是没有“放在：”那一行（多选时用「，」隔开） -->
    <div class="side-panel__picker">
      <p v-if="pickedLayerLabel" class="side-panel__sub">
        放在：{{ pickedLayerLabel }}
      </p>

      <!-- 商品下拉（可输入筛选）+ 重命名 -->
      <div class="produce__row">
        <el-select
          :model-value="produceKey"
          class="produce__field"
          popper-class="crisps-select-popper"
          placeholder="选择或输入商品名称"
          size="small"
          filterable
          default-first-option
          clearable
          @update:model-value="p.choose($event ?? '')"
        >
          <el-option
            v-for="item in props.productList"
            :key="item.key"
            :label="item.label"
            :value="item.key"
          />
        </el-select>
        <button class="btn btn--sm" type="button" @click="startRename">
          重命名
        </button>
      </div>

      <!-- 重命名输入框：回车确认，Esc 恢复 -->
      <div v-if="renaming" class="produce__row">
        <el-input
          :model-value="draftName"
          class="produce__field"
          size="small"
          placeholder="输入商品名称"
          @update:model-value="onNameInput"
          @keyup.enter="renaming = false"
          @keyup.esc="cancelRename"
        />
      </div>

      <!-- 选中商品的缩略图（和列表共用一套缩略图缓存） -->
      <div class="produce__thumb">
        <img
          v-if="thumbs[produceKey]"
          :src="thumbs[produceKey]"
          :alt="displayName"
          draggable="false"
        />
        <span v-else class="produce__empty">商品缩略图</span>
      </div>

      <!-- 商品定价 + 确认 -->
      <div class="produce__row">
        <span class="side-panel__sub side-panel__sub--inline">商品定价</span>
        <el-input
          :model-value="producePrice"
          class="produce__field"
          size="small"
          placeholder="例如 9.90"
          @update:model-value="p.setPrice($event)"
          @keyup.enter="canConfirm && p.confirm()"
        />
        <button
          class="btn btn--primary btn--sm"
          type="button"
          :disabled="!canConfirm"
          @click="p.confirm()"
        >
          确认
        </button>
      </div>
    </div>

    <p class="side-panel__sub side-panel__sub--list">已上架商品</p>
    <div class="side-panel__list">
      <button
        v-for="item in products"
        :key="item.id"
        class="thumb-card thumb-card--named pick"
        :class="{ 'is-active': selectedProductId === item.id }"
        type="button"
        @click="p.pickProduct(item.id)"
      >
        <img
          class="thumb-card__img"
          :src="thumbs[item.key] || BLANK"
          alt=""
          draggable="false"
        />
        <span class="thumb-card__name">{{ item.label }}</span>
        <span class="pick__where">{{ item.where }}</span>
        <span class="thumb-card__price">¥{{ item.price || "—" }}</span>
        <span
          class="pick__del"
          title="删除"
          role="button"
          @click.stop="p.removeProduct(item.id)"
        >
          <el-icon><Delete /></el-icon>
        </span>
      </button>
    </div>

    <div class="side-panel__foot side-panel__foot--row">
      <button class="btn btn--block" type="button" @click="emit('prev')">
        上一步
      </button>
      <button
        class="btn btn--primary btn--block"
        type="button"
        @click="emit('confirm')"
      >
        下一步
      </button>
    </div>
  </aside>
</template>

<style scoped lang="scss">
/* 外壳 / 标题 / 列表 / 底部区用全局的 .side-panel，缩略图卡片用 .thumb-card */

/* 列表上方的小标题（已上架商品 / 商品定价） */
.side-panel__sub {
  margin: 2px 0 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  opacity: 0.85;
}

/* 放进横排里的同一套小标题（不占满一行） */
.side-panel__sub--inline {
  flex: 0 0 auto;
  margin: 0;
}

.side-panel__sub--list {
  flex: 0 0 auto;
  margin: 2px 0 6px;
}

/* 点了层板后出现的选商品块 */
.side-panel__picker {
  flex: 0 0 auto;
  margin: 2px 0 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* ---------------- 选商品（下拉 / 重命名 / 缩略图 / 定价） ---------------- */
.produce__row {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* 下拉和输入框都占满剩下的宽度 */
.produce__field {
  flex: 1 1 auto;
  min-width: 0;
}

/* 缩略图展示台 */
.produce__thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 104px;
  border-radius: 10px;
  background: $c-thumb-bg;
  border: 1px dashed $c-border-strong;
  overflow: hidden;

  img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }
}

.produce__empty {
  font-size: 11.5px;
  opacity: 0.55;
  padding: 0 8px;
  text-align: center;
  line-height: 1.5;
}

/* ---------------- 已上架商品 ---------------- */
/* 已上架商品列表里再带一行摆放位置 */
.pick__where {
  display: block;
  margin-top: 1px;
  font-size: 10px;
  line-height: 1.2;
  text-align: center;
  color: $c-text-faint;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}

/* 已上架商品被选中 */
.pick.is-active {
  border-color: $c-accent;
  box-shadow: $c-accent-ring, $c-card-shadow;
}

/* 已上架商品右上角的删除（只要图标，不要底色 / 边框；固定颜色，悬停聚焦不变） */
.pick__del {
  position: absolute;
  top: 2px;
  right: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  font-size: 13px;
  color: $c-danger;
  opacity: 1;
  cursor: pointer;
  transition: none;

  &:hover,
  &:focus,
  &:focus-visible,
  &:active {
    color: $c-danger;
    opacity: 1;
  }
}
</style>
