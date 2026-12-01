import test from 'node:test';
import assert from 'node:assert/strict';
import { probeReferenceErrors } from '../scripts/reference-error-probes.mjs';

const nativeUrl = 'http://127.0.0.1:10001';
const referenceUrl = 'http://127.0.0.1:10002';
const nativeError = { error: 'Input violates workflow contract' };
const recovery = { body: { value: 7 }, expected: { status: 201, body: { matched: true } } };
const probes = [{ name: 'wrong-type', body: { value: '7' } }];

// This test exercises evidence handling with synthetic responses, not n8n compatibility.
function mock({ nativeStatus = 422, referenceStatus = 500, recoveryStatus = 201 } = {}) {
    const calls = [];
    const fetcher = async (url, options) => {
        const body = JSON.parse(options.body);
        calls.push([url, body]);
        if (body.value === 7) {
            return Response.json({ matched: true }, { status: url === referenceUrl ? recoveryStatus : 201 });
        }
        if (url === nativeUrl) return Response.json(nativeError, { status: nativeStatus });
        return new Response('reference response', { status: referenceStatus });
    };
    return { calls, fetcher };
}

test('reference error observations preserve different statuses and non-JSON payloads, and prove recovery', async () => {
    const { calls, fetcher } = mock();
    const result = await probeReferenceErrors({ nativeUrl, referenceUrl, probes, recovery, fetcher });
    assert.equal(result.allReferenceRejected, true);
    assert.equal(result.allErrorResponsesIdentical, false);
    assert.deepEqual(result.observations[0].native, { status: 422, body: nativeError });
    assert.deepEqual(result.observations[0].reference, { status: 500, body: 'reference response' });
    assert.deepEqual(result.observations[0].recovery, { native: recovery.expected, reference: recovery.expected });
    assert.deepEqual(calls, [[nativeUrl, probes[0].body], [referenceUrl, probes[0].body],
        [nativeUrl, recovery.body], [referenceUrl, recovery.body]]);
});

test('upstream acceptance is explicitly reported, never represented as matching rejection', async () => {
    const { fetcher } = mock({ referenceStatus: 200 });
    const result = await probeReferenceErrors({ nativeUrl, referenceUrl, probes, recovery, fetcher });
    assert.equal(result.allReferenceRejected, false);
    assert.equal(result.observations[0].referenceRejected, false);
    assert.equal(result.allErrorResponsesIdentical, false);
});

test('native acceptance or failed reference recovery fails the proof', async () => {
    await assert.rejects(probeReferenceErrors({ nativeUrl, referenceUrl, probes, recovery,
        fetcher: mock({ nativeStatus: 200 }).fetcher }), /A8N must reject invalid input/);
    await assert.rejects(probeReferenceErrors({ nativeUrl, referenceUrl, probes, recovery,
        fetcher: mock({ recoveryStatus: 500 }).fetcher }), /n8n recovery/);
});

test('malformed or duplicate probes fail before any request', async () => {
    for (const invalid of [[], [{ name: 'bad', body: [] }], [probes[0], probes[0]]]) {
        const { calls, fetcher } = mock();
        await assert.rejects(probeReferenceErrors({ nativeUrl, referenceUrl, probes: invalid, recovery, fetcher }));
        assert.equal(calls.length, 0);
    }
});
