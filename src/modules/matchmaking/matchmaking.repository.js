const queue = new Map(); // guestId -> socketId, keeps insertion order

export const add = (guestId, socketId) => queue.set(guestId, socketId);
export const getSocketId = (guestId) => queue.get(guestId);
export const remove = (guestId) => queue.delete(guestId);

export const takePair = () => {
  if (queue.size < 2) return null;
  const pair = [...queue].slice(0, 2);
  pair.forEach(([guestId]) => queue.delete(guestId));
  return pair.map(([guestId, socketId]) => ({ guestId, socketId }));
};
