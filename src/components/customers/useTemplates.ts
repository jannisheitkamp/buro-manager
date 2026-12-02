import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { STARTER_TEMPLATES, type Template } from '@/lib/templates';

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

/** Die drei Beispielvorlagen für eine Person anlegen */
export async function seedStarterTemplates(userId: string) {
  const { error } = await supabase.from('message_templates').insert(STARTER_TEMPLATES.map((t) => ({ ...t, owner: userId })));
  if (error) console.error('Beispielvorlagen konnten nicht angelegt werden:', error);
  return !error;
}
