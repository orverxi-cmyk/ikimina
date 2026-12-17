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
exports.testBankConnection = exports.updateBankSettings = exports.getBankSettings = void 0;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const secret_manager_1 = require("@google-cloud/secret-manager");
const secretClient = new secret_manager_1.SecretManagerServiceClient();
const PRIVATE_KEY_SECRET = 'bk-api-private-key';
const CLIENT_SECRET_SECRET = 'bk-api-client-secret';
function getProjectId() {
    return process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'ikimina-live-demo';
}
async function assertSuperAdmin(uid, email) {
    const db = admin.firestore();
    const snap = await db.collection('users').doc(uid).get();
    const data = snap.data();
    const isSuperAdmin = (data === null || data === void 0 ? void 0 : data.isSuperAdmin) === true || (email === null || email === void 0 ? void 0 : email.toLowerCase()) === 'tharushyamagara@gmail.com' || (data === null || data === void 0 ? void 0 : data.role) === 'admin';
    if (!isSuperAdmin) {
        throw new https_1.HttpsError('permission-denied', 'Only Super Administrators can manage Bank of Kigali API credentials.');
    }
    return data;
}
async function upsertSecret(secretId, value) {
    const projectId = getProjectId();
    const parent = `projects/${projectId}`;
    const name = `${parent}/secrets/${secretId}`;
    try {
        await secretClient.getSecret({ name });
    }
    catch (err) {
        if (err.code === 5) {
            await secretClient.createSecret({
                parent,
                secretId,
                secret: { replication: { automatic: {} } },
            });
        }
        else {
            throw err;
        }
    }
    await secretClient.addSecretVersion({
        parent: name,
        payload: { data: Buffer.from(value, 'utf8') },
    });
}
async function hasSecretVersion(secretId) {
    const projectId = getProjectId();
    const name = `projects/${projectId}/secrets/${secretId}/versions/latest`;
    try {
        const [version] = await secretClient.getSecretVersion({ name });
        return version.state === 'ENABLED';
    }
    catch (_a) {
        return false;
    }
}
exports.getBankSettings = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    await assertSuperAdmin(request.auth.uid, request.auth.token.email);
    const db = admin.firestore();
    const snap = await db.collection('settings').doc('bank_of_kigali').get();
    const data = snap.exists ? snap.data() : {};
    const [hasPrivateKey, hasClientSecret] = await Promise.all([
        hasSecretVersion(PRIVATE_KEY_SECRET),
        hasSecretVersion(CLIENT_SECRET_SECRET),
    ]);
    return {
        environment: data.environment || 'sandbox',
        baseUrl: data.baseUrl || 'https://api.bk.rw',
        clientId: data.clientId || '',
        publicKey: data.publicKey || '',
        hasPrivateKey,
        hasClientSecret,
        isConfigured: Boolean(data.clientId && data.publicKey && hasPrivateKey),
    };
});
exports.updateBankSettings = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    await assertSuperAdmin(request.auth.uid, request.auth.token.email);
    const { environment, baseUrl, clientId, publicKey, privateKey, clientSecret, justification } = request.data || {};
    if (!justification || !String(justification).trim()) {
        throw new https_1.HttpsError('invalid-argument', 'Audit justification is required.');
    }
    const cleanEnv = environment === 'production' ? 'production' : 'sandbox';
    const cleanBaseUrl = (baseUrl || 'https://api.bk.rw').trim().replace(/\/+$/, '');
    const cleanClientId = (clientId || '').trim();
    const cleanPublicKey = (publicKey || '').trim();
    if (privateKey && String(privateKey).trim()) {
        await upsertSecret(PRIVATE_KEY_SECRET, String(privateKey).trim());
    }
    if (clientSecret && String(clientSecret).trim()) {
        await upsertSecret(CLIENT_SECRET_SECRET, String(clientSecret).trim());
    }
    const db = admin.firestore();
    await db.collection('settings').doc('bank_of_kigali').set({
        environment: cleanEnv,
        baseUrl: cleanBaseUrl,
        clientId: cleanClientId,
        publicKey: cleanPublicKey,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedBy: request.auth.uid,
    }, { merge: true });
    await db.collection('audit_logs').add({
        adminId: request.auth.uid,
        action: 'UPDATE_BANK_API_SETTINGS',
        justification: String(justification).trim(),
        details: {
            provider: 'Bank of Kigali',
            environment: cleanEnv,
            baseUrl: cleanBaseUrl,
            clientId: cleanClientId,
            updatedPrivateKey: Boolean(privateKey && String(privateKey).trim()),
            updatedClientSecret: Boolean(clientSecret && String(clientSecret).trim()),
        },
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { success: true };
});
exports.testBankConnection = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth)
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    await assertSuperAdmin(request.auth.uid, request.auth.token.email);
    const db = admin.firestore();
    const snap = await db.collection('settings').doc('bank_of_kigali').get();
    const data = snap.exists ? snap.data() : {};
    const [hasPrivateKey, hasClientSecret] = await Promise.all([
        hasSecretVersion(PRIVATE_KEY_SECRET),
        hasSecretVersion(CLIENT_SECRET_SECRET),
    ]);
    if (!data.baseUrl || !data.clientId || !hasPrivateKey) {
        throw new https_1.HttpsError('failed-precondition', 'Bank of Kigali Base URL, Client ID, and Private Key must be configured first.');
    }
    try {
        const res = await fetch(data.baseUrl, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
        return {
            success: true,
            message: `Endpoint reachable (HTTP ${res.status}). Secret Manager keys verified (Private Key: ${hasPrivateKey ? 'OK' : 'Missing'}, Client Secret: ${hasClientSecret ? 'OK' : 'Not Set'}).`,
        };
    }
    catch (err) {
        return {
            success: false,
            message: `Secret Manager keys verified, but endpoint check failed: ${err.message}`,
        };
    }
});
//# sourceMappingURL=bank-management.js.map