/** Hello name → master board folder. Unknown names return null. */
export const DEFAULT_BOARD = "lab";

const HELLO_TO_BOARD = Object.freeze({
  "3.4C": "3.4c",
  "1.85B": "1.85B",
  tRGB: "tRGB",
});

/** Board folder slug: letters (any case), digits, dot, hyphen, underscore; no `..`. */
export const BOARD_FOLDER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export function isBoardFolderName(name) {
  return typeof name === "string" && BOARD_FOLDER_NAME.test(name) && !name.includes("..");
}

export function helloNameToBoard(helloName) {
  if (typeof helloName !== "string" || !helloName) return null;
  if (HELLO_TO_BOARD[helloName]) return HELLO_TO_BOARD[helloName];
  // Handshake name is the folder when it is already a valid slug (1.85B, tRGB, …).
  if (isBoardFolderName(helloName)) return helloName;
  return null;
}

/** Exact folder first, then case-insensitive match against the store list. */
export function matchBoardFolder(wanted, boards) {
  if (typeof wanted !== "string" || !wanted || !Array.isArray(boards)) return null;
  if (boards.includes(wanted)) return wanted;
  const lower = wanted.toLowerCase();
  return boards.find((name) => typeof name === "string" && name.toLowerCase() === lower) || null;
}

export function pickDefaultBoard(boards) {
  if (!Array.isArray(boards) || boards.length === 0) return DEFAULT_BOARD;
  if (boards.includes(DEFAULT_BOARD)) return DEFAULT_BOARD;
  return boards[0];
}
