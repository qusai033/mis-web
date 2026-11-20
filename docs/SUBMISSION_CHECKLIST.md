# Final submission checklist — Make It Smart

University of Arizona ECE 413/513 · Fall 2026

The final deliverables are distinct from the November 20 milestone. The final is
due **December 14 at 11:59 PM**. The late cutoff is **December 16 at 11:59 PM**
with a 10-point deduction. Keep the submitted server available **through December 18**.
Confirm the times shown in D2L.

| Item | What to complete before uploading |
| --- | --- |
| Hardware and source revision | Record the exact firmware flashed on the gateway and both nodes. Our current profile is ESP-WROOM-32; include written approval for the substitute or test and document an ESP32-S3 build. |
| Two-node demo and recovery | Capture physical wiring, recent readings from both nodes, automatic behavior, remote manual control of one node without changing the other, and the five-minute powered network outage. In DynamoDB show original-time historical rows for both nodes and fresh live readings after reconnecting. |
| Authenticated firmware | If using the firmware on main, run the [BLE bench checklist](BLE_SECURITY.md) on both links, including rejection of an unapproved peer and normal reconnect. The automated build is not a physical test. |
| Documentation | Review the [report](SUBMISSION_REPORT.md), add labeled photos/screenshots and resulting measurements, and fill the six team contribution rows with agreed percentages. Each row totals 100%. |
| Videos | Publish a pitch of at most five minutes and a 15–20 minute implementation demo (20 minutes maximum). Test both links while signed out. See the [recording runbook](DEMO_RUNBOOK.md). |
| Evaluator access | Test a dedicated non-admin account with recently collected readings and a device assignment. Add its sign-in details to the private D2L README only, or use another private channel approved by the course staff. Test that graders can open the site and repository. |
| Single archive | Use the reviewed Git commit. Include device, backend and web source, README, documentation and approved evidence. Keep generated builds, dependencies, device certificates, keys and secrets out. Open the ZIP and check its contents before uploading. |
| Delivery | Submit the completed ZIP to the **final** assignment. Verify the D2L receipt and the links. |

If claiming AI extra credit, show the assistant answering about **both physical
nodes** and declining a question unsupported by the readings. The assistant section
of the report explains Nova Micro and the source snapshot.

## Build the final source archive

From a Git checkout after the report and source have been reviewed:

```bash
git fetch origin main
python3 tools/package_milestone.py --final-review origin/main --output Make-It-Smart-Final-Review.zip
```

Use a full commit SHA to pin the source shown in the video. The generator packages
tracked source only, verifies the ZIP, and records the Git commit, tree and each
packaged source file's SHA-256. It will not overwrite an existing ZIP. The
auto-generated review README is separate from the recorded source files.

Extract the ZIP locally. Fill the outer README with the final video links, source
and flashed versions, and the course-private grader login. Attach reviewed evidence
in the private course copy and link it from the outer README. Replace the review
copy label and re-zip the folder for D2L once the checklist is complete. Keep the
inner `source/` files unchanged after generating the archive; commit changes to
the report (such as the agreed percentages) and rebuild. Do not push the private
submission copy to GitHub.

## Separate milestone archive

The November 20 milestone has its own D2L assignment, single archive and physical
one-node demo of at most five minutes. If regenerating that archive, use the
known-good milestone source that matches your demo. The default packaging mode
remains the milestone mode:

```bash
python3 tools/package_milestone.py <milestone-commit> --output Make-It-Smart-Milestone.zip
```
