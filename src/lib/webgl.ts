let cached: boolean | null = null;

/**
 * Some machines, headless browsers and virtual GPUs render WebGL in software.
 * A continuous 3D scene then blocks the main thread. On those machines, and
 * when the visitor asks for reduced motion, the static artwork is used instead.
 */
export function shouldUseStaticVisuals(reducedMotion = false): boolean {
  if (reducedMotion) return true;
  if (cached !== null) return cached;
  if (typeof window === 'undefined') return (cached = true);
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return (cached = true);
    if (document.documentElement.dataset.motion === 'reduced') return (cached = true);

    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return (cached = true);

    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const name = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : '';
    const software = /swiftshader|llvmpipe|softpipe|software|mesa offscreen/i.test(name);
    const lost = typeof gl.isContextLost === 'function' && gl.isContextLost();

    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cached = software || lost;
    return cached;
  } catch {
    return (cached = true);
  }
}
