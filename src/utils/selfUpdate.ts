export interface GitHubAsset {
  name: string;
  browser_download_url: string;
  size: number;
  digest?: string;
}

export interface GitHubReleaseInfo {
  tag_name: string;
  name: string;
  html_url: string;
  body: string;
  published_at: string;
  assets?: GitHubAsset[];
}

export type PackageType = 'SetupInstaller' | 'PortableExecutable';

export interface SelectedReleaseAsset extends GitHubAsset {
  packageType: PackageType;
  packageTypeLabel: string;
  sizeDisplay: string;
  expectedSha256: string;
}

export interface BinaryIntegrityResult {
  valid: boolean;
  verifiedPeHeader: boolean;
  verifiedSha256Match: boolean;
  actualSha256: string;
  summary: string;
  error?: string;
}

export const isAllowedGitHubUrl = (url: string): boolean => {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'github.com' ||
      host.endsWith('.github.com') ||
      host === 'githubusercontent.com' ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
};

export const formatAssetSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '크기 정보 없음';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

export const parseExpectedSha256 = (digest?: string): string => {
  if (!digest || typeof digest !== 'string') return '';
  const trimmed = digest.trim();
  if (!trimmed.toLowerCase().startsWith('sha256:')) return '';
  const hex = trimmed.slice('sha256:'.length).trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(hex) ? hex : '';
};

export const selectPreferredReleaseAsset = (assets?: GitHubAsset[]): SelectedReleaseAsset | null => {
  if (!assets || assets.length === 0) return null;
  const exeAssets = assets.filter(
    (a) =>
      typeof a?.name === 'string' &&
      a.name.toLowerCase().endsWith('.exe') &&
      isAllowedGitHubUrl(a.browser_download_url)
  );
  if (exeAssets.length === 0) return null;

  const setupAsset = exeAssets.find(
    (a) =>
      a.name.toLowerCase().includes('setup') ||
      a.name.toLowerCase().includes('installer')
  );
  const chosen = setupAsset || exeAssets[0];
  const isSetup =
    chosen.name.toLowerCase().includes('setup') ||
    chosen.name.toLowerCase().includes('installer');
  const expectedSha256 = parseExpectedSha256(chosen.digest);

  return {
    ...chosen,
    packageType: isSetup ? 'SetupInstaller' : 'PortableExecutable',
    packageTypeLabel: isSetup ? '설치 관리자 (Inno Setup)' : '포터블 단일 실행 파일 (Portable)',
    sizeDisplay: formatAssetSize(chosen.size),
    expectedSha256,
  };
};

export const compareVersions = (v1: string, v2: string): number => {
  const splitVer = (raw: string) => {
    const clean = (raw || '').trim().replace(/^v/i, '');
    const dashIdx = clean.indexOf('-');
    const corePart = dashIdx >= 0 ? clean.slice(0, dashIdx) : clean;
    const prePart = dashIdx >= 0 ? clean.slice(dashIdx + 1).toLowerCase() : '';
    const nums = corePart
      .split('.')
      .filter((s) => s.length > 0)
      .map((p) => {
        const n = parseInt(p, 10);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      });
    return { nums, prePart };
  };

  const p1 = splitVer(v1);
  const p2 = splitVer(v2);
  const maxLen = Math.max(p1.nums.length, p2.nums.length);

  for (let i = 0; i < maxLen; i++) {
    const n1 = p1.nums[i] ?? 0;
    const n2 = p2.nums[i] ?? 0;
    if (n1 > n2) return 1;
    if (n1 < n2) return -1;
  }

  // SemVer prerelease precedence: 2.21.0 > 2.21.0-beta.1
  if (!p1.prePart && p2.prePart) return 1;
  if (p1.prePart && !p2.prePart) return -1;
  if (p1.prePart !== p2.prePart) {
    return p1.prePart > p2.prePart ? 1 : -1;
  }
  return 0;
};

export const validateWindowsPeHeader = (bytes: Uint8Array, minSizeBytes = 65536): boolean => {
  if (!bytes || bytes.byteLength < minSizeBytes) return false;
  return bytes[0] === 0x4d && bytes[1] === 0x5a; // 'M', 'Z'
};

export const computeBufferSha256Hex = async (bytes: Uint8Array): Promise<string> => {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

export const verifyDownloadedBinary = async (
  bytes: Uint8Array,
  expectedSha256 = '',
  minSizeBytes = 65536
): Promise<BinaryIntegrityResult> => {
  if (!validateWindowsPeHeader(bytes, minSizeBytes)) {
    return {
      valid: false,
      verifiedPeHeader: false,
      verifiedSha256Match: false,
      actualSha256: '',
      summary: 'Windows PE(MZ) 바이너리 헤더 또는 최소 파일 크기 검증 실패',
      error: '다운로드된 바이너리가 유효한 Windows 실행 파일(PE/MZ) 규격이 아닙니다.',
    };
  }

  const actualSha256 = await computeBufferSha256Hex(bytes);
  const normalizedExpected = expectedSha256.trim().toLowerCase();
  const hasExpected = normalizedExpected.length > 0;
  const shaMatch = !hasExpected || actualSha256.toLowerCase() === normalizedExpected;

  if (!shaMatch) {
    return {
      valid: false,
      verifiedPeHeader: true,
      verifiedSha256Match: false,
      actualSha256,
      summary: `SHA-256 불일치 (기대: ${normalizedExpected.slice(0, 12)}..., 실측: ${actualSha256.slice(0, 12)}...)`,
      error: 'GitHub 릴리스 SHA-256 다이제스트와 일치하지 않습니다.',
    };
  }

  return {
    valid: true,
    verifiedPeHeader: true,
    verifiedSha256Match: shaMatch,
    actualSha256,
    summary: hasExpected
      ? `PE(MZ) 정상 · GitHub SHA-256 일치 (${actualSha256.slice(0, 12)}...)`
      : `PE(MZ) 정상 · SHA-256: ${actualSha256.slice(0, 16)}...`,
  };
};
