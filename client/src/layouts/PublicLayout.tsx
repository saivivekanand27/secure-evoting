import { Outlet } from 'react-router-dom';
import { Navbar } from '@/components/ui/Navbar';
import { HelpAssistant } from '@/components/ui/HelpAssistant';

export function PublicLayout() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="bg-slate-800 text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded gradient-primary flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              </div>
              <span className="text-sm font-medium text-slate-300">SecureVote</span>
            </div>
            <p className="text-xs text-center sm:text-right">
              Academic Demonstration Project &bull; Secure E-Voting System &bull; &copy; {new Date().getFullYear()}
            </p>
          </div>
        </div>
      </footer>
      <HelpAssistant />
    </div>
  );
}
