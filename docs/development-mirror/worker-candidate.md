# Quota-aware email worker candidate
Normal exit at zero quota before claim; invalid quota fails closed. Logs only remaining quota and observation timestamp, never recipient data. Preserve claim/begin/finish and UNKNOWN dispatch semantics. Admin quota display is not implemented: needs authenticated telemetry and stale/unknown handling. Do not publish or execute live Apps Script from this branch.
