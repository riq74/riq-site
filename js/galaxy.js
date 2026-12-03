(() => {
  const canvas = document.querySelector('.field__canvas');
  const field = canvas && canvas.closest('.field');
  if (!canvas || !field || !window.matchMedia) return;

  const root = document.documentElement;
  const desktop = matchMedia('(min-width: 768px) and (any-hover: hover) and (any-pointer: fine)');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const colors = matchMedia('(forced-colors: active)');
  let gl, program, uniforms, frame = 0, lost = false, failed = false;
  let pointerX = 0, pointerY = 0;
  let targetX = 0, targetY = 0, lastDraw = 0;
  const count = 600;

  function eligible() {
    return desktop.matches && !motion.matches && !colors.matches &&
      !root.hasAttribute('data-reduce-transparency');
  }

  function fallback() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    pointerX = pointerY = targetX = targetY = lastDraw = 0;
    canvas.hidden = true;
    field.classList.remove('field--webgl');
  }

  function shader(type, source) {
    const result = gl.createShader(type);
    if (!result) throw new Error('Shader unavailable');
    gl.shaderSource(result, source);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) {
      gl.deleteShader(result);
      throw new Error('Shader compilation failed');
    }
    return result;
  }

  function initialize() {
    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
      if (!gl || gl.isContextLost()) throw new Error('WebGL unavailable');
      const vertex = shader(gl.VERTEX_SHADER, `
        attribute vec2 a_position;
        attribute float a_depth;
        attribute float a_size;
        attribute vec4 a_color;
        uniform vec2 u_resolution;
        uniform vec2 u_pointer;
        uniform float u_scale;
        varying vec4 v_color;
        void main() {
          vec2 offset = u_pointer * mix(11.0, 36.0, a_depth);
          vec2 position = a_position * u_resolution + offset;
          gl_Position = vec4(position / u_resolution * 2.0 - 1.0, 0.0, 1.0);
          gl_PointSize = a_size * u_scale;
          v_color = a_color;
        }
      `);
      const fragment = shader(gl.FRAGMENT_SHADER, `
        precision mediump float;
        varying vec4 v_color;
        void main() {
          float distanceFromCenter = length(gl_PointCoord - vec2(0.5));
          float soft = 1.0 - smoothstep(0.15, 0.5, distanceFromCenter);
          gl_FragColor = vec4(v_color.rgb, v_color.a * soft);
        }
      `);
      program = gl.createProgram();
      if (!program) throw new Error('Program unavailable');
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Program linking failed');

      // Seeded positions keep the same sky on resize and on context restoration.
      let seed = 781239;
      const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
      const data = new Float32Array(count * 8);
      const palette = [[0.9, 0.95, 1], [0.22, 0.74, 0.97], [0.85, 0.94, 0.34]];
      for (let i = 0; i < count; i++) {
        const x = random();
        const cloud = i < 100;
        const clustered = cloud || random() < 0.5;
        const y = clustered ? Math.max(0, Math.min(1, 0.22 + x * 0.48 + (random() + random() + random() - 1.5) * 0.25)) : random();
        const depthRoll = random();
        const depth = depthRoll < 0.48 ? 0 : depthRoll < 0.83 ? 0.52 : 1;
        const color = palette[Math.floor(random() * palette.length)];
        const size = cloud ? 65 + random() * 105 : (depth > 0.5 ? 1.9 : 1.25) + random() * 1.5;
        const alpha = cloud ? 0.018 + random() * 0.025 : 0.16 + random() * (depth > 0.5 ? 0.38 : 0.27);
        data.set([x, y, cloud ? 0 : depth, size, ...color, alpha], i * 8);
      }
      const buffer = gl.createBuffer();
      if (!buffer) throw new Error('Buffer unavailable');
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.useProgram(program);
      for (const [name, size, offset] of [['a_position', 2, 0], ['a_depth', 1, 2], ['a_size', 1, 3], ['a_color', 4, 4]]) {
        const location = gl.getAttribLocation(program, name);
        if (location < 0) throw new Error('Attribute unavailable');
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 32, offset * 4);
      }
      uniforms = {
        resolution: gl.getUniformLocation(program, 'u_resolution'),
        pointer: gl.getUniformLocation(program, 'u_pointer'),
        scale: gl.getUniformLocation(program, 'u_scale'),
      };
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      return true;
    } catch (_) {
      failed = true;
      fallback();
      return false;
    }
  }

  function draw(now) {
    frame = 0;
    if (!eligible() || document.hidden || lost || !gl || gl.isContextLost()) return;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const scale = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(2400000 / (width * height)));
    const pixelWidth = Math.max(1, Math.floor(width * scale));
    const pixelHeight = Math.max(1, Math.floor(height * scale));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    gl.viewport(0, 0, pixelWidth, pixelHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    const step = 1 - Math.exp(-Math.min(now - (lastDraw || now - 16), 32) / 48);
    lastDraw = now;
    pointerX += (targetX - pointerX) * step;
    pointerY += (targetY - pointerY) * step;
    const isMoving = Math.abs(targetX - pointerX) > 0.008 || Math.abs(targetY - pointerY) > 0.008;
    if (!isMoving) {
      pointerX = targetX;
      pointerY = targetY;
    }
    gl.uniform2f(uniforms.resolution, width, height);
    gl.uniform2f(uniforms.pointer, pointerX, pointerY);
    gl.uniform1f(uniforms.scale, scale);
    gl.drawArrays(gl.POINTS, 0, count);
    if (isMoving) schedule();
  }

  function schedule() {
    if (!frame && !document.hidden && eligible() && !lost && gl && program) frame = requestAnimationFrame(draw);
  }

  function sync() {
    if (!eligible() || lost) { fallback(); return; }
    if (!program && (failed || !initialize())) return;
    canvas.hidden = false;
    field.classList.add('field--webgl');
    schedule();
  }

  window.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || !eligible()) return;
    targetX = Math.max(-1, Math.min(1, event.clientX / Math.max(1, innerWidth) * 2 - 1));
    targetY = Math.max(-1, Math.min(1, 1 - event.clientY / Math.max(1, innerHeight) * 2));
    schedule();
  }, { passive: true });
  document.addEventListener('pointerout', (event) => {
    if (event.pointerType === 'mouse' && !event.relatedTarget) {
      targetX = targetY = 0;
      schedule();
    }
  });
  window.addEventListener('resize', schedule, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (frame) cancelAnimationFrame(frame); frame = 0; }
    else sync();
  });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true; program = null; fallback();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false; failed = false; gl = null; program = null; sync();
  });
  for (const media of [desktop, motion, colors]) media.addEventListener('change', sync);
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-reduce-transparency'] });
  sync();
})();
