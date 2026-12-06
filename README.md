项目名称：云边有个小卖部

模拟真实开店流程，允许进行店面选择、店内布局及店外环境美化、上架商品、模拟客户视角漫游参观

一些模型相关设定：

1. 场景模型定义接近20*20的plane_layer
2. 建筑模型定义接近10*10的base_layer ，plane_layer
3. 可以摆放商品的家具模型需要定义produce_layer
4. 家具和装饰品的xz是0.5的倍数
5. 三维场景中：1单位=1米，网格有三种：
    - 场景和建筑对接：1*1
    - 摆放家具：0.5*0.5
    - 摆放商品：0.01*0.01
6. 有特定交互（目前是旋转和平移）的结点命名为"interactive_【文件名称】_【部件】"，需要传递的数据interactive.js
7. 效果展示：店外看整店、店内可切楼层 / 方向键漫游 / 滚轮缩放，点商品可看详情并加购：

环境及店面选择

![环境及店面选择](src/assets/pages_preview/1.webp)

放置家具及环境布置-1层

![放置家具及环境布置-1层](src/assets/pages_preview/2.webp)

放置家具及环境布置-2层

![放置家具及环境布置-2层](src/assets/pages_preview/3.webp)

上架商品

![上架商品](src/assets/pages_preview/4.webp)

效果展示-1层

![效果展示-1层](src/assets/pages_preview/5.webp)

效果展示-2层

![效果展示-2层](src/assets/pages_preview/6.webp)
