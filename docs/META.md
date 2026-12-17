# Meta requirements before outside customers

Status: checked against developers.facebook.com pages in December 2026. Re-check the App Dashboard prompts, since requirements change.

## Needed to serve accounts you do not own
1. **Advanced Access** for the permissions/features used (Instagram Business Discovery, `instagram_basic`, etc.).
2. **App Review** with a screencast and use-case text. At least one successful API call must exist first.
3. **Business Verification** of the company that owns the app.
4. **Live mode**, which needs a **Privacy Policy URL** (`/privacy`) and a **Data Deletion** instructions URL (`/data-deletion`, HTTPS).
5. Set the public contact email (`VITE_CONTACT_EMAIL`) and have the owner review the draft legal pages.

## Platform token
Today the worker uses one long-lived user token (set by the owner as the Supabase secret `META_ACCESS_TOKEN`). Move to a **System User token**:
1. Business Settings, Users, System users, add a system user (Admin).
2. Assign the Instagram/Page assets and the app.
3. Generate token, choose the permissions and the expiry preference (never expires is available).
4. Put it in `.env` and in the Supabase secret yourself. Do not share it in chat.
System user tokens can still be revoked, so keep the Settings token monitor on.

## Open questions (unverified)
- Whether Meta allows one shared platform token to read other customers' tracked creators. Confirm in App Review.
- Business Discovery appears to return grid posts only. Trial reels not on the grid are tagged by hand.
- The 200 calls/hour budget is an assumption, not a measured limit.
