'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  Home,
  LayoutDashboard, 
  Users, 
  Wallet, 
  HandCoins, 
  FileText, 
  Settings,
  Landmark,
  FileSpreadsheet,
  Receipt,
  ShieldCheck,
  UserX,
  MessageSquare,
  MoreVertical,
  User,
  LogOut,
  UserMinus,
  CheckCircle2,
  Layers,
  Coins,
  Bell,
} from 'lucide-react';
import { useAdminMenuCounts } from '@/hooks/use-admin-menu-counts';
import { cn } from '@/lib/utils';
import { useUser } from '@/firebase/auth/use-user';
import { useDoc, useMemoFirebase } from '@/firebase/firestore/hooks';
import { doc } from 'firebase/firestore';
import { useFirestore } from '@/firebase/provider';
import { AvatarUpload } from '@/components/ui/avatar-upload';
import { Button } from '@/components/ui/button';
import { getAuth, signOut } from 'firebase/auth';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function AppSidebar() {
  const pathname = usePathname();
  const { user } = useUser();
  const firestore = useFirestore();
  
  const userRef = useMemoFirebase(() => (user ? doc(firestore, 'users', user.uid) : null), [user, firestore]);
  const { data: userData, loading: docLoading } = useDoc(userRef);
  
  const [mounted, setMounted] = useState(false);
  const [cachedRole, setCachedRole] = useState<string | null>(null);
  const adminCounts = useAdminMenuCounts(Boolean(user));

  // Initialize cached role from localStorage immediately to eliminate asynchronous role flash
  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined' && user?.uid) {
      const stored = localStorage.getItem(`ikimina_role_${user.uid}`);
      if (stored) {
        setCachedRole(stored);
      }
    }
  }, [user?.uid]);

  // Persist updated authoritative role whenever Firestore emits
  useEffect(() => {
    if (userData?.role && user?.uid) {
      setCachedRole(userData.role);
      if (typeof window !== 'undefined') {
        localStorage.setItem(`ikimina_role_${user.uid}`, userData.role);
      }
    }
  }, [userData?.role, user?.uid]);

  const role = userData?.role || cachedRole || 'member';

  // Prevent flash of member-only state while document is loading if no cached role exists
  if (!mounted || (docLoading && !cachedRole)) {
    return (
      <aside className="hidden md:flex flex-col w-64 rounded-[10px] bg-background border border-border shadow-sm p-4 overflow-hidden">
        <div className="bg-blue-600 -m-4 mb-4 px-5 py-3.5">
          <div className="h-3 w-32 bg-white/30 rounded animate-pulse" />
        </div>
        <div className="animate-pulse flex flex-col gap-2.5 mt-2">
          <div className="h-9 bg-muted rounded-lg" />
          <div className="h-9 bg-muted rounded-lg" />
          <div className="h-9 bg-muted rounded-lg" />
          <div className="h-9 bg-muted rounded-lg" />
          <div className="h-4 w-28 bg-muted rounded mt-3" />
          <div className="h-9 bg-muted rounded-lg" />
          <div className="h-9 bg-muted rounded-lg" />
        </div>
      </aside>
    );
  }

  const isSuperAdmin = role === 'admin';
  const isAccountant = role === 'accountant' || role === 'senior_accountant';
  const isReviewer = role === 'reviewer' || role === 'management' || role === 'senior_accountant';
  const isAuditor = role === 'auditor';

  // 1. Member Services Navigation (Available to all authenticated members & staff)
  const memberItems = [
    { href: '/dashboard', label: 'Account', icon: LayoutDashboard },
    { href: '/contributions', label: 'Savings', icon: Wallet },
    { href: '/loans', label: 'Loan Portfolio', icon: Landmark },
    { href: '/loans/apply', label: 'Apply for Loan', icon: HandCoins },
    { href: '/messages', label: 'Inbox', icon: MessageSquare },
    { href: '/profile/me?tab=account', label: 'Delete Account', icon: UserX, isDestructive: true },
  ];

  // 2. Executive Administrator & Portal Tools (Persistently accessible to authorized roles)
  const adminItems: { href: string; label: string; icon: any }[] = [];

  if (isSuperAdmin) {
    adminItems.push({ href: '/admin', label: 'Dashboard', icon: Home });
    adminItems.push({ href: '/admin/contributions', label: 'Contributions', icon: Layers });
    adminItems.push({ href: '/admin/approvals', label: 'Approvals', icon: ShieldCheck });
    adminItems.push({ href: '/admin/operations', label: 'Approved Operations', icon: CheckCircle2 });
    adminItems.push({ href: '/loans', label: 'Loan Portfolio', icon: Landmark });
    adminItems.push({ href: '/admin/distribute-interest', label: 'Interest Distribution', icon: Coins });
    adminItems.push({ href: '/admin/expenses', label: 'Operating Expenses', icon: Receipt });
    adminItems.push({ href: '/admin/final-payouts', label: 'Final Payouts', icon: UserMinus });
    adminItems.push({ href: '/admin/audit-logs', label: 'Audit Trail & PDF', icon: ShieldCheck });
    adminItems.push({ href: '/reports', label: 'Financial Reports', icon: FileText });
    adminItems.push({ href: '/members', label: 'Members Directory', icon: Users });
    adminItems.push({ href: '/admin/settings', label: 'Settings', icon: Settings });
  } else if (isAuditor) {
    adminItems.push({ href: '/admin/approvals', label: 'Approvals', icon: ShieldCheck });
    adminItems.push({ href: '/admin/operations', label: 'Approved Operations', icon: CheckCircle2 });
    adminItems.push({ href: '/loans', label: 'Loan Portfolio', icon: Landmark });
    adminItems.push({ href: '/admin/distribute-interest', label: 'Interest Distribution', icon: Coins });
    adminItems.push({ href: '/admin/audit-logs', label: 'Audit Trail & PDF Report', icon: ShieldCheck });
    adminItems.push({ href: '/reports', label: 'Financial Reports', icon: FileText });
  } else if (isAccountant) {
    adminItems.push({ href: '/admin', label: 'Dashboard', icon: Home });
    adminItems.push({ href: '/admin/contributions', label: 'Contributions', icon: Layers });
    adminItems.push({ href: '/admin/approvals', label: 'Approvals', icon: ShieldCheck });
    adminItems.push({ href: '/admin/operations', label: 'Approved Operations', icon: CheckCircle2 });
    adminItems.push({ href: '/loans', label: 'Loan Portfolio', icon: Landmark });
    adminItems.push({ href: '/admin/distribute-interest', label: 'Interest Distribution', icon: Coins });
    adminItems.push({ href: '/members', label: 'Members Directory', icon: Users });
    adminItems.push({ href: '/admin/expenses', label: 'Operating Expenses', icon: Receipt });
    adminItems.push({ href: '/admin/final-payouts', label: 'Final Payouts', icon: UserMinus });
    adminItems.push({ href: '/admin/audit-logs', label: 'Audit Trail & PDF', icon: ShieldCheck });
    adminItems.push({ href: '/reports', label: 'Financial Reports', icon: FileText });
  } else if (isReviewer) {
    adminItems.push({ href: '/admin', label: 'Dashboard', icon: Home });
    adminItems.push({ href: '/admin/contributions', label: 'Contributions', icon: Layers });
    adminItems.push({ href: '/admin/approvals', label: 'Approvals', icon: ShieldCheck });
    adminItems.push({ href: '/admin/operations', label: 'Approved Operations', icon: CheckCircle2 });
    adminItems.push({ href: '/loans', label: 'Loan Portfolio', icon: Landmark });
    adminItems.push({ href: '/admin/distribute-interest', label: 'Interest Distribution', icon: Coins });
    adminItems.push({ href: '/members', label: 'Members Directory', icon: Users });
    adminItems.push({ href: '/admin/final-payouts', label: 'Final Payouts', icon: UserMinus });
    adminItems.push({ href: '/admin/audit-logs', label: 'Audit Trail & PDF', icon: ShieldCheck });
    adminItems.push({ href: '/reports', label: 'Financial Reports', icon: FileText });
  }

  const hasManagementTools = adminItems.length > 0;

  return (
    <aside className="hidden md:flex flex-col w-64 bg-background rounded-[10px] shadow-sm border border-border shrink-0 overflow-hidden">
      {/* Header with Blue Background */}
      <div className="bg-blue-600 px-5 py-3.5 border-b border-blue-700/60 flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-white">
          {isSuperAdmin
            ? 'Administrator Portal'
            : isAuditor
            ? 'Auditor Portal'
            : isAccountant
            ? 'Accountant Portal'
            : isReviewer
            ? 'Reviewer Portal'
            : 'Member Portal'}
        </h2>
        {isSuperAdmin && (
          <span className="text-[9px] bg-white/20 text-white font-extrabold px-1.5 py-0.5 rounded uppercase">
            Admin
          </span>
        )}
      </div>

      <div className="flex-1 flex flex-col p-4 sm:p-5 space-y-6 overflow-y-auto">
        <nav className="flex-1 space-y-4">
          {/* Administrator / Management Tools Group */}
          {hasManagementTools && (
            <div className="space-y-1">
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-3 mb-1.5">
                {isSuperAdmin ? 'Management & Controls' : 'Administrative Tools'}
              </p>
              {adminItems.map((item) => {
                const isActive = pathname === item.href;
                const badgeCount =
                  item.href === '/admin/approvals'
                    ? adminCounts.approvals
                    : item.href === '/admin/contributions'
                    ? adminCounts.contributions
                    : item.href === '/loans'
                    ? adminCounts.loans
                    : item.href === '/admin/distribute-interest'
                    ? adminCounts.interestDistribution
                    : item.href === '/admin/expenses'
                    ? adminCounts.expenses
                    : item.href === '/admin/final-payouts'
                    ? adminCounts.finalPayouts
                    : 0;
                return (
                  <Link
                    key={`${item.href}-${item.label}`}
                    href={item.href}
                    className={cn(
                      'flex items-center gap-3 rounded-[10px] px-3.5 py-2 text-xs font-bold transition-all duration-200',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-md shadow-primary/20 scale-[1.01]'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {badgeCount > 0 && (
                      <span
                        className={cn(
                          'ml-auto flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none shrink-0',
                          isActive
                            ? 'bg-primary-foreground/20 text-primary-foreground'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        )}
                      >
                        <Bell className="h-3 w-3 animate-pulse" />
                        {badgeCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}

          {/* Member Services Group */}
          <div className="space-y-1">
            {hasManagementTools && (
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-3 mb-1.5 pt-2 border-t border-border/60">
                Member Services
              </p>
            )}
            {memberItems.map((item) => {
              const isItemActive = item.href.includes('?')
                ? pathname === item.href.split('?')[0]
                : (pathname === item.href || (item.href === '/dashboard' && pathname === '/'));

              return (
                <Link
                  key={`${item.href}-${item.label}`}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 rounded-[10px] px-3.5 py-2 text-xs font-bold transition-all duration-200',
                    item.isDestructive
                      ? isItemActive
                        ? 'bg-destructive/15 text-destructive border border-destructive/30'
                        : 'text-destructive/80 hover:bg-destructive/10 hover:text-destructive'
                      : isItemActive
                      ? 'bg-primary text-primary-foreground shadow-md shadow-primary/20 scale-[1.01]'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <item.icon className={cn("h-4 w-4 shrink-0", item.isDestructive && "text-destructive")} />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* User Session Footer */}
        <div className="pt-4 border-t border-border">
          {user && (
            <div className="p-2.5 bg-muted/60 hover:bg-muted rounded-xl border border-border/80 transition-colors">
              <div className="flex items-center justify-between mb-1.5 px-1">
                <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest">Active Account</p>
                <div className="flex items-center gap-1.5">
                  <div className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
                  <span className="text-[9px] text-muted-foreground font-semibold">Online</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <Link href="/profile/me" className="flex items-center gap-2.5 min-w-0 flex-1 hover:opacity-85 transition-opacity">
                  <AvatarUpload
                    uid={user.uid}
                    currentPhotoURL={userData?.photoURL ?? user.photoURL}
                    displayName={userData?.name ?? user.displayName}
                    size={36}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate text-foreground leading-tight">{userData?.name || user.email}</p>
                    <p className="text-[10px] text-muted-foreground truncate leading-tight mt-0.5">{user.email}</p>
                  </div>
                </Link>

                {/* Dropdown Menu Holding Delete Account & User Actions */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-background shrink-0 focus-visible:ring-1"
                      title="User Menu & Account Options"
                    >
                      <MoreVertical className="h-4 w-4" />
                      <span className="sr-only">Open user menu</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="top" className="w-56 mb-1 rounded-xl shadow-xl bg-card border border-border z-50">
                    <DropdownMenuLabel className="font-bold text-xs truncate py-2 px-3">
                      <p className="truncate text-foreground">{userData?.name || 'Account'}</p>
                      <p className="text-[10px] font-normal text-muted-foreground truncate">{user.email}</p>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/profile/me" className="cursor-pointer flex items-center gap-2 text-xs font-semibold py-2">
                        <User className="h-4 w-4 text-primary" />
                        <span>View Profile</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/contributions" className="cursor-pointer flex items-center gap-2 text-xs font-semibold py-2">
                        {settings.logoUrl ? (
                          <img src={settings.logoUrl} alt={appName} className="h-4 w-4 object-contain rounded-sm" />
                        ) : (
                          <Wallet className="h-4 w-4 text-primary" />
                        )}
                        <span>Savings</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link 
                        href="/profile/me?tab=account" 
                        className="cursor-pointer flex items-center gap-2 text-xs font-bold text-destructive focus:text-destructive focus:bg-destructive/10 py-2"
                      >
                        <UserX className="h-4 w-4 text-destructive" />
                        <span>Delete Account</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem 
                      onClick={() => signOut(getAuth())} 
                      className="cursor-pointer flex items-center gap-2 text-xs font-semibold text-muted-foreground py-2"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Sign Out</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Bottom-left Logout Button */}
              <Button
                variant="ghost"
                onClick={() => signOut(getAuth())}
                className="w-full mt-2.5 justify-start text-xs font-bold text-destructive hover:bg-destructive/10 hover:text-destructive rounded-lg gap-2 h-9 px-2 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>Log Out</span>
              </Button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
