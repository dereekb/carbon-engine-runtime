// Web Audio nodes the audio backend always creates, for tests whose fake
// AudioContext does not assert on them: the master safety compressor and the
// per-emitter level analyser. A test that inspects either keeps its own.

import { FakeAudioParam } from "./fakeAudioParam.js";

function Node(fields)
{
    const node = {
        ...fields,
        connectedTo: null,
        disconnected: false,
        connect(target) { node.connectedTo = target; return target; },
        disconnect() { node.disconnected = true; },
    };
    return node;
}

/** A DynamicsCompressorNode stand-in. */
export function FakeDynamicsCompressor()
{
    return Node({
        threshold: FakeAudioParam(-24),
        knee: FakeAudioParam(30),
        ratio: FakeAudioParam(12),
        attack: FakeAudioParam(0.003),
        release: FakeAudioParam(0.25),
    });
}

/** An AnalyserNode stand-in reading silence. */
export function FakeAnalyser()
{
    return Node({
        fftSize: 2048,
        getFloatTimeDomainData(samples) { samples.fill(0); },
    });
}
