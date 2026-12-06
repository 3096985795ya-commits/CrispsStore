<script setup>
/**
 * PayDialog —— 结账二维码（支付宝 / 微信 扫码支付）
 *
 * 金额变化时用 qrcode 在本地生成二维码（不联网）。
 *
 * props（* = 必传）
 *   modelValue  boolean           默认 false   弹窗开不开，配合 v-model 用
 *   amount      string | number   默认 '0.00'  支付金额，原样显示在二维码下方
 *
 * emits
 *   update:modelValue  (open: boolean)   关闭弹窗
 *   paid               ()                点了「完成支付」
 */
import { ref, watch } from 'vue'
import QRCode from 'qrcode'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  amount: { type: [String, Number], default: '0.00' },
})

const emit = defineEmits(['update:modelValue', 'paid'])

const qr = ref('')

watch(
  () => [props.modelValue, props.amount],
  async ([open, amount]) => {
    if (!open) return
    const payload = `crispsstore://pay?amount=${amount}`
    qr.value = await QRCode.toDataURL(payload, {
      margin: 1,
      width: 220,
      // 二维码是画出来的像素图，要保证扫码识别，固定深蓝 / 纯白（不是皮肤色）
      color: { dark: '#1b2b45ff', light: '#ffffffff' },
    })
  },
  { immediate: true },
)
</script>

<template>
  <el-dialog
    :model-value="props.modelValue"
    class="crisps-dialog"
    title="扫码支付"
    width="300px"
    align-center
    :show-close="false"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="pay">
      <img v-if="qr" class="pay__qr" :src="qr" alt="支付二维码" draggable="false" />
      <p class="pay__amount">¥{{ props.amount }}</p>
      <p class="pay__tip">请使用支付宝或微信扫码支付</p>
    </div>

    <template #footer>
      <div class="pay__footer">
        <button class="btn" type="button" @click="emit('update:modelValue', false)">
          关闭
        </button>
        <button class="btn btn--primary" type="button" @click="emit('paid')">
          完成支付
        </button>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.pay {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 4px 0 2px;
}

.pay__qr {
  width: 190px;
  height: 190px;
  border-radius: 10px;
  background: $c-white;
  padding: 6px;
  box-shadow: $c-card-shadow;
}

.pay__amount {
  margin: 2px 0 0;
  font-size: 20px;
  font-weight: 700;
  color: $c-warm;
}

.pay__tip {
  margin: 0;
  font-size: 12px;
  opacity: 0.7;
}

.pay__footer {
  display: flex;
  justify-content: center;
  gap: 10px;
}
</style>
