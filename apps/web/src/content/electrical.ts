/** Electrical roles shown on the Electrical services page and offered on its quote form. */

/** Catalogue slug electrical enquiries are filed under. */
export const ELECTRICAL_CATEGORY_SLUG = 'electrical';

export type RoleGroup = 'all' | 'core' | 'ops';

export const ELECTRICAL_ROLES: {
  role: string;
  group: Exclude<RoleGroup, 'all'>;
  badge: string;
  scope: string;
  detail: string;
}[] = [
  {
    role: 'Electrician',
    group: 'core',
    badge: 'Core Trade',
    scope: 'Wiring, fittings, DB and panel work.',
    detail:
      'Handles distribution board work, electrical fittings, wiring execution, and general site electrical tasks.',
  },
  {
    role: 'Maintenance electrician',
    group: 'ops',
    badge: 'Shift & AMC',
    scope: 'Preventive and breakdown maintenance on shift.',
    detail:
      'Keeps ongoing site operations running with scheduled preventive checks and rapid fault/breakdown response.',
  },
  {
    role: 'Panel technician',
    group: 'core',
    badge: 'Panels & MCC',
    scope: 'LT panels, MCCs and control wiring.',
    detail:
      'Focused on low-tension panels, motor control centres, control circuits, and panel commissioning/upkeep.',
  },
  {
    role: 'Wireman',
    group: 'core',
    badge: 'Cabling & Conduit',
    scope: 'Conduit, cabling and termination.',
    detail:
      'Executes conduit routing, cable laying, dressing, and terminations across commercial and site layouts.',
  },
  {
    role: 'Electrical supervisor',
    group: 'ops',
    badge: 'Site & Safety',
    scope: 'Site supervision and safety.',
    detail:
      'Coordinates electrical crew workflow, checks workmanship and site safety compliance, and supports daily operations.',
  },
  {
    role: 'Helper',
    group: 'ops',
    badge: 'Crew Support',
    scope: 'Support for electrical crews.',
    detail:
      'Assists electricians, wiremen, and panel technicians with material handling, shifting, and site prep.',
  },
];

export const ENGAGEMENT_DURATIONS = ['Daily', 'Weekly', 'Monthly'] as const;
