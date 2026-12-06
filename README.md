#  3DGS 与 Mesh 融合 + 监控视频空间化

基于 CesiumJS（1.148.1）的演示页：同一场景内叠合 **3DGS 高斯泼溅模型**与 **Mesh 场景模型**，
并把三路监控画面按真实机位投影贴合到模型表面，实现「场景 ↔ 视频」双向联动浏览。

## 一、启动

```bash
node server.js          # 默认 http://localhost:8080/index.html
# 或指定端口
PORT=8090 node server.js
```

- 页面必须经 HTTP 访问（`file://` 下 wasm / 视频纹理会被拦）。
- `server.js` 是零依赖静态服务器，支持 Range 请求（视频拖动/循环播放需要），
  并内置 `.glb / .mp4 / .wasm / .json` 的 MIME。
- 首次在无 GPU 环境（虚拟机、远程桌面、SwiftShader）打开时，页面会自动降级到轻量模型；
  也可用 URL 参数强制：
  - `?full=1` 高清（190 万高斯，约 80MB，首屏较慢）
  - `?lite=1` 轻量（16 万高斯，约 6.8MB）
  - `?clean=1` 隐藏网格地面与灯带，便于截静帧
  - `?res=0.7` 降分辨率渲染（帧缓冲按面积减少）：1440×900 下显存从 183MB 降到 125MB
- 界面上「渲染质量」也可实时切换（会重载 tileset，保留当前视角与通道）。

## 二、目录

```
public/
  index.html              页面骨架：顶栏 / 左「监控通道+画面」/ 右「场景控制」/ 状态栏
  app/
    config.js             场景原点、通道（机位/目标/FOV）、预设视角 —— 常改就改这里
    geo.js                本地 ENU 坐标工具：向量、相机基、投影矩阵、射线求交、图像反投影
    projection.js         视频投影系统：CustomShader + 视频纹理逐帧上传 + 投影 uniform
    main.js               主流程：viewer、加载、通道 UI、视锥、事件、HUD、漫游
    styles.css            深色科技风 UI
  assets/
    splat/splat.glb       3DGS 全量（190 万高斯）
    splat/splat_lite.glb  3DGS 轻量（16 万高斯）
    splat/*.tileset.json  3D Tiles 入口（声明 KHR_gaussian_splatting 扩展）
    splat/manifest.json   转换参数与包围盒
    mesh/site.glb         程序化生成的展台/背景墙/立杆/值守舱/围栏
    video/cam1~3.mp4(+jpg) 三路监控画面与封面
  vendor/cesium/          CesiumJS 运行时（从 node_modules 复制，勿手改）
tools/
  build_splat.py          PLY(3DGS) → GLB/tileset 转换（含 SPZ 压缩属性、Z-up→Y-up、尺度归一）
  build_mesh.js           生成 site.glb
  make_videos.py          ffmpeg 切片/调色生成三路视频与封面
  interact.js 等          Playwright 回归脚本（切通道 / 点画面 / 点表面 / 截图）
```

## 三、三条核心交互

| 操作 | 结果 |
| --- | --- |
| 点左侧通道卡片 | 相机飞向该机位（视锥整段入画），面板切到该路画面，视锥与覆盖区高亮 |
| 点场景里的相机图标 | 视频面板同步切到该路画面，不改变当前观察位置 |
| 点视频画面任意位置 | 由像素反投影射线与场景求交，场景飞到该空间点并落标记 |
| 点模型表面 | 反算该点落在哪个通道视锥内，画面切到覆盖它的相机并落标记 |
| 拖拽/滚轮/漫游 | 画面持续播放；投影 uniform 每帧随相机基更新，贴合随视角正确变化 |
| 右侧开关 | 3DGS 显隐、Mesh 显隐、视锥/覆盖区显隐、**深度互遮挡**；投影强度滑杆实时淡入淡出 |

## 四、投影实现要点

1. **一条纹理，两个着色器**：`ProjectionSystem` 持有 `u_video`(SAMPLER_2D)、`u_camProj`(MAT4)、
   `u_camBasis`(MAT3)、`u_eyeOffset`(VEC3)、`u_videoMix`、`u_videoGain` 六个 uniform 对象，
   两个 `CustomShader`（高斯 / Mesh）共用同一份对象，`scene.preRender` 里原地改值。
2. **采样纹理自己上传**：构造 CustomShader 时 `SAMPLER_2D` 需要合法 uniform 对象，
   故用 1×1 占位纹理满足校验，随后覆盖 `shader._textureManager.getTexture` 返回逐帧
   `texture.copyFrom({ source: videoEl })` 的视频纹理。
3. **投影到屏幕空间**：片元里
   `clip = u_camProj * vec4(u_camBasis * (positionEC - u_eyeOffset), 1)`，
   `uv = clip.xy / clip.w * 0.5 + 0.5`，落在 `[0,1]` 才取色，边缘 feather 渐隐、
   近处按 `clip.w` 淡出避免贴脸花屏。
4. **相机基变换**：`u_camBasis = transpose(R_enu→ECEF · [right,up,-forward]) * R_view`，
   把世界方向转进「相机本地」再乘投影矩阵；`u_eyeOffset` 为机位在视空间的坐标，
   所以拖动场景时投影不动、视角变化时自然产生透视位移。
5. **画面裁边**：监控源画面自带 HUD 边条，采样时 `uv2 = (uv - 0.5) * 0.72 + 0.5` 内缩。
6. **白雾抑制**：采集带入的高亮度低饱和高斯（约占 22%）在片元里压色**并削弱 alpha**
   （`material.alpha *= 1 - 0.85*haze`），否则它们会糊成一团盖住模型。
7. **颜色空间**：`COLOR_0` 里存的是训练得到的 sRGB 原值，本场景
   `scene.highDynamicRange === false`，管线末尾不再做线性→sRGB 编码，所以按原值直出才是对的。
   文件顶部的 `COLOR_GAMMA` 就是这一步的开关：**改成 2.2 会把模型整体压黑**（实测），
   只有在打开 HDR / 色调映射时才需要解码。
8. **实心度**：原始 PLY 的不透明度中位仅 0.38、99 分位 0.78、没有一片 >0.9，
   按原值渲染就是半透明雾状、能透出背后的网格线。片元里对 alpha 做 `^0.5` 提权
   （`ALPHA_GAMMA`）后才撑得起实体表面——这与参考点云预览里的 `opacity*1.6` 提权是同一个量级。
   视频对高斯的染色也同步降到 `mask * 0.30`，避免模型被街景画面整体染成暖金色。
   但 0.30 时投影几乎只剩一层暖色（看不出画面内容），最终取 `mask * 0.65`，
   并在覆盖区把 alpha 再抬 `1 + 0.45*mask`——高斯是层层半透明叠加，
   不抬不透明度的话，后面几十层会把最前面的画面稀释掉。

## 五、3DGS 与 Mesh 的深度关系（重要）

Cesium 内部对高斯泼溅的绘制状态（1.148.1，`buildGSplatDrawCommand`）：

```js
Pass 枚举：… CESIUM_3D_TILE:6, OPAQUE:9, TRANSLUCENT:10, VOXELS:11, GAUSSIAN_SPLATS:12
renderStateOptions = {
  depthTest: { enabled: true, func: LESS_OR_EQUAL },   // 有深度测试
  depthMask: false,                                    // 但不写深度
  blending: PRE_MULTIPLIED_ALPHA_BLEND
}
// 若 customShader.translucencyMode === OPAQUE：
//   pass = CESIUM_3D_TILE(6), blending = DISABLED, depthMask = true
```

由此得到三条确定结论：

1. **Mesh 在前 → 遮挡高斯：正确**。Mesh 在 OPAQUE(9) 先画并写深度，高斯在 12 号通道
   `LESS_OR_EQUAL` 测试，被挡住的部分自然不画。
2. **高斯在前 → 遮挡 Mesh：默认不正确**。高斯不写深度，且它在 Mesh 之后绘制，
   于是高斯**后面**的 Mesh（如远侧立杆、背景墙）会透过半透明高斯继续显示。
   靠近看像是「杆子从石头里透出来」。
3. 另有固有限制：单个高斯的整片 quad 共用**中心深度**，跨越 Mesh 表面时按整片归类，
   极端近距穿插处会出现整片压过/整片被裁的瑕疵——这与是否写深度无关。

### 解决方案：右侧「深度互遮挡」开关（`?depth=1` 可强制开启）

把高斯切到官方的不透明通道（`CustomShaderTranslucencyMode.OPAQUE`），高斯因此
先于 Mesh 绘制并写入深度缓冲，两者可**双向**正确遮挡。实测踩到并修掉了两个坑：

- 只切 `OPAQUE` 会得到**整片黑模型**：混合关闭后，高斯输出的是预乘 alpha 的颜色，
  而场景 FBO 的 alpha 通道又会参与最终合成。解法是在片元里 `discard` 掉 alpha < 0.06
  的片元，并把 `material.alpha` 置 1，颜色即恢复正常（不要反预乘，会过曝成白团）。
- 代价很明确：失去 alpha 累积 → 边缘从柔和渐变变成**硬边点片**，稀疏区域出现空洞。
  190 万高斯下还能看，16 万高斯下颗粒感明显。

开关前后对照（同一视角、同一场景）：

| | 半透明（默认） | 深度互遮挡 |
| --- | --- | --- |
| 表面观感 | 连续柔和 | 硬边点片，稀疏处有空洞 |
| 高斯遮挡其后 Mesh | ✗ 透出 | ✓ |
| Mesh 遮挡其后的高斯 | ✓ | ✓ |
| 边缘/性能 | 正常（混合开销小） | 略快（无混合），但填充率受 hard edge 影响可忽略 |

### 想两者兼得的三条进阶路线（本项目未采用）

1. **深度预通道 + 双 tileset**：复制一份 tileset 以 OPAQUE 模式只写深度（`colorMask` 全关），
   再让原 tileset 正常混合绘制。效果最好，但 `colorMask` 只能改私有 `renderStateOptions`，
   且深度预通道会把每像素最近的一个 splat 写死，导致原通道只有最前面那片能通过测试。
2. **自己接管高斯渲染**：不用 Cesium 的 GS 通道，把 splat 当点云自己画（自带深度、可做
   屏幕空间 FBO 合成），控制力最强，工作量等于重写渲染器。
3. **两阶段离屏合成**：GS 与 Mesh 各渲一张 color+depth，在合成 pass 里按深度做一次
   `over` 混合。需要接管 Cesium 的 pass 序列，公开 API 做不到。

## 六、重新生成资产

```bash
python tools/build_splat.py --ply ../2c11a903.ply --scale 9.5   # 生成 splat.glb + lite + tileset
node   tools/build_mesh.js                                       # 生成 site.glb
python tools/make_videos.py                                      # 生成 cam1~3.mp4/jpg
```

坐标系：本地 ENU（X 东 / Y 北 / Z 上，米），原点由 `config.js` 的 `SCENE_ORIGIN` 定位，
`SPLAT_BASE_Z = 0.28` 决定高斯模型落在展台顶面的高度。

两个必须注意的坑（都已在脚本里固定）：

- `KHR_gaussian_splatting:ROTATION` 属性要用 PLY 的 **`(w, x, y, z)` 原序**。
  参考项目 `njuvgp/cesium-3dgs-demo` 把它重排成 `(x, y, z, w)`，那是因为它**直接构造
  `GaussianSplatPrimitive`**、走 Cesium `Quaternion` 的 API；在 glTF 属性路径下按那样重排，
  实测所有高斯协方差退化、模型整体消失。
- tileset 的 `geometricError` 不能写 0，否则 Cesium 认为根节点不需要细化，直接不加载内容（黑屏）。

### 球谐高阶项（SH）

默认 `--sh 0` 只用 DC 项（每片 46 B）。需要“随视角变化的光泽”时可以打开高阶：

| `--sh` | 每片额外 | full GLB | lite GLB | SH 纹理（190 万） |
| --- | --- | --- | --- | --- |
| 0（默认） | 0 | 83.6 MB | 7.0 MB | 0 |
| 1 | 36 B | ≈152 MB | ≈12.9 MB | 46 MB |
| 3 | 180 B | **425.6 MB** | 35.8 MB | **228 MB** |

实现要点（Cesium 的解析规则，逆向确认过）：

- 每个 SH 系数一个 VEC3 属性，名字形如 `_SH_DEGREE_1_COEF_i`（i 从 0 递增）；
  **阶数由属性个数推断**（3→1 阶 / 8→2 阶 / 15→3 阶），名字里那个数字要写 1，
  写 3 会让打包偏移越界、系数错位。
- PLY 的 `f_rest` 是**通道优先**排布（前 N 个 R、接着 N 个 G、再 N 个 B），
  所以第 i 个属性 = `(rest[i], rest[N+i], rest[2N+i])`，N = 每通道系数个数。
- 自检：`content._sphericalHarmonicsDegree == 3`，且
  `_packedSphericalHarmonicsData.length == points × 30`。

**默认仍用 `--sh 0`**，原因是收益与成本不对等：本资产 SH 一阶项的 |贡献| 均值只有 0.033、
95 分位 0.12（≈ 8/255），观感差别很小，而体积涨 5 倍、显存涨 228MB；并且 425.6MB
超过 GitHub 单文件 100MB 硬限制，push 不上去。要看 3 阶效果就本地跑：

```bash
python tools/build_splat.py --sh 3 --only full   # 425MB，仅本地，勿提交
```


## 七、显存与性能

在 1440×900、DPR=1、高清模型（190 万高斯）下，用 GL 调用插桩实测（`tools/vram_probe2.js`）：

| 项目 | 占用 | 说明 |
| --- | --- | --- |
| 高斯数据纹理 | **58 MB** | 8192×464 的 RGBA32UI（每片高斯 2 texel × 16B），由 wasm 生成，GPU 排序要用 |
| 全屏 RT / MSAA | **约 75 MB** | 跟随分辨率面积 × MSAA 采样数 |
| 视频纹理 | 3.5 MB / 路 | 1280×720 RGBA，逐帧 `copyFrom` |
| 顶点 / 索引缓冲 | 7 MB | |
| **合计** | **约 183 MB** | 4K 全屏时全屏 RT 部分约 ×5.5 |

已做的三处收敛：

- `scene.msaaSamples = 2`（软件渲染为 1）。高斯是软边、Mesh 是平直几何，4x 收益很小，
  默认 4x 在 1440×900 就吃 40MB，4K 下是 200MB 量级。
- 关闭 FXAA（已有 MSAA，且会多申请一张全屏 RT）。
- `?res=0.75` 之类的分辨率缩放：帧缓冲按面积降，实测 `res=0.7` 时总显存 183 → 125MB。
- 想在低显存机器上跑，直接用「流畅 16 万高斯」，高斯纹理从 58MB 降到 5MB。

## 八、已知限制

- SwiftShader（软件渲染）下约 20–45 FPS，全量高斯首屏需 15–25 秒；真实 GPU 下应显著更快。
- 深度关系见第五节：默认半透明模式下**高斯不会遮挡其后的 Mesh**；需要互相遮挡时打开
  「深度互遮挡」开关，代价是表面由柔和渐变变为硬边点片。极端近距穿插处的"整片归类"
  瑕疵两种模式都存在（单个高斯 quad 共用中心深度的固有限制）。
- 高斯的不透明度依赖片元提权（`ALPHA_GAMMA = 0.5`）。若换成不透明度分布正常的 3DGS 资产，
  应把这个值调回 1.0，否则表面会过硬。
- 视频为三路循环播放的本地 MP4，接真实 RTSP/WebRTC 时把 `projection.js` 里的 `videoEl`
  换成对应 `<video>`/`ImageBitmap` 源即可，其余链路不变。
