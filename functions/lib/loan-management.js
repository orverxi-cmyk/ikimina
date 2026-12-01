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
exports.confirmLoanDetails = exports.initiateBulkLoans = exports.reviewLoan = exports.rejectLoan = exports.verifyRepayment = exports.rejectRepayment = exports.reviewRepayment = exports.recordRepayment = exports.approveLoan = exports.withdrawLoanApplication = exports.requestLoan = exports.getGroupLiquidityMetrics = void 0;
exports.getInstitutionalLendingPool = getInstitutionalLendingPool;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const loan_schedules_1 = require("./loan-schedules");
const notification_service_1 = require("./notification-service");
const financial_management_1 = require("./financial-management");
/**
 * Calculates authoritative institutional liquidity and lending pool metrics.
 * Gross Capital = Verified Member Savings + Total Realized Loan Interest
 * Net Total Assets = Math.max(0, Gross Capital - Approved Operating Expenses)
 * Max Lending Pool = Math.round((Net Total Assets * maxLendingPoolPercentage) / 100)
 * Current Active Loans = Sum of balance of all loans where status === 'approved' && balance > 0
 * Available Lending Pool = Math.max(0, Max Lending Pool - Current Active Loans)
 */
async function getInstitutionalLendingPool(db) {
    const settingsSnap = await db.collection('settings').doc('financials').get();
    const settings = settingsSnap.data() || {};
    const maxLendingPoolPercentage = Number(settings.maxLendingPoolPercentage) || 90;
    const currency = settings.currency || 'RWF';
    // 1. Total verified savings & paid-out exited savings (to avoid double-deducting exited savings)
    const contribsSnap = await db.collection('contributions').where('status', 'in', ['verified', 'paid_out']).get();
    let totalVerifiedSavings = 0;
    let totalPaidOutSavings = 0;
    contribsSnap.forEach(d => {
        const c = d.data();
        const amt = Number(c.amount) || 0;
        if (c.status === 'verified') {
            totalVerifiedSavings += amt;
        }
        else if (c.status === 'paid_out') {
            totalPaidOutSavings += amt;
        }
    });
    // 2. Total loan interests & Active loan balance
    const loansSnap = await db.collection('loans').get();
    let totalLoanInterests = 0;
    let currentActiveLoanBalance = 0;
    loansSnap.forEach(d => {
        const l = d.data();
        if (l.status === 'approved' || l.status === 'completed' || l.status === 'active') {
            totalLoanInterests += Number(l.interestAmount) || 0;
        }
        if (l.status === 'approved' && (Number(l.balance) || 0) > 0) {
            currentActiveLoanBalance += Number(l.balance) || 0;
        }
    });
    // 3. Approved & settled operating expenses
    const expensesSnap = await db.collection('expenses').where('status', 'in', ['approved', 'settled']).get();
    let totalApprovedExpenses = 0;
    expensesSnap.forEach(d => {
        totalApprovedExpenses += Number(d.data().amount) || 0;
    });
    // 4. Interest distributions & Member payoffs
    const distributionsSnap = await db.collection('interest_distributions').get();
    let totalInterestDistributed = 0;
    distributionsSnap.forEach(d => {
        const data = d.data();
        totalInterestDistributed += Number(data.amountDistributed || data.totalInterestToDistribute || data.amount) || 0;
    });
    const payoutsSnap = await db.collection('final_payouts').where('status', '==', 'approved').get();
    let totalPayoffAmount = 0;
    payoutsSnap.forEach(d => {
        const p = d.data();
        totalPayoffAmount += Number(p.totalPayout || p.amount) || 0;
    });
    // 5. Net Total Assets (Cash payouts excluded; capitalized interest in savings + retained undistributed profit; avoids double-deducting paid_out savings)
    const netProfitAfterExpenses = Math.max(0, totalLoanInterests - totalApprovedExpenses);
    const undistributedYield = Math.max(0, netProfitAfterExpenses - totalInterestDistributed);
    const grossCapital = totalVerifiedSavings + totalLoanInterests;
    const netTotalAssets = Math.max(0, (totalVerifiedSavings + totalPaidOutSavings) + undistributedYield - totalPayoffAmount);
    // 6. Max Lending Pool & Available Capacity
    const maxLendingPool = Math.round((netTotalAssets * maxLendingPoolPercentage) / 100);
    const availableLendingPool = Math.max(0, maxLendingPool - currentActiveLoanBalance);
    return {
        totalVerifiedSavings,
        totalLoanInterests,
        totalApprovedExpenses,
        grossCapital,
        netTotalAssets,
        maxLendingPoolPercentage,
        maxLendingPool,
        currentActiveLoanBalance,
        availableLendingPool,
        currency
    };
}
/**
 * Callable function to fetch real-time authoritative institutional lending pool capacity.
 */
exports.getGroupLiquidityMetrics = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    return await getInstitutionalLendingPool(db);
});
/**
 * Submits a member loan application.
 * Server authoritatively validates:
 * 1. Member authentication
 * 2. Positive amount
 * 3. Settings constraints: minLoanAmount
 * 4. Institutional Lending Pool ceiling (% of Total Assets) & Liquidity guardrail
 * 5. Member verified savings & maxLoanPercentage borrowing limit (with exception justification)
 * 6. No existing active or pending loans
 */
exports.requestLoan = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b, _c, _d, _e;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const memberId = request.auth.uid;
    const { amount, description, durationMonths = 12, isTopUp = false, parentLoanId, managementApprovalUrl, managementApprovalFileName, managementApprovalNotes } = request.data || {};
    const loanAmount = Number(amount);
    if (!loanAmount || loanAmount <= 0) {
        throw new https_1.HttpsError('invalid-argument', 'A valid loan amount greater than 0 is required.');
    }
    // 1. Fetch system settings & borrower exit lock
    const userSnap = await db.collection('users').doc(memberId).get();
    if ((_a = userSnap.data()) === null || _a === void 0 ? void 0 : _a.finalPayoutPending) {
        throw new https_1.HttpsError('failed-precondition', 'Cannot request a loan while a final exit payout is pending for your account.');
    }
    const settingsSnap = await db.collection('settings').doc('financials').get();
    const settings = settingsSnap.data() || {};
    const minLoanAmount = Number(settings.minLoanAmount) || 5000;
    const maxLoanAmount = Number(settings.maxLoanAmount) || 0;
    const maxLoanPercentage = Number(settings.maxLoanPercentage) || 200;
    const maxRepaymentPeriod = Number(settings.maxRepaymentPeriod) || 12;
    const requestedDurationMonths = Number(durationMonths) || 12;
    if (requestedDurationMonths < 1) {
        throw new https_1.HttpsError('invalid-argument', 'Loan repayment period must be at least 1 month.');
    }
    const exceedsRepaymentPeriod = requestedDurationMonths > maxRepaymentPeriod;
    if (loanAmount < minLoanAmount) {
        throw new https_1.HttpsError('failed-precondition', `Loan amount must be at least ${minLoanAmount}.`);
    }
    if (maxLoanAmount > 0 && loanAmount > maxLoanAmount) {
        throw new https_1.HttpsError('failed-precondition', `Requested loan of ${loanAmount.toLocaleString()} ${settings.currency || 'RWF'} exceeds the maximum single-loan policy cap of ${maxLoanAmount.toLocaleString()} ${settings.currency || 'RWF'}.`);
    }
    // 2. Authoritative Institutional Liquidity & Lending Pool Ceiling Check
    const pool = await getInstitutionalLendingPool(db);
    if (pool.availableLendingPool < minLoanAmount) {
        throw new https_1.HttpsError('failed-precondition', `No funds available to loan from. The available lending pool (${pool.availableLendingPool.toLocaleString()} ${pool.currency}) is below the minimum loan threshold of ${minLoanAmount.toLocaleString()} ${pool.currency}. Applications are temporarily suspended.`);
    }
    if (loanAmount > pool.availableLendingPool) {
        throw new https_1.HttpsError('failed-precondition', `Insufficient available liquidity: Requested loan of ${loanAmount.toLocaleString()} ${pool.currency} exceeds the cooperative's available lending pool of ${pool.availableLendingPool.toLocaleString()} ${pool.currency}. A member cannot borrow above the lending pool value.`);
    }
    let availableRepaidPrincipal = 0;
    // 2. Validate top-up constraints if applying for a top-up
    if (isTopUp) {
        if (!parentLoanId) {
            throw new https_1.HttpsError('invalid-argument', 'Parent active loan ID is required for a loan top-up.');
        }
        const parentLoanRef = db.collection('loans').doc(parentLoanId);
        const parentLoanSnap = await parentLoanRef.get();
        if (!parentLoanSnap.exists) {
            throw new https_1.HttpsError('not-found', 'Parent loan record not found.');
        }
        const parentLoanData = parentLoanSnap.data();
        if (parentLoanData.memberId !== memberId) {
            throw new https_1.HttpsError('permission-denied', 'You can only top up your own active loan.');
        }
        if (parentLoanData.status !== 'approved' || (Number(parentLoanData.balance) || 0) <= 0) {
            throw new https_1.HttpsError('failed-precondition', 'Parent loan must be an active approved loan with an outstanding balance.');
        }
        // Compute verified repayments towards parent loan
        const repaysSnap = await db.collection('repayments')
            .where('loanId', '==', parentLoanId)
            .where('status', '==', 'verified')
            .get();
        let totalVerifiedRepayments = 0;
        repaysSnap.forEach(d => {
            totalVerifiedRepayments += Number(d.data().amount) || 0;
        });
        // Subtract any prior pending/approved top-ups issued against this same parent loan
        const priorTopUpsSnap = await db.collection('loans')
            .where('parentLoanId', '==', parentLoanId)
            .get();
        let priorTopUpTotal = 0;
        priorTopUpsSnap.forEach(d => {
            const t = d.data();
            if (t.isTopUp && ['requested', 'pending_reviewer', 'reviewed', 'approved', 'completed'].includes(t.status)) {
                priorTopUpTotal += Number(t.amount) || 0;
            }
        });
        // The maximum allowed top-up is bounded by the principal repaid on this loan minus prior top-ups
        const originalPrincipal = Number(parentLoanData.amount) || 0;
        availableRepaidPrincipal = Math.max(0, Math.min(originalPrincipal, totalVerifiedRepayments) - priorTopUpTotal);
        if (availableRepaidPrincipal <= 0) {
            throw new https_1.HttpsError('failed-precondition', 'You have not repaid any available principal on your active loan yet. Make verified repayments to unlock top-up capacity.');
        }
        if (loanAmount > availableRepaidPrincipal) {
            throw new https_1.HttpsError('failed-precondition', `Requested top-up amount (${loanAmount}) exceeds your available repaid principal of ${availableRepaidPrincipal}.`);
        }
    }
    // 3. Check for active or pending loans across all in-flight review states
    const existingLoansSnap = await db.collection('loans')
        .where('memberId', '==', memberId)
        .get();
    for (const doc of existingLoansSnap.docs) {
        const l = doc.data();
        if (['requested', 'pending_reviewer', 'reviewed', 'pending_member_confirmation'].includes(l.status)) {
            throw new https_1.HttpsError('already-exists', 'You already have a pending loan request under review. Wait for a decision or withdraw it before submitting another.');
        }
        if (!isTopUp && l.status === 'approved' && (Number(l.balance) || 0) > 0) {
            throw new https_1.HttpsError('failed-precondition', 'You must fully repay your active loan before requesting a new one, or apply for a loan top-up on repaid principal.');
        }
    }
    // 4. Compute member's borrowing power based on verified savings and equity
    const contribsSnap = await db.collection('contributions')
        .where('memberId', '==', memberId)
        .where('status', '==', 'verified')
        .get();
    let totalVerifiedSavings = 0;
    contribsSnap.forEach(d => {
        totalVerifiedSavings += Number(d.data().amount) || 0;
    });
    const accruedInterest = Number((_b = userSnap.data()) === null || _b === void 0 ? void 0 : _b.accruedInterest) || 0;
    const totalEquity = totalVerifiedSavings + accruedInterest;
    // Borrowing limit based on policy % of verified savings (e.g. 200%)
    const percentageLimit = Math.round((totalVerifiedSavings * maxLoanPercentage) / 100);
    const equityLimit = Math.round((totalEquity * maxLoanPercentage) / 100);
    const completedLoansCount = existingLoansSnap.docs.filter(d => d.data().status === 'completed').length;
    const trustBonusLimit = (accruedInterest + (completedLoansCount * 10000)) * 2;
    const effectiveLimit = Math.max(percentageLimit, equityLimit, trustBonusLimit);
    const exceedsBorrowingPower = loanAmount > effectiveLimit;
    const requiresSpecialApproval = Boolean(exceedsBorrowingPower || exceedsRepaymentPeriod);
    if (exceedsBorrowingPower) {
        if (!managementApprovalUrl || typeof managementApprovalUrl !== 'string' || !managementApprovalUrl.trim()) {
            throw new https_1.HttpsError('failed-precondition', `Requested loan amount of ${loanAmount.toLocaleString()} exceeds your standard borrowing power of ${effectiveLimit.toLocaleString()}. You must attach a valid management approval document to proceed.`);
        }
    }
    else {
        if (totalVerifiedSavings <= 0 && totalEquity <= 0 && completedLoansCount === 0) {
            throw new https_1.HttpsError('failed-precondition', 'You must have verified savings contributions before requesting a loan, or attach management approval.');
        }
        if (effectiveLimit < minLoanAmount) {
            throw new https_1.HttpsError('failed-precondition', `Your current borrowing limit of ${effectiveLimit.toLocaleString()} is below the minimum allowed loan amount of ${minLoanAmount.toLocaleString()}. Attach management approval to apply for this amount.`);
        }
    }
    if (exceedsRepaymentPeriod) {
        if ((!managementApprovalUrl || !managementApprovalUrl.trim()) && (!managementApprovalNotes || !managementApprovalNotes.trim())) {
            throw new https_1.HttpsError('failed-precondition', `Requested repayment period of ${requestedDurationMonths} months exceeds the cooperative policy limit of ${maxRepaymentPeriod} months. Special management approval attachment is required to proceed.`);
        }
    }
    const userRole = (_c = userSnap.data()) === null || _c === void 0 ? void 0 : _c.role;
    const isSeniorAcct = userRole === 'senior_accountant';
    const applicantName = ((_d = userSnap.data()) === null || _d === void 0 ? void 0 : _d.name) || ((_e = userSnap.data()) === null || _e === void 0 ? void 0 : _e.email) || 'A member';
    // 5. Create loan application
    const loanRef = db.collection('loans').doc();
    await loanRef.set({
        memberId,
        memberName: applicantName,
        amount: loanAmount,
        description: description || (isTopUp ? `Loan Top-Up against facility #${parentLoanId.slice(0, 7)}` : 'Member capital loan application'),
        status: 'requested',
        seniorReviewed: false,
        seniorReviewedBy: null,
        seniorReviewedAt: null,
        seniorReviewJustification: null,
        requestDate: admin.firestore.FieldValue.serverTimestamp(),
        balance: 0,
        interestAmount: 0,
        penaltyRate: 0,
        durationMonths: requestedDurationMonths,
        maxRepaymentPeriodAtRequest: maxRepaymentPeriod,
        exceedsRepaymentPeriod: Boolean(exceedsRepaymentPeriod),
        requiresSpecialApproval: Boolean(requiresSpecialApproval),
        specialApprovalReasons: [
            ...(exceedsBorrowingPower ? ['EXCEEDS_BORROWING_POWER'] : []),
            ...(exceedsRepaymentPeriod ? ['EXCEEDS_MAX_REPAYMENT_PERIOD'] : [])
        ],
        isTopUp: Boolean(isTopUp),
        parentLoanId: isTopUp ? parentLoanId : null,
        repaidPrincipalAtRequest: isTopUp ? availableRepaidPrincipal : null,
        exceedsBorrowingPower: Boolean(exceedsBorrowingPower),
        borrowingPowerAtRequest: effectiveLimit,
        managementApprovalUrl: requiresSpecialApproval ? ((managementApprovalUrl === null || managementApprovalUrl === void 0 ? void 0 : managementApprovalUrl.trim()) || null) : null,
        managementApprovalFileName: requiresSpecialApproval ? (managementApprovalFileName || 'management_approval') : null,
        managementApprovalNotes: requiresSpecialApproval ? ((managementApprovalNotes === null || managementApprovalNotes === void 0 ? void 0 : managementApprovalNotes.trim()) || null) : null
    });
    if (isSeniorAcct) {
        await (0, notification_service_1.notifyRoles)(db, ['reviewer', 'admin'], {
            title: 'Loan Application Awaiting Review',
            message: `${applicantName} (Senior Accountant) submitted a loan application of ${loanAmount.toLocaleString()} RWF. Forwarded for Compliance review.`,
            type: 'loan',
            severity: 'info',
            actionUrl: '/admin/approvals?tab=loans',
            metadata: { loanId: loanRef.id, memberId, amount: loanAmount }
        });
    }
    else {
        await (0, notification_service_1.notifyRoles)(db, ['senior_accountant', 'reviewer', 'admin'], {
            title: 'New Loan Application Lodged',
            message: `${applicantName} submitted a loan application of ${loanAmount.toLocaleString()} RWF. Pending review.`,
            type: 'loan',
            severity: 'info',
            actionUrl: '/admin/approvals?tab=loans',
            metadata: { loanId: loanRef.id, memberId, amount: loanAmount }
        });
    }
    return {
        success: true,
        loanId: loanRef.id,
        isTopUp: Boolean(isTopUp),
        exceedsBorrowingPower: Boolean(exceedsBorrowingPower)
    };
});
/**
 * Allows a member to withdraw their own pending loan application before management review.
 */
exports.withdrawLoanApplication = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const { loanId, reason } = request.data || {};
    if (!loanId)
        throw new https_1.HttpsError('invalid-argument', 'Loan ID is required.');
    const db = admin.firestore();
    const loanRef = db.collection('loans').doc(loanId);
    const loanSnap = await loanRef.get();
    if (!loanSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Loan application not found.');
    }
    const loanData = loanSnap.data();
    // Check ownership or admin
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerRole = (_a = callerSnap.data()) === null || _a === void 0 ? void 0 : _a.role;
    const isOwner = loanData.memberId === request.auth.uid;
    const isAdmin = callerRole === 'admin' || callerRole === 'management';
    if (!isOwner && !isAdmin) {
        throw new https_1.HttpsError('permission-denied', 'You can only withdraw your own loan application.');
    }
    if (loanData.status !== 'requested') {
        throw new https_1.HttpsError('failed-precondition', `Cannot withdraw loan with status '${loanData.status}'. Only pending requests under review can be withdrawn.`);
    }
    const withdrawalReason = (reason && typeof reason === 'string' && reason.trim()) ? reason.trim() : 'Withdrawn by applicant';
    const batch = db.batch();
    batch.update(loanRef, {
        status: 'withdrawn',
        withdrawnAt: admin.firestore.FieldValue.serverTimestamp(),
        withdrawnBy: request.auth.uid,
        withdrawalReason
    });
    const auditRef = db.collection('audit_logs').doc();
    batch.set(auditRef, {
        adminId: request.auth.uid,
        action: 'WITHDRAW_LOAN_APPLICATION',
        justification: withdrawalReason,
        details: {
            loanId,
            memberId: loanData.memberId,
            amount: loanData.amount,
            isTopUp: Boolean(loanData.isTopUp)
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    await batch.commit();
    return {
        success: true,
        loanId,
        status: 'withdrawn'
    };
});
/**
 * Processes a loan approval and generates the legal repayment schedule.
 * Loads authoritative interest rate and terms from settings/financials.
 */
exports.approveLoan = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b, _c;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const userSnap = await db.collection('users').doc(request.auth.uid).get();
    const userData = userSnap.data();
    if ((userData === null || userData === void 0 ? void 0 : userData.role) !== 'admin') {
        throw new https_1.HttpsError('permission-denied', 'Only admin can approve loans.');
    }
    const { loanId, terms = {}, justification } = request.data;
    const { durationMonths: termsDurationMonths, startDate: startDateStr, checkUrl = '' } = terms;
    const loanRef = db.collection('loans').doc(loanId);
    let lockedForProcessing = false;
    try {
        const loanData = await db.runTransaction(async (tx) => {
            const loanSnap = await tx.get(loanRef);
            if (!loanSnap.exists)
                throw new https_1.HttpsError('not-found', 'Loan record not found.');
            const data = loanSnap.data();
            if (data.status !== 'reviewed') {
                throw new https_1.HttpsError('failed-precondition', `Loan must be reviewed by a reviewer before approval. Current status: ${data.status}`);
            }
            tx.update(loanRef, { status: 'processing_approval' });
            return data;
        });
        lockedForProcessing = true;
        const borrowerSnap = await db.collection('users').doc(loanData.memberId).get();
        if ((_a = borrowerSnap.data()) === null || _a === void 0 ? void 0 : _a.finalPayoutPending) {
            await loanRef.update({ status: 'reviewed' });
            lockedForProcessing = false;
            throw new https_1.HttpsError('failed-precondition', 'Cannot approve loan: borrower has a pending final exit payout.');
        }
        // Authoritatively fetch policy settings from Firestore
        const settingsSnap = await db.collection('settings').doc('financials').get();
        const settings = settingsSnap.data() || {};
        const maxLoanAmount = Number(settings.maxLoanAmount) || 0;
        if (maxLoanAmount > 0 && Number(loanData.amount) > maxLoanAmount) {
            await loanRef.update({ status: 'reviewed' });
            lockedForProcessing = false;
            throw new https_1.HttpsError('failed-precondition', `Cannot approve loan: amount (${Number(loanData.amount).toLocaleString()}) exceeds maximum loan ceiling (${maxLoanAmount.toLocaleString()}).`);
        }
        // Authoritatively check institutional lending pool capacity before approving
        const pool = await getInstitutionalLendingPool(db);
        if (pool.availableLendingPool < loanData.amount) {
            await loanRef.update({ status: 'reviewed' });
            lockedForProcessing = false;
            throw new https_1.HttpsError('failed-precondition', `Cannot approve loan: Insufficient available lending pool. Available pool capacity is ${pool.availableLendingPool.toLocaleString()} ${pool.currency} based on the ${pool.maxLendingPoolPercentage}% ceiling of net assets (${pool.netTotalAssets.toLocaleString()} ${pool.currency}). Approving this ${loanData.amount.toLocaleString()} ${pool.currency} facility would over-allocate funds.`);
        }
        const globalRate = loanData.isBulkLoan ? 0 : (settings.loanInterestRate !== undefined && settings.loanInterestRate !== null ? Number(settings.loanInterestRate) : 10);
        const penaltyRate = settings.penaltyRate !== undefined && settings.penaltyRate !== null ? Number(settings.penaltyRate) : 2;
        const interestType = settings.interestType || 'immediate';
        // Authoritative interest calculation on the server:
        // One-off interest is deducted from the approved loan amount.
        // Example: Approved loan = 1,000,000, interest = 100,000.
        // Amount received (disbursed) = 900,000.
        // Payment schedule applies to the total amount (1,000,000).
        const isImmediate = interestType !== 'afterward';
        const interestAmount = Math.round(loanData.amount * (globalRate / 100));
        const startDate = startDateStr ? new Date(startDateStr) : new Date();
        const interestToAddToRepayment = isImmediate ? 0 : interestAmount;
        const totalBalance = isImmediate ? loanData.amount : (loanData.amount + interestAmount);
        const netDisbursed = isImmediate ? Math.max(0, loanData.amount - interestAmount) : loanData.amount;
        const effectiveDuration = Number(termsDurationMonths) || Number(loanData.durationMonths) || 12;
        const schedule = (0, loan_schedules_1.calculateAmortizationSchedule)(loanData.amount, interestToAddToRepayment, effectiveDuration, startDate);
        const borrowerName = ((_b = borrowerSnap.data()) === null || _b === void 0 ? void 0 : _b.name) || ((_c = borrowerSnap.data()) === null || _c === void 0 ? void 0 : _c.email) || loanData.memberName || 'A member';
        const batch = db.batch();
        batch.update(loanRef, {
            memberName: borrowerName,
            status: 'approved',
            startDate: admin.firestore.Timestamp.fromDate(startDate),
            interestAmount,
            interestType: isImmediate ? 'immediate' : 'afterward',
            penaltyRate,
            balance: totalBalance,
            netDisbursed,
            durationMonths: effectiveDuration,
            amortization: schedule,
            checkUrl,
            approvedAt: admin.firestore.FieldValue.serverTimestamp(),
            approvedBy: request.auth.uid
        });
        batch.update(db.collection('users').doc(loanData.memberId), {
            amortizationSchedule: schedule
        });
        batch.set(db.collection('audit_logs').doc(), {
            adminId: request.auth.uid,
            action: 'APPROVE_LOAN',
            justification,
            details: {
                loanId,
                memberId: loanData.memberId,
                memberName: borrowerName,
                principal: loanData.amount,
                interest: interestAmount,
                rate: globalRate,
                interestType,
                netDisbursed
            },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        await batch.commit();
        lockedForProcessing = false;
        // Update real-time accrued interest across all members for this active cycle
        await (0, financial_management_1.recalculateActiveCycleAccruedInterest)(db);
        await (0, notification_service_1.createNotification)(db, {
            recipientId: loanData.memberId,
            title: 'Loan Facility Approved',
            message: `Your loan application of ${loanData.amount.toLocaleString()} RWF has been approved. Net disbursed: ${netDisbursed.toLocaleString()} RWF.`,
            type: 'loan',
            severity: 'success',
            actionUrl: '/loans',
            metadata: { loanId, amount: loanData.amount }
        });
        await (0, notification_service_1.createNotification)(db, {
            recipientRole: 'admin',
            title: 'Loan Facility Ratified',
            message: `Loan facility #${loanId.slice(0, 7)} (${loanData.amount.toLocaleString()} RWF) approved and committed to ledger.`,
            type: 'loan',
            severity: 'success',
            actionUrl: '/admin/operations',
            metadata: { loanId, memberId: loanData.memberId }
        });
        return { success: true };
    }
    catch (error) {
        if (lockedForProcessing) {
            await loanRef.update({ status: 'reviewed' }).catch(() => undefined);
        }
        if (error instanceof https_1.HttpsError)
            throw error;
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Records a member repayment request.
 * Status is set to 'pending' and does NOT update loan balance until verified.
 */
exports.recordRepayment = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b, _c;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const { loanId, amount, proofUrl, justification } = request.data;
    if (!loanId || !amount || amount <= 0) {
        throw new https_1.HttpsError('invalid-argument', 'Valid Loan ID and positive amount are required.');
    }
    try {
        const loanRef = db.collection('loans').doc(loanId);
        const loanSnap = await loanRef.get();
        if (!loanSnap.exists)
            throw new https_1.HttpsError('not-found', 'Loan record not found.');
        const loanData = loanSnap.data();
        if (loanData.memberId !== request.auth.uid) {
            const adminSnap = await db.collection('users').doc(request.auth.uid).get();
            if (((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin' && ((_b = adminSnap.data()) === null || _b === void 0 ? void 0 : _b.role) !== 'management') {
                throw new https_1.HttpsError('permission-denied', 'You can only pay for your own loans.');
            }
        }
        const callerSnap = await db.collection('users').doc(request.auth.uid).get();
        const callerRole = (_c = callerSnap.data()) === null || _c === void 0 ? void 0 : _c.role;
        const isSeniorAcct = callerRole === 'senior_accountant';
        const repaymentRef = db.collection('repayments').doc();
        await repaymentRef.set({
            loanId,
            memberId: loanData.memberId,
            amount: Number(amount),
            date: admin.firestore.FieldValue.serverTimestamp(),
            proofUrl,
            status: isSeniorAcct ? 'pending_reviewer' : 'pending',
            seniorReviewed: isSeniorAcct ? true : false,
            seniorReviewedBy: isSeniorAcct ? request.auth.uid : null,
            seniorReviewedAt: isSeniorAcct ? admin.firestore.FieldValue.serverTimestamp() : null,
            seniorReviewJustification: isSeniorAcct ? 'Self-submitted repayment by Senior Accountant (Forwarded directly to Reviewer)' : null,
            submittedBy: request.auth.uid,
            justification: justification || 'Manual member repayment submission'
        });
        await (0, notification_service_1.notifyRoles)(db, ['senior_accountant', 'reviewer', 'admin'], {
            title: 'Loan Repayment Slip Submitted',
            message: `Repayment slip of ${(Number(amount) || 0).toLocaleString()} RWF uploaded for loan #${loanId.slice(0, 7)}. Pending verification.`,
            type: 'loan',
            severity: 'info',
            actionUrl: '/admin/approvals?tab=loans',
            metadata: { repaymentId: repaymentRef.id, loanId, amount }
        });
        return { success: true, repaymentId: repaymentRef.id };
    }
    catch (error) {
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Reviews a loan repayment (Senior Accountant or Reviewer).
 */
exports.reviewRepayment = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b, _c;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerRole = ((_a = callerSnap.data()) === null || _a === void 0 ? void 0 : _a.role) || 'member';
    if (callerRole !== 'reviewer' && callerRole !== 'senior_accountant' && callerRole !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Only designated Reviewers or Senior Accountants can review repayments.');
    }
    const { repaymentId, justification } = request.data;
    if (!repaymentId)
        throw new https_1.HttpsError('invalid-argument', 'Repayment ID is required.');
    const repayRef = db.collection('repayments').doc(repaymentId);
    const repaySnap = await repayRef.get();
    if (!repaySnap.exists)
        throw new https_1.HttpsError('not-found', 'Repayment record not found.');
    const repayData = repaySnap.data();
    const isSeniorAcct = callerRole === 'senior_accountant';
    if (isSeniorAcct) {
        if (repayData.memberId === request.auth.uid) {
            throw new https_1.HttpsError('permission-denied', 'Segregation of duties violation: You cannot review your own repayment. The Reviewer must review it.');
        }
        if (repayData.status !== 'pending') {
            throw new https_1.HttpsError('failed-precondition', 'Repayment is currently in ' + repayData.status + ' status, cannot be reviewed.');
        }
        await repayRef.update({
            status: 'pending_reviewer',
            seniorReviewed: true,
            seniorReviewedBy: request.auth.uid,
            seniorReviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            seniorReviewJustification: justification || 'Initial review completed'
        });
    }
    else {
        // Reviewer or Management
        if (repayData.status !== 'pending_reviewer' && !repayData.seniorReviewed) {
            throw new https_1.HttpsError('failed-precondition', 'Reviewers can only review repayments that have been initially reviewed by the Senior Accountant.');
        }
        await repayRef.update({
            status: 'reviewed',
            reviewedBy: request.auth.uid,
            reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            reviewJustification: justification || 'Compliance review completed'
        });
    }
    await db.collection('audit_logs').add({
        adminId: request.auth.uid,
        action: 'REVIEW_REPAYMENT',
        justification: justification || 'Reviewed',
        details: { repaymentId, loanId: repayData.loanId },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    if (isSeniorAcct) {
        await (0, notification_service_1.notifyRoles)(db, ['reviewer', 'admin'], {
            title: 'Repayment Endorsed by Senior Reviewer',
            message: `Repayment for loan #${(_b = repayData.loanId) === null || _b === void 0 ? void 0 : _b.slice(0, 7)} endorsed by Senior Accountant. Pending Compliance review.`,
            type: 'loan',
            severity: 'info',
            actionUrl: '/admin/approvals?tab=loans',
            metadata: { repaymentId, loanId: repayData.loanId }
        });
    }
    else {
        await (0, notification_service_1.createNotification)(db, {
            recipientRole: 'admin',
            title: 'Repayment Awaiting Executive Verification',
            message: `Repayment for loan #${(_c = repayData.loanId) === null || _c === void 0 ? void 0 : _c.slice(0, 7)} endorsed by Reviewer. Ready for final verification and ledger credit.`,
            type: 'loan',
            severity: 'warning',
            actionUrl: '/admin/approvals?tab=loans',
            metadata: { repaymentId, loanId: repayData.loanId }
        });
    }
    return { success: true };
});
/**
 * Rejects a loan repayment submission.
 */
exports.rejectRepayment = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerRole = (_a = callerSnap.data()) === null || _a === void 0 ? void 0 : _a.role;
    if (callerRole !== 'admin' && callerRole !== 'management' && callerRole !== 'senior_accountant' && callerRole !== 'reviewer') {
        throw new https_1.HttpsError('permission-denied', 'Unauthorized personnel.');
    }
    const { repaymentId, rejectionReason } = request.data;
    if (!repaymentId || !rejectionReason) {
        throw new https_1.HttpsError('invalid-argument', 'Repayment ID and rejection reason are required.');
    }
    const repayRef = db.collection('repayments').doc(repaymentId);
    const repaySnap = await repayRef.get();
    if (!repaySnap.exists)
        throw new https_1.HttpsError('not-found', 'Repayment record not found.');
    const repayData = repaySnap.data();
    await repayRef.update({
        status: 'rejected',
        rejectedBy: request.auth.uid,
        rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
        rejectionReason: rejectionReason.trim()
    });
    await db.collection('audit_logs').add({
        adminId: request.auth.uid,
        action: 'REJECT_REPAYMENT',
        justification: rejectionReason,
        details: { repaymentId },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    if (repayData.memberId) {
        await (0, notification_service_1.createNotification)(db, {
            recipientId: repayData.memberId,
            title: 'Loan Repayment Slip Declined',
            message: `Your repayment slip for loan #${(_b = repayData.loanId) === null || _b === void 0 ? void 0 : _b.slice(0, 7)} was declined. Reason: ${rejectionReason.trim()}`,
            type: 'loan',
            severity: 'destructive',
            actionUrl: '/loans',
            metadata: { repaymentId, loanId: repayData.loanId }
        });
    }
    return { success: true };
});
/**
 * Verifies a pending repayment and officially updates the loan balance.
 */
exports.verifyRepayment = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const adminSnap = await db.collection('users').doc(request.auth.uid).get();
    if (((_a = adminSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin' && ((_b = adminSnap.data()) === null || _b === void 0 ? void 0 : _b.role) !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Unauthorized personnel.');
    }
    const { repaymentId, justification } = request.data;
    try {
        const repayRef = db.collection('repayments').doc(repaymentId);
        const { repayData, loanData, newBalance } = await db.runTransaction(async (tx) => {
            var _a;
            const repaySnap = await tx.get(repayRef);
            if (!repaySnap.exists || ((_a = repaySnap.data()) === null || _a === void 0 ? void 0 : _a.status) !== 'reviewed') {
                throw new https_1.HttpsError('failed-precondition', 'Repayment not found, awaiting reviewer completion, or already processed.');
            }
            const rData = repaySnap.data();
            if (rData.memberId === request.auth.uid && rData.status !== 'reviewed') {
                throw new https_1.HttpsError('failed-precondition', 'Self-repayment must be reviewed by Senior Accountant and Reviewer before approval.');
            }
            const loanRef = db.collection('loans').doc(rData.loanId);
            const loanSnap = await tx.get(loanRef);
            if (!loanSnap.exists)
                throw new https_1.HttpsError('not-found', 'Associated loan not found.');
            const lData = loanSnap.data();
            const currentBalance = Number(lData.balance) || 0;
            if (lData.status !== 'approved' || currentBalance <= 0) {
                throw new https_1.HttpsError('failed-precondition', 'Associated loan is already settled or not in active approved status.');
            }
            const repayAmount = Number(rData.amount) || 0;
            if (repayAmount <= 0 || repayAmount > currentBalance) {
                throw new https_1.HttpsError('failed-precondition', `Repayment amount (${repayAmount.toLocaleString()}) exceeds the remaining loan balance (${currentBalance.toLocaleString()}). Reject this slip and ask the member to submit the exact balance.`);
            }
            const computedBalance = Math.max(0, currentBalance - repayAmount);
            // Retrieve existing schedule or calculate if missing
            let schedule = Array.isArray(lData.amortization) && lData.amortization.length > 0
                ? JSON.parse(JSON.stringify(lData.amortization))
                : (0, loan_schedules_1.calculateAmortizationSchedule)(lData.amount, lData.interestType === 'afterward' ? (lData.interestAmount || 0) : 0, Number(lData.durationMonths) || 12, lData.startDate ? (lData.startDate.toDate ? lData.startDate.toDate() : new Date(lData.startDate)) : new Date());
            // Sort installments sequentially
            schedule.sort((a, b) => (Number(a.installmentNumber) || 0) - (Number(b.installmentNumber) || 0));
            let paymentToDistribute = repayAmount;
            for (const inst of schedule) {
                if (paymentToDistribute <= 0)
                    break;
                const instTarget = Number(inst.amount) || 0;
                const currentPaid = Number(inst.paidAmount) || (inst.status === 'paid' ? instTarget : 0);
                const needed = Math.max(0, instTarget - currentPaid);
                if (needed <= 0) {
                    inst.paidAmount = instTarget;
                    inst.remainingAmount = 0;
                    inst.status = 'paid';
                    continue;
                }
                if (paymentToDistribute >= needed) {
                    inst.paidAmount = instTarget;
                    inst.remainingAmount = 0;
                    inst.status = 'paid';
                    inst.paidAt = admin.firestore.Timestamp.now();
                    paymentToDistribute -= needed;
                }
                else {
                    const updatedPaid = currentPaid + paymentToDistribute;
                    inst.paidAmount = updatedPaid;
                    inst.remainingAmount = Math.max(0, instTarget - updatedPaid);
                    inst.status = 'partially_paid';
                    inst.lastPaymentAt = admin.firestore.Timestamp.now();
                    paymentToDistribute = 0;
                }
            }
            // If entire loan balance is settled, mark all installments paid
            if (computedBalance <= 0) {
                schedule = schedule.map((inst) => (Object.assign(Object.assign({}, inst), { paidAmount: Number(inst.amount) || 0, remainingAmount: 0, status: 'paid' })));
            }
            tx.update(repayRef, {
                status: 'verified',
                verifiedBy: request.auth.uid,
                verifiedAt: admin.firestore.FieldValue.serverTimestamp(),
                verificationJustification: justification
            });
            tx.update(loanRef, {
                balance: computedBalance,
                lastPaymentAt: admin.firestore.FieldValue.serverTimestamp(),
                status: computedBalance <= 0 ? 'completed' : 'approved',
                amortization: schedule
            });
            // Sync with member's user document schedule
            const userRef = db.collection('users').doc(lData.memberId);
            tx.update(userRef, { amortizationSchedule: schedule });
            tx.set(db.collection('audit_logs').doc(), {
                adminId: request.auth.uid,
                action: 'VERIFY_REPAYMENT',
                justification,
                details: { loanId: rData.loanId, repaymentId, amount: rData.amount, remainingBalance: computedBalance },
                timestamp: admin.firestore.FieldValue.serverTimestamp()
            });
            return { repayData: rData, loanData: lData, newBalance: computedBalance };
        });
        // Update real-time accrued interest across all members for this active cycle
        await (0, financial_management_1.recalculateActiveCycleAccruedInterest)(db);
        await (0, notification_service_1.createNotification)(db, {
            recipientId: loanData.memberId,
            title: 'Loan Repayment Verified',
            message: `Your repayment of ${(Number(repayData.amount) || 0).toLocaleString()} RWF for loan #${repayData.loanId.slice(0, 7)} has been verified and applied to your balance. Remaining balance: ${newBalance.toLocaleString()} RWF.`,
            type: 'loan',
            severity: 'success',
            actionUrl: '/loans',
            metadata: { repaymentId, loanId: repayData.loanId, amount: repayData.amount }
        });
        await (0, notification_service_1.createNotification)(db, {
            recipientRole: 'admin',
            title: 'Repayment Reconciliation Logged',
            message: `Repayment of ${(Number(repayData.amount) || 0).toLocaleString()} RWF verified for loan #${repayData.loanId.slice(0, 7)}.`,
            type: 'loan',
            severity: 'info',
            actionUrl: '/admin/operations',
            metadata: { repaymentId, loanId: repayData.loanId }
        });
        return { success: true };
    }
    catch (error) {
        if (error instanceof https_1.HttpsError)
            throw error;
        throw new https_1.HttpsError('internal', error.message);
    }
});
/**
 * Rejects a loan request.
 */
exports.rejectLoan = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b, _c, _d;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const userSnap = await db.collection('users').doc(request.auth.uid).get();
    if (((_a = userSnap.data()) === null || _a === void 0 ? void 0 : _a.role) !== 'admin' && ((_b = userSnap.data()) === null || _b === void 0 ? void 0 : _b.role) !== 'management' && ((_c = userSnap.data()) === null || _c === void 0 ? void 0 : _c.role) !== 'senior_accountant' && ((_d = userSnap.data()) === null || _d === void 0 ? void 0 : _d.role) !== 'reviewer') {
        throw new https_1.HttpsError('permission-denied', 'Management authority required.');
    }
    const { loanId, justification } = request.data;
    try {
        const loanRef = db.collection('loans').doc(loanId);
        const loanSnap = await loanRef.get();
        if (!loanSnap.exists)
            throw new https_1.HttpsError('not-found', 'Loan record not found.');
        const loanData = loanSnap.data();
        const batch = db.batch();
        batch.update(loanRef, {
            status: 'rejected',
            rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
            rejectionJustification: justification
        });
        batch.set(db.collection('audit_logs').doc(), {
            adminId: request.auth.uid,
            action: 'REJECT_LOAN',
            justification,
            details: { loanId, memberId: loanData.memberId, amount: loanData.amount },
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
        await batch.commit();
        await (0, notification_service_1.createNotification)(db, {
            recipientId: loanData.memberId,
            title: 'Loan Application Declined',
            message: `Your loan application of ${(Number(loanData.amount) || 0).toLocaleString()} RWF was not approved. Reason: ${justification || 'Declined by administration'}`,
            type: 'loan',
            severity: 'destructive',
            actionUrl: '/loans',
            metadata: { loanId }
        });
        return { success: true };
    }
    catch (error) {
        if (error instanceof https_1.HttpsError)
            throw error;
        throw new https_1.HttpsError('internal', error.message);
    }
});
exports.reviewLoan = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerRole = (_a = callerSnap.data()) === null || _a === void 0 ? void 0 : _a.role;
    if (callerRole !== 'reviewer' && callerRole !== 'senior_accountant' && callerRole !== 'management') {
        throw new https_1.HttpsError('permission-denied', 'Only designated Reviewers or Senior Accountants can review loans.');
    }
    const { loanId, justification } = request.data;
    if (!loanId)
        throw new https_1.HttpsError('invalid-argument', 'Loan ID is required.');
    const loanRef = db.collection('loans').doc(loanId);
    const loanSnap = await loanRef.get();
    if (!loanSnap.exists)
        throw new https_1.HttpsError('not-found', 'Loan not found.');
    const loanData = loanSnap.data();
    const isSeniorAcct = callerRole === 'senior_accountant';
    if (isSeniorAcct) {
        if (loanData.status === 'pending_member_confirmation' || loanData.memberConfirmed === false) {
            throw new https_1.HttpsError('failed-precondition', 'Cannot review loan before the member has confirmed its details.');
        }
        if (loanData.status !== 'requested') {
            throw new https_1.HttpsError('failed-precondition', 'Loan is currently in ' + loanData.status + ' status, cannot be reviewed.');
        }
        await loanRef.update({
            status: 'pending_reviewer',
            seniorReviewed: true,
            seniorReviewedBy: request.auth.uid,
            seniorReviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            seniorReviewJustification: justification || 'Initial review completed'
        });
    }
    else {
        // Reviewer or Management: ONLY reviews loans that have been reviewed by Senior Accountant
        if (loanData.status !== 'pending_reviewer' && !loanData.seniorReviewed) {
            throw new https_1.HttpsError('failed-precondition', 'Reviewers can only review loan facilities that have been initially reviewed by the Senior Accountant.');
        }
        await loanRef.update({
            status: 'reviewed',
            complianceReviewed: true,
            reviewedBy: request.auth.uid,
            reviewedAt: admin.firestore.FieldValue.serverTimestamp(),
            reviewJustification: justification || 'Compliance review completed'
        });
    }
    await db.collection('audit_logs').add({
        adminId: request.auth.uid,
        action: 'REVIEW_LOAN',
        justification: justification || 'Reviewed loan request',
        details: { loanId },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    if (isSeniorAcct) {
        await (0, notification_service_1.notifyRoles)(db, ['reviewer', 'admin'], {
            title: 'Loan Endorsed by Senior Reviewer',
            message: `Loan application #${loanId.slice(0, 7)} has passed initial review by Senior Accountant and awaits compliance review.`,
            type: 'loan',
            severity: 'info',
            actionUrl: '/admin/approvals?tab=loans',
            metadata: { loanId }
        });
    }
    else {
        await (0, notification_service_1.createNotification)(db, {
            recipientRole: 'admin',
            title: 'Loan Awaiting Executive Approval',
            message: `Loan application #${loanId.slice(0, 7)} endorsed by Compliance Reviewer. Ready for final approval and disbursement.`,
            type: 'loan',
            severity: 'warning',
            actionUrl: '/admin/approvals?tab=loans',
            metadata: { loanId }
        });
    }
    return { success: true };
});
/**
 * Initiates bulk legacy/existing loans into the computerized system.
 * Restricted strictly to Senior Accountant.
 * Created in 'pending_member_confirmation' status awaiting borrower confirmation.
 */
exports.initiateBulkLoans = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const db = admin.firestore();
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    const callerData = callerSnap.data();
    const callerRole = callerData === null || callerData === void 0 ? void 0 : callerData.role;
    if (callerRole !== 'senior_accountant') {
        throw new https_1.HttpsError('permission-denied', 'Only Senior Accountants can enter bulk loans.');
    }
    const { loans: loanItems, justification } = request.data || {};
    if (!Array.isArray(loanItems) || loanItems.length === 0) {
        throw new https_1.HttpsError('invalid-argument', 'A list of loans is required.');
    }
    if (loanItems.length > 500) {
        throw new https_1.HttpsError('invalid-argument', 'Maximum 500 loans per batch.');
    }
    const batchId = `bulk_loan_${Date.now()}`;
    const createdLoanIds = [];
    // Process loans and dispatch notifications in batches (max 200 items per batch to stay under 500 ops limit)
    const chunkSize = 200;
    for (let c = 0; c < loanItems.length; c += chunkSize) {
        const chunk = loanItems.slice(c, c + chunkSize);
        const batch = db.batch();
        for (let i = 0; i < chunk.length; i++) {
            const item = chunk[i];
            const rowIndex = c + i + 1;
            const memberId = (_a = item.memberId) === null || _a === void 0 ? void 0 : _a.trim();
            const amount = Number(item.amount);
            const durationMonths = Number(item.durationMonths) || 12;
            const description = ((_b = item.description) === null || _b === void 0 ? void 0 : _b.trim()) || 'Preexisting loan facility';
            if (!memberId) {
                throw new https_1.HttpsError('invalid-argument', `Item at row ${rowIndex} is missing a memberId.`);
            }
            if (!amount || isNaN(amount) || amount <= 0) {
                throw new https_1.HttpsError('invalid-argument', `Item at row ${rowIndex} has an invalid amount (${item.amount}).`);
            }
            const loanRef = db.collection('loans').doc();
            batch.set(loanRef, {
                memberId,
                amount,
                description,
                status: 'pending_member_confirmation',
                memberConfirmed: false,
                isBulkLoan: true,
                batchId,
                durationMonths,
                balance: 0,
                interestAmount: 0,
                penaltyRate: 0,
                isTopUp: false,
                seniorReviewed: false,
                complianceReviewed: false,
                enteredBy: request.auth.uid,
                enteredByName: (callerData === null || callerData === void 0 ? void 0 : callerData.name) || (callerData === null || callerData === void 0 ? void 0 : callerData.email) || 'Senior Accountant',
                requestDate: admin.firestore.FieldValue.serverTimestamp(),
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
            createdLoanIds.push(loanRef.id);
            // Authoritative in-app notification to the borrower so they can review and confirm loan balance
            const notifRef = db.collection('notifications').doc();
            const cleanDescription = (!description || description.toLowerCase().includes('bulk') || description.toLowerCase().includes('computerized'))
                ? 'Preexisting loan facility'
                : description;
            batch.set(notifRef, {
                recipientId: memberId,
                recipientRole: null,
                title: 'Action Required: Confirm Loan Balance',
                message: `A loan balance of ${amount.toLocaleString()} RWF was recorded on your behalf by the Senior Accountant (${cleanDescription}). Please review and confirm your loan balance to proceed.`,
                type: 'loan',
                severity: 'warning',
                actionUrl: '/loans',
                metadata: { loanId: loanRef.id, amount, batchId },
                read: false,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        // Include audit log in first batch
        if (c === 0) {
            const auditRef = db.collection('audit_logs').doc();
            batch.set(auditRef, {
                adminId: request.auth.uid,
                action: 'INITIATE_BULK_LOANS',
                justification: (justification === null || justification === void 0 ? void 0 : justification.trim()) || 'Senior Accountant entered bulk loans',
                details: { batchId, count: loanItems.length, loanIds: createdLoanIds },
                timestamp: admin.firestore.FieldValue.serverTimestamp()
            });
        }
        await batch.commit();
        // Update real-time accrued interest across all members for this active cycle
        await (0, financial_management_1.recalculateActiveCycleAccruedInterest)(db);
    }
    return {
        success: true,
        batchId,
        count: createdLoanIds.length
    };
});
/**
 * Confirms details of a bulk entered loan by the ordinary member.
 * Transitions loan from 'pending_member_confirmation' to 'requested' for Senior Accountant review.
 */
exports.confirmLoanDetails = (0, https_1.onCall)({ cors: true }, async (request) => {
    var _a, _b;
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    const { loanId, notes } = request.data || {};
    if (!loanId)
        throw new https_1.HttpsError('invalid-argument', 'Loan ID is required.');
    const db = admin.firestore();
    const loanRef = db.collection('loans').doc(loanId);
    const loanSnap = await loanRef.get();
    if (!loanSnap.exists) {
        throw new https_1.HttpsError('not-found', 'Loan record not found.');
    }
    const loanData = loanSnap.data();
    if (loanData.memberId !== request.auth.uid) {
        throw new https_1.HttpsError('permission-denied', 'You can only confirm your own loan details.');
    }
    if (loanData.status !== 'pending_member_confirmation') {
        throw new https_1.HttpsError('failed-precondition', 'Loan is not awaiting member confirmation.');
    }
    const userSnap = await db.collection('users').doc(request.auth.uid).get();
    const borrowerName = ((_a = userSnap.data()) === null || _a === void 0 ? void 0 : _a.name) || ((_b = userSnap.data()) === null || _b === void 0 ? void 0 : _b.email) || 'Borrower';
    const batch = db.batch();
    batch.update(loanRef, {
        status: 'requested',
        memberConfirmed: true,
        memberConfirmedAt: admin.firestore.FieldValue.serverTimestamp(),
        memberConfirmationNotes: (notes === null || notes === void 0 ? void 0 : notes.trim()) || 'Confirmed by borrower'
    });
    const auditRef = db.collection('audit_logs').doc();
    batch.set(auditRef, {
        adminId: request.auth.uid,
        action: 'CONFIRM_LOAN_DETAILS',
        justification: (notes === null || notes === void 0 ? void 0 : notes.trim()) || 'Borrower confirmed loan details',
        details: { loanId, memberId: request.auth.uid, amount: loanData.amount },
        timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
    await batch.commit();
    // Notify Senior Accountants and Reviewers that the loan has been confirmed and is ready for audit
    await (0, notification_service_1.notifyRoles)(db, ['senior_accountant', 'reviewer', 'admin'], {
        title: 'Loan Balance Confirmed by Member',
        message: `${borrowerName} confirmed their loan balance of ${Number(loanData.amount).toLocaleString()} RWF. Ready for Senior Accountant review.`,
        type: 'loan',
        severity: 'info',
        actionUrl: '/admin/approvals?tab=loans',
        metadata: { loanId, memberId: request.auth.uid, amount: loanData.amount }
    });
    return { success: true, loanId };
});
//# sourceMappingURL=loan-management.js.map