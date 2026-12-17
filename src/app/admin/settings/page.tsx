'use client';

import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDoc, useCollection, useMemoFirebase } from '@/firebase/firestore/hooks';
import { doc, collection, query, orderBy } from 'firebase/firestore';
import { useFirestore } from '@/firebase/provider';
import { useUser } from '@/firebase/auth/use-user';
import {
  ShieldCheck,
  Loader2,
  Save,
  Percent,
  Wallet,
  Info,
  Globe,
  Scale,
  AlertTriangle,
  Trash2,
  AlertOctagon,
  RotateCcw,
  CheckCircle2,
  ShieldAlert,
  Landmark,
  CreditCard,
  FileText,
  Lock,
  TrendingUp,
  Sparkles,
  HelpCircle,
  Coins,
  Check,
  Mail,
  Send,
  Eye,
  EyeOff,
  Server
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Badge } from '@/components/ui/badge';
import {
  updateFinancialSettingsAction,
  resetFinancialDataAction,
  initiateInterestDistributionAction,
  getEmailSettingsAction,
  updateEmailSettingsAction,
  testEmailSettingsAction,
  changeSuperAdminEmailAction,
  getBankSettingsAction,
  updateBankSettingsAction,
  testBankConnectionAction,
} from '@/lib/finance-client';
import { getAuth, signOut } from 'firebase/auth';
import { useToast } from '@/hooks/use-toast';
import { useSettings } from '@/context/settings-context';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getDefaultAbout, getDefaultTerms, getDefaultPrivacy, DEFAULT_APP_NAME } from '@/lib/legal-defaults';
import { formatCurrency } from '@/lib/currency';
import { parseAppError, isBrowserOffline } from '@/lib/error-handler';
import { cn } from '@/lib/utils';
import Link from 'next/link';

export default function AdminSettingsPage() {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();
  const { settings, loading: settingsLoading, refreshSettings } = useSettings();
  const currency = settings.currency || 'RWF';

  const userRef = useMemoFirebase(() => user ? doc(firestore, 'users', user.uid) : null, [user]);
  const { data: userData, loading: userLoading } = useDoc(userRef);

  const [isUpdating, setIsUpdating] = useState(false);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [confirmAdminEmail, setConfirmAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('');
  const [isUpdatingEmail, setIsUpdatingEmail] = useState(false);
  const [selectedCurrency, setSelectedCurrency] = useState<string>('RWF');
  const [interestModel, setInterestModel] = useState<string>('one-off');
  const [interestType, setInterestType] = useState<string>('immediate');
  const [depositBankName, setDepositBankName] = useState<string>('');
  const [depositAccountNumber, setDepositAccountNumber] = useState<string>('');
  const [infrastructureBranding, setInfrastructureBranding] = useState<string>('Secure Infrastructure Provided by ORVEXI');
  const [appName, setAppName] = useState<string>('Ikimina App');
  const [primaryColor, setPrimaryColor] = useState<string>('#2563eb');
  const [accentColor, setAccentColor] = useState<string>('#16a34a');
  const [logoUrl, setLogoUrl] = useState<string>('');
  const [borderRadius, setBorderRadius] = useState<string>('10px');
  const [sidebarTheme, setSidebarTheme] = useState<string>('light');
  const [fontFamily, setFontFamily] = useState<string>('sans');
  const [activeTab, setActiveTab] = useState<string>('financials');
  const [aboutUs, setAboutUs] = useState<string>('');
  const [termsOfService, setTermsOfService] = useState<string>('');
  const [privacyPolicy, setPrivacyPolicy] = useState<string>('');
  const [copyrightNotice, setCopyrightNotice] = useState<string>('');

  // Email & SMTP Infrastructure State
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [fromName, setFromName] = useState('');
  const [fromEmail, setFromEmail] = useState('');
  const [emailAppUrl, setEmailAppUrl] = useState('');
  const [hasStoredPassword, setHasStoredPassword] = useState(false);
  const [isEmailConfigured, setIsEmailConfigured] = useState(false);
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [emailJustification, setEmailJustification] = useState('');
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [isLoadingEmailConfig, setIsLoadingEmailConfig] = useState(false);

  // Test Email State
  const [testEmailRecipient, setTestEmailRecipient] = useState('');
  const [isTestingEmail, setIsTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{ success: boolean; message: string } | null>(null);

  // Bank of Kigali API & Secret Manager State
  const [bkEnvironment, setBkEnvironment] = useState<'sandbox' | 'production'>('sandbox');
  const [bkBaseUrl, setBkBaseUrl] = useState('https://api.bk.rw');
  const [bkClientId, setBkClientId] = useState('');
  const [bkPublicKey, setBkPublicKey] = useState('');
  const [bkPrivateKey, setBkPrivateKey] = useState('');
  const [bkClientSecret, setBkClientSecret] = useState('');
  const [bkHasPrivateKey, setBkHasPrivateKey] = useState(false);
  const [bkHasClientSecret, setBkHasClientSecret] = useState(false);
  const [bkJustification, setBkJustification] = useState('');
  const [isSavingBank, setIsSavingBank] = useState(false);
  const [isTestingBank, setIsTestingBank] = useState(false);
  const [bankTestResult, setBankTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Allocation Configuration (Screenshot 3) State
  const [distributeAmountInput, setDistributeAmountInput] = useState<string>('');
  const [justificationInput, setJustificationInput] = useState<string>('');
  const [isInitiatingDistribution, setIsInitiatingDistribution] = useState(false);

  // Super Admin Reset State
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetConfirmationText, setResetConfirmationText] = useState('');
  const [resetJustification, setResetJustification] = useState('');
  const [isWipingLogs, setIsWipingLogs] = useState(false);
  const [isDeletingScript, setIsDeletingScript] = useState(false);
  const [wipeScriptExists, setWipeScriptExists] = useState<boolean | null>(null);

  // Subscriptions for Interest Pool Calculations
  const loansQuery = useMemoFirebase(() => query(collection(firestore, 'loans')), [firestore]);
  const { data: loansSnap } = useCollection(loansQuery);

  const contributionsQuery = useMemoFirebase(() => query(collection(firestore, 'contributions')), [firestore]);
  const { data: contributionsSnap } = useCollection(contributionsQuery);

  const auditLogsQuery = useMemoFirebase(() => query(collection(firestore, 'audit_logs'), orderBy('timestamp', 'desc')), [firestore]);
  const { data: auditLogsSnap } = useCollection(auditLogsQuery);

  const expensesQuery = useMemoFirebase(() => query(collection(firestore, 'expenses')), [firestore]);
  const { data: expensesSnap } = useCollection(expensesQuery);

  const distributionsQuery = useMemoFirebase(() => query(collection(firestore, 'interest_distributions')), [firestore]);
  const { data: distributionsSnap } = useCollection(distributionsQuery);

  const poolMetrics = useMemo(() => {
    const rawLoans = loansSnap?.docs.map(d => d.data()) || [];
    const rawContributions = contributionsSnap?.docs.map(d => d.data()) || [];
    const rawLogs = auditLogsSnap?.docs.map(d => d.data()) || [];
    const rawExpenses = expensesSnap?.docs.map(d => d.data()) || [];
    const rawDistributions = distributionsSnap?.docs.map(d => d.data()) || [];

    const totalRealizedInterest = rawLoans.reduce((acc, l: any) => {
      if (l.status === 'completed' || l.status === 'approved' || l.status === 'active') {
        return acc + (Number(l.interestAmount) || 0);
      }
      return acc;
    }, 0);

    const totalApprovedExpenses = rawExpenses.reduce((acc, e: any) => {
      if (e.status === 'approved' || e.status === 'settled') {
        return acc + (Number(e.amount) || 0);
      }
      return acc;
    }, 0);

    const interimExitDistributed = rawLogs.reduce((acc, log: any) => {
      if (log.action === 'ALLOCATE_INTEREST' && log.details?.interimExitPayout) {
        return acc + (Number(log.details?.totalDistributed) || 0);
      }
      return acc;
    }, 0);

    const lifetimeDistributedInterest = rawDistributions.length > 0
      ? rawDistributions.reduce((acc, d: any) => acc + (Number(d.amountDistributed || d.totalInterestToDistribute || d.amount) || 0), 0) + interimExitDistributed
      : rawLogs.reduce((acc, log: any) => {
        if (log.action === 'ALLOCATE_INTEREST') {
          return acc + (Number(log.details?.totalDistributed) || 0);
        }
        return acc;
      }, 0);

    const netProfit = Math.max(0, totalRealizedInterest - totalApprovedExpenses);
    const availableUndistributedInterest = Math.max(0, netProfit - lifetimeDistributedInterest);

    let totalVerifiedSavings = 0;
    rawContributions.forEach((c: any) => {
      if (c.status === 'verified') {
        totalVerifiedSavings += (Number(c.amount) || 0);
      }
    });

    return {
      totalRealizedInterest,
      totalApprovedExpenses,
      netProfit,
      lifetimeDistributedInterest,
      availableUndistributedInterest,
      totalVerifiedSavings
    };
  }, [loansSnap, contributionsSnap, auditLogsSnap, expensesSnap, distributionsSnap]);

  useEffect(() => {
    if (settings) {
      if (settings.currency) setSelectedCurrency(settings.currency);
      if (settings.interestModel) setInterestModel(settings.interestModel);
      if (settings.interestType) setInterestType(settings.interestType);
      if (settings.depositBankName !== undefined) setDepositBankName(settings.depositBankName);
      if (settings.depositAccountNumber !== undefined) setDepositAccountNumber(settings.depositAccountNumber);
      if (settings.infrastructureBranding !== undefined) setInfrastructureBranding(settings.infrastructureBranding);
      if (settings.appName !== undefined) setAppName(settings.appName);
      if (settings.primaryColor) setPrimaryColor(settings.primaryColor);
      if (settings.accentColor) setAccentColor(settings.accentColor);
      if (settings.logoUrl !== undefined) setLogoUrl(settings.logoUrl);
      if (settings.borderRadius) setBorderRadius(settings.borderRadius);
      if (settings.sidebarTheme) setSidebarTheme(settings.sidebarTheme);
      if (settings.fontFamily) setFontFamily(settings.fontFamily);
      const effectiveName = settings.appName?.trim() || DEFAULT_APP_NAME;
      setAboutUs(settings.aboutUs?.trim() || getDefaultAbout(effectiveName));
      setTermsOfService(settings.termsOfService?.trim() || getDefaultTerms(effectiveName));
      setPrivacyPolicy(settings.privacyPolicy?.trim() || getDefaultPrivacy(effectiveName));
      if (settings.copyrightNotice !== undefined) setCopyrightNotice(settings.copyrightNotice);
    }
  }, [settings]);

  const isAdmin = userData?.role === 'admin';
  const isSuperAdmin = userData?.isSuperAdmin === true || userData?.role === 'admin';
  const isAccountant = userData?.role === 'accountant' || userData?.role === 'senior_accountant';

  const parsedDistributeAmount = Number(distributeAmountInput) || 0;
  const isAmountValid = parsedDistributeAmount > 0 && parsedDistributeAmount <= poolMetrics.availableUndistributedInterest;
  const isAmountExceeded = parsedDistributeAmount > poolMetrics.availableUndistributedInterest;

  const handleQuickFill = (percentage: number) => {
    if (poolMetrics.availableUndistributedInterest <= 0) return;
    const amount = Math.floor((poolMetrics.availableUndistributedInterest * percentage) / 100);
    setDistributeAmountInput(amount.toString());
  };

  const fetchEmailSettings = async () => {
    setIsLoadingEmailConfig(true);
    try {
      const config = await getEmailSettingsAction();
      setSmtpHost(config.smtpHost || '');
      setSmtpPort(config.smtpPort ? String(config.smtpPort) : '587');
      setSmtpSecure(config.smtpSecure ?? false);
      setSmtpUser(config.smtpUser || '');
      setFromName(config.fromName || '');
      setFromEmail(config.fromEmail || '');
      setEmailAppUrl(config.appUrl || '');
      setHasStoredPassword(config.hasPassword);
      setIsEmailConfigured(config.isConfigured);
    } catch (e) {
      console.warn('Could not load email settings:', e);
    } finally {
      setIsLoadingEmailConfig(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      fetchEmailSettings();
    }
    if (isSuperAdmin) {
      getBankSettingsAction()
        .then((res) => {
          setBkEnvironment(res.environment || 'sandbox');
          setBkBaseUrl(res.baseUrl || 'https://api.bk.rw');
          setBkClientId(res.clientId || '');
          setBkPublicKey(res.publicKey || '');
          setBkHasPrivateKey(res.hasPrivateKey);
          setBkHasClientSecret(res.hasClientSecret);
        })
        .catch(() => {});
    }
  }, [isAdmin, isSuperAdmin]);

  useEffect(() => {
    if (isSuperAdmin && user) {
      user.getIdToken()
        .then(token =>
          fetch('/api/admin/audit-logs-cleanup', {
            headers: { Authorization: `Bearer ${token}` },
          })
        )
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (data && typeof data.scriptExists === 'boolean') {
            setWipeScriptExists(data.scriptExists);
          }
        })
        .catch(() => { });
    }
  }, [isSuperAdmin, user]);

  const handleApplyPreset = (preset: 'gmail' | 'sendgrid' | 'brevo' | 'resend') => {
    if (preset === 'gmail') {
      setSmtpHost('smtp.gmail.com');
      setSmtpPort('465');
      setSmtpSecure(true);
    } else if (preset === 'sendgrid') {
      setSmtpHost('smtp.sendgrid.net');
      setSmtpPort('587');
      setSmtpSecure(false);
      setSmtpUser('apikey');
    } else if (preset === 'brevo') {
      setSmtpHost('smtp-relay.brevo.com');
      setSmtpPort('587');
      setSmtpSecure(false);
    } else if (preset === 'resend') {
      setSmtpHost('smtp.resend.com');
      setSmtpPort('465');
      setSmtpSecure(true);
      setSmtpUser('resend');
    }
  };

  const handleSaveEmailSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    if (isBrowserOffline()) {
      return toast({
        variant: 'destructive',
        title: 'Connection Offline',
        description: 'You are currently offline. Please reconnect before saving settings.',
      });
    }

    setIsSavingEmail(true);
    try {
      await updateEmailSettingsAction({
        smtpHost: smtpHost.trim(),
        smtpPort: Number(smtpPort) || 587,
        smtpSecure,
        smtpUser: smtpUser.trim(),
        smtpPass: smtpPass.trim() ? smtpPass.trim() : undefined,
        fromName: fromName.trim() || appName,
        fromEmail: fromEmail.trim() || smtpUser.trim(),
        appUrl: emailAppUrl.trim() || (typeof window !== 'undefined' ? window.location.origin : undefined),
        justification: emailJustification.trim() || 'Configured system SMTP email delivery settings',
      });

      toast({
        title: 'Email Delivery Settings Saved',
        description: 'SMTP connection parameters updated successfully. Member invitations will now be dispatched via this server.',
      });
      setSmtpPass('');
      fetchEmailSettings();
    } catch (err: any) {
      const parsed = parseAppError(err);
      toast({
        variant: 'destructive',
        title: parsed.title || 'Save Failed',
        description: parsed.message,
      });
    } finally {
      setIsSavingEmail(false);
    }
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const recipient = (testEmailRecipient.trim() || user?.email || '').toLowerCase();
    if (!recipient) {
      return toast({
        variant: 'destructive',
        title: 'Recipient Required',
        description: 'Please specify an email address to receive the test email.',
      });
    }

    if (isBrowserOffline()) {
      return toast({
        variant: 'destructive',
        title: 'Connection Offline',
        description: 'You are offline. Please reconnect before testing.',
      });
    }

    setIsTestingEmail(true);
    setTestEmailResult(null);
    try {
      const res = await testEmailSettingsAction({
        targetEmail: recipient,
        testConfig: {
          smtpHost: smtpHost.trim(),
          smtpPort: Number(smtpPort) || 587,
          smtpSecure,
          smtpUser: smtpUser.trim(),
          smtpPass: smtpPass.trim() || undefined,
          fromName: fromName.trim(),
          fromEmail: fromEmail.trim() || smtpUser.trim(),
          appUrl: emailAppUrl.trim(),
        }
      });
      setTestEmailResult({ success: true, message: res.message });
      toast({
        title: 'Test Email Sent Successfully',
        description: res.message,
      });
    } catch (err: any) {
      const parsed = parseAppError(err);
      setTestEmailResult({ success: false, message: parsed.message });
      toast({
        variant: 'destructive',
        title: parsed.title || 'Test Email Failed',
        description: parsed.message,
      });
    } finally {
      setIsTestingEmail(false);
    }
  };

  const handleInitiateDistributionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAccountant) return;

    if (isBrowserOffline()) {
      return toast({
        variant: "destructive",
        title: "Connection Offline",
        description: "You are currently offline. Please reconnect before submitting.",
      });
    }

    if (!isAmountValid) {
      return toast({
        variant: "destructive",
        title: "Invalid Distribution Amount",
        description: `Please enter a valid amount up to ${formatCurrency(poolMetrics.availableUndistributedInterest, currency)}.`,
      });
    }

    if (!justificationInput.trim()) {
      return toast({
        variant: "destructive",
        title: "Justification Required",
        description: "Please provide audit justification and resolution notes.",
      });
    }

    setIsInitiatingDistribution(true);
    try {
      const res = await initiateInterestDistributionAction({
        totalInterestToDistribute: parsedDistributeAmount,
        justification: justificationInput.trim(),
      });

      toast({
        title: "Interest Distribution Proposal Initiated",
        description: `Proposal #${res.requestId.slice(0, 10)} for ${formatCurrency(res.totalInterestToDistribute, currency)} submitted to Approvals Hub for dual-control Super Admin sign-off.`,
      });

      setDistributeAmountInput('');
      setJustificationInput('');
    } catch (err: any) {
      const parsed = parseAppError(err);
      toast({
        variant: "destructive",
        title: parsed.title || "Failed to Initiate Proposal",
        description: parsed.message,
      });
    } finally {
      setIsInitiatingDistribution(false);
    }
  };

  const handleUpdateSettings = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isAdmin) return;

    setIsUpdating(true);
    const formData = new FormData(e.currentTarget);
    const loanInterestRate = Number(formData.get('loanInterestRate'));
    const contributionInterestRate = Number(formData.get('contributionInterestRate'));
    const maxLoanPercentage = Number(formData.get('maxLoanPercentage'));
    const maxLendingPoolPercentage = Number(formData.get('maxLendingPoolPercentage')) || 90;
    const maxRepaymentPeriod = Number(formData.get('maxRepaymentPeriod')) || 12;
    const minLoanAmount = Number(formData.get('minLoanAmount'));
    const penaltyRate = Number(formData.get('penaltyRate'));
    const depositBankNameVal = (formData.get('depositBankName') as string)?.trim() ?? depositBankName;
    const depositAccountNumberVal = (formData.get('depositAccountNumber') as string)?.trim() ?? depositAccountNumber;
    const infrastructureBrandingVal = (formData.get('infrastructureBranding') as string)?.trim() || infrastructureBranding;
    const appNameVal = (formData.get('appName') as string)?.trim() || appName || 'Ikimina App';
    const primaryColorVal = (formData.get('primaryColor') as string)?.trim() || primaryColor || '#2563eb';
    const accentColorVal = (formData.get('accentColor') as string)?.trim() || accentColor || '#16a34a';
    const logoUrlVal = (formData.get('logoUrl') as string)?.trim() ?? logoUrl;
    const aboutUsVal = (formData.get('aboutUs') as string)?.trim() ?? aboutUs;
    const termsOfServiceVal = (formData.get('termsOfService') as string)?.trim() ?? termsOfService;
    const privacyPolicyVal = (formData.get('privacyPolicy') as string)?.trim() ?? privacyPolicy;
    const copyrightNoticeVal = (formData.get('copyrightNotice') as string)?.trim() ?? copyrightNotice;
    const justification = formData.get('justification') as string;

    try {
      await updateFinancialSettingsAction({
        currency: selectedCurrency,
        loanInterestRate,
        interestModel,
        interestType,
        contributionInterestRate,
        maxLoanPercentage,
        maxLendingPoolPercentage,
        maxRepaymentPeriod,
        minLoanAmount,
        penaltyRate,
        depositBankName: depositBankNameVal,
        depositAccountNumber: depositAccountNumberVal,
        infrastructureBranding: infrastructureBrandingVal,
        appName: appNameVal,
        primaryColor: primaryColorVal,
        accentColor: accentColorVal,
        logoUrl: logoUrlVal,
        borderRadius,
        sidebarTheme,
        fontFamily,
        aboutUs: aboutUsVal,
        termsOfService: termsOfServiceVal,
        privacyPolicy: privacyPolicyVal,
        copyrightNotice: copyrightNoticeVal,
        justification
      });
      await refreshSettings();
      toast({ title: "Settings Updated", description: "Financial policies and platform identity updated successfully." });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Update Failed", description: error.message });
    } finally {
      setIsUpdating(false);
    }
  };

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
        adminEmail: user?.email || ''
      });

      toast({
        title: "Financial Ledger Reset to 0",
        description: `Successfully wiped ${result?.summary?.contributionsDeleted || 0} contributions, ${result?.summary?.loansDeleted || 0} loans, ${result?.summary?.finalPayoutsDeleted || 0} account closures, ${result?.summary?.campaignRequestsDeleted || 0} payout campaigns, ${result?.summary?.expensesDeleted || 0} operating expenses, and reset all member savings and interest balances to 0.`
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

  const handleWipeAuditLogs = async () => {
    if (!isSuperAdmin || !user) return;
    if (!window.confirm("Are you sure you want to completely wipe all audit log records? This cannot be undone.")) {
      return;
    }
    setIsWipingLogs(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/audit-logs-cleanup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'wipe' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to wipe audit logs');
      toast({ title: "Audit Logs Wiped Clean", description: data.message });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Wipe Failed", description: err.message });
    } finally {
      setIsWipingLogs(false);
    }
  };

  const handleDeleteWipeScript = async () => {
    if (!isSuperAdmin || !user) return;
    if (!window.confirm("Are you sure you want to permanently delete the wipe script from the server?")) {
      return;
    }
    setIsDeletingScript(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/audit-logs-cleanup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'delete-script' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to delete script');
      setWipeScriptExists(false);
      toast({ title: "Script Deleted", description: data.message });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Deletion Failed", description: err.message });
    } finally {
      setIsDeletingScript(false);
    }
  };

  if (userLoading || settingsLoading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAdmin && !isAccountant) {
    return (
      <div className="p-8 flex flex-col items-center justify-center min-h-[50vh] space-y-4">
        <ShieldCheck className="h-12 w-12 text-destructive" />
        <h2 className="text-2xl font-bold font-headline">Access Restricted</h2>
        <p className="text-muted-foreground">Only administrators and accountants can access system settings.</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto p-3.5 sm:p-6 md:p-8 space-y-4 sm:space-y-6 md:space-y-8 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-[13px] font-bold font-headline text-foreground">System Settings</h1>
          <p className="text-[12px] font-bold text-muted-foreground">Manage financial rules, profit distribution configuration, platform identity, and administrative tools</p>
        </div>
        {isSuperAdmin && (
          <Badge variant="outline" className="self-start sm:self-auto bg-primary/10 text-primary border-primary/20 px-2.5 py-0.5 text-[9px] font-bold">
            Super Administrator Active
          </Badge>
        )}
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4 sm:space-y-6">
        <div className="w-full overflow-x-auto no-scrollbar pb-1">
          <TabsList className="inline-flex w-full min-w-max sm:min-w-0 sm:grid sm:grid-cols-6 bg-muted p-1 rounded-xl h-11 border border-border/60 gap-1">
            <TabsTrigger id="tab-financials" value="financials" className="rounded-lg font-bold text-xs gap-2 px-3 sm:px-4 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Wallet className="h-4 w-4 text-primary" /> Financials
            </TabsTrigger>
            <TabsTrigger id="tab-interest" value="interest" className="rounded-lg font-bold text-xs gap-2 px-3 sm:px-4 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <TrendingUp className="h-4 w-4 text-primary" /> Interest Allocation
            </TabsTrigger>
            <TabsTrigger id="tab-identity" value="identity" className="rounded-lg font-bold text-xs gap-2 px-3 sm:px-4 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <ShieldCheck className="h-4 w-4 text-primary" /> Identity
            </TabsTrigger>
            <TabsTrigger id="tab-email" value="email" className="rounded-lg font-bold text-xs gap-2 px-3 sm:px-4 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
              <Mail className="h-4 w-4 text-primary" /> Email Delivery
            </TabsTrigger>
            {isSuperAdmin && (
              <TabsTrigger id="tab-bank" value="bank" className="rounded-lg font-bold text-xs gap-2 px-3 sm:px-4 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                <Landmark className="h-4 w-4 text-primary" /> Bank API
              </TabsTrigger>
            )}
            {isSuperAdmin && (
              <TabsTrigger id="tab-reset" value="reset" className="rounded-lg font-bold text-xs gap-2 px-3 sm:px-4 whitespace-nowrap shrink-0 data-[state=active]:bg-background data-[state=active]:text-destructive data-[state=active]:shadow-sm">
                <RotateCcw className="h-4 w-4" /> Reset
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        {/* 1. FINANCIAL POLICIES TAB */}
        <TabsContent value="financials" className="mt-0 space-y-4 sm:space-y-6">
          <form onSubmit={handleUpdateSettings} className="space-y-6">
            {/* Regional Settings Card */}
            <Card className="border border-border shadow-sm bg-card rounded-[10px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-[13px] font-bold">
                  <Globe className="h-4 w-4 text-primary" /> Regional Settings
                </CardTitle>
                <CardDescription>Configure currency and display preferences</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 max-w-sm">
                  <Label>System Currency</Label>
                  <Select value={selectedCurrency} onValueChange={setSelectedCurrency}>
                    <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                      <SelectValue placeholder="Select Currency" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="RWF">Rwandan Franc (RWF)</SelectItem>
                      <SelectItem value="USD">US Dollar ($)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {/* Lending Constraints Card */}
            <Card className="border border-border shadow-sm bg-card rounded-[10px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-xl text-primary">
                  <Wallet className="h-5 w-5" /> Lending Constraints
                </CardTitle>
                <CardDescription>Define limits for member loans and risk management</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1 font-bold">Member Borrowing Power (%) <Percent className="h-3 w-3 text-primary" /></Label>
                    <Input
                      name="maxLoanPercentage"
                      type="number"
                      step="1"
                      defaultValue={settings.maxLoanPercentage ?? 200}
                      required
                      className="h-11 rounded-[10px] bg-muted border-none font-bold"
                    />
                    <p className="text-[10px] text-muted-foreground leading-tight">
                      Max % of total verified contributions an individual member can borrow (e.g. 200% allows borrowing 2x their savings).
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label className="flex items-center gap-1 font-bold text-primary">Lending Pool Ceiling (% of Total Assets) <Percent className="h-3 w-3 text-primary" /></Label>
                    <Input
                      name="maxLendingPoolPercentage"
                      type="number"
                      step="1"
                      min="1"
                      max="100"
                      defaultValue={settings.maxLendingPoolPercentage ?? 90}
                      required
                      className="h-11 rounded-[10px] bg-muted border-none font-bold text-primary"
                    />
                    <p className="text-[10px] text-muted-foreground leading-tight">
                      Ceiling % of total net assets permitted for active loans. If active loans reach this %, new loans are blocked.
                    </p>
                  </div>
                </div>

                <div className="grid gap-6 md:grid-cols-2 pt-2">
                  <div className="space-y-2">
                    <Label>Min Loan Amount</Label>
                    <Input
                      name="minLoanAmount"
                      type="number"
                      defaultValue={settings.minLoanAmount || 5000}
                      required
                      className="h-11 rounded-[10px] bg-muted border-none"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Minimum threshold required per loan request.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label className="flex items-center gap-1 font-bold">
                      Max Loan Repayment Period (Months)
                    </Label>
                    <Input
                      name="maxRepaymentPeriod"
                      type="number"
                      step="1"
                      min="1"
                      max="60"
                      defaultValue={settings.maxRepaymentPeriod ?? 12}
                      required
                      className="h-11 rounded-[10px] bg-muted border-none font-bold"
                    />
                    <p className="text-[10px] text-muted-foreground leading-tight">
                      Standard policy repayment ceiling. Borrowers requesting a period longer than this will require special management approval.
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-border">
                  <div className="space-y-2 max-w-sm">
                    <Label className="flex items-center gap-1">Late Payment Penalty (%) <AlertTriangle className="h-3 w-3 text-foreground" /></Label>
                    <Input
                      name="penaltyRate"
                      type="number"
                      min="0"
                      step="0.1"
                      defaultValue={settings.penaltyRate ?? 2}
                      required
                      className="h-11 rounded-[10px] bg-muted border-none"
                    />
                    <p className="text-[10px] text-muted-foreground">Rate applied to installments past their due date.</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Deposit Bank Information Card */}
            <Card className="border border-border shadow-sm bg-card rounded-[10px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-xl text-primary">
                  <Landmark className="h-5 w-5" /> Deposit Bank &amp; Account Details
                </CardTitle>
                <CardDescription>
                  Configure the deposit account where members send contributions and loan repayments.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="font-bold flex items-center gap-1.5">
                      <Landmark className="h-4 w-4 text-primary" /> Deposit Bank Name
                    </Label>
                    <Input
                      name="depositBankName"
                      value={depositBankName}
                      onChange={(e) => setDepositBankName(e.target.value)}
                      placeholder="e.g. Bank of Kigali, Equity Bank, I&M Bank"
                      className="h-11 rounded-[10px] bg-muted border-none font-medium"
                    />
                    <p className="text-[10px] text-muted-foreground">The commercial bank name where members deposit funds.</p>
                  </div>
                  <div className="space-y-2">
                    <Label className="font-bold flex items-center gap-1.5">
                      <CreditCard className="h-4 w-4 text-primary" /> Deposit Account Number
                    </Label>
                    <Input
                      name="depositAccountNumber"
                      value={depositAccountNumber}
                      onChange={(e) => setDepositAccountNumber(e.target.value)}
                      placeholder="e.g. 00044-01234567-89"
                      className="h-11 rounded-[10px] bg-muted border-none font-mono font-medium"
                    />
                    <p className="text-[10px] text-muted-foreground">The account number displayed below amount inputs.</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Interest Policy Card */}
            <Card className="border border-border shadow-sm bg-card rounded-[10px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-xl text-primary">
                  <Scale className="h-5 w-5" /> Interest Policy (LOCKED Fields)
                </CardTitle>
                <CardDescription>Configure global rates that will be locked during loan requests and approvals</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Interest Model</Label>
                    <Select value={interestModel} onValueChange={setInterestModel}>
                      <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                        <SelectValue placeholder="Select Model" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="one-off">One-Off (Flat)</SelectItem>
                        <SelectItem value="monthly">Monthly Interest</SelectItem>
                        <SelectItem value="yearly">Yearly (APR)</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[10px] text-muted-foreground">Sets how interest is calculated globally.</p>
                  </div>
                  <div className="space-y-2">
                    <Label>Interest Type (Deduction)</Label>
                    <Select value={interestType} onValueChange={setInterestType}>
                      <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                        <SelectValue placeholder="Select Type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="immediate">Discounted (Deduct Now)</SelectItem>
                        <SelectItem value="afterward">Added-on (Pay Later)</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[10px] text-muted-foreground">Sets if interest is taken at source or added to principal.</p>
                  </div>
                </div>
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Global Interest Rate (%)</Label>
                    <Input
                      name="loanInterestRate"
                      type="number"
                      min="0"
                      step="0.01"
                      defaultValue={settings.loanInterestRate ?? 10}
                      required
                      className="h-11 rounded-[10px] bg-muted border-none"
                    />
                    <p className="text-[10px] text-muted-foreground">Rate charged to borrowers.</p>
                  </div>
                  <div className="space-y-2">
                    <Label>Target Monthly Contribution</Label>
                    <Input
                      name="contributionInterestRate"
                      type="number"
                      defaultValue={settings.contributionInterestRate || 50000}
                      required
                      className="h-11 rounded-[10px] bg-muted border-none"
                    />
                    <p className="text-[10px] text-muted-foreground">Standard monthly contribution target.</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Authorization Card */}
            <Card className="border border-border shadow-sm bg-card rounded-[10px] border-primary/10">
              <CardHeader>
                <CardTitle className="text-xl">Authorization</CardTitle>
                <CardDescription>Confirm changes with a permanent audit justification</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="justification">Audit Justification</Label>
                  <Textarea
                    id="justification"
                    name="justification"
                    placeholder="E.g., Adjusted borrowing limits based on Board resolution..."
                    required
                    className="rounded-[10px] min-h-[100px] bg-muted border-none"
                  />
                </div>
                <Button type="submit" disabled={isUpdating} className="w-full h-12 rounded-[10px] font-bold shadow-lg shadow-primary/20">
                  {isUpdating ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Save className="mr-2 h-5 w-5" />}
                  Save Financial Policies
                </Button>
              </CardContent>
            </Card>
          </form>
        </TabsContent>

        {/* 2. INTEREST ALLOCATION CONFIGURATION TAB (SCREENSHOT 3) */}
        <TabsContent value="interest" className="mt-0 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Left Card: Allocation Configuration Form */}
            <div className="md:col-span-7 space-y-6">
              <Card className="border-none shadow-xl bg-card rounded-2xl overflow-hidden">
                <CardHeader className="bg-blue-600 text-white border-b border-blue-700/60 p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                        <Sparkles className="h-4 w-4" /> Allocation Configuration
                      </CardTitle>
                      <CardDescription className="text-blue-100 text-xs mt-0.5">
                        Set the total profit amount to be credited pro-rata.
                      </CardDescription>
                    </div>
                    {poolMetrics.availableUndistributedInterest > 0 && (
                      <Badge className="bg-white/20 text-white border-none text-[10px] font-bold">
                        Available: {formatCurrency(poolMetrics.availableUndistributedInterest, currency)}
                      </Badge>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-6 space-y-5">
                  <form onSubmit={handleInitiateDistributionSubmit} className="space-y-5">
                    {/* Amount Input with Quick-Fills */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="distribute-amount" className="text-xs font-bold uppercase tracking-wider text-foreground">
                          Distribution Amount ({currency})
                        </Label>
                        {poolMetrics.availableUndistributedInterest > 0 && (
                          <span className="text-[11px] font-bold text-primary">
                            Max: {formatCurrency(poolMetrics.availableUndistributedInterest, currency)}
                          </span>
                        )}
                      </div>

                      <Input
                        id="distribute-amount"
                        type="number"
                        min="1"
                        max={poolMetrics.availableUndistributedInterest}
                        step="1"
                        required
                        disabled={poolMetrics.availableUndistributedInterest <= 0 || isInitiatingDistribution}
                        placeholder="e.g. 0"
                        value={distributeAmountInput}
                        onChange={(e) => setDistributeAmountInput(e.target.value)}
                        className={`h-12 rounded-xl text-lg font-bold bg-muted/40 border-2 ${isAmountExceeded
                          ? 'border-destructive text-destructive focus-visible:ring-destructive'
                          : isAmountValid
                            ? 'border-green-600/50'
                            : ''
                          }`}
                      />

                      {/* Quick Fill Buttons */}
                      {poolMetrics.availableUndistributedInterest > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          <span className="text-[10px] font-bold uppercase text-muted-foreground mr-1">Quick Fill:</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleQuickFill(100)}
                            className="h-6 text-[10px] font-bold px-2 rounded-md hover:border-primary/50 text-primary border-primary/30"
                          >
                            100% ({formatCurrency(poolMetrics.availableUndistributedInterest, currency)})
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleQuickFill(50)}
                            className="h-6 text-[10px] font-bold px-2 rounded-md hover:border-primary/50"
                          >
                            50% ({formatCurrency(Math.floor(poolMetrics.availableUndistributedInterest * 0.5), currency)})
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleQuickFill(25)}
                            className="h-6 text-[10px] font-bold px-2 rounded-md hover:border-primary/50"
                          >
                            25% ({formatCurrency(Math.floor(poolMetrics.availableUndistributedInterest * 0.25), currency)})
                          </Button>
                        </div>
                      )}

                      {/* Status / Notices */}
                      {isAmountExceeded && (
                        <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-xl text-xs text-destructive font-bold flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <div>
                            <p>Amount exceeds available undistributed pool.</p>
                            <p className="text-[11px] font-normal opacity-90 mt-0.5">
                              The maximum unallocated profit currently available to share is {formatCurrency(poolMetrics.availableUndistributedInterest, currency)}.
                            </p>
                          </div>
                        </div>
                      )}

                      {poolMetrics.availableUndistributedInterest <= 0 && (
                        <div className="p-3 bg-muted rounded-xl text-xs text-muted-foreground flex items-center gap-2">
                          <Info className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span>All realized loan interests have already been distributed to members.</span>
                        </div>
                      )}
                    </div>

                    {/* Audit Justification */}
                    <div className="space-y-2">
                      <Label htmlFor="audit-justification" className="text-xs font-bold uppercase tracking-wider text-foreground">
                        Audit Justification &amp; Resolution Notes <span className="text-destructive">*</span>
                      </Label>
                      <Textarea
                        id="audit-justification"
                        required
                        disabled={poolMetrics.availableUndistributedInterest <= 0 || isInitiatingDistribution}
                        placeholder="e.g. Q3 2026 interest dividend allocation approved by executive committee for fully repaid cooperative loans."
                        value={justificationInput}
                        onChange={(e) => setJustificationInput(e.target.value)}
                        rows={3}
                        className="rounded-xl text-xs bg-muted/40"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        This note will be permanently logged in the Immutable Audit Trail and attached to all member ledger statements.
                      </p>
                    </div>

                    {!isAccountant && (
                      <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <p className="leading-relaxed">
                          <strong>Dual-Control Requirement:</strong> Interest distribution proposals must be initiated by an Accountant or Senior Accountant. Administrators review and approve proposals in the <Link href="/admin/approvals" className="font-bold underline text-primary">Approvals Hub</Link>.
                        </p>
                      </div>
                    )}

                    {/* Submit Action */}
                    <Button
                      type="submit"
                      disabled={!isAccountant || !isAmountValid || !justificationInput.trim() || isInitiatingDistribution}
                      className="w-full h-11 rounded-xl font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-md transition-all gap-2"
                    >
                      {isInitiatingDistribution ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" /> Staging Distribution Proposal...
                        </>
                      ) : (
                        <>
                          <Check className="h-4 w-4" /> Review &amp; Distribute Profits
                        </>
                      )}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>

            {/* Right Card: Two Payout Channels & Calculation Formula (Screenshot 3) */}
            <div className="md:col-span-5 space-y-6">
              <div className="bg-primary/5 border border-primary/20 rounded-2xl p-5 space-y-4 shadow-sm">
                <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wider">
                  <HelpCircle className="h-4 w-4" /> Two Payout Channels
                </div>

                <div className="space-y-3 text-xs text-muted-foreground">
                  <div className="flex items-start gap-2.5">
                    <div className="h-1.5 w-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-foreground font-semibold">Add to Total Contribution (Reinvestment):</strong>{' '}
                      Excluded from cash payouts. Directly creates a verified contribution savings record, boosting the member&apos;s savings and future loan qualification multiplier.
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <div className="h-1.5 w-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                    <div>
                      <strong className="text-foreground font-semibold">Receive Cash Payout:</strong>{' '}
                      Directly credits the member&apos;s liquid accrued interest balance for cash disbursement.
                    </div>
                  </div>
                </div>

                {/* Organization Logo, Radius, Sidebar Theme & Typography */}
                <div className="space-y-6 pt-2 border-t border-border">
                  <div className="space-y-2 max-w-xl">
                    <Label htmlFor="logoUrl" className="font-bold flex items-center gap-1.5">
                      Organization Logo URL
                    </Label>
                    <div className="flex items-center gap-3">
                      <Input
                        id="logoUrl"
                        name="logoUrl"
                        value={logoUrl}
                        onChange={(e) => setLogoUrl(e.target.value)}
                        placeholder="https://example.com/logo.png (leave blank for default icon)"
                        className="h-11 rounded-[10px] bg-muted border-none font-medium"
                      />
                      {logoUrl && (
                        <img
                          src={logoUrl}
                          alt="Logo preview"
                          className="h-11 w-11 rounded-[10px] object-contain border border-border bg-background p-1 shrink-0"
                        />
                      )}
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Replaces the default wallet icon in the sidebar, admin portal, and login screen.
                    </p>
                  </div>

                  <div className="grid gap-6 md:grid-cols-3">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold">UI Corner Radius</Label>
                      <Select value={borderRadius} onValueChange={setBorderRadius}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Radius" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="4px">Sharp (4px)</SelectItem>
                          <SelectItem value="10px">Standard (10px)</SelectItem>
                          <SelectItem value="16px">Soft / Rounded (16px)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-bold">Sidebar Surface Style</Label>
                      <Select value={sidebarTheme} onValueChange={setSidebarTheme}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Surface" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="light">Light (Default)</SelectItem>
                          <SelectItem value="dark">Dark Slate</SelectItem>
                          <SelectItem value="brand">Brand-Tinted</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-bold">Typography Preset</Label>
                      <Select value={fontFamily} onValueChange={setFontFamily}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Font" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sans">Modern Sans</SelectItem>
                          <SelectItem value="geometric">Geometric</SelectItem>
                          <SelectItem value="institutional">Institutional (Serif)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-primary/10 space-y-2">
                  <div className="text-[11px] font-semibold text-primary uppercase tracking-wider">
                    Calculation Formula
                  </div>
                  <div className="bg-background border border-border/80 rounded-xl p-3.5 shadow-xs">
                    <div className="text-xs font-mono font-medium text-foreground flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <span className="text-primary font-semibold">Member Share</span>
                      <span className="text-muted-foreground">=</span>
                      <span className="bg-primary/10 text-primary border border-primary/20 px-2 py-0.5 rounded-md font-medium">
                        (Member Savings &divide; Total Savings)
                      </span>
                      <span className="text-muted-foreground">&times;</span>
                      <span className="font-semibold text-foreground">Total Dividend</span>
                    </div>
                  </div>
                </div>

                {/* Organization Logo, Radius, Sidebar Theme & Typography */}
                <div className="space-y-6 pt-2 border-t border-border">
                  <div className="space-y-2 max-w-xl">
                    <Label htmlFor="logoUrl" className="font-bold flex items-center gap-1.5">
                      Organization Logo URL
                    </Label>
                    <div className="flex items-center gap-3">
                      <Input
                        id="logoUrl"
                        name="logoUrl"
                        value={logoUrl}
                        onChange={(e) => setLogoUrl(e.target.value)}
                        placeholder="https://example.com/logo.png (leave blank for default icon)"
                        className="h-11 rounded-[10px] bg-muted border-none font-medium"
                      />
                      {logoUrl && (
                        <img
                          src={logoUrl}
                          alt="Logo preview"
                          className="h-11 w-11 rounded-[10px] object-contain border border-border bg-background p-1 shrink-0"
                        />
                      )}
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Replaces the default wallet icon in the sidebar, admin portal, and login screen.
                    </p>
                  </div>

                  <div className="grid gap-6 md:grid-cols-3">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold">UI Corner Radius</Label>
                      <Select value={borderRadius} onValueChange={setBorderRadius}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Radius" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="4px">Sharp (4px)</SelectItem>
                          <SelectItem value="10px">Standard (10px)</SelectItem>
                          <SelectItem value="16px">Soft / Rounded (16px)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-bold">Sidebar Surface Style</Label>
                      <Select value={sidebarTheme} onValueChange={setSidebarTheme}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Surface" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="light">Light (Default)</SelectItem>
                          <SelectItem value="dark">Dark Slate</SelectItem>
                          <SelectItem value="brand">Brand-Tinted</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-bold">Typography Preset</Label>
                      <Select value={fontFamily} onValueChange={setFontFamily}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Font" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sans">Modern Sans</SelectItem>
                          <SelectItem value="geometric">Geometric</SelectItem>
                          <SelectItem value="institutional">Institutional (Serif)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Once initiated, the distribution proposal will appear in the <Link href="/admin/approvals" className="font-bold text-primary hover:underline">Approvals Hub &rarr;</Link> for Super Administrator dual-control sign-off.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* 3. PLATFORM IDENTITY & LEGAL POLICIES TAB */}
        <TabsContent value="identity" className="mt-0 space-y-6">
          <form onSubmit={handleUpdateSettings}>
            <Card className="border border-border shadow-sm bg-card rounded-[10px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-xl text-primary">
                  <ShieldCheck className="h-5 w-5" /> Platform Branding, Footer &amp; Legal Policies
                </CardTitle>
                <CardDescription>
                  Customize the platform footer, infrastructure attribution, About Us section, Terms of Service, and Privacy Policy.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* App Name */}
                <div className="space-y-2 max-w-md">
                  <Label htmlFor="appName" className="font-bold flex items-center gap-1.5">
                    <Globe className="h-4 w-4 text-primary" /> Application Name
                  </Label>
                  <Input
                    id="appName"
                    name="appName"
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder="e.g. Umurenge Savings Group"
                    maxLength={60}
                    className="h-11 rounded-[10px] bg-muted border-none font-bold"
                  />
                  <p className="text-[10px] text-muted-foreground leading-relaxed">
                    Shown in the header, login screen, footer, and legal pages across the member and admin portals.
                  </p>
                </div>

                {/* App Colors */}
                <div className="space-y-3 pt-2 border-t border-border">
                  <div className="flex items-center justify-between">
                    <Label className="font-bold flex items-center gap-1.5">
                      App Theme Colors
                    </Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPrimaryColor('#2563eb');
                        setAccentColor('#16a34a');
                      }}
                      className="h-7 px-2.5 text-[11px] font-bold text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="h-3 w-3 mr-1" /> Reset Defaults
                    </Button>
                  </div>
                  <div className="grid gap-6 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="primaryColor" className="text-xs font-bold">Primary Color (Replaces Blue)</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={primaryColor}
                          onChange={(e) => setPrimaryColor(e.target.value)}
                          className="h-11 w-14 rounded-[10px] border border-border bg-muted p-1 cursor-pointer shrink-0"
                          aria-label="Primary color picker"
                        />
                        <Input
                          id="primaryColor"
                          name="primaryColor"
                          value={primaryColor}
                          onChange={(e) => setPrimaryColor(e.target.value)}
                          placeholder="#2563eb"
                          maxLength={7}
                          className="h-11 rounded-[10px] bg-muted border-none font-mono font-bold uppercase"
                        />
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        Applies to primary buttons, active tabs, links, and brand highlights.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="accentColor" className="text-xs font-bold">Accent / Success Color (Replaces Green)</Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={accentColor}
                          onChange={(e) => setAccentColor(e.target.value)}
                          className="h-11 w-14 rounded-[10px] border border-border bg-muted p-1 cursor-pointer shrink-0"
                          aria-label="Accent color picker"
                        />
                        <Input
                          id="accentColor"
                          name="accentColor"
                          value={accentColor}
                          onChange={(e) => setAccentColor(e.target.value)}
                          placeholder="#16a34a"
                          maxLength={7}
                          className="h-11 rounded-[10px] bg-muted border-none font-mono font-bold uppercase"
                        />
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        Applies to approval actions, positive badges, and success highlights.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Organization Logo, Radius, Sidebar Theme & Typography */}
                <div className="space-y-6 pt-2 border-t border-border">
                  <div className="space-y-2 max-w-xl">
                    <Label htmlFor="logoUrl" className="font-bold flex items-center gap-1.5">
                      Organization Logo URL
                    </Label>
                    <div className="flex items-center gap-3">
                      <Input
                        id="logoUrl"
                        name="logoUrl"
                        value={logoUrl}
                        onChange={(e) => setLogoUrl(e.target.value)}
                        placeholder="https://example.com/logo.png (leave blank for default icon)"
                        className="h-11 rounded-[10px] bg-muted border-none font-medium"
                      />
                      {logoUrl && (
                        <img
                          src={logoUrl}
                          alt="Logo preview"
                          className="h-11 w-11 rounded-[10px] object-contain border border-border bg-background p-1 shrink-0"
                        />
                      )}
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Replaces the default wallet icon in the sidebar, admin portal, and login screen.
                    </p>
                  </div>

                  <div className="grid gap-6 md:grid-cols-3">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold">UI Corner Radius</Label>
                      <Select value={borderRadius} onValueChange={setBorderRadius}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Radius" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="4px">Sharp (4px)</SelectItem>
                          <SelectItem value="10px">Standard (10px)</SelectItem>
                          <SelectItem value="16px">Soft / Rounded (16px)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-bold">Sidebar Surface Style</Label>
                      <Select value={sidebarTheme} onValueChange={setSidebarTheme}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Surface" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="light">Light (Default)</SelectItem>
                          <SelectItem value="dark">Dark Slate</SelectItem>
                          <SelectItem value="brand">Brand-Tinted</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-bold">Typography Preset</Label>
                      <Select value={fontFamily} onValueChange={setFontFamily}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Font" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sans">Modern Sans</SelectItem>
                          <SelectItem value="geometric">Geometric</SelectItem>
                          <SelectItem value="institutional">Institutional (Serif)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Attribution and Copyright Row */}
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="infrastructureBranding" className="font-bold flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-primary" /> Footer Infrastructure Attribution
                    </Label>
                    <Input
                      id="infrastructureBranding"
                      name="infrastructureBranding"
                      value={infrastructureBranding}
                      onChange={(e) => setInfrastructureBranding(e.target.value)}
                      placeholder="e.g. Secure Infrastructure Provided by ORVEXI"
                      className="h-11 rounded-[10px] bg-muted border-none font-medium"
                    />
                    <p className="text-[10px] text-muted-foreground leading-relaxed">
                      Displayed in the footer across member &amp; admin login cards and portal.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="copyrightNotice" className="font-bold flex items-center gap-1.5">
                      <FileText className="h-4 w-4 text-primary" /> Custom Copyright Statement
                    </Label>
                    <Input
                      id="copyrightNotice"
                      name="copyrightNotice"
                      value={copyrightNotice}
                      onChange={(e) => setCopyrightNotice(e.target.value)}
                      placeholder={`e.g. © ${new Date().getFullYear()} ${appName || 'Your Organization'}. All rights reserved.`}
                      className="h-11 rounded-[10px] bg-muted border-none font-medium"
                    />
                    <p className="text-[10px] text-muted-foreground leading-relaxed">
                      Leave blank to automatically display the default copyright with the current year.
                    </p>
                  </div>
                </div>

                {/* About Us */}
                <div className="space-y-2 pt-2 border-t border-border">
                  <Label htmlFor="aboutUs" className="font-bold flex items-center gap-1.5">
                    <Info className="h-4 w-4 text-primary" /> About Us (Organization / Scheme Description)
                  </Label>
                  <Textarea
                    id="aboutUs"
                    name="aboutUs"
                    value={aboutUs}
                    onChange={(e) => setAboutUs(e.target.value)}
                    placeholder="Describe your savings group, mission, community objectives, and scheme overview..."
                    rows={4}
                    className="rounded-[10px] bg-muted border-none font-medium text-xs leading-relaxed resize-y"
                  />
                  <p className="text-[10px] text-muted-foreground leading-relaxed">
                    Displayed when members or administrators click &ldquo;About&rdquo; in the desktop footer.
                  </p>
                </div>

                {/* Terms of Service */}
                <div className="space-y-2 pt-2 border-t border-border">
                  <Label htmlFor="termsOfService" className="font-bold flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-primary" /> Terms of Service &amp; Governance Rules
                  </Label>
                  <Textarea
                    id="termsOfService"
                    name="termsOfService"
                    value={termsOfService}
                    onChange={(e) => setTermsOfService(e.target.value)}
                    placeholder="Specify contribution commitments, loan repayment obligations, penalty terms, and governance policies..."
                    rows={12}
                    className="rounded-[10px] bg-muted border-none font-medium text-xs leading-relaxed resize-y"
                  />
                  <p className="text-[10px] text-muted-foreground leading-relaxed">
                    Displayed when members or administrators click &ldquo;Terms of Service&rdquo; in the desktop footer.
                  </p>
                </div>

                {/* Privacy Policy */}
                <div className="space-y-2 pt-2 border-t border-border">
                  <Label htmlFor="privacyPolicy" className="font-bold flex items-center gap-1.5">
                    <Lock className="h-4 w-4 text-primary" /> Privacy Policy &amp; Data Protection
                  </Label>
                  <Textarea
                    id="privacyPolicy"
                    name="privacyPolicy"
                    value={privacyPolicy}
                    onChange={(e) => setPrivacyPolicy(e.target.value)}
                    placeholder="Detail member data confidentiality, financial record security, and access standards..."
                    rows={12}
                    className="rounded-[10px] bg-muted border-none font-medium text-xs leading-relaxed resize-y"
                  />
                  <p className="text-[10px] text-muted-foreground leading-relaxed">
                    Displayed when members or administrators click &ldquo;Privacy Policy&rdquo; in the desktop footer.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card className="border border-border shadow-sm bg-card rounded-[10px] border-primary/10 mt-6">
              <CardHeader>
                <CardTitle className="text-xl">Authorization</CardTitle>
                <CardDescription>Confirm changes with a permanent audit justification</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="justification-identity">Audit Justification</Label>
                  <Textarea
                    id="justification-identity"
                    name="justification"
                    placeholder="E.g., Updated organizational About Us information and app branding..."
                    required
                    className="rounded-[10px] min-h-[100px] bg-muted border-none"
                  />
                </div>
                <Button type="submit" disabled={isUpdating} className="w-full h-12 rounded-[10px] font-bold shadow-lg shadow-primary/20">
                  {isUpdating ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Save className="mr-2 h-5 w-5" />}
                  Save Identity Settings
                </Button>
              </CardContent>
            </Card>
          </form>
        </TabsContent>

        {/* 4. EMAIL & SMTP DELIVERY INFRASTRUCTURE TAB */}
        <TabsContent value="email" className="mt-0 space-y-4 sm:space-y-6">
          {/* Status & Overview Card */}
          <Card className="border border-border shadow-sm bg-card rounded-[10px]">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2 text-[13px] font-bold">
                  <Mail className="h-4 w-4 text-primary" /> Outbound Email Infrastructure
                </CardTitle>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px] font-bold px-2.5 py-0.5 self-start sm:self-auto",
                    isEmailConfigured
                      ? "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30"
                      : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30"
                  )}
                >
                  {isEmailConfigured ? "Live SMTP Delivery Active" : "Simulation Mode (Audit Log Tracking)"}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Configure your SMTP mail server to automatically dispatch account activation links, invitations, and notifications to freshly created member emails.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-3.5 bg-muted/40 rounded-xl border border-border space-y-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-foreground">
                  <Server className="h-4 w-4 text-primary" />
                  Provider Quick Presets
                </div>
                <p className="text-muted-foreground text-[11px]">
                  Click a preset to populate recommended host and port configurations for common email services:
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-lg text-xs font-semibold"
                    onClick={() => handleApplyPreset('gmail')}
                  >
                    Gmail (App Password)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-lg text-xs font-semibold"
                    onClick={() => handleApplyPreset('sendgrid')}
                  >
                    SendGrid
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-lg text-xs font-semibold"
                    onClick={() => handleApplyPreset('brevo')}
                  >
                    Brevo (Sendinblue)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-lg text-xs font-semibold"
                    onClick={() => handleApplyPreset('resend')}
                  >
                    Resend
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* SMTP Configuration Form */}
          <form onSubmit={handleSaveEmailSettings} className="space-y-6">
            <Card className="border border-border shadow-sm bg-card rounded-[10px]">
              <CardHeader>
                <CardTitle className="text-[13px] font-bold flex items-center gap-2">
                  <Server className="h-4 w-4 text-primary" /> SMTP Server Credentials
                </CardTitle>
                <CardDescription className="text-xs">
                  Enter connection details for your transactional email provider or corporate mail server
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2 space-y-1.5">
                    <Label htmlFor="smtpHost" className="text-xs font-bold">SMTP Host / Server</Label>
                    <Input
                      id="smtpHost"
                      placeholder="e.g. smtp.gmail.com or smtp.mailgun.org"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      required
                      className="h-10 rounded-[10px] bg-muted border-none text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="smtpPort" className="text-xs font-bold">Port</Label>
                    <Input
                      id="smtpPort"
                      type="number"
                      placeholder="587"
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      required
                      className="h-10 rounded-[10px] bg-muted border-none text-xs"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    id="smtpSecure"
                    type="checkbox"
                    checked={smtpSecure}
                    onChange={(e) => setSmtpSecure(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                  />
                  <Label htmlFor="smtpSecure" className="text-xs cursor-pointer select-none">
                    Use SSL / TLS (Required for port 465; uncheck for STARTTLS on port 587)
                  </Label>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 pt-1">
                  <div className="space-y-1.5">
                    <Label htmlFor="smtpUser" className="text-xs font-bold">SMTP Username / Email</Label>
                    <Input
                      id="smtpUser"
                      placeholder="e.g. notifications@example.com"
                      value={smtpUser}
                      onChange={(e) => setSmtpUser(e.target.value)}
                      required
                      className="h-10 rounded-[10px] bg-muted border-none text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="smtpPass" className="text-xs font-bold">
                        SMTP Password / App Password
                      </Label>
                      {hasStoredPassword && (
                        <span className="text-[10px] text-green-600 font-bold">Configured (••••••••)</span>
                      )}
                    </div>
                    <div className="relative">
                      <Input
                        id="smtpPass"
                        type={showSmtpPass ? "text" : "password"}
                        placeholder={hasStoredPassword ? "Enter new password to change" : "Enter SMTP password"}
                        value={smtpPass}
                        onChange={(e) => setSmtpPass(e.target.value)}
                        className="h-10 pr-9 rounded-[10px] bg-muted border-none text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSmtpPass(!showSmtpPass)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showSmtpPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Organization Logo, Radius, Sidebar Theme & Typography */}
                <div className="space-y-6 pt-2 border-t border-border">
                  <div className="space-y-2 max-w-xl">
                    <Label htmlFor="logoUrl" className="font-bold flex items-center gap-1.5">
                      Organization Logo URL
                    </Label>
                    <div className="flex items-center gap-3">
                      <Input
                        id="logoUrl"
                        name="logoUrl"
                        value={logoUrl}
                        onChange={(e) => setLogoUrl(e.target.value)}
                        placeholder="https://example.com/logo.png (leave blank for default icon)"
                        className="h-11 rounded-[10px] bg-muted border-none font-medium"
                      />
                      {logoUrl && (
                        <img
                          src={logoUrl}
                          alt="Logo preview"
                          className="h-11 w-11 rounded-[10px] object-contain border border-border bg-background p-1 shrink-0"
                        />
                      )}
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Replaces the default wallet icon in the sidebar, admin portal, and login screen.
                    </p>
                  </div>

                  <div className="grid gap-6 md:grid-cols-3">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold">UI Corner Radius</Label>
                      <Select value={borderRadius} onValueChange={setBorderRadius}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Radius" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="4px">Sharp (4px)</SelectItem>
                          <SelectItem value="10px">Standard (10px)</SelectItem>
                          <SelectItem value="16px">Soft / Rounded (16px)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-bold">Sidebar Surface Style</Label>
                      <Select value={sidebarTheme} onValueChange={setSidebarTheme}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Surface" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="light">Light (Default)</SelectItem>
                          <SelectItem value="dark">Dark Slate</SelectItem>
                          <SelectItem value="brand">Brand-Tinted</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-bold">Typography Preset</Label>
                      <Select value={fontFamily} onValueChange={setFontFamily}>
                        <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                          <SelectValue placeholder="Select Font" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sans">Modern Sans</SelectItem>
                          <SelectItem value="geometric">Geometric</SelectItem>
                          <SelectItem value="institutional">Institutional (Serif)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 pt-1">
                  <div className="space-y-1.5">
                    <Label htmlFor="fromName" className="text-xs font-bold">Sender Display Name</Label>
                    <Input
                      id="fromName"
                      placeholder="e.g. Ikimina Scheme"
                      value={fromName}
                      onChange={(e) => setFromName(e.target.value)}
                      className="h-10 rounded-[10px] bg-muted border-none text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fromEmail" className="text-xs font-bold">Sender From Email</Label>
                    <Input
                      id="fromEmail"
                      placeholder="e.g. no-reply@ikimina.rw"
                      value={fromEmail}
                      onChange={(e) => setFromEmail(e.target.value)}
                      className="h-10 rounded-[10px] bg-muted border-none text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <Label htmlFor="emailAppUrl" className="text-xs font-bold">Application Web URL</Label>
                  <Input
                    id="emailAppUrl"
                    placeholder="e.g. https://ikimina-live-demo.web.app"
                    value={emailAppUrl}
                    onChange={(e) => setEmailAppUrl(e.target.value)}
                    className="h-10 rounded-[10px] bg-muted border-none text-xs"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    The public web domain inserted into account activation links sent to newly enrolled members.
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Audit Justification & Save */}
            <Card className="border border-border shadow-sm bg-card rounded-[10px]">
              <CardHeader className="pb-3">
                <CardTitle className="text-[13px] font-bold">Authorization & Audit Trail</CardTitle>
                <CardDescription className="text-xs">
                  Record permanent administrative notes for this SMTP credential update
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="emailJustification" className="text-xs font-bold">Administrative Justification</Label>
                  <Textarea
                    id="emailJustification"
                    placeholder="e.g. Configured production transactional SMTP relay for member activation emails..."
                    value={emailJustification}
                    onChange={(e) => setEmailJustification(e.target.value)}
                    rows={2}
                    required
                    className="text-xs rounded-[10px] bg-muted border-none resize-none"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={isSavingEmail}
                  className="w-full h-11 rounded-[10px] font-bold shadow-md"
                >
                  {isSavingEmail ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving Settings...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 h-4 w-4" /> Save Email Delivery Settings
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          </form>

          {/* Test Email Card */}
          <Card className="border border-border shadow-sm bg-card rounded-[10px]">
            <CardHeader className="pb-3">
              <CardTitle className="text-[13px] font-bold flex items-center gap-2">
                <Send className="h-4 w-4 text-primary" /> Test SMTP Delivery Connection
              </CardTitle>
              <CardDescription className="text-xs">
                Dispatch an immediate test email to verify host accessibility, port routing, and authentication credentials
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSendTestEmail} className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="flex-1">
                    <Input
                      type="email"
                      placeholder="recipient@example.com"
                      value={testEmailRecipient}
                      onChange={(e) => setTestEmailRecipient(e.target.value)}
                      className="h-10 rounded-[10px] bg-muted border-none text-xs"
                      required
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={isTestingEmail}
                    className="h-10 px-4 rounded-[10px] font-bold text-xs shrink-0"
                  >
                    {isTestingEmail ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Testing...
                      </>
                    ) : (
                      <>
                        <Send className="mr-1.5 h-3.5 w-3.5" /> Send Test Email
                      </>
                    )}
                  </Button>
                </div>

                {testEmailResult && (
                  <div className={cn(
                    "p-3 rounded-xl border text-xs flex gap-2.5 items-start",
                    testEmailResult.success
                      ? "bg-green-500/10 border-green-500/20 text-green-800 dark:text-green-300"
                      : "bg-destructive/10 border-destructive/20 text-destructive dark:text-red-300"
                  )}>
                    {testEmailResult.success ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-destructive mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <p className="font-bold">{testEmailResult.success ? 'SMTP Connection Succeeded' : 'SMTP Connection Failed'}</p>
                      <p className="text-[11px] leading-relaxed opacity-90">{testEmailResult.message}</p>
                    </div>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </TabsContent>


        {/* 4. SUPER ADMIN DANGER ZONE RESET TAB */}
        {isSuperAdmin && (
          <TabsContent value="reset" className="mt-0 space-y-6">
            <Card className="border border-border shadow-sm bg-card rounded-2xl overflow-hidden">
              <CardHeader className="bg-muted/30 border-b border-border/60">
                <CardTitle className="text-lg font-bold text-foreground">Super Admin Account Email</CardTitle>
                <CardDescription>
                  Update the login email for the Super Administrator account. You will be signed out to re-authenticate with the new email.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                <div className="text-xs text-muted-foreground">
                  Current Email: <span className="font-bold text-foreground">{user?.email || userData?.email || '—'}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="newAdminEmail" className="text-xs font-bold">New Super Admin Email</Label>
                    <Input
                      id="newAdminEmail"
                      type="email"
                      placeholder="new-owner@example.com"
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      className="rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="confirmAdminEmail" className="text-xs font-bold">Confirm New Email</Label>
                    <Input
                      id="confirmAdminEmail"
                      type="email"
                      placeholder="new-owner@example.com"
                      value={confirmAdminEmail}
                      onChange={(e) => setConfirmAdminEmail(e.target.value)}
                      className="rounded-xl"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="newAdminPassword" className="text-xs font-bold">New Password (Optional)</Label>
                    <Input
                      id="newAdminPassword"
                      type="password"
                      placeholder="Min 6 characters"
                      value={newAdminPassword}
                      onChange={(e) => setNewAdminPassword(e.target.value)}
                      className="rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="confirmAdminPassword" className="text-xs font-bold">Confirm New Password</Label>
                    <Input
                      id="confirmAdminPassword"
                      type="password"
                      placeholder="Repeat new password"
                      value={confirmAdminPassword}
                      onChange={(e) => setConfirmAdminPassword(e.target.value)}
                      className="rounded-xl"
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  disabled={
                    isUpdatingEmail ||
                    !newAdminEmail.trim() ||
                    newAdminEmail.trim().toLowerCase() !== confirmAdminEmail.trim().toLowerCase() ||
                    (Boolean(newAdminPassword) && (newAdminPassword.length < 6 || newAdminPassword !== confirmAdminPassword))
                  }
                  onClick={async () => {
                    if (isBrowserOffline()) {
                      return toast({ variant: 'destructive', title: 'Offline', description: 'Please connect to the internet first.' });
                    }
                    setIsUpdatingEmail(true);
                    try {
                      const res = await changeSuperAdminEmailAction(newAdminEmail.trim(), newAdminPassword || undefined);
                      toast({
                        title: 'Super Admin Credentials Updated',
                        description: `Login email changed to ${res.email}. Signing out so you can log in with the new credentials.`,
                      });
                      setNewAdminEmail('');
                      setConfirmAdminEmail('');
                      setNewAdminPassword('');
                      setConfirmAdminPassword('');
                      await signOut(getAuth());
                    } catch (err: any) {
                      const parsed = parseAppError(err);
                      toast({ variant: 'destructive', title: parsed.title || 'Update Failed', description: parsed.message });
                    } finally {
                      setIsUpdatingEmail(false);
                    }
                  }}
                  className="rounded-xl font-bold text-xs"
                >
                  {isUpdatingEmail && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Update Super Admin Credentials
                </Button>
              </CardContent>
            </Card>

            <Card className="border-2 border-destructive/30 shadow-lg bg-destructive/5 rounded-2xl overflow-hidden">
              <CardHeader className="bg-destructive/10 border-b border-destructive/20">
                <div className="flex items-center gap-2 text-destructive">
                  <AlertOctagon className="h-6 w-6" />
                  <CardTitle className="text-xl font-bold">Super Admin: Danger Zone</CardTitle>
                </div>
                <CardDescription className="text-destructive/80 font-medium">
                  Irreversible administrative actions reserved strictly for the Super Administrator.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                <div className="space-y-2">
                  <h4 className="font-bold text-foreground text-sm flex items-center gap-2">
                    <RotateCcw className="h-4 w-4 text-destructive" />
                    Reset All Financial Ledger Data to Zero (0)
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    This action performs a complete financial wipe across the entire tontine platform. It will:
                  </p>
                  <ul className="text-xs text-muted-foreground list-disc list-inside space-y-1 pl-1">
                    <li>Purge all member <strong>savings contributions</strong> (total pot becomes 0 {currency}).</li>
                    <li>Purge all <strong>loans, repayment schedules, and debt records</strong>.</li>
                    <li>Reset all member <strong>accumulated interest and profit balances to 0 {currency}</strong>.</li>
                    <li>Clear all <strong>interest distribution records</strong> and undistributed profit pools.</li>
                    <li><strong className="text-foreground">Preserve</strong> all user member accounts, credentials, phone numbers, and system policies.</li>
                  </ul>
                </div>

                <div className="pt-2">
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      setResetConfirmationText('');
                      setResetJustification('');
                      setIsResetDialogOpen(true);
                    }}
                    className="font-bold h-11 rounded-xl shadow-md flex items-center gap-2"
                  >
                    <Trash2 className="h-4 w-4" />
                    Reset All Financial Data to 0
                  </Button>
                </div>

                <div className="border-t border-destructive/20 pt-4 mt-6 space-y-3">
                  <h4 className="font-bold text-foreground text-sm flex items-center gap-2">
                    <Trash2 className="h-4 w-4 text-destructive" />
                    Audit Log Management & Cleanup
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Permanently wipe all system audit logs clean for launch readiness, and remove the temporary cleanup script from the server.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {wipeScriptExists && (
                      <Button
                        type="button"
                        variant="destructive"
                        onClick={handleWipeAuditLogs}
                        disabled={isWipingLogs}
                        className="font-bold h-10 rounded-xl shadow-sm flex items-center gap-2"
                      >
                        {isWipingLogs ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                        Wipe Audit Logs Clean
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleDeleteWipeScript}
                      disabled={isDeletingScript || wipeScriptExists === false}
                      className="border-destructive/30 text-destructive hover:bg-destructive/10 font-bold h-10 rounded-xl flex items-center gap-2"
                    >
                      {isDeletingScript ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      {wipeScriptExists === false ? 'Wipe Script Deleted (Wipe Permanently Disabled)' : 'Delete Wipe Script from Server'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}
        {/* 6. BANK OF KIGALI API & SECRET MANAGER TAB */}
        {isSuperAdmin && (
          <TabsContent value="bank" className="mt-0 space-y-6">
            <Card className="border border-border shadow-sm bg-card rounded-[10px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-xl text-primary">
                  <Landmark className="h-5 w-5" /> Bank of Kigali API Integration
                </CardTitle>
                <CardDescription>
                  Configure Bank of Kigali API credentials. Private keys and client secrets are stored securely in Google Cloud Secret Manager and never exposed to the browser.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold">Environment</Label>
                    <Select value={bkEnvironment} onValueChange={(v: 'sandbox' | 'production') => setBkEnvironment(v)}>
                      <SelectTrigger className="h-11 rounded-[10px] bg-muted border-none">
                        <SelectValue placeholder="Select Environment" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sandbox">Sandbox (Testing)</SelectItem>
                        <SelectItem value="production">Production (Live)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bkBaseUrl" className="text-xs font-bold">API Base URL</Label>
                    <Input
                      id="bkBaseUrl"
                      value={bkBaseUrl}
                      onChange={(e) => setBkBaseUrl(e.target.value)}
                      placeholder="https://api.bk.rw"
                      className="h-11 rounded-[10px] bg-muted border-none font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="bkClientId" className="text-xs font-bold">Client / Merchant ID</Label>
                  <Input
                    id="bkClientId"
                    value={bkClientId}
                    onChange={(e) => setBkClientId(e.target.value)}
                    placeholder="Enter Bank of Kigali Client ID"
                    className="h-11 rounded-[10px] bg-muted border-none font-mono text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="bkPublicKey" className="text-xs font-bold">Public Key (PEM / Key String)</Label>
                  <Textarea
                    id="bkPublicKey"
                    value={bkPublicKey}
                    onChange={(e) => setBkPublicKey(e.target.value)}
                    placeholder="-----BEGIN PUBLIC KEY-----&#10;...&#10;-----END PUBLIC KEY-----"
                    rows={4}
                    className="rounded-[10px] bg-muted border-none font-mono text-xs resize-y"
                  />
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="bkPrivateKey" className="text-xs font-bold">Private Key (Secret Manager)</Label>
                      {bkHasPrivateKey && (
                        <Badge className="bg-emerald-500/10 text-emerald-700 border-none text-[9px] font-bold">Stored in Secret Manager</Badge>
                      )}
                    </div>
                    <Textarea
                      id="bkPrivateKey"
                      value={bkPrivateKey}
                      onChange={(e) => setBkPrivateKey(e.target.value)}
                      placeholder={bkHasPrivateKey ? 'Configured — paste new private key only to rotate' : '-----BEGIN PRIVATE KEY-----...'}
                      rows={4}
                      className="rounded-[10px] bg-muted border-none font-mono text-xs resize-y"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="bkClientSecret" className="text-xs font-bold">Client Secret (Secret Manager)</Label>
                      {bkHasClientSecret && (
                        <Badge className="bg-emerald-500/10 text-emerald-700 border-none text-[9px] font-bold">Stored in Secret Manager</Badge>
                      )}
                    </div>
                    <Input
                      id="bkClientSecret"
                      type="password"
                      value={bkClientSecret}
                      onChange={(e) => setBkClientSecret(e.target.value)}
                      placeholder={bkHasClientSecret ? '•••••••••••••••• (enter to rotate)' : 'Enter Client Secret'}
                      className="h-11 rounded-[10px] bg-muted border-none font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border">
                  <Label htmlFor="bkJustification" className="text-xs font-bold">Audit Justification *</Label>
                  <Input
                    id="bkJustification"
                    value={bkJustification}
                    onChange={(e) => setBkJustification(e.target.value)}
                    placeholder="E.g., Configured Bank of Kigali sandbox API keys"
                    className="h-11 rounded-[10px] bg-muted border-none text-xs"
                  />
                </div>

                {bankTestResult && (
                  <div className={`p-3 rounded-xl text-xs font-medium border ${bankTestResult.success ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700' : 'bg-destructive/10 border-destructive/30 text-destructive'}`}>
                    {bankTestResult.message}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Button
                    type="button"
                    disabled={isSavingBank}
                    onClick={async () => {
                      if (!bkJustification.trim()) {
                        return toast({ variant: 'destructive', title: 'Justification Required', description: 'Please enter an audit justification.' });
                      }
                      setIsSavingBank(true);
                      try {
                        await updateBankSettingsAction({
                          environment: bkEnvironment,
                          baseUrl: bkBaseUrl,
                          clientId: bkClientId,
                          publicKey: bkPublicKey,
                          privateKey: bkPrivateKey || undefined,
                          clientSecret: bkClientSecret || undefined,
                          justification: bkJustification.trim(),
                        });
                        if (bkPrivateKey.trim()) setBkHasPrivateKey(true);
                        if (bkClientSecret.trim()) setBkHasClientSecret(true);
                        setBkPrivateKey('');
                        setBkClientSecret('');
                        setBkJustification('');
                        toast({ title: 'Bank API Saved', description: 'Bank of Kigali settings and Secret Manager keys updated.' });
                      } catch (err: any) {
                        toast({ variant: 'destructive', title: 'Save Failed', description: err.message });
                      } finally {
                        setIsSavingBank(false);
                      }
                    }}
                    className="h-11 px-6 rounded-[10px] font-bold"
                  >
                    {isSavingBank ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Save Bank API Settings
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isTestingBank}
                    onClick={async () => {
                      setIsTestingBank(true);
                      setBankTestResult(null);
                      try {
                        const res = await testBankConnectionAction();
                        setBankTestResult(res);
                      } catch (err: any) {
                        setBankTestResult({ success: false, message: err.message });
                      } finally {
                        setIsTestingBank(false);
                      }
                    }}
                    className="h-11 px-5 rounded-[10px] font-bold"
                  >
                    {isTestingBank ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                    Test Connection
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}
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
                This action is <strong className="text-destructive">permanent and irreversible</strong>. All contributions, active loans, debt balances, member payoffs (account closures), launched dividend payout campaigns, and accumulated member interest will be set to 0.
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
                <Label htmlFor="resetJustification" className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
                  Audit Justification (Required)
                </Label>
                <Textarea
                  id="resetJustification"
                  required
                  placeholder="e.g. Official annual tontine close-out / System initialization for new cycle."
                  value={resetJustification}
                  onChange={(e) => setResetJustification(e.target.value)}
                  className="rounded-xl min-h-[70px] bg-muted border-none"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmationText" className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
                  To confirm, type <span className="font-mono text-destructive select-all font-bold">RESET FINANCIAL DATA</span> below:
                </Label>
                <Input
                  id="confirmationText"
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
