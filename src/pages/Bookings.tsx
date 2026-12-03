import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui';
import { PageHeader, Button } from '@/components/ui';
import { HeroPanel, StatusPill } from '@/components/ui/hero';
import { supabase } from '@/lib/supabase';
import { PROFILE_PUBLIC } from '@/lib/profiles';
import { Booking } from '@/types';
import { useStore } from '@/store/useStore';
import { format, parseISO, addDays, startOfDay, isBefore, setHours, setMinutes, isSameDay } from 'date-fns';
import { de } from 'date-fns/locale';
import { Plus, Trash2, Calendar as CalendarIcon, MapPin, Clock, ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { toast } from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';

const RESOURCES = [
    { id: 'Besprechungsraum', label: 'Besprechungsraum', icon: MapPin, color: 'text-indigo-600', bg: 'bg-indigo-100' }
];

export const Bookings = () => {
  const { user } = useStore();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Form state
  const [formData, setFormData] = useState({
    resource_name: RESOURCES[0].id,
    title: '',
    start_time: '09:00',
    end_time: '10:00',
  });

  const fetchBookings = async () => {
    try {
      const start = startOfDay(selectedDate).toISOString();
      const end = addDays(startOfDay(selectedDate), 1).toISOString();

      const { data, error } = await supabase
        .from('bookings')
        .select(`*, profiles(${PROFILE_PUBLIC})`)
        .gte('end_time', start)
        .lt('start_time', end)
        .order('start_time', { ascending: true });

      if (error) throw error;
      setBookings(data || []);
    } catch (error) {
      console.error('Error fetching bookings:', error);
    }
  };

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const debouncedFetch = () => {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => {
            fetchBookings();
        }, 500);
    };

    fetchBookings();

    const subscription = supabase
      .channel('bookings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, debouncedFetch)
      .subscribe();

    return () => {
      clearTimeout(timeoutId);
      supabase.removeChannel(subscription);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate]);

  const handleDelete = async () => {
    if (!deleteId) return;

    try {
      const { error } = await supabase.from('bookings').delete().eq('id', deleteId);
      if (error) throw error;
      toast.success('Buchung storniert.');
      fetchBookings();
    } catch (error) {
      console.error('Error deleting booking:', error);
      toast.error('Fehler beim Löschen der Buchung.');
    } finally {
      setDeleteId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setSubmitting(true);
    try {
      const [startHour, startMinute] = formData.start_time.split(':').map(Number);
      const [endHour, endMinute] = formData.end_time.split(':').map(Number);

      const startDate = setMinutes(setHours(selectedDate, startHour), startMinute);
      const endDate = setMinutes(setHours(selectedDate, endHour), endMinute);

      if (!isBefore(startDate, endDate)) {
        toast.error('Endzeit muss nach der Startzeit liegen.');
        setSubmitting(false);
        return;
      }

      const hasOverlap = bookings.some(b => {
        if (b.resource_name !== formData.resource_name) return false;
        
        const bStart = parseISO(b.start_time);
        const bEnd = parseISO(b.end_time);
        
        return isBefore(startDate, bEnd) && isBefore(bStart, endDate);
      });

      if (hasOverlap) {
        toast.error('Dieser Zeitraum ist bereits belegt.');
        setSubmitting(false);
        return;
      }

      const { error } = await supabase.from('bookings').insert({
        user_id: user.id,
        resource_name: formData.resource_name,
        title: formData.title,
        start_time: startDate.toISOString(),
        end_time: endDate.toISOString(),
      });

      if (error) throw error;

      setIsModalOpen(false);
      setFormData(prev => ({ ...prev, title: '' }));
      fetchBookings();
      toast.success('Erfolgreich gebucht!');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error('Error creating booking:', error);
      if (error.message?.includes('Zeitraum überschneidet')) {
        toast.error('Dieser Zeitraum ist bereits belegt.');
      } else {
        toast.error('Fehler beim Erstellen der Buchung.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const bookingsByResource = RESOURCES.reduce((acc, resource) => {
    acc[resource.id] = bookings.filter(b => b.resource_name === resource.id);
    return acc;
  }, {} as Record<string, Booking[]>);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Räume"
        description="Besprechungsräume und Ausstattung tageweise reservieren."
        actions={
          <>
            <div className="flex items-center rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
              <button type="button" onClick={() => setSelectedDate(d => addDays(d, -1))} className="btn-icon rounded-r-none" aria-label="Vorheriger Tag"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" onClick={() => setSelectedDate(new Date())} className="min-w-[8.5rem] px-2 text-center text-sm font-medium text-gray-900 dark:text-white" title="Heute">
                {format(selectedDate, 'EEE, d. MMM', { locale: de })}
              </button>
              <button type="button" onClick={() => setSelectedDate(d => addDays(d, 1))} className="btn-icon rounded-l-none" aria-label="Nächster Tag"><ChevronRight className="h-4 w-4" /></button>
            </div>
            <Button icon={Plus} onClick={() => setIsModalOpen(true)}>Raum buchen</Button>
          </>
        }
      />

      {(() => {
        const now = new Date();
        const isToday = isSameDay(selectedDate, now);
        const sorted = [...bookings].sort((a, b) => a.start_time.localeCompare(b.start_time));
        const current = isToday ? sorted.find(b => parseISO(b.start_time) <= now && parseISO(b.end_time) > now) : undefined;
        const next = isToday ? sorted.find(b => parseISO(b.start_time) > now) : sorted[0];
        const DAY_START = 7, DAY_END = 19, SPAN = DAY_END - DAY_START;
        const pos = (iso: string) => { const d = parseISO(iso); return Math.min(Math.max(((d.getHours() + d.getMinutes() / 60) - DAY_START) / SPAN, 0), 1) * 100; };
        const nowPos = ((now.getHours() + now.getMinutes() / 60) - DAY_START) / SPAN * 100;
        return (
          <HeroPanel aria-label="Besprechungsraum">
            <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Besprechungsraum{isToday ? ', jetzt' : `, ${format(selectedDate, 'EEEE d. MMMM', { locale: de })}`}</p>
                {isToday ? (
                  <p className={current ? 'mt-1.5 font-display text-6xl font-semibold leading-none tracking-tight text-brand-600 dark:text-brand-400' : 'mt-1.5 font-display text-6xl font-semibold leading-none tracking-tight text-emerald-600 dark:text-emerald-400'}>
                    {current ? 'Belegt' : 'Frei'}
                  </p>
                ) : (
                  <p className="mt-1.5 font-display text-6xl font-semibold leading-none tracking-tight">{bookings.length} {bookings.length === 1 ? 'Buchung' : 'Buchungen'}</p>
                )}
                <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
                  {current ? <>bis {format(parseISO(current.end_time), 'HH:mm')}: {current.title}, {current.profiles?.full_name?.split(' ')[0]}</>
                    : next ? <>Nächste Buchung um {format(parseISO(next.start_time), 'HH:mm')}: {next.title}</>
                    : isToday ? 'Heute keine weiteren Buchungen.' : 'Den ganzen Tag frei.'}
                </p>
              </div>
              {!current && (
                <button type="button" onClick={() => setIsModalOpen(true)} className="inline-flex items-center gap-2 self-start rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white  hover:bg-brand-700 sm:self-auto">
                  <Plus className="h-4 w-4" /> Jetzt buchen
                </button>
              )}
            </div>
            <div className="border-t border-gray-200 dark:border-white/10 px-6 pb-6 pt-5 sm:px-8">
              <div className="relative h-12 rounded-xl bg-gray-100 dark:bg-white/5 ring-1 ring-gray-200 dark:ring-white/10">
                {sorted.map(b => (
                  <div
                    key={b.id}
                    title={`${format(parseISO(b.start_time), 'HH:mm')}–${format(parseISO(b.end_time), 'HH:mm')} ${b.title}`}
                    className={b.user_id === user?.id ? 'absolute inset-y-1.5 overflow-hidden rounded-lg bg-brand-600 px-2 py-1 text-2xs font-semibold text-white' : 'absolute inset-y-1.5 overflow-hidden rounded-lg bg-brand-300/80 px-2 py-1 text-2xs font-semibold text-brand-950'}
                    style={{ left: `${pos(b.start_time)}%`, width: `${Math.max(pos(b.end_time) - pos(b.start_time), 1.5)}%` }}
                  >
                    <span className="block truncate">{b.title}</span>
                  </div>
                ))}
                {isToday && nowPos > 0 && nowPos < 100 && (
                  <div className="absolute -inset-y-1 w-0.5 rounded bg-white " style={{ left: `${nowPos}%` }} aria-hidden />
                )}
              </div>
              <div className="tabular mt-2 flex justify-between text-2xs text-gray-500 dark:text-gray-400">
                {Array.from({ length: SPAN / 2 + 1 }, (_, i) => <span key={i}>{DAY_START + i * 2}:00</span>)}
              </div>
            </div>
          </HeroPanel>
        );
      })()}

      <div className="grid grid-cols-1 gap-6">
        {RESOURCES.map((resource, idx) => {
            const Icon = resource.icon;
            return (
                <motion.div 
                    key={resource.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.1 }}
                    className="card flex h-full flex-col overflow-hidden"
                >
                    <div className="flex items-center gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-700 sm:px-6">
                        <Icon className="h-4 w-4 text-gray-400" />
                        <h2 className="font-display text-lg font-semibold text-gray-900 dark:text-white">Buchungen am {format(selectedDate, 'EEEE, d. MMMM', { locale: de })}</h2>
                        <span className="tabular ml-auto rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-300">{bookingsByResource[resource.id]?.length || 0}</span>
                    </div>
                    <div className="p-5 flex-1 overflow-y-auto max-h-[400px]">
                        {bookingsByResource[resource.id]?.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-40 text-center opacity-60">
                                <Clock className="w-8 h-8 text-gray-300 mb-2" />
                                <p className="text-gray-500 dark:text-gray-400 font-medium text-sm">Verfügbar</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <AnimatePresence>
                                    {bookingsByResource[resource.id]?.map((booking, i) => {
                                        const isOwn = booking.user_id === user?.id;
                                        return (
                                            <motion.div 
                                                key={booking.id}
                                                initial={{ opacity: 0, x: -20 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                transition={{ delay: i * 0.1 }}
                                                className="relative group flex items-start gap-3 bg-white dark:bg-gray-700/40 hover:bg-indigo-50/50 dark:hover:bg-gray-700 p-3 rounded-xl border border-gray-100 dark:border-gray-700 transition-all shadow-sm"
                                            >
                                                {/* Time */}
                                                <div className="flex flex-col items-center justify-center min-w-[60px] border-r border-gray-100 dark:border-gray-600 pr-3 py-1">
                                                    <span className="text-sm font-bold text-gray-900 dark:text-white">
                                                        {format(parseISO(booking.start_time), 'HH:mm')}
                                                    </span>
                                                    <span className="text-[10px] font-medium text-gray-400">
                                                        {format(parseISO(booking.end_time), 'HH:mm')}
                                                    </span>
                                                </div>

                                                {/* Content */}
                                                <div className="flex-1 min-w-0">
                                                    <h3 className="flex items-center gap-2 truncate text-[15px] font-semibold text-gray-900 dark:text-white">{booking.title}{isOwn && <StatusPill tone="amber">Deine</StatusPill>}</h3>
                                                    <div className="flex items-center gap-2 mt-1">
                                                        <Avatar name={booking.profiles?.full_name} src={booking.profiles?.avatar_url} size="xs" className="w-4 h-4 text-[7px] rounded-full ring-1 ring-white dark:ring-gray-800" />
                                                        <span className="text-xs text-gray-500 dark:text-gray-400 truncate">
                                                            {booking.profiles?.full_name}
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* Actions */}
                                                {isOwn && (
                                                    <button 
                                                        onClick={() => setDeleteId(booking.id)}
                                                        className="p-1.5 bg-white dark:bg-gray-800 rounded-lg text-gray-400 hover:text-red-500 shadow-sm border border-gray-100 dark:border-gray-600 opacity-0 group-hover:opacity-100 transition-all absolute right-2 top-2"
                                                        title="Stornieren"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </motion.div>
                                        );
                                    })}
                                </AnimatePresence>
                            </div>
                        )}
                    </div>
                </motion.div>
            );
        })}
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Ressource buchen"
      >
        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-2">
              Was möchtest du buchen?
            </label>
            <div className="grid grid-cols-2 gap-3">
                {RESOURCES.map(r => (
                    <button
                        key={r.id}
                        type="button"
                        onClick={() => setFormData({ ...formData, resource_name: r.id })}
                        className={`p-3 rounded-xl border flex flex-col items-center gap-2 transition-all ${formData.resource_name === r.id ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700'}`}
                    >
                        <r.icon className="w-5 h-5" />
                        <span className="text-xs font-semibold">{r.label}</span>
                    </button>
                ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-500 mb-2">
              Titel / Zweck
            </label>
            <input
              type="text"
              required
              placeholder="z.B. Kundentermin Müller"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              className="w-full rounded-xl border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-500 mb-2">
                Von
              </label>
              <div className="relative">
                  <Clock className="absolute left-3 top-3.5 w-4 h-4 text-gray-400" />
                  <input
                    type="time"
                    required
                    value={formData.start_time}
                    onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                    className="w-full rounded-xl border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
                  />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 mb-2">
                Bis
              </label>
              <div className="relative">
                  <Clock className="absolute left-3 top-3.5 w-4 h-4 text-gray-400" />
                  <input
                    type="time"
                    required
                    value={formData.end_time}
                    onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                    className="w-full rounded-xl border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
                  />
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-3 p-4 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 rounded-2xl text-sm border border-indigo-100 dark:border-indigo-800/50">
            <CalendarIcon className="w-5 h-5" />
            <span>Datum: <strong>{format(selectedDate, 'dd.MM.yyyy')}</strong></span>
          </div>

          <div className="flex justify-end gap-3 mt-8 pt-4 border-t border-gray-100 dark:border-gray-800">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-5 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700 rounded-xl transition-colors"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-all disabled:opacity-50 disabled:scale-100"
            >
              {submitting ? 'Wird gebucht...' : 'Buchen'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        title="Buchung stornieren"
        message="Möchten Sie diese Buchung wirklich stornieren?"
        confirmText="Stornieren"
        isDestructive
      />
    </div>
  );
};
