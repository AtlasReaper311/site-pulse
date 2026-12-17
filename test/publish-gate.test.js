import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The production job is allowed to start only for the explicit publish step.
// Expectations below are the current workflow, not a second copy of its if.

const DEV_PUSH_IS_ALLOWED = true;
const DISPATCH_OFF_MAIN_IS_ALLOWED = true;

const source = readFileSync(
  new URL("../.github/workflows/deploy.yml", import.meta.url),
  "utf8",
);

const PUBLISH_GATE_SHA = "d1b1b308301c1413788a201bbcc128e117495f8d";

const CONDITIONS = {
  "github.event_name == 'workflow_dispatch' || github.ref_name != 'main'": (event, ref) =>
    event === "workflow_dispatch" || ref !== "main",
  "always() && (needs.checks-passed.result == 'success' || needs.checks-passed.result == 'skipped') && (github.event_name == 'workflow_dispatch' || github.ref_name != 'main')":
    (event, ref) => event === "workflow_dispatch" || ref !== "main",
  "github.event_name == 'workflow_dispatch'": (event) => event === "workflow_dispatch",
  "github.event_name == 'workflow_dispatch' && github.ref_name == 'main'": (event, ref) =>
    event === "workflow_dispatch" && ref === "main",
};

function starts(text, event, ref) {
  const jobsAt = text.indexOf("\njobs:\n");
  if (jobsAt < 0) {
    throw new Error("deploy workflow has no jobs block");
  }
  const trigger = text.slice(0, jobsAt);
  if (!new RegExp("^ {2}" + event + ":", "m").test(trigger)) {
    return false;
  }
  if (event === "push") {
    const start = trigger.search(/^ {2}push:/m);
    const rest = trigger.slice(start);
    const boundary = rest.slice(1).search(/\n {2}[a-z]/);
    const block = boundary < 0 ? rest : rest.slice(0, boundary + 1);
    const bracket = block.match(/branches:\s*\[([^\]]+)\]/);
    if (!bracket) {
      throw new Error("push trigger has no branch list");
    }
    const names = bracket[1].split(",").map((name) => name.trim().replace(/['"]/g, ""));
    if (!names.includes(ref)) {
      return false;
    }
  }
  const jobs = text.slice(jobsAt);
  const deployAt = jobs.search(/\n {2}deploy:\n/);
  const deployScope = deployAt < 0 ? jobs : jobs.slice(deployAt);
  const conditionMatch = deployScope.match(/\n {4}if: \$\{\{([^}]+)\}\}/);
  if (!conditionMatch) {
    return true;
  }
  const condition = conditionMatch[1].replace(/\s+/g, " ").trim().replaceAll('"', "'");
  const rule = CONDITIONS[condition];
  if (!rule) {
    throw new Error(`unrecognised publish condition: ${condition}`);
  }
  return rule(event, ref);
}

function usesPublishGate(text) {
  return (
    text.includes("require_publish_checks.py") ||
    text.includes("/.github/workflows/deploy-worker.yml@") ||
    text.includes("/.github/workflows/validate-static.yml@")
  );
}

function jobBlock(text, name) {
  const marker = `\n  ${name}:\n`;
  const start = text.indexOf(marker);
  if (start < 0) {
    throw new Error(`deploy workflow has no ${name} job`);
  }
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z0-9]/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

function conditionRule(block) {
  const conditionMatch = block.match(/\n {4}if: \$\{\{([^}]+)\}\}/);
  if (!conditionMatch) {
    return null;
  }
  const condition = conditionMatch[1].replace(/\s+/g, " ").trim().replaceAll('"', "'");
  return CONDITIONS[condition] ?? null;
}

// A valid explicit publish pins the waiting gate and runs it only for
// workflow_dispatch on main. The dev deploy job does not set the wait.
function explicitPublishAllowed(text) {
  const gate = jobBlock(text, "checks-passed");
  const deploy = jobBlock(text, "deploy");
  const rule = conditionRule(gate);
  if (!rule) {
    return false;
  }
  return (
    rule("workflow_dispatch", "main") === true &&
    rule("push", "main") === false &&
    rule("push", "dev") === false &&
    gate.includes("timeout-minutes: 35") &&
    gate.includes(`ref: ${PUBLISH_GATE_SHA}`) &&
    gate.includes('ATLAS_PUBLISH_WAIT_SECONDS: "1800"') &&
    gate.includes("python3 .atlas-publish-gate/scripts/require_publish_checks.py") &&
    gate.includes("steps.decide.outputs.decision != 'publish'") &&
    deploy.includes(`deploy-worker.yml@${PUBLISH_GATE_SHA}`) &&
    deploy.includes("caller_event: ${{ github.event_name }}") &&
    !deploy.includes("ATLAS_PUBLISH_WAIT_SECONDS") &&
    !text.includes("c129326d68fcec0481eb475c4b101d6a3ffe7eb7")
  );
}

test("a valid explicit publish is allowed", () => {
  assert.equal(starts(source, "workflow_dispatch", "main"), true);
  assert.equal(usesPublishGate(source), true);
  assert.equal(explicitPublishAllowed(source), true);
});

test("an invalid explicit publish is refused", () => {
  const wrongPin = source.replaceAll(
    PUBLISH_GATE_SHA,
    "c129326d68fcec0481eb475c4b101d6a3ffe7eb7",
  );
  const wrongWait = source.replace(
    'ATLAS_PUBLISH_WAIT_SECONDS: "1800"',
    'ATLAS_PUBLISH_WAIT_SECONDS: "10"',
  );
  const shortTimeout = source.replace("timeout-minutes: 35", "timeout-minutes: 10");
  const allowsSkip = source.replace(
    "steps.decide.outputs.decision != 'publish'",
    "steps.decide.outputs.decision == 'refuse'",
  );
  const waitOnPush = source.replace(
    "github.event_name == 'workflow_dispatch' && github.ref_name == 'main'",
    "github.event_name == 'workflow_dispatch' || github.ref_name != 'main'",
  );
  assert.equal(explicitPublishAllowed(wrongPin), false);
  assert.equal(explicitPublishAllowed(wrongWait), false);
  assert.equal(explicitPublishAllowed(shortTimeout), false);
  assert.equal(explicitPublishAllowed(allowsSkip), false);
  assert.equal(explicitPublishAllowed(waitOnPush), false);
  assert.equal(starts(source, "push", "main"), false);
});

test("a push to main is refused", () => {
  assert.equal(starts(source, "push", "main"), false);
});

test("any other main event is refused", () => {
  for (const event of ["pull_request", "workflow_run", "schedule"]) {
    assert.equal(starts(source, event, "main"), false, event);
  }
});

test("a dev push still publishes dev", () => {
  assert.equal(starts(source, "push", "dev"), DEV_PUSH_IS_ALLOWED);
});

test("a dispatch off main still starts the deploy job", () => {
  assert.equal(starts(source, "workflow_dispatch", "dev"), DISPATCH_OFF_MAIN_IS_ALLOWED);
});

test("a push-to-main workflow is detected", () => {
  const invalid = [
    "on:",
    "  push:",
    "    branches: [main]",
    "jobs:",
    "  deploy:",
    "    uses: AtlasReaper311/atlas-infra/.github/workflows/deploy-worker.yml@example",
    "",
  ].join("\n");
  assert.equal(starts(invalid, "push", "main"), true);
  assert.equal(starts(source, "push", "main"), false);
});
