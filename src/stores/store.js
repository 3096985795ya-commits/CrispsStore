/**
 * 店铺数据（Pinia + localStorage 持久化）
 *
 * state
 *   shops  全部店铺 [{ id, username, name, lng, lat, createdAt, updatedAt }]
 *   draft  临时记录 { shopId, scene, building, step, model }
 *          —— 边做边改的工作状态，还没点「效果展示」时靠它续上
 *
 * 三维模型单独存一份，key 是 'crispsstore.shop.model.<id>'；
 * 还没落库的时候，模型先跟着 draft.model 走。
 *
 * actions
 *   getShop(id)        按 id 取一条店铺（没有返回 null）
 *   syncShop({...})    每次改动调用：写草稿；已有 shopId 的话顺便更新店铺模型
 *   commitDraft(info)  点「效果展示」：草稿落成持久化店铺（有 id 就编辑，否则新增）
 */
import { defineStore } from "pinia";
import { ref } from "vue";

const LIST_KEY = "crispsstore.shops";
const DRAFT_KEY = "crispsstore.shop.draft";
const modelKey = (id) => `crispsstore.shop.model.${id}`;

/* ------------------------------------------------ localStorage 读写（出错不抛） */
function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 存不下就算了，不影响当前编辑 */
  }
}

/* ---------------------------------------------------------------- 数据整理 */
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** 整理店铺基本信息 */
function normalize(info = {}, base = {}) {
  return {
    username: String(info.username ?? base.username ?? "").trim(),
    name: String(info.name ?? base.name ?? "").trim(),
    lng: clamp(num(info.lng, base.lng ?? 0), -180, 180),
    lat: clamp(num(info.lat, base.lat ?? 0), -90, 90),
  };
}

/** 读店铺列表（过滤掉坏数据） */
function readShops() {
  const list = readJSON(LIST_KEY, []);
  return Array.isArray(list) ? list.filter((s) => s && s.id) : [];
}

/** 读草稿（缺字段补默认值） */
function readDraft() {
  const draft = readJSON(DRAFT_KEY, null);
  return {
    shopId: draft?.shopId ?? null,
    scene: draft?.scene || "",
    building: draft?.building || "",
    step: Number(draft?.step) || 1,
    model: draft?.model || null,
  };
}

/* ---------------------------------------------------------------- store */
export const useShopStore = defineStore("shop", () => {
  const shops = ref(readShops());
  const draft = ref(readDraft());

  /** 按 id 取一条店铺（没有返回 null） */
  function getShop(id) {
    return shops.value.find((s) => Number(s.id) === Number(id)) || null;
  }

  /** 新增或编辑一条店铺：id 为空就新增（id 自增），否则原地更新，返回最新记录 */
  function saveShop(id, info, model) {
    const now = Date.now();
    let shop = id == null ? null : getShop(id);

    if (shop) {
      Object.assign(shop, normalize(info, shop), { updatedAt: now });
    } else {
      const nextId =
        shops.value.reduce((max, s) => Math.max(max, Number(s.id) || 0), 0) + 1;
      shop = { id: nextId, ...normalize(info), createdAt: now, updatedAt: now };
      shops.value.push(shop);
    }

    writeJSON(LIST_KEY, shops.value);
    if (model) writeJSON(modelKey(shop.id), model);
    return shop;
  }

  /** 写草稿（只传要改的字段）；模型跟着草稿一起存 */
  function saveDraft(patch) {
    draft.value = { ...draft.value, ...patch };
    writeJSON(DRAFT_KEY, draft.value);
  }

  /**
   * 同步当前工作状态：
   *   · 还没落库（shopId 为空）→ 只写草稿，点「效果展示」才持久化
   *   · 已经落库 → 每次改动直接把模型也写回店铺
   */
  function syncShop({ shopId = null, scene, building, step, model } = {}) {
    saveDraft({ shopId, scene, building, step, model });
    if (!shopId) return;
    saveShop(shopId, {}, model);
  }

  /** 点「效果展示」：草稿落成持久化店铺（有 id 就编辑，否则新增），并把 id 记回草稿 */
  function commitDraft(info = {}) {
    const id = getShop(draft.value.shopId) ? draft.value.shopId : null;
    const shop = saveShop(id, info, draft.value.model);
    saveDraft({ shopId: shop.id });
    return shop;
  }

  return { shops, draft, getShop, syncShop, commitDraft };
});
