'use client';

import { MemberNameLink } from '@/components/member-name-link';
import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { 
  Loader2, 
  ShieldAlert, 
  TrendingUp,
  Calendar,
  DollarSign,
  Info,
  History,
  AlertTriangle,
  CheckCircle2,
  PiggyBank,
  Scale,
  Trash2,
  AlertOctagon,
  RotateCcw,
  ShieldCheck
} from 'lucide-react';
import Link from 'next/link';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { useCollection, useDoc, useMemoFirebase } from '@/firebase/firestore/hooks';
import { collection, query, orderBy, doc, Timestamp } from 'firebase/firestore';
import { useFirestore } from '@/firebase/provider';
import { useUser } from '@/firebase/auth/use-user';
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { resetFinancialDataAction } from '@/lib/finance-client';
import { useToast } from '@/hooks/use-toast';
import { isWithinInterval, getYear, startOfYear, endOfYear, format } from 'date-fns';
import { formatCurrency } from '@/lib/currency';
import { useSettings } from '@/context/settings-context';

export default function ReportsPage() {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();
  
  const userRef = useMemoFirebase(() => user ? doc(firestore, 'users', user.uid) : null, [user]);
  const { data: userData, loading: userLoading } = useDoc(userRef);

  const { settings } = useSettings();
  const currency = settings.currency;

  // Super Admin Reset State
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetConfirmationText, setResetConfirmationText] = useState('');
  const [resetJustification, setResetJustification] = useState('');
  
  const currentYear = new Date().getFullYear().toString();
  const [periodFilter, setPeriodFilter] = useState<string>(currentYear);

  const role = userData?.role || 'member';
  const isAdmin = role === 'admin';
  const isSuperAdmin = userData?.isSuperAdmin === true || user?.email === 'tharushyamagara@gmail.com';
  const isAuthorized = role === 'admin' || role === 'management' || role === 'auditor' || role === 'senior_accountant' || role === 'reviewer';

  const membersQuery = useMemoFirebase(() => {
    if (!isAuthorized) return null;
    return query(collection(firestore, 'users'), orderBy('name', 'asc'));
  }, [isAuthorized]);

  const contributionsQuery = useMemoFirebase(() => {
    if (!isAuthorized) return null;
    return query(collection(firestore, 'contributions'), orderBy('date', 'desc'));
  }, [isAuthorized]);

  const loansQuery = useMemoFirebase(() => {
    if (!isAuthorized) return null;
    return query(collection(firestore, 'loans'), orderBy('requestDate', 'desc'));
  }, [isAuthorized]);

  const auditLogsQuery = useMemoFirebase(() => {
    if (!isAuthorized) return null;
    return query(collection(firestore, 'audit_logs'), orderBy('timestamp', 'desc'));
  }, [isAuthorized]);

  const distributionsQuery = useMemoFirebase(() => {
    if (!isAuthorized) return null;
    return query(collection(firestore, 'interest_distributions'), orderBy('distributedAt', 'desc'));
  }, [isAuthorized]);

  const expensesQuery = useMemoFirebase(() => {
    if (!isAuthorized) return null;
    return collection(firestore, 'expenses');
  }, [isAuthorized]);

  const { data: membersSnap, loading: loadingMembers } = useCollection(membersQuery);
  const { data: contributionsSnap, loading: loadingContributions } = useCollection(contributionsQuery);
  const { data: loansSnap, loading: loadingLoans } = useCollection(loansQuery);
  const { data: auditLogsSnap, loading: loadingLogs } = useCollection(auditLogsQuery);
  const { data: distributionsSnap } = useCollection(distributionsQuery);
  const { data: expensesSnap } = useCollection(expensesQuery);

  const members = useMemo(() => membersSnap?.docs.map(d => ({ id: d.id, ...d.data() })) || [], [membersSnap]);
  const contributions = useMemo(() => contributionsSnap?.docs.map(d => ({ id: d.id, ...d.data() })) || [], [contributionsSnap]);
  const loans = useMemo(() => loansSnap?.docs.map(d => ({ id: d.id, ...d.data() })) || [], [loansSnap]);
  const auditLogs = useMemo(() => auditLogsSnap?.docs.map(d => ({ id: d.id, ...d.data() })) || [], [auditLogsSnap]);
  const distributions = useMemo(() => distributionsSnap?.docs.map(d => ({ id: d.id, ...d.data() })) || [], [distributionsSnap]);
  const expenses = useMemo(() => expensesSnap?.docs.map(d => ({ id: d.id, ...d.data() })) || [], [expensesSnap]);

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    years.add(new Date().getFullYear());
    loans.forEach((l: any) => {
      const dateVal = l.approvedAt || l.repaidAt || l.requestDate;
      if (dateVal) {
        const d = dateVal instanceof Timestamp ? dateVal.toDate() : new Date(dateVal);
        years.add(getYear(d));
      }
    });
    auditLogs.forEach((log: any) => {
      if (log.timestamp) {
        const d = log.timestamp instanceof Timestamp ? log.timestamp.toDate() : new Date(log.timestamp);
        years.add(getYear(d));
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [loans, auditLogs]);

  // Core Financial Logic with undistributed pool calculations
  const reportData = useMemo(() => {
    const isLifetime = periodFilter === 'lifetime';
    const filterYear = parseInt(periodFilter);
    const filterInterval = isLifetime ? null : {
      start: startOfYear(new Date(filterYear, 0, 1)),
      end: endOfYear(new Date(filterYear, 0, 1))
    };

    const totalContributed = contributions
      .filter((c: any) => c.status === 'verified')
      .reduce((acc, curr: any) => acc + (Number(curr.amount) || 0), 0);
    
    // Lifetime realized group interest across approved and completed loans
    const lifetimeRealizedInterest = loans.reduce((acc, loan: any) => {
      if (loan.status === 'approved' || loan.status === 'completed') {
        return acc + (Number(loan.interestAmount) || 0);
      }
      return acc;
    }, 0);

    // Approved and settled operating expenses deducted from profit
    const totalApprovedExpenses = expenses.reduce((acc, exp: any) => {
      if (exp.status === 'approved' || exp.status === 'settled') {
        return acc + (Number(exp.amount) || 0);
      }
      return acc;
    }, 0);

    // Lifetime interest distributed to date from audit logs
    const lifetimeDistributedInterest = auditLogs.reduce((acc, log: any) => {
      if (log.action === 'ALLOCATE_INTEREST') {
        return acc + (Number(log.details?.totalDistributed) || 0);
      }
      return acc;
    }, 0);

    // Exact net undistributed interest pool available for safe distribution after expenses
    const availableUndistributedInterest = Math.max(0, lifetimeRealizedInterest - totalApprovedExpenses - lifetimeDistributedInterest);

    // Period-filtered interest in (both approved and completed loans count)
    const filteredInterestIn = loans.reduce((acc, loan: any) => {
      if (loan.status === 'approved' || loan.status === 'completed') {
        const targetDate = loan.approvedAt || loan.repaidAt || loan.requestDate;
        if (targetDate) {
          const loanDate = targetDate instanceof Timestamp ? targetDate.toDate() : new Date(targetDate);
          const isInPeriod = isLifetime || (filterInterval && isWithinInterval(loanDate, filterInterval));
          if (isInPeriod) {
            return acc + (Number(loan.interestAmount) || 0);
          }
        }
      }
      return acc;
    }, 0);

    // Period-filtered interest distributed
    const filteredInterestOut = auditLogs.reduce((acc, log: any) => {
      if (log.action === 'ALLOCATE_INTEREST' && log.timestamp) {
        const logDate = log.timestamp instanceof Timestamp ? log.timestamp.toDate() : new Date(log.timestamp);
        const isInPeriod = isLifetime || (filterInterval && isWithinInterval(logDate, filterInterval));
        if (isInPeriod) {
          return acc + (Number(log.details?.totalDistributed) || 0);
        }
      }
      return acc;
    }, 0);

    const loanStats = loans.reduce((acc, loan: any) => {
      const balance = Number(loan.balance) || 0;
      if (loan.status === 'approved') {
        acc.outstandingBalance += balance;
        acc.activeCount++;
      } else if (loan.status === 'completed') {
        acc.completedCount++;
      }
      return acc;
    }, { outstandingBalance: 0, activeCount: 0, completedCount: 0 });

    // Calculate individual member standings
    const memberSummaries = members.map((m: any) => {
      const memberContributions = contributions
        .filter((c: any) => c.memberId === m.id && c.status === 'verified')
        .reduce((acc, curr: any) => acc + (Number(curr.amount) || 0), 0);
      
      const debt = loans
        .filter((l: any) => l.memberId === m.id && l.status === 'approved')
        .reduce((acc, curr: any) => acc + (Number(curr.balance) || 0), 0);
      
      const shareWeight = totalContributed > 0 ? (memberContributions / totalContributed) : 0;
      const accrued = Number(m.accruedInterest) || 0;

      return {
        id: m.id,
        name: m.name,
        email: m.email,
        totalContributed: memberContributions,
        shareWeight,
        currentDebt: debt,
        accruedInterest: accrued,
        netBalance: memberContributions + accrued - debt
      };
    });

    return {
      totalContributed,
      lifetimeRealizedInterest,
      totalApprovedExpenses,
      lifetimeDistributedInterest,
      availableUndistributedInterest,
      filteredInterestIn,
      filteredInterestOut,
      outstandingLoansBalance: loanStats.outstandingBalance,
      activeLoansCount: loanStats.activeCount,
      completedLoansCount: loanStats.completedCount,
      netPotValue: Math.max(0, totalContributed + availableUndistributedInterest),
      memberSummaries
    };
  }, [members, contributions, loans, auditLogs, expenses, periodFilter]);



  const handleResetFinancialData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      toast({ variant: "destructive", title: "Unauthorized", description: "Only Super Administrators can perform this action." });
      return;
    }

    if (resetConfirmationText.trim() !== 'RESET FINANCIAL DATA') {
      toast({ 
        variant: "destructive", 
        title: "Confirmation Required", 
        description: 'Please type "RESET FINANCIAL DATA" exactly to confirm.' 
      });
      return;
    }

    if (!resetJustification.trim()) {
      toast({ 
        variant: "destructive", 
        title: "Justification Required", 
        description: "An audit justification is required." 
      });
      return;
    }

    setIsResetting(true);

    try {
      const result: any = await resetFinancialDataAction({ 
        justification: resetJustification,
        adminEmail: user?.email || 'tharushyamagara@gmail.com'
      });

      toast({ 
        title: "Financial Ledger Reset to 0", 
        description: `Successfully wiped ${result?.summary?.contributionsDeleted || 0} contributions, ${result?.summary?.loansDeleted || 0} loans, ${result?.summary?.expensesDeleted || 0} operating expenses, and reset all member savings and interest balances to 0.` 
      });

      setIsResetDialogOpen(false);
      setResetConfirmationText('');
      setResetJustification('');
    } catch (error: any) {
      toast({ 
        variant: "destructive", 
        title: "Reset Operation Failed", 
        description: error.message || 'An error occurred while resetting financial records.' 
      });
    } finally {
      setIsResetting(false);
    }
  };

  if (userLoading || (isAuthorized && (loadingMembers || loadingContributions || loadingLoans || loadingLogs))) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="p-8 flex flex-col items-center justify-center min-h-[50vh] space-y-4">
        <ShieldAlert className="h-12 w-12 text-destructive" />
        <h2 className="text-base sm:text-lg font-bold font-headline">Access Restricted</h2>
        <p className="text-muted-foreground">Only authorized finance personnel, reviewers, auditors, and administrators can view financial reports.</p>
      </div>
    );
  }

  return (
    <div className="p-3.5 sm:p-6 md:p-8 space-y-4 sm:space-y-6 md:space-y-8 max-w-7xl mx-auto pb-24">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-[13px] font-bold font-headline text-foreground">Financial Standing &amp; Audits</h1>
          <p className="text-[12px] font-bold text-muted-foreground">Interest tracking, pro-rata dividend distribution, and member balances</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <div className="flex items-center gap-2 bg-muted/50 p-1.5 rounded-xl mr-2">
            <Calendar className="ml-2 h-4 w-4 text-muted-foreground" />
            <Select value={periodFilter} onValueChange={setPeriodFilter}>
              <SelectTrigger className="w-[160px] h-8 border-none bg-transparent shadow-none focus:ring-0">
                <SelectValue placeholder="Period" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="lifetime">Lifetime</SelectItem>
                {availableYears.map(year => (
                  <SelectItem key={year} value={year.toString()}>Year {year}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button asChild size="sm" variant="outline" className="rounded-xl h-9 font-semibold border-primary/20 text-primary">
            <Link href="/admin/audit-logs">
              <ShieldCheck className="mr-2 h-4 w-4" /> Audit Trail &amp; PDF
            </Link>
          </Button>

          {isSuperAdmin && (
            <Button 
              size="sm" 
              variant="destructive"
              onClick={() => {
                setResetConfirmationText('');
                setResetJustification('');
                setIsResetDialogOpen(true);
              }} 
              className="rounded-xl h-9 font-semibold shadow-sm"
            >
              <Trash2 className="mr-2 h-4 w-4" /> Reset to 0
            </Button>
          )}
        </div>
      </div>

      {/* Undistributed Pool Spotlight Banner */}
      <div className="bg-blue-600 border border-blue-700/40 rounded-2xl p-5 shadow-sm text-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-white/15 rounded-xl text-white">
              <Scale className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">Available Undistributed Interest Pool</h3>
                <Badge variant="secondary" className="text-xs bg-white/20 text-white hover:bg-white/30 border-none font-medium">
                  {reportData.availableUndistributedInterest > 0 ? "Ready to Share" : "Fully Allocated"}
                </Badge>
              </div>
              <p className="text-xs text-blue-100 mt-0.5">
                Total Realized: {formatCurrency(reportData.lifetimeRealizedInterest, currency)} &bull; Approved Expenses: -{formatCurrency(reportData.totalApprovedExpenses, currency)} &bull; Previously Distributed: {formatCurrency(reportData.lifetimeDistributedInterest, currency)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-2xl font-extrabold text-white">
                {formatCurrency(reportData.availableUndistributedInterest, currency)}
              </div>
              <div className="text-[11px] text-blue-200">Net Safe Distribution Pool</div>
            </div>
            {isAdmin && reportData.availableUndistributedInterest > 0 && (
              <Button 
                size="sm" 
                variant="outline" 
                asChild
                className="border-white/40 text-white hover:bg-white/20 h-9 bg-transparent font-bold"
              >
                <Link href="/admin/approvals">
                  Distribute Interest &rarr;
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Top 4 KPI Cards */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-card border-none shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
              Loan Interest In ({periodFilter === 'lifetime' ? 'Lifetime' : periodFilter})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-base sm:text-lg font-bold text-green-600">
              +{formatCurrency(reportData.filteredInterestIn, currency)}
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">Earnings from approved & repaid loans</p>
          </CardContent>
        </Card>

        <Card className="bg-card border-none shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
              Interest Distributed Out ({periodFilter === 'lifetime' ? 'Lifetime' : periodFilter})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-base sm:text-lg font-bold text-foreground">
              -{formatCurrency(reportData.filteredInterestOut, currency)}
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">Credited to member interest balances</p>
          </CardContent>
        </Card>

        <Card className="bg-card border-none shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
              Total Contribution Pot
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-base sm:text-lg font-bold text-foreground">
              {formatCurrency(reportData.totalContributed, currency)}
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">Active cumulative savings base</p>
          </CardContent>
        </Card>

        <Card className="bg-card border-none shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
              Active Loan Portfolio
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-base sm:text-lg font-bold text-foreground">
              {formatCurrency(reportData.outstandingLoansBalance, currency)}
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">
              {reportData.activeLoansCount} active &bull; {reportData.completedLoansCount} completed
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Tabs: Member Audit Standings vs Distribution History */}
      <Tabs defaultValue="standings" className="w-full">
        <div className="w-full overflow-x-auto no-scrollbar pb-1 mb-4">
          <TabsList className="inline-flex w-full min-w-max sm:min-w-0 sm:w-auto h-11 p-1 bg-muted rounded-xl border border-border/60 gap-1">
            <TabsTrigger value="standings" className="whitespace-nowrap shrink-0 px-4 text-xs font-semibold data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <PiggyBank className="h-4 w-4 mr-2" /> Member Standings Audit
            </TabsTrigger>
            <TabsTrigger value="history" className="whitespace-nowrap shrink-0 px-4 text-xs font-semibold data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <History className="h-4 w-4 mr-2" /> Distribution History Ledger
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Member Standings Audit Tab */}
        <TabsContent value="standings">
          <Card className="border-none shadow-xl bg-card rounded-2xl overflow-hidden">
            <CardHeader className="bg-blue-600 text-white border-b border-blue-700/30 p-5">
              <CardTitle className="text-lg font-bold text-white">Individual Member Standings Audit</CardTitle>
              <CardDescription className="text-blue-100 text-xs">
                Live snapshot of individual member contributions, pro-rata ownership weight, accumulated interest earned, and current net standing.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="py-4 px-6">Member</TableHead>
                    <TableHead className="text-right">Savings / Contributions</TableHead>
                    <TableHead className="text-right">Pool Share %</TableHead>
                    <TableHead className="text-right">Accumulated Interest</TableHead>
                    <TableHead className="text-right">Active Debt</TableHead>
                    <TableHead className="text-right px-6 font-bold">Net Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reportData.memberSummaries.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="h-48 text-center text-muted-foreground italic">
                        No members found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    reportData.memberSummaries.map((m) => (
                      <TableRow key={m.id} className="hover:bg-muted/30 transition-colors">
                        <TableCell className="py-4 px-6">
                          <div className="font-bold text-foreground"><MemberNameLink memberId={m.id} name={m.name} /></div>
                          <div className="text-[11px] text-muted-foreground">{m.email}</div>
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {formatCurrency(m.totalContributed, currency)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Badge variant="outline" className="font-mono text-xs">
                            {(m.shareWeight * 100).toFixed(1)}%
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-primary font-bold">
                          +{formatCurrency(m.accruedInterest, currency)}
                        </TableCell>
                        <TableCell className="text-right text-foreground font-medium">
                          {m.currentDebt > 0 ? `-${formatCurrency(m.currentDebt, currency)}` : formatCurrency(0, currency)}
                        </TableCell>
                        <TableCell className="text-right px-6 font-bold text-base">
                          {formatCurrency(m.netBalance, currency)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Distribution History Ledger Tab */}
        <TabsContent value="history">
          <Card className="border-none shadow-xl bg-card rounded-2xl overflow-hidden">
            <CardHeader className="bg-blue-600 text-white border-b border-blue-700/30 p-5">
              <CardTitle className="text-lg font-bold text-white">Interest Distribution Audit Ledger</CardTitle>
              <CardDescription className="text-blue-100 text-xs">
                Immutable chronological log of all profit allocations executed by administrators.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="py-4 px-6">Execution Date</TableHead>
                    <TableHead>Reason / Justification</TableHead>
                    <TableHead className="text-right">Total Distributed</TableHead>
                    <TableHead className="text-right">Savers Benefited</TableHead>
                    <TableHead className="text-right px-6">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {distributions.length > 0 ? (
                    distributions.map((dist: any) => {
                      const dateObj = dist.distributedAt instanceof Timestamp 
                        ? dist.distributedAt.toDate() 
                        : new Date(dist.distributedAt || Date.now());
                      return (
                        <TableRow key={dist.id} className="hover:bg-muted/30">
                          <TableCell className="py-4 px-6 font-medium">
                            <div>{format(dateObj, 'PPP')}</div>
                            <div className="text-[11px] text-muted-foreground">{format(dateObj, 'p')}</div>
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-foreground">{dist.justification || 'Regular profit distribution'}</div>
                            <div className="text-[11px] text-muted-foreground">Pool at execution: {formatCurrency(dist.totalSavingsPoolAtDistribution || 0, currency)}</div>
                          </TableCell>
                          <TableCell className="text-right font-bold text-primary">
                            +{formatCurrency(dist.totalDistributed, currency)}
                          </TableCell>
                          <TableCell className="text-right font-medium">
                            {dist.distributions?.length || 0} members
                          </TableCell>
                          <TableCell className="text-right px-6">
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20">
                              <CheckCircle2 className="h-3 w-3 mr-1" /> Reconciled
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : auditLogs.filter((l: any) => l.action === 'ALLOCATE_INTEREST').length > 0 ? (
                    auditLogs.filter((l: any) => l.action === 'ALLOCATE_INTEREST').map((log: any) => {
                      const dateObj = log.timestamp instanceof Timestamp 
                        ? log.timestamp.toDate() 
                        : new Date(log.timestamp || Date.now());
                      return (
                        <TableRow key={log.id} className="hover:bg-muted/30">
                          <TableCell className="py-4 px-6 font-medium">
                            <div>{format(dateObj, 'PPP')}</div>
                            <div className="text-[11px] text-muted-foreground">{format(dateObj, 'p')}</div>
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-foreground">{log.details?.justification || 'Historical profit distribution'}</div>
                            <div className="text-[11px] text-muted-foreground">Admin: {log.performedBy || 'System'}</div>
                          </TableCell>
                          <TableCell className="text-right font-bold text-primary">
                            +{formatCurrency(log.details?.totalDistributed || 0, currency)}
                          </TableCell>
                          <TableCell className="text-right font-medium">
                            {log.details?.memberDistributions?.length || 1} members
                          </TableCell>
                          <TableCell className="text-right px-6">
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20">
                              <CheckCircle2 className="h-3 w-3 mr-1" /> Reconciled
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell colSpan={5} className="h-36 text-center text-muted-foreground italic">
                        No previous profit distributions recorded.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>



      {/* Super Admin Reset Confirmation Dialog */}
      <Dialog open={isResetDialogOpen} onOpenChange={setIsResetDialogOpen}>
        <DialogContent className="sm:max-w-[550px]">
          <form onSubmit={handleResetFinancialData}>
            <DialogHeader>
              <div className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-6 w-6" />
                <DialogTitle className="text-xl font-bold">Confirm Full Financial Reset to 0</DialogTitle>
              </div>
              <DialogDescription className="pt-2">
                This action is <strong className="text-destructive">permanent and irreversible</strong>. All contributions, active loans, debt balances, and accumulated member interest will be set to 0.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-destructive">
                  <ShieldAlert className="h-4 w-4" />
                  Security Verification Required
                </div>
                <p className="text-xs text-muted-foreground">
                  User accounts and login credentials will remain intact. Only the financial ledgers will be reset to a clean zero state.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="reportResetJustification" className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
                  Audit Justification (Required)
                </Label>
                <Textarea 
                  id="reportResetJustification"
                  required
                  placeholder="e.g. Official annual tontine close-out / System initialization for new cycle."
                  value={resetJustification}
                  onChange={(e) => setResetJustification(e.target.value)}
                  className="rounded-xl min-h-[70px] bg-muted border-none"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="reportConfirmationText" className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
                  To confirm, type <span className="font-mono text-destructive select-all font-bold">RESET FINANCIAL DATA</span> below:
                </Label>
                <Input 
                  id="reportConfirmationText"
                  required
                  placeholder="RESET FINANCIAL DATA"
                  value={resetConfirmationText}
                  onChange={(e) => setResetConfirmationText(e.target.value)}
                  className="h-11 rounded-xl font-mono text-sm bg-muted border-none"
                  autoComplete="off"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button 
                type="button" 
                variant="outline" 
                onClick={() => setIsResetDialogOpen(false)}
                disabled={isResetting}
              >
                Cancel
              </Button>
              <Button 
                type="submit" 
                variant="destructive"
                disabled={isResetting || resetConfirmationText.trim() !== 'RESET FINANCIAL DATA' || !resetJustification.trim()}
                className="font-bold shadow-lg"
              >
                {isResetting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Resetting All Financial Data...
                  </>
                ) : (
                  <>
                    <Trash2 className="mr-2 h-4 w-4" />
                    Wipe & Set All Financial Data to 0
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
