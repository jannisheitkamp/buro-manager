const ROLE_LABELS: Record<string, string> = { admin: 'Admin', employee: 'Mitarbeiter', selbststaendig: 'Selbstständig' };

/** Rolle lesbar: bekannte auf Deutsch, Gruppen als „Gruppe …“ */
export const formatRole = (role: string) =>
  ROLE_LABELS[role] || role.replace(/^gruppe_/, 'Gruppe ').replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
