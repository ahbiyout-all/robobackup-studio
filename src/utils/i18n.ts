export type AppLanguage = 'ko' | 'en';

export const APP_LANGUAGE_STORAGE_KEY = 'robobackup_language';

const MESSAGES = {
  ko: {
    'brand.subtitle': '초고속 파일 백업 & 동기화 관리 시스템',
    'nav.designer': '백업 작업 설정',
    'nav.runner': '실시간 실행 & 로그',
    'nav.analytics': '성능 분석',
    'nav.scheduler': '예약 백업 관리',
    'nav.cleanup': '오래된 파일 자동정리',
    'nav.core_dlls': '코어 DLL 스튜디오',
    'nav.help_license': '도움말 & 라이선스',
    'nav.easy_wizard': '초보자 마법사',
    'nav.theme': '테마',
    'nav.lang_label': '언어',
    'footer.developer': '개발자',
    'footer.github': 'GitHub 저장소',
    'footer.blog': '공식블로그',
    'profile.panel_title': '다중 백업 프로필 & 순차 큐',
    'profile.panel_subtitle': '작업별 NAS 인증·스케줄을 독립 보관하고 선택한 프로필을 순서대로 실행합니다 (오류 시 건너뛰고 계속 실행).',
    'profile.add': '새 프로필',
    'profile.duplicate': '복제',
    'profile.delete': '삭제',
    'profile.export_json': 'JSON 내보내기',
    'profile.import_json': 'JSON 가져오기',
    'profile.import_merge': '병합 가져오기',
    'profile.import_replace': '전체 교체',
    'profile.run_queue': '순차 큐 실행',
    'profile.run_queue_count': '개 순차 실행',
    'profile.active_badge': '편집 중',
    'profile.nas_bound': 'NAS 연동',
    'profile.schedule_on': '예약 활성',
    'profile.schedule_off': '수동 실행',
    'profile.queue_include': '큐 포함',
    'profile.move_up': '위로',
    'profile.move_down': '아래로',
    'profile.select_all': '전체 선택',
    'profile.clear_all': '선택 해제',
    'profile.empty_queue_warn': '순차 큐에 포함할 백업 프로필을 하나 이상 선택하세요.',
    'profile.delete_last_warn': '최소 1개의 백업 프로필은 유지해야 합니다.',
    'profile.exported_toast': '백업 프로필 JSON 파일이 안전하게 내보내졌습니다 (비밀번호 자동 제외).',
    'profile.imported_toast': '개의 백업 프로필을 가져왔습니다.',
    'profile.saved_toast': '백업 프로필 설정이 localStorage에 저장되었습니다!',
    'profile.save_fail_toast': '브라우저 저장소에 접근할 수 없어 설정을 저장하지 못했습니다.',
    'profile.name_placeholder': '예: 업무 문서 NAS 야간 백업',
    'profile.default_new_name': '새 백업 프로필',
    'profile.default_new_desc': '개별 NAS 인증 및 스케줄이 연결된 독립 백업 작업',
    'queue.title': '순차 큐 실행 모니터',
    'queue.status_idle': '대기',
    'queue.status_pending': '대기 중',
    'queue.status_running': '실행 중',
    'queue.status_success': '성공',
    'queue.status_failed': '실패(건너뜀)',
    'queue.status_skipped': '건너뜀',
    'queue.continue_on_error': '오류 시 건너뛰고 계속 실행',
    'queue.summary_title': '순차 큐 실행 요약 보고서',
    'queue.total': '전체',
    'queue.succeeded': '성공',
    'queue.failed': '실패',
    'queue.skipped': '건너뜀',
    'queue.duration': '총 소요시간',
    'queue.running_label': '순차 백업 큐 실행 중...',
    'queue.completed_toast': '순차 큐 실행이 완료되었습니다. 요약 보고서를 확인하세요.',
  },
  en: {
    'brand.subtitle': 'High-Speed File Backup & Sync Studio',
    'nav.designer': 'Job Designer',
    'nav.runner': 'Live Runner & Logs',
    'nav.analytics': 'Analytics',
    'nav.scheduler': 'Scheduler',
    'nav.cleanup': 'Auto Cleanup',
    'nav.core_dlls': 'Core DLL Studio',
    'nav.help_license': 'Help & License',
    'nav.easy_wizard': 'Easy Wizard',
    'nav.theme': 'Theme',
    'nav.lang_label': 'Lang',
    'footer.developer': 'Developer',
    'footer.github': 'GitHub Repo',
    'footer.blog': 'Official Blog',
    'profile.panel_title': 'Multi-Profile Manager & Sequential Queue',
    'profile.panel_subtitle': 'Keep per-job NAS credentials and schedules isolated, and run selected profiles in order (continue on error).',
    'profile.add': 'New Profile',
    'profile.duplicate': 'Duplicate',
    'profile.delete': 'Delete',
    'profile.export_json': 'Export JSON',
    'profile.import_json': 'Import JSON',
    'profile.import_merge': 'Merge Import',
    'profile.import_replace': 'Replace All',
    'profile.run_queue': 'Run Queue',
    'profile.run_queue_count': 'Queued Run',
    'profile.active_badge': 'Active',
    'profile.nas_bound': 'NAS Bound',
    'profile.schedule_on': 'Scheduled',
    'profile.schedule_off': 'Manual',
    'profile.queue_include': 'In Queue',
    'profile.move_up': 'Up',
    'profile.move_down': 'Down',
    'profile.select_all': 'Select All',
    'profile.clear_all': 'Clear All',
    'profile.empty_queue_warn': 'Select at least one backup profile to run in the queue.',
    'profile.delete_last_warn': 'At least one backup profile must remain.',
    'profile.exported_toast': 'Backup profiles exported to JSON safely (passwords excluded).',
    'profile.imported_toast': ' backup profile(s) imported.',
    'profile.saved_toast': 'Backup profile settings saved to localStorage!',
    'profile.save_fail_toast': 'Could not access browser storage to save settings.',
    'profile.name_placeholder': 'e.g. Work Docs Nightly NAS Backup',
    'profile.default_new_name': 'New Backup Profile',
    'profile.default_new_desc': 'Independent backup job with its own NAS auth & schedule',
    'queue.title': 'Sequential Queue Monitor',
    'queue.status_idle': 'Idle',
    'queue.status_pending': 'Pending',
    'queue.status_running': 'Running',
    'queue.status_success': 'Success',
    'queue.status_failed': 'Failed (Skipped)',
    'queue.status_skipped': 'Skipped',
    'queue.continue_on_error': 'Skip failed jobs and continue',
    'queue.summary_title': 'Queue Execution Summary Report',
    'queue.total': 'Total',
    'queue.succeeded': 'Succeeded',
    'queue.failed': 'Failed',
    'queue.skipped': 'Skipped',
    'queue.duration': 'Total Duration',
    'queue.running_label': 'Running sequential backup queue...',
    'queue.completed_toast': 'Sequential queue finished. Review the summary report.',
  },
} as const;

export type I18nKey = keyof typeof MESSAGES.ko;

export const I18N_MESSAGES = MESSAGES;

export function normalizeLanguage(raw?: string | null): AppLanguage {
  if (!raw) return 'ko';
  return raw.toLowerCase().startsWith('en') ? 'en' : 'ko';
}

export function t(lang: AppLanguage, key: I18nKey): string {
  const dict = MESSAGES[lang] ?? MESSAGES.ko;
  return dict[key] ?? MESSAGES.ko[key] ?? key;
}

export function loadSavedLanguage(): AppLanguage {
  try {
    return normalizeLanguage(localStorage.getItem(APP_LANGUAGE_STORAGE_KEY));
  } catch {
    return 'ko';
  }
}

export function saveLanguagePreference(lang: AppLanguage): void {
  try {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, normalizeLanguage(lang));
  } catch {
    // ignore storage errors
  }
}
