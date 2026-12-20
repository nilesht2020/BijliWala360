import type { ProviderStatus } from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { useMyProfessional, useMyVendor } from '@/features/providers/api';

/** Statuses of a registration the provider has not yet submitted. */
export const INCOMPLETE_REGISTRATION: ProviderStatus[] = ['DRAFT', 'PENDING_PAYMENT'];

/**
 * Whether a signed-in technician or vendor still has to finish registration. Until they do, the
 * portal sends them to /provider/onboarding and dashboard links are disabled. Vendor workers are
 * registered by their vendor, so they are never held back.
 */
export function useRegistrationGate(): { loading: boolean; incomplete: boolean } {
  const { user } = useAuth();
  const isProfessional = user?.userType === 'PROFESSIONAL';
  const isVendor = user?.userType === 'VENDOR';
  const pro = useMyProfessional(isProfessional);
  const vendor = useMyVendor(isVendor);
  if (isProfessional) {
    if (pro.isLoading) return { loading: true, incomplete: false };
    // A failed lookup (network, server) does not lock the user out; a missing profile does.
    if (pro.isError) return { loading: false, incomplete: false };
    return { loading: false, incomplete: !pro.data || INCOMPLETE_REGISTRATION.includes(pro.data.status) };
  }
  if (isVendor) {
    if (vendor.isLoading) return { loading: true, incomplete: false };
    if (vendor.isError) return { loading: false, incomplete: false };
    return {
      loading: false,
      incomplete: !vendor.data || INCOMPLETE_REGISTRATION.includes(vendor.data.status),
    };
  }
  return { loading: false, incomplete: false };
}
