(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const scoreElement = document.getElementById("score");
  const bestElement = document.getElementById("best");
  const livesElement = document.getElementById("lives");
  const timerElement = document.getElementById("timer");
  const sortCountElement = document.getElementById("sort-count");
  const levelNumberElement = document.getElementById("level-number");
  const pauseButton = document.getElementById("pause-button");
  const restartButton = document.getElementById("restart-button");
  const muteButton = document.getElementById("mute-button");
  const previousLevelButton = document.getElementById("previous-level-button");
  const nextLevelButton = document.getElementById("next-level-button");
  const leftButton = document.getElementById("left-button");
  const rightButton = document.getElementById("right-button");

  const TAU = Math.PI * 2;
  const GAME_DURATION = 60;
  const keys = new Set();
  const pointerDirections = new Set();
  const stars = Array.from({ length: 95 }, () => ({
    x: Math.random(),
    y: Math.random(),
    radius: Math.random() * 1.3 + 0.25,
    phase: Math.random() * TAU,
    speed: Math.random() * 1.8 + 0.3,
  }));

  let width = 0;
  let height = 0;
  let centerX = 0;
  let centerY = 0;
  let orbitRadius = 0;
  let dpr = 1;
  let state = "ready";
  let elapsed = 0;
  let selectedLevel = null;
  let score = 0;
  let sortedPositive = 0;
  let sortedNegative = 0;
  let best = loadBest();
  let lives = 3;
  let angle = -Math.PI / 2;
  let playerTurn = 0;
  let drumRotationA = 0;
  let drumRotationB = 0;
  let draggingDrum = null;
  let dragPointerId = null;
  let dragPointerAngle = 0;
  let suppressCanvasClick = false;
  let interactionPulse = 0;
  let spawnTimer = 0;
  let obstacleTimer = 2.2;
  let invulnerable = 0;
  let shake = 0;
  let objects = [];
  let counterweights = [];
  let separations = [];
  let bridges = [];
  let connectionEffects = [];
  let bridgeSequence = 0;
  let lastTime = 0;
  let hudTimer = 0;
  let soundContext;
  let muted = loadMuted();

  muteButton.classList.toggle("muted", muted);
  muteButton.textContent = muted ? "×" : "♪";
  muteButton.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
  muteButton.title = muted ? "Unmute sound" : "Mute sound";

  bestElement.textContent = formatScore(best);

  function loadBest() {
    try {
      return Number.parseInt(localStorage.getItem("jade-centrifuge-best"), 10) || 0;
    } catch (error) {
      console.warn("Could not read the saved best score.", error);
      return 0;
    }
  }

  function loadMuted() {
    try {
      return localStorage.getItem("jade-centrifuge-muted") === "true";
    } catch (error) {
      console.warn("Could not read the sound preference.", error);
      return false;
    }
  }

  function saveMuted(value) {
    try {
      localStorage.setItem("jade-centrifuge-muted", String(value));
    } catch (error) {
      console.warn("Could not save the sound preference.", error);
    }
  }

  function saveBest(value) {
    try {
      localStorage.setItem("jade-centrifuge-best", String(value));
    } catch (error) {
      console.warn("Could not save the best score.", error);
    }
  }

  function formatScore(value) {
    return String(value).padStart(5, "0");
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    centerX = width / 2;
    centerY = height / 2;
    orbitRadius = Math.min(width, height) * 0.3;
  }

  function startGame() {
    score = 0;
    sortedPositive = 0;
    sortedNegative = 0;
    lives = 3;
    elapsed = 0;
    angle = -Math.PI / 2;
    playerTurn = 0;
    drumRotationA = 0;
    drumRotationB = 0;
    interactionPulse = 0;
    spawnTimer = 0.5;
    obstacleTimer = 2.2;
    invulnerable = 0;
    shake = 0;
    objects = [];
    counterweights = [
      { side: -1, phase: 0.2, angle: 0.7, angularVelocity: 0.35, cracks: 1, brokenTimer: 0 },
      { side: 1, phase: Math.PI + 0.65, angle: 0.95, angularVelocity: -0.25, cracks: 1, brokenTimer: 0 },
    ];
    separations = [];
    bridges = [];
    connectionEffects = [];
    bridgeSequence = 0;
    state = "playing";
    updateHud();
    pauseButton.disabled = false;
    playTone(440, 0.07, "sine", 0.035);
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      pauseButton.textContent = "▶";
      pauseButton.setAttribute("aria-label", "Resume game");
    } else if (state === "paused") {
      state = "playing";
      pauseButton.textContent = "Ⅱ";
      pauseButton.setAttribute("aria-label", "Pause game");
    }
  }

  function updateHud() {
    scoreElement.textContent = formatScore(currentScore());
    bestElement.textContent = formatScore(best);
    livesElement.textContent = `${"◆ ".repeat(lives).trim()}${lives ? "" : "—"}`;
    livesElement.setAttribute("aria-label", `${lives} ${lives === 1 ? "life" : "lives"} remaining`);
    timerElement.textContent = formatTime(Math.max(0, GAME_DURATION - elapsed));
    levelNumberElement.textContent = String(currentLevel());
    previousLevelButton.disabled = currentLevel() === 1;
    nextLevelButton.disabled = currentLevel() === 2;
    sortCountElement.textContent = formatScore(sortedPositive + sortedNegative);
    document.getElementById("bridge-count").textContent = formatScore(bridges.length);
  }

  function currentScore() {
    return score;
  }

  function currentLevel() {
    return selectedLevel || (elapsed >= 24 ? 2 : 1);
  }

  function selectLevel(level) {
    selectedLevel = level;
    updateHud();
  }

  function formatTime(seconds) {
    const remaining = Math.ceil(seconds);
    return `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
  }

  function finishGame(result) {
    state = result;
    pauseButton.disabled = true;
    updateHud();
  }

  function isLevelOne() {
    return currentLevel() === 1;
  }

  function addScore(amount) {
    score += amount;
    recordBest();
    updateHud();
    const scoreCard = scoreElement.closest(".score-card");
    scoreCard.classList.remove("score-bump");
    void scoreCard.offsetWidth;
    scoreCard.classList.add("score-bump");
    setTimeout(() => scoreCard.classList.remove("score-bump"), 190);
  }

  function pulseLifeLoss() {
    livesElement.classList.remove("life-lost");
    void livesElement.offsetWidth;
    livesElement.classList.add("life-lost");
    setTimeout(() => livesElement.classList.remove("life-lost"), 280);
  }

  function recordBest() {
    const total = currentScore();
    if (total <= best) return;
    best = total;
    saveBest(best);
  }

  function spawnObject() {
    const level = Math.min(elapsed / 24, 1.6);
    const roll = Math.random();
    const type = isLevelOne()
      ? roll < 0.6 ? "ore" : "jade"
      : roll < 0.58 ? "ore" : "jade";
    const direction = Math.random() < 0.5 ? -1 : 1;
    objects.push({
      type,
      angle: Math.random() * TAU,
      radius: orbitRadius * (0.08 + Math.random() * 0.12),
      speed: orbitRadius * (currentLevel() === 1 ? 0.24 : 0.31),
      spin: direction * (0.18 + Math.random() * 0.6 + level * 0.12),
      size: type === "ore" ? 13 : type === "jade" ? 8 : 10 + Math.random() * 4,
      rotation: Math.random() * TAU,
      wobble: Math.random() * TAU,
    });
  }

  function spawnObstacle() {
    const level = Math.min(elapsed / 24, 1.6);
    objects.push({
      type: "shard",
      angle: Math.random() * TAU,
      radius: orbitRadius * (0.08 + Math.random() * 0.12),
      speed: orbitRadius * (0.25 + level * 0.035),
      spin: (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.55 + level * 0.12),
      size: 10 + Math.random() * 4,
      rotation: Math.random() * TAU,
      wobble: Math.random() * TAU,
    });
  }

  function update(dt) {
    elapsed += dt;
    if (elapsed >= GAME_DURATION) {
      elapsed = GAME_DURATION;
      finishGame("won");
      return;
    }
    invulnerable = Math.max(0, invulnerable - dt);
    shake = Math.max(0, shake - dt * 18);
    interactionPulse = Math.max(0, interactionPulse - dt * 2.8);
    updateDrumRotations(dt);
    updateSeparations(dt);
    updateConnectionEffects(dt);

    const keyboardDirection = (keys.has("ArrowRight") || keys.has("d") || keys.has("D") ? 1 : 0)
      - (keys.has("ArrowLeft") || keys.has("a") || keys.has("A") ? 1 : 0);
    const pointerDirection = (pointerDirections.has("right") ? 1 : 0)
      - (pointerDirections.has("left") ? 1 : 0);
    const movementDirection = keyboardDirection || pointerDirection;
    angle += movementDirection * 3.25 * dt;
    playerTurn += (movementDirection - playerTurn) * Math.min(1, dt * 8);

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnObject();
      const interval = currentLevel() === 1 ? 1.15 : Math.max(0.34, 0.92 - elapsed * 0.006);
      spawnTimer = interval * (0.72 + Math.random() * 0.55) * (currentLevel() === 2 ? 0.72 : 1);
    }

    if (currentLevel() === 2) {
      obstacleTimer -= dt;
      if (obstacleTimer <= 0) {
        spawnObstacle();
        obstacleTimer = Math.max(2.6, 4.2 - (elapsed - 24) * 0.025) * (0.8 + Math.random() * 0.4);
      }
    }

    const speedMultiplier = currentLevel() === 2 ? 1.4 : 1;
    const playerX = centerX + Math.cos(angle) * orbitRadius;
    const playerY = centerY + Math.sin(angle) * orbitRadius;
    if (currentLevel() === 2) updateCounterweights(dt, playerX, playerY);
    for (let i = objects.length - 1; i >= 0; i--) {
      const item = objects[i];
      if (isLevelOne() && item.type === "shard") {
        objects.splice(i, 1);
        continue;
      }
      item.radius += item.speed * speedMultiplier * dt;
      item.angle += item.spin * dt;
      item.rotation += dt * (item.type === "jade" ? 1.6 : item.type === "ore" ? 0.7 : 1);
      item.wobble += dt * 2;

      const distanceFromOrbit = Math.abs(item.radius - orbitRadius);
      if (distanceFromOrbit < item.size + 10) {
        const x = centerX + Math.cos(item.angle) * item.radius;
        const y = centerY + Math.sin(item.angle) * item.radius;
        if (Math.hypot(x - playerX, y - playerY) < item.size + 11) {
          objects.splice(i, 1);
          if (item.type === "ore") {
            beginSeparation(x, y);
            interactionPulse = 1;
            playTone(920, 0.12, "sine", 0.045);
          } else if (item.type === "jade") {
            interactionPulse = 1;
            addScore(100);
            playTone(740, 0.12, "sine", 0.045);
          } else if (invulnerable <= 0) {
            interactionPulse = 1;
            lives -= 1;
            pulseLifeLoss();
            invulnerable = 1.35;
            shake = 7;
            updateHud();
            playTone(120, 0.2, "sawtooth", 0.035);
            if (lives <= 0) {
              finishGame("lost");
            }
          }
          continue;
        }
      }

      if (item.radius > orbitRadius * 1.35) objects.splice(i, 1);
    }

    hudTimer += dt;
    if (hudTimer > 0.2) {
      updateHud();
      hudTimer = 0;
    }
  }

  function counterweightPosition(weight) {
    const length = orbitRadius * 1.12;
    return {
      x: centerX + weight.side * orbitRadius * 1.05 - weight.side * Math.sin(weight.angle) * length,
      y: centerY - orbitRadius * 1.05 + Math.cos(weight.angle) * length,
    };
  }

  function updateCounterweights(dt, playerX, playerY) {
    for (const weight of counterweights) {
      const steeringDirection = (keys.has("ArrowRight") || keys.has("d") || keys.has("D") ? 1 : 0)
        - (keys.has("ArrowLeft") || keys.has("a") || keys.has("A") ? 1 : 0)
        + (pointerDirections.has("right") ? 1 : 0)
        - (pointerDirections.has("left") ? 1 : 0);
      const motorForce = Math.sin(elapsed * 1.7 + weight.phase) * 0.85;
      const acceleration = -Math.sin(weight.angle) * 2.1
        - weight.angularVelocity * 0.18
        + motorForce
        + steeringDirection * 0.55;
      weight.angularVelocity += acceleration * dt;
      weight.angle += weight.angularVelocity * dt;

      if (weight.brokenTimer > 0) {
        weight.brokenTimer = Math.max(0, weight.brokenTimer - dt);
        if (weight.brokenTimer === 0) weight.cracks = 1;
        continue;
      }

      const position = counterweightPosition(weight);
      const collisionRadius = 15 * Math.min(width, height) / 300 + 11;
      if (invulnerable <= 0 && Math.hypot(position.x - playerX, position.y - playerY) < collisionRadius) {
        weight.cracks++;
        if (weight.cracks >= 3) {
          weight.brokenTimer = 3.2;
        }
        lives -= 1;
        pulseLifeLoss();
        invulnerable = 1.35;
        shake = 7;
        interactionPulse = 1;
        updateHud();
        playTone(120, 0.2, "sawtooth", 0.035);
        if (lives <= 0) {
          finishGame("lost");
        }
        break;
      }
    }
  }

  function beginSeparation(x, y) {
    const pair = {
      angle: bridgeSequence * (Math.PI * (3 - Math.sqrt(5))),
      arrivedPolarities: [],
    };
    bridgeSequence++;
    const destinations = [
      { polarity: "+", radius: orbitRadius * 1.36, angle: pair.angle },
      { polarity: "−", radius: orbitRadius * 1.5, angle: pair.angle + Math.PI },
    ];
    for (const destination of destinations) {
      separations.push({
        polarity: destination.polarity,
        pair,
        startX: x,
        startY: y,
        targetX: centerX + Math.cos(destination.angle) * destination.radius,
        targetY: centerY + Math.sin(destination.angle) * destination.radius,
        progress: 0,
      });
    }
  }

  function updateSeparations(dt) {
    for (let i = separations.length - 1; i >= 0; i--) {
      const piece = separations[i];
      piece.progress += dt * 1.5;
      if (piece.progress < 1) continue;
      separations.splice(i, 1);
      if (piece.polarity === "+") sortedPositive++;
      else sortedNegative++;
      piece.pair.arrivedPolarities.push(piece.polarity);
      const bridgeLocked = piece.pair.arrivedPolarities.includes("+")
        && piece.pair.arrivedPolarities.includes("−");
      if (bridgeLocked) {
        bridges.push({ angle: piece.pair.angle });
        connectionEffects.push({ angle: piece.pair.angle, elapsed: 0 });
        shake = Math.max(shake, 3.2);
        playTone(1040, 0.16, "triangle", 0.045);
        addScore(500);
      }
      updateHud();
    }
  }

  function updateConnectionEffects(dt) {
    for (let i = connectionEffects.length - 1; i >= 0; i--) {
      connectionEffects[i].elapsed += dt;
      if (connectionEffects[i].elapsed >= 0.9) connectionEffects.splice(i, 1);
    }
  }

  function updateDrumRotations(dt) {
    const spinDirection = (keys.has("e") || keys.has("E") ? 1 : 0)
      - (keys.has("q") || keys.has("Q") ? 1 : 0);
    drumRotationA += (0.9 + spinDirection * 2.8) * dt;
    drumRotationB += (-0.72 - spinDirection * 2.8) * dt;
  }

  function playTone(frequency, duration, type, volume) {
    if (muted) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      soundContext = soundContext || new AudioContextClass();
      if (soundContext.state === "suspended") soundContext.resume();
      const oscillator = soundContext.createOscillator();
      const gain = soundContext.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, soundContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, soundContext.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(soundContext.destination);
      oscillator.start();
      oscillator.stop(soundContext.currentTime + duration);
    } catch (error) {
      console.warn("Game audio could not be played.", error);
    }
  }

  function drawBackground(time) {
    const gradient = ctx.createRadialGradient(centerX, centerY, 8, centerX, centerY, Math.max(width, height) * 0.72);
    gradient.addColorStop(0, "#183a2b");
    gradient.addColorStop(0.48, "#0b2018");
    gradient.addColorStop(1, "#07120f");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const scale = Math.min(width, height) / 300;
    const haze = ctx.createRadialGradient(width * 0.78, height * 0.25, 1, width * 0.78, height * 0.25, height * 0.42);
    haze.addColorStop(0, "rgba(133, 219, 154, 0.13)");
    haze.addColorStop(1, "rgba(133, 219, 154, 0)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "rgba(5, 17, 13, 0.42)";
    ctx.beginPath();
    ctx.moveTo(0, height * 0.68);
    ctx.lineTo(width * 0.12, height * 0.48);
    ctx.lineTo(width * 0.23, height * 0.65);
    ctx.lineTo(width * 0.36, height * 0.43);
    ctx.lineTo(width * 0.51, height * 0.66);
    ctx.lineTo(width * 0.67, height * 0.46);
    ctx.lineTo(width * 0.83, height * 0.65);
    ctx.lineTo(width, height * 0.49);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();

    drawStoneColumn(width * 0.055, height * 0.8, scale);
    drawStoneColumn(width * 0.945, height * 0.83, scale * 0.86);
    drawJadePlatform(width * 0.06, height * 0.28, width * 0.2, scale);
    drawJadePlatform(width * 0.76, height * 0.72, width * 0.19, scale * 0.9);
    drawJadePlatform(width * 0.36, height * 0.91, width * 0.27, scale * 0.8);

    ctx.strokeStyle = "rgba(122, 198, 139, 0.22)";
    ctx.lineWidth = Math.max(1, scale * 1.4);
    ctx.beginPath();
    ctx.moveTo(width * 0.09, height * 0.28);
    ctx.bezierCurveTo(width * 0.11, height * 0.38, width * 0.06, height * 0.43, width * 0.1, height * 0.52);
    ctx.moveTo(width * 0.91, height * 0.29);
    ctx.bezierCurveTo(width * 0.88, height * 0.39, width * 0.94, height * 0.43, width * 0.9, height * 0.54);
    ctx.stroke();

    for (const star of stars) {
      const alpha = 0.18 + (Math.sin(time * star.speed + star.phase) + 1) * 0.2;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#b5f2ca";
      ctx.beginPath();
      ctx.arc(star.x * width, star.y * height, star.radius, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawStoneColumn(x, baseY, scale) {
    const blockWidth = 31 * scale;
    const blockHeight = 17 * scale;
    const left = x - blockWidth / 2;
    const stone = ctx.createLinearGradient(left, 0, left + blockWidth, 0);
    stone.addColorStop(0, "#263c32");
    stone.addColorStop(0.5, "#3b5144");
    stone.addColorStop(1, "#1c3027");

    ctx.fillStyle = stone;
    for (let row = 0; row < 5; row++) {
      const offset = row % 2 ? blockWidth * 0.12 : 0;
      const y = baseY - (row + 1) * blockHeight;
      ctx.fillRect(left + offset, y, blockWidth - offset * 2, blockHeight - scale);
      ctx.strokeStyle = "rgba(7, 18, 13, 0.4)";
      ctx.lineWidth = Math.max(1, scale);
      ctx.strokeRect(left + offset, y, blockWidth - offset * 2, blockHeight - scale);
      ctx.fillStyle = "rgba(187, 211, 183, 0.12)";
      ctx.fillRect(left + offset + 3 * scale, y + 3 * scale, blockWidth * 0.22, Math.max(1, scale));
      ctx.fillStyle = stone;
    }

    ctx.fillStyle = "#526759";
    ctx.fillRect(left - 4 * scale, baseY - blockHeight * 5 - 4 * scale, blockWidth + 8 * scale, 5 * scale);
    ctx.fillStyle = "rgba(183, 220, 179, 0.18)";
    ctx.fillRect(left - 4 * scale, baseY - blockHeight * 5 - 4 * scale, blockWidth + 8 * scale, scale);
    ctx.fillStyle = "#273b31";
    ctx.fillRect(left - 5 * scale, baseY - 3 * scale, blockWidth + 10 * scale, 4 * scale);
  }

  function drawJadePlatform(x, y, platformWidth, scale) {
    const depth = 8 * scale;
    const height = 7 * scale;
    ctx.fillStyle = "#263a30";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + platformWidth, y);
    ctx.lineTo(x + platformWidth - depth * 0.65, y + depth);
    ctx.lineTo(x + depth * 0.65, y + depth);
    ctx.closePath();
    ctx.fill();

    const jade = ctx.createLinearGradient(x, y, x + platformWidth, y + height);
    jade.addColorStop(0, "#65bd82");
    jade.addColorStop(0.48, "#2c885b");
    jade.addColorStop(1, "#176143");
    ctx.fillStyle = jade;
    ctx.beginPath();
    ctx.moveTo(x + depth * 0.45, y - height);
    ctx.lineTo(x + platformWidth - depth * 0.45, y - height);
    ctx.lineTo(x + platformWidth, y);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(175, 255, 190, 0.62)";
    ctx.lineWidth = Math.max(1, scale);
    ctx.beginPath();
    ctx.moveTo(x + depth * 0.5, y - height);
    ctx.lineTo(x + platformWidth - depth * 0.5, y - height);
    ctx.lineTo(x + platformWidth, y);
    ctx.stroke();

    ctx.fillStyle = "rgba(182, 235, 182, 0.22)";
    for (let i = 1; i < 4; i++) {
      const markX = x + platformWidth * i / 4;
      ctx.fillRect(markX, y + depth * 0.25, Math.max(1, scale), depth * 0.45);
    }
  }

  function drawCore(time) {
    const coreRadius = Math.max(28, orbitRadius * 0.43);
    const glow = ctx.createRadialGradient(centerX, centerY, coreRadius * 0.3, centerX, centerY, coreRadius * 1.65);
    glow.addColorStop(0, "rgba(54, 194, 111, 0.14)");
    glow.addColorStop(1, "rgba(35, 155, 89, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(centerX, centerY, coreRadius * 1.65, 0, TAU);
    ctx.fill();

    const nodeOffset = coreRadius * 0.53;
    const drumRadius = coreRadius * 0.39;
    const pulse = Math.sin(time * 1.8) * 1.2;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(time * 0.4);
    ctx.fillStyle = "#304e3c";
    ctx.strokeStyle = "rgba(164, 243, 198, 0.5)";
    ctx.lineWidth = Math.max(2, coreRadius * 0.09);
    roundRect(-nodeOffset * 0.72, -coreRadius * 0.11, nodeOffset * 1.44, coreRadius * 0.22, coreRadius * 0.1);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawDensityDrum(centerX - nodeOffset, centerY, drumRadius + pulse * 0.2, drumRotationA, "NODE A", "1.08");
    drawDensityDrum(centerX + nodeOffset, centerY, drumRadius - pulse * 0.2, drumRotationB, "NODE B", "0.92");

    ctx.fillStyle = "#baf5c9";
    ctx.shadowColor = "#81edaa";
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.arc(centerX, centerY, Math.max(2, coreRadius * 0.055), 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  function drawDensityDrum(x, y, radius, rotation, label, density) {
    ctx.save();
    ctx.translate(x, y);

    const housing = ctx.createRadialGradient(-radius * 0.3, -radius * 0.38, 1, 0, 0, radius * 1.15);
    housing.addColorStop(0, "#385b43");
    housing.addColorStop(0.58, "#172b20");
    housing.addColorStop(1, "#07130e");
    ctx.fillStyle = housing;
    ctx.strokeStyle = "rgba(171, 238, 188, 0.72)";
    ctx.lineWidth = Math.max(1.3, radius * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(143, 226, 164, 0.34)";
    ctx.lineWidth = Math.max(1, radius * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.83, 0, TAU);
    ctx.stroke();

    ctx.save();
    ctx.rotate(rotation);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(TAU / 12);
      ctx.fillStyle = i % 3 === 0 ? "#a5e8ae" : "#547e5c";
      ctx.fillRect(radius * 0.73, -Math.max(1, radius * 0.035), radius * 0.15, Math.max(2, radius * 0.07));
    }

    ctx.strokeStyle = "rgba(170, 246, 184, 0.65)";
    ctx.lineWidth = Math.max(1, radius * 0.06);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.63, -0.5, 1.65);
    ctx.stroke();
    ctx.restore();

    const tablet = ctx.createRadialGradient(-radius * 0.18, -radius * 0.24, 1, 0, 0, radius * 0.59);
    tablet.addColorStop(0, "#b4f7bd");
    tablet.addColorStop(0.34, "#56c77b");
    tablet.addColorStop(1, "#155338");
    ctx.fillStyle = tablet;
    ctx.strokeStyle = "rgba(200, 255, 207, 0.72)";
    ctx.lineWidth = Math.max(1, radius * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.52, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.rotate(rotation * 0.55);
    ctx.strokeStyle = "rgba(226, 255, 224, 0.36)";
    ctx.lineWidth = Math.max(1, radius * 0.035);
    ctx.beginPath();
    ctx.moveTo(-radius * 0.34, 0);
    ctx.lineTo(radius * 0.34, 0);
    ctx.moveTo(0, -radius * 0.34);
    ctx.lineTo(0, radius * 0.34);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#e1ffe4";
    ctx.shadowColor = "#89f4a8";
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.5, radius * 0.09), 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = "rgba(188, 248, 200, 0.9)";
    ctx.font = `500 ${Math.max(7, radius * 0.24)}px 'DM Mono', monospace`;
    ctx.textAlign = "center";
    ctx.fillText(label, 0, radius + Math.max(9, radius * 0.42));
    ctx.fillStyle = "rgba(143, 225, 163, 0.72)";
    ctx.font = `400 ${Math.max(6, radius * 0.2)}px 'DM Mono', monospace`;
    ctx.fillText(`D${density} g/cc`, 0, radius + Math.max(16, radius * 0.72));
    ctx.restore();
  }

  function drawCounterweights(time) {
    const scale = Math.min(width, height) / 300;
    for (const weight of counterweights) {
      if (weight.brokenTimer > 0) continue;

      const position = counterweightPosition(weight);
      const anchorX = centerX + weight.side * orbitRadius * 1.05;
      const anchorY = centerY - orbitRadius * 1.05;
      const stoneSize = 15 * scale;
      const sway = weight.angle * 0.07;

      ctx.save();
      ctx.strokeStyle = "rgba(179, 197, 179, 0.55)";
      ctx.lineWidth = Math.max(1.5, 2 * scale);
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY);
      ctx.lineTo(position.x, position.y);
      ctx.stroke();
      ctx.fillStyle = "#718174";
      ctx.beginPath();
      ctx.arc(anchorX, anchorY, 5 * scale, 0, TAU);
      ctx.fill();

      ctx.translate(position.x, position.y);
      ctx.rotate(sway);
      ctx.shadowColor = "rgba(177, 201, 168, 0.55)";
      ctx.shadowBlur = 10 * scale;
      ctx.beginPath();
      ctx.moveTo(-stoneSize * 0.78, -stoneSize * 0.48);
      ctx.lineTo(-stoneSize * 0.35, -stoneSize);
      ctx.lineTo(stoneSize * 0.46, -stoneSize * 0.82);
      ctx.lineTo(stoneSize * 0.86, -stoneSize * 0.22);
      ctx.lineTo(stoneSize * 0.68, stoneSize * 0.68);
      ctx.lineTo(stoneSize * 0.12, stoneSize);
      ctx.lineTo(-stoneSize * 0.72, stoneSize * 0.61);
      ctx.lineTo(-stoneSize, -stoneSize * 0.12);
      ctx.closePath();
      ctx.fillStyle = "#647266";
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#a9b5a4";
      ctx.lineWidth = Math.max(1, scale);
      ctx.stroke();

      ctx.strokeStyle = "rgba(31, 43, 35, 0.95)";
      ctx.lineWidth = Math.max(1.2, 1.5 * scale);
      ctx.beginPath();
      ctx.moveTo(-stoneSize * 0.26, -stoneSize * 0.8);
      ctx.lineTo(-stoneSize * 0.08, -stoneSize * 0.18);
      ctx.lineTo(-stoneSize * 0.42, stoneSize * 0.08);
      ctx.lineTo(-stoneSize * 0.18, stoneSize * 0.72);
      if (weight.cracks > 1) {
        ctx.moveTo(stoneSize * 0.52, -stoneSize * 0.55);
        ctx.lineTo(stoneSize * 0.18, -stoneSize * 0.16);
        ctx.lineTo(stoneSize * 0.48, stoneSize * 0.12);
        ctx.lineTo(stoneSize * 0.3, stoneSize * 0.62);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawLevelNotice() {
    const noticeWidth = Math.min(310, width - 32);
    const noticeX = centerX - noticeWidth / 2;
    const noticeY = 48;
    ctx.fillStyle = "rgba(10, 23, 16, 0.88)";
    ctx.strokeStyle = "rgba(179, 197, 179, 0.36)";
    ctx.lineWidth = 1;
    roundRect(noticeX, noticeY, noticeWidth, 38, 6);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#d5e4d7";
    ctx.font = "500 9px 'DM Mono', monospace";
    ctx.fillText("COUNTERWEIGHT CHAMBER", centerX, noticeY + 15);
    ctx.fillStyle = "#9eafa0";
    ctx.font = "9px Manrope, sans-serif";
    ctx.fillText("Cracked stones sweep across your orbit", centerX, noticeY + 29);
  }

  function drawOrbit(time) {
    ctx.beginPath();
    ctx.arc(centerX, centerY, orbitRadius, 0, TAU);
    ctx.strokeStyle = "rgba(120, 193, 145, 0.12)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(centerX, centerY, orbitRadius, time * 0.2, time * 0.2 + 0.72);
    ctx.strokeStyle = "rgba(128, 225, 160, 0.3)";
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i < 48; i++) {
      const tickAngle = (i / 48) * TAU + time * 0.015;
      const major = i % 4 === 0;
      const inner = orbitRadius - (major ? 7 : 3);
      ctx.beginPath();
      ctx.moveTo(centerX + Math.cos(tickAngle) * inner, centerY + Math.sin(tickAngle) * inner);
      ctx.lineTo(centerX + Math.cos(tickAngle) * orbitRadius, centerY + Math.sin(tickAngle) * orbitRadius);
      ctx.strokeStyle = major ? "rgba(157, 223, 175, 0.22)" : "rgba(157, 223, 175, 0.1)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function drawCollectorRings(time) {
    const collectors = [
      { polarity: "+", radius: orbitRadius * 1.36, color: "#78edb4", count: sortedPositive },
      { polarity: "−", radius: orbitRadius * 1.5, color: "#a99af4", count: sortedNegative },
    ];
    for (const collector of collectors) {
      ctx.save();
      ctx.strokeStyle = collector.color;
      ctx.globalAlpha = 0.3 + (Math.sin(time * 2.2 + collector.radius) + 1) * 0.08;
      ctx.lineWidth = 2;
      ctx.shadowColor = collector.color;
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.arc(centerX, centerY, collector.radius, 0, TAU);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.72;
      for (let i = 0; i < 32; i++) {
        const tickAngle = i / 32 * TAU;
        const inner = collector.radius - (i % 4 === 0 ? 6 : 3);
        ctx.beginPath();
        ctx.moveTo(centerX + Math.cos(tickAngle) * inner, centerY + Math.sin(tickAngle) * inner);
        ctx.lineTo(centerX + Math.cos(tickAngle) * collector.radius, centerY + Math.sin(tickAngle) * collector.radius);
        ctx.stroke();
      }

      const labelAngle = collector.polarity === "+" ? -Math.PI / 4 : Math.PI / 4;
      const labelX = centerX + Math.cos(labelAngle) * collector.radius;
      const labelY = centerY + Math.sin(labelAngle) * collector.radius;
      ctx.fillStyle = collector.color;
      ctx.font = "500 9px 'DM Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${collector.polarity} RING · ${formatScore(collector.count)}`, labelX, labelY);
      ctx.restore();
    }
  }

  function drawBridges() {
    for (const bridge of bridges) {
      const angle = bridge.angle;
      const startX = centerX + Math.cos(angle) * orbitRadius * 1.36;
      const startY = centerY + Math.sin(angle) * orbitRadius * 1.36;
      const endX = centerX + Math.cos(angle + Math.PI) * orbitRadius * 1.5;
      const endY = centerY + Math.sin(angle + Math.PI) * orbitRadius * 1.5;
      const dx = endX - startX;
      const dy = endY - startY;
      const length = Math.hypot(dx, dy);
      const alongX = dx / length;
      const alongY = dy / length;
      const acrossX = -alongY;
      const acrossY = alongX;

      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.lineCap = "square";
      ctx.strokeStyle = "rgba(14, 43, 31, 0.95)";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.strokeStyle = "rgba(124, 230, 164, 0.82)";
      ctx.lineWidth = 6;
      ctx.stroke();

      ctx.strokeStyle = "rgba(204, 255, 215, 0.8)";
      ctx.lineWidth = 2;
      for (let distance = 12; distance < length - 8; distance += 20) {
        const x = startX + alongX * distance;
        const y = startY + alongY * distance;
        ctx.beginPath();
        ctx.moveTo(x - acrossX * 5, y - acrossY * 5);
        ctx.lineTo(x + acrossX * 5, y + acrossY * 5);
        ctx.stroke();
      }

      for (const terminal of [
        { x: startX, y: startY, angle, polarity: "+", color: "#78edb4" },
        { x: endX, y: endY, angle: angle + Math.PI, polarity: "−", color: "#a99af4" },
      ]) {
        ctx.save();
        ctx.translate(terminal.x, terminal.y);
        ctx.rotate(terminal.angle);
        ctx.fillStyle = terminal.color;
        ctx.strokeStyle = "#eaffef";
        ctx.lineWidth = 1;
        ctx.fillRect(-7, -6, 14, 12);
        ctx.strokeRect(-7, -6, 14, 12);
        ctx.fillStyle = "#102219";
        ctx.font = "700 9px 'DM Mono', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(terminal.polarity, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawConnectionEffects() {
    for (const effect of connectionEffects) {
      const progress = effect.elapsed / 0.9;
      const fade = 1 - progress;
      const angle = effect.angle;
      const startX = centerX + Math.cos(angle) * orbitRadius * 1.36;
      const startY = centerY + Math.sin(angle) * orbitRadius * 1.36;
      const endX = centerX + Math.cos(angle + Math.PI) * orbitRadius * 1.5;
      const endY = centerY + Math.sin(angle + Math.PI) * orbitRadius * 1.5;
      const dx = endX - startX;
      const dy = endY - startY;
      const pulsePosition = Math.min(1, progress * 1.5);
      const pulseX = startX + dx * pulsePosition;
      const pulseY = startY + dy * pulsePosition;

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#baffd1";
      ctx.shadowColor = "#8fffb9";
      ctx.shadowBlur = 22;
      ctx.lineWidth = 9 * fade + 2;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(pulseX, pulseY);
      ctx.stroke();
      ctx.shadowBlur = 0;

      for (const endpoint of [
        { x: startX, y: startY, color: "#78edb4" },
        { x: endX, y: endY, color: "#c5b7ff" },
      ]) {
        const radius = 5 + progress * 25;
        ctx.strokeStyle = endpoint.color;
        ctx.globalAlpha = fade * 0.9;
        ctx.lineWidth = 2 * fade;
        ctx.beginPath();
        ctx.arc(endpoint.x, endpoint.y, radius, 0, TAU);
        ctx.stroke();

        ctx.fillStyle = "#f0fff2";
        ctx.shadowColor = endpoint.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(endpoint.x, endpoint.y, 3 + fade * 3, 0, TAU);
        ctx.fill();
        ctx.shadowBlur = 0;

        for (let i = 0; i < 6; i++) {
          const sparkAngle = i * TAU / 6 + progress * 2.5;
          const distance = 8 + progress * 24;
          const sparkX = endpoint.x + Math.cos(sparkAngle) * distance;
          const sparkY = endpoint.y + Math.sin(sparkAngle) * distance;
          ctx.globalAlpha = fade * (1 - progress * 0.35);
          ctx.strokeStyle = endpoint.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sparkX, sparkY);
          ctx.lineTo(sparkX + Math.cos(sparkAngle) * 5, sparkY + Math.sin(sparkAngle) * 5);
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }

  function drawSeparations() {
    for (const piece of separations) {
      const progress = Math.min(piece.progress, 1);
      const x = piece.startX + (piece.targetX - piece.startX) * progress;
      const y = piece.startY + (piece.targetY - piece.startY) * progress;
      const color = piece.polarity === "+" ? "#78edb4" : "#a99af4";
      ctx.save();
      ctx.globalAlpha = 0.2 + (1 - progress) * 0.65;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(piece.startX, piece.startY);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#07130f";
      ctx.font = "700 7px 'DM Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(piece.polarity, x, y);
      ctx.restore();
    }
  }

  function drawObject(item, time) {
    const x = centerX + Math.cos(item.angle) * item.radius;
    const y = centerY + Math.sin(item.angle) * item.radius;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(item.rotation + Math.sin(item.wobble) * 0.08);

    if (item.type === "jade") {
      ctx.shadowColor = "#62f2a0";
      ctx.shadowBlur = 17 + Math.sin(time * 5 + item.wobble) * 3;
      ctx.beginPath();
      ctx.moveTo(0, -item.size);
      ctx.lineTo(item.size * 0.68, -item.size * 0.18);
      ctx.lineTo(item.size * 0.48, item.size * 0.82);
      ctx.lineTo(-item.size * 0.48, item.size * 0.82);
      ctx.lineTo(-item.size * 0.68, -item.size * 0.18);
      ctx.closePath();
      ctx.fillStyle = "#8ff8b0";
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(0, -item.size * 0.58);
      ctx.lineTo(item.size * 0.32, -item.size * 0.06);
      ctx.lineTo(0, item.size * 0.52);
      ctx.lineTo(-item.size * 0.32, -item.size * 0.06);
      ctx.closePath();
      ctx.fillStyle = "#c8ffd2";
      ctx.fill();
    } else if (item.type === "ore") {
      ctx.shadowColor = "#7de8c2";
      ctx.shadowBlur = 13 + Math.sin(time * 4 + item.wobble) * 2;
      ctx.beginPath();
      ctx.moveTo(-item.size * 0.72, -item.size * 0.48);
      ctx.lineTo(-item.size * 0.3, -item.size);
      ctx.lineTo(item.size * 0.57, -item.size * 0.83);
      ctx.lineTo(item.size * 0.82, -item.size * 0.18);
      ctx.lineTo(item.size * 0.68, item.size * 0.72);
      ctx.lineTo(-item.size * 0.18, item.size);
      ctx.lineTo(-item.size * 0.82, item.size * 0.42);
      ctx.closePath();
      ctx.fillStyle = "#d3f5d6";
      ctx.fill();
      ctx.clip();

      ctx.fillStyle = "#3fbf89";
      ctx.fillRect(-item.size, -item.size, item.size, item.size * 2);
      ctx.fillStyle = "#7772c7";
      ctx.fillRect(0, -item.size, item.size, item.size * 2);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(228, 255, 231, 0.78)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -item.size);
      ctx.lineTo(0, item.size);
      ctx.stroke();
      ctx.fillStyle = "#f3fff2";
      ctx.font = `700 ${item.size * 0.82}px 'DM Mono', monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("+", -item.size * 0.43, 0);
      ctx.fillText("-", item.size * 0.43, 0);
    } else {
      ctx.shadowColor = "rgba(255, 111, 99, 0.65)";
      ctx.shadowBlur = 11;
      ctx.beginPath();
      ctx.moveTo(0, -item.size);
      ctx.lineTo(item.size * 0.73, -item.size * 0.08);
      ctx.lineTo(item.size * 0.34, item.size * 0.28);
      ctx.lineTo(item.size * 0.52, item.size);
      ctx.lineTo(-item.size * 0.2, item.size * 0.58);
      ctx.lineTo(-item.size * 0.78, item.size * 0.3);
      ctx.lineTo(-item.size * 0.46, -item.size * 0.08);
      ctx.closePath();
      ctx.fillStyle = "#f47769";
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255, 205, 166, 0.65)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer(time) {
    const x = centerX + Math.cos(angle) * orbitRadius;
    const y = centerY + Math.sin(angle) * orbitRadius;
    const blink = invulnerable > 0 && Math.floor(time * 15) % 2 === 0;
    if (blink) return;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + Math.PI / 2);

    const pulse = 1 + interactionPulse * 0.16;
    ctx.scale(pulse, pulse);

    // Hover glow and rotating centrifuge couplers make the small bot read as a mechanism.
    ctx.strokeStyle = `rgba(164, 243, 198, ${0.16 + interactionPulse * 0.42})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 15 + interactionPulse * 5, 0, TAU);
    ctx.stroke();

    ctx.save();
    ctx.rotate(time * (2.4 + playerTurn * 0.8));
    ctx.fillStyle = "#70c98e";
    ctx.beginPath();
    ctx.arc(0, -12.5, 1.7, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12.5, 0, 1.7, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 12.5, 1.7, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.shadowColor = invulnerable > 0 ? "#b8fbd0" : "#73f3ab";
    ctx.shadowBlur = 16 + interactionPulse * 10;

    // Compact armored shell.
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, -7);
    ctx.lineTo(10, 4);
    ctx.lineTo(6, 9);
    ctx.lineTo(-6, 9);
    ctx.lineTo(-10, 4);
    ctx.lineTo(-8, -7);
    ctx.closePath();
    ctx.fillStyle = "#9df4b7";
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = "#d0fbd9";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-6, -5);
    ctx.lineTo(0, -8);
    ctx.lineTo(6, -5);
    ctx.stroke();

    // Jade sensor eye.
    ctx.beginPath();
    ctx.arc(0, 0, 3.2 + interactionPulse, 0, TAU);
    ctx.fillStyle = "#d5ffe0";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, TAU);
    ctx.fillStyle = "#257b4d";
    ctx.fill();

    // Mechanical feet grip the moving ring.
    ctx.fillStyle = "#4da56d";
    ctx.fillRect(-10, 7, 5, 4);
    ctx.fillRect(5, 7, 5, 4);
    ctx.strokeStyle = "rgba(212, 255, 222, 0.75)";
    ctx.beginPath();
    ctx.moveTo(-9, 10);
    ctx.lineTo(-12, 13);
    ctx.moveTo(9, 10);
    ctx.lineTo(12, 13);
    ctx.stroke();

    // Directional thruster glow.
    if (playerTurn !== 0) {
      ctx.fillStyle = `rgba(128, 241, 170, ${0.35 + Math.abs(playerTurn) * 0.35})`;
      const thrusterX = playerTurn > 0 ? -7 : 7;
      ctx.beginPath();
      ctx.moveTo(thrusterX - 3, 10);
      ctx.lineTo(thrusterX, 16 + Math.abs(playerTurn) * 3);
      ctx.lineTo(thrusterX + 3, 10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOverlay(title, lines, buttonLabel, time) {
    ctx.fillStyle = "rgba(3, 10, 7, 0.52)";
    ctx.fillRect(0, 0, width, height);
    const panelWidth = Math.min(350, width - 36);
    const panelHeight = lines.length > 1 ? 190 : 170;
    const x = centerX - panelWidth / 2;
    const y = centerY - panelHeight / 2;

    ctx.fillStyle = "rgba(13, 30, 20, 0.94)";
    ctx.strokeStyle = state === "lost" ? "rgba(255, 140, 124, 0.38)" : "rgba(142, 222, 165, 0.25)";
    ctx.lineWidth = 1;
    roundRect(x, y, panelWidth, panelHeight, 10);
    ctx.fill();
    ctx.stroke();

    const accent = state === "won" ? "#8fffb2" : state === "lost" ? "#ff8c7c" : "#78e9a1";
    ctx.fillStyle = accent;
    ctx.font = "500 8px 'DM Mono', monospace";
    ctx.textAlign = "center";
    const heading = state === "ready" ? "60-SECOND SURVIVAL RUN"
      : state === "paused" ? "TAKE A BREATH"
        : state === "won" ? "ORBIT COMPLETE · 60 SECONDS"
          : state === "lost" ? "RUN ENDED · LIVES DEPLETED"
            : "THE RING IS WAITING";
    ctx.fillText(heading, centerX, y + 34);

    ctx.fillStyle = "#ecf8ef";
    ctx.font = `700 ${Math.min(25, width * 0.055)}px Manrope, sans-serif`;
    ctx.fillText(title, centerX, y + 70);

    ctx.fillStyle = "#a0b4a7";
    ctx.font = "12px Manrope, sans-serif";
    lines.forEach((line, index) => ctx.fillText(line, centerX, y + 98 + index * 19));

    const buttonY = y + panelHeight - 42;
    const buttonW = 144;
    ctx.fillStyle = "#83e9a4";
    roundRect(centerX - buttonW / 2, buttonY, buttonW, 29, 5);
    ctx.fill();
    ctx.fillStyle = "#0b1b11";
    ctx.font = "700 9px 'DM Mono', monospace";
    ctx.fillText(buttonLabel, centerX, buttonY + 19);
    ctx.globalAlpha = 0.4 + (Math.sin(time * 3) + 1) * 0.18;
    ctx.strokeStyle = "#c3ffd2";
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y + h, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render(time) {
    drawBackground(time);
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    drawOrbit(time);
    drawCollectorRings(time);
    drawCore(time);
    if (currentLevel() === 2) drawCounterweights(time);
    drawBridges();
    drawConnectionEffects();
    objects.forEach((item) => drawObject(item, time));
    drawSeparations();
    drawPlayer(time);
    ctx.restore();

    if (state === "ready") {
      drawOverlay("First orbit.", ["Survive for 60 seconds; three hits end the run.", "Catch ore to send + / − blocks to matching rings.", "Steer with ← → or A / D; avoid shards and swinging stones."], "CLICK OR PRESS SPACE", time);
    } else if (state === "paused") {
      drawOverlay("Paused.", ["Your orbit is on hold."], "PRESS P TO RESUME", time);
    } else if (state === "won") {
      drawOverlay("Orbit stabilized!", ["You survived the full 60 seconds.", `Score ${formatScore(currentScore())}   ·   Best ${formatScore(best)}`], "PLAY AGAIN", time);
    } else if (state === "lost") {
      drawOverlay("Pilot lost.", ["Your three lives are gone.", `Score ${formatScore(currentScore())}   ·   Best ${formatScore(best)}`], "TRY AGAIN", time);
    }
    if (state === "playing" && currentLevel() === 2 && elapsed < 28) drawLevelNotice();
  }

  function frame(timestamp) {
    const time = timestamp / 1000;
    const dt = lastTime ? Math.min((timestamp - lastTime) / 1000, 0.04) : 0;
    lastTime = timestamp;
    if (state === "playing") update(dt);
    else if (state === "won" || state === "lost") {
      updateSeparations(dt);
      updateConnectionEffects(dt);
      shake = Math.max(0, shake - dt * 18);
    }
    else if (state !== "paused") updateDrumRotations(dt);
    render(time);
    requestAnimationFrame(frame);
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * width / rect.width,
      y: (event.clientY - rect.top) * height / rect.height,
    };
  }

  function drumAtPoint(x, y) {
    const coreRadius = Math.max(28, orbitRadius * 0.43);
    const drumRadius = coreRadius * 0.39;
    const nodeOffset = coreRadius * 0.53;
    if (Math.hypot(x - (centerX - nodeOffset), y - centerY) <= drumRadius * 1.12) return "a";
    if (Math.hypot(x - (centerX + nodeOffset), y - centerY) <= drumRadius * 1.12) return "b";
    return null;
  }

  function normalizeAngle(value) {
    while (value > Math.PI) value -= TAU;
    while (value < -Math.PI) value += TAU;
    return value;
  }

  function endDrumDrag(event) {
    if (event.pointerId !== dragPointerId) return;
    draggingDrum = null;
    dragPointerId = null;
    canvas.classList.remove("is-dragging");
    setTimeout(() => {
      suppressCanvasClick = false;
    }, 0);
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const point = canvasPoint(event);
    const drum = drumAtPoint(point.x, point.y);
    if (!drum) return;

    event.preventDefault();
    draggingDrum = drum;
    dragPointerId = event.pointerId;
    suppressCanvasClick = true;
    const drumX = centerX + (drum === "a" ? -1 : 1) * Math.max(28, orbitRadius * 0.43) * 0.53;
    dragPointerAngle = Math.atan2(point.y - centerY, point.x - drumX);
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("is-dragging");
    if (state === "ready" || state === "lost" || state === "won") startGame();
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!draggingDrum || event.pointerId !== dragPointerId) return;
    const point = canvasPoint(event);
    const drumX = centerX + (draggingDrum === "a" ? -1 : 1) * Math.max(28, orbitRadius * 0.43) * 0.53;
    const nextAngle = Math.atan2(point.y - centerY, point.x - drumX);
    const rotationDelta = normalizeAngle(nextAngle - dragPointerAngle);
    if (draggingDrum === "a") drumRotationA += rotationDelta;
    else drumRotationB += rotationDelta;
    dragPointerAngle = nextAngle;
  });
  canvas.addEventListener("pointerup", endDrumDrag);
  canvas.addEventListener("pointercancel", (event) => {
    endDrumDrag(event);
    suppressCanvasClick = false;
  });
  canvas.addEventListener("lostpointercapture", endDrumDrag);

  function setDirection(button, direction, pressed) {
    if (pressed) {
      pointerDirections.add(direction);
      button.classList.add("active");
    } else {
      pointerDirections.delete(direction);
      button.classList.remove("active");
    }
  }

  function bindHoldButton(button, direction) {
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      setDirection(button, direction, true);
    });
    const release = () => setDirection(button, direction, false);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
    button.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  function activate() {
    if (state === "ready" || state === "lost" || state === "won") startGame();
    else if (state === "paused") togglePause();
  }

  canvas.addEventListener("click", () => {
    if (suppressCanvasClick) {
      suppressCanvasClick = false;
      return;
    }
    activate();
  });
  leftButton.addEventListener("click", () => {
    if (state === "ready" || state === "lost" || state === "won") startGame();
  });
  rightButton.addEventListener("click", () => {
    if (state === "ready" || state === "lost" || state === "won") startGame();
  });
  bindHoldButton(leftButton, "left");
  bindHoldButton(rightButton, "right");

  pauseButton.addEventListener("click", togglePause);
  restartButton.addEventListener("click", startGame);
  muteButton.addEventListener("click", () => {
    muted = !muted;
    saveMuted(muted);
    muteButton.classList.toggle("muted", muted);
    muteButton.textContent = muted ? "×" : "♪";
    muteButton.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
    muteButton.title = muted ? "Unmute sound" : "Mute sound";
    if (!muted) playTone(660, 0.08, "sine", 0.035);
  });
  previousLevelButton.addEventListener("click", () => selectLevel(1));
  nextLevelButton.addEventListener("click", () => selectLevel(2));
  window.addEventListener("keydown", (event) => {
    if (["ArrowLeft", "ArrowRight", " ", "a", "A", "d", "D", "q", "Q", "e", "E"].includes(event.key)) event.preventDefault();
    if ((event.key === "m" || event.key === "M") && !event.repeat) {
      muteButton.click();
      return;
    }
    if ((event.key === "r" || event.key === "R") && !event.repeat) {
      startGame();
      return;
    }
    if (event.key === " " && !event.repeat) {
      activate();
      return;
    }
    if ((event.key === "p" || event.key === "P" || event.key === "Escape") && !event.repeat) {
      togglePause();
      return;
    }
    keys.add(event.key);
  });
  window.addEventListener("keyup", (event) => keys.delete(event.key));
  window.addEventListener("blur", () => {
    keys.clear();
    pointerDirections.clear();
    if (dragPointerId !== null && canvas.hasPointerCapture(dragPointerId)) {
      canvas.releasePointerCapture(dragPointerId);
    }
    draggingDrum = null;
    dragPointerId = null;
    suppressCanvasClick = false;
    canvas.classList.remove("is-dragging");
    leftButton.classList.remove("active");
    rightButton.classList.remove("active");
    if (state === "playing") togglePause();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") togglePause();
  });
  window.addEventListener("resize", resize);

  resize();
  updateHud();
  pauseButton.disabled = true;
  requestAnimationFrame(frame);
})();