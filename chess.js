(function (root) {
  const files = "abcdefgh";
  const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  function initialState() {
    return {
      board: [
        ["br", "bn", "bb", "bq", "bk", "bb", "bn", "br"],
        Array(8).fill("bp"),
        Array(8).fill(null),
        Array(8).fill(null),
        Array(8).fill(null),
        Array(8).fill(null),
        Array(8).fill("wp"),
        ["wr", "wn", "wb", "wq", "wk", "wb", "wn", "wr"]
      ],
      turn: "w",
      castling: "KQkq",
      enPassant: null,
      halfmove: 0,
      fullmove: 1
    };
  }

  function cloneState(state) {
    return {
      board: state.board.map((row) => row.slice()),
      turn: state.turn,
      castling: state.castling,
      enPassant: state.enPassant,
      halfmove: state.halfmove,
      fullmove: state.fullmove
    };
  }

  function squareName(row, col) {
    return files[col] + (8 - row);
  }

  function squareIndex(square) {
    if (!/^[a-h][1-8]$/.test(square || "")) return null;
    return [8 - Number(square[1]), files.indexOf(square[0])];
  }

  function inside(row, col) {
    return row >= 0 && row < 8 && col >= 0 && col < 8;
  }

  function isAttacked(state, row, col, byColor) {
    const board = state.board;
    const pawnRow = row + (byColor === "w" ? 1 : -1);
    for (const dc of [-1, 1]) {
      if (inside(pawnRow, col + dc) && board[pawnRow][col + dc] === byColor + "p") return true;
    }

    for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
      const r = row + dr;
      const c = col + dc;
      if (inside(r, c) && board[r][c] === byColor + "n") return true;
    }

    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const r = row + dr;
        const c = col + dc;
        if (inside(r, c) && board[r][c] === byColor + "k") return true;
      }
    }

    const directions = [
      [-1, 0], [1, 0], [0, -1], [0, 1],
      [-1, -1], [-1, 1], [1, -1], [1, 1]
    ];
    for (let i = 0; i < directions.length; i++) {
      const [dr, dc] = directions[i];
      let r = row + dr;
      let c = col + dc;
      let distance = 1;
      while (inside(r, c)) {
        const piece = board[r][c];
        if (piece) {
          if (piece[0] === byColor) {
            const type = piece[1];
            if (type === "q" || (i < 4 && type === "r") || (i >= 4 && type === "b") || (distance === 1 && type === "k")) return true;
          }
          break;
        }
        r += dr;
        c += dc;
        distance++;
      }
    }
    return false;
  }

  function inCheck(state, color) {
    let king = null;
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        if (state.board[row][col] === color + "k") king = [row, col];
      }
    }
    return king ? isAttacked(state, king[0], king[1], color === "w" ? "b" : "w") : true;
  }

  function pseudoMoves(state, row, col) {
    const board = state.board;
    const piece = board[row][col];
    if (!piece) return [];
    const color = piece[0];
    const type = piece[1];
    const moves = [];
    const add = (r, c, extra) => {
      if (!inside(r, c)) return false;
      const target = board[r][c];
      if (target && (target[0] === color || target[1] === "k")) return false;
      moves.push(Object.assign({ from: squareName(row, col), to: squareName(r, c) }, extra || {}));
      return !target;
    };

    if (type === "p") {
      const step = color === "w" ? -1 : 1;
      const startRow = color === "w" ? 6 : 1;
      const promotionRow = color === "w" ? 0 : 7;
      const forward = row + step;
      if (inside(forward, col) && !board[forward][col]) {
        moves.push({ from: squareName(row, col), to: squareName(forward, col), promotion: forward === promotionRow });
        const twice = row + step * 2;
        if (row === startRow && !board[twice][col]) moves.push({ from: squareName(row, col), to: squareName(twice, col) });
      }
      for (const dc of [-1, 1]) {
        const r = row + step;
        const c = col + dc;
        if (!inside(r, c)) continue;
        if ((board[r][c] && board[r][c][0] !== color && board[r][c][1] !== "k") || squareName(r, c) === state.enPassant) {
          moves.push({ from: squareName(row, col), to: squareName(r, c), promotion: r === promotionRow });
        }
      }
    } else if (type === "n") {
      for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) add(row + dr, col + dc);
    } else if (type === "b" || type === "r" || type === "q") {
      const dirs = [];
      if (type !== "b") dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      if (type !== "r") dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      for (const [dr, dc] of dirs) {
        let r = row + dr;
        let c = col + dc;
        while (inside(r, c)) {
          if (board[r][c]) {
            if (board[r][c][0] !== color && board[r][c][1] !== "k") add(r, c);
            break;
          }
          add(r, c);
          r += dr;
          c += dc;
        }
      }
    } else if (type === "k") {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr || dc) add(row + dr, col + dc);
        }
      }
      const home = color === "w" ? 7 : 0;
      const enemy = color === "w" ? "b" : "w";
      if (row === home && col === 4 && !inCheck(state, color)) {
        const kingSide = color === "w" ? "K" : "k";
        const queenSide = color === "w" ? "Q" : "q";
        if (state.castling.includes(kingSide) && !board[home][5] && !board[home][6] &&
            board[home][7] === color + "r" &&
            !isAttacked(state, home, 5, enemy) && !isAttacked(state, home, 6, enemy)) {
          moves.push({ from: squareName(home, 4), to: squareName(home, 6), castle: "king" });
        }
        if (state.castling.includes(queenSide) && !board[home][1] && !board[home][2] && !board[home][3] &&
            board[home][0] === color + "r" &&
            !isAttacked(state, home, 3, enemy) && !isAttacked(state, home, 2, enemy)) {
          moves.push({ from: squareName(home, 4), to: squareName(home, 2), castle: "queen" });
        }
      }
    }
    return moves;
  }

  function applyMove(state, move) {
    const next = cloneState(state);
    const [fromRow, fromCol] = squareIndex(move.from);
    const [toRow, toCol] = squareIndex(move.to);
    const piece = next.board[fromRow][fromCol];
    let captured = next.board[toRow][toCol];
    next.board[fromRow][fromCol] = null;
    if (piece[1] === "p" && move.to === state.enPassant && fromCol !== toCol) {
      captured = next.board[fromRow][toCol];
      next.board[fromRow][toCol] = null;
    }
    next.board[toRow][toCol] = move.promotion ? piece[0] + (move.promoteTo || "q") : piece;

    if (move.castle) {
      const rookFrom = move.castle === "king" ? 7 : 0;
      const rookTo = move.castle === "king" ? 5 : 3;
      next.board[fromRow][rookTo] = next.board[fromRow][rookFrom];
      next.board[fromRow][rookFrom] = null;
    }

    let rights = next.castling;
    if (piece === "wk") rights = rights.replace(/[KQ]/g, "");
    if (piece === "bk") rights = rights.replace(/[kq]/g, "");
    const rookRights = { a1: "Q", h1: "K", a8: "q", h8: "k" };
    if (piece === "wr" && rookRights[move.from]) rights = rights.replace(rookRights[move.from], "");
    if (piece === "br" && rookRights[move.from]) rights = rights.replace(rookRights[move.from], "");
    if (captured === "wr" && rookRights[move.to]) rights = rights.replace(rookRights[move.to], "");
    if (captured === "br" && rookRights[move.to]) rights = rights.replace(rookRights[move.to], "");
    next.castling = rights || "-";

    next.enPassant = piece[1] === "p" && Math.abs(toRow - fromRow) === 2
      ? squareName((fromRow + toRow) / 2, fromCol)
      : null;
    next.halfmove = piece[1] === "p" || captured ? 0 : state.halfmove + 1;
    if (state.turn === "b") next.fullmove++;
    next.turn = state.turn === "w" ? "b" : "w";
    return { state: next, captured };
  }

  function legalMoves(state, from) {
    const selected = from ? squareIndex(from) : null;
    const all = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const piece = state.board[row][col];
        if (!piece || piece[0] !== state.turn || (selected && (selected[0] !== row || selected[1] !== col))) continue;
        for (const move of pseudoMoves(state, row, col)) {
          const result = applyMove(state, move).state;
          if (!inCheck(result, state.turn)) all.push(move);
        }
      }
    }
    return all;
  }

  function material(state) {
    let white = 0;
    let black = 0;
    for (const row of state.board) {
      for (const piece of row) {
        if (!piece) continue;
        if (piece[0] === "w") white += values[piece[1]];
        else black += values[piece[1]];
      }
    }
    return { white, black, difference: white - black };
  }

  function gameStatus(state) {
    const moves = legalMoves(state);
    if (!moves.length) {
      if (inCheck(state, state.turn)) return { over: true, result: state.turn === "w" ? "b" : "w", reason: "Checkmate" };
      return { over: true, result: "draw", reason: "Draw by stalemate" };
    }
    if (state.halfmove >= 100) return { over: true, result: "draw", reason: "Draw by the 50-move rule" };
    const pieces = state.board.flat().filter(Boolean);
    const nonKings = pieces.filter((piece) => piece[1] !== "k");
    if (nonKings.length === 0 || (nonKings.length === 1 && ["b", "n"].includes(nonKings[0][1]))) {
      return { over: true, result: "draw", reason: "Draw by insufficient material" };
    }
    return { over: false, check: inCheck(state, state.turn) };
  }

  const api = { initialState, cloneState, squareName, squareIndex, legalMoves, applyMove, inCheck, material, gameStatus };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Chess = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
