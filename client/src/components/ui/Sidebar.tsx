import { type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

export interface SidebarItem {
  label: string;
  href: string;
  icon: ReactNode;
  disabled?: boolean;
  disabledLabel?: string;
}

interface SidebarProps {
  items: SidebarItem[];
  header: ReactNode;
  className?: string;
}

export function Sidebar({ items, header, className = '' }: SidebarProps) {
  const location = useLocation();

  return (
    <aside className={`flex flex-col h-full ${className}`}>
      <div className="p-5 border-b border-white/10">{header}</div>
      <nav className="flex-1 py-4 px-3 space-y-1" role="navigation" aria-label="Sidebar">
        {items.map((item) => {
          const isActive = location.pathname === item.href;

          if (item.disabled) {
            return (
              <div
                key={item.label}
                aria-disabled="true"
                className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm opacity-40 cursor-not-allowed select-none"
              >
                <span className="shrink-0">{item.icon}</span>
                <div className="flex-1 min-w-0">
                  <span>{item.label}</span>
                  {item.disabledLabel && (
                    <span className="block text-xs mt-0.5 opacity-75">{item.disabledLabel}</span>
                  )}
                </div>
              </div>
            );
          }

          return (
            <Link
              key={item.label}
              to={item.href}
              className={`
                flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium btn-transition
                ${
                  isActive
                    ? 'bg-white/10 border-l-[3px] border-current ml-0 pl-[9px]'
                    : 'hover:bg-white/5'
                }
              `.trim()}
            >
              <span className="shrink-0">{item.icon}</span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
