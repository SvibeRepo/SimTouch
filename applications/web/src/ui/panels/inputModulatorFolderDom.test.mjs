/**
 * Mic and Pulse Target are moved into .target-sel-row so Select can sit beside it.
 * lil-gui destroy() then calls $children.removeChild(controller.domElement)
 * and throws, which aborted Remove before modulatorFolders was spliced.
 *
 * Run: node --test src/ui/panels/inputModulatorFolderDom.test.mjs
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  destroyInputModulatorFolder,
  restoreEnvelopeHitRow,
  restoreTargetSelRow,
} from "./inputModulatorFolderDom.js";

class FakeEl {
  constructor(className = "") {
    this.className = className;
    this.classList = {
      contains: (name) => this.className.split(/\s+/).includes(name),
    };
    this.children = [];
    this.parentElement = null;
  }

  appendChild(node) {
    if (node.parentElement) node.parentElement.removeChild(node);
    node.parentElement = this;
    this.children.push(node);
    return node;
  }

  insertBefore(node, ref) {
    if (node.parentElement) node.parentElement.removeChild(node);
    const index = this.children.indexOf(ref);
    node.parentElement = this;
    if (index < 0) this.children.push(node);
    else this.children.splice(index, 0, node);
    return node;
  }

  removeChild(node) {
    const index = this.children.indexOf(node);
    if (index < 0) {
      const err = new Error(
        "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node."
      );
      err.name = "NotFoundError";
      throw err;
    }
    this.children.splice(index, 1);
    node.parentElement = null;
    return node;
  }

  remove() {
    if (this.parentElement) this.parentElement.removeChild(this);
  }

  querySelector(sel) {
    const want = sel.replace(/^\./, "");
    const walk = (el) => {
      for (const child of el.children) {
        if (child.classList.contains(want)) return child;
        const nested = walk(child);
        if (nested) return nested;
      }
      return null;
    };
    return walk(this);
  }

  querySelectorAll(sel) {
    const want = sel.replace(/^\./, "");
    const found = [];
    const walk = (el) => {
      for (const child of el.children) {
        if (child.classList.contains(want)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }
}

function buildMovedTargetFolder() {
  const folderEl = new FakeEl("lil-gui");
  const children = new FakeEl("children");
  folderEl.appendChild(children);

  const band = new FakeEl("controller");
  const target = new FakeEl("controller option");
  const sensitivity = new FakeEl("controller");
  children.appendChild(band);
  children.appendChild(target);
  children.appendChild(sensitivity);

  const row = new FakeEl("target-sel-row");
  children.insertBefore(row, target);
  row.appendChild(target);
  row.appendChild(new FakeEl("target-selection-button"));

  return {
    folderEl,
    children,
    target,
    row,
    sensitivity,
    controllers: [band, target, sensitivity],
  };
}

function destroyLikeLilGui(children, controllers) {
  // lil-gui Controller.destroy uses the controller object, not the current DOM parent.
  for (const controller of controllers) children.removeChild(controller);
}

test("lil-gui destroy cannot remove a Target control that was moved into .target-sel-row", () => {
  const { children, target } = buildMovedTargetFolder();
  assert.throws(() => children.removeChild(target), { name: "NotFoundError" });
});

test("restoreTargetSelRow puts Target back under .children so destroy can remove it", () => {
  const { folderEl, children, target, row } = buildMovedTargetFolder();
  restoreTargetSelRow({ domElement: folderEl });
  assert.equal(target.parentElement, children);
  assert.equal(row.parentElement, null);
  children.removeChild(target);
  assert.equal(target.parentElement, null);
});

function buildMovedEnvelopeFolder() {
  const folderEl = new FakeEl("lil-gui");
  const children = new FakeEl("children");
  folderEl.appendChild(children);

  const envelope = new FakeEl("controller option");
  const step = new FakeEl("controller option");
  const hit = new FakeEl("controller option");
  const attack = new FakeEl("controller");
  children.appendChild(envelope);
  children.appendChild(step);
  children.appendChild(hit);
  children.appendChild(attack);

  const row = new FakeEl("envelope-hit-row");
  children.insertBefore(row, attack);
  row.appendChild(envelope);
  row.appendChild(step);
  row.appendChild(hit);

  return {
    folderEl,
    children,
    envelope,
    step,
    hit,
    row,
    attack,
    controllers: [envelope, step, hit, attack],
  };
}

test("restoreEnvelopeHitRow puts Envelope, Step, and Hit back under .children", () => {
  const { folderEl, children, envelope, step, hit, row } = buildMovedEnvelopeFolder();
  restoreEnvelopeHitRow({ domElement: folderEl });
  assert.equal(envelope.parentElement, children);
  assert.equal(step.parentElement, children);
  assert.equal(hit.parentElement, children);
  assert.equal(row.parentElement, null);
});

test("destroyInputModulatorFolder restores the Target row before folder.destroy", () => {
  const { folderEl, children, controllers } = buildMovedTargetFolder();
  let destroyed = false;
  destroyInputModulatorFolder({
    domElement: folderEl,
    destroy() {
      destroyLikeLilGui(children, controllers);
      destroyed = true;
    },
  });
  assert.equal(destroyed, true);
});
