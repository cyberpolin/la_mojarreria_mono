import assert from "node:assert/strict";
import test from "node:test";
import { connectionHealthNotice } from "./connectionHealth";

test("a service outage does not ask to relink", () => {
  const notice = connectionHealthNotice({
    connectionHealth: "service_unreachable",
  });
  assert.equal(notice?.relink, false);
  assert.equal(notice?.badge, "Servicio sin respuesta");
});

test("a failing session asks to relink and says how many failed", () => {
  const notice = connectionHealthNotice({
    connectionHealth: "session_failing",
    recentDecryptFailures: 120,
  });
  assert.equal(notice?.relink, true);
  assert.match(notice?.detail ?? "", /120 mensajes/);
});

test("healthy or older backends show nothing", () => {
  assert.equal(connectionHealthNotice({ connectionHealth: "ok" }), null);
  assert.equal(connectionHealthNotice({}), null);
});
