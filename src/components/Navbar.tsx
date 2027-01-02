import React from 'react';
import { 
  FolderSync, 
  Terminal, 
  Calendar, 
  Trash2, 
  Scale, 
  Palette,
  Sparkles,
  Languages
} from 'lucide-react';
import { ThemeId, THEMES, THEME_LIST } from '../themes';
import appLogo from '../assets/robocopy.png';
import { AutoUpdateModal } from './AutoUpdateModal';
import { AppLanguage, t } from '../utils/i18n';
import { UiMode } from '../utils/integritySummary';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  currentThemeId: ThemeId;
  onThemeChange: (themeId: ThemeId) => void;
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  uiMode: UiMode;
  onUiModeChange: (mode: UiMode) => void;
  onOpenEasyWizard?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  currentThemeId,
  onThemeChange,
  language,
  onLanguageChange,
  uiMode,
  onUiModeChange,
  onOpenEasyWizard,
}) => {
  const _currentTheme = THEMES[currentThemeId] || THEMES.grey;
  void _currentTheme;

  const navItems = [
    { id: 'designer', label: t(language, 'nav.designer'), icon: FolderSync },
    { id: 'runner', label: t(language, 'nav.runner'), icon: Terminal },
    { id: 'scheduler', label: t(language, 'nav.scheduler'), icon: Calendar },
    { id: 'cleanup', label: t(language, 'nav.cleanup'), icon: Trash2 },
    { id: 'help_license', label: t(language, 'nav.help_license'), icon: Scale },
  ];

  return (
    <header className="sticky top-0 z-50 backdrop-blur-md bg-slate-900/90 dark:bg-slate-950/90 border-b border-slate-800 text-slate-100 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          
          {/* Logo */}
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setActiveTab('designer')}>
            <div className="w-10 h-10 rounded-xl overflow-hidden shadow-lg shadow-blue-500/20 bg-slate-900 border border-slate-700/80 flex items-center justify-center p-0.5 shrink-0">
              <img 
                src={appLogo} 
                alt="RoboBackup Studio" 
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-bold text-lg tracking-tight text-white">RoboBackup</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 font-semibold border border-blue-500/30">Studio</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-semibold border border-emerald-500/30 font-mono">v2.28.5</span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">{t(language, 'brand.subtitle')}</p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="hidden md:flex space-x-1 lg:space-x-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30 shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-blue-400' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Easy Wizard + Language + AutoUpdate + Theme */}
          <div className="flex items-center space-x-2">
            {onOpenEasyWizard && (
              <button
                type="button"
                onClick={onOpenEasyWizard}
                className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-bold border border-indigo-400/40 shadow-sm transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                title={t(language, 'nav.easy_wizard')}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>{t(language, 'nav.easy_wizard')}</span>
              </button>
            )}

            {/* KO / EN Language Switcher */}
            <div className="flex items-center p-0.5 rounded-xl bg-slate-950/70 border border-slate-800" title={t(language, 'nav.lang_label')}>
              <Languages className="w-3.5 h-3.5 text-cyan-400 ml-1.5 mr-1 hidden xl:block" />
              {(['ko', 'en'] as AppLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onLanguageChange(code)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold uppercase transition-colors cursor-pointer ${
                    language === code
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            {/* Simple / Expert Progressive Disclosure Switcher (v2.28.1) */}
            <div className="flex items-center p-0.5 rounded-xl bg-slate-950/70 border border-slate-800" data-testid="ui-mode-switcher">
              {(['simple', 'expert'] as UiMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUiModeChange(mode)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    uiMode === mode
                      ? mode === 'simple'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t(language, mode === 'simple' ? 'ui_mode.simple' : 'ui_mode.expert')}
                </button>
              ))}
            </div>

            {/* Auto Update Modal Trigger */}
            <AutoUpdateModal language={language} />

            <div className="flex items-center p-1 rounded-xl bg-slate-950/70 border border-slate-800 shadow-inner">
            <div className="hidden lg:flex items-center pl-1.5 pr-2 text-[11px] font-semibold text-slate-400">
              <Palette className="w-3.5 h-3.5 mr-1 text-blue-400" />
              <span>{t(language, 'nav.theme')}</span>
            </div>
            <div className="flex items-center space-x-1">
              {THEME_LIST.map((tItem) => {
                const isSelected = tItem.id === currentThemeId;
                const themeLabel = t(language, `theme.${tItem.id}` as const);
                return (
                  <button
                    key={tItem.id}
                    onClick={() => onThemeChange(tItem.id)}
                    className={`flex items-center space-x-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isSelected
                        ? tItem.id === 'white'
                          ? 'bg-blue-600 text-white shadow-md'
                          : tItem.id === 'beige'
                            ? 'bg-amber-600 text-white shadow-md'
                            : tItem.id === 'dark'
                              ? 'bg-zinc-800 text-white border border-zinc-600 shadow-md'
                              : 'bg-slate-700 text-white border border-slate-600 shadow-md'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                    title={themeLabel}
                  >
                    <span className="text-[11px]">{tItem.icon}</span>
                    <span>{themeLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        </div>

        {/* Mobile Nav */}
        <div className="md:hidden flex overflow-x-auto py-2 border-t border-slate-800 space-x-1 no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  isActive ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
};

