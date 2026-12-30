/* 五子棋游戏逻辑与界面渲染 */
(() => {
  'use strict';

  const SIZE = GomokuAI.SIZE; // 15
  const EMPTY = 0, BLACK = 1, WHITE = 2;
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

  const BOARD_PX = 620, MARGIN = 30, GAP = 40;
  const COLORS = { 1: '黑棋', 2: '白棋' };

  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  const statusEl = document.getElementById('status');
  const difficultyEl = document.getElementById('difficulty');
  const firstPlayerEl = document.getElementById('firstPlayer');
  const newGameBtn = document.getElementById('newGame');
  const undoBtn = document.getElementById('undo');

  let board = new Uint8Array(SIZE * SIZE);
  let humanColor = BLACK;
  let current = BLACK;
  let gameOver = false;
  let winLine = null;
  let history = [];
  let aiTimer = null;
  let aiThinking = false;
  let hover = null;

  function setupCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = BOARD_PX * dpr;
    canvas.height = BOARD_PX * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const toPx = n => MARGIN + n * GAP;

  function drawBoard() {
    // 木纹底色
    const bg = ctx.createLinearGradient(0, 0, BOARD_PX, BOARD_PX);
    bg.addColorStop(0, '#e9c48f');
    bg.addColorStop(0.5, '#e0b57b');
    bg.addColorStop(1, '#d8a968');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);

    // 网格
    const end = MARGIN + (SIZE - 1) * GAP;
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < SIZE; i++) {
      ctx.moveTo(toPx(i), MARGIN);
      ctx.lineTo(toPx(i), end);
      ctx.moveTo(MARGIN, toPx(i));
      ctx.lineTo(end, toPx(i));
    }
    ctx.stroke();

    // 外框加粗
    ctx.lineWidth = 2.5;
    ctx.strokeRect(MARGIN, MARGIN, end - MARGIN, end - MARGIN);

    // 星位
    ctx.fillStyle = '#8a5a2b';
    for (const [sx, sy] of [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]]) {
      ctx.beginPath();
      ctx.arc(toPx(sx), toPx(sy), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawStone(x, y, color, alpha = 1) {
    const cx = toPx(x), cy = toPx(y);
    const r = GAP * 0.44;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    if (color === BLACK) {
      g.addColorStop(0, '#6b6b6b');
      g.addColorStop(1, '#050505');
    } else {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#c9c9c9');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (color === WHITE) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function render() {
    drawBoard();
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const v = board[y * SIZE + x];
        if (v !== EMPTY) drawStone(x, y, v);
      }
    }
    // 最后一手标记
    if (history.length) {
      const last = history[history.length - 1];
      ctx.fillStyle = '#e5484d';
      ctx.beginPath();
      ctx.arc(toPx(last.x), toPx(last.y), 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // 获胜连线
    if (winLine && winLine.length) {
      const a = winLine[0], b = winLine[winLine.length - 1];
      ctx.save();
      ctx.strokeStyle = 'rgba(229, 72, 77, 0.85)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(229, 72, 77, 0.6)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(toPx(a.x), toPx(a.y));
      ctx.lineTo(toPx(b.x), toPx(b.y));
      ctx.stroke();
      ctx.restore();
    }
    // 悬停预览
    if (hover && !gameOver && !aiThinking && current === humanColor
      && board[hover.y * SIZE + hover.x] === EMPTY) {
      drawStone(hover.x, hover.y, humanColor, 0.35);
    }
    undoBtn.disabled = history.length === 0;
  }

  function setStatus(text, tone) {
    statusEl.textContent = text;
    statusEl.classList.toggle('win', tone === 'win');
    statusEl.classList.toggle('lose', tone === 'lose');
  }

  function updateStatus() {
    if (aiThinking) { setStatus('AI 思考中…'); return; }
    if (current === humanColor) setStatus(`轮到你落子（${COLORS[current]}）`);
    else setStatus(`等待 AI 落子（${COLORS[current]}）`);
  }

  // 返回以 (x,y) 结尾的五连（或更长）连线坐标，未连成返回 null
  function getWinLine(x, y, color) {
    for (const [dx, dy] of DIRS) {
      const cells = [{ x, y }];
      for (const sign of [1, -1]) {
        let nx = x + dx * sign, ny = y + dy * sign;
        while (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && board[ny * SIZE + nx] === color) {
          if (sign === 1) cells.push({ x: nx, y: ny });
          else cells.unshift({ x: nx, y: ny });
          nx += dx * sign;
          ny += dy * sign;
        }
      }
      if (cells.length >= 5) return cells;
    }
    return null;
  }

  function scheduleAI() {
    aiThinking = true;
    updateStatus();
    aiTimer = setTimeout(() => {
      const level = Number(difficultyEl.value);
      const move = GomokuAI.getMove(board.slice(), current, level);
      aiThinking = false;
      if (!move) { gameOver = true; setStatus('平局', 'win'); return; }
      play(move.x, move.y);
    }, 300);
  }

  function play(x, y) {
    board[y * SIZE + x] = current;
    history.push({ x, y, color: current });
    hover = null;

    const line = getWinLine(x, y, current);
    if (line) {
      gameOver = true;
      winLine = line;
      render();
      if (current === humanColor) setStatus('恭喜，你赢了！', 'win');
      else setStatus('AI 获胜，再接再厉！', 'lose');
      return;
    }
    if (history.length === SIZE * SIZE) {
      gameOver = true;
      render();
      setStatus('棋盘已下满，平局', 'win');
      return;
    }
    current = 3 - current;
    render();
    updateStatus();
    if (current !== humanColor) scheduleAI();
  }

  function eventPos(e) {
    const rect = canvas.getBoundingClientRect();
    const scale = BOARD_PX / rect.width;
    const px = (e.clientX - rect.left) * scale;
    const py = (e.clientY - rect.top) * scale;
    const x = Math.round((px - MARGIN) / GAP);
    const y = Math.round((py - MARGIN) / GAP);
    if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return null;
    // 距离交叉点太远不响应
    if (Math.abs(px - toPx(x)) > GAP * 0.45 || Math.abs(py - toPx(y)) > GAP * 0.45) return null;
    return { x, y };
  }

  canvas.addEventListener('click', e => {
    if (gameOver || aiThinking || current !== humanColor) return;
    const pos = eventPos(e);
    if (!pos || board[pos.y * SIZE + pos.x] !== EMPTY) return;
    play(pos.x, pos.y);
  });

  canvas.addEventListener('mousemove', e => {
    if (gameOver || aiThinking || current !== humanColor) {
      if (hover) { hover = null; render(); }
      return;
    }
    const pos = eventPos(e);
    const next = pos && board[pos.y * SIZE + pos.x] === EMPTY ? pos : null;
    if ((next && (!hover || next.x !== hover.x || next.y !== hover.y)) || (!next && hover)) {
      hover = next;
      render();
    }
  });

  canvas.addEventListener('mouseleave', () => {
    if (hover) { hover = null; render(); }
  });

  function newGame() {
    clearTimeout(aiTimer);
    aiThinking = false;
    board.fill(EMPTY);
    history = [];
    gameOver = false;
    winLine = null;
    hover = null;
    current = BLACK;
    humanColor = firstPlayerEl.value === 'ai' ? WHITE : BLACK;
    render();
    updateStatus();
    if (current !== humanColor) scheduleAI();
  }

  function undo() {
    if (!history.length) return;
    clearTimeout(aiTimer);
    aiThinking = false;
    gameOver = false;
    winLine = null;
    // 一直撤销到轮到玩家落子为止
    while (history.length) {
      const m = history.pop();
      board[m.y * SIZE + m.x] = EMPTY;
      current = m.color;
      if (current === humanColor) break;
    }
    render();
    updateStatus();
    if (current !== humanColor && !gameOver) scheduleAI(); // AI 先手被完全撤销时重新走第一步
  }

  newGameBtn.addEventListener('click', newGame);
  undoBtn.addEventListener('click', undo);
  window.addEventListener('resize', () => { setupCanvas(); render(); });

  setupCanvas();
  newGame();
})();
