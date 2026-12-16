'use client';

import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useFirestore } from '@/firebase/provider';

export interface AdminMenuCounts {
  approvals: number;
  contributions: number;
  loans: number;
  interestDistribution: number;
  expenses: number;
  finalPayouts: number;
}

const PENDING_REVIEW_STATUSES = [
  'pending',
  'pending_review',
  'pending_reviewer',
  'reviewed',
  'pending_approval',
  'revision_requested',
];

const PENDING_LOAN_STATUSES = [
  'requested',
  'pending',
  'pending_review',
  'pending_reviewer',
  'reviewed',
  'pending_approval',
];

const PENDING_REPAYMENT_STATUSES = [
  'pending',
  'pending_reviewer',
  'reviewed',
];

/**
 * Subscribes to live pending-action counts for admin sidebar menu items.
 * Only attaches Firestore listeners when `enabled` is true.
 */
export function useAdminMenuCounts(enabled: boolean): AdminMenuCounts {
  const db = useFirestore();
  const [pendingContributions, setPendingContributions] = useState(0);
  const [pendingBatches, setPendingBatches] = useState(0);
  const [pendingLoans, setPendingLoans] = useState(0);
  const [pendingRepayments, setPendingRepayments] = useState(0);
  const [pendingInterest, setPendingInterest] = useState(0);
  const [pendingExpenses, setPendingExpenses] = useState(0);
  const [pendingFinalPayouts, setPendingFinalPayouts] = useState(0);
  const [pendingUsers, setPendingUsers] = useState(0);
  const [pendingMemberBatches, setPendingMemberBatches] = useState(0);
  const [pendingDeletions, setPendingDeletions] = useState(0);

  useEffect(() => {
    if (!enabled || !db) {
      setPendingContributions(0);
      setPendingBatches(0);
      setPendingLoans(0);
      setPendingRepayments(0);
      setPendingInterest(0);
      setPendingExpenses(0);
      setPendingFinalPayouts(0);
      setPendingUsers(0);
      setPendingMemberBatches(0);
      setPendingDeletions(0);
      return;
    }

    const unsubs = [
      onSnapshot(
        query(collection(db, 'contributions'), where('status', 'in', PENDING_REVIEW_STATUSES)),
        (snap) => setPendingContributions(snap.size),
        () => setPendingContributions(0)
      ),
      onSnapshot(
        query(collection(db, 'contribution_batches'), where('status', 'in', PENDING_REVIEW_STATUSES)),
        (snap) => setPendingBatches(snap.size),
        () => setPendingBatches(0)
      ),
      onSnapshot(
        query(collection(db, 'loans'), where('status', 'in', PENDING_LOAN_STATUSES)),
        (snap) => setPendingLoans(snap.size),
        () => setPendingLoans(0)
      ),
      onSnapshot(
        query(collection(db, 'repayments'), where('status', 'in', PENDING_REPAYMENT_STATUSES)),
        (snap) => setPendingRepayments(snap.size),
        () => setPendingRepayments(0)
      ),
      onSnapshot(
        query(collection(db, 'interest_distribution_requests'), where('status', 'in', PENDING_REVIEW_STATUSES)),
        (snap) => setPendingInterest(snap.size),
        () => setPendingInterest(0)
      ),
      onSnapshot(
        query(collection(db, 'expenses'), where('status', 'in', PENDING_REVIEW_STATUSES)),
        (snap) => setPendingExpenses(snap.size),
        () => setPendingExpenses(0)
      ),
      onSnapshot(
        query(collection(db, 'final_payouts'), where('status', 'in', PENDING_REVIEW_STATUSES)),
        (snap) => setPendingFinalPayouts(snap.size),
        () => setPendingFinalPayouts(0)
      ),
      onSnapshot(
        query(collection(db, 'users'), where('status', '==', 'pending')),
        (snap) => setPendingUsers(snap.size),
        () => setPendingUsers(0)
      ),
      onSnapshot(
        query(collection(db, 'member_registration_batches'), where('status', 'in', PENDING_REVIEW_STATUSES)),
        (snap) => setPendingMemberBatches(snap.size),
        () => setPendingMemberBatches(0)
      ),
      onSnapshot(
        query(collection(db, 'account_deletion_requests'), where('status', '==', 'pending')),
        (snap) => setPendingDeletions(snap.size),
        () => setPendingDeletions(0)
      ),
    ];

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [enabled, db]);

  const contributions = pendingContributions + pendingBatches;
  const loans = pendingLoans + pendingRepayments;
  const approvals =
    contributions +
    loans +
    pendingInterest +
    pendingExpenses +
    pendingFinalPayouts +
    pendingUsers +
    pendingMemberBatches +
    pendingDeletions;

  return {
    approvals,
    contributions,
    loans,
    interestDistribution: pendingInterest,
    expenses: pendingExpenses,
    finalPayouts: pendingFinalPayouts,
  };
}
