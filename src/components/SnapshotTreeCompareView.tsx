import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Equal,
  File,
  FileMinus2,
  FilePlus2,
  Folder,
  FolderOpen,
  RefreshCw,
  Search,
  GitCompareArrows,
} from 'lucide-react';
import { AppLanguage, t } from '../utils/i18n';
import {
  SnapshotFileEntry,
  SnapshotTreeFilterMode,
  SnapshotTreeRow,
  buildSnapshotTreeDiff,
  filterVisibleTreeRows,
  formatRestoreBytes,
} from '../utils/snapshotRestore';

export interface SnapshotTreeCompareViewProps {
  language: AppLanguage;
  snapshots: string[];
  snapshotFilesMap: Record<string, SnapshotFileEntry[]>;
  initialLeftSnapshot?: string;
  initialRightSnapshot?: string;
  onSelectForRestore?: (snapshotName: string) => void;
}

export const SnapshotTreeCompareView: React.FC<SnapshotTreeCompareViewProps> = ({
  language,
  snapshots,
  snapshotFilesMap,
  initialLeftSnapshot,
  initialRightSnapshot,
  onSelectForRestore,
}) => {
  const defaultRight = initialRightSnapshot && snapshots.includes(initialRightSnapshot)
    ? initialRightSnapshot
    : snapshots[0] ?? '';
  const defaultLeft = initialLeftSnapshot && snapshots.includes(initialLeftSnapshot)
    ? initialLeftSnapshot
    : snapshots[1] ?? snapshots[0] ?? '';

  const [leftSnapshot, setLeftSnapshot] = useState(defaultLeft);
  const [rightSnapshot, setRightSnapshot] = useState(defaultRight);
  const [filterMode, setFilterMode] = useState<SnapshotTreeFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());
  const [selectedRowKey, setSelectedRowKey] = useState<string>('');

  useEffect(() => {
    if (snapshots.length === 0) return;
    if (!snapshots.includes(rightSnapshot)) {
      setRightSnapshot(snapshots[0]);
      setSelectedRowKey('');
    }
    if (!snapshots.includes(leftSnapshot)) {
      setLeftSnapshot(snapshots[1] ?? snapshots[0]);
      setSelectedRowKey('');
    }
  }, [snapshots, leftSnapshot, rightSnapshot]);

  const treeDiff = useMemo(() => {
    const leftFiles = snapshotFilesMap[leftSnapshot] ?? [];
    const rightFiles = snapshotFilesMap[rightSnapshot] ?? [];
    return buildSnapshotTreeDiff(leftSnapshot, leftFiles, rightSnapshot, rightFiles);
  }, [leftSnapshot, rightSnapshot, snapshotFilesMap]);

  const visibleRows = useMemo(
    () => filterVisibleTreeRows(treeDiff.rows, filterMode, searchQuery, collapsedDirs),
    [treeDiff.rows, filterMode, searchQuery, collapsedDirs]
  );

  const selectedRow = useMemo(
    () => treeDiff.rows.find((r) => r.key === selectedRowKey) ?? null,
    [treeDiff.rows, selectedRowKey]
  );

  const allDirKeys = useMemo(
    () => treeDiff.rows.filter((r) => r.isDirectory).map((r) => r.key),
    [treeDiff.rows]
  );

  const handleSwap = () => {
    setLeftSnapshot(rightSnapshot);
    setRightSnapshot(leftSnapshot);
    setSelectedRowKey('');
  };

  const toggleDir = (dirKey: string) => {
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirKey)) next.delete(dirKey);
      else next.add(dirKey);
      return next;
    });
  };

  const formatDate = (ms: number | null): string => {
    if (ms === null || !Number.isFinite(ms)) return '—';
    return new Date(ms).toLocaleString(language === 'en' ? 'en-US' : 'ko-KR', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const netDeltaLabel =
    treeDiff.totalBytesDelta > 0
      ? `+${formatRestoreBytes(treeDiff.totalBytesDelta)}`
      : treeDiff.totalBytesDelta < 0
      ? `−${formatRestoreBytes(Math.abs(treeDiff.totalBytesDelta))}`
      : 'Δ0 B';

  const statusMeta = (row: SnapshotTreeRow) => {
    if (row.status === 'added') {
      return {
        label: t(language, 'restore.compare_added'),
        cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35',
        leftTint: 'opacity-45',
        rightTint: 'bg-emerald-950/20',
        icon: <FilePlus2 className="w-3 h-3 shrink-0" />,
      };
    }
    if (row.status === 'removed') {
      return {
        label: t(language, 'restore.compare_removed'),
        cls: 'bg-rose-500/20 text-rose-300 border-rose-500/35',
        leftTint: 'bg-rose-950/20',
        rightTint: 'opacity-45',
        icon: <FileMinus2 className="w-3 h-3 shrink-0" />,
      };
    }
    if (row.status === 'modified') {
      return {
        label: t(language, 'restore.compare_modified'),
        cls: 'bg-amber-500/20 text-amber-300 border-amber-500/35',
        leftTint: 'bg-amber-950/15',
        rightTint: 'bg-amber-950/20',
        icon: <RefreshCw className="w-3 h-3 shrink-0" />,
      };
    }
    return {
      label: t(language, 'restore.compare_unchanged'),
      cls: 'bg-slate-800/80 text-slate-400 border-slate-700/70',
      leftTint: '',
      rightTint: '',
      icon: <Equal className="w-3 h-3 shrink-0" />,
    };
  };

  return (
    <div className="space-y-3 tm-step-enter">
      {/* Dual Snapshot Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-end text-xs">
        <label className="space-y-1">
          <span className="font-semibold text-sky-300">{t(language, 'restore.compare_left')}</span>
          <select
            value={leftSnapshot}
            onChange={(e) => {
              setLeftSnapshot(e.target.value);
              setSelectedRowKey('');
            }}
            aria-label={t(language, 'restore.compare_left')}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-sky-500/35 text-slate-100 font-mono text-xs focus:outline-none focus:border-sky-400"
          >
            {snapshots.map((name) => (
              <option key={`l-${name}`} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={handleSwap}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-semibold transition-colors cursor-pointer whitespace-nowrap"
          title={t(language, 'restore.compare_swap')}
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>{t(language, 'restore.compare_swap')}</span>
        </button>

        <label className="space-y-1">
          <span className="font-semibold text-violet-300">{t(language, 'restore.compare_right')}</span>
          <select
            value={rightSnapshot}
            onChange={(e) => {
              setRightSnapshot(e.target.value);
              setSelectedRowKey('');
            }}
            aria-label={t(language, 'restore.compare_right')}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-violet-500/35 text-slate-100 font-mono text-xs focus:outline-none focus:border-violet-400"
          >
            {snapshots.map((name) => (
              <option key={`r-${name}`} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Diff Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] tabular-nums">
        <div className="flex flex-wrap items-center gap-2 font-mono">
          <span className="inline-flex items-center gap-1 font-bold text-slate-200">
            <GitCompareArrows className="w-3.5 h-3.5 text-violet-400" />
            <span>{t(language, 'restore.compare_title')}</span>
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-emerald-300 font-bold">+{treeDiff.addedFiles} {t(language, 'restore.compare_added')}</span>
          <span className="text-slate-600">/</span>
          <span className="text-rose-300 font-bold">−{treeDiff.removedFiles} {t(language, 'restore.compare_removed')}</span>
          <span className="text-slate-600">/</span>
          <span className="text-amber-300 font-bold">Δ{treeDiff.modifiedFiles} {t(language, 'restore.compare_modified')}</span>
          <span className="text-slate-600">/</span>
          <span className="text-slate-400">={treeDiff.unchangedFiles} {t(language, 'restore.compare_unchanged')}</span>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`font-mono font-bold ${
              treeDiff.totalBytesDelta > 0
                ? 'text-emerald-300'
                : treeDiff.totalBytesDelta < 0
                ? 'text-sky-300'
                : 'text-slate-400'
            }`}
          >
            {language === 'en' ? 'Net' : '총 변화'}: {netDeltaLabel}
          </span>
          {onSelectForRestore && rightSnapshot && (
            <button
              type="button"
              onClick={() => onSelectForRestore(rightSnapshot)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-bold cursor-pointer whitespace-nowrap"
            >
              <span>{t(language, 'restore.compare_use_right')}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Filters, Search & Expand/Collapse */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'all' as SnapshotTreeFilterMode, label: t(language, 'restore.filter_all') },
            { id: 'changed' as SnapshotTreeFilterMode, label: t(language, 'restore.compare_changed_only') },
            { id: 'added' as SnapshotTreeFilterMode, label: `${t(language, 'restore.compare_added')} (${treeDiff.addedFiles})` },
            { id: 'removed' as SnapshotTreeFilterMode, label: `${t(language, 'restore.compare_removed')} (${treeDiff.removedFiles})` },
            { id: 'modified' as SnapshotTreeFilterMode, label: `${t(language, 'restore.compare_modified')} (${treeDiff.modifiedFiles})` },
            { id: 'unchanged' as SnapshotTreeFilterMode, label: `${t(language, 'restore.compare_unchanged')} (${treeDiff.unchangedFiles})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                filterMode === tab.id
                  ? 'bg-violet-600 text-white border-violet-400'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCollapsedDirs(new Set())}
            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
          >
            {language === 'en' ? 'Expand All' : '모두 펼치기'}
          </button>
          <button
            type="button"
            onClick={() => setCollapsedDirs(new Set(allDirKeys))}
            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-semibold cursor-pointer whitespace-nowrap"
          >
            {language === 'en' ? 'Collapse All' : '모두 접기'}
          </button>
        </div>
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t(language, 'restore.search_placeholder')}
          className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 text-xs focus:outline-none focus:border-violet-500"
        />
      </div>

      {/* Side-by-Side Synchronized Tree Grid */}
      <div className="rounded-xl bg-slate-950/90 border border-slate-800 overflow-hidden">
        {/* Column Headers */}
        <div className="grid grid-cols-[minmax(0,1fr)_148px_minmax(0,1fr)] border-b border-slate-800 bg-slate-900/90 text-[10px] font-bold text-slate-300">
          <div className="px-3 py-2 flex items-center justify-between gap-2 min-w-0">
            <span className="truncate text-sky-300 font-mono">A: {leftSnapshot}</span>
            <span className="text-slate-500 shrink-0">{language === 'en' ? 'Size' : '크기'}</span>
          </div>
          <div className="px-2 py-2 text-center border-x border-slate-800 text-slate-300">
            {language === 'en' ? 'Diff / Delta' : '차이 / 변화량'}
          </div>
          <div className="px-3 py-2 flex items-center justify-between gap-2 min-w-0">
            <span className="truncate text-violet-300 font-mono">B: {rightSnapshot}</span>
            <span className="text-slate-500 shrink-0">{language === 'en' ? 'Size' : '크기'}</span>
          </div>
        </div>

        {/* Rows */}
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/70">
          {visibleRows.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 tm-panel-enter">
              {language === 'en'
                ? 'No files match the current dual-snapshot filter.'
                : '현재 필터 조건에 일치하는 비교 항목이 없습니다.'}
            </div>
          ) : (
            visibleRows.map((row, idx) => {
              const meta = statusMeta(row);
              const isCollapsed = collapsedDirs.has(row.key);
              const depthCls = `tm-depth-${Math.min(row.depth, 5)}`;
              const staggerCls = `tm-stagger-${Math.min(idx, 7)}`;
              const isSelected = row.key === selectedRowKey;

              const renderSideCell = (side: 'left' | 'right') => {
                const sizeVal = side === 'left' ? row.leftSizeBytes : row.rightSizeBytes;
                const present = sizeVal !== null;
                return (
                  <div
                    className={`px-3 py-2 flex items-center justify-between gap-2 min-w-0 ${
                      side === 'left' ? meta.leftTint : meta.rightTint
                    }`}
                  >
                    <div className={`flex items-center gap-1.5 min-w-0 ${depthCls}`}>
                      {row.isDirectory ? (
                        isCollapsed ? (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )
                      ) : (
                        <span className="w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      {row.isDirectory ? (
                        isCollapsed ? (
                          <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        ) : (
                          <FolderOpen className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        )
                      ) : (
                        <File className={`w-3.5 h-3.5 shrink-0 ${present ? 'text-slate-400' : 'text-slate-700'}`} />
                      )}
                      <span
                        className={`font-mono text-[11px] truncate ${
                          !present
                            ? 'text-slate-600 italic'
                            : row.isDirectory
                            ? 'font-bold text-slate-100'
                            : 'text-slate-200'
                        }`}
                      >
                        {present ? row.name : language === 'en' ? '(not present)' : '(없음)'}
                      </span>
                      {row.isDirectory && row.childChangedCount > 0 && present && (
                        <span className="text-[9px] font-mono text-amber-300 shrink-0">
                          · {row.childChangedCount}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                      {present ? formatRestoreBytes(sizeVal) : '—'}
                    </span>
                  </div>
                );
              };

              return (
                <button
                  key={`${filterMode}-${row.key}`}
                  type="button"
                  onClick={() => {
                    if (row.isDirectory) toggleDir(row.key);
                    setSelectedRowKey(row.key);
                  }}
                  aria-pressed={isSelected}
                  className={`w-full grid grid-cols-[minmax(0,1fr)_148px_minmax(0,1fr)] text-left transition-colors cursor-pointer tm-row-enter ${staggerCls} ${
                    isSelected ? 'bg-violet-950/35' : 'hover:bg-slate-900/70'
                  }`}
                >
                  {renderSideCell('left')}
                  <div className="px-2 py-2 border-x border-slate-800/80 flex items-center justify-center gap-1.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap tm-badge-enter ${meta.cls}`}
                    >
                      {meta.icon}
                      <span>{meta.label}</span>
                    </span>
                    <span className="font-mono text-[9px] text-slate-300 tabular-nums whitespace-nowrap hidden sm:inline">
                      {row.deltaLabel}
                    </span>
                  </div>
                  {renderSideCell('right')}
                </button>
              );
            })
          )}
        </div>

        {/* Selected Item Detail Footer */}
        {selectedRow && (
          <div className="px-3.5 py-2 border-t border-slate-800 bg-slate-900/75 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-300 tabular-nums tm-panel-enter">
            <span className="truncate font-semibold text-slate-100">{selectedRow.relativePath}</span>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <span className="text-sky-300">
                A: {selectedRow.leftSizeBytes !== null ? formatRestoreBytes(selectedRow.leftSizeBytes) : '—'}
                {!selectedRow.isDirectory && selectedRow.leftModifiedMs !== null
                  ? ` (${formatDate(selectedRow.leftModifiedMs)})`
                  : ''}
              </span>
              <span className="text-amber-300 font-bold">{selectedRow.deltaLabel}</span>
              <span className="text-violet-300">
                B: {selectedRow.rightSizeBytes !== null ? formatRestoreBytes(selectedRow.rightSizeBytes) : '—'}
                {!selectedRow.isDirectory && selectedRow.rightModifiedMs !== null
                  ? ` (${formatDate(selectedRow.rightModifiedMs)})`
                  : ''}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
