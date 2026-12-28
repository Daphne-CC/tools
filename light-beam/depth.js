// How near is each part of the picture? Answered by Depth Anything V2 Small (Apache-2.0), running on this device.
// The model comes from a CDN the first time and is then kept by the browser. Photos are never uploaded.
window.Depth = (() => {
  const code = `
    import { pipeline, RawImage } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
    const MODEL = 'onnx-community/depth-anything-v2-small', revision = '4472b7362082ad9968fee890ca0f1e5aca36b93d';
    const FINE = 770; let pipe = null, rough = false;
    async function open(progress_callback) {
      let gpu = null; try { gpu = await navigator.gpu?.requestAdapter(); } catch {}
      if (gpu) try { return await pipeline('depth-estimation', MODEL, { revision, device: 'webgpu', dtype: gpu.features.has('shader-f16') ? 'fp16' : 'q4', progress_callback }); } catch (e) { console.warn(e); }
      rough = true; return pipeline('depth-estimation', MODEL, { revision, device: 'wasm', dtype: 'q8', progress_callback });
    }
    // Without WebGPU a coarser model runs, or a photo would take 20 seconds. This evens out its blotches and keeps the edges.
    function calm(d, W, H) {
      let hi = 0; for (const v of d) if (v > hi) hi = v; const o = d.slice(), R = 12, k = -1 / (2 * (hi * .03) ** 2);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const c = d[y * W + x]; if (c <= hi * 1e-3) continue; let a = 0, b = 0;
        for (let j = -R; j <= R; j += 3) { const Y = y + j; if (Y < 0 || Y >= H) continue; for (let i = -R; i <= R; i += 3) { const X = x + i; if (X < 0 || X >= W) continue; const v = d[Y * W + X], e = v - c, w = Math.exp(e * e * k - (i * i + j * j) / 98); a += w * v; b += w; } }
        o[y * W + x] = a / b;
      }
      return o;
    }
    onmessage = async ({ data: { id, px, w, h } }) => {
      try {
        const files = {};
        pipe ||= await open(p => { if (p.status !== 'progress' || !p.total) return; files[p.file] = [p.loaded, p.total]; const v = Object.values(files); postMessage({ id, loading: v.reduce((a, b) => a + b[0], 0) / v.reduce((a, b) => a + b[1], 0) }); });
        postMessage({ id, loading: 1 });
        if (!rough) pipe.processor.image_processor.size = { width: FINE, height: FINE }; // finer outlines than the usual 518
        const out = (await pipe(new RawImage(px, w, h, 4).rgb())).predicted_depth, [H, W] = out.dims.slice(-2), f = Float32Array.from(out.data), d = rough ? calm(f, W, H) : f;
        postMessage({ id, w: W, h: H, d }, [d.buffer]);
      } catch (e) { pipe = null; postMessage({ id, error: String(e?.message || e) }); }
    };`;
  let worker = null, n = 0; const waiting = new Map();
  function start() {
    worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
    worker.onmessage = ({ data }) => { const q = waiting.get(data.id); if (!q) return; if ('loading' in data) return q.tick(data.loading); waiting.delete(data.id); data.error ? q.no(new Error(data.error)) : q.ok(data); };
    worker.onerror = e => { waiting.forEach(q => q.no(new Error(e.message || 'offline'))); waiting.clear(); worker = null; };
  }
  // canvas -> { w, h, d }: d is larger where things are nearer. Only relative, not in metres.
  const read = (canvas, tick) => new Promise((ok, no) => {
    if (!worker) start(); const id = ++n, { width: w, height: h } = canvas, px = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    waiting.set(id, { ok, no, tick }); worker.postMessage({ id, px, w, h }, [px.buffer]);
  });
  return { read };
})();
