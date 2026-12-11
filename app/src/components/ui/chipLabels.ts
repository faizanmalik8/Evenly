export type ChipStatus = 'pending' | 'waiting' | 'confirmed' | 'rejected';

/** Default words. Status is never shown by colour alone. */
export const chipLabels: Record<ChipStatus, string> = {
  pending: 'Pending',
  waiting: 'Paid, waiting for confirmation',
  confirmed: 'Confirmed',
  rejected: 'Rejected',
};
