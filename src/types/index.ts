export interface VocationalSchoolDay {
  dayOfWeek: number; // 1 = Monday, ..., 5 = Friday
  type: 'full' | 'half';
}

export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  agency_number?: string | null;
  phone_extension?: string | null; // New
  webhook_secret?: string | null; // New for Apple Shortcuts
  monthly_goal?: number | null; // New: Revenue Goal
  yearly_goal?: number | null;
  total_vacation_days?: number | null; // New: Vacation days per year
  avatar_url: string | null;
  roles: string[];
  /** Vorgesetzte: dürfen Abwesenheiten genehmigen */
  supervisor_ids?: string[];
  /** Azubis: Chef, dessen Kunden sie bearbeiten dürfen */
  boss_id?: string | null;
  address?: string | null;
  /** Eigener Terminbuchungslink, z. B. Calendly */
  booking_url?: string | null;
  is_approved?: boolean;
  phone?: string | null;
  created_at: string;
  is_vocational_student?: boolean;
  vocational_school_days?: VocationalSchoolDay[];
};

export type Parcel = {
  id: string;
  recipient_id: string;
  created_by: string;
  carrier: string | null;
  tracking_number?: string | null; // New
  location: string;
  status: 'pending' | 'collected' | 'expected';
  collected_at: string | null;
  created_at: string;
  profiles?: Profile; // Recipient profile
};

export type Callback = {
  id: string;
  created_at: string;
  created_by: string;
  customer_name: string;
  phone: string | null;
  topic: string | null;
  priority: 'normal' | 'high';
  status: 'open' | 'in_progress' | 'done';
  assigned_to: string | null;
  completed_at: string | null;
  completed_by: string | null;
  creator?: Profile;
  assignee?: Profile;
  completer?: Profile;
};

export type UserStatus = {
  id: string;
  user_id: string;
  status: 'office' | 'remote' | 'break' | 'meeting' | 'driving' | 'school' | 'vacation' | 'sick' | 'off' | 'seminar';
  message: string | null;
  updated_at: string;
  profiles?: Profile; // Joined profile data
};

export type Booking = {
  id: string;
  resource_name: string;
  user_id: string;
  start_time: string;
  end_time: string;
  title: string;
  created_at: string;
  profiles?: Profile;
};

export type Absence = {
  id: string;
  user_id: string;
  type: 'vacation' | 'sick_leave' | 'other' | 'seminar' | 'school';
  start_date: string;
  end_date: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  profiles?: Profile;
  note?: string; // New: Reason for 'other'
  is_recurring?: boolean; // New: For 'school'
  recurrence_interval?: 'weekly' | 'biweekly' | 'monthly'; // New
  deduct_vacation_days?: boolean | null;
  used_days?: number | null; // New: Manual override for used vacation days
  certificate_url?: string;
  signature_url?: string;
  approved_by?: string | null;
  approved_at?: string | null;
  approver_signature_url?: string | null;
  half_day?: boolean | null;
};

export type Post = {
  id: string;
  user_id: string;
  title: string;
  content: string;
  type: 'announcement' | 'task';
  created_at: string;
  profiles?: Profile;
};

export type Poll = {
  id: string;
  created_by: string;
  question: string;
  is_active: boolean;
  created_at: string;
  profiles?: Profile;
  options?: PollOption[];
  votes?: PollVote[];
};

export type PollOption = {
  id: string;
  poll_id: string;
  text: string;
};

export type PollVote = {
  id: string;
  poll_id: string;
  option_id: string;
  user_id: string;
  created_at: string;
};

export type Document = {
  id: string;
  title: string;
  content: string | null;
  file_path: string | null;
  file_type: 'text' | 'file';
  created_by: string;
  created_at: string;
  updated_at: string;
  creator?: Profile;
  shares?: DocumentShare[];
};

export type DocumentShare = {
  id: string;
  document_id: string;
  user_id: string;
  created_at: string;
  profile?: Profile;
};

export type ProductionEntry = {
  id: string;
  user_id: string;
  managed_by: string | null;
  submission_date: string;
  policy_number: string | null;
  customer_name: string;
  customer_firstname: string | null;
  category: string;
  sub_category: string | null;
  start_date: string | null;
  payment_method: string | null;
  duration: number | null;
  net_premium: number | null;
  gross_premium: number | null;
  commission_rate: number | null;
  valuation_sum: number | null;
  commission_amount: number | null;
  liability_rate: number | null;
  status: 'submitted' | 'policed' | 'cancelled';
  policing_date: string | null;
  commission_received_date: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  cancel_note?: string | null;
  /** Ablaufdatum (Plausibilität der Laufzeit bei Leben/BU) */
  end_date?: string | null;
  /** 'statement' = Betrag aus der Vermittlerabrechnung übernommen, wird bei Neuberechnung nicht überschrieben */
  amount_source?: 'calculated' | 'statement' | null;
  notes: string | null;
  created_at: string;
  profiles?: Profile; // The closer (user_id)
  manager?: Profile; // The manager (managed_by)
};

/** Importierte Vermittlerabrechnung (ein PDF); Kontoauszüge als JSON */
export type CommissionStatement = {
  id: string;
  user_id: string;
  agent_number: string;
  statement_date: string;
  ma_id: string | null;
  extracts: import('@/lib/statementParser').Extract[];
  checks: import('@/lib/statementParser').Check[];
  created_at: string;
};

/** Detailposten einer Vermittlerabrechnung (eine Buchung, Rate oder Korrektur je Vertrag) */
export type CommissionItem = {
  id: string;
  statement_id: string;
  user_id: string;
  booking_no: string;
  booking_month: string | null;
  company_code: string | null;
  policy_raw: string;
  policy_norm: string;
  customer_raw: string | null;
  line: string | null;
  kind: 'abschluss' | 'courtage' | 'bestandspflege' | 'korrektur';
  trigger: string | null;
  return_reason: string | null;
  payment_method: string | null;
  start_date: string | null;
  end_date: string | null;
  application_date: string | null;
  due_date: string | null;
  period_from: string | null;
  period_to: string | null;
  plate: string | null;
  duration_years: number | null;
  yearly_premium: number | null;
  courtage_base: number | null;
  courtage_rate: number | null;
  amount_paid: number;
  amount_reserve: number;
  tariffs: import('@/lib/statementParser').Tariff[];
  entry_id: string | null;
  status: 'open' | 'ignored' | 'stock';
};
