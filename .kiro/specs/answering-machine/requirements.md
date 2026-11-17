# Requirements: Answering Machine Reborn

## R1 Call the shop
User story: As a caller, I want to talk to the shop even when nobody can pick up, so my need gets handled.
- WHEN the caller presses the call button THEN the system SHALL play a short ring and Bella SHALL greet with the shop's name within 3 seconds.
- WHILE a call is active THE system SHALL show live captions of both sides.
- IF the browser lacks speech recognition THEN the system SHALL offer a typed caller mode with the same flow.
- WHEN the caller has been silent for 8 seconds THEN Bella SHALL prompt once, and end politely after a second silence.

## R2 Take a useful message
User story: As an owner, I want every message to tell me who, how to reach them, and what they need.
- Bella SHALL collect caller name, callback number, and reason before ending, unless the caller refuses.
- WHEN a callback number is heard THEN Bella SHALL read it back for confirmation.
- The system SHALL produce a message record: name, phone, reason, urgency (low, normal, urgent), suggested reply, timestamp, transcript.
- IF the LLM output fails validation THEN the system SHALL retry once and otherwise ask the caller to repeat.

## R3 Stay inside the lines
- Bella SHALL NOT book, quote prices, take payment, or give medical, legal, or dosing advice; WHEN asked THEN Bella SHALL say the owner will follow up.
- IF asked whether it is a person THEN Bella SHALL say it is an AI answering for the shop.
- Calls SHALL end within about 90 seconds.

## R4 The machine
- WHEN a new message is saved THEN the counter SHALL increment and the red light SHALL blink until the owner opens it.
- WHEN the owner presses Play THEN the system SHALL show messages newest first and speak a one-line summary of each.
- The owner SHALL be able to mark a message handled and delete it.

## R5 Load any shop
- The owner SHALL set shop name, hours, services, and greeting in a settings drawer; Bella SHALL use them on the next call.
- The system SHALL ship with three sample shops (auto repair, hair salon, feed store) loadable in one tap.

## R6 Works for judges
- The app SHALL run at a public URL on desktop Chrome and iPhone Safari with no sign-in.
- No API keys SHALL be exposed to the browser.
