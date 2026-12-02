import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import type { Template } from '@/lib/templates';

/** Eigene Vorlagen laden; fehlt die Tabelle noch, kommt eine leere Liste */
export function useTemplates() {
  const { user } = useStore();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from('message_templates').select('id, name, subject, body, updated_at').eq('owner', user.id).order('name');
    setTemplates((data as Template[]) || []);
    setLoading(false);
  }, [user]);
  useEffect(() => {
    load();
  }, [load]);
  return { templates, loading, reload: load };
}
