'use client';

import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useFirestore } from '@/firebase/provider';

export interface AdminMenuCounts {
  approvals: number;
  expenses: number;
  finalPayouts: number;
}

/**
 * Subscribes to live pending-action counts for admin sidebar menu items.
 * Only attaches Firestore listeners when `enabled` is true.
 */
export function useAdminMenuCounts(enabled: boolean): AdminMenuCounts {
  const db = useFirestore();
  const [pendingDeposits, setPendingDeposits] = useState(0);
  const [pendingLoans, setPendingLoans] = useState(0);
  const [pendingExits, setPendingExits] = useState(0);
  const [pendingUsers, setPendingUsers] = useState(0);
  const [pendingExpenses, setPendingExpenses] = useState(0);
  const [readyPayouts, setReadyPayouts] = useState(0);

  useEffect(() => {
    if (!enabled || !db) {
      setPendingDeposits(0);
      setPendingLoans(0);
      setPendingExits(0);
      setPendingUsers(0);
      setPendingExpenses(0);
      setReadyPayouts(0);
      return;
    }

    const unsubDeposits = onSnapshot(
      query(collection(db, 'deposits'), where('status', '==', 'pending')),
      (snap) => setPendingDeposits(snap.size),
      () => setPendingDeposits(0)
    );

    const unsubLoans = onSnapshot(
      query(collection(db, 'loans'), where('status', '==', 'pending')),
      (snap) => setPendingLoans(snap.size),
      () => setPendingLoans(0)
    );

    const unsubExits = onSnapshot(
      query(collection(db, 'memberExits'), where('status', '==', 'pending')),
      (snap) => setPendingExits(snap.size),
      () => setPendingExits(0)
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), where('status', '==', 'pending')),
      (snap) => setPendingUsers(snap.size),
      () => setPendingUsers(0)
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'expenses'), where('status', '==', 'pending')),
      (snap) => setPendingExpenses(snap.size),
      () => setPendingExpenses(0)
    );

    const unsubPayouts = onSnapshot(
      query(collection(db, 'memberExits'), where('status', '==', 'approved')),
      (snap) => setReadyPayouts(snap.size),
      () => setReadyPayouts(0)
    );

    return () => {
      unsubDeposits();
      unsubLoans();
      unsubExits();
      unsubUsers();
      unsubExpenses();
      unsubPayouts();
    };
  }, [enabled, db]);

  return {
    approvals: pendingDeposits + pendingLoans + pendingExits + pendingUsers,
    expenses: pendingExpenses,
    finalPayouts: readyPayouts,
  };
}
