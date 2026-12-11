const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const menu = document.getElementById("menu");
const results = document.getElementById("results");
const countdown = document.getElementById("countdown");
const lapText = document.getElementById("lapText");
const timeText = document.getElementById("timeText");
const statusText = document.getElementById("connectionStatus");

const W = canvas.width;
const H = canvas.height;
const keys = {};
const remotePlayers = new Map();
let mode = "menu";
let room = "";
let socket = null;
let channel = null;
let playerId = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
let playerName = "DRIVER";
let speed = 0;
let position = 0;
let playerX = 0;
let lap = 1;
let raceStart = 0;
let finished = false;
let countdownStart = 0;

const ai = [
  { name: "VEX", offset: -0.5, speed: 0.8, color: "#ff4ecd" },
  { name: "NOVA", offset: 0.12, speed: 0.74, color: "#42edf7" },
  { name: "ZERO", offset: 0.58, speed: 0.69, color: "#f6d04d" }
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatTime(ms) {
  const safe = Math.max(0, ms);
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const millis = Math.floor(safe % 1000);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

function roadAt(y) {
  const t = y / H;
  return 180 + t * 940;
}

function resetRace() {
  speed = 0;
  position = 0;
  playerX = 0;
  lap = 1;
  finished = false;
  lapText.textContent = "LAP 1 / 3";
  timeText.textContent = "00:00.000";
  ai.forEach((racer, index) => {
    racer.offset = [-0.5, 0.12, 0.58][index];
  });
}

function beginCountdown(multiplayer = false) {
  menu.classList.add("hidden");
  results.classList.add("hidden");
  resetRace();
  mode = multiplayer ? "multiplayer" : "single";
  countdownStart = performance.now();
  countdown.classList.remove("hidden");
}

function startRace() {
  countdown.classList.add("hidden");
  raceStart = performance.now();
  mode = mode === "multiplayer" ? "multiplayer" : "single";
}

function finishRace() {
  if (finished) return;
  finished = true;
  const elapsed = performance.now() - raceStart;
  document.getElementById("resultTime").textContent = formatTime(elapsed);
  results.classList.remove("hidden");
  mode = "finished";
  broadcastState();
}

function restartRace() {
  beginCountdown(mode === "multiplayer");
}

function update(delta) {
  if (mode !== "single" && mode !== "multiplayer") return;

  if (countdown.classList.contains("hidden") === false) {
    const elapsed = performance.now() - countdownStart;
    const number = Math.ceil(3 - elapsed / 1000);
    countdown.textContent = number > 0 ? number : "GO";
    if (elapsed >= 4000) startRace();
    return;
  }

  const accelerating = keys.ArrowUp || keys.KeyW;
  const braking = keys.ArrowDown || keys.KeyS;
  const steering = (keys.ArrowLeft || keys.KeyA ? -1 : 0) +
    (keys.ArrowRight || keys.KeyD ? 1 : 0);

  if (accelerating) speed += 0.00062 * delta;
  else speed -= 0.00028 * delta;
  if (braking) speed -= 0.001 * delta;
  speed = clamp(speed, 0, 1);
  playerX += steering * (0.00105 + speed * 0.0017) * delta;
  playerX = clamp(playerX, -1, 1);
  position += speed * delta * 0.0009;

  ai.forEach((racer) => {
    racer.offset += Math.sin(position * 0.003 + racer.speed * 4) * 0.00008 * delta;
    racer.offset = clamp(racer.offset, -0.9, 0.9);
  });

  if (position >= lap * 1) {
    lap += 1;
    if (lap > 3) {
      lap = 3;
      lapText.textContent = "LAP 3 / 3";
      finishRace();
    } else {
      lapText.textContent = `LAP ${lap} / 3`;
    }
  }

  timeText.textContent = formatTime(performance.now() - raceStart);
  broadcastState();
}

function project(x, y, scale) {
  return {
    x: W / 2 + x * roadAt(y) * 0.5 * scale,
    y: y
  };
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, "#090426");
  gradient.addColorStop(0.58, "#24115a");
  gradient.addColorStop(1, "#08040f");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#0a0820";
  ctx.fillRect(0, H * 0.45, W, H * 0.55);

  ctx.fillStyle = "#17104a";
  for (let i = 0; i < 18; i++) {
    const offset = ((i * 97 + position * 160) % 1100) - 100;
    ctx.fillRect(offset, H * 0.31 - (i % 3) * 22, 55 + (i % 4) * 20, 130);
  }

  ctx.fillStyle = "#ff4ecd";
  ctx.fillRect(0, H * 0.42, W, 2);
  ctx.fillStyle = "#42edf7";
  ctx.fillRect(0, H * 0.426, W, 1);

  for (let i = 0; i < 4; i++) {
    const x = ((i * 370 - position * 380) % (W + 260)) - 130;
    ctx.fillStyle = i % 2 ? "#9d72ff" : "#42edf7";
    ctx.fillRect(x, H * 0.33, 3, 90);
  }
}

function drawRoad() {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(W * 0.5 - 90, 0);
  ctx.lineTo(W * 0.5 - 430, H);
  ctx.lineTo(W * 0.5 + 430, H);
  ctx.lineTo(W * 0.5 + 90, 0);
  ctx.closePath();
  ctx.clip();

  const road = ctx.createLinearGradient(0, 0, 0, H);
  road.addColorStop(0, "#17152d");
  road.addColorStop(1, "#29283b");
  ctx.fillStyle = road;
  ctx.fillRect(0, 0, W, H);

  for (let y = 0; y < H; y += 18) {
    const t = y / H;
    const edge = 90 + t * 430;
    const stripe = (Math.floor((y + position * 1200) / 44) % 2) === 0;
    ctx.fillStyle = stripe ? "#ff4ecd" : "#42edf7";
    ctx.fillRect(W / 2 - edge - 7, y, 7, 18);
    ctx.fillRect(W / 2 + edge, y, 7, 18);
  }

  ctx.strokeStyle = "rgba(220, 214, 255, 0.2)";
  ctx.lineWidth = 3;
  for (let i = -2; i <= 2; i++) {
    ctx.setLineDash([30, 38]);
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 70, 0);
    ctx.lineTo(W / 2 + i * 170, H);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = "rgba(66, 237, 247, 0.2)";
  ctx.fillRect(W / 2 - 430, H - 10, 860, 3);
}

function drawCar(x, y, color, scale = 1, name = "") {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.beginPath();
  ctx.ellipse(0, 38, 48, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#090912";
  ctx.fillRect(-42, -8, 84, 18);
  ctx.fillRect(-36, 16, 72, 18);

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-38, 28);
  ctx.lineTo(-28, -22);
  ctx.lineTo(28, -22);
  ctx.lineTo(38, 28);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#101627";
  ctx.beginPath();
  ctx.moveTo(-20, -17);
  ctx.lineTo(20, -17);
  ctx.lineTo(26, 5);
  ctx.lineTo(-26, 5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#eeefff";
  ctx.fillRect(-27, 23, 14, 5);
  ctx.fillRect(13, 23, 14, 5);

  ctx.fillStyle = "#ff2e91";
  ctx.fillRect(-20, 31, 40, 4);

  if (name) {
    ctx.fillStyle = "white";
    ctx.font = "900 13px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(name, 0, -32);
  }
  ctx.restore();
}

function drawRemotePlayers() {
  remotePlayers.forEach((player) => {
    if (!player.position) return;
    const relative = player.position - position;
    if (relative < -0.02 || relative > 1.2) return;
    const y = clamp(H - 190 - relative * 430, 180, H - 180);
    const scale = clamp(0.45 + (H - y) / 650, 0.45, 1.15);
    const x = W / 2 + (player.x || 0) * roadAt(y) * 0.5;
    drawCar(x, y, player.color || "#42edf7", scale, player.name);
  });
}

function draw() {
  drawBackground();
  drawRoad();

  const ordered = ai
    .map((racer, index) => ({ racer, index }))
    .sort((a, b) => b.racer.speed - a.racer.speed);

  ordered.forEach(({ racer }, index) => {
    const y = 235 + index * 105 + (position * 800 % 80);
    const x = W / 2 + racer.offset * roadAt(y) * 0.5;
    const scale = 0.42 + y / H * 0.55;
    drawCar(x, y, racer.color, scale, racer.name);
  });

  drawRemotePlayers();

  const playerY = H - 92;
  const playerScreenX = W / 2 + playerX * roadAt(playerY) * 0.5;
  drawCar(playerScreenX, playerY, "#a78bfa", 1.12, playerName);

  ctx.fillStyle = "rgba(5, 4, 13, 0.75)";
  ctx.fillRect(24, 24, 170, 46);
  ctx.fillStyle = "#42edf7";
  ctx.font = "900 13px Inter, sans-serif";
  ctx.fillText("SPEED", 40, 43);
  ctx.fillStyle = "white";
  ctx.font = "900 21px Inter, sans-serif";
  ctx.fillText(`${Math.round(speed * 320)} KM/H`, 40, 63);
}

let lastFrame = performance.now();
function frame(now) {
  update(now - lastFrame);
  lastFrame = now;
  draw();
  requestAnimationFrame(frame);
}

function statePayload() {
  return {
    type: "state",
    id: playerId,
    name: playerName,
    room,
    x: playerX,
    position,
    lap,
    color: "#a78bfa",
    finished
  };
}

function broadcastState() {
  if (channel) channel.postMessage(statePayload());
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(statePayload()));
  }
}

function processRemote(payload) {
  if (!payload || payload.id === playerId) return;
  if (payload.type === "leave") {
    remotePlayers.delete(payload.id);
    return;
  }
  if (payload.type === "state") remotePlayers.set(payload.id, payload);
}

function connectRoomBrowserChannel(roomName) {
  if (channel) channel.close();
  channel = new BroadcastChannel(`neon-racers:${roomName}`);
  channel.onmessage = (event) => processRemote(event.data);
  channel.postMessage({ type: "join", id: playerId, name: playerName, room: roomName });
}

function connectWebSocket(roomName) {
  const configured = window.NEON_RACERS_WS_URL ||
    document.querySelector('meta[name="neon-racers-server"]')?.content;
  if (!configured) return false;

  if (socket) socket.close();
  socket = new WebSocket(configured);
  socket.addEventListener("open", () => {
    socket.send(JSON.stringify({ type: "join", id: playerId, name: playerName, room: roomName }));
    statusText.textContent = "Connected to multiplayer server.";
  });
  socket.addEventListener("message", (event) => {
    try { processRemote(JSON.parse(event.data)); } catch (_) {}
  });
  socket.addEventListener("close", () => {
    statusText.textContent = "Multiplayer server disconnected.";
  });
  socket.addEventListener("error", () => {
    statusText.textContent = "Unable to reach multiplayer server.";
  });
  return true;
}

function joinRoom(create = false) {
  playerName = document.getElementById("nameInput").value.trim().toUpperCase() || "DRIVER";
  room = document.getElementById("roomInput").value.trim().toUpperCase() || "NEON84";
  document.getElementById("roomInput").value = room;
  remotePlayers.clear();
  connectRoomBrowserChannel(room);
  const websocketStarted = connectWebSocket(room);
  if (!websocketStarted) {
    statusText.textContent = `Room ${room}: real-time room active in matching browser tabs.`;
  }
  beginCountdown(true);
  history.replaceState({}, "", `?room=${encodeURIComponent(room)}`);
}

document.getElementById("singleButton").addEventListener("click", () => {
  playerName = document.getElementById("nameInput").value.trim().toUpperCase() || "DRIVER";
  beginCountdown(false);
});
document.getElementById("roomButton").addEventListener("click", () => joinRoom(true));
document.getElementById("joinButton").addEventListener("click", () => joinRoom(false));
document.getElementById("againButton").addEventListener("click", restartRace);

window.addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(event.code)) {
    event.preventDefault();
  }
  keys[event.code] = true;
  if (event.code === "KeyR" && mode !== "menu") restartRace();
});
window.addEventListener("keyup", (event) => { keys[event.code] = false; });

const roomParam = new URLSearchParams(location.search).get("room");
if (roomParam) document.getElementById("roomInput").value = roomParam.slice(0, 12).toUpperCase();

requestAnimationFrame(frame);
