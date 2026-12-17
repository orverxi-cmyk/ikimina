'use client';

import { MemberNameLink } from '@/components/member-name-link';
import { useState, useMemo, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Search, MoreVertical, UserPlus, Loader2, ShieldAlert, Download, Calendar as CalendarIcon, Upload, AlertCircle, FileSpreadsheet, UserX, Trash2, Mail, CheckCircle2, Clock, UserCheck, Ban, Check, UserMinus, Eye, EyeOff, XCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCollection, useDoc, useMemoFirebase } from '@/firebase/firestore/hooks';
import { collection, query, orderBy, doc } from 'firebase/firestore';
import { useFirestore } from '@/firebase/provider';
import { useUser } from '@/firebase/auth/use-user';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { 
  registerMemberAction, 
  bulkRegisterMembersAction, 
  initiateBulkMembersAction,
  updateUserRoleAction,
  updateMemberProfileAction,
  deleteMemberAction,
  adminActivateMemberAction,
  adminDeactivateMemberAction,
  reviewMemberAction
} from '@/lib/finance-client';
import { parseAppError, isBrowserOffline } from '@/lib/error-handler';
import { canExportMembers, exportMembersToExcel } from '@/lib/members-export';
import { ExportMembersDialog } from '@/components/admin/export-members-dialog';

export default function MembersPage() {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user } = useUser();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const userRef = useMemoFirebase(() => user ? doc(firestore, 'users', user.uid) : null, [user]);
  const { data: userData, loading: userLoading } = useDoc(userRef);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [selectedMember, setSelectedMember] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formEmail, setFormEmail] = useState('');
  const [activatingMemberId, setActivatingMemberId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'active'>('all');

  // Super Admin Direct Deletion Dialog States
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [memberToDelete, setMemberToDelete] = useState<any>(null);
  const [deleteJustification, setDeleteJustification] = useState('');
  const [isDeletingMember, setIsDeletingMember] = useState(false);

  // Member Review / Approve Confirmation Modal States
  const [isReviewOrApproveModalOpen, setIsReviewOrApproveModalOpen] = useState(false);
  const [memberToReviewOrApprove, setMemberToReviewOrApprove] = useState<any>(null);
  const [reviewOrApproveMode, setReviewOrApproveMode] = useState<'review' | 'approve' | null>(null);

  const isPrimaryAdmin = false;
  const effectiveRole = userData?.role || (typeof window !== 'undefined' && user?.uid ? localStorage.getItem(`ikimina_role_${user.uid}`) : null);
  const isAdmin = effectiveRole === 'admin' || isPrimaryAdmin;
  const isSeniorAccountant = effectiveRole === 'senior_accountant';
  const isReviewer = effectiveRole === 'reviewer' || effectiveRole === 'management';
  const canInitiateMembers = isSeniorAccountant || effectiveRole === 'accountant';
  const isAuthorizedToView = isAdmin || isReviewer || isSeniorAccountant || canInitiateMembers;

  const canExport = canExportMembers(effectiveRole, user?.email);
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);

  const handleQuickExportMembers = () => {
    if (!canExport) return;
    try {
      const result = exportMembersToExcel({
        members,
        exportedByName: userData?.name || user?.displayName || user?.email || 'Authorized Officer',
        exportedByEmail: user?.email || '',
        exportedByRole: effectiveRole || 'Administrator',
        scopeLabel: 'Complete Members Directory Register',
        includeRoleSummary: true,
        includeStatusSummary: true,
        includeMetadata: true,
      });

      toast({
        title: 'Members Directory Exported',
        description: `Exported ${result.totalExported} member records to ${result.fileName}.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Export Failed',
        description: err?.message || 'Could not export members directory.',
      });
    }
  };

  const membersQuery = useMemoFirebase(() => {
    if (!isAuthorizedToView) return null;
    return query(collection(firestore, 'users'), orderBy('name', 'asc'));
  }, [isAuthorizedToView]);

  const { data: membersSnap, loading: membersLoading } = useCollection(membersQuery);

  const members = useMemo(() => membersSnap?.docs.map(d => ({ id: d.id, ...d.data() })) || [], [membersSnap]);

  const normalizedFormEmail = formEmail.trim().toLowerCase();
  const isValidEmailFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedFormEmail);
  const isEmailTaken = useMemo(() => {
    if (!normalizedFormEmail || isEditing) return false;
    return members.some((m: any) => m.email?.toLowerCase().trim() === normalizedFormEmail);
  }, [members, normalizedFormEmail, isEditing]);

  const pendingMembers = useMemo(() => members.filter((m: any) => m.status === 'pending' || m.status === 'pending_reviewer' || m.status === 'reviewed'), [members]);
  const pendingCount = pendingMembers.length;

  const filteredMembers = useMemo(() => members.filter((m: any) => {
    const matchesSearch = 
      m.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.phone?.includes(searchTerm);
    
    if (!matchesSearch) return false;
    if (statusFilter === 'pending') return m.status === 'pending' || m.status === 'pending_reviewer' || m.status === 'reviewed';
    if (statusFilter === 'active') return m.status === 'active';
    return true;
  }), [members, searchTerm, statusFilter]);

  const handleReviewMember = async (targetMember: any) => {
    if (isSeniorAccountant && !targetMember.passwordSet) {
      return toast({
        variant: 'destructive',
        title: 'Action Not Allowed',
        description: 'Cannot review account before the new member has confirmed their email and set a password.'
      });
    }

    setActivatingMemberId(targetMember.id);
    try {
      await reviewMemberAction({
        memberId: targetMember.id,
        justification: 'Reviewed member profile and verified details'
      });
      toast({
        title: 'Member Reviewed',
        description: targetMember.name + ' has been reviewed successfully. Awaiting admin activation.'
      });
      setIsReviewOrApproveModalOpen(false);
      setMemberToReviewOrApprove(null);
    } catch (e: any) {
      const error = parseAppError(e);
      toast({ variant: 'destructive', title: error.title, description: error.message });
    } finally {
      setActivatingMemberId(null);
    }
  };

  const handleActivateMember = async (targetMember: any) => {
    if (isBrowserOffline()) {
      return toast({
        variant: 'destructive',
        title: 'Connection Offline',
        description: 'You are currently offline. Please reconnect before activating accounts.',
      });
    }

    setActivatingMemberId(targetMember.id);
    try {
      await adminActivateMemberAction({
        memberId: targetMember.id,
        justification: 'Approved and activated by Administrator'
      });
      toast({
        title: 'Membership Activated!',
        description: `${targetMember.name || targetMember.email}'s account is now active and ready to log in.`,
      });
      setIsReviewOrApproveModalOpen(false);
      setMemberToReviewOrApprove(null);
    } catch (err: any) {
      const parsed = parseAppError(err);
      toast({ variant: 'destructive', title: parsed.title || 'Activation Failed', description: parsed.message });
    } finally {
      setActivatingMemberId(null);
    }
  };

  const handleDeactivateMember = async (targetMember: any) => {
    if (isBrowserOffline()) {
      return toast({
        variant: 'destructive',
        title: 'Connection Offline',
        description: 'You are currently offline. Please reconnect before modifying accounts.',
      });
    }

    setActivatingMemberId(targetMember.id);
    try {
      await adminDeactivateMemberAction({
        memberId: targetMember.id,
        justification: 'Account suspended by Administrator'
      });
      toast({
        title: 'Membership Suspended',
        description: `${targetMember.name || targetMember.email}'s login access has been suspended.`,
      });
    } catch (err: any) {
      const parsed = parseAppError(err);
      toast({ variant: 'destructive', title: parsed.title || 'Action Failed', description: parsed.message });
    } finally {
      setActivatingMemberId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    
    if (isBrowserOffline()) {
      toast({
        variant: "destructive",
        title: "Connection Offline",
        description: "You are currently disconnected from the internet. Please connect before updating member access.",
      });
      return;
    }

    setIsSubmitting(true);
    const formData = new FormData(e.currentTarget);
    
    const memberData = {
      firstName: formData.get('firstName') as string,
      surname: formData.get('surname') as string,
      email: (formData.get('email') as string || selectedMember?.email || '').toLowerCase(),
      phone: formData.get('phone') as string,
      role: formData.get('role') as string,
      justification: formData.get('justification') as string,
    };

    try {
      if (isEditing && selectedMember) {
        if (memberData.role !== selectedMember.role) {
          await updateUserRoleAction(selectedMember.id, memberData.role, memberData.justification);
        }

        await updateMemberProfileAction(selectedMember.id, {
          name: `${memberData.firstName} ${memberData.surname}`.trim(),
          phone: memberData.phone,
        });
        
        toast({ title: "Profile Updated", description: "Member profile and role synchronization complete." });
      } else {
        const isDuplicate = members.some((m: any) => m.email?.toLowerCase().trim() === memberData.email.toLowerCase().trim());
        if (isDuplicate) {
          toast({
            variant: "destructive",
            title: "Email Already In Use",
            description: `A member with email "${memberData.email}" already exists. Each member must have a unique email address.`
          });
          setIsSubmitting(false);
          return;
        }

        const res = await registerMemberAction(user.uid, memberData);
        toast({ 
          title: "Member Enrolled", 
          description: res?.emailSent 
            ? `Member profile registered and activation email dispatched to ${memberData.email}.`
            : `Member profile registered. Activation link generated successfully.`
        });
      }
      setIsAddDialogOpen(false);
      setIsEditing(false);
      setSelectedMember(null);
    } catch (error: any) {
      const parsed = parseAppError(error);
      toast({ variant: "destructive", title: parsed.title || "Operation Failed", description: parsed.message });
    } finally {
      setIsSubmitting(false);
    }
  };


  const handleDownloadTemplate = () => {
    const headers = ['name', 'email', 'phone', 'role'];
    const sampleData = ['Jean Mugisha', 'jean@example.com', '250780000000', 'member'];
    const csvContent = [headers.join(','), sampleData.join(',')].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'ikimina_member_template.csv');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleBulkUpload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !fileInputRef.current?.files?.[0]) return;
    
    if (isBrowserOffline()) {
      toast({
        variant: "destructive",
        title: "Connection Offline",
        description: "You are currently disconnected from the internet. Please connect before uploading enrollment files.",
      });
      return;
    }

    setIsSubmitting(true);
    const file = fileInputRef.current.files[0];
    const formData = new FormData(e.currentTarget);
    const justification = formData.get('justification') as string;

    try {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const text = event.target?.result as string;
        const rows = text.split(/\r?\n/).filter(r => r.trim() !== '');
        if (rows.length < 2) {
          toast({ variant: "destructive", title: "Invalid CSV", description: "CSV file must contain a header row and at least one member row." });
          setIsSubmitting(false);
          return;
        }

        const rawHeaders = rows[0].split(',').map(h => h.trim().toLowerCase().replace(/['"]/g, ''));
        const getHeaderKey = (h: string) => {
          if (h === 'name' || h === 'full name' || h === 'fullname' || h === 'member name') return 'name';
          if (h === 'first name' || h === 'firstname') return 'firstName';
          if (h === 'surname' || h === 'last name' || h === 'lastname') return 'surname';
          if (h === 'email' || h === 'email address') return 'email';
          if (h === 'phone' || h === 'phone number' || h === 'telephone' || h === 'tel') return 'phone';
          if (h === 'role' || h === 'system role') return 'role';
          return h;
        };
        const headers = rawHeaders.map(getHeaderKey);

        const data = rows.slice(1).map(row => {
          const values = row.split(',').map(v => v.trim().replace(/^["']|["']$/g, ''));
          const obj: any = {};
          headers.forEach((header, index) => {
            obj[header] = values[index];
          });
          if (!obj.name && (obj.firstName || obj.surname)) {
            obj.name = `${obj.firstName || ''} ${obj.surname || ''}`.trim();
          }
          return obj;
        }).filter(m => m.email && m.email.trim());

        if (data.length === 0) {
          toast({ variant: "destructive", title: "No Valid Records", description: "No valid member rows with an email address found in CSV." });
          setIsSubmitting(false);
          return;
        }

        try {
          if (canInitiateMembers) {
            await initiateBulkMembersAction({
              members: data,
              justification: justification?.trim() || 'Staged bulk member registration',
              title: `Member Enrollment Batch (${data.length} records)`
            });
            toast({
              title: "Bulk Enrollment Registered",
              description: `${data.length} member records created with pending status. Members can now confirm credentials, and records are awaiting verification in the Approvals Hub.`
            });
          } else {
            await bulkRegisterMembersAction(user.uid, data, justification);
            toast({ title: "Success", description: `${data.length} members processed for system enrollment with pending status.` });
          }
          setIsBulkDialogOpen(false);
        } catch (innerError: any) {
          const parsed = parseAppError(innerError);
          toast({ variant: "destructive", title: parsed.title || "Bulk Upload Failed", description: parsed.message });
        } finally {
          setIsSubmitting(false);
        }
      };
      reader.readAsText(file);
    } catch (error: any) {
      const parsed = parseAppError(error);
      toast({ variant: "destructive", title: parsed.title || "Bulk Upload Failed", description: parsed.message });
      setIsSubmitting(false);
    }
  };

  const splitName = (fullName: string = '') => {
    const parts = fullName.split(' ');
    return {
      firstName: parts[0] || '',
      surname: parts.slice(1).join(' ') || ''
    };
  };

  const handleDeleteMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberToDelete || !deleteJustification.trim()) return;

    if (isBrowserOffline()) {
      return toast({
        variant: "destructive",
        title: "Connection Offline",
        description: "You are currently offline. Please connect before deleting accounts.",
      });
    }

    setIsDeletingMember(true);
    try {
      await deleteMemberAction(memberToDelete.id, deleteJustification.trim());
      toast({
        title: "Account Permanently Deleted",
        description: `Account for ${memberToDelete.name || memberToDelete.email} has been deleted directly by Super Admin.`,
      });
      setIsDeleteDialogOpen(false);
      setMemberToDelete(null);
      setDeleteJustification('');
    } catch (err: any) {
      const parsed = parseAppError(err);
      toast({
        variant: "destructive",
        title: parsed.title || "Deletion Failed",
        description: parsed.message,
      });
    } finally {
      setIsDeletingMember(false);
    }
  };

  if (userLoading || (isAuthorizedToView && membersLoading)) {
    return <div className="p-8 flex items-center justify-center min-h-[50vh]"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!isAuthorizedToView) {
    return (
      <div className="p-8 flex flex-col items-center justify-center min-h-[50vh] space-y-4">
        <ShieldAlert className="h-12 w-12 text-destructive" />
        <h2 className="text-2xl font-bold font-headline">Access Restricted</h2>
        <p className="text-muted-foreground">Only authorized finance personnel, reviewers, and administrators can manage members.</p>
      </div>
    );
  }

  return (
    <div className="p-3.5 sm:p-6 md:p-8 space-y-4 sm:space-y-6 md:space-y-8 max-w-7xl mx-auto pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-[13px] font-bold font-headline text-foreground">Member Directory</h1>
          <p className="text-[12px] font-bold text-muted-foreground">Assign roles and manage participant access</p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {canExport && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className="rounded-xl h-10 px-3.5 font-bold text-xs gap-2 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 shadow-2xs flex-1 sm:flex-none"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>Export Excel</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl text-xs w-56 shadow-lg border-border">
                <DropdownMenuItem onClick={handleQuickExportMembers} className="gap-2 font-semibold cursor-pointer">
                  <Download className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Quick Export ({members.length} members)</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsExportDialogOpen(true)} className="gap-2 font-semibold cursor-pointer">
                  <FileSpreadsheet className="h-4 w-4 text-primary" />
                  <span>Custom Export &amp; Filters...</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {canInitiateMembers && (
             <Button variant="outline" onClick={() => setIsBulkDialogOpen(true)} className="rounded-xl border-primary/20 text-primary font-bold text-[12px] h-10 flex-1 sm:flex-none">
               <Upload className="mr-2 h-4 w-4" /> Bulk Enrollment
             </Button>
           )}
           {(isAdmin || canInitiateMembers) && (
             <Button onClick={() => { setIsEditing(false); setSelectedMember(null); setFormEmail(''); setIsAddDialogOpen(true); }} className="rounded-xl shadow-sm font-bold text-[12px] h-10 flex-1 sm:flex-none">
               <UserPlus className="mr-2 h-4 w-4" /> Add Member
             </Button>
           )}
        </div>
      </div>

      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="sm:max-w-[500px] rounded-xl">
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>{isEditing ? 'Edit Access & Profile' : 'Register New Member'}</DialogTitle>
              <DialogDescription>Assign the appropriate system role and verification context.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-6 py-6">
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <Label className="text-xs font-bold uppercase tracking-wider">First Name</Label>
                  <Input name="firstName" defaultValue={selectedMember ? splitName(selectedMember.name).firstName : ''} required className="h-11 rounded-xl bg-muted border-none" />
                </div>
                <div className="grid gap-2">
                  <Label className="text-xs font-bold uppercase tracking-wider">Surname</Label>
                  <Input name="surname" defaultValue={selectedMember ? splitName(selectedMember.name).surname : ''} required className="h-11 rounded-xl bg-muted border-none" />
                </div>
              </div>
              <div className="grid gap-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold uppercase tracking-wider">Email Address</Label>
                  {!isEditing && normalizedFormEmail && isValidEmailFormat && (
                    isEmailTaken ? (
                      <span className="text-[11px] font-bold text-destructive flex items-center gap-1">
                        <XCircle className="h-3.5 w-3.5" /> Email not available
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Email is available
                      </span>
                    )
                  )}
                </div>
                <div className="relative">
                  <Input 
                    name="email" 
                    type="email" 
                    value={isEditing ? selectedMember?.email : formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    required 
                    disabled={isEditing} 
                    className={cn(
                      "h-11 rounded-xl bg-muted border-none pr-10",
                      !isEditing && normalizedFormEmail && isValidEmailFormat && (
                        isEmailTaken ? "ring-2 ring-destructive/40 bg-destructive/5" : "ring-2 ring-emerald-500/40 bg-emerald-500/5"
                      )
                    )} 
                  />
                  {!isEditing && normalizedFormEmail && isValidEmailFormat && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                      {isEmailTaken ? (
                        <XCircle className="h-4 w-4 text-destructive" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </div>
                  )}
                </div>
              </div>
              {isAdmin ? (
                <div className="grid gap-2">
                  <Label className="text-xs font-bold uppercase tracking-wider">System Access Role</Label>
                  <Select name="role" defaultValue={selectedMember?.role || 'member'}>
                    <SelectTrigger className="h-11 rounded-xl bg-muted border-none">
                      <SelectValue placeholder="Select a role" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Administrator (Full Control)</SelectItem>
                      <SelectItem value="auditor">Auditor (Full Audit Trail &amp; PDF Reports)</SelectItem>
                      <SelectItem value="reviewer">Reviewer (Audit &amp; Compliance)</SelectItem>
                      <SelectItem value="senior_accountant">Senior Accountant (Initiator &amp; Reviewer)</SelectItem>
                      <SelectItem value="accountant">Accountant (Payroll &amp; Uploads)</SelectItem>
                      <SelectItem value="management">Management (Approvals Only)</SelectItem>
                      <SelectItem value="member">General Member</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <input type="hidden" name="role" value="member" />
              )}
              <div className="grid gap-2">
                <Label className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider">Audit Justification <AlertCircle className="h-3 w-3 text-destructive" /></Label>
                <Textarea name="justification" placeholder="Reason for this role assignment or profile change..." required className="rounded-xl min-h-[80px] bg-muted border-none" />
              </div>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={isSubmitting || (!isEditing && isEmailTaken)} className="w-full h-12 rounded-xl font-bold text-lg shadow-lg">
                {isSubmitting && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                {isEditing ? 'Save Changes' : 'Invite Member'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isBulkDialogOpen} onOpenChange={setIsBulkDialogOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-2xl">
          <form onSubmit={handleBulkUpload}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-primary" /> Bulk Enrollment
              </DialogTitle>
              <DialogDescription>Enroll multiple members at once using a CSV data file.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-6 py-6">
               <div className="p-4 bg-primary/5 rounded-xl border border-primary/10 flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-bold">Standard Template</p>
                    <p className="text-[10px] text-muted-foreground">Download required CSV format</p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={handleDownloadTemplate} className="h-9 px-4 rounded-lg bg-white border border-border shadow-sm text-xs font-bold">
                    <Download className="mr-2 h-3.5 w-3.5" /> Template
                  </Button>
               </div>
               <div className="grid gap-2">
                 <Label className="text-xs font-bold uppercase tracking-wider">Upload CSV File</Label>
                 <Input ref={fileInputRef} type="file" accept=".csv" required className="h-11 rounded-xl bg-muted border-none py-2" />
               </div>
               <div className="grid gap-2">
                 <Label className="text-xs font-bold uppercase tracking-wider">Audit Context</Label>
                 <Textarea name="justification" placeholder="Context for bulk creation (e.g. New cohort registration)" required className="rounded-xl bg-muted border-none min-h-[80px]" />
               </div>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={isSubmitting} className="w-full h-12 rounded-xl font-bold shadow-lg">
                {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                Process Bulk Enrollment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Pending Activations Alert Banner */}
      {pendingCount > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="font-bold text-sm text-foreground">
                {pendingCount} Member{pendingCount > 1 ? 's' : ''} Awaiting Administrator Activation
              </p>
              <p className="text-xs text-muted-foreground">
                These users have entered their email and set their password. Activate them below to grant system access.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant={statusFilter === 'pending' ? 'default' : 'outline'}
              onClick={() => setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending')}
              className="rounded-xl font-bold text-xs h-9 bg-white border-amber-300 text-amber-800 hover:bg-amber-50 shadow-sm"
            >
              {statusFilter === 'pending' ? 'View All Members' : 'Filter Pending Only'}
            </Button>
          </div>
        </div>
      )}

      <Card className="border-none shadow-xl rounded-2xl overflow-hidden bg-card">
        <CardHeader className="bg-muted/20 pb-4 border-b space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search participants by name, email or phone..." className="pl-10 h-11 rounded-xl bg-white shadow-inner" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
            </div>
            <div className="flex items-center gap-1 p-1 bg-muted rounded-xl text-xs font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={cn("px-3 py-1.5 rounded-lg transition-all", statusFilter === 'all' ? "bg-white shadow text-foreground font-bold" : "text-muted-foreground hover:text-foreground")}
              >
                All ({members.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('pending')}
                className={cn("px-3 py-1.5 rounded-lg transition-all flex items-center gap-1", statusFilter === 'pending' ? "bg-white shadow text-amber-700 font-bold" : "text-muted-foreground hover:text-foreground")}
              >
                Pending ({pendingCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('active')}
                className={cn("px-3 py-1.5 rounded-lg transition-all", statusFilter === 'active' ? "bg-white shadow text-emerald-700 font-bold" : "text-muted-foreground hover:text-foreground")}
              >
                Active ({members.length - pendingCount})
              </button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="py-4 px-6 font-bold uppercase text-[12px] tracking-widest">Member Details</TableHead>
                <TableHead className="font-bold uppercase text-[12px] tracking-widest">Role</TableHead>
                <TableHead className="font-bold uppercase text-[12px] tracking-widest">Status & Access</TableHead>
                <TableHead className="text-right px-6 font-bold uppercase text-[12px] tracking-widest">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredMembers.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="h-48 text-center text-muted-foreground italic font-medium">No participants found matching your criteria.</TableCell></TableRow>
              ) : (
                filteredMembers.map((member: any) => (
                  <TableRow key={member.id} className="hover:bg-muted/50 transition-colors">
                    <TableCell className="py-4 px-6">
                      <div className="flex items-center gap-2">
                        <MemberNameLink memberId={member.id} name={member.name || 'Unknown'} className="font-bold text-sm" />
                        {member.deletionRequested && (
                          <Badge variant="outline" className="text-[9px] font-bold uppercase bg-amber-500/10 text-amber-700 border-amber-300">
                            Deletion Requested
                          </Badge>
                        )}
                        {member.finalPayoutPending && (
                          <Badge variant="outline" className="text-[9px] font-bold uppercase bg-blue-500/10 text-blue-700 border-blue-300">
                            Final Payout Pending
                          </Badge>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{member.email}</div>
                    </TableCell>
                    <TableCell>
                      <Badge 
                        variant="outline" 
                        className={cn(
                          "capitalize font-bold text-[10px] px-3 border-none",
                          member.role === 'admin' && "bg-primary/10 text-primary",
                          member.role === 'auditor' && "bg-purple-600/10 text-purple-700 dark:text-purple-400",
                          member.role === 'reviewer' && "bg-green-600/10 text-green-700 dark:text-green-400",
                          member.role === 'senior_accountant' && "bg-indigo-600/10 text-indigo-700 dark:text-indigo-400",
                          member.role === 'accountant' && "bg-blue-500/10 text-blue-600",
                          member.role === 'management' && "bg-foreground/10 text-foreground",
                          (!member.role || member.role === 'member') && "bg-muted text-muted-foreground"
                        )}
                      >
                        {member.role || 'member'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {member.status === 'active' ? (
                          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 uppercase text-[9px] font-bold px-2.5 py-0.5 flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Active
                          </Badge>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300 uppercase text-[9px] font-bold px-2.5 py-0.5 flex items-center gap-1">
                              <Clock className="h-3 w-3" /> Pending
                            </Badge>
                            {(!member.role || member.role === 'member') && ((isSeniorAccountant && member.status === 'pending') || (isReviewer && member.status === 'pending_reviewer')) && (
                              <Button 
                                size="sm" 
                                onClick={() => {
                                  setMemberToReviewOrApprove(member);
                                  setReviewOrApproveMode('review');
                                  setIsReviewOrApproveModalOpen(true);
                                }}
                                disabled={activatingMemberId === member.id}
                                className="h-7 px-2.5 text-[11px] font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center gap-1"
                              >
                                {activatingMemberId === member.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Eye className="h-3 w-3" />
                                )}
                                Review
                              </Button>
                            )}
                            {isAdmin && Boolean(member.passwordSet) && (member.status === 'reviewed' || (Boolean(member.role && member.role !== 'member') && member.status === 'pending')) && (
                              <Button 
                                size="sm" 
                                onClick={() => {
                                  setMemberToReviewOrApprove(member);
                                  setReviewOrApproveMode('approve');
                                  setIsReviewOrApproveModalOpen(true);
                                }}
                                disabled={activatingMemberId === member.id}
                                className="h-7 px-2.5 text-[11px] font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-1"
                              >
                                {activatingMemberId === member.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <UserCheck className="h-3 w-3" />
                                )}
                                Approve
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right px-6">
                       <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="rounded-lg h-9 w-9"><MoreVertical className="h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="rounded-xl w-52 shadow-xl">
                          {isAdmin && (
                            <DropdownMenuItem className="font-bold" onClick={() => { setSelectedMember(member); setFormEmail(member.email || ''); setIsEditing(true); setIsAddDialogOpen(true); }}>Edit Role & Profile</DropdownMenuItem>
                          )}
                          {member.status !== 'active' ? (
                            ((!member.role || member.role === 'member') && ((isSeniorAccountant && member.status === 'pending') || (isReviewer && member.status === 'pending_reviewer'))) ? (
                              <DropdownMenuItem 
                                className="font-bold text-blue-600 flex items-center gap-1.5 focus:text-blue-600 focus:bg-blue-50 dark:focus:bg-blue-950/20 cursor-pointer" 
                                onClick={() => {
                                  setMemberToReviewOrApprove(member);
                                  setReviewOrApproveMode('review');
                                  setIsReviewOrApproveModalOpen(true);
                                }}
                                disabled={activatingMemberId === member.id}
                              >
                                <Eye className="h-4 w-4" /> Review Membership
                              </DropdownMenuItem>
                            ) : (isAdmin && Boolean(member.passwordSet) && (member.status === 'reviewed' || (Boolean(member.role && member.role !== 'member') && member.status === 'pending'))) ? (
                              <DropdownMenuItem 
                                className="font-bold text-emerald-600 flex items-center gap-1.5 focus:text-emerald-600 focus:bg-emerald-50 dark:focus:bg-emerald-950/20 cursor-pointer" 
                                onClick={() => {
                                  setMemberToReviewOrApprove(member);
                                  setReviewOrApproveMode('approve');
                                  setIsReviewOrApproveModalOpen(true);
                                }}
                                disabled={activatingMemberId === member.id}
                              >
                                <UserCheck className="h-4 w-4" /> Approve Membership
                              </DropdownMenuItem>
                            ) : null
                          ) : (
                            <DropdownMenuItem 
                              className="font-bold text-amber-600 flex items-center gap-1.5 focus:text-amber-600 focus:bg-amber-50 dark:focus:bg-amber-950/20 cursor-pointer" 
                              onClick={() => handleDeactivateMember(member)}
                              disabled={activatingMemberId === member.id}
                            >
                              <Ban className="h-4 w-4" /> Suspend Access
                            </DropdownMenuItem>
                          )}
                          {member.deletionRequested && (
                            <DropdownMenuItem asChild className="font-bold text-amber-700">
                              <Link href="/admin/approvals">Review Deletion Request</Link>
                            </DropdownMenuItem>
                          )}
                          {member.id !== user?.uid && (
                            <DropdownMenuItem asChild className="font-bold flex items-center gap-1.5 cursor-pointer">
                              <Link href={member.finalPayoutPending ? '/admin/final-payouts' : `/admin/final-payouts?memberId=${member.id}`}>
                                <UserMinus className="h-4 w-4" /> {member.finalPayoutPending ? 'View Pending Final Payout' : 'Initiate Final Payout'}
                              </Link>
                            </DropdownMenuItem>
                          )}
                          {isAdmin &&
                            !['demo.admin@ikimina.rw', 'demo.member@ikimina.rw'].includes((user?.email || '').toLowerCase().trim()) &&
                            !member.isSuperAdmin &&
                            (member.email || '').toLowerCase().trim() !== 'tharushyamagara@gmail.com' && (
                            <DropdownMenuItem 
                              className="text-destructive font-bold flex items-center gap-1.5 focus:text-destructive focus:bg-destructive/10" 
                              onClick={() => {
                                setMemberToDelete(member);
                                setDeleteJustification('');
                                setIsDeleteDialogOpen(true);
                              }}
                            >
                              <UserX className="h-4 w-4" /> Delete Account
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                       </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Super Admin Direct Delete Member Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="max-w-md rounded-2xl bg-card border border-border shadow-2xl p-0 overflow-hidden">
          <form onSubmit={handleDeleteMemberSubmit}>
            <DialogHeader className="p-5 bg-destructive text-destructive-foreground">
              <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
                <UserX className="h-5 w-5" /> Direct Account Deletion
              </DialogTitle>
              <DialogDescription className="text-red-100 text-xs mt-1">
                Delete {memberToDelete?.name || memberToDelete?.email}&apos;s account directly without member request.
              </DialogDescription>
            </DialogHeader>

            <div className="p-5 space-y-4">
              {/* Member Summary */}
              <div className="p-3.5 bg-muted/40 rounded-xl border border-border space-y-2 text-xs">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-destructive/10 text-destructive rounded-xl shrink-0">
                    <UserX className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-bold text-foreground text-sm">{memberToDelete?.name}</p>
                    <p className="text-muted-foreground">{memberToDelete?.email}</p>
                  </div>
                </div>
                <div className="flex justify-between items-center text-xs pt-1 border-t">
                  <span className="text-muted-foreground">System Role:</span>
                  <Badge variant="outline" className="text-[10px] uppercase font-bold">{memberToDelete?.role || 'member'}</Badge>
                </div>
                {memberToDelete?.deletionRequested && (
                  <div className="p-2 rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[11px] font-medium flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    Member previously requested deletion. Direct deletion will resolve the request.
                  </div>
                )}
              </div>

              {/* Warning Alert */}
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-900 dark:text-red-200 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  This action permanently revokes login credentials, deletes the member user record, and records an official audit trail. Any outstanding loan debt must be settled first.
                </p>
              </div>

              <div className="p-3 bg-blue-500/10 border border-blue-500/30 rounded-xl text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2">
                <UserMinus className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Members with contributions above 0 cannot be deleted here. An Accountant must{' '}
                  <Link href={`/admin/final-payouts?memberId=${memberToDelete?.id || ''}`} className="font-bold underline">initiate a Final Payout</Link>;
                  the account is deleted automatically once an Administrator approves it.
                </p>
              </div>

              {/* Justification input */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Administrative Justification <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  value={deleteJustification}
                  onChange={e => setDeleteJustification(e.target.value)}
                  placeholder="Official reason for account deletion (e.g. Inactivity, scheme withdrawal, disciplinary termination)..."
                  required
                  rows={3}
                  className="text-xs rounded-xl bg-muted border-none resize-none"
                />
              </div>
            </div>

            <DialogFooter className="p-4 bg-muted/20 border-t flex items-center justify-end gap-2">
              <Button 
                type="button" 
                variant="outline" 
                onClick={() => { setIsDeleteDialogOpen(false); setMemberToDelete(null); }} 
                className="rounded-xl text-xs font-bold"
              >
                Cancel
              </Button>
              <Button 
                type="submit" 
                disabled={isDeletingMember || !deleteJustification.trim()} 
                variant="destructive" 
                className="rounded-xl text-xs font-bold gap-1.5 shadow-md"
              >
                {isDeletingMember ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
                Confirm &amp; Delete Account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Member Review / Approve Confirmation Dialog */}
      <Dialog open={isReviewOrApproveModalOpen} onOpenChange={setIsReviewOrApproveModalOpen}>
        <DialogContent className="max-w-md rounded-2xl bg-card border border-border shadow-2xl p-0 overflow-hidden">
          <DialogHeader className={cn(
            "p-5 text-white",
            reviewOrApproveMode === 'review' ? "bg-blue-600" : "bg-emerald-600"
          )}>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              {reviewOrApproveMode === 'review' ? (
                <>
                  <Eye className="h-5 w-5" /> Review Member Registration
                </>
              ) : (
                <>
                  <UserCheck className="h-5 w-5" /> Approve &amp; Activate Member
                </>
              )}
            </DialogTitle>
            <DialogDescription className="text-white/80 text-xs mt-1">
              {reviewOrApproveMode === 'review'
                ? "Verify member identity and details before progressing to next review or approval stage."
                : "Confirm member details before granting active account and login access."}
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 space-y-4">
            <div className="p-4 bg-muted/40 rounded-xl border border-border space-y-3 text-xs">
              <div className="flex items-center gap-3">
                <div className={cn(
                  "p-2.5 rounded-xl shrink-0",
                  reviewOrApproveMode === 'review' ? "bg-blue-500/10 text-blue-600" : "bg-emerald-500/10 text-emerald-600"
                )}>
                  {reviewOrApproveMode === 'review' ? <Eye className="h-5 w-5" /> : <UserCheck className="h-5 w-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-foreground text-sm truncate">{memberToReviewOrApprove?.name || 'N/A'}</p>
                  <p className="text-muted-foreground text-xs truncate">{memberToReviewOrApprove?.email || 'N/A'}</p>
                </div>
              </div>

              <div className="pt-2 border-t space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Full Name:</span>
                  <span className="font-semibold text-foreground">{memberToReviewOrApprove?.name || 'N/A'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Email Address:</span>
                  <span className="font-semibold text-foreground">{memberToReviewOrApprove?.email || 'N/A'}</span>
                </div>
                {memberToReviewOrApprove?.phone && (
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Phone Number:</span>
                    <span className="font-semibold text-foreground">{memberToReviewOrApprove.phone}</span>
                  </div>
                )}
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Assigned Role:</span>
                  <Badge variant="outline" className="text-[10px] uppercase font-bold">
                    {memberToReviewOrApprove?.role || 'member'}
                  </Badge>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Current Status:</span>
                  <Badge variant="outline" className={cn(
                    "text-[10px] uppercase font-bold",
                    memberToReviewOrApprove?.status === 'active' ? "bg-emerald-500/10 text-emerald-700 border-emerald-300" : "bg-amber-500/10 text-amber-700 border-amber-300"
                  )}>
                    {memberToReviewOrApprove?.status || 'pending'}
                  </Badge>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Password Setup:</span>
                  <span className={cn(
                    "font-semibold text-[11px]",
                    memberToReviewOrApprove?.passwordSet ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                  )}>
                    {memberToReviewOrApprove?.passwordSet ? 'Password Configured' : 'Awaiting Password Creation'}
                  </span>
                </div>
              </div>
            </div>

            {reviewOrApproveMode === 'review' && isSeniorAccountant && !memberToReviewOrApprove?.passwordSet && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Notice: Member has not yet confirmed their email and created a password. Senior Accountant review requires password configuration first.
                </p>
              </div>
            )}
          </div>

          <DialogFooter className="p-4 bg-muted/20 border-t flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsReviewOrApproveModalOpen(false);
                setMemberToReviewOrApprove(null);
              }}
              className="rounded-xl text-xs font-bold"
            >
              Cancel
            </Button>
            {reviewOrApproveMode === 'review' ? (
              <Button
                type="button"
                onClick={() => handleReviewMember(memberToReviewOrApprove)}
                disabled={activatingMemberId === memberToReviewOrApprove?.id}
                className="rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-md gap-1.5"
              >
                {activatingMemberId === memberToReviewOrApprove?.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
                Review Member
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => handleActivateMember(memberToReviewOrApprove)}
                disabled={activatingMemberId === memberToReviewOrApprove?.id}
                className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md gap-1.5"
              >
                {activatingMemberId === memberToReviewOrApprove?.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserCheck className="h-4 w-4" />
                )}
                Approve Member
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* EXPORT MEMBERS DIRECTORY DIALOG */}
      {canExport && (
        <ExportMembersDialog
          open={isExportDialogOpen}
          onOpenChange={setIsExportDialogOpen}
          members={members}
          currency="RWF"
          currentUser={{
            name: userData?.name || user?.displayName || user?.email,
            email: user?.email,
            role: effectiveRole,
          }}
          initialStatusFilter="all"
          initialRoleFilter="all"
        />
      )}
    </div>
  );
}
