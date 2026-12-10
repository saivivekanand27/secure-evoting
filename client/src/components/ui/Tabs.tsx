import { useState, type KeyboardEvent, type ReactNode } from 'react';

export function Tabs({ tabs }: { tabs: Array<{ id: string; label: string; content: ReactNode }> }) {
  const [active, setActive] = useState(tabs[0]?.id);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    let next = index;
    if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    const nextTab = tabs[next];
    if (!nextTab) return;
    setActive(nextTab.id);
    document.getElementById(`tab-${nextTab.id}`)?.focus();
  };

  return (
    <div>
      <div role="tablist" aria-label="Election sections" className="flex overflow-x-auto border-b border-slate-200">
        {tabs.map((tab, index) => (
          <button key={tab.id} id={`tab-${tab.id}`} role="tab" aria-selected={active === tab.id} aria-controls={`panel-${tab.id}`} tabIndex={active === tab.id ? 0 : -1} onKeyDown={(event) => handleKeyDown(event, index)} onClick={() => setActive(tab.id)} className={`shrink-0 border-b-2 px-4 py-3 text-sm font-medium ${active === tab.id ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{tab.label}</button>
        ))}
      </div>
      {tabs.map((tab) => active === tab.id ? <div key={tab.id} id={`panel-${tab.id}`} role="tabpanel" aria-labelledby={`tab-${tab.id}`} className="pt-5">{tab.content}</div> : null)}
    </div>
  );
}
