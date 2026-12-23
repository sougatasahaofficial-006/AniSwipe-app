import { useEffect, useState } from 'react';
import { Layers, Bookmark, Compass, User } from 'lucide-react';
import { useAniSwipeStore } from './hooks/useAniSwipeStore';
import { supabase } from './lib/supabase';
import AuthModal from './components/AuthModal';
import Swipe from './screens/Swipe';
import MyList from './screens/MyList';
import Discover from './screens/Discover';
import Profile from './screens/Profile';

const TABS = [
  ['Swipe', Layers, Swipe],
  ['My List', Bookmark, MyList],
  ['Discover', Compass, Discover],
  ['Profile', User, Profile],
] as const;

const hasRecoveryUrl = () =>
  window.location.pathname === '/reset-password' ||
  window.location.hash.includes('type=recovery') ||
  new URLSearchParams(window.location.search).get('type') === 'recovery';

export default function App() {
  const store = useAniSwipeStore();
  const [tab, setTab] = useState(0);
  const [recoveryOpen, setRecoveryOpen] = useState(hasRecoveryUrl);

  useEffect(() => {
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryOpen(true);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const closeRecovery = () => {
    setRecoveryOpen(false);
    if (hasRecoveryUrl()) {
      window.history.replaceState({}, document.title, '/');
    }
  };

  const Screen = TABS[tab][2];

  return (
    <div className="relative mx-auto flex h-[100dvh] max-w-md flex-col overflow-hidden px-4 pt-[env(safe-area-inset-top)]">
      <div className="orb -left-20 top-10 bg-purple-600" />
      <div className="orb -right-24 top-1/3 bg-cyan-500" />
      <div className="orb bottom-0 left-0 bg-indigo-600" />
      <div className="orb -bottom-20 right-0 bg-fuchsia-600" />

      <main className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-2">
        <Screen store={store} />
      </main>

      <nav className="glass relative mb-[max(.75rem,env(safe-area-inset-bottom))] grid grid-cols-4 rounded-full p-1.5">
        {TABS.map(([name, Icon], i) => (
          <button
            key={name}
            onClick={() => setTab(i)}
            className={`flex flex-col items-center rounded-full py-1.5 text-xs ${
              tab === i
                ? 'bg-white/10 text-purple-300 shadow-[0_0_18px_#a855f766]'
                : 'text-white/50'
            }`}
          >
            <Icon size={22} />
            {name}
          </button>
        ))}
      </nav>

      {recoveryOpen && <AuthModal initialRecovery={true} onClose={closeRecovery} />}
    </div>
  );
}