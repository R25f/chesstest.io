const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const Chess = require("./chess.js");

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const rooms = new Map();
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8"
};

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 16_384) {
        reject(new Error("Request body is too large."));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Request body must be valid JSON."));
      }
    });
    request.on("error", reject);
  });
}

function cleanName(value) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, 20);
}

function lanAddresses() {
  const addresses = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      const octets = entry.address.split(".").map(Number);
      if (octets[0] === 10 || octets[0] === 192 && octets[1] === 168 ||
          octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) addresses.push(entry.address);
    }
  }
  return addresses;
}

function createCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = Array.from(crypto.randomBytes(5), (byte) => alphabet[byte % alphabet.length]).join("");
  } while (rooms.has(code));
  return code;
}

function getRoom(code, token) {
  const room = rooms.get(code);
  if (!room) return { error: "That room was not found." };
  const color = room.players.white.token === token ? "w"
    : room.players.black && room.players.black.token === token ? "b" : null;
  if (!color) return { error: "This room link is not associated with your player." };
  return { room, color };
}

function roomSnapshot(room) {
  return {
    code: room.code,
    players: {
      white: room.players.white.name,
      black: room.players.black ? room.players.black.name : null
    },
    state: room.state,
    moves: room.moves,
    captured: room.captured,
    resignedBy: room.resignedBy || null,
    status: Chess.gameStatus(room.state),
    version: room.version
  };
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(url.pathname);
  try {
    if (request.method === "POST" && pathname === "/api/rooms") {
      const body = await readJson(request);
      const name = cleanName(body.name);
      if (!name) return sendJson(response, 400, { error: "Enter your name first." });
      const code = createCode();
      const room = {
        code,
        players: { white: { name, token: crypto.randomBytes(24).toString("hex") }, black: null },
        state: Chess.initialState(),
        moves: [],
        captured: { w: [], b: [] },
        version: 0
      };
      rooms.set(code, room);
      return sendJson(response, 201, { code, token: room.players.white.token, color: "w", addresses: lanAddresses(), snapshot: roomSnapshot(room) });
    }

    const joinMatch = pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/join$/);
    if (request.method === "POST" && joinMatch) {
      const body = await readJson(request);
      const room = rooms.get(joinMatch[1]);
      const name = cleanName(body.name);
      if (!room) return sendJson(response, 404, { error: "That room was not found. Check the code and try again." });
      if (!name) return sendJson(response, 400, { error: "Enter your name first." });
      if (room.players.black) return sendJson(response, 409, { error: "That room already has two players." });
      room.players.black = { name, token: crypto.randomBytes(24).toString("hex") };
      room.version++;
      return sendJson(response, 200, { code: room.code, token: room.players.black.token, color: "b", addresses: lanAddresses(), snapshot: roomSnapshot(room) });
    }

    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Z0-9]+)$/);
    if (request.method === "GET" && roomMatch) {
      const access = getRoom(roomMatch[1], url.searchParams.get("token"));
      if (access.error) return sendJson(response, 403, { error: access.error });
      return sendJson(response, 200, Object.assign({ color: access.color }, roomSnapshot(access.room)));
    }

    const moveMatch = pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/move$/);
    if (request.method === "POST" && moveMatch) {
      const body = await readJson(request);
      const access = getRoom(moveMatch[1], body.token);
      if (access.error) return sendJson(response, 403, { error: access.error });
      const { room, color } = access;
      if (room.players.black === null) return sendJson(response, 409, { error: "Waiting for the other player to join." });
      const status = Chess.gameStatus(room.state);
      if (status.over) return sendJson(response, 409, { error: "This game is already over." });
      if (room.state.turn !== color) return sendJson(response, 403, { error: "It is not your turn." });
      const move = Chess.legalMoves(room.state, body.from).find((candidate) => candidate.to === body.to);
      if (!move) return sendJson(response, 400, { error: "That is not a legal move." });
      if (move.promotion) {
        if (!["q", "r", "b", "n"].includes(body.promoteTo)) return sendJson(response, 400, { error: "Choose a valid promotion piece." });
        move.promoteTo = body.promoteTo;
      }
      const result = Chess.applyMove(room.state, move);
      if (result.captured) room.captured[color].push(result.captured);
      room.state = result.state;
      room.moves.push({ from: move.from, to: move.to, color, piece: room.state.board[Chess.squareIndex(move.to)[0]][Chess.squareIndex(move.to)[1]], captured: result.captured, promotion: move.promoteTo || null, castle: move.castle || null });
      room.version++;
      return sendJson(response, 200, roomSnapshot(room));
    }

    const resignMatch = pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/resign$/);
    if (request.method === "POST" && resignMatch) {
      const body = await readJson(request);
      const access = getRoom(resignMatch[1], body.token);
      if (access.error) return sendJson(response, 403, { error: access.error });
      const { room, color } = access;
      if (room.players.black === null) return sendJson(response, 409, { error: "Wait for the other player to join before resigning." });
      room.resignedBy = color;
      room.version++;
      return sendJson(response, 200, roomSnapshot(room));
    }

    if (request.method === "GET") {
      const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
      const filePath = path.resolve(ROOT, relativePath);
      if (!filePath.startsWith(ROOT + path.sep) || !mimeTypes[path.extname(filePath)]) {
        return sendJson(response, 404, { error: "Not found." });
      }
      return fs.readFile(filePath, (error, content) => {
        if (error) return sendJson(response, 404, { error: "Not found." });
        response.writeHead(200, { "Content-Type": mimeTypes[path.extname(filePath)], "Cache-Control": "no-cache" });
        response.end(content);
      });
    }

    return sendJson(response, 404, { error: "Not found." });
  } catch (error) {
    if (response.headersSent || response.destroyed) return;
    return sendJson(response, 400, { error: error.message || "The request could not be completed." });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Chess room server listening on http://0.0.0.0:${PORT}`);
  const addresses = lanAddresses();
  if (addresses.length) {
    console.log("Open locally at http://localhost:" + PORT);
    console.log("Friends on your Wi-Fi can connect at: " + addresses.map((address) => `http://${address}:${PORT}`).join(", "));
  } else {
    console.log("For LAN games, share this computer's local IP address and the room code.");
  }
});
