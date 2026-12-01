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
exports.reviewContribution = exports.bulkReverseContributions = exports.reverseContribution = exports.bulkRejectContributions = exports.bulkVerifyContributions = exports.bulkApproveContributionBatches = exports.bulkReviewContributionBatches = exports.approveContributionBatch = exports.reviewContributionBatch = exports.initiateContributionBatch = exports.bulkUploadContributions = exports.rejectContribution = exports.verifyContribution = exports.recordContribution = exports.submitContribution = void 0;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const notification_service_1 = require("./notification-service");
const financial_management_1 = require("./financial-management");
/**
 * Submits a regular member contribution for management verification.
 * Server authoritatively binds memberId to auth.uid and forces status to 'pending'.
 */
exports.submitContribution = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const { amount, period, proofUrl } = request.data || {};
    const parsedAmount = Number(amount);
    if (!parsedAmount || parsedAmount <= 0) {
        throw new https_1.HttpsError('invalid-argument', 'A valid contribution amount greater than 0 is required.');
    }
    if (!period || typeof period !== 'string' || period.trim().length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'Contribution period is required.');
    }
    if (!proofUrl || typeof proofUrl !== 'string' || proofUrl.trim().length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'Proof of payment URL is required.');
    }
    try {
        const db = admin.firestore();
        const userSnap = await db.collection('users').doc(request.auth.uid).get();
        const userData = userSnap.data();
        if (userData === null || userData === void 0 ? void 0 : userData.finalPayoutPending) {
            throw new https_1.HttpsError('failed-precondition', 'Cannot submit new contributions while a final exit payout is pending for your account.');
        }
        const userRole = userData === null || userData === void 0 ? void 0 : userData.role;
        const isSeniorAcct = userRole === 'senior_accountant';
        const memberName = (userData === null || userData === void 0 ? void 0 : userData.name) || (userData === null || userData === void 0 ? void 0 : userData.displayName) || (userData === null || userData === void 0 ? void 0 : userData.email) || 'A member';
        const contributionRef = db.collection('contributions').doc();
        await contributionRef.set({
            memberId: request.auth.uid,
            memberName: memberName,
            staffName: memberName,
            amount: parsedAmount,
            period: period.trim(),
            date: admin.firestore.FieldValue.serverTimestamp(),
            proofUrl: proofUrl.trim(),
            status: isSeniorAcct ? 'pending_reviewer' : 'pending',
            seniorReviewed: isSeniorAcct ? true : false,
            seniorReviewedBy: isSeniorAcct ? request.auth.uid : null,
            seniorReviewedAt: isSeniorAcct ? admin.firestore.FieldValue.serverTimestamp() : null,
            seniorReviewJustification: isSeniorAcct ? 'Self-submitted by Senior Accountant (Forwarded directly to Reviewer)' : null,
            justification: `Self-submitted contribution for ${period.trim()}`
        });
        await (0, notification_service_1.notifyRoles)(db, ['accountant', 'senior_accountant', 'reviewer', 'admin'], {
            title: 'New Contribution Slip Uploaded',
            message: `${memberName} uploaded a contribution slip of ${parsedAmount.toLocaleString()} RWF for ${period.trim()}. Pending verification.`,
            type: 'contribution',
            severity: 'info',
            actionUrl: '/admin/contributions',
            metadata: { contributionId: contributionRef.id, amount: parsedAmount, period: period.trim() }
        });
        return { success: true, id: contributionRef.id };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Securely records a member contribution.
 * Performed on server to ensure audit integrity.
 */
exports.recordContribution = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    const adminData = adminSnap.data();
    if ((adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'admin' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'management' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'accountant' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'senior_accountant') {
        throw new https_1.HttpsError('permission-denied', 'Only authorized personnel can record contributions.');
    }
    const { memberId, amount, period, justification } = request.data;
    if (!memberId || !amount || !period || !justification) {
        throw new https_1.HttpsError('invalid-argument', 'All fields including justification are required.');
    }
    try {
        const batch = db.batch();
        const contributionRef = db.collection('contributions').doc();
        const callerRole = adminData === null || adminData === void 0 ? void 0 : adminData.role;
        const isSeniorAcct = callerRole === 'senior_accountant';
        const isSelfSubmission = memberId === request.auth.uid;
        const targetUserSnap = await db.collection('users').doc(memberId).get();
        const targetUserData = targetUserSnap.data();
        if (targetUserData === null || targetUserData === void 0 ? void 0 : targetUserData.finalPayoutPending) {
            throw new https_1.HttpsError('failed-precondition', 'Cannot record contributions for a member with a pending final exit payout.');
        }
        const targetMemberName = (targetUserData === null || targetUserData === void 0 ? void 0 : targetUserData.name) || (targetUserData === null || targetUserData === void 0 ? void 0 : targetUserData.displayName) || (targetUserData === null || targetUserData === void 0 ? void 0 : targetUserData.email) || 'Unknown Member';
        batch.set(contributionRef, {
            memberId,
            memberName: targetMemberName,
            staffName: targetMemberName,
            amount: Number(amount),
            period,
            date: admin.firestore.FieldValue.serverTimestamp(),
            recordedBy: request.auth.uid,
            status: (isSeniorAcct && isSelfSubmission) ? 'pending_reviewer' : 'pending',
            seniorReviewed: (isSeniorAcct && isSelfSubmission) ? true : false,
            seniorReviewedBy: (isSeniorAcct && isSelfSubmission) ? request.auth.uid : null,
            seniorReviewedAt: (isSeniorAcct && isSelfSubmission) ? admin.firestore.FieldValue.serverTimestamp() : null,
            seniorReviewJustification: (isSeniorAcct && isSelfSubmission) ? 'Self-recorded by Senior Accountant' : null,
            justification: justification.trim(),
            entryMethod: 'manual'
        });
        // Log the action
        const logRef = db.collection('audit_logs').doc();
        batch.set(logRef, {
            adminId: request.auth.uid,
            action: 'RECORD_CONTRIBUTION',
            justification,
            details: { memberId, amount, period },
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });
        await batch.commit();
        return { success: true, id: contributionRef.id };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Verifies a pending contribution submitted by a member.
 */
exports.verifyContribution = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    const adminData = adminSnap.data();
    if ((adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only admin can verify contributions.');
    }
    const { contributionId, justification } = request.data;
    if (!contributionId || !justification) {
        throw new https_1.HttpsError('invalid-argument', 'Contribution ID and justification are required.');
    }
    try {
        const contributionRef = db.collection('contributions').doc(contributionId);
        const contribSnap = await contributionRef.get();
        if (!contribSnap.exists) {
            throw new https_1.HttpsError('not-found', 'Contribution not found.');
        }
        const contribData = contribSnap.data();
        if (contribData.status !== 'reviewed') {
            throw new https_1.HttpsError('failed-precondition', 'Cannot approve. Contribution must be reviewed first. (Current status: ' + contribData.status + ')');
        }
        // Admin can approve their own submission — the Senior Accountant + Reviewer have already
        // provided dual-control checks, eliminating the self-approval risk.
        // However, an admin may NOT approve a transaction that was recorded BY them on behalf of another member.
        if (contribData.recordedBy === request.auth.uid && contribData.memberId !== request.auth.uid) {
            throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: You cannot approve a transaction you recorded on behalf of a member.');
        }
        const batch = db.batch();
        batch.update(contributionRef, {
            status: 'verified',
            verifiedBy: request.auth.uid,
            verifiedAt: admin.firestore.FieldValue.serverTimestamp(),
            justification
        });
        // Log the action
        const logRef = db.collection('audit_logs').doc();
        batch.set(logRef, {
            adminId: request.auth.uid,
            action: 'VERIFY_CONTRIBUTION',
            justification,
            details: { contributionId },
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });
        await batch.commit();
        if (contribData.memberId) {
            await (0, notification_service_1.createNotification)(db, {
                recipientId: contribData.memberId,
                title: 'Savings Contribution Confirmed',
                message: `Your contribution of ${(Number(contribData.amount) || 0).toLocaleString()} RWF for ${contribData.period || 'period'} has been verified and credited to your savings balance.`,
                type: 'contribution',
                severity: 'success',
                actionUrl: '/contributions',
                metadata: { contributionId, amount: contribData.amount }
            });
        }
        await (0, notification_service_1.createNotification)(db, {
            recipientRole: 'admin',
            title: 'Contribution Credited to Ledger',
            message: `Contribution slip #${contributionId.slice(0, 7)} (${(Number(contribData.amount) || 0).toLocaleString()} RWF) verified and added to total assets.`,
            type: 'contribution',
            severity: 'info',
            actionUrl: '/admin/contributions',
            metadata: { contributionId }
        });
        return { success: true };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Rejects a pending contribution submitted by a member.
 */
exports.rejectContribution = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    const adminData = adminSnap.data();
    if ((adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'admin' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'management' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'accountant' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'senior_accountant' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'reviewer') {
        throw new https_1.HttpsError('permission-denied', 'Only authorized personnel can reject contributions.');
    }
    const { contributionId, rejectionReason } = request.data;
    if (!contributionId || !rejectionReason) {
        throw new https_1.HttpsError('invalid-argument', 'Contribution ID and rejection reason are required.');
    }
    try {
        const contributionRef = db.collection('contributions').doc(contributionId);
        const contribSnap = await contributionRef.get();
        const contribData = contribSnap.exists ? contribSnap.data() : {};
        const batch = db.batch();
        batch.update(contributionRef, {
            status: 'rejected',
            rejectedBy: request.auth.uid,
            rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
            rejectionReason
        });
        // Log the action
        const logRef = db.collection('audit_logs').doc();
        batch.set(logRef, {
            adminId: request.auth.uid,
            action: 'REJECT_CONTRIBUTION',
            justification: rejectionReason,
            details: { contributionId },
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });
        await batch.commit();
        if (contribData.memberId) {
            await (0, notification_service_1.createNotification)(db, {
                recipientId: contribData.memberId,
                title: 'Contribution Slip Declined',
                message: `Your contribution slip for ${contribData.period || 'period'} was rejected. Reason: ${rejectionReason.trim()}`,
                type: 'contribution',
                severity: 'destructive',
                actionUrl: '/contributions',
                metadata: { contributionId }
            });
        }
        return { success: true };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Bulk uploads staff source-deducted contributions from an Excel sheet.
 * Can be performed by an Administrator or Accountant.
 * Creates verified contributions with paymentMethod: 'payroll_deduction'.
 */
exports.bulkUploadContributions = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b, _c, _d, _e;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'accountant' && callerRole !== 'senior_accountant') {
        throw new https_1.HttpsError('permission-denied', 'Only Accountants or Senior Accountants can perform contribution uploads. Administrators cannot initiate operational batches.');
    }
    const { items, defaultPeriod, justification } = request.data || {};
    if (!Array.isArray(items) || items.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'At least one contribution item is required.');
    }
    if (items.length > 500) {
        throw new https_1.HttpsError('invalid-argument', 'Maximum 500 items per bulk upload batch.');
    }
    const batchId = `batch_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    let totalAmount = 0;
    const validContributions = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const memberId = (_a = item.memberId) === null || _a === void 0 ? void 0 : _a.trim();
        const amount = Number(item.amount);
        const period = (item.period || defaultPeriod || '').trim();
        if (!memberId) {
            throw new https_1.HttpsError('invalid-argument', `Item at row ${i + 1} is missing a memberId.`);
        }
        if (!amount || isNaN(amount) || amount <= 0) {
            throw new https_1.HttpsError('invalid-argument', `Item at row ${i + 1} has an invalid amount (${item.amount}).`);
        }
        if (!period) {
            throw new https_1.HttpsError('invalid-argument', `Item at row ${i + 1} is missing a contribution period.`);
        }
        totalAmount += amount;
        let deductionTimestamp = admin.firestore.FieldValue.serverTimestamp();
        if (item.deductionDate) {
            const parsed = new Date(item.deductionDate);
            if (!isNaN(parsed.getTime())) {
                deductionTimestamp = admin.firestore.Timestamp.fromDate(parsed);
            }
        }
        validContributions.push({
            memberId,
            amount,
            period,
            date: deductionTimestamp,
            status: 'verified',
            paymentMethod: 'payroll_deduction',
            source: 'payroll_deduction',
            recordedBy: request.auth.uid,
            batchId,
            notes: ((_b = item.notes) === null || _b === void 0 ? void 0 : _b.trim()) || `Staff source deduction for ${period}`,
            staffName: ((_c = item.staffName) === null || _c === void 0 ? void 0 : _c.trim()) || null,
            staffEmail: ((_d = item.staffEmail) === null || _d === void 0 ? void 0 : _d.trim()) || null,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
    }
    try {
        // Write in chunks of 400 (safe limit for Firestore batches of 500)
        const CHUNK_SIZE = 400;
        for (let i = 0; i < validContributions.length; i += CHUNK_SIZE) {
            const chunk = validContributions.slice(i, i + CHUNK_SIZE);
            const batch = db.batch();
            for (const record of chunk) {
                const docRef = db.collection('contributions').doc();
                batch.set(docRef, record);
            }
            // In the first chunk, also record the audit log and bulk batch metadata
            if (i === 0) {
                const auditRef = db.collection('audit_logs').doc();
                batch.set(auditRef, {
                    adminId: request.auth.uid,
                    action: 'BULK_SOURCE_DEDUCTIONS',
                    justification: justification || `Bulk source deductions upload for ${defaultPeriod || 'payroll period'}`,
                    details: {
                        batchId,
                        totalCount: validContributions.length,
                        totalAmount,
                        defaultPeriod: defaultPeriod || null,
                        recordedByRole: callerRole
                    },
                    timestamp: admin.firestore.FieldValue.serverTimestamp()
                });
                const batchDocRef = db.collection('contribution_batches').doc(batchId);
                batch.set(batchDocRef, {
                    batchId,
                    uploaderId: request.auth.uid,
                    uploaderRole: callerRole,
                    totalCount: validContributions.length,
                    totalAmount,
                    period: defaultPeriod || ((_e = validContributions[0]) === null || _e === void 0 ? void 0 : _e.period) || '',
                    source: 'payroll_deduction',
                    justification: justification || 'Monthly staff source deductions',
                    createdAt: admin.firestore.FieldValue.serverTimestamp()
                });
            }
            await batch.commit();
        }
        return {
            success: true,
            batchId,
            count: validContributions.length,
            totalAmount
        };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message || 'Failed to process bulk contributions upload.');
    }
});
/**
 * Step 1: Accountant initiates a contribution batch (e.g. populating existing or payroll contributions).
 * Stages the records in 'pending_review' state awaiting checker review.
 */
exports.initiateContributionBatch = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b, _c, _d;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'accountant' && callerRole !== 'senior_accountant') {
        throw new https_1.HttpsError('permission-denied', 'Only Accountants or Senior Accountants can initiate contribution batches. Administrators cannot initiate operational batches.');
    }
    const { items, title, defaultPeriod, type, justification } = request.data || {};
    if (!Array.isArray(items) || items.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'At least one contribution item is required.');
    }
    if (items.length > 500) {
        throw new https_1.HttpsError('invalid-argument', 'Maximum 500 items per contribution batch.');
    }
    const batchId = `batch_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    let totalAmount = 0;
    const validatedItems = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const memberId = (_a = item.memberId) === null || _a === void 0 ? void 0 : _a.trim();
        const amount = Number(item.amount);
        const period = (item.period || defaultPeriod || '').trim();
        if (!memberId) {
            throw new https_1.HttpsError('invalid-argument', `Item at row ${i + 1} is missing a memberId.`);
        }
        if (!amount || isNaN(amount) || amount <= 0) {
            throw new https_1.HttpsError('invalid-argument', `Item at row ${i + 1} has an invalid amount (${item.amount}).`);
        }
        if (!period) {
            throw new https_1.HttpsError('invalid-argument', `Item at row ${i + 1} is missing a contribution period.`);
        }
        totalAmount += amount;
        validatedItems.push({
            memberId,
            staffName: ((_b = item.staffName) === null || _b === void 0 ? void 0 : _b.trim()) || 'Staff Member',
            staffEmail: ((_c = item.staffEmail) === null || _c === void 0 ? void 0 : _c.trim()) || '',
            amount,
            period,
            deductionDate: item.deductionDate || null,
            notes: ((_d = item.notes) === null || _d === void 0 ? void 0 : _d.trim()) || `Contribution for ${period}`
        });
    }
    const batchDocRef = db.collection('contribution_batches').doc(batchId);
    await batchDocRef.set({
        batchId,
        title: (title === null || title === void 0 ? void 0 : title.trim()) || `Staff Contributions - ${defaultPeriod || 'Historical Migration'}`,
        type: type || 'historical_migration',
        status: 'pending_review',
        items: validatedItems,
        totalCount: validatedItems.length,
        totalAmount,
        defaultPeriod: defaultPeriod || '',
        justification: (justification === null || justification === void 0 ? void 0 : justification.trim()) || 'Population of existing member contributions',
        initiatedBy: request.auth.uid,
        initiatorName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Accountant',
        initiatorRole: callerRole,
        initiatedAt: admin.firestore.FieldValue.serverTimestamp(),
        auditTrail: [
            {
                action: 'INITIATED',
                performedBy: request.auth.uid,
                performerName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Accountant',
                performerRole: callerRole,
                timestamp: new Date().toISOString(),
                notes: (justification === null || justification === void 0 ? void 0 : justification.trim()) || 'Batch initiated and submitted for review.'
            }
        ]
    });
    const auditRef = db.collection('audit_logs').doc();
    await auditRef.set({
        adminId: request.auth.uid,
        action: 'INITIATE_CONTRIBUTION_BATCH',
        justification: justification || `Initiated contribution batch ${batchId}`,
        details: {
            batchId,
            itemCount: validatedItems.length,
            totalAmount,
            status: 'pending_review'
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    return {
        success: true,
        batchId,
        totalCount: validatedItems.length,
        totalAmount,
        status: 'pending_review'
    };
});
/**
 * Step 2: Reviewer reviews the staged batch.
 * Can endorse (moves to 'pending_approval'), request changes, or reject.
 */
exports.reviewContributionBatch = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'reviewer' && callerRole !== 'senior_accountant' && callerRole !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Only designated Reviewers or Senior Accountants can review contribution batches. Administrators cannot review batches.');
    }
    const { batchId, decision, reviewNotes } = request.data || {};
    if (!batchId) {
        throw new https_1.HttpsError('invalid-argument', 'Batch ID is required.');
    }
    if (!decision || !['endorse', 'request_changes', 'reject'].includes(decision)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid decision (endorse, request_changes, reject) is required.');
    }
    if (!reviewNotes || !reviewNotes.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'Review notes are required.');
    }
    const batchRef = db.collection('contribution_batches').doc(batchId);
    const batchSnap = await batchRef.get();
    if (!batchSnap.exists) {
        throw new https_1.HttpsError('not-found', `Contribution batch ${batchId} was not found.`);
    }
    const batchData = batchSnap.data();
    const isSeniorAcct = callerRole === 'senior_accountant';
    if (isSeniorAcct) {
        // Senior Accountant does the initial review
        if (batchData.status !== 'pending_review' && batchData.status !== 'revision_requested') {
            throw new https_1.HttpsError('failed-precondition', `Cannot perform initial review on batch with status '${batchData.status}'. Must be 'pending_review'.`);
        }
    }
    else {
        // Reviewer or Management: ONLY reviews batches that have been reviewed by Senior Accountant
        if (batchData.status !== 'pending_reviewer' && !batchData.seniorReviewed) {
            throw new https_1.HttpsError('failed-precondition', 'Reviewers can only review contribution batches that have been initiated and initially reviewed by the Senior Accountant.');
        }
        if (batchData.initiatedBy === request.auth.uid) {
            throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: You cannot review a batch you initiated. Another authorized officer must conduct the review.');
        }
    }
    let nextStatus;
    let actionName;
    if (decision === 'endorse') {
        nextStatus = isSeniorAcct ? 'pending_reviewer' : 'pending_approval';
        actionName = isSeniorAcct ? 'SENIOR_ACCOUNTANT_INITIAL_REVIEW_ENDORSED' : 'REVIEW_ENDORSED';
    }
    else if (decision === 'request_changes') {
        nextStatus = 'revision_requested';
        actionName = isSeniorAcct ? 'SENIOR_ACCOUNTANT_REVISION_REQUESTED' : 'REVIEW_REVISION_REQUESTED';
    }
    else {
        nextStatus = 'rejected';
        actionName = isSeniorAcct ? 'SENIOR_ACCOUNTANT_REJECTED' : 'REVIEW_REJECTED';
    }
    const performerName = (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || (isSeniorAcct ? 'Senior Accountant' : 'Reviewer');
    const newAuditEvent = {
        action: actionName,
        performedBy: request.auth.uid,
        performerName,
        performerRole: callerRole,
        timestamp: new Date().toISOString(),
        notes: reviewNotes.trim()
    };
    const updatePayload = {
        status: nextStatus,
        auditTrail: admin.firestore.FieldValue.arrayUnion(newAuditEvent)
    };
    if (isSeniorAcct) {
        updatePayload.seniorReviewed = true;
        updatePayload.seniorReviewedBy = request.auth.uid;
        updatePayload.seniorReviewedByName = performerName;
        updatePayload.seniorReviewedAt = admin.firestore.FieldValue.serverTimestamp();
        updatePayload.seniorReviewNotes = reviewNotes.trim();
    }
    else {
        updatePayload.complianceReviewed = true;
        updatePayload.reviewedBy = request.auth.uid;
        updatePayload.reviewerName = performerName;
        updatePayload.reviewerRole = callerRole;
        updatePayload.reviewedAt = admin.firestore.FieldValue.serverTimestamp();
        updatePayload.reviewNotes = reviewNotes.trim();
    }
    await batchRef.update(updatePayload);
    const auditRef = db.collection('audit_logs').doc();
    await auditRef.set({
        adminId: request.auth.uid,
        action: actionName,
        justification: reviewNotes.trim(),
        details: {
            batchId,
            decision,
            nextStatus
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    if (decision === 'endorse') {
        if (isSeniorAcct) {
            await (0, notification_service_1.notifyRoles)(db, ['reviewer', 'admin'], {
                title: 'Contribution Batch Endorsed by Senior Reviewer',
                message: `Contribution batch #${batchId} has been endorsed by Senior Accountant and awaits compliance review.`,
                type: 'contribution',
                severity: 'info',
                actionUrl: '/admin/contributions',
                metadata: { batchId }
            });
        }
        else {
            await (0, notification_service_1.createNotification)(db, {
                recipientRole: 'admin',
                title: 'Contribution Batch Awaiting Executive Approval',
                message: `Contribution batch #${batchId} endorsed by Compliance Reviewer. Ready for executive approval and ledger entry.`,
                type: 'contribution',
                severity: 'warning',
                actionUrl: '/admin/contributions',
                metadata: { batchId }
            });
        }
    }
    return {
        success: true,
        batchId,
        status: nextStatus
    };
});
/**
 * Step 3: Super Administrator gives final approval.
 * Writes all staged items into the official 'contributions' ledger and updates batch to 'approved'.
 */
exports.approveContributionBatch = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only Super Administrators can provide final approval and commit contribution batches to the ledger.');
    }
    const { batchId, decision, approvalNotes } = request.data || {};
    if (!batchId) {
        throw new https_1.HttpsError('invalid-argument', 'Batch ID is required.');
    }
    if (!decision || !['approve', 'reject'].includes(decision)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid decision (approve or reject) is required.');
    }
    if (!approvalNotes || !approvalNotes.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'Approval/rejection notes are required.');
    }
    const batchRef = db.collection('contribution_batches').doc(batchId);
    const batchData = await db.runTransaction(async (tx) => {
        const snap = await tx.get(batchRef);
        if (!snap.exists) {
            throw new https_1.HttpsError('not-found', `Contribution batch ${batchId} was not found.`);
        }
        const data = snap.data();
        if (data.initiatedBy === request.auth.uid) {
            throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: The initiator of a batch cannot approve it. Another Super Administrator must approve and commit it.');
        }
        if (data.status !== 'pending_approval') {
            throw new https_1.HttpsError('failed-precondition', `Cannot approve batch with status '${data.status}'. Must be 'pending_approval'.`);
        }
        if (decision === 'reject') {
            const rejectAuditEvent = {
                action: 'ADMIN_REJECTED',
                performedBy: request.auth.uid,
                performerName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Super Admin',
                performerRole: callerRole,
                timestamp: new Date().toISOString(),
                notes: approvalNotes.trim()
            };
            tx.update(batchRef, {
                status: 'rejected',
                approvedBy: request.auth.uid,
                approverName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Super Admin',
                approvedAt: admin.firestore.FieldValue.serverTimestamp(),
                approvalNotes: approvalNotes.trim(),
                auditTrail: admin.firestore.FieldValue.arrayUnion(rejectAuditEvent)
            });
        }
        else {
            tx.update(batchRef, { status: 'processing' });
        }
        return data;
    });
    if (decision === 'reject') {
        return { success: true, batchId, status: 'rejected' };
    }
    // Decision is 'approve' -> Commit all staged items to official contributions collection
    const items = batchData.items || [];
    if (items.length === 0) {
        await batchRef.update({ status: 'pending_approval' });
        throw new https_1.HttpsError('invalid-argument', 'Batch contains no items to commit.');
    }
    const CHUNK_SIZE = 400;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
        const chunk = items.slice(i, i + CHUNK_SIZE);
        const batch = db.batch();
        for (const item of chunk) {
            const contribRef = db.collection('contributions').doc();
            let deductionDateVal = admin.firestore.FieldValue.serverTimestamp();
            if (item.deductionDate) {
                const parsed = new Date(item.deductionDate);
                if (!isNaN(parsed.getTime())) {
                    deductionDateVal = admin.firestore.Timestamp.fromDate(parsed);
                }
            }
            batch.set(contribRef, {
                memberId: item.memberId,
                amount: Number(item.amount),
                period: item.period || batchData.defaultPeriod || '',
                date: deductionDateVal,
                status: 'verified',
                paymentMethod: batchData.type === 'historical_migration' ? 'historical_migration' : 'payroll_deduction',
                source: batchData.type === 'historical_migration' ? 'historical_migration' : 'payroll_deduction',
                batchId: batchData.batchId,
                batchTitle: batchData.title,
                notes: item.notes || `Populated via Batch ${batchData.batchId}`,
                staffName: item.staffName || null,
                memberName: item.staffName || null,
                staffEmail: item.staffEmail || null,
                recordedBy: batchData.initiatedBy,
                approvedBy: request.auth.uid,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        if (i === 0) {
            // Update batch document
            const approveAuditEvent = {
                action: 'COMMITTED_TO_LEDGER',
                performedBy: request.auth.uid,
                performerName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Super Admin',
                performerRole: callerRole,
                timestamp: new Date().toISOString(),
                notes: approvalNotes.trim()
            };
            batch.update(batchRef, {
                status: 'approved',
                approvedBy: request.auth.uid,
                approverName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Super Admin',
                approvedAt: admin.firestore.FieldValue.serverTimestamp(),
                approvalNotes: approvalNotes.trim(),
                auditTrail: admin.firestore.FieldValue.arrayUnion(approveAuditEvent)
            });
            // Audit log
            const auditRef = db.collection('audit_logs').doc();
            batch.set(auditRef, {
                adminId: request.auth.uid,
                action: 'APPROVE_CONTRIBUTION_BATCH',
                justification: approvalNotes.trim(),
                details: {
                    batchId,
                    totalCount: batchData.totalCount,
                    totalAmount: batchData.totalAmount,
                    initiatedBy: batchData.initiatedBy,
                    reviewedBy: batchData.reviewedBy
                },
                timestamp: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        await batch.commit();
    }
    await (0, notification_service_1.createNotification)(db, {
        recipientRole: 'admin',
        title: 'Contribution Batch Ratified',
        message: `Contribution batch #${batchId} (${items.length} items, ${(Number(batchData.totalAmount) || 0).toLocaleString()} RWF) approved and committed to the ledger.`,
        type: 'contribution',
        severity: 'success',
        actionUrl: '/admin/contributions',
        metadata: { batchId, count: items.length }
    });
    if (batchData.initiatedBy) {
        await (0, notification_service_1.createNotification)(db, {
            recipientId: batchData.initiatedBy,
            title: 'Contribution Batch Approved',
            message: `Your contribution batch #${batchId} (${items.length} records) was approved by Administrator and posted.`,
            type: 'contribution',
            severity: 'success',
            actionUrl: '/admin/contributions',
            metadata: { batchId }
        });
    }
    return {
        success: true,
        batchId,
        count: items.length,
        totalAmount: batchData.totalAmount,
        status: 'approved'
    };
});
/**
 * Bulk reviews multiple contribution batches simultaneously.
 * Role: reviewer, management, admin
 */
exports.bulkReviewContributionBatches = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'reviewer' && callerRole !== 'senior_accountant' && callerRole !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Only designated Reviewers or Senior Accountants can review contribution batches.');
    }
    const { batchIds, decision, reviewNotes } = request.data || {};
    if (!Array.isArray(batchIds) || batchIds.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'An array of batch IDs is required.');
    }
    if (!decision || !['endorse', 'request_changes', 'reject'].includes(decision)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid decision (endorse, request_changes, reject) is required.');
    }
    if (!reviewNotes || !reviewNotes.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'Review notes are required.');
    }
    const isSeniorAcct = callerRole === 'senior_accountant';
    let nextStatus;
    let actionName;
    if (decision === 'endorse') {
        nextStatus = isSeniorAcct ? 'pending_reviewer' : 'pending_approval';
        actionName = isSeniorAcct ? 'SENIOR_ACCOUNTANT_BULK_REVIEW_ENDORSED' : 'BULK_REVIEW_ENDORSED';
    }
    else if (decision === 'request_changes') {
        nextStatus = 'revision_requested';
        actionName = isSeniorAcct ? 'SENIOR_ACCOUNTANT_BULK_REVIEW_REVISION_REQUESTED' : 'BULK_REVIEW_REVISION_REQUESTED';
    }
    else {
        nextStatus = 'rejected';
        actionName = isSeniorAcct ? 'SENIOR_ACCOUNTANT_BULK_REVIEW_REJECTED' : 'BULK_REVIEW_REJECTED';
    }
    const newAuditEvent = {
        action: actionName,
        performedBy: request.auth.uid,
        performerName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Reviewer',
        performerRole: callerRole,
        timestamp: new Date().toISOString(),
        notes: reviewNotes.trim()
    };
    let processedCount = 0;
    const errors = [];
    for (const batchId of batchIds) {
        try {
            const batchRef = db.collection('contribution_batches').doc(batchId);
            const batchSnap = await batchRef.get();
            if (!batchSnap.exists) {
                errors.push(`Batch ${batchId} not found.`);
                continue;
            }
            const batchData = batchSnap.data();
            if (batchData.initiatedBy === request.auth.uid) {
                errors.push(`Batch ${batchId}: Cannot review your own initiated batch (Segregation of duties).`);
                continue;
            }
            if (isSeniorAcct) {
                if (batchData.status !== 'pending_review' && batchData.status !== 'revision_requested') {
                    errors.push(`Batch ${batchId} is in status '${batchData.status}', not pending senior review.`);
                    continue;
                }
            }
            else {
                if (batchData.status !== 'pending_reviewer' && !batchData.seniorReviewed) {
                    errors.push(`Batch ${batchId} must be endorsed by Senior Accountant before compliance review.`);
                    continue;
                }
            }
            await batchRef.update(Object.assign(Object.assign({ status: nextStatus }, (isSeniorAcct
                ? {
                    seniorReviewed: true,
                    seniorReviewedBy: request.auth.uid,
                    seniorReviewedByName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Senior Accountant',
                    seniorReviewedAt: admin.firestore.FieldValue.serverTimestamp(),
                    seniorReviewNotes: reviewNotes.trim(),
                }
                : {
                    complianceReviewed: true,
                    reviewedBy: request.auth.uid,
                    reviewerName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Reviewer',
                    reviewerRole: callerRole,
                    reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
                    reviewNotes: reviewNotes.trim(),
                })), { auditTrail: admin.firestore.FieldValue.arrayUnion(newAuditEvent) }));
            const auditRef = db.collection('audit_logs').doc();
            await auditRef.set({
                adminId: request.auth.uid,
                action: actionName,
                justification: reviewNotes.trim(),
                details: {
                    batchId,
                    decision,
                    nextStatus,
                    bulk: true
                },
                timestamp: admin.firestore.FieldValue.serverTimestamp()
            });
            processedCount++;
        }
        catch (err) {
            errors.push(`Batch ${batchId}: ${err.message}`);
        }
    }
    return {
        success: true,
        processedCount,
        totalRequested: batchIds.length,
        status: nextStatus,
        errors
    };
});
/**
 * Bulk approves multiple contribution batches simultaneously.
 * Role: strictly admin (Super Administrator).
 * Commits all staged items across all specified batches to the 'contributions' collection with status 'verified'.
 */
exports.bulkApproveContributionBatches = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only Super Administrators can provide final approval and commit contribution batches to the ledger.');
    }
    const { batchIds, decision, approvalNotes } = request.data || {};
    if (!Array.isArray(batchIds) || batchIds.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'An array of batch IDs is required.');
    }
    if (!decision || !['approve', 'reject'].includes(decision)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid decision (approve or reject) is required.');
    }
    if (!approvalNotes || !approvalNotes.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'Approval/rejection notes are required.');
    }
    let processedBatches = 0;
    let totalItemsCommitted = 0;
    let totalAmountCommitted = 0;
    const errors = [];
    for (const batchId of batchIds) {
        try {
            const batchRef = db.collection('contribution_batches').doc(batchId);
            const batchData = await db.runTransaction(async (tx) => {
                const batchSnap = await tx.get(batchRef);
                if (!batchSnap.exists) {
                    throw new Error(`Batch ${batchId} not found.`);
                }
                const data = batchSnap.data();
                if (data.initiatedBy === request.auth.uid) {
                    throw new Error(`Batch ${batchId}: Cannot approve your own initiated batch (Segregation of duties).`);
                }
                if (data.status !== 'pending_approval') {
                    throw new Error(`Batch ${batchId} has status '${data.status}', not pending approval.`);
                }
                if (decision === 'reject') {
                    const rejectAuditEvent = {
                        action: 'BULK_ADMIN_REJECTED',
                        performedBy: request.auth.uid,
                        performerName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Super Admin',
                        performerRole: callerRole,
                        timestamp: new Date().toISOString(),
                        notes: approvalNotes.trim()
                    };
                    tx.update(batchRef, {
                        status: 'rejected',
                        approvedBy: request.auth.uid,
                        approverName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Super Admin',
                        approvedAt: admin.firestore.FieldValue.serverTimestamp(),
                        approvalNotes: approvalNotes.trim(),
                        auditTrail: admin.firestore.FieldValue.arrayUnion(rejectAuditEvent)
                    });
                }
                else {
                    tx.update(batchRef, { status: 'processing' });
                }
                return data;
            });
            if (decision === 'reject') {
                processedBatches++;
                continue;
            }
            // Commit items
            const items = batchData.items || [];
            const CHUNK_SIZE = 400;
            for (let i = 0; i < items.length; i += CHUNK_SIZE) {
                const chunk = items.slice(i, i + CHUNK_SIZE);
                const writeBatch = db.batch();
                for (const item of chunk) {
                    const contribRef = db.collection('contributions').doc();
                    let deductionDateVal = admin.firestore.FieldValue.serverTimestamp();
                    if (item.deductionDate) {
                        const parsed = new Date(item.deductionDate);
                        if (!isNaN(parsed.getTime())) {
                            deductionDateVal = admin.firestore.Timestamp.fromDate(parsed);
                        }
                    }
                    writeBatch.set(contribRef, {
                        memberId: item.memberId,
                        amount: Number(item.amount),
                        period: item.period || batchData.defaultPeriod || '',
                        date: deductionDateVal,
                        status: 'verified',
                        paymentMethod: batchData.type === 'historical_migration' ? 'historical_migration' : 'payroll_deduction',
                        source: batchData.type === 'historical_migration' ? 'historical_migration' : 'payroll_deduction',
                        batchId: batchData.batchId,
                        batchTitle: batchData.title,
                        notes: item.notes || `Populated via Batch ${batchData.batchId}`,
                        staffName: item.staffName || null,
                        memberName: item.staffName || null,
                        staffEmail: item.staffEmail || null,
                        recordedBy: batchData.initiatedBy,
                        approvedBy: request.auth.uid,
                        createdAt: admin.firestore.FieldValue.serverTimestamp()
                    });
                }
                if (i === 0) {
                    const approveAuditEvent = {
                        action: 'BULK_COMMITTED_TO_LEDGER',
                        performedBy: request.auth.uid,
                        performerName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Super Admin',
                        performerRole: callerRole,
                        timestamp: new Date().toISOString(),
                        notes: approvalNotes.trim()
                    };
                    writeBatch.update(batchRef, {
                        status: 'approved',
                        approvedBy: request.auth.uid,
                        approverName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Super Admin',
                        approvedAt: admin.firestore.FieldValue.serverTimestamp(),
                        approvalNotes: approvalNotes.trim(),
                        auditTrail: admin.firestore.FieldValue.arrayUnion(approveAuditEvent)
                    });
                    const auditRef = db.collection('audit_logs').doc();
                    writeBatch.set(auditRef, {
                        adminId: request.auth.uid,
                        action: 'BULK_APPROVE_CONTRIBUTION_BATCH',
                        justification: approvalNotes.trim(),
                        details: {
                            batchId,
                            totalCount: batchData.totalCount,
                            totalAmount: batchData.totalAmount,
                            bulk: true
                        },
                        timestamp: admin.firestore.FieldValue.serverTimestamp()
                    });
                }
                await writeBatch.commit();
            }
            processedBatches++;
            totalItemsCommitted += items.length;
            totalAmountCommitted += Number(batchData.totalAmount || 0);
        }
        catch (err) {
            errors.push(`Batch ${batchId}: ${err.message}`);
        }
    }
    return {
        success: true,
        processedBatches,
        totalRequested: batchIds.length,
        totalItemsCommitted,
        totalAmountCommitted,
        decision,
        errors
    };
});
/**
 * Bulk verifies multiple individual pending contributions.
 */
exports.bulkVerifyContributions = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    const adminData = adminSnap.data();
    if ((adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only administrators can verify contributions.');
    }
    const { contributionIds, justification } = request.data || {};
    if (!Array.isArray(contributionIds) || contributionIds.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'An array of contribution IDs is required.');
    }
    if (!justification || !justification.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'Justification is required.');
    }
    const CHUNK_SIZE = 200;
    let verifiedCount = 0;
    for (let i = 0; i < contributionIds.length; i += CHUNK_SIZE) {
        const chunk = contributionIds.slice(i, i + CHUNK_SIZE);
        const snaps = await Promise.all(chunk.map((cid) => db.collection('contributions').doc(cid).get()));
        const batch = db.batch();
        let batchHasWrites = false;
        for (const snap of snaps) {
            if (!snap.exists)
                continue;
            const cData = snap.data();
            if (cData.status !== 'reviewed')
                continue;
            if (cData.recordedBy === request.auth.uid && cData.memberId !== request.auth.uid)
                continue;
            batch.update(snap.ref, {
                status: 'verified',
                verifiedBy: request.auth.uid,
                verifiedAt: admin.firestore.FieldValue.serverTimestamp(),
                justification: justification.trim()
            });
            const logRef = db.collection('audit_logs').doc();
            batch.set(logRef, {
                adminId: request.auth.uid,
                action: 'BULK_VERIFY_CONTRIBUTIONS',
                justification: justification.trim(),
                details: { contributionId: snap.id, bulk: true },
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
            });
            verifiedCount++;
            batchHasWrites = true;
        }
        if (batchHasWrites) {
            await batch.commit();
        }
    }
    return { success: true, count: verifiedCount };
});
/**
 * Bulk rejects multiple individual pending contributions.
 */
exports.bulkRejectContributions = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    const adminData = adminSnap.data();
    if ((adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'admin' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'management' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'senior_accountant' && (adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'reviewer') {
        throw new https_1.HttpsError('permission-denied', 'Only authorized reviewers or administrators can reject contributions.');
    }
    const { contributionIds, rejectionReason } = request.data || {};
    if (!Array.isArray(contributionIds) || contributionIds.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'An array of contribution IDs is required.');
    }
    if (!rejectionReason || !rejectionReason.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'Rejection reason is required.');
    }
    const CHUNK_SIZE = 200;
    let rejectedCount = 0;
    for (let i = 0; i < contributionIds.length; i += CHUNK_SIZE) {
        const chunk = contributionIds.slice(i, i + CHUNK_SIZE);
        const snaps = await Promise.all(chunk.map((cid) => db.collection('contributions').doc(cid).get()));
        const batch = db.batch();
        let batchHasWrites = false;
        for (const snap of snaps) {
            if (!snap.exists)
                continue;
            const cData = snap.data();
            if (!['pending', 'pending_reviewer', 'reviewed'].includes(cData.status))
                continue;
            batch.update(snap.ref, {
                status: 'rejected',
                rejectedBy: request.auth.uid,
                rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
                rejectionReason: rejectionReason.trim()
            });
            const logRef = db.collection('audit_logs').doc();
            batch.set(logRef, {
                adminId: request.auth.uid,
                action: 'BULK_REJECT_CONTRIBUTIONS',
                justification: rejectionReason.trim(),
                details: { contributionId: snap.id, bulk: true },
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
            });
            rejectedCount++;
            batchHasWrites = true;
        }
        if (batchHasWrites) {
            await batch.commit();
        }
    }
    return { success: true, count: rejectedCount };
});
/**
 * Reverses an approved/verified contribution.
 * Role: admin, management
 * Reverts status to 'reversed', deducting it from active savings aggregations and borrowing power.
 */
exports.reverseContribution = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'admin' && callerRole !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Only Administrators and Management can reverse contribution approvals.');
    }
    const { contributionId, justification } = request.data || {};
    if (!contributionId) {
        throw new https_1.HttpsError('invalid-argument', 'Contribution ID is required.');
    }
    if (!justification || !justification.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'A formal justification is required to reverse an approved contribution.');
    }
    const contribRef = db.collection('contributions').doc(contributionId);
    const contribSnap = await contribRef.get();
    if (!contribSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Contribution record not found.');
    }
    const contribData = contribSnap.data();
    if (contribData.status !== 'verified') {
        throw new https_1.HttpsError('failed-precondition', `Cannot reverse contribution with status '${contribData.status}'. Only 'verified' contributions can be reversed.`);
    }
    if (contribData.memberId) {
        const mSnap = await db.collection('users').doc(contribData.memberId).get();
        if ((_a = mSnap.data()) === null || _a === void 0 ? void 0 : _a.finalPayoutPending) {
            throw new https_1.HttpsError('failed-precondition', 'Cannot reverse contributions for a member with a pending final exit payout.');
        }
    }
    const batch = db.batch();
    batch.update(contribRef, {
        status: 'reversed',
        reversedBy: request.auth.uid,
        reversedByName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Admin',
        reversedAt: admin.firestore.FieldValue.serverTimestamp(),
        reversalJustification: justification.trim()
    });
    const auditRef = db.collection('audit_logs').doc();
    batch.set(auditRef, {
        adminId: request.auth.uid,
        action: 'REVERSE_CONTRIBUTION_APPROVAL',
        justification: justification.trim(),
        details: {
            contributionId,
            memberId: contribData.memberId,
            amount: contribData.amount,
            period: contribData.period,
            batchId: contribData.batchId || null
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    await batch.commit();
    await (0, financial_management_1.recalculateActiveCycleAccruedInterest)(db);
    return {
        success: true,
        contributionId,
        status: 'reversed'
    };
});
/**
 * Bulk reverses multiple approved/verified contributions.
 * Role: admin, management
 */
exports.bulkReverseContributions = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'admin' && callerRole !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Only Administrators and Management can reverse contribution approvals.');
    }
    const { contributionIds, justification } = request.data || {};
    if (!Array.isArray(contributionIds) || contributionIds.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'An array of contribution IDs is required.');
    }
    if (!justification || !justification.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'A formal justification is required for bulk reversal.');
    }
    const CHUNK_SIZE = 200;
    let reversedCount = 0;
    const errors = [];
    for (let i = 0; i < contributionIds.length; i += CHUNK_SIZE) {
        const chunk = contributionIds.slice(i, i + CHUNK_SIZE);
        const snaps = await Promise.all(chunk.map((cid) => db.collection('contributions').doc(cid).get()));
        const batch = db.batch();
        let batchHasWrites = false;
        for (const snap of snaps) {
            if (!snap.exists) {
                errors.push(`Contribution ${snap.id} not found.`);
                continue;
            }
            const cData = snap.data();
            if (cData.status !== 'verified') {
                errors.push(`Contribution ${snap.id} has status '${cData.status}' (only verified contributions can be reversed).`);
                continue;
            }
            batch.update(snap.ref, {
                status: 'reversed',
                reversedBy: request.auth.uid,
                reversedByName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Admin',
                reversedAt: admin.firestore.FieldValue.serverTimestamp(),
                reversalJustification: justification.trim()
            });
            const logRef = db.collection('audit_logs').doc();
            batch.set(logRef, {
                adminId: request.auth.uid,
                action: 'BULK_REVERSE_CONTRIBUTIONS',
                justification: justification.trim(),
                details: { contributionId: snap.id, bulk: true },
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
            });
            reversedCount++;
            batchHasWrites = true;
        }
        if (batchHasWrites) {
            await batch.commit();
        }
    }
    if (reversedCount > 0) {
        await (0, financial_management_1.recalculateActiveCycleAccruedInterest)(db);
    }
    return { success: true, count: reversedCount, errors };
});
exports.reviewContribution = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerRole = ((_a = callerSnap.data()) === null || _a === void 0 ? void 0 : _a.role) || 'member';
    if (callerRole !== 'reviewer' && callerRole !== 'senior_accountant' && callerRole !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Only designated Reviewers or Senior Accountants can review contributions.');
    }
    const { contributionId, justification } = request.data;
    if (!contributionId)
        throw new https_1.HttpsError('invalid-argument', 'Contribution ID is required.');
    const contributionRef = db.collection('contributions').doc(contributionId);
    const contribSnap = await contributionRef.get();
    if (!contribSnap.exists)
        throw new https_1.HttpsError('not-found', 'Contribution not found.');
    const contribData = contribSnap.data();
    const isSeniorAcct = callerRole === 'senior_accountant';
    if (isSeniorAcct) {
        if (contribData.memberId === request.auth.uid) {
            throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: You cannot review your own deposit submission. The Reviewer must review it.');
        }
        if (contribData.status !== 'pending') {
            throw new https_1.HttpsError('failed-precondition', 'Contribution is currently in ' + contribData.status + ' status, cannot be reviewed.');
        }
        await contributionRef.update({
            status: 'pending_reviewer',
            seniorReviewed: true,
            seniorReviewedBy: request.auth.uid,
            seniorReviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            seniorReviewJustification: justification || 'Initial review completed'
        });
    }
    else {
        // Reviewer or Management: ONLY reviews after Senior Accountant
        if (contribData.status !== 'pending_reviewer' && !contribData.seniorReviewed) {
            throw new https_1.HttpsError('failed-precondition', 'Reviewers can only review deposits that have been initially reviewed by the Senior Accountant.');
        }
        // Reviewer can review their own submission — the Senior Accountant has already reviewed
        // it before it reached this stage, providing the required segregation of duties.
        // However, a reviewer may NOT review a transaction they recorded on behalf of another member.
        if (contribData.recordedBy === request.auth.uid && contribData.memberId !== request.auth.uid) {
            throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: You cannot review a transaction you recorded on behalf of a member.');
        }
        await contributionRef.update({
            status: 'reviewed',
            reviewedBy: request.auth.uid,
            reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            reviewJustification: justification || 'Compliance review completed'
        });
    }
    await db.collection('audit_logs').add({
        adminId: request.auth.uid,
        action: 'REVIEW_CONTRIBUTION',
        justification: justification || 'Reviewed',
        details: { contributionId },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { success: true };
});
//# sourceMappingURL=contribution-management.js.map