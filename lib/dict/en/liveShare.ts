// While today's run is live, the train page's share icon sends today's status instead of the train's record
// (components/TrainShare.tsx, lib/liveShare.ts): train, today's delay or cancellation, the expected arrival.
export const liveShare = {
  "lshare.btn": "Share today's status",
  "lshare.copied": "Message copied.",
  "lshare.copyThis": "Copy this: {msg}",
  "lshare.late": "{train} today: {n} min late, expected in {to} at {time} instead of {planned}.",
  "lshare.onTime": "{train} today: no delay reported, due in {to} at {planned}.",
  "lshare.canc": "{train} from {from} to {to} is cancelled today (was due to leave at {planned}).",
  "lshare.arrCanc": "{train} today: Deutsche Bahn reports no stop at {to}.",
  "lshare.depLate": "{train} today: {n} min late leaving {from}, at {time} instead of {planned}.",
  "lshare.depOn": "{train} today: departure from {from} at {planned}, no delay reported.",
  "lshare.noArr": "No arrival forecast yet.",
};
