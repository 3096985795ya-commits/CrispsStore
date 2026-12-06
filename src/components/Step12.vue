<script setup>
/**
 * Step12 —— 左侧面板的第一步 / 第二步
 *
 * 第一步：选择场景 / 建筑
 * 第二步：店铺布局与装饰（家具 / 装饰，点一下放进场景）
 *
 * 两步的 tab、缩略图网格、底部按钮结构完全一样，只有数据来源和点击行为不同，
 * 所以模板只写一份，差异都收在 stepTabs / stepMeta / pickStepItem 里。
 *
 * props（* = 必传）
 *   * step            1 | 2                    第几步（1 = 场景建筑，2 = 布局装饰）
 *     loading         boolean   默认 false     模型库还在准备时，空列表处显示「加载中…」
 *     sceneList       [{ key, label }]         可选场景
 *     buildingList    [{ key, label }]         可选建筑
 *     furnitureList   [{ key, label }]         可选家具（第二步）
 *     decorationList  [{ key, label }]         可选装饰（第二步）
 *     pickedScene     string    默认 ''        已选场景 key（空 = 没选）
 *     pickedBuilding  string    默认 ''        已选建筑 key（空 = 没选）
 *   * templateOf      (key) => Object3D | null  拿模型模板去拍缩略图
 *
 * emits
 *   pick-scene     (key: string)   第一步点了某个场景
 *   pick-building  (key: string)   第一步点了某个建筑
 *   add-item       (key: string)   第二步点了某个家具 / 装饰（父级放进场景）
 *   next           ()              第一步「下一步」（父级确认选择、进第二步）
 *   next-layout    ()              第二步「下一步」（父级进第三步）
 */
import { computed, ref, watch } from "vue";
import { BLANK_THUMB as BLANK, useThumbnailCache } from "../utils/thumbnail.js";

// 分类图标（家具 / 装饰暂时没有独立图标，复用 cat-product / cat-decor）
import iconSceneOn from "../assets/img/icons/cat-scene-on.png";
import iconSceneOff from "../assets/img/icons/cat-scene-off.png";
import iconBuildingOn from "../assets/img/icons/cat-house-on.png";
import iconBuildingOff from "../assets/img/icons/cat-house-off.png";
import iconFurnitureOn from "../assets/img/icons/cat-product-on.png";
import iconFurnitureOff from "../assets/img/icons/cat-product-off.png";
import iconDecorOn from "../assets/img/icons/cat-decor-on.png";
import iconDecorOff from "../assets/img/icons/cat-decor-off.png";

const props = defineProps({
  step: { type: Number, required: true },
  loading: { type: Boolean, default: false },
  sceneList: { type: Array, default: () => [] },
  buildingList: { type: Array, default: () => [] },
  furnitureList: { type: Array, default: () => [] },
  decorationList: { type: Array, default: () => [] },
  pickedScene: { type: String, default: "" },
  pickedBuilding: { type: String, default: "" },
  templateOf: { type: Function, required: true },
});

const emit = defineEmits([
  "pick-scene",
  "pick-building",
  "add-item",
  "next",
  "next-layout",
]);

/* ------------------------------------------------------------ 提示语 */
const HINTS = {
  1: "点击选择场景和建筑，鼠标拖动可以移动建筑或旋转视角",
  2: "点击选择家具和装饰，鼠标拖动可以移动，选中后按R旋转、Delete删除",
};
const hint = computed(() => HINTS[props.step] ?? "");

/* ------------------------------------------------------------ 缩略图 */
const { thumbs, enqueue } = useThumbnailCache((key) => props.templateOf(key));

// 列表是外部 push 进来的，所以盯 key 串；换 / 增条目就补拍
const listSignature = () =>
  [props.sceneList, props.buildingList, props.furnitureList, props.decorationList]
    .map((list) => list.map((item) => item.key).join(","))
    .join(";");

watch(
  listSignature,
  () => {
    enqueue(props.sceneList);
    enqueue(props.buildingList);
    enqueue(props.furnitureList);
    enqueue(props.decorationList);
  },
  { immediate: true },
);

/* ------------------------------------------------------------ 分类 tab */
const stepTabs = computed(() =>
  props.step === 1
    ? [
        { key: "scene", label: "场景", on: iconSceneOn, off: iconSceneOff },
        {
          key: "building",
          label: "建筑",
          on: iconBuildingOn,
          off: iconBuildingOff,
        },
      ]
    : [
        {
          key: "furniture",
          label: "家具",
          on: iconFurnitureOn,
          off: iconFurnitureOff,
        },
        {
          key: "decoration",
          label: "装饰",
          on: iconDecorOn,
          off: iconDecorOff,
        },
      ],
);

// 两步各记各的分类（第一步默认场景，第二步默认家具）
const activeTab = ref({ 1: "scene", 2: "furniture" });
const activeStepKey = computed({
  get: () => activeTab.value[props.step],
  set: (key) => {
    activeTab.value = { ...activeTab.value, [props.step]: key };
  },
});

/* ------------------------------------- 当前步骤要显示的列表 / 文案 / 按钮状态 */
const stepMeta = computed(() => {
  const first = props.step === 1;
  const sceneTab = activeStepKey.value === "scene";
  const furnitureTab = activeStepKey.value === "furniture";
  return {
    title: first ? "1.选择场景和建筑" : "2. 店铺布局与装饰",
    items: first
      ? sceneTab
        ? props.sceneList
        : props.buildingList
      : furnitureTab
        ? props.furnitureList
        : props.decorationList,
    empty: first
      ? sceneTab
        ? "没有场景"
        : "没有建筑"
      : furnitureTab
        ? "没有家具模型"
        : "没有装饰模型",
    // 第一步：选中的那个打勾；第二步：点一下直接放进场景，没有选中态
    pickedKey: first
      ? sceneTab
        ? props.pickedScene
        : props.pickedBuilding
      : "",
    // 第二步的缩略图下面带名字
    named: !first,
    nextDisabled: first ? !props.pickedScene || !props.pickedBuilding : false,
    note: first ? "场景和建筑确认后无法更改，请谨慎选择" : "",
  };
});

/** 点缩略图：第一步是选中场景 / 建筑，第二步是直接放进场景 */
function pickStepItem(key) {
  if (props.step === 1) {
    emit(activeStepKey.value === "scene" ? "pick-scene" : "pick-building", key);
  } else {
    emit("add-item", key);
  }
}

/** 底部的「下一步」：第一步确认选择，第二步进入摆放商品 */
function nextStep() {
  emit(props.step === 1 ? "next" : "next-layout");
}
</script>

<template>
  <aside class="side-panel">
    <div class="side-panel__head">
      <h2 class="side-panel__title">
        <span>{{ stepMeta.title }}</span>
      </h2>
      <p class="side-panel__hint">{{ hint }}</p>

      <div class="tabs">
        <button
          v-for="tab in stepTabs"
          :key="tab.key"
          class="tab"
          :class="{ 'is-active': activeStepKey === tab.key }"
          type="button"
          @click="activeStepKey = tab.key"
        >
          <img
            class="tab__icon"
            :src="activeStepKey === tab.key ? tab.on : tab.off"
            alt=""
            draggable="false"
          />
          <span>{{ tab.label }}</span>
        </button>
      </div>
    </div>

    <div class="side-panel__list">
      <button
        v-for="item in stepMeta.items"
        :key="item.key"
        class="thumb-card pick"
        :class="{ 'thumb-card--named': stepMeta.named }"
        type="button"
        @click="pickStepItem(item.key)"
      >
        <img
          class="thumb-card__img"
          :src="thumbs[item.key] || BLANK"
          alt=""
          draggable="false"
        />
        <span v-if="stepMeta.named" class="thumb-card__name">{{
          item.label
        }}</span>
        <span v-if="stepMeta.pickedKey === item.key" class="pick__check"
          >✓</span
        >
      </button>
      <span v-if="!stepMeta.items.length" class="side-panel__empty">
        {{ props.loading ? "加载中…" : stepMeta.empty }}
      </span>
    </div>

    <div class="side-panel__foot">
      <button
        class="btn btn--primary btn--block"
        type="button"
        :disabled="stepMeta.nextDisabled"
        @click="nextStep"
      >
        下一步
      </button>
      <p v-if="stepMeta.note" class="note">{{ stepMeta.note }}</p>
    </div>
  </aside>
</template>

<style scoped lang="scss">
/* 外壳 / 标题 / 提示 / 列表 / 空态 / 底部区用全局的 .side-panel */

/* ---------------- 横排分类切换 ---------------- */
.tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}

.tab {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 8px;
  border-radius: 12px;
  border: 1px solid $c-border-card;
  background: $c-glass-bg;
  color: $c-text-soft;
  font-size: 12.5px;
  font-family: inherit;
  cursor: pointer;
  transition:
    background 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;

  &:hover {
    border-color: $c-border-hover;
  }

  &.is-active {
    background: $c-accent-grad-strong;
    border-color: $c-border-bright;
    color: $c-text-on-accent;
    font-weight: 700;
    box-shadow: 0 6px 14px $c-accent-glow;
  }
}

.tab__icon {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  pointer-events: none;
}

/* 选中：右下角一颗卡通绿勾 */
.pick__check {
  position: absolute;
  right: 3px;
  bottom: 3px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: $c-check-grad;
  border: 2px solid $c-white;
  box-shadow: $c-check-shadow;
  color: $c-white;
  font-size: 13px;
  font-weight: 900;
  line-height: 1;
  pointer-events: none;
  animation: check-pop 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
}

@keyframes check-pop {
  0% {
    transform: scale(0.2) rotate(-25deg);
    opacity: 0;
  }
  100% {
    transform: scale(1) rotate(0);
    opacity: 1;
  }
}

/* 「下一步」下面的红字说明 */
.note {
  margin: 7px 2px 0;
  font-size: 11px;
  line-height: 1.5;
  color: $c-danger;
}
</style>
