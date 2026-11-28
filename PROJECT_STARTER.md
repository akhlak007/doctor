# Chamber Serial — Project Starter

## Objective

Build a zero-required-cost local presentation prototype for a Bengali receptionist at a pediatric chamber in Bangladesh. A parent simulates a call in the browser, gives sample details, confirms them and receives a serial and appointment time. The doctor sees that same booking in a protected, phone-friendly dashboard.

The complete typed demo must run offline on the local computer after extracting this kit. The prototype uses Python's standard library, SQLite, HTML, CSS, vanilla JavaScript and bundled audio. It requires no API key, account, credits, model download, paid hosting, n8n or actual telephony. It runs on a local HTTP server at `127.0.0.1`. Any charges for the separate coding assistant are outside the app's runtime requirements.

## Starting assets

| Path | Use |
| --- | --- |
| `app.py`, `booking.py`, `dialogue.py`, `test_chamber.py`, `static/` | Existing runnable Python prototype. Use this as the application base. |
| `reference/hosted-demo/` | Reference for the later call UI, microphone turn controls and bundled audio. Port the useful parts into the Python prototype. |
| `reference/hosted-demo/voice/` | Existing audio for prompts, announcements and sample appointment slots. Inspect filenames instead of relying on a clip count. |
| `Chamber_Serial_Handover.md` | Context for earlier decisions and the public hosted demo. The hosted demo keeps sample state in its own browser and is a separate implementation. |
| `BUILD_PROMPT.md` | Instructions for the coding agent and acceptance checks. |

The voice folder includes seven ElevenLabs Shadhin Bangla clips for the greeting, return greeting, name, age, address, generic confirmation and closing. Other clips, including existing serial and time audio, use an earlier synthetic voice. Treat the supplied audio as static files. Generating new audio and exact same-voice dynamic speech are outside the first build.

## Clinic rules

| Item | Rule |
| --- | --- |
| Booking window | Opens Thursday at **7:00 PM**, Bangladesh time. Preserve the current demo cutoff at **Friday 9:30 AM** and flag it for clinic confirmation before production. |
| Friday schedule | Starts **9:30 AM**, one slot every **7 minutes**, maximum **60 confirmed serials**. Serial 1 is 9:30 AM, 8 is 10:19 AM and 60 is 4:23 PM. |
| Details | Child's full name, age in years/months and address, with a simulated caller number. Support Bengali age phrases such as “দুই বছর ছয় মাস”. |
| Confirmation | Show an exact read-back; play a matching prompt or optional device speech. Allow correction of an individual field. Commit only on explicit confirmation. |
| OFF switch | Doctor-only. OFF persists across weeks, blocks new bookings and takes effect on the next turn of an active call. Display the simulated doctor-route outcome. |
| Weekly cancellation | Cancel or restore one clinic week independently of the OFF switch. Keep confirmed bookings. Use “দুঃখিত, এই সপ্তাহে ডাক্তার বসছেন না, সিরিয়াল এখন বন্ধ।” |
| Capacity | Stop at 60. New calls use the simulated doctor route once full. |
| Repeat calls | Within an open booking window, identify by normalized caller number, child name and age. Return an existing confirmed booking for a match. A different verified child on the same number may get a different serial. Preserve existing partial-call recovery. |

## Local architecture and boundaries

The caller simulator and doctor dashboard use the same Python API and SQLite database. The booking service checks doctor settings, the booking window, cancellation, duplicates and capacity in the transaction that saves a booking. The browser shows the backend's saved values. Only the simulated caller number and a demo clock are controlled by the presenter. Use a date/time within the Thursday booking window by default so the demo works any day. The simulation clock is for authorized demo requests only.

| Existing API | Intended user |
| --- | --- |
| `GET /api/config` | Detects demo mode. |
| `GET /api/doctor`, `POST /api/doctor` | Protected dashboard, list and settings. Current changes use `enable`, `disable`, `cancel` and `restore`. The UI uses POST with the demo clock. |
| `POST /api/demo/start`, `POST /api/demo/turn` | Local, authenticated demo calls. The start route expects a valid simulated number. |
| `POST /api/voice/start`, `POST /api/voice/turn` | Existing future telephony boundary with separate authentication. Preserve compatibility. |

Use the existing endpoints and schema. The existing prototype is a presenter-controlled demo with a doctor access code, not a public caller portal. Keep the access code out of the URL, committed files and browser storage. Use sample data in all demo sessions. Keep `--demo` bound to loopback and separate from the future live setup.

**Browser speech:** Typed Bengali remains the complete offline path. Optional microphone recognition can depend on browser support, permission and an online service. Use it only for sample data in the prototype and keep typed input open. Optional Bengali device speech can read dynamic details on some devices. Label it as device speech.

**Routing and audio:** Show routing outcomes in the UI. Real SIM connection, call forwarding, outbound transfer, recording, medical advice and production hosting are outside the first build. The backend's exact saved serial and time must always be visible. Play a matching local clip when available. If unavailable, use clearly identified Bengali device speech or text. A generic clip can ask the caller to check on-screen details, but must not speak an approximate or different time.

## Build milestone

A presenter starts from a fresh local SQLite database, logs in with the terminal access code, turns bookings ON and completes a simulated Bengali call from start to finish with the microphone denied. The booking appears in the authenticated doctor dashboard. The audience can also see repeat lookup, doctor OFF and weekly cancellation. The agent runs the baseline tests and verifies that no paid or external dependency is required for this path.
