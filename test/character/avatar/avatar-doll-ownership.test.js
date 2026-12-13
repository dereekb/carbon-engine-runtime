// The avatar owns the doll it shows (`CjsAvatar._front`, a described member): the desMan's claims pass, which walks
// Blue's scene list, reaches through an avatar in an interior scene to the doll and what its slots built, so an object
// only a slot holds is not ended when a list lets it go; the doll still ends what a slot built when the slot leaves,
// and the avatar's ending ends the doll through member release.
import test from "node:test";
import assert from "node:assert/strict";
import { blue, IRoot, BlueList } from "../../../npm/dist/blue/index.js";
import { meta, type, be } from "../../../npm/dist/global/blueexposure/index.js";
import { ClassInfo } from "../../../npm/dist/global/blueexposure/ClassInfo.js";
import { CjsAvatar, CjsAvatarDoll, CjsAvatarDollSlot, Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { Tr2SkinnedModel } from "../../../npm/dist/character/trinity/trinityCore/Tr2SkinnedModel.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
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
