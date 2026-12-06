// 视频投影系统：把监控画面作为纹理，按相机投影矩阵贴合到 3DGS 与 Mesh 表面
import { DEG, cameraBasis, perspectiveMatrix, projectToImage, rayFromImage } from './geo.js';

const C = window.Cesium;

// 1x1 透明贴图：仅用于满足 CustomShader 构造时的 sampler 校验，实际纹理由我们自己接管
const PLACEHOLDER =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// 占位纹理的 uniform 描述：CustomShader 构造时需要合法的 resource / sampler
function placeholderTextureUniform() {
  return {
    resource: new C.Resource({ url: PLACEHOLDER }),
    sampler: new C.Sampler({
      wrapS: C.TextureWrap.CLAMP_TO_EDGE,
      wrapT: C.TextureWrap.CLAMP_TO_EDGE,
      minificationFilter: C.TextureMinificationFilter.LINEAR,
      magnificationFilter: C.TextureMagnificationFilter.LINEAR,
    }),
    pixelDatatype: C.PixelDatatype.UNSIGNED_BYTE,
  };
}

// COLOR_0 与视频纹理都是 sRGB 编码值；本场景 `scene.highDynamicRange === false`，
// 管线末尾不再做线性→sRGB 编码，因此颜色按原值直出即可（1.0）。
// 若将来打开 HDR / 色调映射，把它改成 2.2 做一次解码即可。
const COLOR_GAMMA = 1.0;
// 原始 PLY 的高斯不透明度中位只有 0.38（99 分位 0.78，没有一片 >0.9），
// 直接渲染就是半透明雾状；用 gamma 提权后才撑得起"实体表面"。
const ALPHA_GAMMA = 0.5;

// 高斯着色器文本：depthMode=true 时改为不透明通道（写深度），以换取与 Mesh 的双向遮挡
function splatFragmentText(depthMode) {
  return `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  vec3 base = material.diffuse;
  // 背景"白雾"：采集时带入的高亮度、低饱和高斯，压暗并大幅削弱不透明度
  float lum = dot(base, vec3(0.2126, 0.7152, 0.0722));
  float sat = max(max(base.r, base.g), base.b) - min(min(base.r, base.g), base.b);
  float haze = smoothstep(0.70, 0.95, lum) * (1.0 - smoothstep(0.10, 0.22, sat));
  base = mix(base, vec3(0.30, 0.33, 0.38), haze * 0.6);
${depthMode ? '  if (haze > 0.45 || material.alpha < 0.06) { discard; }' : ''}
  float mask = 0.0;
  vec3 col = vec3(0.0);
  if (u_videoMix > 0.001) {
    vec4 clip = u_camProj * vec4(u_camBasis * (fsInput.attributes.positionEC - u_eyeOffset), 1.0);
    if (clip.w > 0.0) {
      vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
      if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
        vec2 e = abs(uv - 0.5) * 2.0;
        float feather = 1.0 - smoothstep(0.86, 1.0, max(e.x, e.y));
        float nearFade = smoothstep(0.6, 3.0, clip.w);
        mask = u_videoMix * feather * nearFade;
        // 裁掉监控画面自带的 HUD 边条，投影时只保留有效画面
        vec2 uv2 = (uv - 0.5) * 0.72 + 0.5;
        col = texture(u_video, uv2).rgb;
        // 轻微提对比：高斯表面是软边点云，直接贴图容易被"糊"掉
        col = clamp((col - 0.5) * 1.05 + 0.5, 0.0, 1.0);
      }
    }
  }
  // 解码到线性空间再混合，管线的编码 / 色调映射只发生一次
  vec3 baseLin = pow(clamp(base, 0.0, 1.0), vec3(${COLOR_GAMMA}));
  vec3 colLin = pow(clamp(col * u_videoGain, 0.0, 1.0), vec3(${COLOR_GAMMA}));
  // 0.65：投影要"看得见画面内容"，0.42 以下基本只是一层暖色
  material.diffuse = mix(baseLin, colLin, mask * 0.65);
  // 实心度：原始高斯不透明度中位仅 0.38，做 gamma 提权后才像实体表面
  float a = pow(clamp(material.alpha, 0.0, 1.0), ${ALPHA_GAMMA});
  // 覆盖区再提一点不透明度，避免视频被层层半透明高斯稀释
  material.alpha = clamp(a * (1.0 - 0.85 * haze) * (1.0 + 0.45 * mask), 0.0, 1.0);
${depthMode ? '  material.alpha = 1.0;' : ''}
}
`;
}
const MESH_FS = `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  vec3 base = material.diffuse;
  float mask = 0.0;
  vec3 col = vec3(0.0);
  if (u_videoMix > 0.001) {
    vec4 clip = u_camProj * vec4(u_camBasis * (fsInput.attributes.positionEC - u_eyeOffset), 1.0);
    if (clip.w > 0.0) {
      vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
      if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
        vec2 e = abs(uv - 0.5) * 2.0;
        float feather = 1.0 - smoothstep(0.88, 1.0, max(e.x, e.y));
        mask = u_videoMix * feather;
        vec2 uv2 = (uv - 0.5) * 0.72 + 0.5;
        col = texture(u_video, uv2).rgb;
      }
    }
  }
  // 视频纹理与高斯同处一个色彩空间，按同一 gamma 处理（当前为 1.0，即原值）
  vec3 colLin = pow(clamp(col * u_videoGain, 0.0, 1.0), vec3(${COLOR_GAMMA}));
  material.diffuse = mix(base, colLin * 0.45, mask);
  material.emissive += colLin * mask * 0.62;
  material.emissive += vec3(0.03, 0.05, 0.07);
}
`;

export class ProjectionSystem {
  constructor(scene, frame) {
    this.scene = scene;
    this.frame = frame;
    this.channel = null;
    this.basis = null;
    this.aspect = 16 / 9;
    this.fov = 42;
    this.mixValue = 0;
    this.targetMix = 0;
    this.videoEl = null;
    this.videos = new Map();
    this.textures = new Map();
    this.activeTexture = null;
    this.switching = false;

    // 共享的 uniform 对象：每帧原地修改，着色器逐帧读取
    this.u = {
      video: { type: C.UniformType.SAMPLER_2D, value: placeholderTextureUniform() },
      camProj: { type: C.UniformType.MAT4, value: perspectiveMatrix(this.fov * DEG, this.aspect, 0.35, 220) },
      camBasis: { type: C.UniformType.MAT3, value: new C.Matrix3() },
      eyeOffset: { type: C.UniformType.VEC3, value: new C.Cartesian3() },
      mix: { type: C.UniformType.FLOAT, value: 0 },
      gain: { type: C.UniformType.FLOAT, value: 1.0 },
    };

    this._m3a = new C.Matrix3();
    this._m3b = new C.Matrix3();
    this._invView = new C.Matrix4();
    this._rmy = new C.Matrix3();

    // 高斯是否走"写深度"的不透明通道（深度互遮挡）
    this.depthMode = false;
    this._tileset = null;

    this.splatShader = this._makeSplatShader(false);
    this.meshShader = new C.CustomShader({
      uniforms: {
        u_video: this.u.video,
        u_camProj: this.u.camProj,
        u_camBasis: this.u.camBasis,
        u_eyeOffset: this.u.eyeOffset,
        u_videoMix: this.u.mix,
        u_videoGain: this.u.gain,
      },
      fragmentShaderText: MESH_FS,
    });

    // 接管 sampler：返回我们逐帧上传的视频纹理
    [this.splatShader, this.meshShader].forEach((cs) => this._hookTexture(cs));

    scene.preRender.addEventListener(() => this.update());
  }

  _hookTexture(cs) {
    const tm = cs._textureManager;
    if (tm) tm.getTexture = () => this.activeTexture || this.scene.context.defaultTexture;
  }

  // 构建高斯 CustomShader：depthMode 决定走半透明叠加还是"不透明+写深度"
  _makeSplatShader(depthMode) {
    const cs = new C.CustomShader({
      translucencyMode: depthMode
        ? C.CustomShaderTranslucencyMode.OPAQUE
        : C.CustomShaderTranslucencyMode.TRANSLUCENT,
      uniforms: {
        u_video: this.u.video,
        u_camProj: this.u.camProj,
        u_camBasis: this.u.camBasis,
        u_eyeOffset: this.u.eyeOffset,
        u_videoMix: this.u.mix,
        u_videoGain: this.u.gain,
      },
      fragmentShaderText: splatFragmentText(depthMode),
    });
    this._hookTexture(cs);
    return cs;
  }

  // 切换深度模式：不透明写深度后，高斯会先于 Mesh 绘制并写入深度缓冲，
  // 于是两者能按真实深度互相遮挡；代价是失去 alpha 累积的柔和边缘。
  setDepthMode(on) {
    const v = !!on;
    if (this.depthMode === v) return v;
    this.depthMode = v;
    this.splatShader = this._makeSplatShader(v);
    if (this._tileset) this._tileset.customShader = this.splatShader;
    return v;
  }

  bindSplat(tileset) {
    this._tileset = tileset;
    tileset.customShader = this.splatShader;
  }

  bindMesh(model) {
    model.customShader = this.meshShader;
  }

  ensureVideo(channel) {
    if (this.videos.has(channel.id)) return this.videos.get(channel.id);
    const v = document.createElement('video');
    v.src = channel.video;
    v.loop = true;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('playsinline', '');
    v.dataset.channel = channel.id;
    this.videos.set(channel.id, v);
    return v;
  }

  ensureTexture(channel) {
    if (this.textures.has(channel.id)) return this.textures.get(channel.id);
    const tex = new C.Texture({
      context: this.scene.context,
      width: 1280,
      height: 720,
      pixelFormat: C.PixelFormat.RGBA,
      pixelDatatype: C.PixelDatatype.UNSIGNED_BYTE,
      sampler: new C.Sampler({
        wrapS: C.TextureWrap.CLAMP_TO_EDGE,
        wrapT: C.TextureWrap.CLAMP_TO_EDGE,
        minificationFilter: C.TextureMinificationFilter.LINEAR,
        magnificationFilter: C.TextureMagnificationFilter.LINEAR,
      }),
    });
    this.textures.set(channel.id, tex);
    return tex;
  }

  setChannel(channel) {
    this.channel = channel;
    this.basis = cameraBasis(channel.position, channel.target);
    this.fov = channel.fov;
    this.u.camProj.value = perspectiveMatrix(this.fov * DEG, this.aspect, 0.35, 220);
    const video = this.ensureVideo(channel);
    this.videoEl = video;
    this.activeTexture = this.ensureTexture(channel);
    video.play().catch(() => {});
  }

  setGain(v) {
    this.u.gain.value = v;
  }

  enable(on) {
    this.targetMix = on ? 1 : 0;
  }

  setMixImmediate(v) {
    this.mixValue = v;
    this.targetMix = v;
    this.u.mix.value = v;
  }

  update() {
    this.mixValue += (this.targetMix - this.mixValue) * 0.1;
    this.u.mix.value = this.mixValue < 0.004 ? 0 : this.mixValue;

    if (this.videoEl && this.activeTexture && this.videoEl.readyState >= 2) {
      try {
        this.activeTexture.copyFrom({ source: this.videoEl });
      } catch (e) { /* 视频尺寸尚未就绪 */ }
    }

    if (!this.basis) return;
    const scene = this.scene;
    const { right: r, up: u, forward: f, position } = this.basis;
    const enuRot = this.frame.enuRotation;
    const toEcef = (v) => C.Matrix3.multiplyByVector(enuRot, new C.Cartesian3(v[0], v[1], v[2]), new C.Cartesian3());
    const rw = toEcef(r), uw = toEcef(u), fw = toEcef(f);
    this._rmy = C.Matrix3.fromColumnMajorArray(
      [rw.x, rw.y, rw.z, uw.x, uw.y, uw.z, -fw.x, -fw.y, -fw.z],
      this._rmy
    );
    const invView = C.Matrix4.inverseTransformation(scene.camera.viewMatrix, this._invView);
    const Rc = C.Matrix4.getMatrix3(invView, this._m3a);
    C.Matrix3.transpose(this._rmy, this._m3b);
    C.Matrix3.multiply(this._m3b, Rc, this.u.camBasis.value);

    const posWC = this.frame.toWorld(position);
    C.Matrix4.multiplyByPoint(scene.camera.viewMatrix, posWC, this.u.eyeOffset.value);
  }

  rayFromPixel(u, v) {
    if (!this.basis) return null;
    return rayFromImage(this.basis, this.fov * DEG, this.aspect, u, v);
  }

  projectPoint(p) {
    if (!this.basis) return null;
    return projectToImage(this.basis, this.fov * DEG, this.aspect, p);
  }
}
