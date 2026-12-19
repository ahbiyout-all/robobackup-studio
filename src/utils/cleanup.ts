export const escapePowerShellSingleQuoted = (val: string): string =>
  (val || '').replace(/[\r\n\0]+/g, ' ').replace(/'/g, "''");

export const isDangerousCleanupPath = (folderPath: string): boolean => {
  const normalized = (folderPath || '')
    .trim()
    .replace(/\//g, '\\')
    .replace(/\\+$/, '')
    .toLowerCase();
  if (!normalized) return true;
  if (/^[a-z]:$/.test(normalized)) return true;
  if (normalized === '\\\\' || /^\\\\[^\\]+$/.test(normalized)) return true;

  const protectedRoots = [
    'c:\\windows',
    'c:\\program files',
    'c:\\program files (x86)',
    'c:\\programdata',
    'c:\\users',
    'c:\\system volume information',
    'c:\\$recycle.bin',
  ];

  return (
    protectedRoots.some((root) => normalized === root) ||
    normalized.startsWith('c:\\windows\\system32') ||
    normalized.startsWith('c:\\windows\\syswow64')
  );
};
