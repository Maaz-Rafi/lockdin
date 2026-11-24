# LOCKD.IN Rescue Kit Preview Setup

This guide prepares a dated exam window in the protected Preview. No hosted records were changed as part of the repair.

## Global schedule

In **Admin → Last-Night Rescue Kit → Scheduling**:

1. Set **Portal enabled** to on.
2. Set **Opens at (IST)** and **Closes at (IST)** to the approved exam revision window. Use both dates; closing must be later than opening.
3. Set **Manual override** to **Follow dated schedule**.
4. Set **Show opening time before the window** as desired.
5. Set **Allow completed review after scheduled closing** according to the exam policy.
6. Set **Grace period for active attempts** between 0 and 30 minutes.
7. Save and confirm the Overview shows **Scheduled** or **Open** with the same IST dates. **Open** is shown only when at least one subject is enabled, has published content, and its subject window is currently active. If the global window is active but no subject qualifies, the overview says **No eligible published subject content**.

Do not use a permanent open override. There is no supported permanent-open mode.

## Each participating subject

In **Subject Content**, choose the published subject and:

1. Turn **Enable subject** on.
2. Set optional subject opening and closing dates inside the global window. Leave them blank only when the subject should follow the global window exactly.
3. Upload only material LOCKD.IN is authorized to distribute. Confirm the rights prompt.
4. Wait for upload verification. For view-only quiz PDFs, wait until preview processing reports **ready** before publishing.
5. Add the optional revision pack, audio, published Short Written Notes, chapter visibility, checklist and quiz papers.
6. Use **Preview draft**, then **Save Draft** to retain private edits.
7. Select **Publish** only after review. Confirm the success message says the materials were published; draft saves are not visible to students.

## Written mock papers

In **Mock Papers**:

1. Create or select a paper and complete its title, duration, marks, sections, questions and availability dates.
2. Ensure section choices, per-question marks and paper maximum agree. Add reviewed model answers or marking criteria.
3. Preview as a student and save a draft first.
4. Select **Publish version** and confirm the message. Overview should show a published paper count. Existing attempts retain the exact version they started.
5. Archive old papers only when they should no longer be offered; attempt history is retained.

## Student verification

Use an existing authorized Preview test account only. Confirm the subject appears only when it is enabled and has published content, the schedule is open, files are delivered through protected routes, and a published mock paper can be started. Confirm a student cannot access another student's attempt.

No synthetic hosted fixture script is provided: the existing local end-to-end harness already creates synthetic data, and a hosted write is unnecessary for configuration preparation. Request a separate explicit authorization before changing Preview records.
