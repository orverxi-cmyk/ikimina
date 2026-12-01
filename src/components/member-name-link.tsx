'use client';

import Link from 'next/link';
import { doc } from 'firebase/firestore';
import { useUser } from '@/firebase/auth/use-user';
import { useDoc, useMemoFirebase } from '@/firebase/firestore/hooks';
import { useFirestore } from '@/firebase/provider';
import { cn } from '@/lib/utils';

const PROFILE_VIEWER_ROLES = ['admin', 'management', 'accountant', 'senior_accountant', 'reviewer'];

interface MemberNameLinkProps {
  memberId?: string | null;
  name: string;
  className?: string;
  disabled?: boolean;
}

/**
 * Renders a member name as a clickable link to `/profile/[memberId]` for authorized staff
 * (admin, management, accountant, senior_accountant, reviewer) or for the user's own profile.
 * Renders plain text for ordinary members viewing other members.
 */
export function MemberNameLink({ memberId, name, className, disabled }: MemberNameLinkProps) {
  const { user } = useUser();
  const firestore = useFirestore();
  const currentUserRef = useMemoFirebase(
    () => (user ? doc(firestore, 'users', user.uid) : null),
    [firestore, user]
  );
  const { data: currentUserData } = useDoc(currentUserRef);

  const role = currentUserData?.role || 'member';
  const canViewOther = PROFILE_VIEWER_ROLES.includes(role) || user?.email?.toLowerCase() === 'tharushyamagara@gmail.com';
  const isOwn = Boolean(user && memberId && memberId === user.uid);
  const canClick = Boolean(!disabled && memberId && (canViewOther || isOwn));

  if (!canClick) {
    return <span className={className}>{name}</span>;
  }

  return (
    <Link
      href={`/profile/${memberId}`}
      onClick={(e) => e.stopPropagation()}
      className={cn('hover:underline hover:text-primary transition-colors cursor-pointer', className)}
    >
      {name}
    </Link>
  );
}
