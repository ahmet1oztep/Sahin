"use strict";
// DIP coordinates: Electron handles monitor scale; never size the view in physical pixels.
const BAR_HEIGHT = 48;

function initialBounds(workArea) {
  const width = Math.min(1440, Math.max(1, Math.floor(workArea.width * 0.92)));
  const height = Math.min(960, Math.max(1, Math.floor(workArea.height * 0.92)));
  return {
    x: workArea.x + Math.floor((workArea.width - width) / 2),
    y: workArea.y + Math.floor((workArea.height - height) / 2),
    width, height
  };
}

function workspaceBounds(width, height) {
  const y = Math.min(BAR_HEIGHT, Math.max(0, height - 1));
  return { x: 0, y, width: Math.max(1, width), height: Math.max(1, height - y) };
}

module.exports = { BAR_HEIGHT, initialBounds, workspaceBounds };
