'use strict';
// Off-screen character buffer: draw into it, then output ANSI or plain text.
const { E } = require('./util');

class Screen {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.ch = new Array(w * h).fill(' ');
    this.st = new Array(w * h).fill('');
  }
  put(x, y, text, style = '') {
    if (y < 0 || y >= this.h) return;
    text = String(text);
    for (let i = 0; i < text.length; i++) {
      const xx = x + i;
      if (xx < 0 || xx >= this.w) continue;
      this.ch[y * this.w + xx] = text[i];
      this.st[y * this.w + xx] = style;
    }
  }
  hline(x, y, w, c, style) { this.put(x, y, c.repeat(Math.max(0, w)), style); }
  toAnsi() {
    let out = '';
    for (let y = 0; y < this.h; y++) {
      out += `${E}${y + 1};1H`;
      let cur = null;
      // The bottom-right cell is never written: some consoles scroll the screen up when it is.
      for (let x = 0; x < (y === this.h - 1 ? this.w - 1 : this.w); x++) {
        const i = y * this.w + x;
        if (this.st[i] !== cur) { cur = this.st[i]; out += E + '0m' + cur; }
        out += this.ch[i];
      }
    }
    return out + E + '0m';
  }
  toPlain() {
    const rows = [];
    for (let y = 0; y < this.h; y++) rows.push(this.ch.slice(y * this.w, (y + 1) * this.w).join('').replace(/\s+$/, ''));
    return rows.join('\n');
  }
}

module.exports = { Screen };
