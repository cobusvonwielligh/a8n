# Verified-source BMI integration candidate

This is a narrow release proof adapter for the exact BMI fork revision `cedffe4cfd7b55f64632e27f4aca6d9cf5555f61`, not general React source wiring.

In an isolated checkout, preview with:

```sh
echo '{"version":1,"kind":"bmi-react-local"}' | a8n integration bmi-source-preview --stdin
```

Review all five paths and the exact revision before applying the same plan with `a8n integration bmi-source-apply --stdin --yes`. The request body is `{"plan":{"version":1,"kind":"bmi-react-local"},"revision":"<reviewed revision>"}`. The ordinary integration rollback accepts that revision.

- One typed IndexedDB snapshot contains BMI entries and persistent undo. It is browser-origin local, not hosted or synchronized.
- Fixed AST-positioned edits connect the original App and form to the generated workflow and React binding. Original legacy storage is read, not overwritten. The existing chart and seven-entry calculation are retained.
- Source verification fails closed for changed source blobs, occupied output paths, or stale revisions. Preview can write A8N index metadata but not application files. Rollback restores source bytes and removes unchanged generated files; it does not erase committed browser records.
- The current adapter creates native workflow source beside App and does not change selected-workflow state. The native composer can propose this exact adapter when the original request matches and all source evidence is verified locally. The extension uses its existing inline review and explicit Apply action. Verified workflows-directory placement and installed VSIX approval/runtime proof remain separate release gates.

The dedicated CI checks the actual isolated fork's original compiler and production build, then runs real Chromium with synthetic records, reload, undo, conflicting writes, corrupt legacy storage and recovery. Combined verification requires the legacy compiler fix and lazy migration support. No passing result is claimed until the exact candidate and combined checks succeed.
