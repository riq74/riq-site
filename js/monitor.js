(() => {
  const section = document.querySelector('#oficina'),
    machine = section.querySelector('.console');
  const canvas = machine.querySelector('canvas'),
    c = canvas.getContext('2d');
  if (!c) return;
  const grid = section.querySelector('.project-grid'),
    cards = [...grid.children];
  const query = (s) => machine.querySelector(s),
    open = query('.open-file'),
    pause = query('.stop-motion');
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  let choice = 0,
    t = 0,
    frame,
    last,
    active = false,
    paused = reduced.matches;
  const available = () => [...grid.children].filter((card) => !card.hidden);
  function select(card, scroll = true) {
    choice = cards.indexOf(card);
    const link = card.querySelector('a'),
      title = card.querySelector('.project-name').firstChild.textContent;
    cards.forEach((el) => el.querySelector('.pick-file').setAttribute('aria-pressed', String(card === el)));
    query('h3').textContent = title;
    query('.readout p').textContent = card.querySelector('.project-summary').textContent;
    open.href = link.href;
    open.textContent = card.querySelector('.project-action').textContent + ' ↗';
    open.setAttribute('aria-label', open.textContent + ' · ' + title);
    if (scroll && !grid.classList.contains('rows')) {
      const offset = card.getBoundingClientRect().top - grid.getBoundingClientRect().top;
      if (offset < 0 || offset + card.offsetHeight > grid.clientHeight)
        grid.scrollTop += offset - (grid.clientHeight - card.offsetHeight) / 2;
    }
    const list = available();
    query('.phosphor').dataset.position =
      String(list.indexOf(card) + 1).padStart(2, '0') + ' / ' + String(list.length).padStart(2, '0');
    t = 0;
    paint();
    if (!reduced.matches)
      canvas.animate(
        [
          { opacity: 0.4, transform: 'scaleY(.8)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 210 },
      );
  }
  function step(n) {
    const list = available();
    select(list[(list.indexOf(cards[choice]) + n + list.length) % list.length]);
  }
  cards.forEach((el, i) => {
    const btn = document.createElement('button');
    btn.className = 'pick-file';
    const label = el.querySelector('.project-name').firstChild.textContent;
    const img = el.querySelector('.project-icon').cloneNode();
    btn.append(img, document.createTextNode(label));
    btn.dataset.num = String(i + 1).padStart(2, '0');
    btn.onclick = () => {
      select(el);
      if (matchMedia('(max-width:900px)').matches && machine.getBoundingClientRect().top < 0)
        machine.scrollIntoView({ block: 'start', behavior: reduced.matches ? 'instant' : 'smooth' });
    };
    el.prepend(btn);
  });
  query('.prev-file').onclick = () => step(-1);
  query('.next-file').onclick = () => step(1);
  grid.addEventListener('keydown', (e) => {
    if (!e.target.matches('.pick-file') || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const list = available(),
      i = list.indexOf(e.target.parentElement);
    const card = list[(i + (e.key === 'ArrowUp' ? -1 : 1) + list.length) % list.length];
    select(card);
    card.querySelector('button').focus({ preventScroll: true });
  });
  section.querySelector('.filters').addEventListener('click', (e) => {
    if (e.target.closest('[data-filter]')) {
      grid.scrollTop = 0;
      select(available()[0]);
    }
  });
  section.querySelector('.layout-switch').addEventListener('click', () => select(cards[choice]));
  function sync() {
    pause.textContent = paused ? '▶' : 'Ⅱ';
    pause.setAttribute('aria-label', paused ? 'Animar monitor' : 'Pausar animação');
    pause.title = pause.getAttribute('aria-label');
    cancelAnimationFrame(frame);
    last = null;
    if (active && !paused && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function draw(now) {
    if (!last || now - last >= 48) {
      t += last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      paint();
    }
    frame = requestAnimationFrame(draw);
  }
  pause.onclick = () => {
    paused = !paused;
    sync();
  };
  reduced.addEventListener('change', () => {
    paused = reduced.matches;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting;
    sync();
  }).observe(machine);

  const { sin, cos, PI } = Math,
    mint = '#83ffce',
    gold = '#ffd859',
    red = '#ff724e',
    white = '#fff7d9',
    blue = '#6bbcff',
    ink = '#101c30';
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  function text(str, x, y, size, color, font = 'monospace') {
    c.fillStyle = color;
    c.textAlign = 'center';
    c.font = 'bold ' + size + 'px ' + font;
    c.fillText(str, x, y);
  }
  function line(pts, color, width = 3) {
    c.beginPath();
    for (const [x, y] of pts) c.lineTo(x, y);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function disc(x, y, r, color) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * PI);
    c.fillStyle = color;
    c.fill();
  }
  function paint() {
    const j = choice;
    rect(0, 0, 720, 340, ink);
    for (let i = 0; i < 720; i += 24) for (let k = 0; k < 340; k += 24) rect(i, k, 2, 2, '#324769');
    const pulse = sin(t * 3),
      s = (t * 0.27 + 0.34) % 1;
    c.save();
    if (j <= 1) {
      // Contour lines and the moving route share the same coordinate space.
      for (let i = 0; i < 40; i++) {
        const path = [];
        for (let x = -5; x < 735; x += 4) {
          const y =
            i * 15 -
            120 +
            38 * sin(x * 0.018 + i * 0.09) +
            27 * cos(x * 0.029 - i * 0.15) -
            80 * Math.exp(-((x - 460) ** 2) / 9300);
          path.push([x, y]);
        }
        line(path, i % 5 ? '#246267' : '#459f93', 1.7);
      }
      const route = [
        [35, 277],
        [100, 221],
        [172, 240],
        [217, 159],
        [298, 120],
        [352, 167],
        [311, 214],
        [362, 233],
        [458, 158],
        [512, 153],
        [608, 73],
        [684, 99],
      ];
      c.lineJoin = 'round';
      line(route, ink, 14);
      line(route, white, 6);
      const k = s * (route.length - 1),
        a = Math.floor(k),
        f = k - a;
      const [x, y] = route[a].map((v, i) => v + (route[a + 1][i] - v) * f);
      line([...route.slice(0, a + 1), [x, y]], j ? gold : red, 8);
      disc(x, y, 20 + pulse * 3, '#ffcf6255');
      disc(x, y, 10, gold);
      disc(x, y, 5, ink);
      if (j) {
        text('GPX', 600, 280, 62, gold);
        text('↳', 513, 279, 57, white);
      }
    } else if (j === 2) {
      for (let i = -2; i <= 2; i++) {
        c.save();
        c.translate(360 + i * 84, 156 + Math.abs(i) * 19);
        c.rotate(i * (0.18 + pulse * 0.04));
        rect(-76, -109, 152, 218, i ? blue : white);
        rect(-58, -82, 80, 10, ink);
        for (let n = 0; n < 6; n++) rect(-58, n * 17 - 52, 112 - (n % 2) * 25, 5, ink);
        rect(-84, 46, 128, 50, red);
        text('PDF', -20, 84, 42, ink);
        c.restore();
      }
    } else if (j === 3) {
      c.rotate(-0.04);
      for (let i = 0; i < 9; i++) rect(0, i * 48, 750, 1, '#306485');
      c.beginPath();
      c.rect(30, 0, 665 * (0.2 + 0.8 * ((t * 0.25 + 0.62) % 1)), 340);
      c.clip();
      text('feito à mão', 350, 219, 129, white, 'Caveat');
    } else if (j === 4) {
      for (let y = 0; y < 22; y++)
        for (let x = 0; x < 56; x++) {
          const u = (x / 56) * 6.28,
            v = (y / 22) * 6.28;
          const a = sin(u * 2 + t) + cos(v + u + t) + sin(v * 2 - t);
          text(' .:+*%#@'[Math.floor((a + 3) * 1.31)], x * 13, y * 16, 17, a > 1 ? mint : '#46a19a');
        }
    } else if (j === 5) {
      [...'RUA!'].forEach((ch, i) => {
        c.save();
        c.translate(132 + 151 * i, 165 + 14 * sin(t * 2 + i));
        c.rotate(0.16 * sin(i * 8 + t));
        rect(-73, -109, 146, 218, [red, blue, gold, mint][i]);
        text(ch, 0, 72, 210, ink, 'Barlow');
        c.restore();
      });
    } else if (j === 6) {
      rect(219, 30, 282, 282, white);
      for (let i = 0; i < 23; i++)
        for (let k = 0; k < 23; k++)
          if (sin(i * 117 + k * k * 23) > 0) rect(234 + i * 11, 44 + k * 11, 11, 11, ink);
      for (const [x, y] of [
        [234, 44],
        [410, 44],
        [234, 220],
      ])
        for (let i = 0; i < 4; i++)
          rect(x + 11 * i, y + 11 * i, 77 - 22 * i, 77 - 22 * i, i % 2 ? white : ink);
      rect(154, 30 + s * 280, 415, 5, mint);
    } else if (j === 7) {
      for (let x = 0; x < 720; x += 30)
        for (let y = 0; y < 340; y += 30) rect(x, y, 30, 30, (x + y) % 60 ? '#798299' : '#516077');
      rect(0, 0, s * 720, 340, blue);
      disc(360, 169, 121, gold);
      disc(321, 140, 14, ink);
      disc(399, 140, 14, ink);
      c.beginPath();
      c.arc(360, 173, 58, 0.2, 2.94);
      c.lineWidth = 10;
      c.strokeStyle = ink;
      c.stroke();
      rect(s * 720, 0, 5, 340, white);
    } else if (j === 8) {
      disc(500, 123, 82, gold);
      for (let k = 0; k < 3; k++)
        for (let i = 0; i < 19; i++) {
          const h = 42 + Math.abs(sin(i * 86 + k * 34)) * 151 - k * 28,
            x = 45 * i - k * 16,
            y = 330 - h;
          rect(x, y, 43, h, [blue, '#265478', '#10254a'][k]);
          for (let a = 0; a < 3; a++)
            for (let b = 0; b < h / 20; b++)
              if (sin(i * a + b + Math.floor(t)) > 0.3) rect(x + 6 + a * 12, y + 9 + b * 16, 6, 7, gold);
        }
    } else if (j === 9 || j === 11) {
      for (let i = 0; i < 3; i++) {
        c.save();
        c.translate(169 + 189 * i, 167);
        c.rotate(0.1 * sin(i * 3 + t));
        rect(-84, -99, 168, 198, [mint, gold, red][i]);
        if (j === 9) {
          disc(0, -27, 42, ink);
          disc(0, 71, 68, ink);
          rect(-85, 86, 170, 55, ink);
          rect(-84, 80, 168, 6, white);
        } else {
          disc(0, 0, 63, white);
          disc(21 * sin(t + i), 0, 37, ink);
          disc(16 * sin(t + i), -11, 9, blue);
        }
        c.restore();
      }
      if (j === 9) rect(75, 70 + s * 189, 570, 4, red);
    } else if (j === 10) {
      for (let i = 0; i < 90; i++)
        rect((i * 113) % 720, (i * 49 + t * 77) % 340, 9, 17, [red, blue, mint][i % 3]);
      text('★', 360, 269 + 8 * pulse, 305, gold);
    } else if (j === 12) {
      text('{ }', 138, 206, 105, mint);
      text('200', 572, 201, 82, gold);
      for (let i = 0; i < 4; i++) rect(242 + ((s + i / 4) % 1) * 182, 155, 27, 16, blue);
      text('GET  /api', 360, 279, 35, white);
    } else if (j === 13 || j === 17) {
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.arc(360, 165, 71 + ((i + s * 4) % 4) * 45, 0, PI * 2);
        c.lineWidth = 3;
        c.strokeStyle = blue;
        c.stroke();
      }
      if (j === 13) text('!', 360, 212, 130, gold);
      else {
        c.beginPath();
        c.arc(360, 165, 54, -1.16, 4.3);
        c.lineWidth = 12;
        c.strokeStyle = gold;
        c.stroke();
        rect(354, 85, 12, 76, gold);
      }
    } else if (j === 14) {
      rect(250, 131, 220, 153, mint);
      c.beginPath();
      c.arc(360, 128, 69, PI, PI * 2);
      c.lineWidth = 23;
      c.strokeStyle = mint;
      c.stroke();
      disc(360, 193, 18, ink);
      rect(352, 191, 16, 55, ink);
      rect(173, 42 + s * 254, 374, 4, white);
    } else if (j === 15) {
      for (let i = 0; i < 2; i++) {
        c.save();
        c.translate(235 + i * 250, 172);
        c.rotate(t * (i ? -0.5 : 0.5) + i * 0.18);
        for (let k = 0; k < 16; k++) {
          c.rotate(PI / 8);
          rect(-13, -135, 26, 50, i ? gold : blue);
        }
        disc(0, 0, 112, i ? gold : blue);
        disc(0, 0, 63, ink);
        c.restore();
      }
    } else {
      for (let i = 0; i < 81; i++) {
        let x = i % 9,
          y = Math.floor(i / 9),
          v = ((x + y * 3 + Math.floor(y / 3)) % 9) + 1;
        rect(206 + x * 34, 15 + y * 34, x % 3 === 2 ? 30 : 33, y % 3 === 2 ? 30 : 33, '#254962');
        if (i % 4 || i < 81 * s) text(v, 222 + x * 34, 40 + y * 34, 24, i % 4 ? white : gold);
      }
    }
    c.restore();
  }
  section.classList.add('has-console');
  machine.hidden = false;
  select(cards[0]);
  sync();
})();
