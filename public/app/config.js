// 场景与通道配置：所有坐标均为本地 ENU（X 东 / Y 北 / Z 上，单位：米）
export const SCENE_ORIGIN = { lon: 116.3913, lat: 39.9072, height: 0 };

// 3DGS 模型落在展台顶面（z = 0.35）
export const SPLAT_BASE_Z = 0.28;

export const SPLAT_TILESET = {
  full: '/assets/splat/splat.tileset.json',
  lite: '/assets/splat/splat_lite.tileset.json',
};

export const MESH_MODEL = '/assets/mesh/site.glb';

// 视锥显示参数
export const FRUSTUM_NEAR = 0.5;
export const FRUSTUM_FAR = 20;

// 三路监控通道：机位取自场景中的三根监测立杆
export const CHANNELS = [
  {
    id: 'cam1',
    code: 'CAM-01',
    name: '遗址正面 · 全景',
    pole: '北侧立杆 01',
    video: '/assets/video/cam1.mp4',
    poster: '/assets/video/cam1.jpg',
    position: [-7.6, 5.6, 5.72],
    target: [0.0, -0.3, 1.45],
    fov: 32,
    resolution: '1280 × 720',
    note: '覆盖遗址西侧立面与展台',
  },
  {
    id: 'cam2',
    code: 'CAM-02',
    name: '遗址东侧 · 特写',
    pole: '东南立杆 02',
    video: '/assets/video/cam2.mp4',
    poster: '/assets/video/cam2.jpg',
    position: [7.0, -4.8, 5.12],
    target: [0.2, 0.4, 1.6],
    fov: 26,
    resolution: '1280 × 720',
    note: '长焦特写，覆盖东部构件与轮盘',
  },
  {
    id: 'cam3',
    code: 'CAM-03',
    name: '遗址俯瞰 · 广角',
    pole: '东北立杆 03',
    video: '/assets/video/cam3.mp4',
    poster: '/assets/video/cam3.jpg',
    position: [7.4, 6.2, 6.42],
    target: [-0.9, -0.4, 1.25],
    fov: 38,
    resolution: '1280 × 720',
    note: '高位广角，覆盖全展台与保护墙',
  },
];

// 预设视角
export const VIEW_PRESETS = {
  overview: { name: '全景', position: [12.5, -13.5, 7.6], target: [0, -0.4, 1.3], fov: 44 },
  top: { name: '俯视', position: [0.02, -1.2, 21], target: [0, 0, 0.9], fov: 42 },
  near: { name: '近景', position: [6.4, -7.6, 4.0], target: [0, 0, 1.9], fov: 38 },
  front: { name: '正视', position: [0, -13.5, 3.6], target: [0, 0, 1.9], fov: 34 },
};
