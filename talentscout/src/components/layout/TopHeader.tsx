import React from 'react';
import {
  Download,
  Menu,
  PanelLeftOpen,
  PanelRightOpen,
  Sparkles,
} from 'lucide-react';
import { Button } from '../ui/primitives';

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

interface TopHeaderProps {
  breadcrumbs: BreadcrumbItem[];
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  showExport?: boolean;
  onExpandLeft: () => void;
  onOpenMobileLeft: () => void;
  onExpandRight: () => void;
  onOpenMobileRight: () => void;
  onExport?: () => void;
}

export function TopHeader({
  breadcrumbs,
  leftCollapsed,
  rightCollapsed,
  showExport,
  onExpandLeft,
  onOpenMobileLeft,
  onExpandRight,
  onOpenMobileRight,
  onExport,
}: TopHeaderProps) {
  return (
    <header className="h-14 px-5 sm:px-8 flex items-center justify-between gap-4 border-b border-[#E4E7EC] dark:border-[#1E212B] bg-white dark:bg-[#06070A] shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileLeft}
          aria-label="Open navigation menu"
          className="lg:hidden h-8 w-8 inline-flex items-center justify-center rounded-md text-[#475467] hover:bg-[#F1F3F6] dark:text-[#A1A9B8] dark:hover:bg-[#171B24] shrink-0 cursor-pointer"
        >
          <Menu className="h-4 w-4" />
        </button>

        {leftCollapsed && (
          <button
            type="button"
            onClick={onExpandLeft}
            aria-label="Expand sidebar"
            className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-md text-[#475467] hover:bg-[#F1F3F6] dark:text-[#A1A9B8] dark:hover:bg-[#171B24] shrink-0 cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[14px] min-w-0 overflow-hidden">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${crumb.label}-${idx}`}>
                {idx > 0 && (
                  <span
                    className="hidden sm:inline text-[#98A2B3] dark:text-[#666E7F] shrink-0"
                    aria-hidden="true"
                  >
                    /
                  </span>
                )}
                {crumb.onClick && !isLast ? (
                  <button
                    type="button"
                    onClick={crumb.onClick}
                    className="hidden sm:inline text-[#667085] hover:text-[#101828] dark:text-[#C4CAD6] dark:hover:text-white transition-colors truncate cursor-pointer"
                  >
                    {crumb.label}
                  </button>
                ) : (
                  <span
                    className={
                      isLast
                        ? 'font-medium text-[#101828] dark:text-white truncate'
                        : 'hidden sm:inline text-[#667085] dark:text-[#C4CAD6] truncate'
                    }
                  >
                    {crumb.label}
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {showExport && onExport && (
          <Button
            variant="outline"
            size="sm"
            onClick={onExport}
            className="h-9 px-4 text-[13px] rounded-lg dark:border-[#2C3140] dark:hover:bg-[#131620]"
          >
            <span>Export PDF</span>
            <Download className="h-3.5 w-3.5" />
          </Button>
        )}

        <button
          type="button"
          onClick={onOpenMobileRight}
          aria-label="Open agent workspace"
          className="xl:hidden h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#D0D5DD] dark:border-[#242938] text-xs font-medium text-[#344054] dark:text-[#D0D5DF] hover:bg-[#F1F3F6] dark:hover:bg-[#171B24] whitespace-nowrap cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#5E83EA]" />
          <span>Agent</span>
        </button>

        {rightCollapsed && (
          <button
            type="button"
            onClick={onExpandRight}
            aria-label="Expand agent panel"
            className="hidden xl:inline-flex h-8 w-8 items-center justify-center rounded-md text-[#475467] hover:bg-[#F1F3F6] dark:text-[#A1A9B8] dark:hover:bg-[#171B24] shrink-0 cursor-pointer"
          >
            <PanelRightOpen className="h-4 w-4" />
          </button>
        )}
      </div>
    </header>
  );
}
