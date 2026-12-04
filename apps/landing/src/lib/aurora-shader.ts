/**
 * A hand-written WebGL backdrop for the landing modules (10.3).
 *
 * Two drifting lobes in the brand teal and violet, drawn with a single quad and
 * one fragment shader — no three.js, no shader loader, about 3 KB of code. The
 * canvas is decorative and stays behind the module content.
 *
 * Rules it follows:
 * - Cheap: one draw call per frame, device pixel ratio capped, and the loop
 *   stops whenever the module is paused or the tab is hidden.
 * - `createAurora` returns `null` when WebGL is unavailable, so callers can fall
 *   back to the CSS gradient the stylesheet already paints.
 * - `render()` draws a single frame, which is what reduced-motion users get.
 */

export type Aurora = {
  start: () => void;
  stop: () => void;
  render: () => void;
  dispose: () => void;
};

const VERTEX_SHADER = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision mediump float;

uniform vec2 u_resolution;
uniform float u_time;

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution;
  uv.x *= u_resolution.x / u_resolution.y;

  float t = u_time * 0.11;

  vec2 lobe_a = vec2(0.62 + 0.42 * sin(t), 0.55 + 0.32 * cos(t * 0.83));
  vec2 lobe_b = vec2(0.58 + 0.38 * cos(t * 0.67 + 1.7), 0.62 + 0.3 * sin(t * 1.07));

  float a = 1.0 - smoothstep(0.0, 0.78, distance(uv, lobe_a));
  float b = 1.0 - smoothstep(0.0, 0.86, distance(uv, lobe_b));

  vec3 teal = vec3(0.176, 0.831, 0.749);
  vec3 violet = vec3(0.545, 0.361, 0.965);

  float curtain = smoothstep(0.35, 1.15, uv.y);
  vec3 color = mix(teal, violet, clamp(b * 0.85, 0.0, 1.0));
  float alpha = (a * 0.46 + b * 0.38) * (0.55 + 0.45 * curtain);

  gl_FragColor = vec4(color * alpha, alpha);
}
`;

function compile(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }

  return shader;
}

export function createAurora(canvas: HTMLCanvasElement): Aurora | null {
  const gl =
    canvas.getContext("webgl", {
      alpha: true,
      antialias: false,
      depth: false,
      powerPreference: "low-power",
    }) ?? null;

  if (!gl) return null;

  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();

  if (!vertex || !fragment || !program) return null;

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const resolution = gl.getUniformLocation(program, "u_resolution");
  const time = gl.getUniformLocation(program, "u_time");

  let frame = 0;
  let startedAt = performance.now();

  const draw = (elapsed: number) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(resolution, width, height);
    gl.uniform1f(time, elapsed);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const render = () => draw(0);

  const loop = (now: number) => {
    draw((now - startedAt) / 1000);
    frame = requestAnimationFrame(loop);
  };

  const stop = () => {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
  };

  const start = () => {
    stop();
    startedAt = performance.now() - 0;
    frame = requestAnimationFrame(loop);
  };

  const dispose = () => {
    stop();
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
  };

  // Size the drawing buffer before the first frame so the static render is not
  // stretched from the default 300×150 canvas.
  canvas.width = 1;
  canvas.height = 1;

  return { start, stop, render, dispose };
}
