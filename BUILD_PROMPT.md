# Chamber Serial — Build Prompt

You are the coding agent working inside the extracted Chamber Serial starter kit. Read `PROJECT_STARTER.md` first, then inspect the existing project. Build the first runnable local prototype described there. Treat `Chamber_Serial_Handover.md` as historical context. For this build, follow the rules and scope in these two revised prompts.

## 1. Audit and preserve the base

- Locate `app.py`, `booking.py`, `dialogue.py`, `static/`, tests and `reference/hosted-demo/`. Use the runnable Python project as the base. The hosted reference is for UI, voice handling and audio assets only.
- Run the current baseline using `py -m unittest -v` on Windows or `python3 -m unittest -v` on macOS/Linux. Record the result in the handoff. After inspecting and testing, proceed with the small integration changes.
- Keep existing API paths, request formats, doctor authentication and SQLite constraints. Use `/api/demo/start` and `/api/demo/turn` for the browser simulator and `/api/doctor` for the doctor dashboard and settings. Keep `/api/voice/*` compatible for a future adapter. Avoid adding parallel endpoints, tables or a new authentication system just to mirror an illustrative design.
- Preserve the responsive layout. Reuse current code where it works. Add only what the milestone needs. Continue autonomously on routine changes. Ask only if an unresolved decision would change clinic rules or the task scope.

## 2. Make one local flow work from end to end

1. Start the server in demo mode and open the existing doctor dashboard and simulator in the browser. Display a clear “Prototype only — real phone not connected” notice. Use a sample caller number and the existing demo clock. Default the demo clock to Thursday at 7:00 PM Bangladesh time.
2. Wire the interface to the existing protected endpoints and one SQLite database. Preserve the existing access-code flow. Keep the code transient in the browser and out of the URL, browser storage and committed files. Port the hosted UI presentation only where it helps.
3. Start a simulated call. Use the supplied greeting, pause after “হ্যালো,” and ask the child's name, age and address one at a time. Support typed Bengali, field correction and an explicit confirmation. Closing before confirmation must leave the confirmed roster unchanged. Preserve any existing temporary state used to recover a dropped simulated call.
4. Ask for confirmation only after showing the exact name, age and address. The bundled generic voice clip can ask the caller to check the values on screen. Optional Bengali device speech may read the exact values if available. Label that voice as the device voice. Keep typed input available even if audio fails.
5. Reuse the backend's transaction to confirm the booking. Preserve the check that a mid-call OFF or cancellation prevents a new booking. Return and display the backend's serial and time after commit. Use a matching supplied clip for the saved values. If the clip is missing and Bengali device speech is unavailable, show the exact values as text and keep the call usable. Never guess or speak a different slot.
6. Let the caller request the serial or time again without changing the booking. Verify that a verified redial while the window is open retrieves an existing booking, a separate child can use the same phone number, and cancellation retains existing bookings. Show the simulated outcome for a closed window, OFF, cancellation or full capacity.

## 3. Add optional audio and input without a paid dependency

- Copy needed bundled audio and microphone turn handling from `reference/hosted-demo/` to the local app. Serve local assets safely. Treat the hosted reference's browser-local booking logic as a reference only. Use SQLite for all authoritative state.
- Use an explicit microphone control. Let an agent question finish before automatically listening, allow the caller time to finish speaking, and keep the existing manual interruption affordance if ported. If a browser rejects autoplay, provide manual playback. If speech recognition is unavailable or denied, maintain full typed-input functionality.
- Treat browser speech recognition as an optional convenience that may use the browser vendor's online speech service. Test the mandatory typed flow offline. The build requires no new ElevenLabs generation, external LLM, secret, third-party runtime package, telephony account, public deployment or large download.
- Use fictitious information only. The prototype stores booking details locally, with no full call recording. Keep the demo bound to the local computer. Use the same demo UI on a narrow browser viewport to verify the phone-friendly layout.

## 4. Verify and hand off

- Run the automated suite after changes. Extend focused tests for behavior your integration changes. Check schedule boundaries and the existing Friday cutoff, concurrency near the 60-slot cap, a repeated confirm or verified redial, two children on the same number, OFF during a call, and weekly cancellation.
- Start with a fresh demo database using `py app.py --demo --db prototype-fresh.sqlite3` on Windows or `python3 app.py --demo --db prototype-fresh.sqlite3` on macOS/Linux. Open `http://127.0.0.1:8000` and use the access code printed by the app. Keep any generated database out of source control.
- Verify one complete simulated booking with internet and microphone unavailable. Confirm the dashboard shows the same saved serial and appointment time. Test missing-audio behavior without losing the booking flow. If browser or microphone checks are unavailable, report which checks ran and which remain.
- Update `README.md` with the exact run and test commands, how to start a fresh demo, a three-minute presentation walkthrough and the difference between fixed bundled clips, optional browser features and future real-call integration.
- Report changes made, test results, and any remaining gaps. Keep this run local.
