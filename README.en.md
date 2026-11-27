# Prompt Efficiently for FastGPT

Rough usage estimates for AI prompts, and a shorter rewrite that aims to do the same job. Free Prompt Efficiently account, sign-in is an emailed code (no password). Not affiliated with the AI products it covers.

## Tools

1. **Send Sign-in Code**: emails a code to your Prompt Efficiently account.
2. **Sign In**: exchanges the code for a session token (output `sessionToken`).
3. **Estimate Prompt**: rough, approximate usage estimate for a prompt on a platform id such as `chatgpt`, `claude`, `gemini`. Counts one of the free daily estimates (5 a day on Free).
4. **Rewrite Prompt**: a shorter rewrite. The prompt text is sent to promptefficiently.com, so you must set the confirmation to true (you are 18+ and agree).

Run Send Sign-in Code, then Sign In, then pass `sessionToken` into Estimate Prompt and Rewrite Prompt.

## Privacy

The estimate maths runs inside the plugin. Only a random request id goes to promptefficiently.com to count the day's use. Rewrite sends the prompt text to promptefficiently.com.

## Notes

Estimates are rough guides, not quotes or a reading of your balance. No secrets are stored by this plugin. Free accounts get 5 estimates and 5 rewrites a day; Pro is billed on promptefficiently.com.

License: MIT.
