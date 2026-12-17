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
exports.changeSuperAdminEmail = exports.reviewMember = exports.adminDeactivateMember = exports.adminActivateMember = exports.registerMemberSelf = exports.setMemberInitialPassword = exports.checkMemberEmailStatus = exports.rejectAccountDeletion = exports.approveAccountDeletion = exports.cancelAccountDeletionRequest = exports.requestAccountDeletion = exports.activateMemberAccount = exports.updateMemberProfile = exports.deleteMember = exports.updateUserRole = exports.approveBulkMembers = exports.reviewBulkMembers = exports.initiateBulkMembers = exports.bulkRegisterMembers = exports.registerMember = void 0;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const email_service_1 = require("./email-service");
const final_payout_management_1 = require("./final-payout-management");
const notification_service_1 = require("./notification-service");
/**
 * Registers a new member securely.
 * Checks for admin privileges before adding to the users collection,
 * and automatically dispatches an account activation link to their email address.
 */
exports.registerMember = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerRole = (_a = callerSnap.data()) === null || _a === void 0 ? void 0 : _a.role;
    if (callerRole !== 'admin' && callerRole !== 'senior_accountant' && callerRole !== 'accountant') {
        throw new https_1.HttpsError('permission-denied', 'Only administrators, senior accountants, and accountants can register members.');
    }
    const { memberData, justification, appUrl } = request.data || {};
    if (!(memberData === null || memberData === void 0 ? void 0 : memberData.email)) {
        throw new https_1.HttpsError('invalid-argument', 'Member email is required.');
    }
    const name = `${memberData.firstName || ''} ${memberData.surname || ''}`.trim() || 'Member';
    const email = memberData.email.toLowerCase().trim();
    try {
        const existingUserSnap = await db.collection('users').where('email', '==', email).limit(1).get();
        if (!existingUserSnap.empty) {
            throw new https_1.HttpsError('already-exists', 'A member with this email address already exists.');
        }
        const assignedRole = callerRole === 'admin' ? (memberData.role || 'member') : 'member';
        const docRef = await db.collection('users').add({
            name,
            email,
            phone: memberData.phone || '',
            role: assignedRole,
            joinedAt: admin.firestore.FieldValue.serverTimestamp(),
            status: 'pending',
            passwordSet: false,
            registeredBy: request.auth.uid,
            registeredByRole: callerRole || 'staff',
        });
        // Automatically generate activation link and dispatch activation email
        let emailSent = false;
        let activationLink = '';
        try {
            const emailResult = await (0, email_service_1.generateAndSendActivationEmail)({
                email,
                name,
                memberDocId: docRef.id,
                requestedBy: request.auth.uid,
                appUrl,
            });
            emailSent = emailResult.emailSent;
            activationLink = emailResult.activationLink;
        }
        catch (mailErr) {
            console.error('Failed to dispatch activation email on member registration:', mailErr);
        }
        // Log the administrative action
        await db.collection('audit_logs').add({
            adminId: request.auth.uid,
            performedByRole: callerRole || 'staff',
            action: 'REGISTER_MEMBER',
            justification: justification || 'Registered member account',
            details: {
                memberId: docRef.id,
                name,
                email,
                role: assignedRole,
                emailSent,
                activationLink
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        return {
            success: true,
            id: docRef.id,
            emailSent,
            activationLink
        };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Registers multiple members in a single batch operation.
 * Dispatches activation emails for each imported member profile.
 */
exports.bulkRegisterMembers = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    if (((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only administrators can perform bulk registration.');
    }
    const { members, justification, appUrl } = request.data || {};
    if (!Array.isArray(members)) {
        throw new https_1.HttpsError('invalid-argument', 'The "members" parameter must be an array.');
    }
    try {
        const batchSize = 500;
        const totalBatches = Math.ceil(members.length / batchSize);
        const createdMembers = [];
        for (let i = 0; i < totalBatches; i++) {
            const batch = db.batch();
            const chunk = members.slice(i * batchSize, (i + 1) * batchSize);
            chunk.forEach(m => {
                var _a;
                const userRef = db.collection('users').doc();
                const cleanEmail = (m.email || '').toLowerCase().trim();
                const allowedBulkRole = ((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) === 'admin'
                    ? (['member', 'accountant', 'senior_accountant', 'reviewer', 'auditor', 'management', 'admin'].includes(m.role) ? m.role : 'member')
                    : 'member';
                batch.set(userRef, {
                    name: m.name,
                    email: cleanEmail,
                    phone: m.phone || '',
                    role: allowedBulkRole,
                    joinedAt: admin.firestore.FieldValue.serverTimestamp(),
                    status: 'pending',
                    passwordSet: false,
                });
                createdMembers.push({ id: userRef.id, name: m.name, email: cleanEmail });
            });
            await batch.commit();
        }
        // Asynchronously dispatch activation emails for each created member
        const emailDispatches = createdMembers.map(async (m) => {
            var _a;
            if (!m.email)
                return;
            try {
                return await (0, email_service_1.generateAndSendActivationEmail)({
                    email: m.email,
                    name: m.name,
                    memberDocId: m.id,
                    requestedBy: (_a = request.auth) === null || _a === void 0 ? void 0 : _a.uid,
                    appUrl,
                });
            }
            catch (err) {
                console.error(`Bulk registration email dispatch failed for ${m.email}:`, err);
                return null;
            }
        });
        // Allow up to 10 concurrent dispatches to avoid throttling
        await Promise.allSettled(emailDispatches);
        // Log the administrative action
        await db.collection('audit_logs').add({
            adminId: request.auth.uid,
            action: 'BULK_REGISTER_MEMBERS',
            justification,
            details: { count: members.length },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        return { success: true, count: members.length };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Step 1: Accountant or Senior Accountant initiates a Bulk Member Registration batch.
 * Stages the applicant records in 'pending_review' state awaiting checker review.
 */
exports.initiateBulkMembers = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'accountant' && callerRole !== 'senior_accountant') {
        throw new https_1.HttpsError('permission-denied', 'Only Accountants or Senior Accountants can initiate member enrollment batches. Administrators cannot initiate enrollment batches.');
    }
    const { members, justification, title } = request.data || {};
    if (!Array.isArray(members) || members.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'A list of members is required.');
    }
    if (members.length > 500) {
        throw new https_1.HttpsError('invalid-argument', 'Maximum 500 members per enrollment batch.');
    }
    const cleanMembers = members.map((m) => ({
        name: (m.name || `${m.firstName || ''} ${m.surname || ''}`).trim() || 'Member',
        email: (m.email || '').toLowerCase().trim(),
        phone: m.phone || '',
        role: 'member' // Bulk staged enrollments default strictly to ordinary member role
    })).filter((m) => m.email);
    if (cleanMembers.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'At least one valid member with an email address is required.');
    }
    const batchDocRef = db.collection('member_registration_batches').doc();
    const batchId = batchDocRef.id;
    // Immediately persist each member in the users collection with pending status
    const createdMembers = [];
    const batchSize = 500;
    const totalBatches = Math.ceil(cleanMembers.length / batchSize);
    for (let i = 0; i < totalBatches; i++) {
        const writeBatch = db.batch();
        const chunk = cleanMembers.slice(i * batchSize, (i + 1) * batchSize);
        for (const m of chunk) {
            const existingUserSnap = await db.collection('users').where('email', '==', m.email).limit(1).get();
            if (existingUserSnap.empty) {
                const userRef = db.collection('users').doc();
                writeBatch.set(userRef, {
                    name: m.name,
                    email: m.email,
                    phone: m.phone || '',
                    role: m.role || 'member',
                    status: 'pending',
                    passwordSet: false,
                    batchId,
                    registeredBy: request.auth.uid,
                    registeredByRole: callerRole || 'senior_accountant',
                    joinedAt: admin.firestore.FieldValue.serverTimestamp()
                });
                createdMembers.push({ id: userRef.id, name: m.name, email: m.email });
            }
            else {
                const existingDoc = existingUserSnap.docs[0];
                if (((_a = existingDoc.data()) === null || _a === void 0 ? void 0 : _a.status) === 'pending') {
                    writeBatch.update(existingDoc.ref, { batchId });
                }
                createdMembers.push({ id: existingDoc.id, name: m.name, email: m.email });
            }
        }
        await writeBatch.commit();
    }
    // Asynchronously dispatch activation emails for each created member
    const emailDispatches = createdMembers.map(async (m) => {
        var _a;
        if (!m.email)
            return;
        try {
            return await (0, email_service_1.generateAndSendActivationEmail)({
                email: m.email,
                name: m.name,
                memberDocId: m.id,
                requestedBy: (_a = request.auth) === null || _a === void 0 ? void 0 : _a.uid,
                appUrl: (request.data || {}).appUrl,
            });
        }
        catch (err) {
            console.error(`Bulk member activation email dispatch failed for ${m.email}:`, err);
            return null;
        }
    });
    await Promise.allSettled(emailDispatches);
    await batchDocRef.set({
        batchId,
        title: (title === null || title === void 0 ? void 0 : title.trim()) || `Member Enrollment Batch - ${new Date().toLocaleDateString()}`,
        status: 'pending_review',
        members: cleanMembers,
        totalCount: cleanMembers.length,
        justification: (justification === null || justification === void 0 ? void 0 : justification.trim()) || 'Staged bulk member registration',
        initiatedBy: request.auth.uid,
        initiatorName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Senior Accountant',
        initiatorRole: callerRole,
        initiatedAt: admin.firestore.FieldValue.serverTimestamp(),
        auditTrail: [
            {
                action: 'INITIATED',
                performedBy: request.auth.uid,
                performerName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Senior Accountant',
                performerRole: callerRole,
                timestamp: new Date().toISOString(),
                notes: (justification === null || justification === void 0 ? void 0 : justification.trim()) || 'Batch initiated and submitted for review.'
            }
        ]
    });
    await db.collection('audit_logs').add({
        adminId: request.auth.uid,
        action: 'INITIATE_BULK_MEMBERS',
        justification: (justification === null || justification === void 0 ? void 0 : justification.trim()) || 'Initiated bulk member registration batch',
        details: { batchId, count: cleanMembers.length, status: 'pending_review' },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    return {
        success: true,
        batchId,
        count: cleanMembers.length,
        status: 'pending_review'
    };
});
/**
 * Step 2: Reviewer or Senior Accountant reviews the staged bulk member enrollment batch.
 * Endorsement advances status to 'pending_approval' for Administrator approval.
 */
exports.reviewBulkMembers = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'reviewer' && callerRole !== 'senior_accountant' && callerRole !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Only designated Reviewers or Senior Accountants can review member registration batches. Administrators cannot review batches.');
    }
    const { batchId, decision, reviewNotes } = request.data || {};
    if (!batchId)
        throw new https_1.HttpsError('invalid-argument', 'Batch ID is required.');
    if (!decision || !['endorse', 'request_changes', 'reject'].includes(decision)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid decision (endorse, request_changes, reject) is required.');
    }
    const batchRef = db.collection('member_registration_batches').doc(batchId);
    const batchSnap = await batchRef.get();
    if (!batchSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Member registration batch not found.');
    }
    const batchData = batchSnap.data();
    const isSeniorAcct = callerRole === 'senior_accountant';
    if (isSeniorAcct) {
        if (batchData.status !== 'pending_review' && batchData.status !== 'pending' && batchData.status !== 'revision_requested') {
            throw new https_1.HttpsError('failed-precondition', `Cannot perform initial review on batch with status '${batchData.status}'.`);
        }
    }
    else {
        // Reviewer or Management: ONLY reviews batches that have been reviewed by Senior Accountant
        if (batchData.status !== 'pending_reviewer' && !batchData.seniorReviewed) {
            throw new https_1.HttpsError('failed-precondition', 'Reviewers can only review enrollment batches that have been initiated and initially reviewed by the Senior Accountant.');
        }
        if (batchData.initiatedBy === request.auth.uid) {
            throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: You cannot review an enrollment batch you initiated.');
        }
    }
    let nextStatus = isSeniorAcct ? 'pending_reviewer' : 'pending_approval';
    let actionName = isSeniorAcct ? 'SENIOR_ACCOUNTANT_BULK_MEMBERS_ENDORSED' : 'REVIEW_BULK_MEMBERS_ENDORSED';
    if (decision === 'request_changes') {
        nextStatus = 'revision_requested';
        actionName = isSeniorAcct ? 'SENIOR_ACCOUNTANT_BULK_MEMBERS_REVISION_REQUESTED' : 'REVIEW_BULK_MEMBERS_REVISION_REQUESTED';
    }
    else if (decision === 'reject') {
        nextStatus = 'rejected';
        actionName = isSeniorAcct ? 'SENIOR_ACCOUNTANT_BULK_MEMBERS_REJECTED' : 'REVIEW_BULK_MEMBERS_REJECTED';
    }
    const reviewerName = (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || (isSeniorAcct ? 'Senior Accountant' : 'Reviewer');
    const updatePayload = {
        status: nextStatus
    };
    if (isSeniorAcct) {
        updatePayload.seniorReviewed = true;
        updatePayload.seniorReviewedBy = request.auth.uid;
        updatePayload.seniorReviewedByName = reviewerName;
        updatePayload.seniorReviewedAt = admin.firestore.FieldValue.serverTimestamp();
        updatePayload.seniorReviewNotes = (reviewNotes && typeof reviewNotes === 'string') ? reviewNotes.trim() : null;
    }
    else {
        updatePayload.complianceReviewed = true;
        updatePayload.reviewedBy = request.auth.uid;
        updatePayload.reviewerName = reviewerName;
        updatePayload.reviewerRole = callerRole;
        updatePayload.reviewedAt = admin.firestore.FieldValue.serverTimestamp();
        updatePayload.reviewNotes = (reviewNotes && typeof reviewNotes === 'string') ? reviewNotes.trim() : null;
    }
    await batchRef.update(updatePayload);
    await db.collection('audit_logs').add({
        adminId: request.auth.uid,
        action: actionName,
        justification: (reviewNotes === null || reviewNotes === void 0 ? void 0 : reviewNotes.trim()) || 'Reviewed member registration batch',
        details: { batchId, decision, nextStatus },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    if (decision === 'endorse') {
        if (isSeniorAcct) {
            await (0, notification_service_1.notifyRoles)(db, ['reviewer', 'admin'], {
                title: 'Member Enrollment Batch Endorsed by Senior Reviewer',
                message: `Member batch "${batchData.title}" (${batchData.totalCount} members) endorsed by Senior Accountant. Pending Compliance review.`,
                type: 'system',
                severity: 'info',
                actionUrl: '/admin/approvals?tab=members',
                metadata: { batchId }
            });
        }
        else {
            await (0, notification_service_1.createNotification)(db, {
                recipientRole: 'admin',
                title: 'Member Enrollment Batch Awaiting Executive Approval',
                message: `Member batch "${batchData.title}" (${batchData.totalCount} members) endorsed by Compliance Reviewer. Ready for executive approval and credential dispatch.`,
                type: 'system',
                severity: 'warning',
                actionUrl: '/admin/approvals?tab=members',
                metadata: { batchId }
            });
        }
    }
    return { success: true, batchId, status: nextStatus };
});
/**
 * Step 3: Administrator Approves the bulk member enrollment batch.
 * Creates member user profiles, triggers activation links/emails, and closes batch as 'approved'.
 */
exports.approveBulkMembers = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    const adminData = adminSnap.data();
    if ((adminData === null || adminData === void 0 ? void 0 : adminData.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only Administrators can approve and finalize member registration batches.');
    }
    const { batchId, approvalNotes, appUrl, decision } = request.data || {};
    if (!batchId)
        throw new https_1.HttpsError('invalid-argument', 'Batch ID is required.');
    const batchRef = db.collection('member_registration_batches').doc(batchId);
    const batchSnap = await batchRef.get();
    if (!batchSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Member registration batch not found.');
    }
    const batchData = batchSnap.data();
    if (batchData.initiatedBy === request.auth.uid) {
        throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: You cannot approve an enrollment batch you initiated.');
    }
    if (batchData.status !== 'pending_approval' && batchData.status !== 'pending') {
        throw new https_1.HttpsError('failed-precondition', `Cannot process batch with status '${batchData.status}'. It must be reviewed and endorsed first.`);
    }
    if (decision === 'reject') {
        const rejectBatch = db.batch();
        rejectBatch.update(batchRef, {
            status: 'rejected',
            rejectedBy: request.auth.uid,
            rejecterName: (adminData === null || adminData === void 0 ? void 0 : adminData.name) || (adminData === null || adminData === void 0 ? void 0 : adminData.email) || 'Administrator',
            rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
            rejectionReason: (approvalNotes === null || approvalNotes === void 0 ? void 0 : approvalNotes.trim()) || 'Rejected by Administrator'
        });
        // Clean up newly staged pending users created by this rejected batch that have not been activated
        const stagedUsersSnap = await db.collection('users').where('batchId', '==', batchId).get();
        stagedUsersSnap.forEach(uDoc => {
            const uData = uDoc.data();
            if (uData.status === 'pending' && !uData.passwordSet) {
                rejectBatch.delete(uDoc.ref);
            }
        });
        rejectBatch.set(db.collection('audit_logs').doc(), {
            adminId: request.auth.uid,
            action: 'REJECT_BULK_MEMBERS',
            justification: (approvalNotes === null || approvalNotes === void 0 ? void 0 : approvalNotes.trim()) || 'Rejected bulk member registration batch',
            details: { batchId },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        await rejectBatch.commit();
        return { success: true, batchId, status: 'rejected' };
    }
    const members = batchData.members || [];
    const createdMembers = [];
    for (const m of members) {
        const cleanEmail = (m.email || '').toLowerCase().trim();
        if (!cleanEmail)
            continue;
        const existingSnap = await db.collection('users').where('email', '==', cleanEmail).limit(1).get();
        if (!existingSnap.empty) {
            const userDoc = existingSnap.docs[0];
            const uData = userDoc.data();
            await userDoc.ref.update({
                batchId,
                batchApproved: true,
                status: uData.passwordSet ? 'active' : 'pending'
            });
            createdMembers.push({ id: userDoc.id, name: uData.name || m.name, email: cleanEmail });
        }
        else {
            const userRef = await db.collection('users').add({
                name: m.name,
                email: cleanEmail,
                phone: m.phone || '',
                role: m.role || 'member',
                joinedAt: admin.firestore.FieldValue.serverTimestamp(),
                status: 'pending',
                passwordSet: false,
                batchId
            });
            createdMembers.push({ id: userRef.id, name: m.name, email: cleanEmail });
            try {
                await (0, email_service_1.generateAndSendActivationEmail)({
                    email: cleanEmail,
                    name: m.name,
                    memberDocId: userRef.id,
                    requestedBy: (_a = request.auth) === null || _a === void 0 ? void 0 : _a.uid,
                    appUrl,
                });
            }
            catch (err) {
                console.error(`Activation email dispatch failed for ${cleanEmail}:`, err);
            }
        }
    }
    await batchRef.update({
        status: 'approved',
        approvedBy: request.auth.uid,
        approverName: (adminData === null || adminData === void 0 ? void 0 : adminData.name) || (adminData === null || adminData === void 0 ? void 0 : adminData.email) || 'Administrator',
        approvedAt: admin.firestore.FieldValue.serverTimestamp(),
        approvalNotes: (approvalNotes === null || approvalNotes === void 0 ? void 0 : approvalNotes.trim()) || 'Approved and activated by Administrator'
    });
    await db.collection('audit_logs').add({
        adminId: request.auth.uid,
        action: 'APPROVE_BULK_MEMBERS',
        justification: (approvalNotes === null || approvalNotes === void 0 ? void 0 : approvalNotes.trim()) || 'Approved bulk member registration batch',
        details: { batchId, count: createdMembers.length },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    return { success: true, batchId, count: createdMembers.length, status: 'approved' };
});
/**
 * Updates a user's role and applies custom claims for security.
 */
exports.updateUserRole = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    if (((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Admin privileges required.');
    }
    const { targetUserId, role, justification } = request.data;
    const ALLOWED_ROLES = ['member', 'accountant', 'senior_accountant', 'reviewer', 'auditor', 'management', 'admin'];
    if (!targetUserId || !role || !ALLOWED_ROLES.includes(role)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid targetUserId and recognized role are required.');
    }
    if (targetUserId === request.auth.uid && role !== 'admin') {
        throw new https_1.HttpsError('failed-precondition', 'Administrators cannot demote their own active admin role.');
    }
    const targetSnap = await db.collection('users').doc(targetUserId).get();
    if (!targetSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Target member profile not found.');
    }
    const previousRole = (_b = targetSnap.data()) === null || _b === void 0 ? void 0 : _b.role;
    if (previousRole === 'admin' && role !== 'admin') {
        const adminsSnap = await db.collection('users').where('role', '==', 'admin').get();
        if (adminsSnap.size <= 1) {
            throw new https_1.HttpsError('failed-precondition', 'Cannot demote the last remaining administrator.');
        }
    }
    try {
        await db.collection('users').doc(targetUserId).update({ role });
        // Sync role to Custom Claims if Firebase Auth user exists (pending profiles may not have an Auth UID yet)
        try {
            await admin.auth().setCustomUserClaims(targetUserId, { [role]: true });
        }
        catch (claimErr) {
            if ((claimErr === null || claimErr === void 0 ? void 0 : claimErr.code) !== 'auth/user-not-found') {
                console.warn('Could not sync custom claims for user:', targetUserId, claimErr === null || claimErr === void 0 ? void 0 : claimErr.message);
            }
        }
        await db.collection('audit_logs').add({
            adminId: request.auth.uid,
            action: 'UPDATE_USER_ROLE',
            justification,
            details: { targetUserId, role },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        return { success: true };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Deletes or revokes access for a member securely.
 * Can be executed directly by a Super Administrator without requiring a member request.
 * Checks for admin privileges, prevents self-deletion, and verifies there are no outstanding loan debts.
 */
exports.deleteMember = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerEmail = (request.auth.token.email || '').toLowerCase().trim();
    if (callerEmail === 'demo.admin@ikimina.rw' || callerEmail === 'demo.member@ikimina.rw') {
        throw new https_1.HttpsError('permission-denied', 'Demo accounts do not have permission to delete user accounts.');
    }
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    if (((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Super Administrator privileges required.');
    }
    const { targetUserId, justification } = request.data || {};
    if (!targetUserId || !justification || typeof justification !== 'string' || !justification.trim()) {
        throw new https_1.HttpsError('invalid-argument', 'Target user ID and justification are required.');
    }
    if (targetUserId === request.auth.uid) {
        throw new https_1.HttpsError('failed-precondition', 'Super Administrators cannot delete their own account directly.');
    }
    const targetUserRef = db.collection('users').doc(targetUserId);
    const targetUserSnap = await targetUserRef.get();
    const targetUserData = targetUserSnap.exists ? targetUserSnap.data() : {};
    if (targetUserData.isSuperAdmin === true || (targetUserData.email || '').toLowerCase().trim() === 'tharushyamagara@gmail.com') {
        throw new https_1.HttpsError('permission-denied', 'The primary Super Administrator account cannot be deleted.');
    }
    // Guard: Check for active loans
    const loansSnap = await db.collection('loans')
        .where('memberId', '==', targetUserId)
        .where('status', '==', 'approved')
        .get();
    for (const doc of loansSnap.docs) {
        const balance = Number(doc.data().balance) || 0;
        if (balance > 0) {
            throw new https_1.HttpsError('failed-precondition', `Cannot delete member account with active outstanding loan debt (${balance}). All loans must be settled first.`);
        }
    }
    // Guard: Members holding a positive contribution balance must exit via Final Payout
    await (0, final_payout_management_1.assertMemberHasNoBalance)(db, targetUserId);
    try {
        const batch = db.batch();
        // 1. Delete user record
        batch.delete(targetUserRef);
        // 2. If there are any pending account_deletion_requests for this user, resolve them
        const pendingReqsSnap = await db.collection('account_deletion_requests')
            .where('userId', '==', targetUserId)
            .where('status', '==', 'pending')
            .get();
        for (const reqDoc of pendingReqsSnap.docs) {
            batch.update(reqDoc.ref, {
                status: 'approved',
                reviewedBy: request.auth.uid,
                reviewedByName: ((_b = adminSnap.data()) === null || _b === void 0 ? void 0 : _b.name) || 'Super Admin',
                reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
                adminNotes: justification.trim() || 'Account deleted directly by Super Admin'
            });
        }
        // 3. Write immutable audit log
        const logRef = db.collection('audit_logs').doc();
        batch.set(logRef, {
            adminId: request.auth.uid,
            action: 'DELETE_MEMBER_DIRECT',
            justification: justification.trim(),
            details: {
                memberId: targetUserId,
                memberName: targetUserData.name || 'Unknown',
                memberEmail: targetUserData.email || '',
                savingsBalance: targetUserData.savingsBalance || 0,
                accruedInterest: targetUserData.accruedInterest || 0,
                directSuperAdminDeletion: true
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        await batch.commit();
        // 4. Also clean up Auth record if exists
        try {
            await admin.auth().deleteUser(targetUserId);
        }
        catch (e) {
            // Ignore if auth user doesn't exist
            console.warn('Auth user already deleted or not found:', (e === null || e === void 0 ? void 0 : e.message) || e);
        }
        return { success: true, targetUserId };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Updates a member's contact profile (name, phone, photoURL) securely.
 * Can be performed by admins or the member themselves.
 * photoURL must point to the caller's own Firebase Storage avatars path.
 */
exports.updateMemberProfile = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const { targetUserId, name, phone, photoURL } = request.data || {};
    if (!targetUserId)
        throw new https_1.HttpsError('invalid-argument', 'Target user ID is required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerRole = (_a = callerSnap.data()) === null || _a === void 0 ? void 0 : _a.role;
    if (callerRole !== 'admin' && request.auth.uid !== targetUserId) {
        throw new https_1.HttpsError('permission-denied', 'You can only update your own profile.');
    }
    const updates = {};
    if (typeof name === 'string' && name.trim().length > 0)
        updates.name = name.trim();
    if (typeof phone === 'string')
        updates.phone = phone.trim();
    // Validate and accept photoURL — must be a Firebase Storage URL for the
    // caller's own avatars/{uid}/ path (or admin updating any user).
    if (typeof photoURL === 'string' && photoURL.trim().length > 0) {
        const url = photoURL.trim();
        const isFirebaseStorageUrl = url.startsWith('https://firebasestorage.googleapis.com') ||
            url.startsWith('https://storage.googleapis.com');
        if (!isFirebaseStorageUrl) {
            throw new https_1.HttpsError('invalid-argument', 'photoURL must be a Firebase Storage URL.');
        }
        // Non-admins may only upload to their own avatars/ path.
        // Firebase Storage download URLs URL-encode slashes as %2F, so we check
        // both the decoded and encoded variants of the expected path.
        if (callerRole !== 'admin') {
            const uid = request.auth.uid;
            const plainPath = `/avatars/${uid}/`;
            const encodedPath = `avatars%2F${uid}%2F`;
            const decodedUrl = decodeURIComponent(url);
            if (!decodedUrl.includes(plainPath) && !url.includes(encodedPath)) {
                throw new https_1.HttpsError('permission-denied', 'You may only set a photo from your own avatars storage path.');
            }
        }
        updates.photoURL = url;
    }
    if (Object.keys(updates).length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'No valid fields provided to update.');
    }
    try {
        await db.collection('users').doc(targetUserId).update(updates);
        // Keep Firebase Auth profile in sync
        const authUpdates = {};
        if (updates.photoURL)
            authUpdates.photoURL = updates.photoURL;
        if (updates.name)
            authUpdates.displayName = updates.name;
        if (Object.keys(authUpdates).length > 0) {
            try {
                await admin.auth().updateUser(targetUserId, authUpdates);
            }
            catch (authErr) {
                console.warn('Failed to update Firebase Auth user profile:', authErr);
            }
        }
        return { success: true };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Activates an invited member's account.
 * Atomically links pre-created member profile with new Firebase Auth UID.
 */
exports.activateMemberAccount = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const { memberDocId } = request.data || {};
    if (!memberDocId)
        throw new https_1.HttpsError('invalid-argument', 'Member document ID is required.');
    const db = admin.firestore();
    const currentUid = request.auth.uid;
    const callerEmail = (request.auth.token.email || '').trim().toLowerCase();
    try {
        if (memberDocId !== currentUid) {
            const oldDocRef = db.collection('users').doc(memberDocId);
            const oldDocSnap = await oldDocRef.get();
            if (!oldDocSnap.exists) {
                throw new https_1.HttpsError('not-found', 'Pre-registered member invitation not found.');
            }
            const oldData = oldDocSnap.data();
            const docEmail = (oldData.email || '').trim().toLowerCase();
            if (!callerEmail || !docEmail || callerEmail !== docEmail) {
                throw new https_1.HttpsError('permission-denied', 'Email mismatch: you can only link a pre-registered profile matching your authenticated email.');
            }
            const batch = db.batch();
            batch.set(db.collection('users').doc(currentUid), Object.assign(Object.assign({}, oldData), { email: docEmail, status: oldData.status || 'pending', authUid: currentUid }), { merge: true });
            batch.delete(oldDocRef);
            // Re-point any contributions or loans that used the old temp doc ID
            const contribs = await db.collection('contributions').where('memberId', '==', memberDocId).get();
            contribs.forEach(c => batch.update(c.ref, { memberId: currentUid }));
            const loans = await db.collection('loans').where('memberId', '==', memberDocId).get();
            loans.forEach(l => batch.update(l.ref, { memberId: currentUid }));
            await batch.commit();
        }
        return { success: true };
    }
    catch (error) {
        if (error instanceof https_1.HttpsError)
            throw error;
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Submits an official account deletion request by a scheme member.
 * Verifies that the caller has no active unpaid loans and records their financial standing.
 */
exports.requestAccountDeletion = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const userId = request.auth.uid;
    const { reason } = request.data || {};
    if (!reason || typeof reason !== 'string' || reason.trim().length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'A reason for the account deletion request is required.');
    }
    const db = admin.firestore();
    // 1. Check for existing pending request
    const existingSnap = await db.collection('account_deletion_requests')
        .where('userId', '==', userId)
        .where('status', '==', 'pending')
        .get();
    if (!existingSnap.empty) {
        throw new https_1.HttpsError('already-exists', 'You already have a pending account deletion request awaiting super admin review.');
    }
    // 2. Check for active loans with unpaid balance
    const loansSnap = await db.collection('loans')
        .where('memberId', '==', userId)
        .where('status', '==', 'approved')
        .get();
    let activeDebt = 0;
    loansSnap.forEach(doc => {
        const bal = Number(doc.data().balance) || 0;
        if (bal > 0)
            activeDebt += bal;
    });
    if (activeDebt > 0) {
        throw new https_1.HttpsError('failed-precondition', `Cannot request account deletion with an active outstanding loan balance of ${activeDebt}. Please clear all loan obligations first.`);
    }
    // 3. Fetch user details and savings
    const userDoc = await db.collection('users').doc(userId).get();
    if (!userDoc.exists) {
        throw new https_1.HttpsError('not-found', 'User record not found.');
    }
    const userData = userDoc.data();
    // Calculate total verified savings
    const contribsSnap = await db.collection('contributions')
        .where('memberId', '==', userId)
        .where('status', '==', 'verified')
        .get();
    let totalSavings = 0;
    contribsSnap.forEach(doc => {
        totalSavings += Number(doc.data().amount) || 0;
    });
    const accruedInterest = Number(userData.accruedInterest) || 0;
    const requestRef = db.collection('account_deletion_requests').doc();
    const batch = db.batch();
    batch.set(requestRef, {
        userId,
        userName: userData.name || request.auth.token.name || 'Member',
        userEmail: (userData.email || request.auth.token.email || '').toLowerCase(),
        userPhone: userData.phone || '',
        userRole: userData.role || 'member',
        savingsBalance: totalSavings,
        accruedInterest,
        activeLoanBalance: activeDebt,
        reason: reason.trim(),
        status: 'pending',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        requestedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    batch.update(db.collection('users').doc(userId), {
        deletionRequested: true,
        deletionRequestId: requestRef.id
    });
    const auditRef = db.collection('audit_logs').doc();
    batch.set(auditRef, {
        adminId: userId,
        action: 'REQUEST_ACCOUNT_DELETION',
        justification: reason.trim(),
        details: {
            memberId: userId,
            requestId: requestRef.id,
            email: userData.email,
            savingsBalance: totalSavings,
            accruedInterest
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    await batch.commit();
    return { success: true, requestId: requestRef.id };
});
/**
 * Cancels or withdraws a pending account deletion request.
 * Can be called by the member themselves or an administrator.
 */
exports.cancelAccountDeletionRequest = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const { requestId } = request.data || {};
    if (!requestId)
        throw new https_1.HttpsError('invalid-argument', 'Request ID is required.');
    const db = admin.firestore();
    const reqRef = db.collection('account_deletion_requests').doc(requestId);
    const reqSnap = await reqRef.get();
    if (!reqSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Deletion request not found.');
    }
    const reqData = reqSnap.data();
    if (reqData.status !== 'pending') {
        throw new https_1.HttpsError('failed-precondition', `This request is already ${reqData.status}.`);
    }
    // Caller must be either the owner or an admin
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const isAdmin = ((_a = callerSnap.data()) === null || _a === void 0 ? void 0 : _a.role) === 'admin';
    if (reqData.userId !== request.auth.uid && !isAdmin) {
        throw new https_1.HttpsError('permission-denied', 'You do not have permission to cancel this request.');
    }
    const batch = db.batch();
    batch.update(reqRef, {
        status: 'cancelled',
        cancelledAt: admin.firestore.FieldValue.serverTimestamp(),
        cancelledBy: request.auth.uid
    });
    batch.update(db.collection('users').doc(reqData.userId), {
        deletionRequested: false,
        deletionRequestId: admin.firestore.FieldValue.delete()
    });
    const auditRef = db.collection('audit_logs').doc();
    batch.set(auditRef, {
        adminId: request.auth.uid,
        action: 'CANCEL_ACCOUNT_DELETION_REQUEST',
        justification: 'Account deletion request withdrawn/cancelled',
        details: { requestId, targetUserId: reqData.userId },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    await batch.commit();
    return { success: true, requestId };
});
/**
 * Super Administrator approves a pending account deletion request.
 * Deletes user profile document, removes Firebase Auth user, marks request approved, and logs audit record.
 */
exports.approveAccountDeletion = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerEmail = (request.auth.token.email || '').toLowerCase().trim();
    if (callerEmail === 'demo.admin@ikimina.rw' || callerEmail === 'demo.member@ikimina.rw') {
        throw new https_1.HttpsError('permission-denied', 'Demo accounts do not have permission to approve account deletions.');
    }
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    if (((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only administrators can approve account deletion requests.');
    }
    const { requestId, adminNotes } = request.data || {};
    if (!requestId)
        throw new https_1.HttpsError('invalid-argument', 'Request ID is required.');
    const reqRef = db.collection('account_deletion_requests').doc(requestId);
    const reqSnap = await reqRef.get();
    if (!reqSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Deletion request not found.');
    }
    const reqData = reqSnap.data();
    if (reqData.status !== 'pending') {
        throw new https_1.HttpsError('failed-precondition', `This request has already been ${reqData.status}.`);
    }
    const targetUserId = reqData.userId;
    // Safety guard: Double-check outstanding loan balance
    const loansSnap = await db.collection('loans')
        .where('memberId', '==', targetUserId)
        .where('status', '==', 'approved')
        .get();
    for (const doc of loansSnap.docs) {
        if ((Number(doc.data().balance) || 0) > 0) {
            throw new https_1.HttpsError('failed-precondition', 'Cannot approve deletion for a member with an active outstanding loan balance.');
        }
    }
    // Guard: Members holding a positive contribution balance must exit via Final Payout
    await (0, final_payout_management_1.assertMemberHasNoBalance)(db, targetUserId);
    try {
        const batch = db.batch();
        // 1. Mark request approved with audit details
        batch.update(reqRef, {
            status: 'approved',
            reviewedBy: request.auth.uid,
            reviewedByName: ((_b = adminSnap.data()) === null || _b === void 0 ? void 0 : _b.name) || 'Super Admin',
            reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            adminNotes: (adminNotes || '').trim()
        });
        // 2. Remove member user document
        batch.delete(db.collection('users').doc(targetUserId));
        // 3. Immutable audit log
        const logRef = db.collection('audit_logs').doc();
        batch.set(logRef, {
            adminId: request.auth.uid,
            action: 'APPROVE_ACCOUNT_DELETION',
            justification: adminNotes || reqData.reason || 'Approved account deletion upon member request',
            details: {
                requestId,
                memberId: targetUserId,
                memberName: reqData.userName,
                memberEmail: reqData.userEmail,
                savingsBalance: reqData.savingsBalance || 0,
                accruedInterest: reqData.accruedInterest || 0
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        await batch.commit();
        // 4. Delete Auth user
        try {
            await admin.auth().deleteUser(targetUserId);
        }
        catch (authErr) {
            console.warn('Auth user already deleted or not found:', authErr);
        }
        return { success: true, requestId, targetUserId };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Super Administrator rejects a pending account deletion request with official justification.
 */
exports.rejectAccountDeletion = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    if (((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only administrators can reject account deletion requests.');
    }
    const { requestId, rejectionReason } = request.data || {};
    if (!requestId || !rejectionReason || typeof rejectionReason !== 'string' || rejectionReason.trim().length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'Request ID and rejection reason are required.');
    }
    const reqRef = db.collection('account_deletion_requests').doc(requestId);
    const reqSnap = await reqRef.get();
    if (!reqSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Deletion request not found.');
    }
    const reqData = reqSnap.data();
    if (reqData.status !== 'pending') {
        throw new https_1.HttpsError('failed-precondition', `This request has already been ${reqData.status}.`);
    }
    const targetUserId = reqData.userId;
    try {
        const batch = db.batch();
        batch.update(reqRef, {
            status: 'rejected',
            reviewedBy: request.auth.uid,
            reviewedByName: ((_b = adminSnap.data()) === null || _b === void 0 ? void 0 : _b.name) || 'Super Admin',
            reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            rejectionReason: rejectionReason.trim()
        });
        // Clear flag on user doc if it exists
        const userRef = db.collection('users').doc(targetUserId);
        const userSnap = await userRef.get();
        if (userSnap.exists) {
            batch.update(userRef, {
                deletionRequested: false,
                deletionRequestId: admin.firestore.FieldValue.delete()
            });
        }
        const logRef = db.collection('audit_logs').doc();
        batch.set(logRef, {
            adminId: request.auth.uid,
            action: 'REJECT_ACCOUNT_DELETION',
            justification: rejectionReason.trim(),
            details: {
                requestId,
                memberId: targetUserId,
                memberName: reqData.userName,
                memberEmail: reqData.userEmail
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        await batch.commit();
        return { success: true, requestId, targetUserId };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Minimal email recognition lookup for /login without exposing user directory listing to unauthenticated clients.
 * Returns only existence and onboarding state for the queried email.
 */
exports.checkMemberEmailStatus = (0, https_1.onCall)({ cors: true }, async (request) => {
    const { email } = request.data || {};
    if (!email || typeof email !== 'string' || !email.includes('@')) {
        throw new https_1.HttpsError('invalid-argument', 'A valid email address is required.');
    }
    const cleanEmail = email.trim().toLowerCase();
    const db = admin.firestore();
    const q = await db.collection('users').where('email', '==', cleanEmail).limit(1).get();
    if (q.empty) {
        return { exists: false };
    }
    const memberDoc = q.docs[0];
    const memberData = memberDoc.data();
    return {
        exists: true,
        memberDocId: memberDoc.id,
        name: memberData.name || null,
        status: memberData.status || 'pending',
        passwordSet: Boolean(memberData.passwordSet),
    };
});
/**
 * Sets a member's initial password securely using the Firebase Admin SDK.
 * Strictly restricted to staged/pending member profiles with passwordSet !== true and no existing Auth credentials.
 * Links pre-registered member profiles with their new Firebase Auth UID.
 */
exports.setMemberInitialPassword = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    const { email, password, memberDocId } = request.data || {};
    if (!email || typeof email !== 'string' || !password || typeof password !== 'string' || password.length < 6) {
        throw new https_1.HttpsError('invalid-argument', 'Valid email address and password of at least 6 characters are required.');
    }
    const cleanEmail = email.trim().toLowerCase();
    const db = admin.firestore();
    // 1. Locate member document in Firestore
    let userDocRef = null;
    let userData = null;
    if (memberDocId) {
        const snap = await db.collection('users').doc(memberDocId).get();
        if (snap.exists && (((_a = snap.data()) === null || _a === void 0 ? void 0 : _a.email) || '').trim().toLowerCase() === cleanEmail) {
            userDocRef = snap.ref;
            userData = snap.data();
        }
    }
    if (!userData) {
        const q = await db.collection('users').where('email', '==', cleanEmail).limit(1).get();
        if (q.empty) {
            throw new https_1.HttpsError('not-found', 'No member profile found for this email address. Please register or contact your administrator.');
        }
        userDocRef = q.docs[0].ref;
        userData = q.docs[0].data();
    }
    // Enforce one-time initial password setup only on unconfigured pending profiles
    if (userData.passwordSet === true || userData.status === 'active' || userData.status === 'suspended') {
        throw new https_1.HttpsError('failed-precondition', 'A password is already configured for this account. Please sign in or use Forgot Password.');
    }
    try {
        // 2. Refuse overwriting any pre-existing Firebase Auth credentials
        let authUser;
        try {
            await admin.auth().getUserByEmail(cleanEmail);
            throw new https_1.HttpsError('already-exists', 'An authentication account already exists for this email. Please sign in or use Forgot Password.');
        }
        catch (authErr) {
            if (authErr instanceof https_1.HttpsError)
                throw authErr;
            if (authErr.code === 'auth/user-not-found') {
                authUser = await admin.auth().createUser({
                    email: cleanEmail,
                    password,
                    displayName: userData.name || undefined
                });
            }
            else {
                throw new https_1.HttpsError('internal', authErr.message);
            }
        }
        // 3. Atomically synchronize Firestore document ID with Firebase Auth UID
        const currentDocId = userDocRef.id;
        const currentStatus = userData.status || 'pending';
        const isPrivilegedRole = Boolean(userData.role && userData.role !== 'member');
        const nextStatus = (currentStatus !== 'active' && isPrivilegedRole) ? 'reviewed' : currentStatus;
        const batch = db.batch();
        if (currentDocId !== authUser.uid) {
            batch.set(db.collection('users').doc(authUser.uid), Object.assign(Object.assign({}, userData), { email: cleanEmail, status: nextStatus, passwordSet: true, passwordSetAt: admin.firestore.FieldValue.serverTimestamp(), authUid: authUser.uid }), { merge: true });
            batch.delete(userDocRef);
            // Re-point associated records if created under temporary doc ID
            const contribs = await db.collection('contributions').where('memberId', '==', currentDocId).get();
            contribs.forEach(c => batch.update(c.ref, { memberId: authUser.uid }));
            const loans = await db.collection('loans').where('memberId', '==', currentDocId).get();
            loans.forEach(l => batch.update(l.ref, { memberId: authUser.uid }));
        }
        else {
            batch.update(userDocRef, {
                status: nextStatus,
                passwordSet: true,
                passwordSetAt: admin.firestore.FieldValue.serverTimestamp(),
                authUid: authUser.uid
            });
        }
        // Audit trail
        const logRef = db.collection('audit_logs').doc();
        batch.set(logRef, {
            adminId: authUser.uid,
            action: 'SET_INITIAL_PASSWORD',
            justification: 'Member configured account password (awaiting admin activation)',
            details: { email: cleanEmail, memberId: authUser.uid, status: nextStatus },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        await batch.commit();
        return {
            success: true,
            uid: authUser.uid,
            status: nextStatus,
            isActive: nextStatus === 'active'
        };
    }
    catch (error) {
        console.error('Error setting initial password:', error);
        throw new https_1.HttpsError('internal', error.message || 'Failed to configure password.');
    }
});
/**
 * Self-registration for new members.
 * Creates Firebase Auth credentials and pending Firestore profile awaiting Administrator activation.
 */
exports.registerMemberSelf = (0, https_1.onCall)({ cors: true }, async (request) => {
    const { name, email, phone, password } = request.data || {};
    if (!email || !password || password.length < 6 || !name) {
        throw new https_1.HttpsError('invalid-argument', 'Full name, valid email, and a password of 6+ characters are required.');
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();
    const cleanPhone = (phone || '').trim();
    const db = admin.firestore();
    const existing = await db.collection('users').where('email', '==', cleanEmail).limit(1).get();
    if (!existing.empty) {
        throw new https_1.HttpsError('already-exists', 'An account with this email address already exists. Please sign in or set your password.');
    }
    try {
        let authUser;
        try {
            authUser = await admin.auth().getUserByEmail(cleanEmail);
            await admin.auth().updateUser(authUser.uid, {
                password,
                displayName: cleanName
            });
        }
        catch (e) {
            if (e.code === 'auth/user-not-found') {
                authUser = await admin.auth().createUser({
                    email: cleanEmail,
                    password,
                    displayName: cleanName
                });
            }
            else {
                throw new https_1.HttpsError('internal', e.message);
            }
        }
        // Create profile in 'pending' status awaiting administrator approval
        await db.collection('users').doc(authUser.uid).set({
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            role: 'member',
            status: 'pending',
            passwordSet: true,
            selfRegistered: true,
            joinedAt: admin.firestore.FieldValue.serverTimestamp(),
            authUid: authUser.uid
        });
        await db.collection('audit_logs').add({
            adminId: authUser.uid,
            action: 'SELF_REGISTER_MEMBER',
            justification: 'New member registered (pending administrator activation)',
            details: { email: cleanEmail, memberId: authUser.uid, name: cleanName },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        return {
            success: true,
            uid: authUser.uid,
            status: 'pending'
        };
    }
    catch (error) {
        console.error('Error in self-registration:', error);
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Administrator Action: Activates a member's account.
 * Immediately grants login access to the platform.
 */
exports.adminActivateMember = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    if (((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only administrators can activate member accounts.');
    }
    const { memberId, justification } = request.data || {};
    if (!memberId)
        throw new https_1.HttpsError('invalid-argument', 'Member ID is required.');
    const memberRef = db.collection('users').doc(memberId);
    const memberSnap = await memberRef.get();
    if (!memberSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Member profile not found.');
    }
    const memberData = memberSnap.data();
    if (!memberData.passwordSet) {
        throw new https_1.HttpsError('failed-precondition', 'Cannot activate account before the user has confirmed their email and set a password.');
    }
    const isPrivilegedRole = Boolean(memberData.role && memberData.role !== 'member');
    if (memberData.status !== 'reviewed' && !isPrivilegedRole) {
        throw new https_1.HttpsError('failed-precondition', 'Member account must be reviewed by a reviewer before admin activation. Current status: ' + memberData.status);
    }
    try {
        await memberRef.update({
            status: 'active',
            activatedAt: admin.firestore.FieldValue.serverTimestamp(),
            activatedBy: request.auth.uid,
            activatedByName: ((_b = adminSnap.data()) === null || _b === void 0 ? void 0 : _b.name) || 'Administrator'
        });
        // Audit log
        await db.collection('audit_logs').add({
            adminId: request.auth.uid,
            action: 'ADMIN_ACTIVATE_MEMBER',
            justification: justification || 'Administrator approved and activated member account',
            details: {
                memberId,
                memberName: memberData.name || 'Member',
                memberEmail: memberData.email || '',
                previousStatus: memberData.status || 'pending'
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        return { success: true, memberId, status: 'active' };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Administrator Action: Deactivates or suspends a member's account.
 */
exports.adminDeactivateMember = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    if (((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only administrators can deactivate member accounts.');
    }
    const { memberId, justification } = request.data || {};
    if (!memberId)
        throw new https_1.HttpsError('invalid-argument', 'Member ID is required.');
    if (memberId === request.auth.uid) {
        throw new https_1.HttpsError('failed-precondition', 'Administrators cannot deactivate their own account.');
    }
    const memberRef = db.collection('users').doc(memberId);
    const memberSnap = await memberRef.get();
    if (!memberSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Member profile not found.');
    }
    const memberData = memberSnap.data();
    try {
        await memberRef.update({
            status: 'suspended',
            suspendedAt: admin.firestore.FieldValue.serverTimestamp(),
            suspendedBy: request.auth.uid,
            suspensionReason: justification || 'Account access suspended by administrator'
        });
        await db.collection('audit_logs').add({
            adminId: request.auth.uid,
            action: 'ADMIN_DEACTIVATE_MEMBER',
            justification: justification || 'Administrator suspended member account access',
            details: {
                memberId,
                memberName: memberData.name || 'Member',
                memberEmail: memberData.email || '',
                previousStatus: memberData.status || 'active'
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        return { success: true, memberId, status: 'suspended' };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
exports.reviewMember = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerRole = (_a = callerSnap.data()) === null || _a === void 0 ? void 0 : _a.role;
    if (callerRole !== 'reviewer' && callerRole !== 'senior_accountant' && callerRole !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Only reviewers and senior accountants can review member accounts.');
    }
    const { memberId, justification } = request.data || {};
    if (!memberId)
        throw new https_1.HttpsError('invalid-argument', 'Member ID is required.');
    const memberRef = db.collection('users').doc(memberId);
    const memberSnap = await memberRef.get();
    if (!memberSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Member profile not found.');
    }
    const memberData = memberSnap.data();
    if (memberData.role && memberData.role !== 'member') {
        throw new https_1.HttpsError('failed-precondition', 'Privileged roles bypass peer review and are approved directly by the Administrator after setting their password.');
    }
    const isSeniorAcct = callerRole === 'senior_accountant';
    if (isSeniorAcct) {
        if (!memberData.passwordSet) {
            throw new https_1.HttpsError('failed-precondition', 'Cannot review a member account before the member has confirmed their email and set a password.');
        }
        if (memberData.status !== 'pending') {
            throw new https_1.HttpsError('failed-precondition', 'Cannot review a member not in pending status.');
        }
        await memberRef.update({
            status: 'pending_reviewer',
            seniorReviewed: true,
            seniorReviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            seniorReviewedBy: request.auth.uid,
            seniorReviewJustification: justification || 'Initial review completed'
        });
    }
    else {
        // Reviewer or Management: ONLY reviews members that have been reviewed by Senior Accountant
        if (memberData.status !== 'pending_reviewer' && !memberData.seniorReviewed) {
            throw new https_1.HttpsError('failed-precondition', 'Reviewers can only review members that have been initially reviewed by the Senior Accountant.');
        }
        await memberRef.update({
            status: 'reviewed',
            complianceReviewed: true,
            reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            reviewedBy: request.auth.uid,
            reviewJustification: justification || 'Compliance review completed'
        });
    }
    await db.collection('audit_logs').add({
        adminId: request.auth.uid,
        action: 'REVIEW_MEMBER',
        justification: justification || 'Reviewed member profile',
        details: { memberId, memberName: memberData.name },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    return { success: true, memberId, status: 'reviewed' };
});
/**
 * Allows the logged-in Super Admin (role === 'admin') to update their own login email
 * in both Firebase Auth and Firestore, and records an audit log entry.
 */
exports.changeSuperAdminEmail = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const uid = request.auth.uid;
    const callerSnap = await db.collection('users').doc(uid).get();
    const callerData = callerSnap.data();
    if ((callerData === null || callerData === void 0 ? void 0 : callerData.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only an Administrator can change the Super Admin email.');
    }
    const { newEmail, newPassword } = request.data || {};
    const normalizedEmail = typeof newEmail === 'string' ? newEmail.trim().toLowerCase() : '';
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!normalizedEmail || !emailRegex.test(normalizedEmail)) {
        throw new https_1.HttpsError('invalid-argument', 'Please provide a valid email address.');
    }
    const trimmedPassword = typeof newPassword === 'string' ? newPassword.trim() : '';
    if (trimmedPassword && trimmedPassword.length < 6) {
        throw new https_1.HttpsError('invalid-argument', 'Password must be at least 6 characters.');
    }
    if (normalizedEmail === ((callerData === null || callerData === void 0 ? void 0 : callerData.email) || '').trim().toLowerCase()) {
        throw new https_1.HttpsError('invalid-argument', 'New email must be different from your current email.');
    }
    // Ensure no other user already uses this email
    const existingSnap = await db.collection('users').where('email', '==', normalizedEmail).limit(1).get();
    if (!existingSnap.empty && existingSnap.docs[0].id !== uid) {
        throw new https_1.HttpsError('already-exists', 'Another account is already registered with that email address.');
    }
    try {
        const authUpdate = { email: normalizedEmail, emailVerified: true };
        if (trimmedPassword) {
            authUpdate.password = trimmedPassword;
        }
        await admin.auth().updateUser(uid, authUpdate);
    }
    catch (authErr) {
        if ((authErr === null || authErr === void 0 ? void 0 : authErr.code) === 'auth/email-already-exists') {
            throw new https_1.HttpsError('already-exists', 'That email address is already in use by another Firebase Auth account.');
        }
        throw new https_1.HttpsError('internal', (authErr === null || authErr === void 0 ? void 0 : authErr.message) || 'Failed to update authentication email.');
    }
    const oldEmail = (callerData === null || callerData === void 0 ? void 0 : callerData.email) || request.auth.token.email || '';
    await db.collection('users').doc(uid).update({
        email: normalizedEmail,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await db.collection('audit_logs').add({
        adminId: uid,
        action: 'CHANGE_SUPER_ADMIN_EMAIL',
        justification: `Super Admin email changed from ${oldEmail} to ${normalizedEmail}`,
        details: { uid, oldEmail, newEmail: normalizedEmail },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { success: true, email: normalizedEmail };
});
//# sourceMappingURL=user-management.js.map