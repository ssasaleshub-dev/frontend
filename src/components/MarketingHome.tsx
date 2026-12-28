import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import brandLogo from '../assets/brand-logo.jpg';
import { useAuth } from '../context/AuthContext';
import { getDisplayName, getRoleBadgeInfo } from '../utils/rbac';

/** What the marketing team sees after signing in, in place of the staff pages. It has no pages yet. */
export default function MarketingHome() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOutside = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [menuOpen]);

  // The addresses of the staff pages lead back here
  if (pathname !== '/') return <Navigate to="/" replace />;

  const name = getDisplayName(user);
  const signOut = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#f2f2f7] font-sans text-slate-900 antialiased">
      <header className="app-topbar sticky top-0 z-40 flex items-center justify-between border-b border-black/[0.08] bg-white px-4 py-3 shadow-2xs sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <img src={brandLogo} alt="" className="h-8 w-8 rounded-xl border border-black/[0.06] object-cover" />
          <h1 className="truncate text-sm font-bold tracking-tight">SSA SalesHub CRM</h1>
        </div>
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="Account"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            {user?.imageUrl ? (
              <img src={user.imageUrl} alt="" className="h-8 w-8 rounded-full border border-slate-200 object-cover" />
            ) : (
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#eaecf0] text-xs font-semibold uppercase text-[#344054]">{name[0]}</span>
            )}
            <span className="hidden sm:block">
              <span className="block text-xs font-semibold leading-tight">{name}</span>
              <span className="mt-0.5 block text-[11px] leading-tight text-slate-500">{getRoleBadgeInfo(user).displayText}</span>
            </span>
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_12px_40px_rgba(0,0,0,0.16)]">
              <p className="truncate border-b border-black/[0.05] px-4 py-3 text-xs font-semibold">{name}</p>
              <button
                type="button"
                onClick={signOut}
                className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-xs font-medium text-[#ff3b30] hover:bg-[#ff3b30]/[0.06] cursor-pointer"
              >
                <LogOut size={14} />
                Log Out
              </button>
            </div>
          )}
        </div>
      </header>
      <main className="grid flex-1 place-items-center p-6 text-center">
        <div>
          <p className="text-[17px] font-semibold">Welcome, {name}</p>
          <p className="mt-1 text-[13px] text-slate-500">Your pages are not ready yet.</p>
        </div>
      </main>
    </div>
  );
}
