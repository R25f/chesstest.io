# Chess Club

A lightweight two-player chess game for a local network. The browser handles the board and chess rules; the included Node.js server creates rooms and syncs moves between players.

## Run it

1. Install Node.js if it is not already installed.
2. In this folder, run `node server.js`.
3. Open `http://localhost:3000` on the computer running the server.
4. Create a room and use **Copy invite** to share the link with your friend. If the link does not open, both players can visit the LAN address printed by the server and enter the room code.

Both computers need to be on the same Wi-Fi or local network. If Windows Firewall asks, allow Node.js on private networks. Rooms are stored in memory and disappear when the server stops.

The game supports legal moves, castling, en passant, promotion, checkmate, stalemate, resignation, move history, captured pieces, and material balance.
