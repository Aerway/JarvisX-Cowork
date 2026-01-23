import { useState, ReactNode } from "react";

interface SkillAccordionProps {
  title: string;
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  children: ReactNode;
}

export function SkillAccordion({ title, enabled, onToggle, children }: SkillAccordionProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl border border-ink-900/10 overflow-hidden">
      {/* 头部 */}
      <div
        className="flex items-center justify-between px-4 py-3 bg-surface-secondary cursor-pointer hover:bg-surface-tertiary transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2">
          <svg
            viewBox="0 0 24 24"
            className={`h-4 w-4 text-ink-500 transition-transform duration-200 ${expanded ? "rotate-90" : ""}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M9 18l6-6-6-6" />
          </svg>
          <span className="text-sm font-medium text-ink-700">{title}</span>
        </div>
        
        {/* 开关 */}
        <button
          role="switch"
          aria-checked={enabled}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(!enabled);
          }}
          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
            enabled ? "bg-accent" : "bg-ink-900/20"
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
              enabled ? "translate-x-5" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {/* 内容 */}
      {expanded && (
        <div className="px-4 py-3 border-t border-ink-900/10 space-y-3 bg-surface">
          {children}
        </div>
      )}
    </div>
  );
}
