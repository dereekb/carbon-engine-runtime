import assert from "node:assert/strict";
import test from "node:test";
import { meta } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { check } from "../../scripts/lint-exposure-chains.js";

// The lint reads the built package's registry, so the classes are registered in it first. With no Carbon blocks
// given, only the findings for the classes below are read.
class IExampleInterface {}
meta.interface("LintExampleInterface")(IExampleInterface);

class Unlisted extends IExampleInterface {}
meta.define("LintExampleUnlisted")(Unlisted);

class Chained extends IExampleInterface {}
meta.define({ name: "LintExampleChained", chainTo: IExampleInterface })(Chained);

class Listed extends IExampleInterface {}
meta.define({ name: "LintExampleListed", interfaces: [ IExampleInterface ] })(Listed);

// Two classes that stand for Carbon classes, neither chaining to anything.
class Replacement extends IRoot {}
be.define({ name: "LintReplacesMatching", inherit: [ IRoot ], replaces: "LintDonorUnchained" })(Replacement);

class Mismatched extends IRoot {}
be.define({ name: "LintReplacesMismatched", inherit: [ IRoot ], replaces: "LintDonorChained" })(Mismatched);

test("the exposure-chain lint wants an interface a class extends in its bag's interfaces", async () =>
{
  const allFindings = await check(new Map());
  assert.deepEqual(allFindings.filter(line => line.startsWith("import failed:")), [], "every enumerated module belongs to the selected build");
  const findings = allFindings.filter(line => line.startsWith("LintExample"));
  assert.deepEqual(findings, [
    "LintExampleChained: extends the interface LintExampleInterface and its bag's interfaces do not list it.",
    "LintExampleUnlisted: extends the interface LintExampleInterface and its bag's interfaces do not list it."
  ]);
});

test("the exposure-chain lint checks a class with replaces against the Carbon class it stands for", async () =>
{
  const findings = await check(new Map([
    [ "LintDonorUnchained", { chainTo: null, at: "Donor_Blue.cpp:1" } ],
    [ "LintDonorChained", { chainTo: "LintDonorParent", at: "Donor_Blue.cpp:9" } ]
  ]));
  // A class with replaces is registered under both names, so its finding comes once for each.
  assert.deepEqual([ ...new Set(findings.filter(line => line.startsWith("LintReplaces"))) ], [
    "LintReplacesMismatched: chains to nothing; Carbon's EXPOSURE_CHAINTO( LintDonorParent ) at Donor_Blue.cpp:9."
  ]);
});
