/** Per-board master Play order. Separate from savedMasterPresets bodies. */

export const PLAY_ORDER_KEY = "savedMasterPlayOrder";
export const PLAY_ORDER_VERSION = 1;

function emptyDoc() {
  return { v: PLAY_ORDER_VERSION, boards: {} };
}

export function readPlayOrderDoc() {
  if (typeof localStorage === "undefined") return emptyDoc();
  try {
    const raw = localStorage.getItem(PLAY_ORDER_KEY);
    if (!raw) return emptyDoc();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return emptyDoc();
    if (parsed.v !== PLAY_ORDER_VERSION || !parsed.boards || typeof parsed.boards !== "object") {
      return emptyDoc();
    }
    return { v: PLAY_ORDER_VERSION, boards: { ...parsed.boards } };
  } catch {
    return emptyDoc();
  }
}

export function writePlayOrderDoc(doc) {
  if (typeof localStorage === "undefined") return false;
  try {
    localStorage.setItem(
      PLAY_ORDER_KEY,
      JSON.stringify({ v: PLAY_ORDER_VERSION, boards: doc.boards || {} })
    );
    return true;
  } catch (error) {
    console.error("Failed to save master play order:", error);
    return false;
  }
}

export function getBoardPlayOrder(board) {
  if (!board) return [];
  const doc = readPlayOrderDoc();
  const list = doc.boards[board];
  return Array.isArray(list) ? list.slice() : [];
}

export function setBoardPlayOrder(board, names) {
  if (!board) return false;
  const doc = readPlayOrderDoc();
  doc.boards[board] = Array.isArray(names) ? names.slice() : [];
  return writePlayOrderDoc(doc);
}

/** Append name if missing. Returns the board list after the change. */
export function addToBoardPlayOrder(board, name) {
  const list = getBoardPlayOrder(board);
  if (!name || list.includes(name)) return list;
  list.push(name);
  setBoardPlayOrder(board, list);
  return list;
}

export function removeFromBoardPlayOrder(board, name) {
  const list = getBoardPlayOrder(board).filter((n) => n !== name);
  setBoardPlayOrder(board, list);
  return list;
}

/** Drop names that are not in `allowed` (Set or array). Keeps relative order. */
export function pruneBoardPlayOrder(board, allowed) {
  const allow = allowed instanceof Set ? allowed : new Set(allowed || []);
  const list = getBoardPlayOrder(board).filter((n) => allow.has(n));
  setBoardPlayOrder(board, list);
  return list;
}
