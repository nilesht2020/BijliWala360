import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { ApiErrorAlert, fieldLabel, summarizeApiError } from './api-error-alert';

describe('fieldLabel', () => {
  it('turns server paths into on-screen names', () => {
    expect(fieldLabel('qualifications.1.passingYear')).toBe('Qualifications (row 2) › Passing year');
    expect(fieldLabel('address.pincode', { address: 'Permanent address' })).toBe(
      'Permanent address › Pincode',
    );
    expect(fieldLabel('identity.idNumber', { 'identity.idNumber': 'ID number' })).toBe('ID number');
  });
});

describe('ApiErrorAlert', () => {
  const error = new ApiError(
    400,
    'VALIDATION_FAILED',
    'Request validation failed.',
    [
      { path: 'address.pincode', message: 'Enter a 6-digit pincode' },
      { path: 'dob', message: 'You must be at least 18' },
    ],
    'req_123',
  );

  it('lists every rejected field with the reason, the error code and the reference', () => {
    render(<ApiErrorAlert error={error} labels={{ dob: 'Date of birth' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Request validation failed.');
    expect(screen.getByText('Address › Pincode: Enter a 6-digit pincode')).toBeInTheDocument();
    expect(screen.getByText('Date of birth: You must be at least 18')).toBeInTheDocument();
    expect(screen.getByText(/VALIDATION_FAILED \(HTTP 400\) · Reference: req_123/)).toBeInTheDocument();
  });

  it('renders nothing without an error', () => {
    const { container } = render(<ApiErrorAlert error={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows domain details that have no message', () => {
    const s = summarizeApiError(new ApiError(422, 'X', 'No slots', [{ lineId: 'L1' }]));
    expect(s.items).toEqual(['Line id: L1']);
  });
});
