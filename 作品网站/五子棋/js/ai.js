/* 五子棋 AI：棋型识别评分 + Alpha-Beta 剪枝搜索 */
const GomokuAI = (() => {
  'use strict';

  const SIZE = 15;
  const EMPTY = 0;

  // 棋型分值
  const S = {
    FIVE: 10000000,      // 连五
    LIVE_FOUR: 1000000,  // 活四
    RUSH_FOUR: 120000,   // 冲四
    LIVE_THREE: 100000,  // 活三
    SLEEP_THREE: 8000,   // 眠三
    LIVE_TWO: 6000,      // 活二
    SLEEP_TWO: 600,      // 眠二
    LIVE_ONE: 60,        // 活一
  };

  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

  // 棋型识别正则（'1'=己方 '0'=空 '2'=对方或边界，窗口中心始终是 '1'）
  const RE_FIVE = /11111/;
  const RE_LIVE_FOUR = /011110/;
  const RE_RUSH_FOUR = /211110|011112|10111|11011|11101/;
  const RE_LIVE_THREE = /01110|010110|011010/;
  const RE_SLEEP_THREE = /11100|00111|11010|01011|10110|01101|10011|11001|10101/;
  const RE_LIVE_TWO = /001100|01010|010010/;
  const RE_SLEEP_TWO = /000100|001000|11000|00011|10100|00101|10010|01001|10001/;

  function dirScore(s) {
    if (RE_FIVE.test(s)) return S.FIVE;
    if (RE_LIVE_FOUR.test(s)) return S.LIVE_FOUR;
    if (RE_RUSH_FOUR.test(s)) return S.RUSH_FOUR;
    if (RE_LIVE_THREE.test(s)) return S.LIVE_THREE;
    if (RE_SLEEP_THREE.test(s)) return S.SLEEP_THREE;
    if (RE_LIVE_TWO.test(s)) return S.LIVE_TWO;
    if (RE_SLEEP_TWO.test(s)) return S.SLEEP_TWO;
    return S.LIVE_ONE;
  }

  // 以 (x,y) 为中心、沿 (dx,dy) 方向取长度 9 的窗口字符串
  function lineStr(board, x, y, dx, dy, player) {
    let s = '';
    for (let i = -4; i <= 4; i++) {
      if (i === 0) { s += '1'; continue; }
      const nx = x + dx * i, ny = y + dy * i;
      if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) { s += '2'; continue; }
      const v = board[ny * SIZE + nx];
      s += v === 0 ? '0' : (v === player ? '1' : '2');
    }
    return s;
  }

  // 假设 (x,y) 已有 player 棋子，评估四个方向的棋型分之和
  function pointScore(board, x, y, player) {
    let total = 0;
    for (let d = 0; d < 4; d++) {
      total += dirScore(lineStr(board, x, y, DIRS[d][0], DIRS[d][1], player));
    }
    return total;
  }

  // 某一方全盘棋型总分（每条连线只从起点统计一次，避免重复计分）
  function evalPlayer(board, p) {
    let total = 0;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (board[y * SIZE + x] !== p) continue;
        for (let d = 0; d < 4; d++) {
          const dx = DIRS[d][0], dy = DIRS[d][1];
          const px = x - dx, py = y - dy;
          if (px >= 0 && px < SIZE && py >= 0 && py < SIZE && board[py * SIZE + px] === p) continue;
          total += dirScore(lineStr(board, x, y, dx, dy, p));
        }
      }
    }
    return total;
  }

  // 全局评估：己方分减对方分（防守略加权重）
  function evaluate(board, me) {
    return evalPlayer(board, me) - evalPlayer(board, 3 - me) * 1.1;
  }

  // 生成候选着法（靠近已有棋子的空点），并按启发分排序
  function genMoves(board, me, opp, limit) {
    let hasStone = false;
    const near = new Uint8Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (board[y * SIZE + x] === EMPTY) continue;
        hasStone = true;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) continue;
            const i = ny * SIZE + nx;
            if (board[i] === EMPTY) near[i] = 1;
          }
        }
      }
    }
    if (!hasStone) return [{ x: 7, y: 7, score: 0 }];

    const moves = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        if (board[i] !== EMPTY || !near[i]) continue;
        board[i] = me;
        const own = pointScore(board, x, y, me);
        board[i] = opp;
        const oppScore = pointScore(board, x, y, opp);
        board[i] = EMPTY;
        const center = 7 - Math.max(Math.abs(x - 7), Math.abs(y - 7));
        const score = own + oppScore * 0.9 + center * 10;
        moves.push({ x, y, score });
      }
    }
    moves.sort((a, b) => b.score - a.score);
    return moves.length > limit ? moves.slice(0, limit) : moves;
  }

  function checkWin(board, x, y) {
    const p = board[y * SIZE + x];
    if (!p) return false;
    for (let d = 0; d < 4; d++) {
      const dx = DIRS[d][0], dy = DIRS[d][1];
      let count = 1;
      for (let sign = -1; sign <= 1; sign += 2) {
        let nx = x + dx * sign, ny = y + dy * sign;
        while (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && board[ny * SIZE + nx] === p) {
          count++;
          nx += dx * sign;
          ny += dy * sign;
        }
      }
      if (count >= 5) return true;
    }
    return false;
  }

  const WIN = S.FIVE * 10;
  const ABORT = Symbol('abort');
  let searchStart = 0, timeLimit = 0;

  function alphabeta(board, depth, alpha, beta, me, opp, maximizing) {
    if (Date.now() - searchStart > timeLimit) throw ABORT;
    if (depth === 0) return evaluate(board, me);

    const moves = genMoves(board, me, opp, depth >= 3 ? 6 : 8);
    if (maximizing) {
      let best = -Infinity;
      for (const m of moves) {
        board[m.y * SIZE + m.x] = me;
        const val = checkWin(board, m.x, m.y)
          ? WIN - (5 - depth) // 越早取胜分越高
          : alphabeta(board, depth - 1, alpha, beta, me, opp, false);
        board[m.y * SIZE + m.x] = EMPTY;
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const m of moves) {
        board[m.y * SIZE + m.x] = opp;
        const val = checkWin(board, m.x, m.y)
          ? -WIN + (5 - depth) // 越晚失败分越高
          : alphabeta(board, depth - 1, alpha, beta, me, opp, true);
        board[m.y * SIZE + m.x] = EMPTY;
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (alpha >= beta) break;
      }
      return best;
    }
  }

  function searchRoot(board, me, opp, depth) {
    const moves = genMoves(board, me, opp, 12);
    let best = null, bestVal = -Infinity, alpha = -Infinity;
    for (const m of moves) {
      board[m.y * SIZE + m.x] = me;
      const val = checkWin(board, m.x, m.y)
        ? WIN
        : alphabeta(board, depth - 1, alpha, Infinity, me, opp, false);
      board[m.y * SIZE + m.x] = EMPTY;
      if (val > bestVal) { bestVal = val; best = m; }
      if (val > alpha) alpha = val;
    }
    return { move: best, value: bestVal };
  }

  // level: 1 简单 / 2 中等 / 3 困难
  function getMove(board, aiColor, level) {
    const me = aiColor, opp = 3 - aiColor;
    const cands = genMoves(board, me, opp, SIZE * SIZE);

    if (level === 1) {
      // 能直接取胜就下
      for (const m of cands) {
        board[m.y * SIZE + m.x] = me;
        const win = checkWin(board, m.x, m.y);
        board[m.y * SIZE + m.x] = EMPTY;
        if (win) return m;
      }
      // 挡住对方即将成五的点
      for (const m of cands) {
        board[m.y * SIZE + m.x] = opp;
        const win = checkWin(board, m.x, m.y);
        board[m.y * SIZE + m.x] = EMPTY;
        if (win) return m;
      }
      // 其余情况在评分靠前的候选中随机挑选，留出破绽
      const pool = cands.slice(0, 6);
      return pool[Math.floor(Math.random() * pool.length)];
    }

    if (level === 2) {
      searchStart = Date.now();
      timeLimit = 2000;
      const r = searchRoot(board, me, opp, 2);
      return r.move || cands[0];
    }

    // 困难：迭代加深（深度 2 → 4），限时保护
    searchStart = Date.now();
    timeLimit = 3000;
    let result = null;
    for (const depth of [2, 4]) {
      try {
        const r = searchRoot(board, me, opp, depth);
        if (r.move) result = r.move;
        if (r.value >= WIN - 8) break; // 已找到必胜路线
      } catch (e) {
        if (e !== ABORT) throw e;
        break; // 超时，沿用上一层结果
      }
      if (Date.now() - searchStart > timeLimit * 0.4) break;
    }
    return result || cands[0];
  }

  return { getMove, checkWin, SIZE };
})();
