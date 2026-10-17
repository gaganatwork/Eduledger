/**
 * Returns a human-readable relative time string, e.g. "2 mins ago",
 * "just now", "3 hrs ago", "Yesterday", "2 days ago".
 *
 * @param {string|number|Date|null} timestamp — ISO string, epoch ms, or Date
 * @returns {string}
 */
export function timeAgo(timestamp) {
  if (!timestamp) return 'Never';

  const past = typeof timestamp === 'number'
    ? timestamp
    : new Date(timestamp).getTime();

  if (isNaN(past)) return 'Never';

  const diffMs  = Date.now() - past;
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr  = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr  / 24);

  if (diffSec < 10)  return 'Just now';
  if (diffSec < 60)  return `${diffSec}s ago`;
  if (diffMin < 2)   return '1 min ago';
  if (diffMin < 60)  return `${diffMin} mins ago`;
  if (diffHr  < 2)   return '1 hr ago';
  if (diffHr  < 24)  return `${diffHr} hrs ago`;
  if (diffDay === 1) return 'Yesterday';
  return `${diffDay} days ago`;
}
