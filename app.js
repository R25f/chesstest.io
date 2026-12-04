(() => {
  const glyphs = { wk: "♚", wq: "♛", wr: "♜", wb: "♝", wn: "♞", wp: "♟", bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟" };
  const captureOrder = ["q", "r", "b", "n", "p"];
  const elements = Object.fromEntries([
    "lobby", "game", "player-name", "room-code", "create-room", "join-room", "lobby-error",
    "connection-text", "room-code-heading", "copy-invite", "leave-room", "board", "opponent-name",
    "self-name", "opponent-avatar", "self-avatar", "opponent-captures", "self-captures",
    "turn-dot", "game-status", "status-detail", "material-score", "move-count", "move-list",
    "resign", "toast", "promotion-overlay", "promotion-options"
  ].map((id) => [id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), document.getElementById(id)]));

  let room = null;
  let pollTimer = null;
  let toastTimer = null;
  let selected = null;
  let legalForSelected = [];
  let draggingFrom = null;
  let flipped = false;
  let busy = false;

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elements.toast.classList.remove("show"), 2600);
  }

  async function api(path, body) {
    const response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Something went wrong.");
    return result;
  }

  function setBusy(value) {
    busy = value;
    elements.createRoom.disabled = value;
    elements.joinRoom.disabled = value;
    elements.connectionText.textContent = value ? "Connecting…" : room ? "Connected to room" : "Ready to play";
  }

  function setLobbyError(message) {
    elements.lobbyError.textContent = message || "";
  }

  function setRoom(data, name) {
    room = {
      code: data.code,
      token: data.token,
      color: data.color,
      addresses: data.addresses || [],
      name,
      snapshot: data.snapshot
    };
    sessionStorage.setItem("chess-room", JSON.stringify(room));
    selected = null;
    flipped = room.color === "b";
    elements.lobby.classList.add("hidden");
    elements.game.classList.remove("hidden");
    elements.roomCodeHeading.textContent = room.code;
    elements.selfName.textContent = name + (room.color === "w" ? " (White)" : " (Black)");
    elements.selfAvatar.textContent = room.color === "w" ? "♙" : "♟";
    elements.opponentAvatar.textContent = room.color === "w" ? "♟" : "♙";
    elements.resign.classList.remove("hidden");
    elements.connectionText.textContent = "Connected to room";
    render();
    startPolling();
    history.replaceState(null, "", "?room=" + encodeURIComponent(room.code));
  }

  async function createRoom() {
    setLobbyError("");
    const name = elements.playerName.value.trim();
    if (!name) return setLobbyError("Add your name before creating a room.");
    setBusy(true);
    try {
      const data = await api("/api/rooms", { name });
      setRoom(data, name);
      showToast("Room created. Share the invite with your friend.");
    } catch (error) {
      setLobbyError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom() {
    setLobbyError("");
    const name = elements.playerName.value.trim();
    const code = elements.roomCode.value.trim().toUpperCase();
    if (!name) return setLobbyError("Add your name before joining.");
    if (!/^[A-Z0-9]{5}$/.test(code)) return setLobbyError("Enter the 5-character room code.");
    setBusy(true);
    try {
      const data = await api("/api/rooms/" + encodeURIComponent(code) + "/join", { name });
      setRoom(data, name);
      showToast("You joined the game. Good luck!");
    } catch (error) {
      setLobbyError(error.message);
    } finally {
      setBusy(false);
    }
  }

  function restoreRoom() {
    try {
      const saved = JSON.parse(sessionStorage.getItem("chess-room") || "null");
      if (saved && saved.code && saved.token && saved.name) {
        room = saved;
        room.color = saved.color;
        room.snapshot = saved.snapshot;
        elements.playerName.value = saved.name;
        elements.roomCode.value = saved.code;
        elements.lobby.classList.add("hidden");
        elements.game.classList.remove("hidden");
        elements.roomCodeHeading.textContent = room.code;
        elements.selfName.textContent = room.name + (room.color === "w" ? " (White)" : " (Black)");
        elements.selfAvatar.textContent = room.color === "w" ? "♙" : "♟";
        elements.opponentAvatar.textContent = room.color === "w" ? "♟" : "♙";
        elements.resign.classList.remove("hidden");
        flipped = room.color === "b";
        render();
        startPolling();
        return;
      }
    } catch {
      sessionStorage.removeItem("chess-room");
    }
    const code = new URLSearchParams(location.search).get("room");
    if (code) elements.roomCode.value = code.toUpperCase();
  }

  function startPolling() {
    clearInterval(pollTimer);
    pollRoom();
    pollTimer = setInterval(pollRoom, 1000);
  }

  async function pollRoom() {
    if (!room) return;
    try {
      const snapshot = await api("/api/rooms/" + encodeURIComponent(room.code) + "?token=" + encodeURIComponent(room.token));
      if (!room.snapshot || snapshot.version !== room.snapshot.version) {
        room.snapshot = snapshot;
        sessionStorage.setItem("chess-room", JSON.stringify(room));
        render();
      }
      elements.connectionText.textContent = "Connected to room";
    } catch (error) {
      elements.connectionText.textContent = "Reconnecting…";
      elements.connectionText.title = error.message;
    }
  }

  function getPlayer(color) {
    const players = room.snapshot.players;
    return color === "w" ? players.white : players.black;
  }

  function renderBoard() {
    const state = room.snapshot.state;
    const moves = room.snapshot.moves;
    const last = moves[moves.length - 1];
    const checkedColor = Chess.inCheck(state, state.turn) ? state.turn : null;
    const rows = Array.from({ length: 8 }, (_, index) => flipped ? 7 - index : index);
    const cols = Array.from({ length: 8 }, (_, index) => flipped ? 7 - index : index);
    const fragment = document.createDocumentFragment();
    elements.board.setAttribute("aria-label", room.color === state.turn ? "Your move" : "Chess board");

    for (const row of rows) {
      for (const col of cols) {
        const square = Chess.squareName(row, col);
        const piece = state.board[row][col];
        const button = document.createElement("button");
        button.type = "button";
        button.className = "square " + ((row + col) % 2 === 0 ? "light" : "dark");
        button.dataset.square = square;
        button.setAttribute("role", "gridcell");
        button.setAttribute("aria-label", square + (piece ? " " + pieceName(piece) : " empty"));
        button.draggable = Boolean(piece && piece[0] === room.color && state.turn === room.color &&
          room.snapshot.players.black && !room.snapshot.status.over && !room.snapshot.resignedBy);
        if (selected === square) button.classList.add("selected");
        if (last && (last.from === square || last.to === square)) button.classList.add("last-move");
        if (checkedColor && piece === checkedColor + "k") button.classList.add("in-check");
        const possible = legalForSelected.find((move) => move.to === square);
        if (possible) button.classList.add(state.board[row][col] || (pieceAtEnPassant(state, selected, square) ? "capture" : "") ? "legal-capture" : "legal-target");
        button.addEventListener("click", () => handleSquareClick(square));
        button.addEventListener("dragstart", (event) => startDrag(event, square));
        button.addEventListener("dragover", (event) => {
          if (!selected || !legalForSelected.some((move) => move.to === square)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          button.classList.add("drop-target");
        });
        button.addEventListener("dragleave", () => button.classList.remove("drop-target"));
        button.addEventListener("drop", (event) => {
          event.preventDefault();
          button.classList.remove("drop-target");
          const from = event.dataTransfer.getData("text/plain") || draggingFrom;
          const move = legalForSelected.find((candidate) => candidate.from === from && candidate.to === square);
          draggingFrom = null;
          if (move) {
            if (move.promotion) showPromotion(move);
            else submitMove(move, "q");
          } else {
            selected = null;
            legalForSelected = [];
            renderBoard();
          }
        });
        button.addEventListener("dragend", () => {
          button.classList.remove("dragging");
          if (draggingFrom !== null) {
            draggingFrom = null;
            selected = null;
            legalForSelected = [];
            renderBoard();
          }
        });
        if (button.draggable) button.style.cursor = "grab";

        if (piece) {
          const span = document.createElement("span");
          span.className = "piece " + (piece[0] === "w" ? "white" : "black");
          span.textContent = glyphs[piece];
          button.appendChild(span);
        }
        if ((!flipped && row === 7) || (flipped && row === 0)) {
          const coordinate = document.createElement("span");
          coordinate.className = "square-coordinate";
          coordinate.textContent = "abcdefgh"[col];
          button.appendChild(coordinate);
        }
        fragment.appendChild(button);
      }
    }
    elements.board.replaceChildren(fragment);
    const coordinateLabels = elements.board.parentElement.querySelectorAll(".coord-file");
    coordinateLabels.forEach((label, index) => {
      label.textContent = "abcdefgh"[flipped ? 7 - index : index];
    });
  }

  function pieceAtEnPassant(state, from, to) {
    const fromIndex = Chess.squareIndex(from);
    const toIndex = Chess.squareIndex(to);
    return fromIndex && toIndex && state.board[fromIndex[0]][fromIndex[1]] &&
      state.board[fromIndex[0]][fromIndex[1]][1] === "p" && state.enPassant === to;
  }

  function pieceName(piece) {
    const names = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
    return (piece[0] === "w" ? "white " : "black ") + names[piece[1]];
  }

  function renderMoves() {
    const moves = room.snapshot.moves;
    elements.moveCount.textContent = moves.length + (moves.length === 1 ? " move" : " moves");
    if (!moves.length) {
      elements.moveList.replaceChildren();
      const empty = document.createElement("li");
      empty.className = "empty-moves";
      empty.textContent = "Your moves will show up here.";
      elements.moveList.appendChild(empty);
      return;
    }
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < moves.length; i += 2) {
      const number = document.createElement("li");
      number.className = "move-number";
      number.textContent = String(i / 2 + 1) + ".";
      fragment.appendChild(number);
      for (let offset = 0; offset < 2; offset++) {
        const move = moves[i + offset];
        const cell = document.createElement("li");
        cell.className = "move-cell" + (i + offset === moves.length - 1 ? " latest" : "");
        if (move) cell.textContent = moveLabel(move);
        fragment.appendChild(cell);
      }
    }
    elements.moveList.replaceChildren(fragment);
    elements.moveList.scrollTop = elements.moveList.scrollHeight;
  }

  function moveLabel(move) {
    if (move.castle) return move.castle === "king" ? "O-O" : "O-O-O";
    const piece = move.piece[1] === "p" ? "" : move.piece[1].toUpperCase();
    const capture = move.captured ? "×" : "";
    const promotion = move.promotion ? "=" + move.promotion.toUpperCase() : "";
    return piece + move.from + capture + move.to + promotion;
  }

  function renderCaptures() {
    const ownCaptured = room.snapshot.captured[room.color];
    const opponentColor = room.color === "w" ? "b" : "w";
    const opponentCaptured = room.snapshot.captured[opponentColor];
    elements.selfCaptures.textContent = ownCaptured.slice().sort((a, b) => captureOrder.indexOf(a[1]) - captureOrder.indexOf(b[1])).map((piece) => glyphs[piece]).join("");
    elements.opponentCaptures.textContent = opponentCaptured.slice().sort((a, b) => captureOrder.indexOf(a[1]) - captureOrder.indexOf(b[1])).map((piece) => glyphs[piece]).join("");
  }

  function renderStatus() {
    const snapshot = room.snapshot;
    const opponentColor = room.color === "w" ? "b" : "w";
    const opponentName = getPlayer(opponentColor);
    elements.opponentName.textContent = opponentName || "Waiting for a friend…";
    const status = snapshot.status;
    const indicator = elements.gameStatus.parentElement;
    indicator.className = "turn-indicator";
    if (!opponentName) {
      elements.gameStatus.textContent = "Waiting for a friend…";
      elements.statusDetail.textContent = "Share the invite so your friend can join.";
      indicator.classList.add("waiting");
    } else if (snapshot.resignedBy) {
      const winner = snapshot.resignedBy === "w" ? "b" : "w";
      elements.gameStatus.textContent = winner === room.color ? "You win!" : "You resigned";
      elements.statusDetail.textContent = (snapshot.resignedBy === "w" ? snapshot.players.white : snapshot.players.black) + " resigned.";
      indicator.classList.add("game-over");
    } else if (status.over) {
      const won = status.result === room.color;
      elements.gameStatus.textContent = status.result === "draw" ? "Game drawn" : won ? "You win!" : "You lose";
      elements.statusDetail.textContent = status.reason + (status.result === "draw" ? "." : " — " + (status.result === "w" ? snapshot.players.white : snapshot.players.black) + " wins.");
      indicator.classList.add("game-over");
    } else if (status.check) {
      elements.gameStatus.textContent = snapshot.state.turn === room.color ? "You're in check" : "Opponent in check";
      elements.statusDetail.textContent = snapshot.state.turn === room.color ? "Find a way to protect your king." : "Your move has put the king in check.";
      indicator.classList.add(snapshot.state.turn === room.color ? "my-turn" : "their-turn");
    } else {
      const myTurn = snapshot.state.turn === room.color;
      elements.gameStatus.textContent = myTurn ? "Your turn" : "Opponent's turn";
      elements.statusDetail.textContent = myTurn ? "Choose a piece to make your move." : "Waiting for your friend to move.";
      indicator.classList.add(myTurn ? "my-turn" : "their-turn");
    }
    const balance = Chess.material(snapshot.state).difference;
    const orientedBalance = room.color === "w" ? balance : -balance;
    elements.materialScore.textContent = orientedBalance === 0 ? "Even" : orientedBalance > 0 ? "+" + orientedBalance + " for you" : Math.abs(orientedBalance) + " for opponent";
    elements.resign.disabled = !opponentName || status.over || Boolean(snapshot.resignedBy);
    elements.resign.classList.toggle("hidden", !opponentName || status.over || Boolean(snapshot.resignedBy));
  }

  function render() {
    if (!room || !room.snapshot) return;
    renderBoard();
    renderMoves();
    renderCaptures();
    renderStatus();
  }

  function startDrag(event, square) {
    if (!room || busy || room.snapshot.state.turn !== room.color || room.snapshot.status.over || room.snapshot.resignedBy) {
      event.preventDefault();
      return;
    }
    const [row, col] = Chess.squareIndex(square);
    const piece = room.snapshot.state.board[row][col];
    if (!piece || piece[0] !== room.color || !room.snapshot.players.black) {
      event.preventDefault();
      return;
    }
    draggingFrom = square;
    selected = square;
    legalForSelected = Chess.legalMoves(room.snapshot.state, square);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", square);
    const pieceElement = event.currentTarget.querySelector(".piece");
    if (pieceElement) {
      const bounds = pieceElement.getBoundingClientRect();
      event.dataTransfer.setDragImage(pieceElement, bounds.width / 2, bounds.height / 2);
    }
    event.currentTarget.classList.add("dragging", "selected");
    updateHighlights();
  }

  function updateHighlights() {
    elements.board.querySelectorAll(".square").forEach((button) => {
      const square = button.dataset.square;
      const piece = room.snapshot.state.board[Chess.squareIndex(square)[0]][Chess.squareIndex(square)[1]];
      const move = legalForSelected.find((candidate) => candidate.to === square);
      button.classList.toggle("selected", square === selected);
      button.classList.toggle("legal-target", Boolean(move && !piece && !pieceAtEnPassant(room.snapshot.state, selected, square)));
      button.classList.toggle("legal-capture", Boolean(move && (piece || pieceAtEnPassant(room.snapshot.state, selected, square))));
    });
  }

  async function handleSquareClick(square) {
    if (!room || busy || room.snapshot.state.turn !== room.color || room.snapshot.status.over || room.snapshot.resignedBy || !room.snapshot.players.black) return;
    const piece = room.snapshot.state.board[Chess.squareIndex(square)[0]][Chess.squareIndex(square)[1]];
    const destination = selected && legalForSelected.find((move) => move.to === square);
    if (destination) {
      if (destination.promotion) return showPromotion(destination);
      return submitMove(destination, "q");
    }
    if (piece && piece[0] === room.color) {
      selected = square;
      legalForSelected = Chess.legalMoves(room.snapshot.state, square);
    } else {
      selected = null;
      legalForSelected = [];
    }
    renderBoard();
  }

  function showPromotion(move) {
    const pieces = ["q", "r", "b", "n"];
    elements.promotionOptions.replaceChildren();
    pieces.forEach((type) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "promotion-choice";
      button.setAttribute("aria-label", "Promote to " + ({ q: "queen", r: "rook", b: "bishop", n: "knight" })[type]);
      button.textContent = glyphs[room.color + type];
      button.addEventListener("click", () => {
        elements.promotionOverlay.classList.add("hidden");
        submitMove(move, type);
      });
      elements.promotionOptions.appendChild(button);
    });
    elements.promotionOverlay.classList.remove("hidden");
  }

  async function submitMove(move, promoteTo) {
    setMoveBusy(true);
    try {
      const snapshot = await api("/api/rooms/" + encodeURIComponent(room.code) + "/move", {
        token: room.token,
        from: move.from,
        to: move.to,
        promoteTo
      });
      room.snapshot = snapshot;
      sessionStorage.setItem("chess-room", JSON.stringify(room));
      selected = null;
      legalForSelected = [];
      render();
    } catch (error) {
      selected = null;
      legalForSelected = [];
      render();
      showToast(error.message);
      pollRoom();
    } finally {
      setMoveBusy(false);
    }
  }

  function setMoveBusy(value) {
    busy = value;
    elements.board.classList.toggle("board-busy", value);
  }

  async function copyInvite() {
    const host = room.addresses && room.addresses.length ? room.addresses[0] : location.hostname;
    const invite = "http://" + host + ":" + location.port + "/?room=" + encodeURIComponent(room.code);
    try {
      await navigator.clipboard.writeText(invite);
      showToast("Invite link copied. Your friend can open it on the same Wi-Fi.");
    } catch {
      showToast("Room code: " + room.code + " — share " + invite + " with your friend.");
    }
  }

  async function resign() {
    if (!room || !window.confirm("Resign this game? Your friend will win.")) return;
    try {
      room.snapshot = await api("/api/rooms/" + encodeURIComponent(room.code) + "/resign", { token: room.token });
      render();
    } catch (error) {
      showToast(error.message);
    }
  }

  function leaveRoom() {
    clearInterval(pollTimer);
    pollTimer = null;
    room = null;
    sessionStorage.removeItem("chess-room");
    elements.game.classList.add("hidden");
    elements.lobby.classList.remove("hidden");
    elements.connectionText.textContent = "Ready to play";
    history.replaceState(null, "", "/");
  }

  elements.createRoom.addEventListener("click", createRoom);
  elements.joinRoom.addEventListener("click", joinRoom);
  elements.roomCode.addEventListener("input", () => {
    elements.roomCode.value = elements.roomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
  });
  elements.playerName.addEventListener("keydown", (event) => {
    if (event.key === "Enter") createRoom();
  });
  elements.roomCode.addEventListener("keydown", (event) => {
    if (event.key === "Enter") joinRoom();
  });
  elements.copyInvite.addEventListener("click", copyInvite);
  elements.leaveRoom.addEventListener("click", leaveRoom);
  elements.resign.addEventListener("click", resign);
  elements.promotionOverlay.addEventListener("click", (event) => {
    if (event.target === elements.promotionOverlay) elements.promotionOverlay.classList.add("hidden");
  });
  restoreRoom();
})();
