/**
 * 效果展示（第 4 步）里的「模型自带交互」
 *
 * 命名约定：交互件统一叫 interactive_【模型文件名称】_【部件】，例如
 *   interactive_freezer_horizontal_doorl   卧式冰柜 · 左门
 *
 * 交互动作目前只有两种，靠交互件的 userData 区分（都是局部数据）：
 *   1) 平移：startPosition / endPosition / state
 *      state = 'start' → 从 end 走回 start（目标 startPosition）
 *      state = 'end'   → 从 start 走到 end（目标 endPosition）
 *   2) 旋转：rotateAxis / rotateAngle / state
 *      rotateAxis 为 'x' | 'y' | 'z' 或 { x, y, z }（模板 clone 后 Vector3 会变成普通对象），
 *      角度单位是弧度
 *      state = 'end'   → 从初始姿态转到 rotateAngle
 *      state = 'start' → 从 rotateAngle 转回初始姿态（即 0）
 *
 * 点击只负责把 state 在 start / end 之间切一下，动画由 update(dt) 每帧推进：
 * 走到目标位置 / 角度就自动停住
 *
 * Home 只负责转发：
 *   const interactions = createInteractions({ getRoot, toPointer, getRaycaster })
 *   interactions.hover(clientX, clientY)     // 光标是否在交互件上（换手型）
 *   interactions.click(clientX, clientY)     // 点击：命中交互件就切状态，返回 true 表示这次点击被吃掉了
 *   interactions.update(dt)                  // 每帧推进动画（只在效果展示里调）
 *   interactions.reset()                     // 所有交互件回到 start 状态
 *
 * 注意：这些交互只在效果展示里生效，第 1/2/3 步不受影响。
 */
import * as THREE from 'three'

// 交互件的名字前缀
const PREFIX = 'interactive_'
// 平移速度（m/s）与旋转速度（rad/s）
const MOVE_SPEED = 1.4
const ROTATE_SPEED = 2.4
// state 的两个取值，点一下互相切换
const START = 'start'
const END = 'end'

/* ---------------------------------------------------- 对外接口 */
/**
 * @param {object} options
 * @param {() => THREE.Object3D | null} options.getRoot 交互件所在的根（Home 里是 world）
 * @param {(clientX: number, clientY: number) => void} options.toPointer 把屏幕坐标转成 NDC 并摆好射线
 * @param {() => THREE.Raycaster} options.getRaycaster 共享的 raycaster
 */
export function createInteractions({ getRoot, toPointer, getRaycaster } = {}) {
  // 被点过的交互件（Set 去重，同一部件不会重复推进）
  const tracked = new Set()
  // 复用的临时对象，避免每帧 new
  const _delta = new THREE.Vector3()
  const _axis = new THREE.Vector3()
  const _quat = new THREE.Quaternion()

  /** 把物体摆到指定角度（绕 rotateAxis）；模型建好的姿态就是 0（start）时的姿态 */
  function applyAngle(object, angle) {
    const data = object.userData
    const axis = data.rotateAxis
    // 轴支持 'x' | 'y' | 'z'、THREE.Vector3；模板 clone 后 Vector3 会变成 { x, y, z }，这里都认
    if (axis instanceof THREE.Vector3) _axis.copy(axis)
    else if (typeof axis === 'string') _axis.set(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0)
    else if (axis) _axis.set(axis.x || 0, axis.y || 0, axis.z || 0)
    else _axis.set(0, 1, 0)
    if (_axis.lengthSq() === 0) _axis.set(0, 1, 0) // 轴不对时兜底成 y 轴
    _axis.normalize()
    // 首次使用：记下 0° 的基准姿态（模型建好的姿态）
    if (!data.baseQuaternion) data.baseQuaternion = object.quaternion.clone()
    object.quaternion.copy(data.baseQuaternion).multiply(_quat.setFromAxisAngle(_axis, angle))
  }

  /**
   * 光标下最近的交互件
   * 只对 interactive_ 开头的节点做射线检测：挡在前面的墙体 / 玻璃 / 货架都不参与，
   * 所以店内的冰柜门也可以直接点到
   * @returns {{ node: THREE.Object3D, distance: number } | null}
   */
  function pickInteractiveAt(clientX, clientY) {
    const root = getRoot?.()
    const raycaster = getRaycaster?.()
    if (!root || !raycaster) return null
    toPointer?.(clientX, clientY)

    const nodes = []
    root.traverse((object) => {
      if (typeof object.name === 'string' && object.name.startsWith(PREFIX)) nodes.push(object)
    })
    if (nodes.length === 0) return null

    // 命中的可能是交互件的子网格：往上找到带前缀的那个节点
    for (const hit of raycaster.intersectObjects(nodes, true)) {
      let node = hit.object
      while (node) {
        if (typeof node.name === 'string' && node.name.startsWith(PREFIX)) {
          return { node, distance: hit.distance }
        }
        node = node.parent
      }
    }
    return null
  }

  /**
   * 点击：命中交互件就切换它的 state（'start' ⇄ 'end'），动画交给 update
   * @param {number} blockerDistance 挡在前面的其它可点物件离相机多远（商品）：
   *        交互件的距离比它更远，说明零食在前面，这次点击不算点到交互件
   * @returns {boolean} true = 这次点击被模型吃掉了（不要再当普通点击选商品）
   */
  function click(clientX, clientY, blockerDistance = null) {
    const hit = pickInteractiveAt(clientX, clientY)
    if (!hit) return false
    // 谁在前面打谁：零食在交互件前面时，把点击留给零食
    if (blockerDistance != null && hit.distance > blockerDistance) return false

    const data = hit.node.userData
    if (!data) return false
    data.state = data.state === START ? END : START
    tracked.add(hit.node)
    return true
  }

  /** 光标是否悬在可交互的部件上（展示模式里换手型光标用） */
  function hover(clientX, clientY) {
    return !!pickInteractiveAt(clientX, clientY)
  }

  /**
   * 每帧推进所有被点过的交互件：
   * 有 startPosition / endPosition 走平移，有 rotateAxis / rotateAngle 走旋转，
   * 走到 state 对应的目标就停下，等下一次点击
   */
  function update(dt) {
    if (!(dt > 0) || tracked.size === 0) return
    for (const node of tracked) {
      const data = node.userData
      if (!data || (data.state !== START && data.state !== END)) continue
      const toEnd = data.state === END

      // 1) 平移：startPosition ⇄ endPosition
      if (data.startPosition && data.endPosition) {
        const target = toEnd ? data.endPosition : data.startPosition
        _delta.copy(target).sub(node.position)
        const distance = _delta.length()
        if (distance < 1e-4) node.position.copy(target)
        else node.position.addScaledVector(_delta, Math.min(distance, MOVE_SPEED * dt) / distance)
        continue
      }

      // 2) 旋转：0 ⇄ rotateAngle
      if (data.rotateAxis !== undefined) {
        if (data.angle === undefined) data.angle = 0
        const target = toEnd ? data.rotateAngle || 0 : 0
        const diff = target - data.angle
        if (Math.abs(diff) < 1e-4) {
          data.angle = target
          applyAngle(node, target)
        } else {
          data.angle += Math.sign(diff) * Math.min(Math.abs(diff), ROTATE_SPEED * dt)
          applyAngle(node, data.angle)
        }
      }
    }
  }

  /** 复位：所有交互件回到 start 状态（位置 / 角度都回 start） */
  function reset() {
    for (const node of tracked) {
      const data = node.userData
      if (!data) continue
      data.state = START
      if (data.startPosition) node.position.copy(data.startPosition)
      if (data.rotateAxis !== undefined) {
        data.angle = 0
        applyAngle(node, 0)
      }
    }
    tracked.clear()
  }

  function dispose() {
    tracked.clear()
  }

  return { click, hover, update, reset, dispose }
}

export default createInteractions
