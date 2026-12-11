import { blue } from "../../blue/blue.js";
import { throwIfAborted } from "#utils/errors";
import { decodeAudioBuffer } from "./decodeAudioBuffer.js";

/**
 * Checks the captured registrations against their existing backend owner.
 * @param {object} plan Captured bank dependencies and the post signal.
 * @returns {boolean} Whether this post still belongs to those registrations.
 */
export function isBankPlanCurrent(plan)
{
    if (plan.signal?.aborted) return false;
    for (const [name, bank] of plan.banks)
    {
        if (plan.registry.get(name) !== bank) return false;
    }
    return true;
}

/**
 * Acquires and decodes a member through the existing shared resource owners.
 * @adapted Browser asynchronous decoding checks captured registration identity without cancelling shared resource loads.
 * @param {AudioContext} context Borrowed playback context.
 * @param {object} binding Qualified bank resource and media ID.
 * @param {object} plan Captured bank dependencies, authoritative registry and post signal.
 * @returns {Promise<AudioBuffer>} Decoded member for the existing playback owner.
 */
export async function acquireBankMedia(context, binding, plan)
{
    const current = () =>
    {
        throwIfAborted(plan.signal, "Stopped bank event");
        if (!isBankPlanCurrent(plan)) throw new Error("Loaded bank registration changed");
    };
    current();
    const path = binding.resource.GetFilePath() + `?mediaid=${binding.mediaID}`;
    const member = blue.resMan.GetResource(path, { ex: binding.resource.GetExt() });
    await blue.resMan.Ready(member);
    current();
    const bytes = await member.GetByteView();
    current();
    const buffer = await decodeAudioBuffer(context, bytes, member.GetAudioInfo().type);
    current();
    return buffer;
}
