// Lo que vgpu deja a mano del programador: texturas con mipmaps y subida desde un canvas.

import { texture, type Gpu, type Texture } from "vgpu";

const pipelines = new WeakMap<GPUDevice, Map<GPUTextureFormat, GPURenderPipeline>>();

const BLIT = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
struct Out { @builtin(position) clip: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Out(vec4f(p * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0), p);
}
@fragment fn fs(in: Out) -> @location(0) vec4f { return textureSample(src, smp, in.uv); }`;

export function mippedTexture(gpu: Gpu, size: readonly [number, number], label: string): Texture {
  return texture(gpu, {
    kind: "2d",
    size,
    format: "rgba8unorm",
    usage: ["texture_binding", "copy_dst", "render_attachment"],
    mipLevelCount: Math.floor(Math.log2(Math.max(...size))) + 1,
    label,
  });
}

export function buildMips(gpu: Gpu, tex: Texture): void {
  const device = gpu.gpu;
  let byFormat = pipelines.get(device);
  if (!byFormat) pipelines.set(device, (byFormat = new Map()));
  let pipeline = byFormat.get(tex.format);
  if (!pipeline) {
    const module = device.createShaderModule({ code: BLIT, label: "mipmaps" });
    pipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: tex.format }] },
    });
    byFormat.set(tex.format, pipeline);
  }
  const linear = device.createSampler({ minFilter: "linear", magFilter: "linear" });
  const encoder = device.createCommandEncoder({ label: "mipmaps" });
  for (let level = 1; level < tex.mipLevelCount; level++) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: tex.createView({ baseMipLevel: level, mipLevelCount: 1 }), loadOp: "clear", storeOp: "store" },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: tex.createView({ baseMipLevel: level - 1, mipLevelCount: 1 }) },
          { binding: 1, resource: linear },
        ],
      }),
    );
    pass.draw(3);
    pass.end();
  }
  device.queue.submit([encoder.finish()]);
}

export function upload(gpu: Gpu, image: HTMLCanvasElement | ImageData, tex: Texture, premultipliedAlpha = false): void {
  const { queue } = gpu.gpu;
  const size = [image.width, image.height] as const;
  // Los píxeles sueltos van tal cual, con el alfa sin mezclar.
  if (image instanceof ImageData) queue.writeTexture({ texture: tex.gpu }, image.data, { bytesPerRow: image.width * 4 }, size);
  else queue.copyExternalImageToTexture({ source: image }, { texture: tex.gpu, premultipliedAlpha }, size);
}

export function copyInto(gpu: Gpu, from: Texture, to: Texture): void {
  const encoder = gpu.gpu.createCommandEncoder();
  const [width, height] = from.size as readonly [number, number];
  encoder.copyTextureToTexture({ texture: from.gpu }, { texture: to.gpu }, [width, height]);
  gpu.gpu.queue.submit([encoder.finish()]);
}
