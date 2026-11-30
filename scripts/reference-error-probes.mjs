import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

// These probes use synthetic data and disposable loopback servers only.
// A8N's strict rejection contract is independent of upstream coercion/error payloads.
const expectedNativeError = { status: 422, body: { error: 'Input violates workflow contract' } };

async function post(url, body, fetcher) {
    const response = await fetcher(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(30000)
    });
    const raw = await response.text();
    let parsed;
    try { parsed = JSON.parse(raw); } catch { parsed = raw; }
    return { status: response.status, body: parsed };
}

export async function probeReferenceErrors({ nativeUrl, referenceUrl, probes, recovery, fetcher = fetch }) {
    assert.ok(Array.isArray(probes) && probes.length > 0, 'error probes required');
    const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    assert.ok(probes.every(p => p && typeof p.name === 'string' && p.name.trim() && isRecord(p.body)), 'invalid error probe');
    assert.equal(new Set(probes.map(p => p.name)).size, probes.length, 'duplicate error probe');
    assert.ok(recovery && isRecord(recovery.body) && isRecord(recovery.expected)
        && Number.isInteger(recovery.expected.status) && Object.hasOwn(recovery.expected, 'body'), 'invalid recovery fixture');
    const observations = [];
    for (const probe of probes) {
        const native = await post(nativeUrl, probe.body, fetcher);
        assert.deepEqual(native, expectedNativeError, probe.name + ': A8N must reject invalid input');
        const reference = await post(referenceUrl, probe.body, fetcher);
        const nativeRecovery = await post(nativeUrl, recovery.body, fetcher);
        const referenceRecovery = await post(referenceUrl, recovery.body, fetcher);
        assert.deepEqual(nativeRecovery, recovery.expected, probe.name + ': A8N recovery');
        assert.deepEqual(referenceRecovery, recovery.expected, probe.name + ': n8n recovery');
        observations.push({
            name: probe.name, input: probe.body, native, reference,
            referenceRejected: reference.status >= 400 && reference.status <= 599,
            sameErrorResponse: isDeepStrictEqual(native, reference),
            recovery: { native: nativeRecovery, reference: referenceRecovery }
        });
    }
    return {
        policy: 'A8N strict rejection and recovery are required; pinned n8n error responses are observed independently, not asserted equivalent',
        allReferenceRejected: observations.every(result => result.referenceRejected),
        allErrorResponsesIdentical: observations.every(result => result.sameErrorResponse),
        observations
    };
}
