import assert from "node:assert/strict";
import test from "node:test";
import { readFacebookPageDraft } from "./facebookPageForm";

const draft = {
  existing: false,
  pageId: " 100200300 ",
  label: " La Mojarreria ",
  accessToken: " EAAB... ",
  instagramAccountId: "17841400000000001",
};

test("builds the request for a new Page with Instagram", () => {
  assert.deepEqual(readFacebookPageDraft(draft), {
    ok: true,
    request: {
      pageId: "100200300",
      body: {
        label: "La Mojarreria",
        accessToken: "EAAB...",
        instagramAccountId: "17841400000000001",
      },
    },
  });
});

test("a new Page needs a token; an edit can keep the current one", () => {
  assert.equal(readFacebookPageDraft({ ...draft, accessToken: "" }).ok, false);
  const edit = readFacebookPageDraft({
    ...draft,
    existing: true,
    accessToken: "",
    instagramAccountId: "",
  });
  assert.equal(edit.ok, true);
  if (edit.ok) {
    assert.equal("accessToken" in edit.request.body, false);
    assert.equal(edit.request.body.instagramAccountId, null);
  }
});

test("ids must be numeric", () => {
  assert.equal(
    readFacebookPageDraft({ ...draft, pageId: "mi-pagina" }).ok,
    false,
  );
  assert.equal(
    readFacebookPageDraft({ ...draft, instagramAccountId: "@lamojarreria" }).ok,
    false,
  );
});
