'use strict';
// Numbers the answer screens share: the answer face's size and where it sits (1280x720).

const TRI_W = 600;
const TRI_H = Math.round(TRI_W * Math.sqrt(3) / 2);   // 520
const DIE_DY = TRI_H / 6;                             // the face's bbox centre sits this far below the die centre
const ANSWER_Y = 362, REPLAY_Y = 274, REPLAY_SCALE = 0.82;
const REPLAY_MS = 600;                                // the replay lift, in ms of u

module.exports = { TRI_W, TRI_H, DIE_DY, ANSWER_Y, REPLAY_Y, REPLAY_SCALE, REPLAY_MS };
