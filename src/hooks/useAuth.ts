import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export function useAuth(onSignedOut?: () => void) {
  const [user, setUser] = useState<User | null>(null);
  const callback = useRef(onSignedOut);
  callback.current = onSignedOut;

  useEffect(() => {
    if (!supabase) return;
    // Don't call other Supabase methods inside this listener (it can deadlock).
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') callback.current?.();
      setUser(session?.user ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return user;
}
