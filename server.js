const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer, WebSocket } = require("ws");

const root = __dirname;
const port = Number(process.env.PORT) || 8080;
const rooms = new Map();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon"
};

const server = http.createServer((request, response) => {
  const requestPath = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const relative = requestPath === "/" ? "index.html" : requestPath.replace(/^\/+/, "");
  const filePath = path.resolve(root, relative);

  if (!filePath.startsWith(root + path.sep)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500);
      response.end(error.code === "ENOENT" ? "Not found" : "Server error");
      return;
    }
    response.writeHead(200, { "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream" });
    response.end(content);
  });
});

const wss = new WebSocketServer({ server });

wss.on("connection", (socket) => {
  socket.room = null;
  socket.playerId = null;

  socket.on("message", (raw) => {
    let payload;
    try {
      payload = JSON.parse(raw.toString());
    } catch (_) {
      return;
    }

    if (payload.type === "join") {
      const roomName = String(payload.room || "NEON84").slice(0, 12).toUpperCase();
      if (socket.room && rooms.has(socket.room)) rooms.get(socket.room).delete(socket);

      socket.room = roomName;
      socket.playerId = String(payload.id || "").slice(0, 64);
      if (!rooms.has(roomName)) rooms.set(roomName, new Set());
      rooms.get(roomName).add(socket);
      socket.send(JSON.stringify({ type: "join", id: socket.playerId, room: roomName }));
      return;
    }

    if (payload.type === "state" && socket.room && rooms.has(socket.room)) {
      const relay = JSON.stringify({ ...payload, room: socket.room });
      rooms.get(socket.room).forEach((peer) => {
        if (peer !== socket && peer.readyState === WebSocket.OPEN) peer.send(relay);
      });
    }
  });

  socket.on("close", () => {
    if (!socket.room || !rooms.has(socket.room)) return;
    const peers = rooms.get(socket.room);
    peers.delete(socket);
    peers.forEach((peer) => {
      if (peer.readyState === WebSocket.OPEN) {
        peer.send(JSON.stringify({ type: "leave", id: socket.playerId, room: socket.room }));
      }
    });
    if (peers.size === 0) rooms.delete(socket.room);
  });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Neon Racers running at http://localhost:${port}`);
});
