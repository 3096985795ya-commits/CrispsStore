/**
 * .glb 建筑的门补齐成交互件（.glb 只有导出时的原始节点名，没法在模型文件里写）
 *
 * 目前只有 house1：
 *   Door_L1 / Door_L2 → interactive_house1_doorl
 *   Door_R1 / Door_R2 → interactive_house1_doorr
 *
 * 铰链在节点原点上（网格从原点往一侧长）：
 *   · 左扇往 +x 长 → 绕 y 轴 +90° 往屋外（-z）推开
 *   · 右扇往 -x 长 → 绕 y 轴 -90° 往屋外推开
 * 其余 .js 建筑的门直接写在各自模型里（house2 / house3 / house4 / house5）。
 */
export function prepareGlbHouseDoors(key, root) {
  if (key !== 'house1') return

  root.traverse((node) => {
    if (node.name === 'Door_L1' || node.name === 'Door_L2') {
      node.name = 'interactive_house1_doorl'
      node.userData.rotateAxis = 'y'
      node.userData.rotateAngle = Math.PI / 2
      node.userData.state = 'start'
    } else if (node.name === 'Door_R1' || node.name === 'Door_R2') {
      node.name = 'interactive_house1_doorr'
      node.userData.rotateAxis = 'y'
      node.userData.rotateAngle = -Math.PI / 2
      node.userData.state = 'start'
    }
  })
}

export default prepareGlbHouseDoors
