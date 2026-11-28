# Chamber Serial — project handover

**Prepared 29 November 2026 · Bangladesh time**

## 2026-11-29 local prototype integration

- Baseline `py -m unittest -v`: 6 tests passed before integration.
- Kept the Python/SQLite APIs, authentication, schema and booking transaction as the only authoritative booking path.
- Added path-restricted serving for 194 supplied MP3 assets and local `voice-turns.js`; exact backend serial/time values select matching `booking-*`, `serial-*` and `time-*` clips.
- Added the prototype-only/no-real-phone notice, typed-offline guidance, optional microphone turn handling, labeled Bengali device speech for exact confirmation when available, autoplay/manual replay handling and missing-audio fallback.
- Fresh HTTP run used `py app.py --demo --db prototype-fresh.sqlite3 --port 8127`: booking serial 1 at `সকাল ৯:৩০` appeared in the authenticated dashboard with the same name, serial and time.
- Real-browser typed run with the microphone unused saved a second booking at serial 2 / `সকাল ৯:৩৭`; 390×844 layout had no page-level horizontal overflow, the roster remained intentionally scrollable, and browser console errors were empty.
- Missing `hello.mp3` was simulated temporarily: typed input, send and manual replay stayed available; the asset was restored afterward.
- No API key, paid service, external runtime dependency, public deployment or live SIM integration was added.

## Project goal

Build a Bengali voice receptionist for a pediatric doctor's chamber. Patients should call the chamber number as usual. The agent should speak and listen in Bengali, collect the child's details, book an available serial and say the appointment time aloud. The doctor should control the whole system from a phone-friendly dashboard and see the booked patient list.

## What exists today

| Component | Status |
| --- | --- |
| Hosted doctor dashboard and call demo | Live. Open in a phone or laptop browser with no download. The **ফোনে রাখুন** button explains how to add a home-screen icon. |
| Hosted booking data | Sample bookings and switch state stay in the browser. The demo currently has public access. Use sample information only. |
| Bengali speech | ElevenLabs **Shadhin Bangla – Natural, Warm** prerecorded clips cover greetings, questions for name, age and address, a generic confirmation prompt, and the closing. |
| Serial and time speech | The demo plays earlier synthetic clips for serial numbers and appointment times. On a device with a Bengali speech voice, the details-confirmation message may use that voice to read the entered values. Otherwise the text shows the values and the audio asks the caller to check them. |
| Listening | Microphone mode uses the browser's Bengali speech recognition. It can listen automatically after subsequent agent replies once enabled. The typed input also works. |
| Local backend prototype | Python and SQLite. Includes authenticated doctor controls, persistent booking data, and a carrier-neutral API for a future telephony adapter. The hosted demo does not use this server. |
| Real phone calls | The doctor's actual number is still unconnected. A live voice agent and production booking service have to be wired together and tested. The ChatGPT ElevenLabs plugin was used to generate audio clips. |

[Open the hosted demo at the call section](https://chamber-serial-mobile.swagata-mallick-2020.chatgpt.site/#demo-card)

## Confirmed behavior

| Area | Requirement |
| --- | --- |
| Booking opens | Thursday at **7:00 PM Bangladesh time** (`Asia/Dhaka`). |
| Clinic starts | Friday at **9:30 AM Bangladesh time**. |
| Slot interval and capacity | One slot every **7 minutes**, up to **60 confirmed bookings**. Serial 1 is 9:30 AM, 2 is 9:37 AM, 8 is 10:19 AM, and 60 is 4:23 PM. |
| Clinic details to collect | Child's name, age in years or months and address. Read the details back and let the caller correct them before saving. |
| Global switch | Only the doctor should be able to change it. OFF stops new bookings, overrides the weekly schedule and persists across weeks until the doctor turns it back on. Subsequent real calls should go to the doctor's phone. An in-progress call must not be able to save a new booking once OFF has taken effect. |
| Weekly cancellation | A separate action for one Friday. During that booking window, play the cancellation message below. Preserve already confirmed bookings for the doctor to see. |
| Full capacity | Stop issuing serials at 60. As agreed, subsequent calls follow the normal doctor route. |
| Repeat callers | Use the caller number to recognize a return call. Within the same clinic week, verify the child's name and age to retrieve the existing serial. A different child on the same number may get a separate booking. An incomplete call can resume when enough details were captured and matched. |
| Database consistency | Assign slots and check the weekly cap and switch state atomically. Repeated confirmation or a redial after saving must not create another booking for the same verified patient and week. |

The prototypes close the booking window at Friday **9:30 AM** if capacity has not already been reached. This cutoff was an implementation choice. Confirm it before rollout. The current implementation treats “record” as storing booking details. If the clinic also wants full call recordings, the recording flow and consent have to be specified separately.

## How the app should sound

Open with **“হ্যালো।”** Leave a brief beat. Ask **“আচ্ছা, বাচ্চার পুরো নামটা বলবেন?”** Ask one question at a time. Give the caller time to finish. Use a brief acknowledgment, then move to age and address. Accept familiar Bengali phrasing and pauses, including ages such as “দুই বছর ছয় মাস.” In the demo, the gap after the greeting is about one second. Microphone mode waits about 1.45 seconds after a final result and resets that wait if it detects speech continuing. Pressing **এখন আমি বলব** while the agent is speaking stops its audio and opens the microphone.

After confirmed booking, speak the exact saved serial and time. For example, **“আপনার সিরিয়াল আট নম্বর। শুক্রবার সকাল দশটা বেজে উনিশ মিনিটে আসবেন।”** Give the caller room to ask again. If they ask only for the time, repeat the time. If they ask only for the serial, repeat the serial. When the question is unclear or they heard an incorrect number, repeat the relevant saved information without changing the booking. Silence or a missed question should keep the current turn open or prompt the caller again.

The agreed cancellation message is **“দুঃখিত, এই সপ্তাহে ডাক্তার বসছেন না, সিরিয়াল এখন বন্ধ।”**

## Source and run instructions

| Item | Where to find it |
| --- | --- |
| Hosted source | Existing ChatGPT Site **চেম্বার সিরিয়াল**. Site project ID `appgprj_6b0aed0ed8f481919ee60002b214a22e`. Verified published version 4, source commit `e7016b24429242b9ab78623b9f6a54e1e1c7825d`. |
| Hosted code | `dist/index.html`, `dist/app.js`, `dist/demo.js`, `dist/voice-turns.js`, `dist/app.css`, `dist/voice/` and `dist/manifest.webmanifest`. Recover the source checkout from the existing Site if the local workspace is unavailable. |
| Local Python prototype | [Chamber_Serial_App.zip](https://chatgpt.com/library?file_id=libfile_4ef4f56efe34819191e7542b0568eec3&account_id=personal). This is the earlier Python prototype, separate from the hosted demo's latest frontend and voice assets. |
| Prototype files | `app.py` serves the HTTP API and dashboard, `booking.py` owns SQLite and booking rules, `dialogue.py` interprets demo replies, and `test_chamber.py` covers schedule, bookings, controls and access. |
| Planned telephony API | Authenticated `POST /api/voice/start` takes the caller number. `POST /api/voice/turn` takes a call ID and a structured action. The Python API returns `agent`, `doctor`, `announcement` or `ended` so an adapter can act on the routing decision. See the ZIP's README for action shapes and server configuration. |

To run the Python demo on Windows, extract the ZIP, open a terminal in `chamber-serial`, and run `py app.py --demo`. Open `http://127.0.0.1:8000` and use the access code shown in the terminal. Run `py -m unittest -v` to test it. On macOS or Linux, replace `py` with `python3`.

## Next work for live calls

1. **Verify the doctor's current number.** Ask the carrier or telephony provider whether incoming calls on that SIM can be forwarded or routed to a supported number or SIP setup, and whether the original caller ID reaches the agent. Also identify a way to route calls back to the doctor without forwarding them into the same inbound route. If the current number cannot support this, a separate booking number is a decision for the clinic.
2. **Host the booking service and the doctor's protected dashboard.** Put the session state, global OFF switch, weekly cancellations and bookings behind a shared authenticated service with persistent storage. The doctor's phone and the telephony adapter must read the same switch state. Keep credentials server-side. The doctor should be able to switch OFF from the phone even when the laptop is closed.
3. **Connect the telephony and voice service.** Use the selected provider to connect incoming audio to a live Bengali agent, such as ElevenLabs Agents. Keep slot assignment and appointment timing authoritative in the booking service. Provide separate agent operations for caller lookup and booking confirmation. Configure the voice service to allow pauses and interruption. Live voice synthesis should also speak the actual confirmed serial and time in the chosen Bengali voice.
4. **Test on a real number before routing patients.** Use test callers for silence, slow speech, interruption, missed words, repeated questions, shared family numbers, dropped calls, last-slot concurrency, weekly cancellation and a mid-call global OFF. Verify how callers reach the doctor when the agent is off or the booking service is unavailable.

The current browser demo runs from its hosted URL without any API key from the user. The live version needs an always-available telephony connection and hosted booking API. With a managed voice service, the voice processing can run there and does not need a separate voice server on the doctor's premises.

[ElevenLabs SIP trunking documentation](https://elevenlabs.io/docs/eleven-agents/phone-numbers/sip-trunking) · [ElevenLabs Twilio integration documentation](https://elevenlabs.io/docs/eleven-agents/phone-numbers/twilio-integration/native-integration/)

## Verification so far

- The six local Python tests passed, including concurrent booking attempts, repeat callers and doctor override.
- Simulated browser events verified greeting playback, waiting after partial speech, resetting the wait when speech resumes, reopening the microphone after an agent reply, stopping playback on request and saving the first booking.
- The published page served the updated voice-turn logic, and its greeting audio matched the deployed ElevenLabs clip byte for byte.
- Live calls on the doctor's actual number and microphone recognition on the user's own phone or laptop still need testing.
