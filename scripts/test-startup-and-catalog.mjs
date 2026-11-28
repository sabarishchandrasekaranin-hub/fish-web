import assert from "node:assert/strict";
import { parseCatalogResponse } from "../src/lib/campus/catalog-response.mjs";
import { startIntroSequence } from "../src/lib/campus/intro-sequence.mjs";

async function runIntro(readiness, expectedRange) {
  const started = Date.now();
  let completions = 0;
  await new Promise((resolve) => startIntroSequence({
    readiness,
    minimumMs: 25,
    maximumMs: 65,
    onComplete: () => { completions += 1; resolve(); },
  }));
  const elapsed = Date.now() - started;
  assert.ok(elapsed >= expectedRange[0] && elapsed <= expectedRange[1], `intro completed in ${elapsed}ms`);
  await new Promise((resolve) => setTimeout(resolve, 75));
  assert.equal(completions, 1, "intro completion fires once");
}

await runIntro(Promise.resolve(), [20, 60]);
await runIntro(Promise.reject(new Error("optional scene asset failed")), [20, 60]);
await runIntro(new Promise(() => {}), [55, 120]);

let cancelledCompletion = 0;
const stop = startIntroSequence({ readiness: new Promise(() => {}), minimumMs: 20, maximumMs: 35, onComplete: () => cancelledCompletion++ });
stop();
await new Promise((resolve) => setTimeout(resolve, 45));
assert.equal(cancelledCompletion, 0, "unmounted intro clears both timers");

assert.deepEqual(parseCatalogResponse({ categories: [], locations: [] }), { categories: [], locations: [] });
assert.deepEqual(parseCatalogResponse({ categories: ["Keys", null, 3], locations: ["Library", false] }), { categories: ["Keys"], locations: ["Library"] });
for (const malformed of [null, [], { categories: null, locations: [] }, { categories: [], locations: undefined }]) {
  assert.throws(() => parseCatalogResponse(malformed), /invalid response/i);
}
console.log("Startup lifecycle and catalog response tests passed.");
