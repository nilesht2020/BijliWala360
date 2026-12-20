import type { UserType, WorkQueueKey } from '@bijliwala/contracts';
import {
  Banknote,
  BarChart3,
  Bell,
  Briefcase,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CalendarRange,
  ClipboardList,
  Clock,
  Coins,
  CreditCard,
  FileSignature,
  FileText,
  Home,
  Image,
  KeyRound,
  Network,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  LayoutTemplate,
  LineChart,
  Megaphone,
  MessageSquareText,
  MessageSquareWarning,
  Package,
  Plane,
  Receipt,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  Store,
  SlidersHorizontal,
  Target,
  UserCheck,
  UserRound,
  Users,
  Wallet,
  Globe,
  MapPinned,
} from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/app/auth';
import { AdminShell, type NavBadge } from '@/components/layout/admin-shell';
import { useRegistrationGate } from '@/features/providers/registration-gate';
import { ProviderBand, useProviderCounts } from '@/components/layout/provider-band';
import { AppShell, ProviderMobileLayout, PublicLayout, type NavItem } from '@/components/layout/shells';
import { useWorkQueue } from '@/features/admin/dashboard-api';
import { EmptyState, PageHeader } from '@/components/layout/page-parts';
import { Skeleton } from '@/components/ui/primitives';

export const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/verification', label: 'Verification', icon: ShieldCheck, permission: 'registration.verify' },
  { to: '/admin/enquiries', label: 'Enquiries', icon: ClipboardList, permission: 'enquiry.manage' },
  { to: '/admin/companies', label: 'Companies', icon: Building2, permission: 'company.read' },
  { to: '/admin/jobs', label: 'Jobs', icon: Briefcase, permission: 'job.read' },
  { to: '/admin/work-orders', label: 'Work orders', icon: FileSignature, permission: 'work_order.read' },
  {
    to: '/admin/allocation-proposals',
    label: 'Approvals',
    icon: UserCheck,
    permissions: ['allocation.propose', 'allocation.approve'],
  },
  { to: '/admin/assignments', label: 'Assignments', icon: CalendarCheck, permission: 'assignment.read' },
  { to: '/admin/attendance', label: 'Attendance', icon: Clock, permission: 'attendance.correct' },
  { to: '/admin/leave', label: 'Leave', icon: Plane, permission: 'attendance.correct' },
  {
    to: '/admin/complaints',
    label: 'Complaints',
    icon: MessageSquareWarning,
    permission: 'complaint.manage',
  },
  { to: '/admin/invoices', label: 'Invoices', icon: Receipt, permission: 'invoice.read', divider: true },
  { to: '/admin/business-payments', label: 'Client payments', icon: CreditCard, permission: 'payment.read' },
  { to: '/admin/receivables', label: 'Receivables', icon: Landmark, permission: 'invoice.read' },
  { to: '/admin/reconciliation', label: 'Reconciliation', icon: Scale, permission: 'reconciliation.manage' },
  { to: '/admin/payroll', label: 'Payroll', icon: Banknote, permission: 'payroll.read' },
  { to: '/admin/finance', label: 'Registration fees', icon: Wallet, permission: 'payment.read' },
  {
    to: '/admin/catalogue',
    label: 'Catalogue',
    icon: LayoutGrid,
    permission: 'category.manage',
    divider: true,
  },
  { to: '/admin/website', label: 'Website', icon: Globe, permission: 'cms.manage' },
  { to: '/admin/geography', label: 'Locations', icon: MapPinned, permission: 'geo.manage' },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3, permission: 'report.read' },
  { to: '/admin/users', label: 'Users', icon: Users, permission: 'user.read' },
  { to: '/admin/roles', label: 'Roles', icon: KeyRound, permission: 'role.manage' },
  { to: '/admin/departments', label: 'Departments', icon: Network, permission: 'user.read' },
  {
    to: '/admin/privacy-requests',
    label: 'Privacy requests',
    icon: ShieldCheck,
    permission: 'privacy.manage',
  },
  { to: '/admin/audit', label: 'Audit log', icon: ScrollText, permission: 'audit.read' },
  {
    to: '/admin/templates',
    label: 'Message templates',
    icon: MessageSquareText,
    permission: 'template.manage',
  },
  { to: '/admin/settings', label: 'Settings', icon: Settings, permission: 'config.read' },
  ...advertisingNav('Advertisement Management'),
];

/** Advertisement Management section of the admin sidebar (docs/ad-management). */
function advertisingNav(group: string): NavItem[] {
  return [
    {
      to: '/admin/advertising',
      label: 'Dashboard',
      icon: Megaphone,
      permission: 'ad.read',
      end: true,
      group,
    },
    { to: '/admin/advertising/ads', label: 'Advertisements', icon: Image, permission: 'ad.read', group },
    { to: '/admin/advertising/campaigns', label: 'Campaigns', icon: Target, permission: 'ad.read', group },
    { to: '/admin/advertising/packages', label: 'Packages', icon: Package, permission: 'ad.read', group },
    {
      to: '/admin/advertising/advertisers',
      label: 'Advertisers',
      icon: Store,
      permission: 'advertiser.read',
      group,
    },
    {
      to: '/admin/advertising/bookings',
      label: 'Advertiser campaigns',
      icon: BriefcaseBusiness,
      permission: 'ad.read',
      group,
    },
    {
      to: '/admin/advertising/inventory',
      label: 'Inventory',
      icon: CalendarRange,
      permission: 'ad.read',
      group,
    },
    {
      to: '/admin/advertising/payments',
      label: 'Ad payments',
      icon: Coins,
      permission: 'payment.read',
      group,
    },
    {
      to: '/admin/advertising/placements',
      label: 'Placements',
      icon: LayoutTemplate,
      permission: 'ad.read',
      group,
    },
    {
      to: '/admin/advertising/analytics',
      label: 'Analytics',
      icon: LineChart,
      permission: 'ad.analytics.read',
      group,
    },
    {
      to: '/admin/advertising/settings',
      label: 'Settings',
      icon: SlidersHorizontal,
      permission: 'ad.read',
      group,
    },
  ];
}

export const COMPANY_NAV: NavItem[] = [
  { to: '/company', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/company/enquiries', label: 'Enquiries', icon: ClipboardList, permission: 'enquiry.create' },
  { to: '/company/quotations', label: 'Quotations', icon: FileSignature, permission: 'quotation.decide' },
  { to: '/company/jobs', label: 'Jobs', icon: Briefcase, permission: 'job.read' },
  { to: '/company/work-orders', label: 'Work orders', icon: FileSignature, permission: 'work_order.read' },
  { to: '/company/assignments', label: 'Assigned staff', icon: UserCheck, permission: 'assignment.read' },
  { to: '/company/operations', label: 'Daily operations', icon: Clock, permission: 'attendance.review' },
  {
    to: '/company/complaints',
    label: 'Complaints',
    icon: MessageSquareWarning,
    permission: 'complaint.create',
  },
  { to: '/company/invoices', label: 'Invoices', icon: FileText, permission: 'invoice.read' },
  { to: '/company/payments', label: 'Payments', icon: CreditCard, permission: 'payment.read' },
  { to: '/company/sites', label: 'Sites', icon: Building2 },
  { to: '/company/users', label: 'Team', icon: Users, permission: 'company.users.manage' },
];

export const ADVERTISER_NAV: NavItem[] = [
  { to: '/advertiser', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/advertiser/campaigns', label: 'Campaigns', icon: Megaphone },
  { to: '/advertiser/billing', label: 'Billing', icon: Receipt, permission: 'advertiser.billing' },
  { to: '/advertiser/profile', label: 'Business profile', icon: Store },
];

export const PROVIDER_NAV: NavItem[] = [
  { to: '/provider', label: 'Home', icon: Home, end: true },
  { to: '/provider/workers', label: 'Workers', icon: Users, permission: 'worker.manage' },
  { to: '/provider/invitations', label: 'Offers', icon: Bell, permission: 'invitation.respond' },
  { to: '/provider/assignments', label: 'Work', icon: CalendarCheck, permission: 'assignment.read' },
  {
    to: '/provider/earnings',
    label: 'Earnings',
    icon: Banknote,
    permissions: ['profile.self', 'vendor.manage'],
  },
  {
    to: '/provider/leave',
    label: 'Leave',
    icon: Plane,
    permissions: ['attendance.mark', 'attendance.proxy'],
  },
  { to: '/provider/profile', label: 'Profile', icon: UserRound },
  {
    to: '/provider/complaints',
    label: 'Complaints',
    icon: MessageSquareWarning,
    permission: 'complaint.create',
    sideMenuOnly: true,
  },
];

/** Portal each user type lands on after sign-in. */
export function homePathFor(userType: UserType): string {
  switch (userType) {
    case 'ADMIN':
      return '/admin';
    case 'COMPANY':
      return '/company';
    case 'ADVERTISER':
      return '/advertiser';
    default:
      return '/provider';
  }
}

/** Route guard: anonymous users go to /login; users of another portal are redirected to their own. */
export function RequireAuth({
  allow,
  loginPath = '/login',
  children,
}: {
  allow: UserType[];
  loginPath?: string;
  children: JSX.Element;
}) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-3xl space-y-3 p-8" aria-busy>
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (status === 'anonymous' || !user)
    return <Navigate to={loginPath} replace state={{ from: location.pathname }} />;
  if (!allow.includes(user.userType)) return <Navigate to={homePathFor(user.userType)} replace />;
  return children;
}

export function AppHomeRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading') return null;
  return <Navigate to={user ? homePathFor(user.userType) : '/login'} replace />;
}

/** Waiting counts beside Verification and Enquiries, from the dashboard work queue. */
function AdminLayout() {
  const queue = useWorkQueue();
  const count = (keys: WorkQueueKey[]) =>
    (queue.data?.items ?? []).filter((i) => keys.includes(i.key)).reduce((n, i) => n + i.count, 0);
  const badges: Record<string, NavBadge> = {
    '/admin/verification': {
      count: count([
        'REGISTRATIONS_TO_VERIFY',
        'DOCUMENTS_TO_REVIEW',
        'WORKERS_TO_VERIFY',
        'IDENTITY_CONFLICTS',
      ]),
      urgent: true,
    },
    '/admin/enquiries': { count: count(['NEW_ENQUIRIES']) },
  };
  return (
    <AdminShell
      nav={ADMIN_NAV}
      title="Administration"
      notificationsPath="/admin/notifications"
      badges={badges}
    />
  );
}

export const AdminPortal = () => (
  <RequireAuth allow={['ADMIN']} loginPath="/admin/login">
    <AdminLayout />
  </RequireAuth>
);

export const CompanyPortal = () => (
  <RequireAuth allow={['COMPANY']}>
    <AppShell nav={COMPANY_NAV} title="Company" notificationsPath="/company/notifications" />
  </RequireAuth>
);

export const AdvertiserPortal = () => (
  <RequireAuth allow={['ADVERTISER']}>
    <AppShell nav={ADVERTISER_NAV} title="Advertiser" notificationsPath="/advertiser/notifications" />
  </RequireAuth>
);

function ProviderLayout() {
  const { openOffers, canSeeOffers, badges } = useProviderCounts();
  return (
    <ProviderMobileLayout
      nav={PROVIDER_NAV}
      notificationsPath="/provider/notifications"
      band={<ProviderBand openOffers={openOffers} canSeeOffers={canSeeOffers} />}
      badges={badges}
    />
  );
}

/** Pages a provider can open before finishing registration (their data rights and messages). */
const OPEN_BEFORE_REGISTRATION = ['/provider/privacy', '/provider/notifications'];

/** Until registration is submitted, the portal is closed and the user is sent to finish it. */
function RegistrationGate({ children }: { children: JSX.Element }) {
  const { loading, incomplete } = useRegistrationGate();
  const { pathname } = useLocation();
  if (loading)
    return (
      <div className="mx-auto max-w-3xl space-y-3 p-8" aria-busy>
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  if (incomplete && !OPEN_BEFORE_REGISTRATION.some((p) => pathname.startsWith(p)))
    return <Navigate to="/provider/onboarding" replace />;
  return children;
}

export const ProviderPortal = () => (
  <RequireAuth allow={['PROFESSIONAL', 'VENDOR', 'VENDOR_WORKER']}>
    <RegistrationGate>
      <ProviderLayout />
    </RegistrationGate>
  </RequireAuth>
);

/**
 * Provider registration (/provider/onboarding) is signed-in but shown in the public site frame, with the
 * site header and footer, as in the approved BijliWala360 registration design.
 */
export const ProviderRegistrationFrame = () => (
  <RequireAuth allow={['PROFESSIONAL', 'VENDOR', 'VENDOR_WORKER']}>
    <PublicLayout />
  </RequireAuth>
);

/** Placeholder content for portal sections whose modules are delivered in later phases. */
export function SectionPlaceholder({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState
        title="Nothing to show yet"
        description="This section will list your records once they exist."
      />
    </>
  );
}
