// window.prompt is suppressed in the lab browser (returns ""), so Save never ran.
/**
 * @param {string} message
 * @param {string} [defaultValue]
 * @param {{ boards?: string[]|null, selectedBoard?: string|null }} [options]
 * @returns {Promise<string|null|{ name: string, board: string }>}
 *   With `boards`, resolves `{ name, board }` or null. Otherwise the trimmed name or null.
 */
export function askPresetName(message, defaultValue = "", options = {}) {
  const boards = Array.isArray(options.boards) ? options.boards.filter(Boolean) : null;
  const withBoard = boards && boards.length > 0;

  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "preset-overlay";

    const dialog = document.createElement("div");
    dialog.className = "preset-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");

    const label = document.createElement("label");
    label.className = "preset-dialog-label";
    label.textContent = message;

    const input = document.createElement("input");
    input.className = "preset-input";
    input.type = "text";
    input.value = defaultValue || "";
    input.autocomplete = "off";

    let boardSelect = null;
    if (withBoard) {
      const boardLabel = document.createElement("label");
      boardLabel.className = "preset-dialog-label";
      boardLabel.textContent = "Folder";

      boardSelect = document.createElement("select");
      boardSelect.className = "preset-input preset-dialog-select";
      for (const board of boards) {
        const option = document.createElement("option");
        option.value = board;
        option.textContent = board;
        boardSelect.appendChild(option);
      }
      const selected =
        options.selectedBoard && boards.includes(options.selectedBoard)
          ? options.selectedBoard
          : boards[0];
      boardSelect.value = selected;

      dialog.append(label, input, boardLabel, boardSelect);
    } else {
      dialog.append(label, input);
    }

    const buttons = document.createElement("div");
    buttons.className = "preset-buttons";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";

    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Save";

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      resolve(value);
    };

    const submit = () => {
      const name = input.value.trim();
      if (!name) return;
      if (withBoard) {
        finish({ name, board: boardSelect.value });
      } else {
        finish(name);
      }
    };

    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(null);
      } else if (event.key === "Enter") {
        event.preventDefault();
        submit();
      }
    };

    cancel.addEventListener("click", () => finish(null));
    save.addEventListener("click", submit);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(null);
    });

    buttons.append(cancel, save);
    dialog.append(buttons);
    overlay.append(dialog);
    document.body.append(overlay);
    document.addEventListener("keydown", onKey);
    input.focus();
    input.select();
  });
}
