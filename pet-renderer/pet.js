// ============ Canvas Setup ============
const canvas = document.getElementById('pet-canvas');
const ctx = canvas.getContext('2d');

const SIZE = 120;
const CENTER = SIZE / 2;
const BODY_RADIUS = 38;

// HiDPI support
function setupCanvas() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = SIZE * dpr;
  canvas.height = SIZE * dpr;
  canvas.style.width = SIZE + 'px';
  canvas.style.height = SIZE + 'px';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);
}
setupCanvas();

// ============ Animation State Machine ============
const State = {
  IDLE: 'idle',
  HOVER: 'hover',
  EXCITED: 'excited',
  BOUNCE: 'bounce',
  CELEBRATE: 'celebrate',
};

let currentState = State.IDLE;
let stateTimer = 0;
let animationFrame = 0;
let mouseX = CENTER;
let mouseY = CENTER;
let isMouseOver = false;

// ============ Animation Variables ============
let idlePhase = 0;
let blinkTimer = 0;
let nextBlink = randomBetween(120, 300); // frames between blinks
let isBlinking = false;
let blinkProgress = 0;
let excitedBouncePhase = 0;
let bouncePhase = 0;
let celebratePhase = 0;
let particles = [];

// ============ Particle System ============
function spawnParticles(count) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x: CENTER,
      y: CENTER,
      vx: (Math.random() - 0.5) * 4,
      vy: (Math.random() - 0.5) * 4 - 2,
      life: 1.0,
      decay: 0.015 + Math.random() * 0.03,
      size: 3 + Math.random() * 5,
      color: `hsl(${Math.random() * 60 + 10}, 100%, ${60 + Math.random() * 30}%)`,
    });
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.05; // gravity
    p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawParticles(ctx) {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ============ Drawing Helpers ============
function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// ============ Pet Drawing ============
function drawPet(ctx, offsetX, offsetY, scale, rotation) {
  const cx = CENTER + offsetX;
  const cy = CENTER + offsetY;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);

  // --- Body shadow ---
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.beginPath();
  ctx.arc(2, 4, BODY_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  // --- Body ---
  const bodyGrad = ctx.createRadialGradient(-8, -12, 5, 0, 0, BODY_RADIUS);
  bodyGrad.addColorStop(0, '#FF9A76');
  bodyGrad.addColorStop(0.7, '#FF6B6B');
  bodyGrad.addColorStop(1, '#E85555');

  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, BODY_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  // --- Belly highlight ---
  const bellyGrad = ctx.createRadialGradient(-5, -8, 5, 0, 5, 20);
  bellyGrad.addColorStop(0, 'rgba(255,255,255,0.3)');
  bellyGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bellyGrad;
  ctx.beginPath();
  ctx.ellipse(2, 6, 18, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // --- Ears / Horns ---
  drawEar(ctx, -18, -28, -0.3);
  drawEar(ctx, 18, -28, 0.3);

  // --- Blush ---
  ctx.fillStyle = 'rgba(255, 180, 170, 0.5)';
  ctx.beginPath();
  ctx.ellipse(-16, 4, 7, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(16, 4, 7, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // --- Eyes ---
  drawEyes(ctx, isBlinking ? blinkProgress : 0);

  // --- Mouth ---
  ctx.strokeStyle = '#A04040';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 6, 10, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // --- Tiny highlight dot on head ---
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(-5, -24, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawEar(ctx, x, y, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const earGrad = ctx.createLinearGradient(0, -8, 0, 8);
  earGrad.addColorStop(0, '#FF9A76');
  earGrad.addColorStop(1, '#E85555');

  ctx.fillStyle = earGrad;
  ctx.beginPath();
  ctx.moveTo(-5, 4);
  ctx.quadraticCurveTo(-7, -10, 0, -14);
  ctx.quadraticCurveTo(7, -10, 5, 4);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawEyes(ctx, blinkAmount) {
  // blinkAmount: 0 = open, 1 = closed

  const eyeY = -6;
  const eyeSpacing = 11;

  // Eye whites
  const eyeOpenHeight = 12 * (1 - blinkAmount);

  // Left eye
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  if (blinkAmount < 0.9) {
    ctx.ellipse(-eyeSpacing, eyeY, 9, eyeOpenHeight, 0, 0, Math.PI * 2);
  } else {
    // Draw as line when nearly closed
    ctx.moveTo(-eyeSpacing - 8, eyeY);
    ctx.lineTo(-eyeSpacing + 8, eyeY);
  }
  ctx.fill();

  // Right eye
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  if (blinkAmount < 0.9) {
    ctx.ellipse(eyeSpacing, eyeY, 9, eyeOpenHeight, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(eyeSpacing - 8, eyeY);
    ctx.lineTo(eyeSpacing + 8, eyeY);
  }
  ctx.fill();

  // Pupils
  if (blinkAmount < 0.5) {
    // Calculate pupil offset based on mouse position
    const pupilOffsetX = isMouseOver
      ? Math.max(-3, Math.min(3, (mouseX - CENTER) * 0.04))
      : 0;
    const pupilOffsetY = isMouseOver
      ? Math.max(-2, Math.min(2, (mouseY - CENTER) * 0.03))
      : 0;

    ctx.fillStyle = '#2D2D2D';
    ctx.beginPath();
    ctx.arc(-eyeSpacing + pupilOffsetX, eyeY + pupilOffsetY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(eyeSpacing + pupilOffsetX, eyeY + pupilOffsetY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Eye highlights
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-eyeSpacing + pupilOffsetX - 1.5, eyeY + pupilOffsetY - 2.5, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(eyeSpacing + pupilOffsetX - 1.5, eyeY + pupilOffsetY - 2.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ============ Main Render Loop ============
function render() {
  ctx.clearRect(0, 0, SIZE, SIZE);

  animationFrame++;
  stateTimer++;

  let offsetX = 0;
  let offsetY = 0;
  let scale = 1.0;
  let rotation = 0;

  // --- Update based on state ---
  switch (currentState) {
    case State.IDLE:
      updateIdle();
      offsetY = Math.sin(idlePhase) * 4;
      break;

    case State.HOVER:
      updateHover();
      scale = 1.1 + Math.sin(animationFrame * 0.1) * 0.03;
      offsetY = Math.sin(idlePhase) * 2;
      break;

    case State.EXCITED:
      updateExcited();
      offsetY = Math.sin(excitedBouncePhase * 3) * 8;
      scale = 1.0 + Math.abs(Math.sin(excitedBouncePhase * 3)) * 0.08;
      break;

    case State.BOUNCE:
      updateBounce();
      offsetY = -Math.sin(bouncePhase) * 20;
      scale = 1.0 + Math.sin(bouncePhase) * 0.15;
      if (bouncePhase > Math.PI) {
        // Landing squash
        scale = 1.0 - Math.sin(bouncePhase - Math.PI) * 0.1;
      }
      break;

    case State.CELEBRATE:
      updateCelebrate();
      rotation = Math.sin(celebratePhase * 2) * 0.2;
      offsetY = Math.sin(celebratePhase * 3) * 10;
      scale = 1.0 + Math.sin(celebratePhase * 4) * 0.05;
      break;
  }

  // --- Update blink ---
  updateBlink();

  // --- Update particles ---
  updateParticles();

  // --- Draw ---
  drawPet(ctx, offsetX, offsetY, scale, rotation);
  drawParticles(ctx);

  requestAnimationFrame(render);
}

// ============ State Updates ============
function updateIdle() {
  idlePhase += 0.03;

  // Auto-return from hover after 3 seconds of no mouse
  if (stateTimer > 180 && !isMouseOver && currentState === State.HOVER) {
    setState(State.IDLE);
  }
}

function updateHover() {
  idlePhase += 0.02;

  if (!isMouseOver && stateTimer > 60) {
    setState(State.IDLE);
  }
}

function updateExcited() {
  excitedBouncePhase += 0.15;

  if (stateTimer > 120) {
    setState(isMouseOver ? State.HOVER : State.IDLE);
  }
}

function updateBounce() {
  bouncePhase += 0.2;

  if (bouncePhase > Math.PI * 1.5) {
    setState(isMouseOver ? State.HOVER : State.IDLE);
  }
}

function updateCelebrate() {
  celebratePhase += 0.08;

  if (stateTimer > 180) {
    setState(isMouseOver ? State.HOVER : State.IDLE);
  }
}

function updateBlink() {
  if (isBlinking) {
    blinkProgress += 0.15;
    if (blinkProgress >= 1.0) {
      blinkProgress = 0;
      isBlinking = false;
      nextBlink = randomBetween(120, 300);
      blinkTimer = 0;
    }
  } else {
    blinkTimer++;
    if (blinkTimer >= nextBlink) {
      isBlinking = true;
      blinkProgress = 0;
    }
  }
}

function setState(newState) {
  currentState = newState;
  stateTimer = 0;

  // Reset state-specific variables
  switch (newState) {
    case State.IDLE:
      idlePhase = 0;
      break;
    case State.EXCITED:
      excitedBouncePhase = 0;
      break;
    case State.BOUNCE:
      bouncePhase = 0;
      break;
    case State.CELEBRATE:
      celebratePhase = 0;
      spawnParticles(15);
      break;
  }
}

// ============ Event Handlers ============

// Mouse enter/leave
canvas.addEventListener('mouseenter', () => {
  isMouseOver = true;
  if (currentState === State.IDLE) {
    setState(State.HOVER);
  }
});

canvas.addEventListener('mouseleave', () => {
  isMouseOver = false;
  if (currentState === State.HOVER) {
    setState(State.IDLE);
  }
});

// Mouse move - for eye tracking
canvas.addEventListener('mousemove', (e) => {
  mouseX = e.offsetX;
  mouseY = e.offsetY;
});

// Chat window reference
let chatWindow = null;

// Click - open chat
canvas.addEventListener('click', () => {
  setState(State.BOUNCE);
  openChatWindow();
});

function openChatWindow() {
  if (chatWindow && !chatWindow.closed) {
    chatWindow.focus();
    return;
  }

  const chatUrl = window.location.origin + '/chat';
  const width = 420;
  const height = 600;
  const left = (screen.width - width) / 2;
  const top = (screen.height - height) / 2;

  chatWindow = window.open(
    chatUrl,
    'claude-chat',
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=no,status=no`
  );
}

// ============ API Helpers ============
async function apiCall(endpoint, data) {
  const res = await fetch(`/api/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res;
}

// ============ Drag & Drop ============
canvas.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  if (currentState !== State.EXCITED && currentState !== State.CELEBRATE) {
    setState(State.EXCITED);
  }
});

canvas.addEventListener('dragleave', () => {
  if (currentState === State.EXCITED) {
    setState(isMouseOver ? State.HOVER : State.IDLE);
  }
});

canvas.addEventListener('drop', async (e) => {
  e.preventDefault();

  const files = e.dataTransfer.files;
  if (files.length === 0) return;

  const file = files[0];
  setState(State.CELEBRATE);

  // Read file content in browser
  try {
    const fileContent = await readFileContent(file);
    const chatWin = openChatWindow();

    // Wait a bit for chat window to load, then send context
    setTimeout(() => {
      // Send analysis request
      apiCall('analyze-file', {
        fileName: file.name,
        fileSize: file.size,
        fileContent: fileContent,
      }).then(async (res) => {
        // SSE stream response - chat window will poll or we can use a message channel
        // For simplicity, store the response ID and let chat window fetch it
        if (res.ok) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          while (true) {
            const { done, value } = await reader.readValue();
            if (done) break;
            // Forward SSE events to chat window
            if (chatWin && !chatWin.closed) {
              chatWin.postMessage({
                type: 'sse-data',
                data: decoder.decode(value),
              }, '*');
            }
          }
        }
      });
    }, 500);

    showNotification('文件已发送分析', file.name);
  } catch (err) {
    console.error('File drop error:', err);
  }
});

function readFileContent(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    // Read up to 100KB
    const blob = file.size > 100 * 1024 ? file.slice(0, 100 * 1024) : file;
    reader.readAsText(blob);
  });
}

function showNotification(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body, icon: '/assets/pet-icon.png' });
  }
}

// Request notification permission on first user interaction
canvas.addEventListener('mouseenter', () => {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}, { once: true });

// ============ Start ============
render();
