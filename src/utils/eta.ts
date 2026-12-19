/**
 * Calculate estimated remaining time (ETA) based on current transfer speed and remaining data size
 * @param remainingBytes Total bytes remaining to transfer
 * @param speedBytesPerSec Current transfer speed in Bytes/second
 * @returns Estimated remaining seconds and localized human-readable formatted string
 */
export const calculateEstimatedRemainingTime = (
  remainingBytes: number,
  speedBytesPerSec: number
): { seconds: number; formatted: string; compact: string } => {
  if (!Number.isFinite(remainingBytes) || remainingBytes <= 0) {
    return { seconds: 0, formatted: '0초 (동기화 완료)', compact: '0초' };
  }

  if (!speedBytesPerSec || speedBytesPerSec <= 0 || !Number.isFinite(speedBytesPerSec)) {
    return { seconds: 0, formatted: '계산 중...', compact: '계산 중' };
  }

  const seconds = Math.max(1, Math.ceil(remainingBytes / speedBytesPerSec));

  if (seconds < 60) {
    return {
      seconds,
      formatted: `약 ${seconds}초 남음`,
      compact: `${seconds}초`,
    };
  }

  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return {
      seconds,
      formatted: `약 ${mins}분 ${secs.toString().padStart(2, '0')}초 남음`,
      compact: `${mins}분 ${secs.toString().padStart(2, '0')}초`,
    };
  }

  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return {
      seconds,
      formatted: `약 ${hours}시간 ${mins}분 ${secs.toString().padStart(2, '0')}초 남음`,
      compact: `${hours}시간 ${mins}분`,
    };
  }

  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  return {
    seconds,
    formatted: `약 ${days}일 ${hours}시간 남음`,
    compact: `${days}일 ${hours}시간`,
  };
};
