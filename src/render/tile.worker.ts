import { shapeTile, type Ask } from './tile';

self.onmessage = (e: MessageEvent<Ask>) => {
  const s = shapeTile(e.data);
  (self as unknown as Worker).postMessage(s, [s.pos.buffer, s.cover.buffer]);
};
