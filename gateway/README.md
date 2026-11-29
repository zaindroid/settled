# WhatsApp gateway

One Vonage WhatsApp sandbox, several apps (Settled, Kiebitz). Vonage calls one inbound and one status address;
the gateway passes each message on to the app it belongs to.

| Message | Goes to |
|---|---|
| a button tap whose id starts with an app's name (`settled:done:…`) | that app |
| a message from a number an app is talking to (the app announced it on sending) | that app |
| a delivery status of a message an app announced | that app |
| anything else | the default app |

The body and Vonage's `Authorization` signature are passed on unchanged, so every app keeps checking that the
message came from Vonage. An app that is down gets a 502 back to Vonage, which tries again later.

## Run

    node --env-file=gateway/.env gateway/server.mjs

`gateway/.env` (not in git):

    GATEWAY_PORT=8790
    GATEWAY_SECRET=<random; the apps send it when they announce a conversation>
    GATEWAY_APPS=[{"name":"settled","inbound":"http://127.0.0.1:8788/webhooks/whatsapp?secret=…"},
                  {"name":"kiebitz","inbound":"http://127.0.0.1:8787/webhooks/inbound?secret=…","status":"http://127.0.0.1:8787/webhooks/status?secret=…","default":true}]

In Vonage (Messages API sandbox, webhooks): inbound `https://<public address>/inbound`, status
`https://<public address>/status`.

An app announces a conversation with `POST /claim {"app":"settled","phone":"+49…","id":"<message uuid>"}` and the
header `x-gateway-secret`. Settled does this by itself when `GATEWAY_URL` and `GATEWAY_SECRET` are set in its
`.env`. An app that never announces anything (Kiebitz today) still gets everything that is not someone else's,
when it is the default.
