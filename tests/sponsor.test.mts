import assert from "node:assert/strict";
import { test } from "node:test";
import { buttonColor, buttonLabel, checkSponsor, textOn } from "../lib/sponsor.ts";

// Sponsor ads (lib/sponsor.ts): a template drawn from a logo, title, subtitle and button, or the sponsor's own picture.
const base = { name: "NodeMaven", url: "https://nodemaven.com/", startsOn: "2027-01-01", endsOn: "2027-01-31", package: "exclusive" };

test("sponsor: a template needs a title; the subtitle, button and line are optional", () => {
  assert.equal(checkSponsor({ ...base, kind: "template" }), "Add the title.");
  const t = checkSponsor({ ...base, kind: "template", title: "Proxies that don't get blocked.", color: "#23E6A8", theme: "dark" });
  assert.ok(typeof t !== "string");
  assert.deepEqual([t.kind, t.subtitle, t.button, t.color, t.theme, t.text], ["template", "", "", "#23e6a8", "dark", ""]);
  // A picture alone is a whole ad; an old booking (no kind) is a picture.
  const p = checkSponsor({ ...base });
  assert.ok(typeof p !== "string" && p.kind === "picture" && p.theme === "light");
});

test("sponsor: a bad colour falls back to the default, and long text is cut to the limits", () => {
  const t = checkSponsor({ ...base, kind: "template", title: "x".repeat(80), color: "red", button: "b".repeat(50) });
  assert.ok(typeof t !== "string");
  assert.equal(t.color, "");
  assert.equal(t.title.length, 40);
  assert.equal(t.button.length, 24);
});

test("sponsor: the button says Try <name> unless set, in a colour that reads", () => {
  assert.equal(buttonLabel({ button: "", name: "NodeMaven" }), "Try NodeMaven");
  assert.equal(buttonLabel({ button: " Get proxies ", name: "NodeMaven" }), "Get proxies");
  assert.equal(buttonColor({ color: "", theme: "light" }), "#15161a");
  assert.equal(buttonColor({ color: "", theme: "dark" }), "#ffffff");
  assert.equal(buttonColor({ color: "#23e6a8", theme: "dark" }), "#23e6a8");
  assert.equal(textOn("#23e6a8"), "#15161a", "dark text on a light green");
  assert.equal(textOn("#15161a"), "#ffffff", "white text on ink");
  assert.equal(textOn("#2d5bd8"), "#ffffff", "white text on a strong blue");
});
