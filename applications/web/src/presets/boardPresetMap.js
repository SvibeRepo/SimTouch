/** Hello name → master board folder. Unknown names return null. */
export const DEFAULT_BOARD = "lab";

const HELLO_TO_BOARD = Object.freeze({
  "3.4C": "3.4c",
});

/** Board folder slug: letters (any case), digits, dot, hyphen, underscore; no `..`. */
export const BOARD_FOLDER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export function isBoardFolderName(name) {
  return typeof name === "string" && BOARD_FOLDER_NAME.test(name) && !name.includes("..");
}

export function helloNameToBoard(helloName) {
  if (typeof helloName !== "string" || !helloName) return null;
  return HELLO_TO_BOARD[helloName] || null;
}

export function pickDefaultBoard(boards) {
  if (!Array.isArray(boards) || boards.length === 0) return DEFAULT_BOARD;
  if (boards.includes(DEFAULT_BOARD)) return DEFAULT_BOARD;
  return boards[0];
}
