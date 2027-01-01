import { Calendar, Columns3, List } from 'lucide-react';
import { NavLink } from 'react-router-dom';

const VIEWS = [
  { to: '/board', label: 'Board', icon: Columns3 },
  { to: '/admin-leads', label: 'List', icon: List },
  { to: '/calendar', label: 'Calendar', icon: Calendar },
];

/** The three views of the marketing team's leads. Board and calendar are the same pages that the staff use. */
export default function LeadViewTabs() {
  return (
    <nav aria-label="Lead views" className="flex w-full rounded-xl border border-slate-200 bg-white p-1 md:w-fit">
      {VIEWS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-[13px] font-semibold md:flex-none md:py-1.5 ${
              isActive ? 'bg-slate-200 text-slate-900' : 'text-slate-600 hover:text-slate-900'
            }`
          }
        >
          <Icon size={15} /> {label}
        </NavLink>
      ))}
    </nav>
  );
}
