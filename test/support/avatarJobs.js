import { CjsAvatarDoll } from "../../npm/dist/character/avatar/CjsAvatarDoll.js";

/**
 * @typedef {Object} RecordedAvatarJob
 * @property {import("../../npm/dist/trinity/renderJob/TriRenderJob.js").TriRenderJob} job The job.
 * @property {Array<import("../../npm/dist/trinity/renderJob/step/TriRenderStep.js").TriRenderStep>} steps Its steps as
 *   it was handed over: the device lets a job go once it has run, which empties its steps.
 */

/**
 * Records the last render job a doll hands to the device's one-off render jobs for each output
 * (`CjsAvatarDoll.AddRunningJob`), with its steps: the doll keeps no job once it has run. The mock is restored when the
 * test ends.
 * @param {import("node:test").TestContext} t The test.
 * @param {CjsAvatarDoll} doll The doll.
 * @returns {Map<string, RecordedAvatarJob>} Each output's last job, by the output's name.
 */
export function RecordJobs(t, doll)
{
  const recorded = new Map();
  t.mock.method(doll, "AddRunningJob", function(job)
  {
    recorded.set(job.name, { job, steps: job.steps.slice() });
    return CjsAvatarDoll.prototype.AddRunningJob.call(this, job);
  });
  return recorded;
}

/**
 * Whether a doll's output has composed: it is in the composition, its job is not still to run, and it is not marked to
 * compose again. What a finished job's `RJ_DONE` told before, now that the doll keeps no job that has run.
 * @param {CjsAvatarDoll} doll The doll.
 * @param {string} name The output's name.
 * @returns {boolean}
 */
export function IsOutputComposed(doll, name)
{
  return doll.GetComposedOutput(name) !== null && doll.GetRunningJob(name) === null && !doll.marked.has(name);
}
