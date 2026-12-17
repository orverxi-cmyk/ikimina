import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { SecretManagerServiceClient } from '@google-cloud/secret-manager';

const secretClient = new SecretManagerServiceClient();
const PRIVATE_KEY_SECRET = 'bk-api-private-key';
const CLIENT_SECRET_SECRET = 'bk-api-client-secret';

function getProjectId(): string {
    return process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'ikimina-live-demo';
}

async function assertSuperAdmin(uid: string, email?: string) {
    const db = admin.firestore();
    const snap = await db.collection('users').doc(uid).get();
    const data = snap.data();
    const isSuperAdmin = data?.isSuperAdmin === true || email?.toLowerCase() === 'tharushyamagara@gmail.com' || data?.role === 'admin';
    if (!isSuperAdmin) {
        throw new HttpsError('permission-denied', 'Only Super Administrators can manage Bank of Kigali API credentials.');
    }
    return data;
}

async function upsertSecret(secretId: string, value: string): Promise<void> {
    const projectId = getProjectId();
    const parent = `projects/${projectId}`;
    const name = `${parent}/secrets/${secretId}`;

    try {
        await secretClient.getSecret({ name });
    } catch (err: any) {
        if (err.code === 5) {
            await secretClient.createSecret({
                parent,
                secretId,
                secret: { replication: { automatic: {} } },
            });
        } else {
            throw err;
        }
    }

    await secretClient.addSecretVersion({
        parent: name,
        payload: { data: Buffer.from(value, 'utf8') },
    });
}

async function hasSecretVersion(secretId: string): Promise<boolean> {
    const projectId = getProjectId();
    const name = `projects/${projectId}/secrets/${secretId}/versions/latest`;
    try {
        const [version] = await secretClient.getSecretVersion({ name });
        return version.state === 'ENABLED';
    } catch {
        return false;
    }
}

export const getBankSettings = onCall({ cors: true }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
    await assertSuperAdmin(request.auth.uid, request.auth.token.email);

    const db = admin.firestore();
    const snap = await db.collection('settings').doc('bank_of_kigali').get();
    const data = snap.exists ? snap.data()! : {};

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

export const updateBankSettings = onCall({ cors: true }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
    await assertSuperAdmin(request.auth.uid, request.auth.token.email);

    const { environment, baseUrl, clientId, publicKey, privateKey, clientSecret, justification } = request.data || {};
    if (!justification || !String(justification).trim()) {
        throw new HttpsError('invalid-argument', 'Audit justification is required.');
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

export const testBankConnection = onCall({ cors: true }, async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Authentication required.');
    await assertSuperAdmin(request.auth.uid, request.auth.token.email);

    const db = admin.firestore();
    const snap = await db.collection('settings').doc('bank_of_kigali').get();
    const data = snap.exists ? snap.data()! : {};
    const [hasPrivateKey, hasClientSecret] = await Promise.all([
        hasSecretVersion(PRIVATE_KEY_SECRET),
        hasSecretVersion(CLIENT_SECRET_SECRET),
    ]);

    if (!data.baseUrl || !data.clientId || !hasPrivateKey) {
        throw new HttpsError('failed-precondition', 'Bank of Kigali Base URL, Client ID, and Private Key must be configured first.');
    }

    try {
        const res = await fetch(data.baseUrl, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
        return {
            success: true,
            message: `Endpoint reachable (HTTP ${res.status}). Secret Manager keys verified (Private Key: ${hasPrivateKey ? 'OK' : 'Missing'}, Client Secret: ${hasClientSecret ? 'OK' : 'Not Set'}).`,
        };
    } catch (err: any) {
        return {
            success: false,
            message: `Secret Manager keys verified, but endpoint check failed: ${err.message}`,
        };
    }
});
