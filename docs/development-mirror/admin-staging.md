# Staging admin
Participant Management uses staging-only admin session authorization, synthetic records and distinct check-in actor FK. System controls simulate two gates in a separate RLS table. Live worker and release gates stay off. SQL transaction QA used temporary synthetic registration and session and rolled back. No browser login test. OTS and external Surabaya adapter remain pending.
