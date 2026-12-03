import { useEffect, useState } from 'react';
import { PageHeader, Segmented, Button, IconButton } from '@/components/ui';
import { HeroPanel } from '@/components/ui/hero';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { format, startOfWeek, addDays, startOfMonth, endOfMonth, endOfWeek, isSameMonth, isSameDay, addMonths, subMonths, isToday } from 'date-fns';
import { de } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Plus, Clock, MapPin, AlignLeft, Filter, Calendar as CalendarIcon, List, TentTree, ClipboardList } from 'lucide-react';
import { useCustomerDirectory } from '@/components/customers/useCustomerDirectory';
import { CustomerPicker } from '@/components/customers/CustomerPicker';
import { CustomerBrief } from '@/components/customers/CustomerBrief';
import { cn } from '@/utils/cn';
import { Modal } from '@/components/Modal';
import { toast } from 'react-hot-toast';
import { getHolidayName } from '@/utils/dateUtils';

// Simple Event type
type CalendarEvent = {
  id: string;
  title: string;
  description?: string;
  start_time: string;
  end_time: string;
  user_id: string;
  location?: string;
  customer_id?: string | null;
  color?: string; // 'blue', 'red', 'green', 'yellow'
  type?: 'event' | 'absence' | 'booking' | 'parcel';
  profiles?: {
      full_name: string;
      avatar_url?: string;
  }
};

export const GeneralCalendar = () => {
  const { user } = useStore();
  // Termin mit Kunde verknüpfen, dann gibt es eine Gesprächsvorbereitung
  const { customers: directory } = useCustomerDirectory();
  const [eventCustomerId, setEventCustomerId] = useState<string | null>(null);
  const [briefFor, setBriefFor] = useState<{ id: string; when: string } | null>(null);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [draggingEvent, setDraggingEvent] = useState<CalendarEvent | null>(null);
  const [activeFilters, setActiveFilters] = useState<string[]>(['blue', 'green', 'yellow', 'red', 'purple']);
  
  // Form State
  const [eventTitle, setEventTitle] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [eventStart, setEventStart] = useState('09:00');
  const [eventEnd, setEventEnd] = useState('10:00');
  const [eventLocation, setEventLocation] = useState('');
  const [eventColor, setEventColor] = useState('blue');

  const fetchEvents = async () => {
    // Determine fetch range based on view mode
    let start, end;
    if (viewMode === 'month') {
        start = startOfWeek(startOfMonth(currentDate), { weekStartsOn: 1 }).toISOString();
        end = endOfWeek(endOfMonth(currentDate), { weekStartsOn: 1 }).toISOString();
    } else {
        start = startOfWeek(currentDate, { weekStartsOn: 1 }).toISOString();
        end = endOfWeek(currentDate, { weekStartsOn: 1 }).toISOString();
    }

    // 1. Calendar Events
    let calendarData;
    const { data: dataWithProfiles, error: calError } = await supabase
        .from('calendar_events')
        .select('*, profiles(full_name, avatar_url)')
        .lte('start_time', end)
        .gte('end_time', start);

    if (calError && calError.message.includes('relationship')) {
        const { data: dataSimple } = await supabase
            .from('calendar_events')
            .select('*')
            .lte('start_time', end)
            .gte('end_time', start);
        calendarData = dataSimple;
    } else if (calError) {
        console.error('Error fetching calendar events:', calError);
        toast.error(`DB Error: ${calError.message}`);
    } else {
        calendarData = dataWithProfiles;
    }

    // 2. Absences
    const { data: absenceData } = await supabase
        .rpc('team_absences')
        .select('*, profiles(full_name, avatar_url)')
        .eq('status', 'approved')
        .lte('start_date', end.slice(0, 10))
        .gte('end_date', start.slice(0, 10));

    // 3. Bookings (Filtered to exclude duplicates if any, though ID check handles it)
    const { data: bookingData } = await supabase
        .from('bookings')
        .select('*, profiles(full_name, avatar_url)')
        .lte('start_time', end)
        .gte('end_time', start);

    // 4. Parcels
    const { data: parcelData } = await supabase
        .from('parcels')
        .select('*')
        .eq('status', 'expected')
        .gte('created_at', start)
        .lte('created_at', end);


    const allEvents: CalendarEvent[] = [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    calendarData?.forEach((e: any) => {
        allEvents.push({
            id: e.id,
            title: e.title,
            start_time: e.start_time,
            end_time: e.end_time,
            user_id: e.user_id,
            color: e.color || 'blue',
            type: 'event',
            profiles: e.profiles
        });
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    absenceData?.forEach((a: any) => {
        let d = new Date(a.start_date);
        const endDate = new Date(a.end_date);
        if (d > endDate) return;
        while (d <= endDate) {
            allEvents.push({
                id: `${a.id}-${d.toISOString()}`,
                title: `Urlaub: ${a.profiles?.full_name}`,
                start_time: d.toISOString(),
                end_time: d.toISOString(),
                user_id: a.user_id,
                color: 'green',
                type: 'absence',
                profiles: a.profiles
            });
            d = addDays(d, 1);
        }
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    bookingData?.forEach((b: any) => {
        allEvents.push({
            id: b.id,
            title: `Raum: ${b.resource_name} (${b.title})`,
            start_time: b.start_time,
            end_time: b.end_time,
            user_id: b.user_id,
            color: 'yellow',
            type: 'booking',
            profiles: b.profiles
        });
    });
    
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    parcelData?.forEach((p: any) => {
        allEvents.push({
            id: p.id,
            title: `Paket: ${p.carrier}`,
            start_time: p.created_at,
            end_time: p.created_at,
            user_id: p.recipient_id || '',
            color: 'red',
            type: 'parcel'
        });
    });

    setEvents(allEvents.filter(ev => activeFilters.includes(ev.color || 'blue')));
  };

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const debouncedFetch = () => {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => {
            fetchEvents();
        }, 500);
    };

    fetchEvents();
    
    const sub1 = supabase.channel('cal_1').on('postgres_changes', { event: '*', schema: 'public', table: 'calendar_events' }, debouncedFetch).subscribe();
    const sub2 = supabase.channel('cal_2').on('postgres_changes', { event: '*', schema: 'public', table: 'absences' }, debouncedFetch).subscribe();
    const sub3 = supabase.channel('cal_3').on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, debouncedFetch).subscribe();
    const sub4 = supabase.channel('cal_4').on('postgres_changes', { event: '*', schema: 'public', table: 'parcels' }, debouncedFetch).subscribe();

    return () => { 
        clearTimeout(timeoutId);
        supabase.removeChannel(sub1);
        supabase.removeChannel(sub2);
        supabase.removeChannel(sub3);
        supabase.removeChannel(sub4);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDate, viewMode, activeFilters]);

  const handleCreateOrUpdateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);

    try {
        const startDateTime = new Date(selectedDate);
        const [sh, sm] = eventStart.split(':').map(Number);
        startDateTime.setHours(sh, sm);

        const endDateTime = new Date(selectedDate);
        const [eh, em] = eventEnd.split(':').map(Number);
        endDateTime.setHours(eh, em);

        if (editingEvent) {
            const { error } = await supabase.from('calendar_events').update({
                title: eventTitle,
                description: eventDesc,
                start_time: startDateTime.toISOString(),
                end_time: endDateTime.toISOString(),
                location: eventLocation,
                color: eventColor,
                customer_id: eventCustomerId,
            }).eq('id', editingEvent.id);
            if (error) throw error;
            toast.success('Aktualisiert');
        } else {
            const { error } = await supabase.from('calendar_events').insert({
                title: eventTitle,
                description: eventDesc,
                start_time: startDateTime.toISOString(),
                end_time: endDateTime.toISOString(),
                location: eventLocation,
                color: eventColor,
                customer_id: eventCustomerId,
                user_id: user.id
            });
            if (error) throw error;
            toast.success('Erstellt');
        }

        setIsModalOpen(false);
        setEditingEvent(null);
        resetForm();
        fetchEvents();
    } catch (error) {
        console.error(error);
        toast.error('Fehler beim Speichern.');
    } finally {
        setSubmitting(false);
    }
  };

  const handleDeleteEvent = async () => {
      if (!editingEvent) return;
      
      toast((t) => (
          <div className="flex flex-col gap-2">
              <span className="font-semibold">Termin wirklich löschen?</span>
              <div className="flex gap-2">
                  <button 
                      onClick={async () => {
                          toast.dismiss(t.id);
                          setSubmitting(true);
                          try {
                              const { error } = await supabase.from('calendar_events').delete().eq('id', editingEvent.id);
                              if (error) throw error;
                              toast.success('Gelöscht');
                              setIsModalOpen(false);
                              setEditingEvent(null);
                              resetForm();
                              fetchEvents();
                          } catch (error) {
                              console.error(error);
                              toast.error('Fehler');
                          } finally {
                              setSubmitting(false);
                          }
                      }}
                      className="bg-red-500 text-white px-3 py-1 rounded-lg text-sm hover:bg-red-600"
                  >
                      Löschen
                  </button>
                  <button 
                      onClick={() => toast.dismiss(t.id)}
                      className="bg-gray-100 text-gray-700 px-3 py-1 rounded-lg text-sm hover:bg-gray-200"
                  >
                      Abbrechen
                  </button>
              </div>
          </div>
      ), { duration: 5000 });
  };

  const handleDrop = async (e: React.DragEvent, day: Date, hour: number) => {
      e.preventDefault();
      if (!draggingEvent || !user) return;

      const durationMs = new Date(draggingEvent.end_time).getTime() - new Date(draggingEvent.start_time).getTime();
      const newStart = new Date(day);
      newStart.setHours(hour, 0, 0, 0);
      const newEnd = new Date(newStart.getTime() + durationMs);

      const updatedEvent = { ...draggingEvent, start_time: newStart.toISOString(), end_time: newEnd.toISOString() };
      setEvents(prev => prev.map(ev => ev.id === draggingEvent.id ? updatedEvent : ev));
      setDraggingEvent(null);

      try {
          const { error } = await supabase.from('calendar_events').update({
              start_time: newStart.toISOString(),
              end_time: newEnd.toISOString()
          }).eq('id', draggingEvent.id);
          if (error) throw error;
          toast.success('Verschoben');
      } catch (error) {
          console.error(error);
          toast.error('Fehler');
          fetchEvents();
      }
  };

  const resetForm = () => {
      setEventTitle('');
      setEventDesc('');
      setEventStart('09:00');
      setEventEnd('10:00');
      setEventLocation('');
      setEventCustomerId(null);
      setEventColor('blue');
  };

  const openNewEventModal = (date: Date, startTime?: string, endTime?: string) => {
      setEditingEvent(null);
      setSelectedDate(date);
      setEventTitle('');
      setEventDesc('');
      setEventLocation('');
      setEventCustomerId(null);
      setEventColor('blue');
      
      if (startTime && endTime) {
          setEventStart(startTime);
          setEventEnd(endTime);
      } else {
          setEventStart('09:00');
          setEventEnd('10:00');
      }
      setIsModalOpen(true);
  };

  const openEditModal = (event: CalendarEvent) => {
      if (event.type !== 'event') return;
      setEditingEvent(event);
      setSelectedDate(new Date(event.start_time));
      setEventTitle(event.title);
      setEventDesc(event.description || '');
      setEventStart(format(new Date(event.start_time), 'HH:mm'));
      setEventEnd(format(new Date(event.end_time), 'HH:mm'));
      setEventLocation(event.location || '');
      setEventCustomerId(event.customer_id || null);
      setEventColor(event.color || 'blue');
      setIsModalOpen(true);
  };

  const toggleFilter = (color: string) => {
      setActiveFilters(prev => 
          prev.includes(color) ? prev.filter(c => c !== color) : [...prev, color]
      );
  };

  const CATEGORIES = [
      { id: 'blue', label: 'Allgemein', color: 'bg-blue-500', text: 'text-blue-600', bg: 'bg-blue-50' },
      { id: 'green', label: 'Urlaub', color: 'bg-green-500', text: 'text-green-600', bg: 'bg-green-50' },
      { id: 'yellow', label: 'Meeting', color: 'bg-yellow-500', text: 'text-yellow-600', bg: 'bg-yellow-50' },
      { id: 'red', label: 'Wichtig', color: 'bg-red-500', text: 'text-red-600', bg: 'bg-red-50' },
      { id: 'purple', label: 'Extern', color: 'bg-purple-500', text: 'text-purple-600', bg: 'bg-purple-50' },
  ];

  const renderHeader = () => {
    const prev = () => (viewMode === 'month' ? setCurrentDate(subMonths(currentDate, 1)) : setCurrentDate(addDays(currentDate, -7)));
    const next = () => (viewMode === 'month' ? setCurrentDate(addMonths(currentDate, 1)) : setCurrentDate(addDays(currentDate, 7)));
    return (
      <div className="space-y-5">
        <PageHeader
          className="mb-0 sm:mb-0"
          title="Kalender"
          description="Termine des Teams, Urlaube und Feiertage auf einen Blick."
          actions={
            <>
              <Segmented
                value={viewMode}
                onChange={(v) => setViewMode(v as 'month' | 'week')}
                options={[
                  { value: 'month', label: 'Monat', icon: CalendarIcon },
                  { value: 'week', label: 'Woche', icon: List },
                ]}
              />
              <Button icon={Plus} onClick={() => openNewEventModal(new Date())}>Termin anlegen</Button>
            </>
          }
        />
        {(() => {
          const now = new Date();
          const today = events.filter(e => isSameDay(new Date(e.start_time), now)).sort((a, b) => a.start_time.localeCompare(b.start_time));
          const timed = today.filter(e => !e.type || e.type === 'event' || e.type === 'booking');
          const next = timed.find(e => new Date(e.start_time) >= now);
          const away = today.filter(e => e.type === 'absence');
          const holiday = getHolidayName(now);
          return (
            <HeroPanel aria-label="Heute">
              <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
                <button type="button" onClick={() => { setCurrentDate(now); setSelectedDate(now); }} className="flex items-center gap-5 text-left focus-visible:outline-none">
                  <span className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl bg-brand-600 text-white ">
                    <span className="text-xs font-semibold uppercase tracking-wide">{format(now, 'MMM', { locale: de }).replace('.', '')}</span>
                    <span className="font-display text-5xl font-semibold leading-none">{format(now, 'd')}</span>
                  </span>
                  <span>
                    <span className="block text-sm text-gray-500 dark:text-gray-400">{format(now, 'EEEE', { locale: de })}{holiday ? `, ${holiday}` : ''}</span>
                    <span className="mt-1 block font-display text-4xl font-semibold leading-tight">
                      {timed.length === 0 ? 'Keine Termine' : `${timed.length} ${timed.length === 1 ? 'Termin' : 'Termine'} heute`}
                    </span>
                    {away.length > 0 && <span className="mt-1 block text-sm text-gray-600 dark:text-gray-300">{away.length} {away.length === 1 ? 'Person' : 'Personen'} abwesend</span>}
                  </span>
                </button>
                {next && (
                  <button type="button" onClick={() => (next.type === "booking" ? undefined : openEditModal(next))} className="rounded-2xl bg-gray-100 dark:bg-white/5 px-5 py-4 text-left ring-1 ring-gray-200 dark:ring-white/10 transition-colors hover:bg-gray-200 dark:hover:bg-white/10 sm:ml-auto sm:max-w-sm">
                    <span className="block text-xs text-gray-500 dark:text-gray-400">Als Nächstes um {format(new Date(next.start_time), 'HH:mm')}</span>
                    <span className="mt-1 block truncate font-display text-xl font-semibold">{next.title}</span>
                    {next.location && <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-600 dark:text-gray-300"><MapPin className="h-3 w-3" /> {next.location}</span>}
                  </button>
                )}
              </div>
            </HeroPanel>
          );
        })()}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1">
            <IconButton icon={ChevronLeft} label={viewMode === 'month' ? 'Vorheriger Monat' : 'Vorherige Woche'} onClick={prev} />
            <h2 className="min-w-[11rem] text-center font-display text-xl font-semibold capitalize text-gray-900 dark:text-white">
              {viewMode === 'month' ? format(currentDate, 'MMMM yyyy', { locale: de }) : `Kalenderwoche ${format(currentDate, 'w', { locale: de })}`}
            </h2>
            <IconButton icon={ChevronRight} label={viewMode === 'month' ? 'Nächster Monat' : 'Nächste Woche'} onClick={next} />
            <button type="button" onClick={() => setCurrentDate(new Date())} className="btn-ghost btn-sm ml-1">Heute</button>
          </div>
          <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Kategorien filtern">
            <Filter className="mr-1 h-4 w-4 shrink-0 text-gray-400" />
            {CATEGORIES.map(cat => {
              const on = activeFilters.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleFilter(cat.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                    on ? 'border-gray-200 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100' : 'border-transparent text-gray-400 line-through'
                  )}
                >
                  <span className={cn('h-2 w-2 rounded-full', cat.color, !on && 'opacity-40')} />
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderDays = () => {
    const days = [];
    const dateFormat = "EEEEEE";
    const startDate = startOfWeek(currentDate, { weekStartsOn: 1 });

    for (let i = 0; i < 7; i++) {
      days.push(
        <div key={i} className="py-2.5 text-center text-xs font-medium text-gray-500">
          {format(addDays(startDate, i), dateFormat, { locale: de })}
        </div>
      );
    }
    return <div className="grid grid-cols-7 rounded-t-2xl border border-b-0 border-gray-200 bg-white dark:border-gray-700/70 dark:bg-gray-800">{days}</div>;
  };

  const renderCells = () => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });

    const rows = [];
    let days = [];
    let day = startDate;

    while (day <= endDate) {
      for (let i = 0; i < 7; i++) {
        const cloneDay = day;
        const formattedDate = format(day, "d");
        const isWknd = day.getDay() === 0 || day.getDay() === 6;
        const holidayName = getHolidayName(day);
        const isHoliday = !!holidayName;

        const dayEvents = events.filter(e => isSameDay(new Date(e.start_time), day));

        days.push(
          <div
            key={day.toString()}
            className={cn(
                "min-h-[6.5rem] sm:min-h-[7.5rem] p-1.5 sm:p-2 transition-colors relative group border-t border-r border-gray-100 dark:border-gray-700/60 hover:bg-gray-50/60 dark:hover:bg-gray-700/20",
                !isSameMonth(day, monthStart) && "opacity-40",
                (isWknd || isHoliday) && isSameMonth(day, monthStart) && "bg-gray-50/80 dark:bg-gray-900/30",
                
                i === 6 && "border-r-0" // No right border for last column
            )}
            onClick={() => setSelectedDate(cloneDay)}
          >
            <div className="flex justify-center mb-2">
                <span className={cn(
                    "text-sm font-medium w-8 h-8 flex items-center justify-center rounded-full transition-all",
                    isToday(day) 
                        ? "bg-brand-600 text-white" 
                        : "text-gray-700 dark:text-gray-300 group-hover:bg-gray-100 dark:group-hover:bg-gray-700",
                    isHoliday && !isToday(day) ? "text-red-500 dark:text-red-400" : ""
                )}>
                    {formattedDate}
                </span>
            </div>
            
            <div className="space-y-1.5">
                {isHoliday && (
                    <div className="text-[11px] px-2 py-1 rounded-full border bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800/30 flex items-center gap-1.5 shadow-sm">
                        <TentTree className="w-3 h-3 shrink-0" />
                        <span className="truncate font-medium">{holidayName}</span>
                    </div>
                )}
                {dayEvents.slice(0, 3).map(ev => (
                    <div 
                        key={ev.id} 
                        className={cn(
                            "text-[11px] px-2 py-1 rounded-full cursor-pointer hover:brightness-95 transition-all truncate flex items-center gap-1.5 shadow-sm",
                            ev.color === 'red' ? "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-200" :
                            ev.color === 'green' ? "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-200" :
                            ev.color === 'yellow' ? "bg-yellow-50 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-200" :
                            ev.color === 'purple' ? "bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-200" :
                            "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-200"
                        )}
                        onClick={(e) => { e.stopPropagation(); openEditModal(ev); }}
                    >
                        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", 
                            ev.color === 'red' ? "bg-red-400" :
                            ev.color === 'green' ? "bg-green-400" :
                            ev.color === 'yellow' ? "bg-yellow-400" :
                            ev.color === 'purple' ? "bg-purple-400" :
                            "bg-blue-400"
                        )} />
                        <span className="truncate font-medium">{ev.title}</span>
                    </div>
                ))}
                {dayEvents.length > 3 && (
                    <div className="text-[10px] text-gray-400 pl-2 font-medium">+ {dayEvents.length - 3} weitere</div>
                )}
            </div>
            
            {/* Hover Plus */}
            <button 
                onClick={(e) => { e.stopPropagation(); openNewEventModal(cloneDay); }}
                className="hidden sm:flex absolute bottom-2 right-2 w-6 h-6 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 opacity-0 group-hover:opacity-100 transition-all"
            >
                <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        );
        day = addDays(day, 1);
      }
      rows.push(
        <div key={day.toString()} className="grid grid-cols-7">
          {days}
        </div>
      );
      days = [];
    }
    return <div className="overflow-hidden rounded-b-2xl border border-gray-200 bg-white dark:border-gray-700/70 dark:bg-gray-800">{rows}</div>;
  };

  const renderWeekView = () => {
      const startDate = startOfWeek(currentDate, { weekStartsOn: 1 });
      const days = [];
      
      for (let i = 0; i < 7; i++) {
          const d = addDays(startDate, i);
          days.push(
              <div key={i} className="flex-1 text-center py-4 min-w-[120px] border-b border-gray-100 dark:border-gray-800">
                  <div className="text-xs font-semibold text-gray-400 mb-1">{format(d, 'EEE', { locale: de })}</div>
                  <div className={cn(
                      "text-xl font-bold w-10 h-10 flex items-center justify-center rounded-full mx-auto transition-all",
                      isToday(d) ? "bg-indigo-600 text-white shadow-lg" : "text-gray-900 dark:text-white"
                  )}>
                      {format(d, 'd')}
                  </div>
              </div>
          );
      }

      const hours = Array.from({ length: 16 }, (_, i) => i + 6);
      
      return (
          <div className="flex flex-col h-[calc(100vh-250px)] bg-white dark:bg-gray-900 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden">
              <div className="overflow-x-auto flex-1 flex flex-col custom-scrollbar">
                  <div className="min-w-[800px] flex flex-col flex-1">
                      <div className="flex sticky top-0 z-30 bg-white/95 dark:bg-gray-900/95 border-b border-gray-100 dark:border-gray-800">
                          <div className="w-16 flex-shrink-0"></div>
                          {days}
                      </div>

                      <div className="flex-1 relative">
                          <div className="flex relative min-h-[960px]">
                              <div className="w-16 flex-shrink-0 bg-gray-50/50 dark:bg-gray-800/20 z-20 sticky left-0 border-r border-gray-100 dark:border-gray-800">
                                  {hours.map(hour => (
                                      <div key={hour} className="h-[60px] text-xs font-medium text-gray-400 text-right pr-3 pt-3">
                                          {hour}:00
                                      </div>
                                  ))}
                              </div>

                              {Array.from({ length: 7 }).map((_, dayIdx) => {
                                  const currentDay = addDays(startDate, dayIdx);
                                  const dayEvents = events.filter(e => isSameDay(new Date(e.start_time), currentDay));
                                  const holidayName = getHolidayName(currentDay);
                                  const isHoliday = !!holidayName;

                                  return (
                                      <div key={dayIdx} className="flex-1 border-r border-gray-50 dark:border-gray-800/50 last:border-r-0 relative group min-w-[120px]">
                                          {isHoliday && (
                                              <div className="absolute top-0 left-0 right-0 z-10 px-2 py-1 text-center bg-red-50/80 dark:bg-red-900/20 text-red-700 dark:text-red-400 text-xs font-bold border-b border-red-100 dark:border-red-900/30">
                                                  🎉 {holidayName}
                                              </div>
                                          )}
                                          {hours.map(hour => (
                                              <div 
                                                  key={hour} 
                                                  className="h-[60px] border-b border-gray-50 dark:border-gray-800/30"
                                                  onDragOver={(e) => e.preventDefault()}
                                                  onDrop={(e) => handleDrop(e, currentDay, hour)}
                                              />
                                          ))}

                                          {!draggingEvent && (
                                              <div 
                                                  className="absolute inset-0 z-0"
                                                  onClick={(e) => {
                                                      const rect = e.currentTarget.getBoundingClientRect();
                                                      const y = e.clientY - rect.top;
                                                      
                                                      const startHour = 6;
                                                      const totalMinutes = y; // 1px = 1min logic
                                                      
                                                      const clickedHour = startHour + Math.floor(totalMinutes / 60);
                                                      const clickedMinutes = Math.floor(totalMinutes % 60);
                                                      
                                                      // Round to nearest 15 minutes
                                                      const roundedMinutes = Math.floor(clickedMinutes / 15) * 15;
                                                      
                                                      const date = new Date(currentDay);
                                                      date.setHours(clickedHour, roundedMinutes, 0, 0);
                                                      
                                                      const startStr = format(date, 'HH:mm');
                                                      const endStr = format(new Date(date.getTime() + 60 * 60 * 1000), 'HH:mm'); // +1 hour default duration
                                                      
                                                      openNewEventModal(date, startStr, endStr);
                                                  }}
                                              />
                                          )}

                                          {dayEvents.map(ev => {
                                              const start = new Date(ev.start_time);
                                              const end = new Date(ev.end_time);
                                              const startHour = start.getHours() + start.getMinutes() / 60;
                                              const endHour = end.getHours() + end.getMinutes() / 60;
                                              const top = (startHour - 6) * 60;
                                              const height = Math.max((endHour - startHour) * 60, 24);

                                              if (top < 0) return null;

                                              return (
                                                  <div
                                                      key={ev.id}
                                                      draggable={ev.type === 'event'}
                                                      onDragStart={() => setDraggingEvent(ev)}
                                                      onClick={(e) => { e.stopPropagation(); openEditModal(ev); }}
                                                      className={cn(
                                                          "absolute left-1 right-1 rounded-2xl px-3 py-1.5 text-xs cursor-pointer transition-all shadow-sm z-10 overflow-hidden group hover:scale-[1.02] hover:border-gray-300 dark:hover:border-gray-600 hover:z-20 border-l-4",
                                                          draggingEvent?.id === ev.id ? "opacity-50" : "",
                                                          ev.color === 'red' ? "bg-red-50 text-red-700 border-red-400 dark:bg-red-900/30 dark:text-red-200" :
                                                          ev.color === 'green' ? "bg-green-50 text-green-700 border-green-400 dark:bg-green-900/30 dark:text-green-200" :
                                                          ev.color === 'yellow' ? "bg-yellow-50 text-yellow-700 border-yellow-400 dark:bg-yellow-900/30 dark:text-yellow-200" :
                                                          ev.color === 'purple' ? "bg-purple-50 text-purple-700 border-purple-400 dark:bg-purple-900/30 dark:text-purple-200" :
                                                          "bg-blue-50 text-blue-700 border-blue-400 dark:bg-blue-900/30 dark:text-blue-200"
                                                      )}
                                                      style={{ top: `${top}px`, height: `${height}px` }}
                                                  >
                                                      <div className="font-semibold truncate">{ev.title}</div>
                                                      <div className="flex items-center gap-1 opacity-80 text-[10px] mt-0.5">
                                                          <Clock className="w-3 h-3" />
                                                          <span className="truncate">{format(start, 'HH:mm')} - {format(end, 'HH:mm')}</span>
                                                      </div>
                                                  </div>
                                              );
                                          })}
                                      </div>
                                  );
                              })}
                          </div>
                      </div>
                  </div>
              </div>
          </div>
      );
  };

  return (
    <div className="space-y-6">
        {renderHeader()}
        {viewMode === 'month' ? (
            <>
                <div>
                  {renderDays()}
                  {renderCells()}
                </div>
            </>
        ) : (
            renderWeekView()
        )}

        <Modal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            title={editingEvent ? 'Termin Details' : `Termin am ${format(selectedDate, 'dd.MM.yyyy')}`}
        >
            <form onSubmit={handleCreateOrUpdateEvent} className="space-y-5">
                {editingEvent && editingEvent.profiles && (
                    <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl mb-4">
                        {editingEvent.profiles.avatar_url ? (
                            <img src={editingEvent.profiles.avatar_url} alt="" className="w-10 h-10 rounded-full object-cover ring-2 ring-white dark:ring-gray-700" />
                        ) : (
                            <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-sm ring-2 ring-white dark:ring-gray-700">
                                {editingEvent.profiles.full_name?.substring(0, 2).toUpperCase()}
                            </div>
                        )}
                        <div>
                            <p className="text-sm font-semibold text-gray-900 dark:text-white">Erstellt von</p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">{editingEvent.profiles.full_name || 'Unbekannt'}</p>
                        </div>
                    </div>
                )}
                <div>
                    <label className="block text-xs font-semibold text-gray-500 mb-1.5">Titel</label>
                    <input
                        required
                        type="text"
                        value={eventTitle}
                        onChange={e => setEventTitle(e.target.value)}
                        className="w-full rounded-xl border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
                        placeholder="Meeting, Deadline, etc."
                    />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-semibold text-gray-500 mb-1.5">Von</label>
                        <div className="relative">
                            <Clock className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                            <input
                                type="time"
                                value={eventStart}
                                onChange={e => setEventStart(e.target.value)}
                                className="w-full rounded-xl border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
                            />
                        </div>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-gray-500 mb-1.5">Bis</label>
                        <div className="relative">
                            <Clock className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                            <input
                                type="time"
                                value={eventEnd}
                                onChange={e => setEventEnd(e.target.value)}
                                className="w-full rounded-xl border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
                            />
                        </div>
                    </div>
                </div>

                <div>
                    <label htmlFor="event-customer" className="block text-xs font-semibold text-gray-500 mb-1.5">Kunde</label>
                    <CustomerPicker id="event-customer" customers={directory} value={eventCustomerId} onChange={setEventCustomerId} />
                    {editingEvent && eventCustomerId && (
                        <button
                            type="button"
                            onClick={() => setBriefFor({ id: eventCustomerId, when: `${editingEvent.title} · ${format(new Date(editingEvent.start_time), "EEE, dd.MM. 'um' HH:mm", { locale: de })}` })}
                            className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
                        >
                            <ClipboardList className="h-4 w-4" /> Gesprächsvorbereitung öffnen
                        </button>
                    )}
                </div>

                <div>
                    <label className="block text-xs font-semibold text-gray-500 mb-1.5">Ort</label>
                    <div className="relative">
                        <MapPin className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                        <input
                            type="text"
                            value={eventLocation}
                            onChange={e => setEventLocation(e.target.value)}
                            className="w-full rounded-xl border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
                            placeholder="Konferenzraum, Online, etc."
                        />
                    </div>
                </div>

                <div>
                    <label className="block text-xs font-semibold text-gray-500 mb-1.5">Beschreibung</label>
                    <div className="relative">
                        <AlignLeft className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                        <textarea
                            rows={3}
                            value={eventDesc}
                            onChange={e => setEventDesc(e.target.value)}
                            className="w-full rounded-xl border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all resize-none"
                            placeholder="Details zum Termin..."
                        />
                    </div>
                </div>

                <div>
                    <label className="block text-xs font-semibold text-gray-500 mb-2">Kategorie</label>
                    <div className="flex gap-2 flex-wrap">
                        {CATEGORIES.map(cat => (
                            <button
                                key={cat.id}
                                type="button"
                                onClick={() => setEventColor(cat.id)}
                                className={cn(
                                    "px-4 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all",
                                    eventColor === cat.id 
                                        ? `bg-white border-transparent ring-2 ring-${cat.color.split('-')[1]}-500 shadow-md transform scale-105` 
                                        : "bg-gray-50 dark:bg-gray-800 border-transparent hover:bg-gray-100"
                                )}
                            >
                                <span className={cn("w-2.5 h-2.5 rounded-full", cat.color)} />
                                {cat.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex justify-between mt-8 pt-4 border-t border-gray-100 dark:border-gray-800">
                    {editingEvent ? (
                        <button 
                            type="button" 
                            onClick={handleDeleteEvent} 
                            disabled={submitting}
                            className="px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                        >
                            Löschen
                        </button>
                    ) : <div />}
                    
                    <div className="flex gap-3">
                        <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-xl transition-colors">Abbrechen</button>
                        <button type="submit" disabled={submitting} className="px-6 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-all">
                            {editingEvent ? 'Speichern' : 'Erstellen'}
                        </button>
                    </div>
                </div>
            </form>
        </Modal>
        <CustomerBrief customerId={briefFor?.id || null} when={briefFor?.when} onClose={() => setBriefFor(null)} />
    </div>
  );
};
