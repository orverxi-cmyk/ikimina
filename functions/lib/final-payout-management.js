"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.withdrawFinalPayout = exports.rejectFinalPayout = exports.approveFinalPayout = exports.reviewFinalPayout = exports.initiateFinalPayout = void 0;
exports.getMemberFinancialPosition = getMemberFinancialPosition;
exports.assertMemberHasNoBalance = assertMemberHasNoBalance;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const financial_management_1 = require("./financial-management");
/**
 * FINAL PAYOUT (MEMBER EXIT) WORKFLOW
 *
 * 1. An Accountant (or Admin / Management) initiates a final payout for a member,
 *    attaching a mandatory supporting document (signed exit form, bank transfer slip, etc.).
 * 2. A Super Administrator (role 'admin') — who must be a different person from the
 *    initiator — reviews and approves the payout.
 * 3. Approval settles the member's ledger (verified contributions are marked 'paid_out'
 *    so they leave the group's asset totals while remaining in history) and then
 *    permanently deletes the member's profile and Firebase Auth account.
 *
 * A member holding a positive contribution balance can never be deleted directly;
 * this workflow is the only path to remove them.
 */
const INITIATOR_ROLES = ['accountant', 'senior_accountant', 'admin', 'management'];
const BATCH_LIMIT = 450;
/**
 * Computes a member's authoritative financial position from the ledgers.
 */
async function getMemberFinancialPosition(db, memberId, userData) {
    var _a;
    const contribsSnap = await db.collection('contributions').where('memberId', '==', memberId).get();
    let contributionTotal = 0;
    let verifiedContributionCount = 0;
    let pendingContributionCount = 0;
    contribsSnap.forEach(d => {
        const c = d.data();
        if (c.status === 'verified') {
            contributionTotal += Number(c.amount) || 0;
            verifiedContributionCount++;
        }
        else if (c.status === 'pending') {
            pendingContributionCount++;
        }
    });
    const loansSnap = await db.collection('loans')
        .where('memberId', '==', memberId)
        .where('status', '==', 'approved')
        .get();
    let outstandingLoanBalance = 0;
    loansSnap.forEach(d => {
        const bal = Number(d.data().balance) || 0;
        if (bal > 0)
            outstandingLoanBalance += bal;
    });
    let data = userData;
    if (!data) {
        const userSnap = await db.collection('users').doc(memberId).get();
        data = userSnap.exists ? userSnap.data() : {};
    }
    // Calculate pro-rata interim interest from undistributed active cycle loan profit pool
    let interimInterest = 0;
    try {
        const lastDistSnap = await db.collection('interest_distributions')
            .orderBy('distributedAt', 'desc')
            .limit(1)
            .get();
        let lastDistDate = null;
        if (!lastDistSnap.empty) {
            const rawDist = (_a = lastDistSnap.docs[0].data()) === null || _a === void 0 ? void 0 : _a.distributedAt;
            if ((rawDist === null || rawDist === void 0 ? void 0 : rawDist.toDate) && typeof rawDist.toDate === 'function') {
                lastDistDate = rawDist.toDate();
            }
            else if (rawDist === null || rawDist === void 0 ? void 0 : rawDist.seconds) {
                lastDistDate = new Date(rawDist.seconds * 1000);
            }
            else if (rawDist) {
                const d = new Date(rawDist);
                if (!isNaN(d.getTime())) {
                    lastDistDate = d;
                }
            }
        }
        // Cumulative realized interest minus cumulative approved/settled expenses minus cumulative distributed interest
        const loansSnap = await db.collection('loans').get();
        let totalLifetimeRealizedInterest = 0;
        loansSnap.forEach(doc => {
            const l = doc.data();
            if (l.status === 'completed' || l.status === 'approved' || l.status === 'active') {
                totalLifetimeRealizedInterest += Number(l.interestAmount) || 0;
            }
        });
        const expensesSnap = await db.collection('expenses').where('status', 'in', ['approved', 'settled']).get();
        let totalLifetimeApprovedExpenses = 0;
        expensesSnap.forEach(doc => {
            var _a;
            totalLifetimeApprovedExpenses += Number((_a = doc.data()) === null || _a === void 0 ? void 0 : _a.amount) || 0;
        });
        const allDistsSnap = await db.collection('interest_distributions').get();
        let totalLifetimeDistributed = 0;
        allDistsSnap.forEach(doc => {
            const d = doc.data();
            totalLifetimeDistributed += Number(d.amountDistributed || d.totalInterestToDistribute || d.amount) || 0;
        });
        const payoutsSnap = await db.collection('final_payouts').where('status', '==', 'approved').get();
        payoutsSnap.forEach(doc => {
            var _a;
            totalLifetimeDistributed += Number((_a = doc.data()) === null || _a === void 0 ? void 0 : _a.interimAccruedInterest) || 0;
        });
        const availableCyclePool = Math.max(0, totalLifetimeRealizedInterest - totalLifetimeApprovedExpenses - totalLifetimeDistributed);
        if (availableCyclePool > 0) {
            const MS_PER_DAY = 86400000;
            const KIGALI_OFFSET_MS = 2 * 60 * 60 * 1000;
            const getKigaliDayIndex = (date) => Math.floor((date.getTime() + KIGALI_OFFSET_MS) / MS_PER_DAY);
            const nowDayIndex = getKigaliDayIndex(new Date());
            const lastDistDayIndex = lastDistDate ? getKigaliDayIndex(lastDistDate) : null;
            const allContribsSnap = await db.collection('contributions').where('status', '==', 'verified').get();
            let totalWeightedPool = 0;
            let memberWeighted = 0;
            allContribsSnap.forEach(doc => {
                const c = doc.data();
                const amt = Number(c.amount) || 0;
                if (amt <= 0)
                    return;
                const rawDate = c.verifiedAt || c.date || c.createdAt;
                let cDate = null;
                if ((rawDate === null || rawDate === void 0 ? void 0 : rawDate.toDate) && typeof rawDate.toDate === 'function') {
                    cDate = rawDate.toDate();
                }
                else if (rawDate === null || rawDate === void 0 ? void 0 : rawDate.seconds) {
                    cDate = new Date(rawDate.seconds * 1000);
                }
                else if (rawDate) {
                    const d = new Date(rawDate);
                    if (!isNaN(d.getTime()))
                        cDate = d;
                }
                let daysActive = 0;
                if (cDate) {
                    let cDayIndex = getKigaliDayIndex(cDate);
                    if (lastDistDayIndex !== null && cDayIndex < lastDistDayIndex) {
                        cDayIndex = lastDistDayIndex;
                    }
                    daysActive = Math.max(0, nowDayIndex - cDayIndex);
                }
                const weighted = amt * daysActive;
                totalWeightedPool += weighted;
                if (c.memberId === memberId) {
                    memberWeighted += weighted;
                }
            });
            if (totalWeightedPool > 0 && memberWeighted > 0) {
                interimInterest = Math.floor(availableCyclePool * (memberWeighted / totalWeightedPool));
            }
        }
    }
    catch (err) {
        console.warn('Could not calculate pro-rata interim interest:', err);
    }
    const accruedInterest = interimInterest;
    return {
        contributionTotal,
        verifiedContributionCount,
        pendingContributionCount,
        accruedInterest,
        interimAccruedInterest: interimInterest,
        outstandingLoanBalance,
        totalPayout: contributionTotal + accruedInterest,
    };
}
/**
 * Throws if a member still holds funds in the group and therefore must go
 * through the Final Payout workflow instead of being deleted directly.
 */
async function assertMemberHasNoBalance(db, memberId) {
    const pos = await getMemberFinancialPosition(db, memberId);
    if (pos.contributionTotal > 0 || pos.accruedInterest > 0) {
        throw new https_1.HttpsError('failed-precondition', `This member still holds ${pos.contributionTotal} in contributions` +
            (pos.accruedInterest > 0 ? ` and ${pos.accruedInterest} in accrued interest` : '') +
            '. Members with a positive balance cannot be deleted. An Accountant must initiate a Final Payout, which deletes the account once approved by an Administrator.');
    }
    return pos;
}
/**
 * Step 1: Accountant initiates a final payout with a mandatory supporting document.
 */
exports.initiateFinalPayout = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerId = request.auth.uid;
    const callerSnap = await db.collection('users').doc(callerId).get();
    const caller = callerSnap.data();
    if (!INITIATOR_ROLES.includes(caller === null || caller === void 0 ? void 0 : caller.role)) {
        throw new https_1.HttpsError('permission-denied', 'Only the Accountant or Administrators can initiate a final payout.');
    }
    const { memberId, documentUrl, documentFileName, notes, payoutMethod, payoutReference } = request.data || {};
    if (!memberId || typeof memberId !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'Member ID is required.');
    }
    if (memberId === callerId) {
        throw new https_1.HttpsError('failed-precondition', 'You cannot initiate a final payout for your own account.');
    }
    if (!documentUrl || typeof documentUrl !== 'string' || !documentUrl.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'A supporting document is mandatory to initiate a final payout.');
    }
    if (!notes || typeof notes !== 'string' || !notes.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'A justification for the final payout is required.');
    }
    const memberRef = db.collection('users').doc(memberId);
    const memberSnap = await memberRef.get();
    if (!memberSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Member record not found.');
    }
    const member = memberSnap.data();
    const existing = await db.collection('final_payouts')
        .where('memberId', '==', memberId)
        .where('status', 'in', ['pending', 'processing', 'pending_review', 'pending_reviewer', 'pending_approval'])
        .limit(1)
        .get();
    if (!existing.empty) {
        throw new https_1.HttpsError('already-exists', 'A final payout for this member is already awaiting approval.');
    }
    const pos = await getMemberFinancialPosition(db, memberId, member);
    if (pos.outstandingLoanBalance > 0) {
        throw new https_1.HttpsError('failed-precondition', `This member has an outstanding loan balance of ${pos.outstandingLoanBalance}. All loans must be settled before a final payout.`);
    }
    if (pos.totalPayout <= 0) {
        throw new https_1.HttpsError('failed-precondition', 'This member has no contribution balance to pay out. Their account can be deleted directly from the Members Directory.');
    }
    const payoutRef = db.collection('final_payouts').doc();
    const initiatorName = (caller === null || caller === void 0 ? void 0 : caller.name) || (caller === null || caller === void 0 ? void 0 : caller.email) || 'Accountant';
    const batch = db.batch();
    batch.set(payoutRef, {
        memberId,
        memberName: member.name || 'Member',
        memberEmail: member.email || '',
        memberPhone: member.phone || '',
        memberRole: member.role || 'member',
        contributionTotal: pos.contributionTotal,
        verifiedContributionCount: pos.verifiedContributionCount,
        accruedInterest: pos.accruedInterest,
        interimAccruedInterest: pos.interimAccruedInterest || 0,
        totalPayout: pos.totalPayout,
        documentUrl: documentUrl.trim(),
        documentFileName: (typeof documentFileName === 'string' && documentFileName.trim()) ? documentFileName.trim() : 'supporting_document',
        notes: notes.trim(),
        payoutMethod: typeof payoutMethod === 'string' ? payoutMethod.trim() : '',
        payoutReference: typeof payoutReference === 'string' ? payoutReference.trim() : '',
        status: 'pending_review',
        initiatedByRole: (caller === null || caller === void 0 ? void 0 : caller.role) || 'accountant',
        initiatedBy: callerId,
        initiatedByName: initiatorName,
        initiatedByEmail: (caller === null || caller === void 0 ? void 0 : caller.email) || '',
        initiatedAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    batch.update(memberRef, {
        finalPayoutPending: true,
        finalPayoutId: payoutRef.id,
    });
    batch.set(db.collection('audit_logs').doc(), {
        adminId: callerId,
        action: 'INITIATE_FINAL_PAYOUT',
        justification: notes.trim(),
        performedBy: callerId,
        performedByName: initiatorName,
        details: {
            payoutId: payoutRef.id,
            memberId,
            memberName: member.name || '',
            memberEmail: member.email || '',
            contributionTotal: pos.contributionTotal,
            accruedInterest: pos.accruedInterest,
            totalPayout: pos.totalPayout,
            documentUrl: documentUrl.trim(),
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return {
        success: true,
        payoutId: payoutRef.id,
        totalPayout: pos.totalPayout,
        contributionTotal: pos.contributionTotal,
        accruedInterest: pos.accruedInterest,
    };
});
/**
 * Step 2: Senior Accountant or Reviewer reviews/endorses the final payout.
 * - Senior Accountant endorses: advances status from 'pending_review' to 'pending_reviewer'.
 * - Reviewer endorses: advances status from 'pending_reviewer' to 'pending_approval'.
 */
exports.reviewFinalPayout = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerId = request.auth.uid;
    const callerSnap = await db.collection('users').doc(callerId).get();
    const caller = callerSnap.data();
    const callerRole = caller === null || caller === void 0 ? void 0 : caller.role;
    const allowedRoles = ['senior_accountant', 'reviewer', 'management'];
    if (!allowedRoles.includes(callerRole)) {
        throw new https_1.HttpsError('permission-denied', 'Only Senior Accountants or Reviewers can review final payouts.');
    }
    const { payoutId, decision, reviewNotes } = request.data || {};
    if (!payoutId || typeof payoutId !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'Payout ID is required.');
    }
    if (!decision || !['endorse', 'reject'].includes(decision)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid review decision (endorse or reject) is required.');
    }
    const payoutRef = db.collection('final_payouts').doc(payoutId);
    const payoutSnap = await payoutRef.get();
    if (!payoutSnap.exists)
        throw new https_1.HttpsError('not-found', 'Final payout record not found.');
    const payout = payoutSnap.data();
    const isSeniorAcct = callerRole === 'senior_accountant';
    if (isSeniorAcct) {
        if (payout.status !== 'pending_review' && payout.status !== 'pending') {
            throw new https_1.HttpsError('failed-precondition', `Cannot endorse final payout with status '${payout.status}'. It must be pending senior review.`);
        }
    }
    else {
        // Reviewer / Management / Admin acting as Reviewer
        if (payout.status !== 'pending_reviewer') {
            throw new https_1.HttpsError('failed-precondition', `Reviewer can only review final payouts that have been endorsed by the Senior Accountant. Current status: '${payout.status}'.`);
        }
        if (payout.initiatedBy === callerId) {
            throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: You cannot review a payout you initiated.');
        }
    }
    const reviewerName = (caller === null || caller === void 0 ? void 0 : caller.name) || (caller === null || caller === void 0 ? void 0 : caller.email) || (isSeniorAcct ? 'Senior Accountant' : 'Reviewer');
    if (decision === 'reject') {
        const batch = db.batch();
        batch.update(payoutRef, {
            status: 'rejected',
            rejectedBy: callerId,
            rejectedByName: reviewerName,
            rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
            rejectionReason: (reviewNotes && typeof reviewNotes === 'string' && reviewNotes.trim()) ? reviewNotes.trim() : 'Rejected during review',
        });
        const memberRef = db.collection('users').doc(payout.memberId);
        const memberSnap = await memberRef.get();
        if (memberSnap.exists) {
            batch.update(memberRef, {
                finalPayoutPending: false,
                finalPayoutId: admin.firestore.FieldValue.delete(),
            });
        }
        batch.set(db.collection('audit_logs').doc(), {
            adminId: callerId,
            action: isSeniorAcct ? 'SENIOR_ACCOUNTANT_REJECT_FINAL_PAYOUT' : 'REVIEWER_REJECT_FINAL_PAYOUT',
            justification: reviewNotes || 'Rejected during review',
            performedBy: callerId,
            performedByName: reviewerName,
            details: { payoutId, memberId: payout.memberId, memberName: payout.memberName, totalPayout: payout.totalPayout },
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });
        await batch.commit();
        return { success: true, payoutId, status: 'rejected' };
    }
    const nextStatus = isSeniorAcct ? 'pending_reviewer' : 'pending_approval';
    const updatePayload = {
        status: nextStatus,
    };
    if (isSeniorAcct) {
        updatePayload.seniorReviewed = true;
        updatePayload.seniorReviewedBy = callerId;
        updatePayload.seniorReviewedByName = reviewerName;
        updatePayload.seniorReviewedAt = admin.firestore.FieldValue.serverTimestamp();
        updatePayload.seniorReviewNotes = (reviewNotes && typeof reviewNotes === 'string') ? reviewNotes.trim() : null;
    }
    else {
        updatePayload.complianceReviewed = true;
        updatePayload.reviewedBy = callerId;
        updatePayload.reviewedByName = reviewerName;
        updatePayload.reviewedAt = admin.firestore.FieldValue.serverTimestamp();
        updatePayload.reviewNotes = (reviewNotes && typeof reviewNotes === 'string') ? reviewNotes.trim() : null;
    }
    await payoutRef.update(updatePayload);
    await db.collection('audit_logs').add({
        action: isSeniorAcct ? 'SENIOR_ACCOUNTANT_ENDORSE_FINAL_PAYOUT' : 'REVIEWER_ENDORSE_FINAL_PAYOUT',
        performedBy: callerId,
        performedByName: reviewerName,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        details: { payoutId, memberId: payout.memberId, memberName: payout.memberName, nextStatus, reviewNotes: reviewNotes || null },
    });
    return { success: true, payoutId, status: nextStatus };
});
/**
 * Step 3: Super Administrator approves the final payout.
 * Settles the member's ledger and PERMANENTLY deletes the member account.
 */
exports.approveFinalPayout = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerId = request.auth.uid;
    const callerSnap = await db.collection('users').doc(callerId).get();
    const caller = callerSnap.data();
    if ((caller === null || caller === void 0 ? void 0 : caller.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only Super Administrators can approve a final payout.');
    }
    const { payoutId, adminNotes } = request.data || {};
    if (!payoutId || typeof payoutId !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'Payout ID is required.');
    }
    const payoutRef = db.collection('final_payouts').doc(payoutId);
    const payoutSnap = await payoutRef.get();
    if (!payoutSnap.exists)
        throw new https_1.HttpsError('not-found', 'Final payout record not found.');
    const payout = payoutSnap.data();
    if (payout.status !== 'pending_approval') {
        throw new https_1.HttpsError('failed-precondition', `This final payout cannot be approved. It must be reviewed and endorsed by the Reviewer first (current status: '${payout.status}').`);
    }
    if (payout.initiatedBy === callerId) {
        throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: you cannot approve a final payout you initiated.');
    }
    const memberId = payout.memberId;
    if (memberId === callerId) {
        throw new https_1.HttpsError('failed-precondition', 'You cannot approve a final payout for your own account.');
    }
    // Re-verify the ledger: the balance must not have changed since initiation.
    const pos = await getMemberFinancialPosition(db, memberId);
    if (pos.outstandingLoanBalance > 0) {
        throw new https_1.HttpsError('failed-precondition', `Member now has an outstanding loan balance of ${pos.outstandingLoanBalance}. Reject this payout and settle the loan first.`);
    }
    if (Math.abs(pos.totalPayout - (Number(payout.totalPayout) || 0)) > 0.0001) {
        throw new https_1.HttpsError('failed-precondition', `The member's balance changed since this payout was initiated (was ${payout.totalPayout}, now ${pos.totalPayout}). Reject it and ask the Accountant to re-initiate.`);
    }
    // Lock the request to prevent double approval.
    await db.runTransaction(async (tx) => {
        var _a;
        const fresh = await tx.get(payoutRef);
        if (((_a = fresh.data()) === null || _a === void 0 ? void 0 : _a.status) !== 'pending_approval') {
            throw new https_1.HttpsError('failed-precondition', 'This final payout is no longer awaiting admin approval.');
        }
        tx.update(payoutRef, { status: 'processing', processingStartedAt: admin.firestore.FieldValue.serverTimestamp() });
    });
    const approverName = (caller === null || caller === void 0 ? void 0 : caller.name) || (caller === null || caller === void 0 ? void 0 : caller.email) || 'Super Admin';
    try {
        // 1. Settle contributions: verified -> paid_out, all in-flight pending/review statuses -> rejected
        const contribsSnap = await db.collection('contributions').where('memberId', '==', memberId).get();
        const contribDocs = contribsSnap.docs.filter(d => ['verified', 'pending', 'pending_reviewer', 'reviewed'].includes(d.data().status));
        for (let i = 0; i < contribDocs.length; i += BATCH_LIMIT) {
            const batch = db.batch();
            contribDocs.slice(i, i + BATCH_LIMIT).forEach(d => {
                const data = d.data();
                const resolvedMemberName = payout.memberName || data.memberName || data.staffName || 'Former Member';
                if (data.status === 'verified') {
                    batch.update(d.ref, {
                        status: 'paid_out',
                        finalPayoutId: payoutId,
                        paidOutAt: admin.firestore.FieldValue.serverTimestamp(),
                        memberName: resolvedMemberName,
                        staffName: resolvedMemberName,
                    });
                }
                else {
                    batch.update(d.ref, {
                        status: 'rejected',
                        rejectionReason: 'Member exited the group via final payout.',
                        finalPayoutId: payoutId,
                        rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
                        memberName: resolvedMemberName,
                        staffName: resolvedMemberName,
                    });
                }
            });
            await batch.commit();
        }
        // Reject any pending/unapproved loan applications for the exiting member
        const pendingLoansSnap = await db.collection('loans').where('memberId', '==', memberId).get();
        const pendingLoanDocs = pendingLoansSnap.docs.filter(d => ['requested', 'pending_reviewer', 'reviewed', 'pending_member_confirmation'].includes(d.data().status));
        if (pendingLoanDocs.length > 0) {
            const loanRejectBatch = db.batch();
            pendingLoanDocs.forEach(d => {
                loanRejectBatch.update(d.ref, {
                    status: 'rejected',
                    rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
                    rejectionJustification: 'Member exited the group via final payout.',
                    finalPayoutId: payoutId,
                });
            });
            await loanRejectBatch.commit();
        }
        // 2. Finalize: mark payout approved, resolve deletion requests, delete user, audit
        const finalBatch = db.batch();
        finalBatch.update(payoutRef, {
            status: 'approved',
            approvedBy: callerId,
            approvedByName: approverName,
            approvedAt: admin.firestore.FieldValue.serverTimestamp(),
            adminNotes: (typeof adminNotes === 'string' && adminNotes.trim()) ? adminNotes.trim() : null,
            memberDeleted: true,
            settledContributionCount: contribDocs.length,
        });
        const pendingReqs = await db.collection('account_deletion_requests')
            .where('userId', '==', memberId)
            .where('status', '==', 'pending')
            .get();
        pendingReqs.forEach(r => finalBatch.update(r.ref, {
            status: 'approved',
            reviewedBy: callerId,
            reviewedByName: approverName,
            reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            adminNotes: `Resolved via final payout ${payoutId}`,
        }));
        finalBatch.delete(db.collection('users').doc(memberId));
        finalBatch.set(db.collection('audit_logs').doc(), {
            adminId: callerId,
            action: 'APPROVE_FINAL_PAYOUT_AND_DELETE_MEMBER',
            justification: (typeof adminNotes === 'string' && adminNotes.trim()) || payout.notes || 'Final payout approved',
            performedBy: callerId,
            performedByName: approverName,
            details: {
                payoutId,
                memberId,
                memberName: payout.memberName,
                memberEmail: payout.memberEmail,
                contributionTotal: payout.contributionTotal,
                accruedInterest: payout.accruedInterest,
                interimAccruedInterest: payout.interimAccruedInterest || 0,
                totalPayout: payout.totalPayout,
                initiatedBy: payout.initiatedBy,
                initiatedByName: payout.initiatedByName,
                documentUrl: payout.documentUrl,
                impact: `Paid out ${payout.totalPayout} and permanently deleted member account`,
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });
        if ((Number(payout.interimAccruedInterest) || 0) > 0) {
            finalBatch.set(db.collection('audit_logs').doc(), {
                adminId: callerId,
                action: 'ALLOCATE_INTEREST',
                justification: `Interim exit interest distribution settled for ${payout.memberName} (${memberId}) via final payout ${payoutId}`,
                details: {
                    totalDistributed: Number(payout.interimAccruedInterest),
                    interimExitPayout: true,
                    finalPayoutId: payoutId,
                    memberId
                },
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
            });
        }
        await finalBatch.commit();
        if ((Number(payout.interimAccruedInterest) || 0) > 0) {
            await (0, financial_management_1.recalculateActiveCycleAccruedInterest)(db);
        }
    }
    catch (error) {
        // Release the lock so the payout can be retried or rejected.
        await payoutRef.update({ status: 'pending_approval', lastError: (error === null || error === void 0 ? void 0 : error.message) || String(error) }).catch(() => undefined);
        if (error instanceof https_1.HttpsError)
            throw error;
        throw new https_1.HttpsError('internal', (error === null || error === void 0 ? void 0 : error.message) || 'Failed to process final payout.');
    }
    // 3. Remove Firebase Auth credentials
    try {
        await admin.auth().deleteUser(memberId);
    }
    catch (e) {
        console.warn('Auth user already deleted or not found:', (e === null || e === void 0 ? void 0 : e.message) || e);
    }
    return { success: true, payoutId, memberId, totalPayout: payout.totalPayout };
});
/**
 * Super Administrator rejects a final payout. The member account is untouched.
 */
exports.rejectFinalPayout = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerId = request.auth.uid;
    const callerSnap = await db.collection('users').doc(callerId).get();
    const caller = callerSnap.data();
    const allowedRejectRoles = ['admin', 'management', 'reviewer', 'senior_accountant'];
    if (!allowedRejectRoles.includes(caller === null || caller === void 0 ? void 0 : caller.role)) {
        throw new https_1.HttpsError('permission-denied', 'Only Senior Accountants, Reviewers, or Administrators can reject a final payout.');
    }
    const { payoutId, rejectionReason } = request.data || {};
    if (!payoutId || typeof payoutId !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'Payout ID is required.');
    }
    if (!rejectionReason || typeof rejectionReason !== 'string' || !rejectionReason.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'A rejection reason is required.');
    }
    const payoutRef = db.collection('final_payouts').doc(payoutId);
    const payoutSnap = await payoutRef.get();
    if (!payoutSnap.exists)
        throw new https_1.HttpsError('not-found', 'Final payout record not found.');
    const payout = payoutSnap.data();
    const rejectableStatuses = ['pending', 'pending_review', 'pending_reviewer', 'pending_approval'];
    if (!rejectableStatuses.includes(payout.status)) {
        throw new https_1.HttpsError('failed-precondition', `This final payout cannot be rejected because its status is '${payout.status}'.`);
    }
    const rejecterName = (caller === null || caller === void 0 ? void 0 : caller.name) || (caller === null || caller === void 0 ? void 0 : caller.email) || 'Officer';
    const batch = db.batch();
    batch.update(payoutRef, {
        status: 'rejected',
        rejectedBy: callerId,
        rejectedByName: rejecterName,
        rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
        rejectionReason: rejectionReason.trim(),
    });
    const memberRef = db.collection('users').doc(payout.memberId);
    const memberSnap = await memberRef.get();
    if (memberSnap.exists) {
        batch.update(memberRef, {
            finalPayoutPending: false,
            finalPayoutId: admin.firestore.FieldValue.delete(),
        });
    }
    batch.set(db.collection('audit_logs').doc(), {
        adminId: callerId,
        action: 'REJECT_FINAL_PAYOUT',
        justification: rejectionReason.trim(),
        performedBy: callerId,
        performedByName: rejecterName,
        details: {
            payoutId,
            memberId: payout.memberId,
            memberName: payout.memberName,
            totalPayout: payout.totalPayout,
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return { success: true, payoutId };
});
/**
 * Initiator (Accountant or Senior Accountant) withdraws their pending payout before final approval.
 */
exports.withdrawFinalPayout = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerId = request.auth.uid;
    const callerSnap = await db.collection('users').doc(callerId).get();
    const caller = callerSnap.data();
    const { payoutId, reason } = request.data || {};
    if (!payoutId || typeof payoutId !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'Payout ID is required.');
    }
    const payoutRef = db.collection('final_payouts').doc(payoutId);
    const payoutSnap = await payoutRef.get();
    if (!payoutSnap.exists)
        throw new https_1.HttpsError('not-found', 'Final payout record not found.');
    const payout = payoutSnap.data();
    if (payout.initiatedBy !== callerId && (caller === null || caller === void 0 ? void 0 : caller.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only the initiator can withdraw this final payout.');
    }
    const withdrawableStatuses = ['pending', 'pending_review', 'pending_reviewer', 'pending_approval'];
    if (!withdrawableStatuses.includes(payout.status)) {
        throw new https_1.HttpsError('failed-precondition', `Cannot withdraw final payout with status '${payout.status}'. Only pending payouts can be withdrawn.`);
    }
    const withdrawerName = (caller === null || caller === void 0 ? void 0 : caller.name) || (caller === null || caller === void 0 ? void 0 : caller.email) || 'Initiator';
    const withdrawalReason = (reason && typeof reason === 'string' && reason.trim()) ? reason.trim() : 'Withdrawn by initiator';
    const batch = db.batch();
    batch.update(payoutRef, {
        status: 'withdrawn',
        withdrawnBy: callerId,
        withdrawnByName: withdrawerName,
        withdrawnAt: admin.firestore.FieldValue.serverTimestamp(),
        withdrawalReason,
    });
    const memberRef = db.collection('users').doc(payout.memberId);
    const memberSnap = await memberRef.get();
    if (memberSnap.exists) {
        batch.update(memberRef, {
            finalPayoutPending: false,
            finalPayoutId: admin.firestore.FieldValue.delete(),
        });
    }
    batch.set(db.collection('audit_logs').doc(), {
        adminId: callerId,
        action: 'WITHDRAW_FINAL_PAYOUT',
        justification: withdrawalReason,
        performedBy: callerId,
        performedByName: withdrawerName,
        details: {
            payoutId,
            memberId: payout.memberId,
            memberName: payout.memberName,
            totalPayout: payout.totalPayout,
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return { success: true, payoutId, status: 'withdrawn' };
});
//# sourceMappingURL=final-payout-management.js.map