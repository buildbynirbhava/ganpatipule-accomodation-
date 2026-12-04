'use client';

import { useEffect, useRef, useState } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export type RealtimeConnectionState = 'connected' | 'connecting' | 'disconnected';

interface UseRealtimeSyncOptions {
  channelName: string;
  tables: Array<'bed_slot_status' | 'zones' | 'sleeping_slots' | 'map_positions' | 'desk_presence'>;
  deskFilter?: string;
  onSyncNeeded: (table: string) => void;
  enabled?: boolean;
}

export function useRealtimeSync({
  channelName,
  tables,
  deskFilter,
  onSyncNeeded,
  enabled = true,
}: UseRealtimeSyncOptions): RealtimeConnectionState {
  const [status, setStatus] = useState<RealtimeConnectionState>('connecting');
  const callbackRef = useRef(onSyncNeeded);
  callbackRef.current = onSyncNeeded;

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tablesKey = tables.join(',');

  useEffect(() => {
    if (!enabled) {
      setStatus('disconnected');
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setStatus('disconnected');
      return;
    }

    setStatus('connecting');
    const channel = supabase.channel(channelName);

    const scheduleSync = (table: string) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        callbackRef.current(table);
      }, 120);
    };

    for (const table of tables) {
      const filterConfig =
        deskFilter && table === 'desk_presence'
          ? { filter: `desk_id=eq.${deskFilter}` }
          : {};

      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          ...filterConfig,
        },
        () => {
          scheduleSync(table);
        }
      );
    }

    channel.subscribe((subStatus) => {
      if (subStatus === 'SUBSCRIBED') {
        setStatus('connected');
      } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT' || subStatus === 'CLOSED') {
        setStatus('disconnected');
      } else {
        setStatus('connecting');
      }
    });

    const handleOnline = () => {
      scheduleSync('reconnect');
    };
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('online', handleOnline);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelName, tablesKey, deskFilter, enabled]);

  return status;
}
