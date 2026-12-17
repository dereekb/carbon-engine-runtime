// The avatar owns the doll it shows (`CjsAvatar._front`, a described member): the desMan's claims pass, which walks
// Blue's scene list, reaches through an avatar in an interior scene to the doll and what its slots built, so an object
// only a slot holds is not ended when a list lets it go; the doll still ends what a slot built when the slot leaves,
// and the avatar's ending ends the doll through member release. A composed output's render target, which only its
// texture holds, outlives the render job that drew it.
import test from "node:test";
import assert from "node:assert/strict";
import { blue, IRoot, BlueList } from "../../../npm/dist/blue/index.js";
import { meta, type, be } from "../../../npm/dist/global/blueexposure/index.js";
import { ClassInfo } from "../../../npm/dist/global/blueexposure/ClassInfo.js";
import { CjsAvatar, CjsAvatarCompositor, CjsAvatarDataGeneric, CjsAvatarDataOutput, CjsAvatarDoll, CjsAvatarDollSlot, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { Tr2SkinnedModel } from "../../../npm/dist/character/trinity/trinityCore/Tr2SkinnedModel.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { TriRenderJob } from "../../../npm/dist/trinity/index.js";
import { CjsGraphState } from "../../../npm/dist/global/graph/CjsGraphState.js";
import { listHolders } from "../../support/listMembers.js";
import { runDesManUntil } from "../../support/claimsRounds.js";

const boundList = listHolders({ IRoot, BlueList, ClassInfo, meta, type, be });

// The claims pass reads Blue's scene list; the test runs a claims round, then the desMan's Tick (pending deletes).
await blue.desMan.Initialize(blue);

const { ACTIVE, DESTRUCTED } = CjsGraphState.State;
const state = object => object.__cjs ? object.__cjs.state : ACTIVE;

test("an object only the avatar's doll holds survives the claims pass; the doll ends it when its slot leaves, and the avatar's ending ends the doll", () =>
{
    const scene = new Tr2InteriorScene();
    const avatar = new CjsAvatar();
    const doll = new CjsAvatarDoll();
    doll.model = new Tr2SkinnedModel();
    const slot = new CjsAvatarDollSlot();
    const mesh = new Tr2Mesh();
    slot.built.push(mesh);
    doll.SetSlot("body", slot);
    avatar.SetFrontDoll(doll);
    scene.AddDynamic(avatar);

    // A list lets the mesh go: it waits for the claims pass, which finds the doll's slot holding it.
    const list = boundList(Tr2Mesh);
    list.Append(mesh);
    list.Remove(0);
    assert.equal(state(mesh), CjsGraphState.State.PENDING, "the list's release queues the mesh");
    blue.desMan.ProcessClaims();
    blue.desMan.Tick();
    assert.equal(state(mesh), ACTIVE, "the claims pass reaches the mesh through the avatar's doll");

    // The slot leaves: the doll ends what it built (CjsAvatarDoll._EndSlot).
    doll.SetSlot("body", new CjsAvatarDollSlot());
    assert.equal(state(mesh), DESTRUCTED, "the doll ends what a slot that left built");

    // The avatar's ending ends the doll it owns, through member release.
    avatar.Destruct();
    blue.desMan.ProcessClaims();
    blue.desMan.Tick();
    assert.equal(state(doll), DESTRUCTED, "the avatar's ending ends its doll");
    scene.Destruct();
});

test("the doll's model is the avatar's (visualModel): ending the doll leaves it, ending the avatar ends it", () =>
{
    const avatar = new CjsAvatar();
    const doll = new CjsAvatarDoll();
    const model = doll.model = new Tr2SkinnedModel();
    avatar.SetFrontDoll(doll);
    assert.equal(avatar.visualModel, model);

    doll.Destruct();
    assert.equal(model.IsDestructed(), false, "the doll does not own its model");

    avatar.Destruct();
    runDesManUntil(blue.desMan, () => model.IsPendingDestruct());
    assert.equal(model.IsDestructed(), true, "the avatar's visualModel ends it");
});

test("a composed output's render target outlives the job that drew it, with mips or without", () =>
{
    const scene = new Tr2InteriorScene();
    const avatar = new CjsAvatar();
    const doll = new CjsAvatarDoll();
    avatar.SetFrontDoll(doll);
    scene.AddDynamic(avatar);

    const once = boundList(TriRenderJob), generic = new CjsAvatarDataGeneric(), jobs = [];
    for (const mips of [ false, true ])
    {
        const output = new CjsAvatarDataOutput();
        output.name = mips ? "mipped" : "plain";
        output.mips = mips;
        doll.SetTarget(output.name, CjsAvatarCompositor.createTarget(64, 64, mips));
        jobs.push(CjsAvatarCompositor.getJob(doll, generic, output, [], []));
        once.Append(jobs.at(-1));
    }
    const steps = jobs.flatMap(job => job.steps.slice());

    // The one-off render jobs let a job that has run go (Tr2RenderJobs.Run): it ends, then its steps, then what they own.
    once.Clear();
    runDesManUntil(blue.desMan, () => blue.desMan._pendingCount > 0);
    assert.equal(steps.every(step => step.IsDestructed()), true, "the jobs' steps have ended");
    for (const texture of doll.targets) assert.equal(texture.wrappedRenderTarget.IsDestructed(), false, `the ${texture.name} output's target stays`);

    avatar.Destruct();
    scene.Destruct();
});
