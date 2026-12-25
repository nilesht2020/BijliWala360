import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, useLocation, type RouteObject } from 'react-router-dom';
import { PublicLayout, type NavItem } from '@/components/layout/shells';
import { Skeleton } from '@/components/ui/primitives';
import { BecomeProviderPage } from '@/routes/public/simple-pages';
import {
  ADMIN_NAV,
  ADVERTISER_NAV,
  AdminPortal,
  AdvertiserPortal,
  AppHomeRedirect,
  COMPANY_NAV,
  CompanyPortal,
  PROVIDER_NAV,
  ProviderPortal,
  ProviderRegistrationFrame,
  SectionPlaceholder,
} from '@/routes/portals';

// Route groups are code-split (ARCHITECTURE §8.2).
const HomePage = lazy(() => import('@/routes/public/home'));
const LoginPage = lazy(() => import('@/routes/public/login'));

/** Earlier sign-in portal addresses, kept so old links and bookmarks open the renamed portal. */
const RENAMED_LOGIN_PORTALS: Record<string, string> = {
  client: 'builder-contractor',
  employee: 'technician',
};

/** Sends an old portal address (e.g. /login/employee) to its new one, keeping the query string. */
function RenamedLoginRedirect({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={`/login/${to}${search}`} replace />;
}
const AdminLoginPage = lazy(() => import('@/routes/public/admin-login'));
const ForgotPasswordPage = lazy(() =>
  import('@/routes/public/password-pages').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import('@/routes/public/password-pages').then((m) => ({ default: m.ResetPasswordPage })),
);
const AdminDashboardPage = lazy(() =>
  import('@/routes/admin/dashboard').then((m) => ({ default: m.AdminDashboardPage })),
);
const UsersPage = lazy(() => import('@/routes/admin/users').then((m) => ({ default: m.UsersPage })));
const UserDetailPage = lazy(() =>
  import('@/routes/admin/users').then((m) => ({ default: m.UserDetailPage })),
);
const RolesPage = lazy(() => import('@/routes/admin/roles').then((m) => ({ default: m.RolesPage })));
const PrivacyRequestsPage = lazy(() =>
  import('@/routes/admin/privacy').then((m) => ({ default: m.PrivacyRequestsPage })),
);
const MyPrivacyPage = lazy(() =>
  import('@/routes/shared/privacy').then((m) => ({ default: m.MyPrivacyPage })),
);
const DepartmentsPage = lazy(() =>
  import('@/routes/admin/departments').then((m) => ({ default: m.DepartmentsPage })),
);
const ReportsPage = lazy(() => import('@/routes/admin/reports').then((m) => ({ default: m.ReportsPage })));
const AuditLogPage = lazy(() => import('@/routes/admin/platform').then((m) => ({ default: m.AuditLogPage })));
const SettingsPage = lazy(() => import('@/routes/admin/platform').then((m) => ({ default: m.SettingsPage })));
const TemplatesPage = lazy(() =>
  import('@/routes/admin/platform').then((m) => ({ default: m.TemplatesPage })),
);
const VerificationPage = lazy(() =>
  import('@/routes/admin/onboarding').then((m) => ({ default: m.VerificationPage })),
);
const RegistrationReviewPage = lazy(() =>
  import('@/routes/admin/onboarding').then((m) => ({ default: m.RegistrationReviewPage })),
);
const CatalogAdminPage = lazy(() =>
  import('@/routes/admin/onboarding').then((m) => ({ default: m.CatalogAdminPage })),
);
const ProviderProfilePage = lazy(() =>
  import('@/routes/provider/profile').then((m) => ({ default: m.ProviderProfilePage })),
);
const FinancePage = lazy(() => import('@/routes/admin/onboarding').then((m) => ({ default: m.FinancePage })));
const OnboardingPage = lazy(() =>
  import('@/routes/provider/onboarding').then((m) => ({ default: m.OnboardingPage })),
);
const ProviderHomePage = lazy(() =>
  import('@/routes/provider/pages').then((m) => ({ default: m.ProviderHomePage })),
);
const WorkersPage = lazy(() => import('@/routes/provider/pages').then((m) => ({ default: m.WorkersPage })));
const CategoryPage = lazy(() =>
  import('@/routes/public/service-category').then((m) => ({ default: m.CategoryPage })),
);
const RequestQuotePage = lazy(() => import('@/routes/public/request-quote'));
const AboutPage = lazy(() => import('@/routes/public/about'));
const HowItWorksPage = lazy(() => import('@/routes/public/how-it-works'));
const ContactPage = lazy(() => import('@/routes/public/contact'));
const ServicesPage = lazy(() => import('@/routes/public/services'));
const ServiceEnquiryPage = lazy(() => import('@/routes/public/service-enquiry'));
const ElectricalServicesPage = lazy(() => import('@/routes/public/electrical-services'));
const TechnicalManpowerPage = lazy(() => import('@/routes/public/technical-manpower'));
const HireManpowerPage = lazy(() => import('@/routes/public/hire-manpower'));
const IndustrialManpowerPage = lazy(() => import('@/routes/public/industrial-manpower'));
const CivilMechanicalServicesPage = lazy(() => import('@/routes/public/civil-mechanical-services'));
const SecurityServicesPage = lazy(() => import('@/routes/public/security-services'));
const HvacServicesPage = lazy(() => import('@/routes/public/hvac-services'));
const IndustriesPage = lazy(() => import('@/routes/public/industries'));
const LocationsPage = lazy(() => import('@/routes/public/locations'));
const RefundPolicyPage = lazy(() => import('@/routes/public/refund-policy'));
const TermsAndConditionsPage = lazy(() => import('@/routes/public/terms-and-conditions'));
const PrivacyPolicyPage = lazy(() => import('@/routes/public/privacy-policy'));
const BlogPage = lazy(() => import('@/routes/public/blog'));
const BlogDetailPage = lazy(() => import('@/routes/public/blog-detail'));
const cmsPages = () => import('@/routes/public/cms-page');
const CmsRoute = lazy(() => cmsPages().then((m) => ({ default: m.CmsRoute })));
const CmsOverride = lazy(() => cmsPages().then((m) => ({ default: m.CmsOverride })));
const SitePagePreview = lazy(() =>
  import('@/routes/public/site-page').then((m) => ({ default: m.SitePagePreview })),
);
const company = () => import('@/routes/company/pages');
const CompanyHomePage = lazy(() => company().then((m) => ({ default: m.CompanyHomePage })));
const SitesPage = lazy(() => company().then((m) => ({ default: m.SitesPage })));
const TeamPage = lazy(() => company().then((m) => ({ default: m.TeamPage })));
const CompanyEnquiriesPage = lazy(() => company().then((m) => ({ default: m.EnquiriesPage })));
const NewEnquiryPage = lazy(() => company().then((m) => ({ default: m.NewEnquiryPage })));
const CompanyEnquiryPage = lazy(() => company().then((m) => ({ default: m.CompanyEnquiryPage })));
const CompanyQuotationsPage = lazy(() => company().then((m) => ({ default: m.QuotationsPage })));
const CompanyQuotationPage = lazy(() => company().then((m) => ({ default: m.CompanyQuotationPage })));
const CompanyJobsPage = lazy(() => company().then((m) => ({ default: m.CompanyJobsPage })));
const CompanyJobPage = lazy(() => company().then((m) => ({ default: m.CompanyJobPage })));
const demand = () => import('@/routes/admin/demand');
const CompaniesPage = lazy(() => demand().then((m) => ({ default: m.CompaniesPage })));
const CompanyDetailPage = lazy(() => demand().then((m) => ({ default: m.CompanyDetailPage })));
const EnquiriesInboxPage = lazy(() => demand().then((m) => ({ default: m.EnquiriesInboxPage })));
const AdminEnquiryPage = lazy(() => demand().then((m) => ({ default: m.AdminEnquiryPage })));
const NewQuotationPage = lazy(() => demand().then((m) => ({ default: m.NewQuotationPage })));
const QuotationBuilderPage = lazy(() => demand().then((m) => ({ default: m.QuotationBuilderPage })));
const AdminJobsPage = lazy(() => demand().then((m) => ({ default: m.AdminJobsPage })));
const NewJobPage = lazy(() => demand().then((m) => ({ default: m.NewJobPage })));
const AdminJobPage = lazy(() => demand().then((m) => ({ default: m.AdminJobPage })));
const allocation = () => import('@/routes/admin/allocation');
const WorkOrdersPage = lazy(() => allocation().then((m) => ({ default: m.WorkOrdersPage })));
const WorkOrderPage = lazy(() => allocation().then((m) => ({ default: m.WorkOrderPage })));
const ProposalsQueuePage = lazy(() => allocation().then((m) => ({ default: m.ProposalsQueuePage })));
const ProposalPage = lazy(() => allocation().then((m) => ({ default: m.ProposalPage })));
const AssignmentsAdminPage = lazy(() => allocation().then((m) => ({ default: m.AssignmentsAdminPage })));
const companyWork = () => import('@/routes/company/work');
const CompanyWorkOrdersPage = lazy(() => companyWork().then((m) => ({ default: m.CompanyWorkOrdersPage })));
const CompanyWorkOrderPage = lazy(() => companyWork().then((m) => ({ default: m.CompanyWorkOrderPage })));
const CompanyAssignmentsPage = lazy(() => companyWork().then((m) => ({ default: m.CompanyAssignmentsPage })));
const providerWork = () => import('@/routes/provider/work');
const InvitationsPage = lazy(() => providerWork().then((m) => ({ default: m.InvitationsPage })));
const InvitationPage = lazy(() => providerWork().then((m) => ({ default: m.InvitationPage })));
const MyAssignmentsPage = lazy(() => providerWork().then((m) => ({ default: m.MyAssignmentsPage })));
const MyAssignmentPage = lazy(() => providerWork().then((m) => ({ default: m.MyAssignmentPage })));
const adminExec = () => import('@/routes/admin/execution');
const ComplaintsQueuePage = lazy(() => adminExec().then((m) => ({ default: m.ComplaintsQueuePage })));
const AdminComplaintPage = lazy(() => adminExec().then((m) => ({ default: m.AdminComplaintPage })));
const AttendanceAdminPage = lazy(() => adminExec().then((m) => ({ default: m.AttendanceAdminPage })));
const LeaveQueuePage = lazy(() => adminExec().then((m) => ({ default: m.LeaveQueuePage })));
const execShared = () => import('@/features/execution/components');
const ComplaintsListPage = lazy(() => execShared().then((m) => ({ default: m.ComplaintsListPage })));
const ComplaintDetailPage = lazy(() => execShared().then((m) => ({ default: m.ComplaintDetailPage })));
const NewComplaintPage = lazy(() => execShared().then((m) => ({ default: m.NewComplaintPage })));
const OperationsPage = lazy(() =>
  import('@/routes/company/execution').then((m) => ({ default: m.OperationsPage })),
);
const providerExec = () => import('@/routes/provider/execution');
const LeavePage = lazy(() => providerExec().then((m) => ({ default: m.LeavePage })));
const SiteCheckInPage = lazy(() => providerExec().then((m) => ({ default: m.SiteCheckInPage })));
const ads = () => import('@/routes/admin/ads/pages');
const AdsListPage = lazy(() => ads().then((m) => ({ default: m.AdsListPage })));
const NewAdPage = lazy(() => ads().then((m) => ({ default: m.NewAdPage })));
const EditAdPage = lazy(() => ads().then((m) => ({ default: m.EditAdPage })));
const AdDetailPage = lazy(() => ads().then((m) => ({ default: m.AdDetailPage })));
const AdSettingsPage = lazy(() => ads().then((m) => ({ default: m.AdSettingsPage })));
const website = () => import('@/routes/admin/website');
const WebsitePagesPage = lazy(() => website().then((m) => ({ default: m.WebsitePagesPage })));
const WebsitePageEditor = lazy(() => website().then((m) => ({ default: m.WebsitePageEditor })));
const WebsiteMenusPage = lazy(() => website().then((m) => ({ default: m.WebsiteMenusPage })));
const WebsiteFooterLinksPage = lazy(() => website().then((m) => ({ default: m.WebsiteFooterLinksPage })));
const WebsiteScriptsPage = lazy(() =>
  import('@/routes/admin/website-scripts').then((m) => ({ default: m.WebsiteScriptsPage })),
);
const WebsiteMediaPage = lazy(() => website().then((m) => ({ default: m.WebsiteMediaPage })));
const siteContent = () => import('@/routes/admin/site-content');
const SiteContentListPage = lazy(() => siteContent().then((m) => ({ default: m.SiteContentListPage })));
const SitePageEditorPage = lazy(() =>
  import('@/routes/admin/site-page-editor').then((m) => ({ default: m.SitePageEditorPage })),
);
const SiteContentEditorPage = lazy(() => siteContent().then((m) => ({ default: m.SiteContentEditorPage })));
const GeographyPage = lazy(() =>
  import('@/routes/admin/geography').then((m) => ({ default: m.GeographyPage })),
);
const adAnalytics = () => import('@/routes/admin/ads/analytics');
const AdDashboardPage = lazy(() => adAnalytics().then((m) => ({ default: m.AdDashboardPage })));
const AdAnalyticsPage = lazy(() => adAnalytics().then((m) => ({ default: m.AdAnalyticsPage })));
const adPlacements = () => import('@/routes/admin/ads/placements');
const PlacementsPage = lazy(() => adPlacements().then((m) => ({ default: m.PlacementsPage })));
const PlacementDetailPage = lazy(() => adPlacements().then((m) => ({ default: m.PlacementDetailPage })));
const adCampaigns = () => import('@/routes/admin/ads/campaigns');
const CampaignsPage = lazy(() => adCampaigns().then((m) => ({ default: m.CampaignsPage })));
const CampaignDetailPage = lazy(() => adCampaigns().then((m) => ({ default: m.CampaignDetailPage })));
const PackagesPage = lazy(() =>
  import('@/routes/admin/ads/packages').then((m) => ({ default: m.PackagesPage })),
);
const market = () => import('@/routes/admin/ads/marketplace');
const AdvertisersPage = lazy(() => market().then((m) => ({ default: m.AdvertisersPage })));
const AdvertiserDetailPage = lazy(() => market().then((m) => ({ default: m.AdvertiserDetailPage })));
const AdProductCategoriesPage = lazy(() => market().then((m) => ({ default: m.AdProductCategoriesPage })));
const AdvBookingsPage = lazy(() => market().then((m) => ({ default: m.AdvBookingsPage })));
const AdvBookingPage = lazy(() => market().then((m) => ({ default: m.AdvBookingPage })));
const AdInventoryPage = lazy(() => market().then((m) => ({ default: m.AdInventoryPage })));
const AdPaymentsPage = lazy(() => market().then((m) => ({ default: m.AdPaymentsPage })));
const advertiser = () => import('@/routes/advertiser/pages');
const AdvertiserHomePage = lazy(() => advertiser().then((m) => ({ default: m.AdvertiserHomePage })));
const AdvertiserProfilePage = lazy(() => advertiser().then((m) => ({ default: m.AdvertiserProfilePage })));
const AdvCampaignsPage = lazy(() => advertiser().then((m) => ({ default: m.AdvCampaignsPage })));
const AdvCampaignPage = lazy(() => advertiser().then((m) => ({ default: m.AdvCampaignPage })));
const AdvCampaignFormPage = lazy(() => advertiser().then((m) => ({ default: m.AdvCampaignFormPage })));
const AdvBillingPage = lazy(() => advertiser().then((m) => ({ default: m.AdvBillingPage })));
const AdvertisePage = lazy(() => import('@/routes/public/advertise'));
const financeOps = () => import('@/routes/admin/finance-ops');
const AdminInvoicesPage = lazy(() => financeOps().then((m) => ({ default: m.AdminInvoicesPage })));
const AdminInvoicePage = lazy(() => financeOps().then((m) => ({ default: m.AdminInvoicePage })));
const ReceivablesPage = lazy(() => financeOps().then((m) => ({ default: m.ReceivablesPage })));
const BusinessPaymentsPage = lazy(() => financeOps().then((m) => ({ default: m.BusinessPaymentsPage })));
const BusinessPaymentPage = lazy(() => financeOps().then((m) => ({ default: m.BusinessPaymentPage })));
const ReconciliationPage = lazy(() => financeOps().then((m) => ({ default: m.ReconciliationPage })));
const ReconRunPage = lazy(() => financeOps().then((m) => ({ default: m.ReconRunPage })));
const payroll = () => import('@/routes/admin/payroll');
const PayrollRunsPage = lazy(() => payroll().then((m) => ({ default: m.PayrollRunsPage })));
const PayrollRunPage = lazy(() => payroll().then((m) => ({ default: m.PayrollRunPage })));
const companyFinance = () => import('@/routes/company/finance');
const CompanyInvoicesPage = lazy(() => companyFinance().then((m) => ({ default: m.CompanyInvoicesPage })));
const CompanyInvoicePage = lazy(() => companyFinance().then((m) => ({ default: m.CompanyInvoicePage })));
const CompanyPaymentsPage = lazy(() => companyFinance().then((m) => ({ default: m.CompanyPaymentsPage })));
const EarningsPage = lazy(() =>
  import('@/routes/provider/earnings').then((m) => ({ default: m.EarningsPage })),
);
const NotificationsPage = lazy(() =>
  import('@/routes/shared/notifications').then((m) => ({ default: m.NotificationsPage })),
);

const withSuspense = (node: ReactNode) => (
  <Suspense
    fallback={
      <div className="space-y-3 p-2" aria-busy>
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </div>
    }
  >
    {node}
  </Suspense>
);

/** Portal sections not yet delivered render a placeholder (DEVELOPMENT_PLAN Phases 3-8). */
const placeholders = (nav: NavItem[], implemented: string[]): RouteObject[] =>
  nav
    .filter((item) => !implemented.includes(item.to))
    .map((item) => {
      // '/admin/advertising/campaigns' -> 'advertising/campaigns'; the portal root is the index route.
      const path = item.to.split('/').slice(2).join('/');
      return path
        ? { path, element: <SectionPlaceholder title={item.label} /> }
        : { index: true, element: <SectionPlaceholder title={item.label} /> };
    });

const notificationsRoute: RouteObject = {
  path: 'notifications',
  element: withSuspense(<NotificationsPage />),
};

/** "Privacy and my data" (DPDP), available in every portal. */
const privacyRoute: RouteObject = {
  path: 'privacy',
  element: withSuspense(<MyPrivacyPage />),
};

export const routes: RouteObject[] = [
  {
    element: <PublicLayout />,
    children: [
      // Designed pages: their text is edited in Website › Site content, never by a CMS page here.
      { index: true, element: withSuspense(<HomePage />) },
      { path: 'login', element: withSuspense(<LoginPage />) },
      { path: 'login/:portal', element: withSuspense(<LoginPage />) },
      ...Object.entries(RENAMED_LOGIN_PORTALS).map(([old, to]) => ({
        path: `login/${old}`,
        element: <RenamedLoginRedirect to={to} />,
      })),
      { path: 'admin/login', element: withSuspense(<AdminLoginPage />) },
      { path: 'forgot-password', element: withSuspense(<ForgotPasswordPage />) },
      { path: 'reset-password', element: withSuspense(<ResetPasswordPage />) },
      { path: 'become-a-provider', element: <BecomeProviderPage /> },
      { path: 'request-a-quote', element: withSuspense(<RequestQuotePage />) },
      { path: 'about', element: withSuspense(<AboutPage />) },
      { path: 'how-it-works', element: withSuspense(<HowItWorksPage />) },
      { path: 'contact', element: withSuspense(<ContactPage />) },
      { path: 'services', element: withSuspense(<ServicesPage />) },
      { path: 'service-enquiry', element: withSuspense(<ServiceEnquiryPage />) },
      // Designed landing page; the CMS Services menu links to /electrical-services.
      { path: 'electrical-services', element: withSuspense(<ElectricalServicesPage />) },
      { path: 'services/electrical', element: withSuspense(<ElectricalServicesPage />) },
      { path: 'technical-manpower', element: withSuspense(<TechnicalManpowerPage />) },
      { path: 'hire-manpower', element: withSuspense(<HireManpowerPage />) },
      { path: 'industrial-manpower', element: withSuspense(<IndustrialManpowerPage />) },
      { path: 'civil-mechanical-services', element: withSuspense(<CivilMechanicalServicesPage />) },
      { path: 'security-services', element: withSuspense(<SecurityServicesPage />) },
      { path: 'services/security', element: withSuspense(<SecurityServicesPage />) },
      { path: 'hvac-services', element: withSuspense(<HvacServicesPage />) },
      { path: 'services/hvac', element: withSuspense(<HvacServicesPage />) },
      { path: 'industries', element: withSuspense(<IndustriesPage />) },
      { path: 'locations', element: withSuspense(<LocationsPage />) },
      { path: 'refund-policy', element: withSuspense(<RefundPolicyPage />) },
      { path: 'terms-and-conditions', element: withSuspense(<TermsAndConditionsPage />) },
      { path: 'privacy-policy', element: withSuspense(<PrivacyPolicyPage />) },
      { path: 'blog', element: withSuspense(<BlogPage />) },
      { path: 'blog/:slug', element: withSuspense(<BlogDetailPage />) },
      { path: 'advertise', element: withSuspense(<AdvertisePage />) },
      {
        path: 'services/:slug',
        element: withSuspense(
          <CmsOverride>
            <CategoryPage />
          </CmsOverride>,
        ),
      },
      // Every other public path is a CMS page (about, contact, locations/pune...) or "Page not found".
      { path: 'preview/:id', element: withSuspense(<SitePagePreview />) },
      { path: '*', element: withSuspense(<CmsRoute />) },
    ],
  },
  { path: 'app', element: <AppHomeRedirect /> },
  {
    path: 'admin',
    element: <AdminPortal />,
    children: [
      ...placeholders(ADMIN_NAV, [
        '/admin',
        '/admin/users',
        '/admin/roles',
        '/admin/departments',
        '/admin/privacy-requests',
        '/admin/reports',
        '/admin/audit',
        '/admin/templates',
        '/admin/settings',
        '/admin/verification',
        '/admin/catalogue',
        '/admin/website',
        '/admin/geography',
        '/admin/finance',
        '/admin/invoices',
        '/admin/business-payments',
        '/admin/receivables',
        '/admin/reconciliation',
        '/admin/payroll',
        '/admin/enquiries',
        '/admin/companies',
        '/admin/jobs',
        '/admin/work-orders',
        '/admin/allocation-proposals',
        '/admin/assignments',
        '/admin/complaints',
        '/admin/attendance',
        '/admin/leave',
        '/admin/advertising',
        '/admin/advertising/analytics',
        '/admin/advertising/ads',
        '/admin/advertising/campaigns',
        '/admin/advertising/packages',
        '/admin/advertising/placements',
        '/admin/advertising/settings',
        '/admin/advertising/advertisers',
        '/admin/advertising/bookings',
        '/admin/advertising/inventory',
        '/admin/advertising/payments',
      ]),
      { index: true, element: withSuspense(<AdminDashboardPage />) },
      { path: 'website', element: withSuspense(<WebsitePagesPage />) },
      { path: 'website/pages/:id', element: withSuspense(<WebsitePageEditor />) },
      { path: 'website/menus', element: withSuspense(<WebsiteMenusPage />) },
      { path: 'website/footer-links', element: withSuspense(<WebsiteFooterLinksPage />) },
      { path: 'website/media', element: withSuspense(<WebsiteMediaPage />) },
      { path: 'website/scripts', element: withSuspense(<WebsiteScriptsPage />) },
      { path: 'website/content', element: withSuspense(<SiteContentListPage />) },
      { path: 'website/content/pages/:id', element: withSuspense(<SitePageEditorPage />) },
      { path: 'website/content/:key', element: withSuspense(<SiteContentEditorPage />) },
      { path: 'geography', element: withSuspense(<GeographyPage />) },
      { path: 'companies', element: withSuspense(<CompaniesPage />) },
      { path: 'companies/:id', element: withSuspense(<CompanyDetailPage />) },
      { path: 'enquiries', element: withSuspense(<EnquiriesInboxPage />) },
      { path: 'enquiries/:id', element: withSuspense(<AdminEnquiryPage />) },
      { path: 'quotations/new', element: withSuspense(<NewQuotationPage />) },
      { path: 'quotations/:id', element: withSuspense(<QuotationBuilderPage />) },
      { path: 'jobs', element: withSuspense(<AdminJobsPage />) },
      { path: 'jobs/new', element: withSuspense(<NewJobPage />) },
      { path: 'jobs/:id', element: withSuspense(<AdminJobPage />) },
      { path: 'work-orders', element: withSuspense(<WorkOrdersPage />) },
      { path: 'work-orders/:id', element: withSuspense(<WorkOrderPage />) },
      { path: 'allocation-proposals', element: withSuspense(<ProposalsQueuePage />) },
      { path: 'allocation-proposals/:id', element: withSuspense(<ProposalPage />) },
      { path: 'assignments', element: withSuspense(<AssignmentsAdminPage />) },
      { path: 'complaints', element: withSuspense(<ComplaintsQueuePage />) },
      { path: 'complaints/:id', element: withSuspense(<AdminComplaintPage />) },
      { path: 'attendance', element: withSuspense(<AttendanceAdminPage />) },
      { path: 'leave', element: withSuspense(<LeaveQueuePage />) },
      { path: 'verification', element: withSuspense(<VerificationPage />) },
      { path: 'verification/:id', element: withSuspense(<RegistrationReviewPage />) },
      { path: 'catalogue', element: withSuspense(<CatalogAdminPage />) },
      { path: 'finance', element: withSuspense(<FinancePage />) },
      { path: 'invoices', element: withSuspense(<AdminInvoicesPage />) },
      { path: 'invoices/:id', element: withSuspense(<AdminInvoicePage />) },
      { path: 'business-payments', element: withSuspense(<BusinessPaymentsPage />) },
      { path: 'business-payments/:id', element: withSuspense(<BusinessPaymentPage />) },
      { path: 'receivables', element: withSuspense(<ReceivablesPage />) },
      { path: 'reconciliation', element: withSuspense(<ReconciliationPage />) },
      { path: 'reconciliation/:id', element: withSuspense(<ReconRunPage />) },
      { path: 'payroll', element: withSuspense(<PayrollRunsPage />) },
      { path: 'payroll/:id', element: withSuspense(<PayrollRunPage />) },
      { path: 'users', element: withSuspense(<UsersPage />) },
      { path: 'users/:id', element: withSuspense(<UserDetailPage />) },
      { path: 'roles', element: withSuspense(<RolesPage />) },
      { path: 'departments', element: withSuspense(<DepartmentsPage />) },
      { path: 'privacy-requests', element: withSuspense(<PrivacyRequestsPage />) },
      { path: 'reports', element: withSuspense(<ReportsPage />) },
      { path: 'audit', element: withSuspense(<AuditLogPage />) },
      { path: 'templates', element: withSuspense(<TemplatesPage />) },
      { path: 'settings', element: withSuspense(<SettingsPage />) },
      { path: 'advertising', element: withSuspense(<AdDashboardPage />) },
      { path: 'advertising/analytics', element: withSuspense(<AdAnalyticsPage />) },
      { path: 'advertising/ads', element: withSuspense(<AdsListPage />) },
      { path: 'advertising/ads/new', element: withSuspense(<NewAdPage />) },
      { path: 'advertising/ads/:id', element: withSuspense(<AdDetailPage />) },
      { path: 'advertising/ads/:id/edit', element: withSuspense(<EditAdPage />) },
      { path: 'advertising/campaigns', element: withSuspense(<CampaignsPage />) },
      { path: 'advertising/campaigns/:id', element: withSuspense(<CampaignDetailPage />) },
      { path: 'advertising/packages', element: withSuspense(<PackagesPage />) },
      { path: 'advertising/placements', element: withSuspense(<PlacementsPage />) },
      { path: 'advertising/placements/:placementId', element: withSuspense(<PlacementDetailPage />) },
      { path: 'advertising/settings', element: withSuspense(<AdSettingsPage />) },
      { path: 'advertising/advertisers', element: withSuspense(<AdvertisersPage />) },
      { path: 'advertising/advertisers/:id', element: withSuspense(<AdvertiserDetailPage />) },
      { path: 'advertising/product-categories', element: withSuspense(<AdProductCategoriesPage />) },
      { path: 'advertising/bookings', element: withSuspense(<AdvBookingsPage />) },
      { path: 'advertising/bookings/:id', element: withSuspense(<AdvBookingPage />) },
      { path: 'advertising/inventory', element: withSuspense(<AdInventoryPage />) },
      { path: 'advertising/payments', element: withSuspense(<AdPaymentsPage />) },
      notificationsRoute,
      privacyRoute,
    ],
  },
  {
    path: 'company',
    element: <CompanyPortal />,
    children: [
      ...placeholders(COMPANY_NAV, [
        '/company',
        '/company/enquiries',
        '/company/quotations',
        '/company/jobs',
        '/company/work-orders',
        '/company/assignments',
        '/company/operations',
        '/company/complaints',
        '/company/invoices',
        '/company/payments',
        '/company/sites',
        '/company/users',
      ]),
      { index: true, element: withSuspense(<CompanyHomePage />) },
      { path: 'enquiries', element: withSuspense(<CompanyEnquiriesPage />) },
      { path: 'enquiries/new', element: withSuspense(<NewEnquiryPage />) },
      { path: 'enquiries/:id', element: withSuspense(<CompanyEnquiryPage />) },
      { path: 'quotations', element: withSuspense(<CompanyQuotationsPage />) },
      { path: 'quotations/:id', element: withSuspense(<CompanyQuotationPage />) },
      { path: 'jobs', element: withSuspense(<CompanyJobsPage />) },
      { path: 'jobs/:id', element: withSuspense(<CompanyJobPage />) },
      { path: 'work-orders', element: withSuspense(<CompanyWorkOrdersPage />) },
      { path: 'work-orders/:id', element: withSuspense(<CompanyWorkOrderPage />) },
      { path: 'assignments', element: withSuspense(<CompanyAssignmentsPage />) },
      { path: 'operations', element: withSuspense(<OperationsPage />) },
      { path: 'complaints', element: withSuspense(<ComplaintsListPage base="/company/complaints" />) },
      { path: 'complaints/new', element: withSuspense(<NewComplaintPage base="/company/complaints" />) },
      { path: 'complaints/:id', element: withSuspense(<ComplaintDetailPage base="/company/complaints" />) },
      { path: 'invoices', element: withSuspense(<CompanyInvoicesPage />) },
      { path: 'invoices/:id', element: withSuspense(<CompanyInvoicePage />) },
      { path: 'payments', element: withSuspense(<CompanyPaymentsPage />) },
      { path: 'sites', element: withSuspense(<SitesPage />) },
      { path: 'users', element: withSuspense(<TeamPage />) },
      notificationsRoute,
      privacyRoute,
    ],
  },
  {
    path: 'advertiser',
    element: <AdvertiserPortal />,
    children: [
      ...placeholders(ADVERTISER_NAV, [
        '/advertiser',
        '/advertiser/campaigns',
        '/advertiser/billing',
        '/advertiser/profile',
      ]),
      { index: true, element: withSuspense(<AdvertiserHomePage />) },
      { path: 'campaigns', element: withSuspense(<AdvCampaignsPage />) },
      { path: 'campaigns/new', element: withSuspense(<AdvCampaignFormPage />) },
      { path: 'campaigns/:id', element: withSuspense(<AdvCampaignPage />) },
      { path: 'campaigns/:id/edit', element: withSuspense(<AdvCampaignFormPage />) },
      { path: 'billing', element: withSuspense(<AdvBillingPage />) },
      { path: 'profile', element: withSuspense(<AdvertiserProfilePage />) },
      notificationsRoute,
      privacyRoute,
    ],
  },
  {
    // Registration uses the public site frame (header and footer), not the portal shell.
    path: 'provider/onboarding',
    element: <ProviderRegistrationFrame />,
    children: [{ index: true, element: withSuspense(<OnboardingPage />) }],
  },

  {
    path: 'provider',
    element: <ProviderPortal />,
    children: [
      ...placeholders(PROVIDER_NAV, [
        '/provider',
        '/provider/onboarding',
        '/provider/profile',
        '/provider/workers',
        '/provider/invitations',
        '/provider/assignments',
        '/provider/leave',
        '/provider/earnings',
        '/provider/complaints',
      ]),
      { index: true, element: withSuspense(<ProviderHomePage />) },
      { path: 'profile', element: withSuspense(<ProviderProfilePage />) },
      { path: 'workers', element: withSuspense(<WorkersPage />) },
      { path: 'invitations', element: withSuspense(<InvitationsPage />) },
      { path: 'invitations/:id', element: withSuspense(<InvitationPage />) },
      { path: 'assignments', element: withSuspense(<MyAssignmentsPage />) },
      { path: 'assignments/:id', element: withSuspense(<MyAssignmentPage />) },
      { path: 'check-in', element: withSuspense(<SiteCheckInPage />) },
      { path: 'leave', element: withSuspense(<LeavePage />) },
      { path: 'earnings', element: withSuspense(<EarningsPage />) },
      { path: 'complaints', element: withSuspense(<ComplaintsListPage base="/provider/complaints" />) },
      { path: 'complaints/new', element: withSuspense(<NewComplaintPage base="/provider/complaints" />) },
      { path: 'complaints/:id', element: withSuspense(<ComplaintDetailPage base="/provider/complaints" />) },
      notificationsRoute,
      privacyRoute,
    ],
  },
];

export const createRouter = () =>
  createBrowserRouter(routes, {
    future: {
      v7_relativeSplatPath: true,
      v7_fetcherPersist: true,
      v7_normalizeFormMethod: true,
      v7_partialHydration: true,
      v7_skipActionErrorRevalidation: true,
    },
  });
