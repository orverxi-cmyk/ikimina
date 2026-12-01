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
exports.calculateAmortizationSchedule = calculateAmortizationSchedule;
const admin = __importStar(require("firebase-admin"));
const date_fns_1 = require("date-fns");
/**
 * Pure logic for generating amortization schedules.
 * @param principal The requested amount.
 * @param interestTotal The total interest to be collected (0 if deducted at source).
 * @param months The loan duration.
 * @param startDate Calculation anchor.
 */
function calculateAmortizationSchedule(principal, interestTotal, months, startDate) {
    // Total to pay is principal + interestTotal.
    // If interest is deducted immediately, interestTotal passed here should be 0.
    const totalToPay = principal + interestTotal;
    const monthlyInstallment = Math.round(totalToPay / months);
    const schedule = [];
    for (let i = 1; i <= months; i++) {
        const instAmount = i === months
            ? Math.max(0, totalToPay - monthlyInstallment * (months - 1))
            : monthlyInstallment;
        schedule.push({
            installmentNumber: i,
            dueDate: admin.firestore.Timestamp.fromDate((0, date_fns_1.addMonths)(startDate, i)),
            amount: instAmount,
            paidAmount: 0,
            remainingAmount: instAmount,
            status: 'pending'
        });
    }
    return schedule;
}
//# sourceMappingURL=loan-schedules.js.map